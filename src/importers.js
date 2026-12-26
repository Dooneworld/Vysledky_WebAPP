// Importy dat. Funkce berou tabulku jako pole řádků (pole buněk), takže nezávisí
// na tom, čím se soubor načetl (v prohlížeči i v testech to dělá SheetJS).

import { parseTime } from './time.js';

/** Odstraní diakritiku, sjednotí velikost písmen a mezery. */
export function normalizeName(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Klíč jména nezávislý na pořadí slov ("HOUŠKA Filip" = "Filip Houška"). */
export function nameKey(s) {
  return normalizeName(s).split(' ').filter(Boolean).sort().join(' ');
}

/** Excelové sériové číslo data -> ISO datum (YYYY-MM-DD). */
function excelDateToISO(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    return new Date(ms).toISOString().slice(0, 10);
  }
  if (typeof v === 'string' && v.trim()) {
    const m = v.trim().match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return v.trim();
  }
  return null;
}

/** Přihlášený čas plavání "1:05" znamená 1 min 5 s (ne hodiny jako v Excelu). */
function parseEntryTime(v) {
  const h = parseEntryTimeRaw(v);
  return h ? h : null; // "0:00" na portálu znamená, že čas nebyl zadán
}

function parseEntryTimeRaw(v) {
  if (typeof v === 'number') {
    // Excel ho mohl uložit jako zlomek dne. "1:05" by pak bylo 1 h 5 min, tedy
    // hodiny = minuty a minuty = sekundy.
    const totalMinutes = Math.round(v * 24 * 60);
    return parseTime(`${Math.floor(totalMinutes / 60)}:${totalMinutes % 60}`);
  }
  return parseTime(v);
}

export const PORTAL_COLUMNS = [
  'Jméno', 'Přijmeni', 'Registrační číslo', 'Oddíl', 'Datum narození',
  'Zdravotní prohlídka', 'Pohlaví', 'Členství', 'Kategorie', 'Čas plavání',
];

/**
 * Export přihlášek z portal.pentathlon.cz.
 * Vrací { athletes, warnings }. Neznámé kategorie a chybějící údaje jdou do warnings.
 */
export function importPortalEntries(rows, { categories, clubAbbreviations = {} }) {
  const warnings = [];
  const header = (rows[0] ?? []).map((h) => String(h ?? '').trim());
  const idx = Object.fromEntries(PORTAL_COLUMNS.map((c) => [c, header.indexOf(c)]));
  const missing = PORTAL_COLUMNS.filter((c) => idx[c] < 0);
  if (missing.length) {
    throw new Error(`Soubor nevypadá jako export přihlášek z portálu. Chybí sloupce: ${missing.join(', ')}`);
  }
  const catByPortal = new Map(categories.map((c) => [c.portal.toUpperCase(), c.code]));
  const athletes = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (c) => r[idx[c]];
    const first = String(get('Jméno') ?? '').trim();
    const last = String(get('Přijmeni') ?? '').trim();
    if (!first && !last) return; // prázdný řádek
    const portalCat = String(get('Kategorie') ?? '').trim().toUpperCase();
    const category = catByPortal.get(portalCat) ?? null;
    if (!category) warnings.push(`Řádek ${line}: ${last} ${first} má neznámou kategorii „${get('Kategorie') ?? ''}“.`);
    const sexRaw = normalizeName(get('Pohlaví'));
    const sex = sexRaw.startsWith('z') ? 'F' : sexRaw.startsWith('m') ? 'M' : null;
    if (!sex) warnings.push(`Řádek ${line}: ${last} ${first} nemá vyplněné pohlaví.`);
    const club = String(get('Oddíl') ?? '').trim();
    athletes.push({
      id: String(get('Registrační číslo') ?? '').trim() || `radek-${line}`,
      regNumber: String(get('Registrační číslo') ?? '').trim(),
      firstName: first,
      lastName: last,
      birthDate: excelDateToISO(get('Datum narození')),
      medicalUntil: excelDateToISO(get('Zdravotní prohlídka')),
      sex,
      membership: String(get('Členství') ?? '').trim(),
      category,
      club,
      clubShort: clubAbbreviations[club] ?? club,
      swimEntryTime: parseEntryTime(get('Čas plavání')),
      source: 'portal',
    });
  });
  return { athletes, warnings };
}

/**
 * Export výsledků šermu z CardSysu (sloupce rank, name, nation, result, points, club, birth).
 * Přiřadí body k závodníkům podle jména (bez ohledu na diakritiku a pořadí slov),
 * při shodě více jmen rozhoduje rok narození.
 * Vrací { matched: [{ athleteId, rank, result, points }], unmatched: [řádky], warnings }.
 */
export function importCardSys(rows, athletes) {
  const header = (rows[0] ?? []).map((h) => normalizeName(h));
  const col = (n) => header.indexOf(n);
  const c = { rank: col('rank'), name: col('name'), result: col('result'), points: col('points'), club: col('club'), birth: col('birth') };
  if (c.name < 0 || c.points < 0) throw new Error('Soubor nevypadá jako export z CardSysu (chybí sloupce name a points).');

  const byKey = new Map();
  for (const a of athletes) {
    const k = nameKey(`${a.firstName} ${a.lastName}`);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(a);
  }
  const matched = [];
  const unmatched = [];
  const warnings = [];
  const used = new Set();
  for (const r of rows.slice(1)) {
    const name = String(r[c.name] ?? '').trim();
    if (!name) continue;
    const row = {
      rank: Number(r[c.rank]) || null,
      name,
      result: String(r[c.result] ?? '').trim(),
      points: Number(String(r[c.points] ?? '').trim()),
      club: c.club >= 0 ? String(r[c.club] ?? '').trim() : '',
      birthYear: c.birth >= 0 ? Number(r[c.birth]) || null : null,
    };
    let cands = byKey.get(nameKey(name)) ?? [];
    if (cands.length > 1 && row.birthYear) {
      cands = cands.filter((a) => a.birthDate && Number(a.birthDate.slice(0, 4)) === row.birthYear);
    }
    if (cands.length === 1) {
      const a = cands[0];
      if (used.has(a.id)) warnings.push(`${name} je v exportu šermu dvakrát.`);
      used.add(a.id);
      matched.push({ athleteId: a.id, rank: row.rank, result: row.result, points: row.points });
    } else {
      unmatched.push(row);
      warnings.push(cands.length > 1
        ? `${name}: víc závodníků se stejným jménem, přiřaďte ručně.`
        : `${name}: nenalezen mezi přihlášenými, přiřaďte ručně.`);
    }
  }
  return { matched, unmatched, warnings };
}

/** Sloupce obecné tabulky přihlášek a názvy, pod kterými je poznáme (bez diakritiky). */
export const GENERIC_COLUMNS = {
  lastName: ['prijmeni', 'last name', 'surname', 'prijmeni zavodnika'],
  firstName: ['jmeno', 'first name', 'krestni jmeno'],
  fullName: ['prijmeni a jmeno', 'jmeno a prijmeni', 'zavodnik', 'name'],
  regNumber: ['registracni cislo', 'reg cislo', 'reg c', 'registrace', 'id'],
  birthDate: ['datum narozeni', 'narozen', 'narozena', 'rocnik', 'roc', 'rok narozeni', 'birth'],
  sex: ['pohlavi', 'sex', 'gender', 'z m'],
  category: ['kategorie', 'kat', 'category'],
  club: ['oddil', 'klub', 'club', 'oddil klub'],
  swimEntryTime: ['cas plavani', 'prihlaseny cas', 'plavani', 'swim'],
};

export const GENERIC_TEMPLATE_HEADER = ['Příjmení', 'Jméno', 'Registrační číslo', 'Datum narození', 'Pohlaví', 'Kategorie', 'Oddíl', 'Čas plavání'];

/** Jednoduché čtení CSV (oddělovač ; , nebo tabulátor, uvozovky). Funguje i bez internetu. */
export function parseCsv(text) {
  const t = text.replace(/^\uFEFF/, '');
  const firstLine = t.split(/\r?\n/, 1)[0];
  const delim = [';', '\t', ','].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

/**
 * Obecná tabulka přihlášek (CSV nebo Excel z jakéhokoli zdroje, např. klubový závod).
 * Sloupce se poznají podle názvu v prvním řádku (viz GENERIC_COLUMNS), pořadí je libovolné.
 * Kategorie se páruje podle kódu, názvu nebo kategorie v přihláškách (J, Junior, JUNIOR).
 */
export function importGenericEntries(rows, { categories, clubAbbreviations = {} }) {
  const header = (rows[0] ?? []).map((h) => normalizeName(h));
  const idx = {};
  for (const [key, names] of Object.entries(GENERIC_COLUMNS)) {
    idx[key] = header.findIndex((h) => names.includes(h));
  }
  if (idx.lastName < 0 && idx.fullName < 0) {
    throw new Error('V prvním řádku tabulky chybí sloupec Příjmení (nebo Příjmení a jméno).');
  }
  const catKey = new Map();
  for (const c of categories) {
    for (const k of [c.code, c.label, c.portal]) if (k) catKey.set(normalizeName(k), c.code);
  }
  const warnings = [];
  const athletes = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (k) => (idx[k] >= 0 ? r[idx[k]] : null);
    const str = (k) => String(get(k) ?? '').trim();
    let last = str('lastName');
    let first = str('firstName');
    if (!last && str('fullName')) {
      const parts = str('fullName').split(/\s+/);
      last = parts.shift();
      first = first || parts.join(' ');
    }
    if (!last && !first) return;
    const label = `${last} ${first}`.trim();
    const catRaw = str('category');
    const category = catKey.get(normalizeName(catRaw)) ?? null;
    if (!category) warnings.push(`Řádek ${line}: ${label} má neznámou kategorii „${catRaw}“.`);
    const sexRaw = normalizeName(str('sex'));
    const sex = /^(z|f|w)/.test(sexRaw) ? 'F' : /^m/.test(sexRaw) ? 'M' : null;
    if (!sex) warnings.push(`Řádek ${line}: ${label} nemá vyplněné pohlaví (Ž/M).`);
    let birthDate = excelDateToISO(get('birthDate'));
    if (/^\d{4}$/.test(String(birthDate ?? ''))) birthDate = `${birthDate}-01-01`;
    if (typeof get('birthDate') === 'number' && get('birthDate') > 1900 && get('birthDate') < 2100) birthDate = `${get('birthDate')}-01-01`;
    const club = str('club');
    const reg = str('regNumber');
    athletes.push({
      id: reg || `tabulka-${line}-${normalizeName(label).replace(/ /g, '-')}`,
      regNumber: reg,
      firstName: first,
      lastName: last,
      birthDate,
      sex,
      category,
      club,
      clubShort: clubAbbreviations[club] ?? club,
      swimEntryTime: parseEntryTime(get('swimEntryTime')),
      source: 'table',
    });
  });
  return { athletes, warnings };
}
