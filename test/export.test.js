import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/race.js';
import { exportSheets, sheetsToCsv } from '../src/export.js';

test('export: výsledky po skupinách, závodníci, CSV', () => {
  const race = createRace();
  race.athletes = [
    { id: 'a', lastName: 'Nová', firstName: 'Eva', sex: 'F', category: 'U15', clubShort: 'TJ "X"', birthDate: '2011-01-01' },
    { id: 'b', lastName: 'Malá', firstName: 'Ida', sex: 'F', category: 'U15', clubShort: 'TJ Y' },
  ];
  race.results = { a: { ocr: '30.00', swim: '1:10.00', laserRun: '7:40.00', penalties: {} } };
  const sheets = exportSheets(race);
  assert.deepEqual(sheets.map((s) => s.name), ['Výsledky', 'Závodníci']);
  const rows = sheets[0].rows;
  assert.equal(rows[0][0], 'U15 – starší žačky');
  assert.deepEqual(rows[2].slice(0, 5), [1, 'Nová Eva', 2011, 'U15', 'TJ "X"']);
  assert.equal(rows[2].at(-1), 355 + 250 + 500);
  assert.equal(rows[3][6], 'nestartoval/a');
  const csv = sheetsToCsv(sheets);
  assert.ok(csv.includes('"TJ ""X"""'));
});
