// Model závodu: co se ukládá do souboru závodu a výpočty nad ním
// (výsledky skupin, handicapové starty, rozplavby). Bez závislosti na prohlížeči.

import { DISCIPLINES } from './config-cpm.js';
import { cpmConfig } from './templates.js';
import { scoreAthlete, handicaps, rank } from './scoring.js';
import { parseTime } from './time.js';

export const FILE_VERSION = 1;

export function createRace() {
  return {
    version: FILE_VERSION,
    info: {
      name: '', subtitle: '', date: '', organizer: '',
      director: '', referee: '', delegate: '',
    },
    config: cpmConfig(),
    // Rozplavby: které skupiny plavou spolu (číslo bloku) a čas startu bloku.
    swimPlan: { blockOf: {}, start: {} },
    // Starty OCR: které kategorie běží ve stejném bloku a čas startu bloku.
    // order: ruční pořadí nebo los v kategorii ({ 'U17|F': [id, ...] }).
    ocrPlan: { blockOf: {}, start: {}, order: {} },
    // Rozběhy laser-runu: které výsledkové skupiny běží spolu a čas startu rozběhu.
    lrPlan: { runOf: {}, start: {} },
    // Družstva: [{ id, groupId, name, members: [id závodníka] }]
    teams: [],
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
    ocrPlan: { ...base.ocrPlan, ...data.ocrPlan, order: { ...data.ocrPlan?.order } },
    lrPlan: { ...base.lrPlan, ...data.lrPlan },
    teams: Array.isArray(data.teams) ? data.teams : [],
  };
}

/**
 * Jednotky pro rozplavby: kategorie + pohlaví (např. „Open – ženy“), jen ty,
 * ve kterých někdo je. Pořadí podle výsledkových skupin a kategorií.
 */
export function swimUnits(race) {
  const units = [];
  const seen = new Set();
  race.config.groups.forEach((g, gi) => {
    for (const code of g.categories) {
      for (const sex of groupSexes(g)) {
        const id = `${code}|${sex}`;
        if (seen.has(id) || !race.athletes.some((a) => a.category === code && a.sex === sex)) continue;
        seen.add(id);
        const cat = categoryOf(race, code);
        units.push({
          id, category: code, sex, groupIndex: gi,
          title: `${cat?.label ?? code} – ${sex === 'F' ? 'ženy' : 'muži'}`,
        });
      }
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

/**
 * Výchozí blok OCR podle sešitu ČPM: starší kategorie (se šermem) ženy v 1. bloku,
 * muži ve 2., kategorie bez šermu (U15) společně ve 3. bloku.
 */
function defaultOcrBlock(race, unit) {
  const cat = categoryOf(race, unit.category);
  if (cat && !cat.disciplines.includes('fencing')) return 3;
  return unit.sex === 'F' ? 1 : 2;
}

/** Bloky OCR: [{ no, units, start }] seřazené podle čísla bloku. */
export function ocrBlocks(race, units = swimUnits(race)) {
  const map = new Map();
  for (const u of units) {
    const no = Number(race.ocrPlan?.blockOf?.[u.id]) || defaultOcrBlock(race, u);
    if (!map.has(no)) map.set(no, { no, units: [], start: race.ocrPlan?.start?.[no] ?? '' });
    map.get(no).units.push(u);
  }
  return [...map.values()].sort((a, b) => a.no - b.no);
}

/**
 * Dvojice OCR v bloku (dráha A a B). Dvojice nepřesahují kategorii ani pohlaví:
 * v bloku jdou nejdřív ženy, pak muži, v pořadí kategorií. Uvnitř kategorie podle
 * ručního pořadí / losu (ocrPlan.order), jinak podle pořadí přihlášení. Lichý počet: poslední dvojice má prázdnou dráhu B.
 * Vrací [{ no, unit, a, b }].
 */
export function ocrPairs(race, block) {
  const units = [...block.units].sort((x, y) => (x.sex === y.sex ? 0 : x.sex === 'F' ? -1 : 1));
  const pairs = [];
  for (const u of units) {
    const list = ocrOrder(race, u).filter((a) => !race.results[a.id]?.excluded);
    for (let i = 0; i < list.length; i += 2) {
      pairs.push({ no: pairs.length + 1, unit: u, a: list[i], b: list[i + 1] ?? null });
    }
  }
  return pairs;
}

/** Závodníci jednotky (kategorie + pohlaví) v pořadí pro OCR. */
export function ocrOrder(race, unit) {
  const members = race.athletes.filter((a) => a.category === unit.category && a.sex === unit.sex);
  const saved = race.ocrPlan?.order?.[unit.id] ?? [];
  const pos = new Map(saved.map((id, i) => [id, i]));
  // Kdo v uloženém pořadí není (přidaný později), jde na konec v pořadí přihlášení.
  return members
    .map((a, i) => ({ a, k: pos.has(a.id) ? pos.get(a.id) : saved.length + i }))
    .sort((x, y) => x.k - y.k)
    .map((x) => x.a);
}

/** Posune závodníka v pořadí OCR o krok (-1 nahoru, +1 dolů). */
export function moveInOcrOrder(race, unit, id, step) {
  const ids = ocrOrder(race, unit).map((a) => a.id);
  const i = ids.indexOf(id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  race.ocrPlan.order[unit.id] = ids;
}

/** Los pořadí OCR v jednotkách bloku. random() lze podstrčit v testech. */
export function drawOcrOrder(race, block, random = Math.random) {
  for (const u of block.units) {
    const ids = ocrOrder(race, u).map((a) => a.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    race.ocrPlan.order[u.id] = ids;
  }
}

/** Pohlaví ve výsledkové skupině: 'F', 'M', nebo 'X' = společná skupina žen a mužů (MIX). */
export function groupSexes(group) {
  return group.sex === 'X' ? ['F', 'M'] : [group.sex];
}

export function groupOf(race, athlete) {
  return race.config.groups.find((g) => groupSexes(g).includes(athlete.sex) && g.categories.includes(athlete.category)) ?? null;
}

export function categoryOf(race, code) {
  return race.config.categories.find((c) => c.code === code) ?? null;
}

/** Bodové tabulky kategorie. Kategorie může mít vlastní tabulku OCR a plavání (cat.ocr, cat.swim). */
export function rulesFor(race, cat) {
  const r = race.config.rules;
  return { ocr: r[cat.ocr ?? 'ocr'] ?? r.ocr, swim: r[cat.swim ?? 'swim'] ?? r.swim, laserRun: r[cat.laserRun] };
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

/**
 * Výsledky jedné disciplíny ve skupině: pořadí podle bodů disciplíny.
 * Kdo disciplínu nezávodil (prázdné, DNS…), je na konci bez pořadí.
 * U laser-runu navíc finish = handicap + čas (pořadí doběhu, v setinách).
 */
export function disciplineResults(race, group, d) {
  const rows = groupResults(race, group).filter((r) => r.started);
  const done = [];
  const rest = [];
  for (const r of rows) {
    const raw = d === 'fencing' ? r.result.fencing?.points : r.result[d];
    const has = raw !== undefined && raw !== null && String(raw).trim() !== '' && !r.status[d];
    const entry = { ...r, total: r.points[d] ?? 0, groupTotal: r.total, groupPlace: r.place };
    if (d === 'laserRun' && has) {
      const t = parseTime(r.result.laserRun);
      entry.finish = t === null ? null : t + Math.round((r.handicap ?? 0) * 100);
    }
    (has ? done : rest).push(entry);
  }
  return [...rank(done), ...rest.map((r) => ({ ...r, place: null, tie: false }))];
}

/** Handicapová startovka laser-runu: seřazeno podle startu, pak podle bodů. */
export function laserRunStartList(race, group) {
  return groupResults(race, group)
    .filter((r) => r.started && !race.results[r.id]?.excluded)
    .sort((a, b) => a.handicap - b.handicap || b.pointsBeforeLR - a.pointsBeforeLR);
}

/**
 * Rozběhy laser-runu. Výchozí: skupiny se stejnou tabulkou laser-runu (stejná trať)
 * běží v jednom rozběhu, jako v sešitu (J + Open + U19 ženy i muži, pak U17, pak U15).
 * Vrací [{ no, groups, start }] jen se skupinami, ve kterých někdo je.
 */
export function lrRuns(race) {
  const groups = race.config.groups.filter((g) => race.athletes.some((a) => groupOf(race, a)?.id === g.id));
  const tables = [];
  const map = new Map();
  for (const g of groups) {
    const table = categoryOf(race, g.categories[0])?.laserRun ?? '';
    if (!tables.includes(table)) tables.push(table);
    const no = Number(race.lrPlan?.runOf?.[g.id]) || tables.indexOf(table) + 1;
    if (!map.has(no)) map.set(no, { no, groups: [], start: race.lrPlan?.start?.[no] ?? '' });
    map.get(no).groups.push(g);
  }
  return [...map.values()].sort((a, b) => a.no - b.no);
}

/**
 * Startovka jednoho rozběhu: všichni ze skupin rozběhu seřazení podle handicapu.
 * Startovní čísla jdou po skupinách v pořadí podle průběžného pořadí (jako v sešitu).
 * clock = čas startu závodníka (hh:mm:ss), pokud je zadán čas startu rozběhu.
 */
export function lrRunStartList(race, run) {
  let no = 0;
  const all = [];
  for (const g of run.groups) {
    for (const r of laserRunStartList(race, g)) {
      no += 1;
      all.push({ ...r, group: g, startNo: no });
    }
  }
  const base = parseClock(run.start);
  return all
    .sort((a, b) => a.handicap - b.handicap || b.pointsBeforeLR - a.pointsBeforeLR)
    .map((r) => ({ ...r, clock: base === null ? '' : formatClock(base + r.handicap) }));
}

/** "15:00" nebo "15:00:30" -> sekundy od půlnoci, jinak null. */
export function parseClock(text) {
  const m = /^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/.exec(String(text ?? '').trim());
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
}

export function formatClock(sec) {
  const p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(sec / 3600) % 24}:${p(Math.floor(sec / 60) % 60)}:${p(sec % 60)}`;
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
