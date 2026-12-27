// Ověření výpočetního jádra proti sešitu "ČPM výsledky.xlsm" (6. kolo 2026).
// Fixtures obsahují jen čísla a kategorie, žádná jména.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { timeToPoints, scoreAthlete, handicaps, rank } from '../src/scoring.js';
import { RULES, CATEGORIES, HANDICAP, rulesForCategory } from '../src/config-cpm.js';
import { parseTime, formatTime } from '../src/time.js';

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));
const tables = fx('tabulky.json');
const vs = fx('vs-6kolo.json');
const starts = fx('lr-starty-6kolo.json');

// Známé chyby v Excelové tabulce OCR (ruční přepisy na konci tabulky), viz zpráva.
// Známé chyby Excelových tabulek, které jádro záměrně neopakuje:
// - OCR: v celých sekundách 86,00 až 148,00 s jsou v tabulce záporné body (-3 až -189)
//   místo správných 187 až 1. Kdo doběhne OCR přesně na celou sekundu, dostane v Excelu záporné body.
// - Laser-run U15: za 9:41 tabulka pokračuje druhým, nesetříděným blokem s nulami.
//   Takové řádky se nekontrolují (porovnává se jen první setříděný úsek).
// - OCR od 85 s: tabulka vznikla tažením řady a nasčítala zaokrouhlovací chybu, takže
//   hranice bodů leží na .32/.65/.99 místo .33/.66/1.00. Rozdíl je 1 bod jen v těchto setinách.
const isKnownExcelError = (name, h, pts, got) =>
  name === 'ocr' && ((h % 100 === 0 && pts < 0) || (h >= 8500 && [32, 65, 99].includes(h % 100) && got === pts + 1));

for (const [name, rows] of Object.entries(tables)) {
  test(`bodová tabulka ${name} odpovídá Excelu`, () => {
    const rule = RULES[name];
    const bad = [];
    let last = -1;
    for (const [h, pts] of rows) {
      if (h < last) break; // konec setříděného úseku
      last = h;
      if (pts === null) continue;
      const got = timeToPoints(h, rule);
      if (isKnownExcelError(name, h, pts, got)) continue;
      if (got !== pts) bad.push(`${formatTime(h)}: Excel ${pts}, jádro ${got}`);
    }
    assert.deepEqual(bad.slice(0, 10), [], `${bad.length} rozdílů`);
  });
}

test('body všech závodníků 6. kola sedí s listem VS', () => {
  const bad = [];
  vs.forEach((r, i) => {
    const cat = CATEGORIES.find((c) => c.code === r.cat);
    const result = {
      ocr: r.ocr === null ? null : r.ocr / 100,
      swim: r.swim === null ? null : r.swim / 100,
      laserRun: r.lr === null ? null : r.lr / 100,
      fencing: { points: r.fencingPts },
      penalties: { swim: r.swimPen, fencing: r.fencingPen },
    };
    const s = scoreAthlete(result, rulesForCategory(r.cat), cat.disciplines);
    const exp = { ocr: r.ocrPts, swim: r.swimPts, laserRun: r.lrPts ?? 0 };
    for (const d of ['ocr', 'swim', 'laserRun']) {
      if (s.points[d] !== exp[d]) bad.push(`#${i} ${r.cat} ${d}: Excel ${exp[d]}, jádro ${s.points[d]}`);
    }
    if (s.total !== r.total) bad.push(`#${i} ${r.cat} celkem: Excel ${r.total}, jádro ${s.total}`);
  });
  // Jediný rozdíl: laser-run přesně 11:32,00. Excel porovnává časy jako zlomky dne
  // a kvůli zaokrouhlení ho zařadí do řádku 11:31,99 (439 b). Podle pravidla 1 b/s
  // je správně 438 b. Jádro počítá v celých setinách, takže tuhle chybu nemá.
  assert.deepEqual(bad, [
    '#26 U17 laserRun: Excel 439, jádro 438',
    '#26 U17 celkem: Excel 1177, jádro 1176',
  ]);
});

test('handicapové starty laser-runu sedí se startovkami 6. kola', () => {
  // Ve startovkách jsou jen závodníci, kteří laser-run běželi; vedoucí se určuje
  // ze všech závodníků skupiny ve výsledkové listině.
  const groups = {};
  vs.forEach((r, i) => {
    (groups[r.group] ??= []).push({ id: i, pointsBeforeLR: r.total - (r.lrPts ?? 0) });
  });
  const bad = [];
  for (const s of starts) {
    const g = groups[s.group];
    const hc = handicaps(g, HANDICAP);
    const lead = Math.max(...g.map((e) => e.pointsBeforeLR));
    const expected = Math.min(lead - s.pointsBeforeLR, HANDICAP.maxHandicap);
    // Kontrolujeme výpočet i to, že Excelová startovka odpovídá stejnému pravidlu.
    const any = [...hc.values()].includes(s.start);
    if (expected !== s.start || !any) bad.push(`${s.group}: body ${s.pointsBeforeLR}, start Excel ${s.start}, jádro ${expected}`);
  }
  assert.deepEqual(bad, []);
});

test('pořadí: stejný součet = stejné místo a příznak shody', () => {
  const r = rank([
    { id: 'a', total: 1000 }, { id: 'b', total: 1200 }, { id: 'c', total: 1000 }, { id: 'd', total: 900 },
  ]);
  assert.deepEqual(r.map((x) => [x.id, x.place, x.tie]), [['b', 1, false], ['a', 2, true], ['c', 2, true], ['d', 4, false]]);
});

test('DNS a prázdné časy dávají 0 bodů, penalizace se odečítá', () => {
  const s = scoreAthlete(
    { ocr: 'DNS', swim: '1:10.00', laserRun: '', penalties: { swim: 10 } },
    rulesForCategory('U15'), ['ocr', 'swim', 'laserRun'],
  );
  assert.equal(s.points.ocr, 0);
  assert.equal(s.status.ocr, 'DNS');
  assert.equal(s.points.swim, 240);
  assert.equal(s.points.laserRun, 0);
});

test('čtení časů', () => {
  assert.equal(parseTime('1:04.99'), 6499);
  assert.equal(parseTime('64,99'), 6499);
  assert.equal(parseTime('13:34.51'), 81451);
  assert.equal(parseTime('DNF'), null);
  assert.equal(formatTime(81451), '13:34.51');
});

const otherTables = fx('tabulky-dalsi.json');
import { OTHER_RULES } from '../src/config-cpm.js';

for (const name of Object.keys(OTHER_RULES)) {
  test(`starší bodová tabulka ${name} odpovídá Excelu`, () => {
    const bad = otherTables[name]
      .filter(([h, pts]) => pts !== null && timeToPoints(h, OTHER_RULES[name]) !== pts)
      .map(([h, pts]) => `${formatTime(h)}: Excel ${pts}, jádro ${timeToPoints(h, OTHER_RULES[name])}`);
    assert.deepEqual(bad.slice(0, 10), [], `${bad.length} rozdílů`);
  });
}

test('tabulka body -> sekundy pro handicap odpovídá Excelu (1 b = 1 s)', () => {
  // Řádky: [desetiny bodu, setiny sekundy]. Excel hledá přibližně (VLOOKUP …;1).
  const bad = otherTables.handicap.filter(([p10, h]) => h !== p10 * 10 * HANDICAP.secondsPerPoint);
  assert.deepEqual(bad.slice(0, 10), []);
  const hc = handicaps([{ id: 'a', pointsBeforeLR: 1000 }, { id: 'b', pointsBeforeLR: 963 }, { id: 'c', pointsBeforeLR: 850 }], HANDICAP);
  assert.deepEqual([...hc.values()], [0, 37, 90]);
});

test('body všech závodníků 5. kola sedí s listem VS 5', () => {
  const vs5 = fx('vs-5kolo.json');
  const bad = [];
  vs5.forEach((r, i) => {
    const cat = CATEGORIES.find((c) => c.code === r.cat);
    const t = (v, m) => m ?? (v === null ? null : v / 100);
    const result = {
      ocr: t(r.ocr, r.ocrMark), swim: t(r.swim, r.swimMark), laserRun: t(r.lr, r.lrMark),
      fencing: { points: r.fencingPts },
      penalties: { swim: r.swimPen, fencing: r.fencingPen },
    };
    const s = scoreAthlete(result, rulesForCategory(r.cat), cat.disciplines);
    const exp = { ocr: r.ocrPts, swim: r.swimPts, laserRun: r.lrPts ?? 0 };
    for (const d of ['ocr', 'swim', 'laserRun']) {
      if (s.points[d] !== exp[d]) bad.push(`#${i} ${r.cat} ${d}: Excel ${exp[d]}, jádro ${s.points[d]}`);
    }
    // Excel u DNF v OCR a DNS v laser-runu nesečetl celkem (#N/A); tam kontrolujeme jen disciplíny.
    if (r.total !== null && s.total !== r.total) bad.push(`#${i} ${r.cat} celkem: Excel ${r.total}, jádro ${s.total}`);
  });
  assert.deepEqual(bad, []);
});
