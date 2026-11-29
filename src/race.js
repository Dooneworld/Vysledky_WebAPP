// Model závodu: co se ukládá do souboru závodu a výpočty nad ním
// (výsledky skupin, handicapové starty, rozplavby). Bez závislosti na prohlížeči.

import { RULES, CATEGORIES, RESULT_GROUPS, HANDICAP, CLUB_ABBREVIATIONS, DISCIPLINES } from './config-cpm.js';
import { scoreAthlete, handicaps, rank } from './scoring.js';

export const FILE_VERSION = 1;

export function createRace() {
  return {
    version: FILE_VERSION,
    info: {
      name: '', subtitle: '', date: '', organizer: '',
      director: '', referee: '', delegate: '',
    },
    config: structuredClone({
      rules: RULES,
      categories: CATEGORIES,
      groups: RESULT_GROUPS,
      handicap: HANDICAP,
      clubAbbreviations: CLUB_ABBREVIATIONS,
      swimLanes: 6,
    }),
    // Rozplavby: které skupiny plavou spolu (číslo bloku) a čas startu bloku.
    swimPlan: { blockOf: {}, start: {} },
    athletes: [],
    results: {},
  };
}

/** Načte soubor závodu a doplní chybějící části (starší verze souboru). */
export function loadRace(data) {
  const base = createRace();
  if (!data || typeof data !== 'object' || !Array.isArray(data.athletes)) {
    throw new Error('Soubor není soubor závodu.');
  }
  return {
    ...base,
    ...data,
    info: { ...base.info, ...data.info },
    config: { ...base.config, ...data.config },
    results: data.results ?? {},
    swimPlan: { ...base.swimPlan, ...data.swimPlan },
  };
}

/**
 * Jednotky pro rozplavby: kategorie + pohlaví (např. „Open – ženy“), jen ty,
 * ve kterých někdo je. Pořadí podle výsledkových skupin a kategorií.
 */
export function swimUnits(race) {
  const units = [];
  race.config.groups.forEach((g, gi) => {
    for (const code of g.categories) {
      if (!race.athletes.some((a) => a.category === code && a.sex === g.sex)) continue;
      const cat = categoryOf(race, code);
      units.push({
        id: `${code}|${g.sex}`, category: code, sex: g.sex, groupIndex: gi,
        title: `${cat?.label ?? code} – ${g.sex === 'F' ? 'ženy' : 'muži'}`,
      });
    }
  });
  return units;
}

/**
 * Bloky rozplaveb: jednotky (kategorie + pohlaví) se stejným číslem bloku plavou
 * ve stejném bloku. Výchozí blok je podle výsledkové skupiny, takže např. juniorky
 * a open ženy jsou spolu. Vrací [{ no, units, start }] seřazené podle čísla bloku.
 */
export function swimBlocks(race, units = swimUnits(race)) {
  const map = new Map();
  for (const u of units) {
    const no = Number(race.swimPlan?.blockOf?.[u.id]) || u.groupIndex + 1;
    if (!map.has(no)) map.set(no, { no, units: [], start: race.swimPlan?.start?.[no] ?? '' });
    map.get(no).units.push(u);
  }
  return [...map.values()].sort((a, b) => a.no - b.no);
}

/**
 * Rozplavby jednoho bloku. Ženy a muži nikdy neplavou v jedné rozplavbě:
 * nejdřív se rozplavou ženy, pak muži (podle pořadí jednotek v bloku).
 * Vrací [{ sex, lanes: [{ athlete, lane }] }].
 */
export function blockHeats(race, block) {
  const keys = new Set(block.units.map((u) => u.id));
  const athletes = race.athletes.filter((a) => keys.has(`${a.category}|${a.sex}`) && !race.results[a.id]?.excluded);
  const sexes = [...new Set(block.units.map((u) => u.sex))];
  return sexes.flatMap((sex) =>
    swimHeats(athletes.filter((a) => a.sex === sex), race.config.swimLanes).map((lanes) => ({ sex, lanes })));
}

export function groupOf(race, athlete) {
  return race.config.groups.find((g) => g.sex === athlete.sex && g.categories.includes(athlete.category)) ?? null;
}

export function categoryOf(race, code) {
  return race.config.categories.find((c) => c.code === code) ?? null;
}

export function rulesFor(race, cat) {
  const r = race.config.rules;
  return { ocr: r.ocr, swim: r.swim, laserRun: r[cat.laserRun] };
}

export function resultOf(race, id) {
  return (race.results[id] ??= { penalties: {} });
}

/** Disciplíny, které se počítají v dané skupině (sjednocení přes její kategorie). */
export function groupDisciplines(race, group) {
  const set = new Set();
  for (const code of group.categories) categoryOf(race, code)?.disciplines.forEach((d) => set.add(d));
  return Object.keys(DISCIPLINES).filter((d) => set.has(d));
}

/**
 * Výsledky jedné skupiny: body po disciplínách, součet, pořadí podle bodů
 * a handicap do laser-runu spočítaný z bodů před laser-runem.
 */
export function groupResults(race, group) {
  const rows = race.athletes
    .filter((a) => groupOf(race, a)?.id === group.id)
    .map((a) => {
      const cat = categoryOf(race, a.category);
      const res = race.results[a.id] ?? { penalties: {} };
      const s = scoreAthlete(res, rulesFor(race, cat), cat.disciplines);
      const beforeLR = s.total - (s.points.laserRun ?? 0);
      return { id: a.id, athlete: a, result: res, ...s, pointsBeforeLR: beforeLR, started: hasAnyResult(res) };
    });
  // Kdo nemá zadaný žádný výsledek, nezávodil: je na konci bez pořadí a nepočítá se do handicapu.
  const started = rows.filter((r) => r.started);
  const hc = handicaps(started, race.config.handicap);
  const ranked = rank(started).map((r) => ({ ...r, handicap: hc.get(r.id) ?? 0 }));
  const notStarted = rows.filter((r) => !r.started)
    .map((r) => ({ ...r, place: null, tie: false, handicap: null }));
  return [...ranked, ...notStarted];
}

function hasAnyResult(res) {
  const filled = (v) => v !== undefined && v !== null && String(v).trim() !== '';
  return ['ocr', 'swim', 'laserRun'].some((d) => filled(res[d])) || filled(res.fencing?.points);
}

/** Handicapová startovka laser-runu: seřazeno podle startu, pak podle bodů. */
export function laserRunStartList(race, group) {
  return groupResults(race, group)
    .filter((r) => r.started && !race.results[r.id]?.excluded)
    .sort((a, b) => a.handicap - b.handicap || b.pointsBeforeLR - a.pointsBeforeLR);
}

/**
 * Rozplavby podle přihlášeného času. Nejpomalejší plavou první, nejrychlejší rozplavba
 * je poslední. Dráhy uvnitř rozplavby: nejrychlejší uprostřed, pomalejší střídavě ven.
 */
export function swimHeats(athletes, lanes = 6) {
  const sorted = [...athletes].sort((a, b) => (b.swimEntryTime ?? Infinity) - (a.swimEntryTime ?? Infinity));
  // Bez přihlášeného času plave v první (nejpomalejší) rozplavbě.
  const noTime = sorted.filter((a) => a.swimEntryTime == null);
  const withTime = sorted.filter((a) => a.swimEntryTime != null);
  const ordered = [...noTime, ...withTime];
  const count = Math.max(1, Math.ceil(ordered.length / lanes));
  // Rozdělit rovnoměrně, aby poslední rozplavba nezůstala s jedním plavcem.
  const heats = [];
  let i = 0;
  for (let h = 0; h < count; h++) {
    const size = Math.floor(ordered.length / count) + (h < ordered.length % count ? 1 : 0);
    heats.push(ordered.slice(i, i + size));
    i += size;
  }
  const laneOrder = laneSeeding(lanes);
  return heats.map((heat) => {
    const fastestFirst = [...heat].reverse();
    return fastestFirst
      .map((a, k) => ({ athlete: a, lane: laneOrder[k] }))
      .sort((x, y) => x.lane - y.lane);
  });
}

/** Pořadí drah od nejrychlejšího: pro 6 drah 3, 4, 2, 5, 1, 6. */
export function laneSeeding(lanes) {
  const mid = Math.ceil(lanes / 2);
  const order = [mid];
  for (let d = 1; order.length < lanes; d++) {
    if (mid + d <= lanes) order.push(mid + d);
    if (mid - d >= 1 && order.length < lanes) order.push(mid - d);
  }
  return order;
}

let seq = 0;
export function newAthleteId() {
  seq += 1;
  return `rucne-${Date.now().toString(36)}-${seq}`;
}
