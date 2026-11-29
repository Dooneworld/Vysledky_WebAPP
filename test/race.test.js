import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRace, loadRace, swimBlocks, groupResults, swimHeats, laneSeeding, laserRunStartList } from '../src/race.js';

test('dráhy: nejrychlejší uprostřed', () => {
  assert.deepEqual(laneSeeding(6), [3, 4, 2, 5, 1, 6]);
  assert.deepEqual(laneSeeding(5), [3, 4, 2, 5, 1]);
});

test('rozplavby: rovnoměrně, nejrychlejší poslední, bez času v první', () => {
  const a = (id, t) => ({ id, swimEntryTime: t });
  const list = [a('1', 6000), a('2', 6100), a('3', 6200), a('4', 6300), a('5', 6400), a('6', 6500), a('7', 6600), a('x', null)];
  const heats = swimHeats(list, 6);
  assert.deepEqual(heats.map((h) => h.length), [4, 4]);
  assert.ok(heats[0].some((e) => e.athlete.id === 'x'));
  assert.deepEqual(heats[1].map((e) => [e.athlete.id, e.lane]).sort(), [['1', 3], ['2', 4], ['3', 2], ['4', 5]].sort());
});

test('výsledky skupiny: body, pořadí a handicap', () => {
  const race = createRace();
  race.athletes = [
    { id: 'a', sex: 'M', category: 'U15' },
    { id: 'b', sex: 'M', category: 'U15' },
    { id: 'c', sex: 'F', category: 'U15' },
  ];
  race.results = {
    a: { ocr: '30.00', swim: '1:10.00', laserRun: '7:40.00', penalties: {} },
    b: { ocr: '30.00', swim: '1:20.00', laserRun: '7:00.00', penalties: {} },
  };
  const g = race.config.groups.find((x) => x.id === 'U15-M');
  const res = groupResults(race, g);
  assert.deepEqual(res.map((r) => [r.id, r.total, r.place, r.handicap]), [
    ['a', 355 + 250 + 500, 1, 0],
    ['b', 355 + 200 + 540, 2, 50],
  ]);
  assert.deepEqual(laserRunStartList(race, g).map((r) => r.id), ['a', 'b']);
});

test('soubor závodu: načtení doplní chybějící části', () => {
  const r = loadRace({ athletes: [], info: { name: 'Test' } });
  assert.equal(r.info.name, 'Test');
  assert.equal(r.config.swimLanes, 6);
  assert.throws(() => loadRace({ foo: 1 }), /není soubor závodu/);
});

test('bloky rozplaveb: výchozí po skupinách, sloučení podle čísla bloku', () => {
  const race = createRace();
  const g = (id) => race.config.groups.find((x) => x.id === id);
  const groups = [g('J-F'), g('U19-F'), g('U17-F')];
  assert.deepEqual(swimBlocks(race, groups).map((b) => b.groups.map((x) => x.id)), [['J-F'], ['U19-F'], ['U17-F']]);
  race.swimPlan.blockOf = { 'J-F': 3, 'U19-F': 3 };
  race.swimPlan.start = { 3: '10:30' };
  const blocks = swimBlocks(race, groups);
  assert.deepEqual(blocks.map((b) => [b.no, b.groups.map((x) => x.id), b.start]), [[3, ['J-F', 'U19-F'], '10:30'], [5, ['U17-F'], '']]);
});
