import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../src/race.js';
import { suggestTeams, teamResults } from '../src/teams.js';

test('družstva: návrh podle oddílů a součet bodů', () => {
  const race = createRace();
  const a = (id, club) => ({ id, sex: 'M', category: 'U15', clubShort: club });
  race.athletes = [a('d1', 'Dukla'), a('d2', 'Dukla'), a('d3', 'Dukla'), a('d4', 'Dukla'), a('k1', 'Kralupy'), a('k2', 'Kralupy'), a('p1', 'Plzeň')];
  const t = (ocr) => ({ ocr, penalties: {} });
  race.results = { d1: t('30.00'), d2: t('31.00'), d3: t('32.00'), d4: t('33.00'), k1: t('29.00'), k2: t('40.00'), p1: t('20.00') };
  const g = race.config.groups.find((x) => x.id === 'U15-M');
  race.teams = suggestTeams(race, g);
  assert.deepEqual(race.teams.map((x) => [x.name, x.members]), [['Dukla 1', ['d1', 'd2']], ['Dukla 2', ['d3', 'd4']], ['Kralupy', ['k1', 'k2']]]);
  race.teams.push({ id: 'x', groupId: g.id, name: 'Plzeň', members: ['p1'] });
  const res = teamResults(race, g);
  assert.deepEqual(res.map((r) => [r.team.name, r.place, r.total]), [
    ['Dukla 1', 1, 355 + 352], ['Dukla 2', 2, 349 + 346], ['Kralupy', 3, 358 + 325], ['Plzeň', null, 385],
  ]);
});
