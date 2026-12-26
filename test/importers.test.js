// Importy přihlášek a šermu na vymyšlených datech (stejná struktura jako skutečné exporty).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importPortalEntries, importCardSys, nameKey, PORTAL_COLUMNS } from '../src/importers.js';
import { CATEGORIES, CLUB_ABBREVIATIONS } from '../src/config-cpm.js';

const portalRows = [
  PORTAL_COLUMNS,
  ['Eliška', 'Nováková', '900001', 'Tělovýchovná jednota Dukla Praha, z.s.', 39516, 46462, 'Žena', 'Aktivní sportovec', 'U19', '1:05'],
  ['Petr', 'Dvořák', '900002', 'PORTHOS', 40591, 46462, 'Muž', 'Aktivní sportovec', 'JUNIOR', '0:58'],
  ['Jan', 'Dvořák', '900003', 'Neznámý klub', 40000, 46462, 'Muž', 'Aktivní sportovec', 'U13', '0:00'],
  [null, null, null, null, null, null, null, null, null, null],
];

test('import přihlášek z portálu', () => {
  const { athletes, warnings } = importPortalEntries(portalRows, { categories: CATEGORIES, clubAbbreviations: CLUB_ABBREVIATIONS });
  assert.equal(athletes.length, 3);
  const [a, b, c] = athletes;
  assert.equal(a.id, '900001');
  assert.equal(a.birthDate, '2008-03-09');
  assert.equal(a.sex, 'F');
  assert.equal(a.category, 'U19');
  assert.equal(a.clubShort, 'TJ Dukla Praha');
  assert.equal(a.swimEntryTime, 6500); // 1:05 = 65 s
  assert.equal(b.category, 'J');
  assert.equal(b.clubShort, 'SK PORTHOS');
  assert.equal(c.category, null);
  assert.equal(c.swimEntryTime, null); // 0:00 = bez času
  assert.equal(c.clubShort, 'Neznámý klub');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /neznámou kategorii „U13“/);
});

test('import přihlášek odmítne jiný soubor', () => {
  assert.throws(() => importPortalEntries([['rank', 'name']], { categories: CATEGORIES }), /Chybí sloupce/);
});

test('jméno se páruje bez diakritiky a bez ohledu na pořadí slov', () => {
  assert.equal(nameKey('NOVÁKOVÁ Eliška'), nameKey('Eliška Nováková'));
  assert.equal(nameKey('NOVAKOVA Eliska'), nameKey('Eliška Nováková'));
});

test('import šermu z CardSysu', () => {
  const { athletes } = importPortalEntries(portalRows, { categories: CATEGORIES });
  const card = [
    ['rank', 'name', 'nation', 'result', 'points', 'club', 'birth'],
    [1, 'NOVAKOVA Eliška', 'Czechia', ' 20/8', ' 250', 'TJ Dukla Praha', 2008],
    [2, 'DVOŘÁK Petr', 'Czechia', ' 18/10', ' 236', 'SK PORTHOS', 2011],
    [3, 'HOST Někdo', 'Germany', ' 1/27', ' 117', 'Berlin', 2009],
  ];
  const { matched, unmatched, warnings } = importCardSys(card, athletes);
  assert.deepEqual(matched, [
    { athleteId: '900001', rank: 1, result: '20/8', points: 250 },
    { athleteId: '900002', rank: 2, result: '18/10', points: 236 },
  ]);
  assert.equal(unmatched.length, 1);
  assert.match(warnings[0], /HOST Někdo: nenalezen/);
});

test('obecná tabulka přihlášek: CSV se středníky, ročník, celé jméno, kategorie podle názvu', async () => {
  const { parseCsv, importGenericEntries } = await import('../src/importers.js');
  const { CATEGORIES } = await import('../src/config-cpm.js');
  const csv = '\uFEFFPříjmení a jméno;Ročník;Pohlaví;Kategorie;Klub;Čas plavání\r\n"Nováková Eva";2011;Ž;U15;TJ Test;1:12.50\r\nNovák Jan;2010;m;Junior;"Klub ""A""";\r\nBez Kategorie;2010;M;U99;;\r\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 4);
  const { athletes, warnings } = importGenericEntries(rows, { categories: CATEGORIES });
  assert.equal(athletes.length, 3);
  assert.deepEqual(athletes.map((a) => [a.lastName, a.firstName, a.sex, a.category, a.birthDate]), [
    ['Nováková', 'Eva', 'F', 'U15', '2011-01-01'], ['Novák', 'Jan', 'M', 'J', '2010-01-01'], ['Bez', 'Kategorie', 'M', null, '2010-01-01'],
  ]);
  assert.equal(athletes[0].swimEntryTime, 7250);
  assert.equal(athletes[1].club, 'Klub "A"');
  assert.equal(warnings.length, 1);
});
