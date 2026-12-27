// Export výsledků do tabulek (listy Excelu). Jen data, zápis souboru dělá SheetJS v prohlížeči.

import { DISCIPLINES } from './config-cpm.js';
import { groupResults, groupDisciplines, groupOf } from './race.js';
import { teamResults } from './teams.js';
import { parseTime, formatTime, statusMark } from './time.js';

const name = (a) => `${a.lastName} ${a.firstName}`.trim();
const year = (a) => (a.birthDate ? Number(a.birthDate.slice(0, 4)) || '' : '');
const perf = (v) => statusMark(v) ?? (parseTime(v) === null ? '' : formatTime(parseTime(v)));

/** Listy pro export: [{ name, rows }], rows = pole řádků (pole buněk). */
export function exportSheets(race) {
  const groups = race.config.groups.filter((g) => race.athletes.some((a) => groupOf(race, a)?.id === g.id));
  const results = [];
  for (const g of groups) {
    const discs = groupDisciplines(race, g);
    results.push([g.title]);
    results.push(['Poř.', 'Příjmení a jméno', 'Roč.', 'Kat.', 'Oddíl', 'Reg. č.',
      ...discs.flatMap((d) => (d === 'fencing' ? ['Šerm V/D', 'Šerm b'] : [`${DISCIPLINES[d]} čas`, `${DISCIPLINES[d]} b`])), 'Celkem']);
    for (const r of groupResults(race, g)) {
      const a = r.athlete;
      const cells = discs.flatMap((d) => {
        const pts = r.status[d] ?? r.points[d];
        return d === 'fencing' ? [r.result.fencing?.result ?? '', pts] : [perf(r.result[d]), pts];
      });
      results.push(r.started
        ? [r.place, name(a), year(a), a.category, a.clubShort, a.regNumber ?? '', ...cells, r.total]
        : ['', name(a), year(a), a.category, a.clubShort, a.regNumber ?? '', 'nestartoval/a']);
    }
    results.push([]);
  }
  const athletes = [['Příjmení', 'Jméno', 'Reg. číslo', 'Datum narození', 'Pohlaví', 'Kategorie', 'Oddíl', 'Výsledková skupina']];
  for (const a of race.athletes) {
    athletes.push([a.lastName, a.firstName, a.regNumber ?? '', a.birthDate ?? '', a.sex === 'F' ? 'Ž' : a.sex === 'M' ? 'M' : '', a.category ?? '', a.clubShort ?? '', groupOf(race, a)?.title ?? '']);
  }
  const sheets = [{ name: 'Výsledky', rows: results }];
  const teams = [];
  for (const g of groups) {
    const res = teamResults(race, g);
    if (!res.length) continue;
    const discs = groupDisciplines(race, g);
    teams.push([g.title]);
    teams.push(['Poř.', 'Družstvo', 'Členové', ...discs.map((d) => DISCIPLINES[d]), 'Celkem']);
    for (const r of res) teams.push([r.place ?? '', r.team.name, r.members.map((m) => name(m.athlete)).join(' / '), ...discs.map((d) => r.points[d]), r.total]);
    teams.push([]);
  }
  if (teams.length) sheets.push({ name: 'Družstva', rows: teams });
  sheets.push({ name: 'Závodníci', rows: athletes });
  return sheets;
}

/** CSV (středníky, UTF-8 s BOM) pro případ, že knihovna Excelu není k dispozici. */
export function sheetsToCsv(sheets) {
  const cell = (v) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + sheets.map((s) => [[s.name], ...s.rows].map((r) => r.map(cell).join(';')).join('\r\n')).join('\r\n\r\n') + '\r\n';
}
