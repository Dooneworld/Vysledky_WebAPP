// Záložka Družstva: sestavení družstev a jejich výsledková listina.

import { DISCIPLINES } from './config-cpm.js';
import { groupOf, groupDisciplines } from './race.js';
import { suggestTeams, teamResults } from './teams.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mountTeams(root, { getRace, persist, printHeader, printFooter, athleteName, groupsWithAthletes }) {
  const render = () => {
    const race = getRace();
    race.teams ??= [];
    const size = race.config.teamSize ?? 2;
    const groups = groupsWithAthletes();
    if (!groups.length) { root.querySelector('#teams-edit').innerHTML = '<p class="empty">Nejdřív přidejte závodníky.</p>'; root.querySelector('#teams-list').innerHTML = ''; return; }

    root.querySelector('#teams-edit').innerHTML = groups.map((g) => {
      const athletes = race.athletes.filter((a) => groupOf(race, a)?.id === g.id).sort((a, b) => athleteName(a).localeCompare(athleteName(b), 'cs'));
      const teams = race.teams.filter((t) => t.groupId === g.id);
      const taken = new Set(teams.flatMap((t) => t.members));
      const options = (sel) => `<option value=""></option>${athletes.map((a) => `<option value="${esc(a.id)}"${a.id === sel ? ' selected' : ''}${taken.has(a.id) && a.id !== sel ? ' class="muted"' : ''}>${esc(athleteName(a))} (${esc(a.clubShort)})</option>`).join('')}`;
      return `<details class="team-group" open><summary>${esc(g.title)} <span class="muted">(družstva: ${teams.length})</span></summary>
        <table class="grid settings"><thead><tr><th>Družstvo</th>${Array.from({ length: size }, (_, i) => `<th>${i + 1}. člen</th>`).join('')}<th></th></tr></thead><tbody>${
          teams.map((t) => `<tr data-team="${esc(t.id)}"><td><input data-tk="name" value="${esc(t.name)}"></td>${
            Array.from({ length: size }, (_, i) => `<td><select data-member="${i}">${options(t.members[i])}</select></td>`).join('')
          }<td><button type="button" class="link" data-act="t-del">Odebrat</button></td></tr>`).join('')
        }</tbody></table>
        <button type="button" data-act="t-add" data-group="${esc(g.id)}">Přidat družstvo</button>
        <button type="button" data-act="t-suggest" data-group="${esc(g.id)}">Navrhnout podle oddílů</button></details>`;
    }).join('');

    const withTeams = groups.filter((g) => race.teams.some((t) => t.groupId === g.id && t.members.some(Boolean)));
    root.querySelector('#teams-list').innerHTML = withTeams.length ? withTeams.map((g) => {
      const discs = groupDisciplines(race, g);
      const res = teamResults(race, g);
      const body = res.map((r) => {
        const names = r.members.map((m) => esc(athleteName(m.athlete))).join(' / ');
        const cells = discs.map((d) => `<td class="num muted">${r.members.map((m) => m.status[d] ?? m.points[d]).join(' / ')}</td><td class="num">${r.points[d]}</td>`).join('');
        return `<tr class="${r.tie ? 'tie' : ''}"><td class="num">${r.place ? `${r.place}.` : ''}</td><td>${esc(r.team.name)}${r.complete ? '' : ' <span class="muted">(neúplné)</span>'}</td><td>${names}</td>${cells}<td class="num total">${r.total}</td></tr>`;
      }).join('');
      return `<div class="print-block">${printHeader(`Výsledky družstev – ${g.title}`)}
        <div class="table-wrap"><table class="grid"><thead><tr><th class="num">Poř.</th><th>Družstvo</th><th>Příjmení a jméno</th>${
          discs.map((d) => `<th class="num" colspan="2">${DISCIPLINES[d]}</th>`).join('')}<th class="num">Celkem</th></tr></thead><tbody>${body}</tbody></table></div>
        ${printFooter()}</div>`;
    }).join('') : '<p class="muted">Zatím žádná družstva. Přidejte je ručně nebo je nechte navrhnout podle oddílů.</p>';
  };

  root.addEventListener('change', (e) => {
    const race = getRace();
    const tr = e.target.closest('[data-team]');
    if (!tr) return;
    const team = race.teams.find((t) => t.id === tr.dataset.team);
    if (e.target.dataset.tk) team.name = e.target.value;
    if (e.target.dataset.member !== undefined) {
      const i = Number(e.target.dataset.member);
      team.members[i] = e.target.value;
      team.members = team.members.map((m) => m || '');
      while (team.members.length && !team.members[team.members.length - 1]) team.members.pop();
    }
    persist();
    render();
  });

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const race = getRace();
    const groupId = btn.dataset.group;
    const group = race.config.groups.find((g) => g.id === groupId);
    if (btn.dataset.act === 't-add') {
      race.teams.push({ id: `t-${Date.now().toString(36)}`, groupId, name: 'Nové družstvo', members: [] });
    } else if (btn.dataset.act === 't-suggest') {
      const existing = race.teams.filter((t) => t.groupId === groupId);
      if (existing.length && !confirm(`Nahradit ${existing.length} družstev ve skupině ${group.title} návrhem podle oddílů?`)) return;
      race.teams = [...race.teams.filter((t) => t.groupId !== groupId), ...suggestTeams(race, group)];
    } else if (btn.dataset.act === 't-del') {
      const id = btn.closest('[data-team]').dataset.team;
      race.teams = race.teams.filter((t) => t.id !== id);
    } else return;
    persist();
    render();
  });

  return render;
}
