import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRace, loadRace, swimBlocks, blockHeats, groupResults, swimHeats, laneSeeding, laserRunStartList } from '../src/race.js';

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

test('bloky rozplaveb po kategoriích, ženy a muži nikdy v jedné rozplavbě', () => {
  const race = createRace();
  const mk = (id, category, sex, t) => ({ id, category, sex, swimEntryTime: t });
  race.athletes = [
    mk('o1', 'O', 'F', 6000), mk('j1', 'J', 'F', 6100),
    mk('u1', 'U19', 'F', 6200), mk('u2', 'U19', 'F', 6300),
    mk('m1', 'U19', 'M', 5800), mk('m2', 'U19', 'M', 5900),
  ];
  // Výchozí: open a juniorky spolu (stejná výsledková skupina), U19 ženy a muži zvlášť.
  assert.deepEqual(swimBlocks(race).map((b) => b.units.map((u) => u.id)), [['J|F', 'O|F'], ['U19|F'], ['U19|M']]);
  // Open ženy plavou s U19 ženami i muži U19 ve stejném bloku.
  race.swimPlan.blockOf = { 'O|F': 3, 'U19|F': 3, 'U19|M': 3 };
  race.swimPlan.start = { 3: '10:30' };
  const blocks = swimBlocks(race);
  assert.deepEqual(blocks.map((b) => [b.no, b.units.map((u) => u.id), b.start]), [[1, ['J|F'], ''], [3, ['O|F', 'U19|F', 'U19|M'], '10:30']]);
  const heats = blockHeats(race, blocks[1]);
  assert.deepEqual(heats.map((h) => [h.sex, h.lanes.map((l) => l.athlete.id).sort()]), [['F', ['o1', 'u1', 'u2']], ['M', ['m1', 'm2']]]);
});

test('OCR: výchozí bloky, dvojice v kategorii, ruční pořadí a los', async () => {
  const { ocrBlocks, ocrPairs, moveInOcrOrder, drawOcrOrder, swimUnits } = await import('../src/race.js');
  const race = createRace();
  const ath = (id, category, sex) => ({ id, category, sex });
  race.athletes = [
    ath('f1', 'U17', 'F'), ath('f2', 'U17', 'F'), ath('f3', 'U17', 'F'),
    ath('f4', 'U19', 'F'), ath('m1', 'U17', 'M'), ath('m2', 'U17', 'M'),
    ath('k1', 'U15', 'M'), ath('k2', 'U15', 'F'),
  ];
  const blocks = ocrBlocks(race);
  assert.deepEqual(blocks.map((b) => [b.no, b.units.map((u) => u.id)]), [
    [1, ['U19|F', 'U17|F']], [2, ['U17|M']], [3, ['U15|F', 'U15|M']],
  ]);
  const pairs = ocrPairs(race, blocks[0]).map((p) => [p.no, p.a.id, p.b?.id ?? null]);
  assert.deepEqual(pairs, [[1, 'f4', null], [2, 'f1', 'f2'], [3, 'f3', null]]);
  // U15: ženy před muži, dvojice nesmíchají pohlaví
  assert.deepEqual(ocrPairs(race, blocks[2]).map((p) => [p.a.id, p.b?.id ?? null]), [['k2', null], ['k1', null]]);

  const u17f = swimUnits(race).find((u) => u.id === 'U17|F');
  moveInOcrOrder(race, u17f, 'f3', -1);
  assert.deepEqual(ocrPairs(race, blocks[0]).slice(1).map((p) => [p.a.id, p.b?.id ?? null]), [['f1', 'f3'], ['f2', null]]);
  race.athletes.push(ath('f5', 'U17', 'F'));
  assert.deepEqual(ocrPairs(race, ocrBlocks(race)[0]).slice(1).map((p) => [p.a.id, p.b?.id ?? null]), [['f1', 'f3'], ['f2', 'f5']]);

  drawOcrOrder(race, ocrBlocks(race)[0], () => 0);
  const ids = ocrPairs(race, ocrBlocks(race)[0]).slice(1).flatMap((p) => [p.a.id, p.b?.id]);
  assert.deepEqual([...ids].sort(), ['f1', 'f2', 'f3', 'f5']);

  // Starší soubor závodu bez ocrPlan
  const old = loadRace({ athletes: [], results: {} });
  assert.deepEqual(old.ocrPlan.order, {});
});

test('laser-run: rozběhy podle trati, startovní čísla a časy startu', async () => {
  const { lrRuns, lrRunStartList, groupOf } = await import('../src/race.js');
  const race = createRace();
  race.athletes = [
    { id: 'jm', sex: 'M', category: 'J' }, { id: 'uf', sex: 'F', category: 'U19' },
    { id: 'uf2', sex: 'F', category: 'U19' }, { id: 'u17', sex: 'M', category: 'U17' },
  ];
  race.results = {
    jm: { ocr: '30.00', penalties: {} }, uf: { ocr: '30.00', penalties: {} },
    uf2: { ocr: '32.00', penalties: {} }, u17: { ocr: '30.00', penalties: {} },
  };
  const runs = lrRuns(race);
  assert.deepEqual(runs.map((r) => [r.no, r.groups.map((g) => g.id)]), [[1, ['J-M', 'U19-F']], [2, ['U17-M']]]);
  race.lrPlan.start[1] = '15:00';
  const list = lrRunStartList(race, lrRuns(race)[0]);
  assert.deepEqual(list.map((r) => [r.id, r.startNo, r.handicap, r.clock]),
    [['jm', 1, 0, '15:00:00'], ['uf', 2, 0, '15:00:00'], ['uf2', 3, 6, '15:00:06']]);
  // MIX skupina žen a mužů
  race.config.groups.push({ id: 'MIX', title: 'MIX', categories: ['U15'], sex: 'X' });
  race.config.groups = race.config.groups.filter((g) => !g.id.startsWith('U15-'));
  assert.equal(groupOf(race, { sex: 'F', category: 'U15' }).id, 'MIX');
  assert.equal(groupOf(race, { sex: 'M', category: 'U15' }).id, 'MIX');
});

test('výsledky disciplíny: pořadí podle bodů disciplíny, nezávodící na konci, doběh LR', async () => {
  const { disciplineResults } = await import('../src/race.js');
  const race = createRace();
  race.athletes = [{ id: 'a', sex: 'M', category: 'U15' }, { id: 'b', sex: 'M', category: 'U15' }, { id: 'c', sex: 'M', category: 'U15' }];
  race.results = {
    a: { ocr: '40.00', swim: '1:10.00', laserRun: '7:40.00', penalties: {} },
    b: { ocr: '30.00', swim: '1:20.00', laserRun: '7:30.00', penalties: {} },
    c: { ocr: 'DNS', swim: '1:15.00', penalties: {} },
  };
  const g = race.config.groups.find((x) => x.id === 'U15-M');
  assert.deepEqual(disciplineResults(race, g, 'ocr').map((r) => [r.id, r.place]), [['b', 1], ['a', 2], ['c', null]]);
  const lr = disciplineResults(race, g, 'laserRun');
  assert.deepEqual(lr.map((r) => [r.id, r.place]), [['b', 1], ['a', 2], ['c', null]]);
  const a = lr.find((r) => r.id === 'a');
  assert.equal(a.finish, 46000 + a.handicap * 100);
});
