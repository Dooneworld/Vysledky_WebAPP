// Soutěž družstev (list DRUŽSTVA v sešitu): družstvo tvoří závodníci jedné výsledkové
// skupiny (v ČPM dva), výsledek je součet jejich bodů po disciplínách a celkem.

import { groupResults, groupDisciplines } from './race.js';
import { rank } from './scoring.js';

/**
 * Navrhne družstva podle oddílů: v každém oddílu seřadí závodníky skupiny podle bodů
 * a skládá je po teamSize (oddíl 1, oddíl 2…). Zbylí jednotlivci družstvo netvoří.
 * ODHAD: v sešitu se družstva zapisují ručně; nevíme, jestli se skládají podle výkonu.
 */
export function suggestTeams(race, group) {
  const size = race.config.teamSize ?? 2;
  const rows = groupResults(race, group);
  const byClub = new Map();
  for (const r of rows) {
    const club = r.athlete.clubShort || r.athlete.club || '';
    if (!club) continue;
    if (!byClub.has(club)) byClub.set(club, []);
    byClub.get(club).push(r);
  }
  const teams = [];
  for (const [club, list] of byClub) {
    const count = Math.floor(list.length / size);
    for (let t = 0; t < count; t++) {
      teams.push({
        id: `t-${group.id}-${club}-${t + 1}`.replace(/\s+/g, '_'),
        groupId: group.id,
        name: count > 1 ? `${club} ${t + 1}` : club,
        members: list.slice(t * size, (t + 1) * size).map((r) => r.id),
      });
    }
  }
  return teams.sort((a, b) => a.name.localeCompare(b.name, 'cs'));
}

/** Výsledky družstev skupiny: [{ team, members: [row], points: {d}, total, place, tie, complete }]. */
export function teamResults(race, group) {
  const size = race.config.teamSize ?? 2;
  const rows = new Map(groupResults(race, group).map((r) => [r.id, r]));
  const discs = groupDisciplines(race, group);
  const all = (race.teams ?? []).filter((t) => t.groupId === group.id && t.members.some(Boolean)).map((team) => {
    const members = team.members.map((id) => rows.get(id)).filter(Boolean);
    const points = Object.fromEntries(discs.map((d) => [d, members.reduce((s, m) => s + (m.points[d] ?? 0), 0)]));
    const total = members.reduce((s, m) => s + m.total, 0);
    return { id: team.id, team, members, points, total, complete: members.length === size };
  });
  const complete = rank(all.filter((t) => t.complete));
  const incomplete = all.filter((t) => !t.complete).map((t) => ({ ...t, place: null, tie: false }));
  return [...complete, ...incomplete];
}
