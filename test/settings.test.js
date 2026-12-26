import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeForPoints, mergeGroupWithNext, applyTemplate } from '../src/settings-ui.js';
import { createRace, groupOf, groupResults } from '../src/race.js';
import { clubConfig } from '../src/templates.js';

test('nastavení: kontrola tabulek 500 b = čas', () => {
  const c = createRace().config;
  assert.equal(timeForPoints(c.rules.laserRunU19, 500), 80000); // 13:20
  assert.equal(timeForPoints(c.rules.laserRunU17, 500), 63000); // 10:30
  assert.equal(timeForPoints(c.rules.swim, 500), 2000);
});

test('nastavení: sloučení skupin do MIX', () => {
  const race = createRace();
  const i = race.config.groups.findIndex((g) => g.id === 'U15-F');
  mergeGroupWithNext(race.config, i);
  const g = race.config.groups[i];
  assert.equal(g.sex, 'X');
  assert.equal(race.config.groups.length, 7);
  race.athletes = [{ id: 'f', sex: 'F', category: 'U15' }, { id: 'm', sex: 'M', category: 'U15' }];
  race.results = { f: { ocr: '30.00', penalties: {} }, m: { ocr: '31.00', penalties: {} } };
  assert.equal(groupOf(race, race.athletes[1]).id, g.id);
  assert.deepEqual(groupResults(race, g).map((r) => [r.id, r.place, r.handicap]), [['f', 1, 0], ['m', 2, 3]]);
});

test('šablona klubového závodu: skupina pro každou kategorii a pohlaví', () => {
  const c = clubConfig();
  assert.equal(c.groups.length, c.categories.length * 2);
  assert.ok(c.categories.some((x) => x.code === 'U13'));
  const race = createRace();
  race.config.swimLanes = 8;
  applyTemplate(race, 'club');
  assert.equal(race.config.template, 'club');
  assert.equal(race.config.swimLanes, 8);
});
