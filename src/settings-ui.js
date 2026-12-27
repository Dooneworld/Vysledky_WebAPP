// Záložka Nastavení: šablona závodu, kategorie, výsledkové skupiny (slučování MIX),
// bodové tabulky, handicap a zkratky oddílů. Všechno se ukládá do souboru závodu.

import { DISCIPLINES } from './config-cpm.js';
import { TEMPLATES, RULE_LABELS } from './templates.js';
import { parseTime, formatTime } from './time.js';
import { timeToPoints } from './scoring.js';
import { groupOf } from './race.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SEX_LABEL = { F: 'ženy', M: 'muži', X: 'ženy + muži (MIX)' };

/** Čas, za který pravidlo dává zadaný počet bodů (pro kontrolu „500 b = 13:20“). */
export function timeForPoints(rule, points) {
  const { baseTime, basePoints, pointsPerSecond: n } = rule;
  if (points <= basePoints) {
    // Pomalejší než základ: začátek intervalu, ve kterém je přesně tolik bodů.
    const lost = basePoints - points;
    return baseTime + Math.floor(lost / n) * 100 + (lost % n) * Math.floor(100 / n);
  }
  let lo = 0;
  let hi = 360000;
  if (timeToPoints(hi, rule) > points) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (timeToPoints(mid, rule) <= points) hi = mid; else lo = mid + 1;
  }
  return timeToPoints(lo, rule) === points ? lo : null;
}

/** Sloučí skupinu s následující: sjednotí kategorie, různá pohlaví dají MIX. */
export function mergeGroupWithNext(config, index) {
  const a = config.groups[index];
  const b = config.groups[index + 1];
  if (!a || !b) return;
  a.categories = [...new Set([...a.categories, ...b.categories])];
  if (a.sex !== b.sex) a.sex = 'X';
  a.title = `${a.title} + ${b.title}`;
  config.groups.splice(index + 1, 1);
}

export function applyTemplate(race, key) {
  const fresh = TEMPLATES[key].make();
  fresh.swimLanes = race.config.swimLanes;
  race.config = fresh;
}

export function mountSettings(root, { getRace, persist }) {
  const render = () => {
    const race = getRace();
    const c = race.config;
    const ruleNames = Object.keys(c.rules);
    const ruleLabel = (k) => RULE_LABELS[k] ?? k;
    const lrRules = ruleNames.filter((k) => k.startsWith('laserRun'));
    const noGroup = race.athletes.filter((a) => a.category && a.sex && !groupOf(race, a));
    const discKeys = Object.keys(DISCIPLINES);

    root.innerHTML = `
      <h2>Nastavení závodu</h2>
      <p class="muted">Nastavení je součástí souboru závodu. Pro kolo ČPM stačí výchozí šablona.
        Pro klubový závod zvolte šablonu <em>Klubový závod</em> a upravte kategorie, skupiny a tabulky.</p>

      <h3>Šablona</h3>
      <div class="row">
        <select data-template>${Object.entries(TEMPLATES).map(([k, t]) => `<option value="${k}"${c.template === k ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
        <button type="button" data-act="apply-template">Použít šablonu</button>
        <span class="muted">Přepíše kategorie, skupiny, tabulky a zkratky. Závodníci a výsledky zůstanou.</span>
      </div>

      <h3>Výsledkové skupiny</h3>
      ${noGroup.length ? `<div class="msg warn">Bez výsledkové skupiny: ${noGroup.map((a) => esc(`${a.lastName} ${a.firstName} (${a.category}, ${a.sex === 'F' ? 'ž' : 'm'})`)).join(', ')}</div>` : ''}
      <div class="table-wrap"><table class="grid settings"><thead><tr><th>Název na výsledkové listině</th><th>Kategorie</th><th>Pohlaví</th><th></th></tr></thead><tbody>${
        c.groups.map((g, i) => `<tr data-g="${i}">
          <td><input data-gk="title" value="${esc(g.title)}"></td>
          <td class="checks">${c.categories.map((cat) => `<label><input type="checkbox" data-gcat="${esc(cat.code)}"${g.categories.includes(cat.code) ? ' checked' : ''}>${esc(cat.label)}</label>`).join('')}</td>
          <td><select data-gk="sex">${Object.entries(SEX_LABEL).map(([k, l]) => `<option value="${k}"${g.sex === k ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
          <td class="nowrap"><button type="button" class="link" data-act="g-up" title="Posunout nahoru">↑</button><button type="button" class="link" data-act="g-down" title="Posunout dolů">↓</button>
            ${i < c.groups.length - 1 ? '<button type="button" class="link" data-act="g-merge" title="Sloučit s následující skupinou do jedné výsledkové listiny">Sloučit s další</button>' : ''}
            <button type="button" class="link" data-act="g-del">Odebrat</button></td></tr>`).join('')
      }</tbody></table></div>
      <button type="button" data-act="g-add">Přidat skupinu</button>
      <p class="muted">Každá skupina má vlastní výsledkovou listinu, pořadí a handicap do laser-runu.
        Sloučením (MIX) vznikne jedna společná listina, např. když je v kategorii málo závodníků.</p>

      <h3>Kategorie</h3>
      <div class="table-wrap"><table class="grid settings"><thead><tr><th>Kód</th><th>Název</th><th>Kategorie v přihláškách</th><th>Disciplíny</th><th>Tabulka OCR</th><th>Tabulka plavání</th><th>Tabulka laser-runu</th><th>Trať LR</th><th></th></tr></thead><tbody>${
        c.categories.map((cat, i) => `<tr data-c="${i}">
          <td><strong>${esc(cat.code)}</strong></td>
          <td><input data-ck="label" value="${esc(cat.label)}"></td>
          <td><input data-ck="portal" value="${esc(cat.portal ?? '')}" class="short"></td>
          <td class="checks">${discKeys.map((d) => `<label><input type="checkbox" data-cdisc="${d}"${cat.disciplines.includes(d) ? ' checked' : ''}>${DISCIPLINES[d]}</label>`).join('')}</td>
          <td>${ruleSelect('ocr', cat.ocr ?? 'ocr', ruleNames, ruleLabel)}</td>
          <td>${ruleSelect('swim', cat.swim ?? 'swim', ruleNames, ruleLabel)}</td>
          <td>${ruleSelect('laserRun', cat.laserRun, lrRules.length ? lrRules : ruleNames, ruleLabel)}</td>
          <td><input data-ck="lrDistance" value="${esc(cat.lrDistance ?? '')}" class="short"></td>
          <td><button type="button" class="link" data-act="c-del">Odebrat</button></td></tr>`).join('')
      }</tbody></table></div>
      <button type="button" data-act="c-add">Přidat kategorii</button>

      <h3>Bodové tabulky</h3>
      <div class="table-wrap"><table class="grid settings"><thead><tr><th>Tabulka</th><th class="num">Základní čas</th><th class="num">Body za základní čas</th><th class="num">Bodů za 1 s</th><th>Kontrola</th></tr></thead><tbody>${
        ruleNames.map((k) => {
          const r = c.rules[k];
          const target = Math.min(500, r.basePoints);
          const t500 = timeForPoints(r, target);
          return `<tr data-r="${esc(k)}"><td>${esc(ruleLabel(k))}</td>
            <td class="num"><input class="time" data-rk="baseTime" value="${esc(formatTime(r.baseTime))}"></td>
            <td class="num"><input class="short" type="number" data-rk="basePoints" value="${r.basePoints}"></td>
            <td class="num"><input class="short" type="number" min="1" max="100" data-rk="pointsPerSecond" value="${r.pointsPerSecond}"></td>
            <td class="muted">${target} b = ${t500 === null ? '—' : formatTime(t500)}</td></tr>`;
        }).join('')
      }</tbody></table></div>
      <button type="button" data-act="r-add">Přidat tabulku</button>

      <h3>Handicap do laser-runu a družstva</h3>
      <div class="info-grid">
        <label>Sekund za 1 bod ztráty<input type="number" step="0.1" min="0" data-hk="secondsPerPoint" value="${c.handicap.secondsPerPoint}"></label>
        <label>Nejvyšší handicap (s)<input type="number" min="0" data-hk="maxHandicap" value="${c.handicap.maxHandicap ?? ''}"></label>
        <label>Členů družstva<input type="number" min="1" max="6" data-teamsize value="${c.teamSize ?? 2}"></label>
      </div>

      <h3>Zkratky oddílů</h3>
      <p class="muted">Jeden oddíl na řádek: <code>celý název z přihlášek = zkratka na výsledcích</code>. Použijí se při dalším importu přihlášek.</p>
      <textarea data-clubs rows="8">${esc(Object.entries(c.clubAbbreviations ?? {}).map(([k, v]) => `${k} = ${v}`).join('\n'))}</textarea>`;
  };

  function ruleSelect(kind, value, names, label) {
    return `<select data-crule="${kind}">${names.map((k) => `<option value="${esc(k)}"${k === value ? ' selected' : ''}>${esc(label(k))}</option>`).join('')}</select>`;
  }

  root.addEventListener('change', (e) => {
    const race = getRace();
    const c = race.config;
    const el = e.target;
    const gRow = el.closest('[data-g]');
    const cRow = el.closest('[data-c]');
    const rRow = el.closest('[data-r]');
    let rerender = true;
    if (gRow) {
      const g = c.groups[Number(gRow.dataset.g)];
      if (el.dataset.gk) g[el.dataset.gk] = el.value;
      if (el.dataset.gcat) {
        const code = el.dataset.gcat;
        g.categories = el.checked ? [...g.categories, code] : g.categories.filter((x) => x !== code);
        g.categories = c.categories.map((x) => x.code).filter((x) => g.categories.includes(x));
      }
      rerender = !el.dataset.gk || el.dataset.gk === 'sex';
    } else if (cRow) {
      const cat = c.categories[Number(cRow.dataset.c)];
      if (el.dataset.ck) { cat[el.dataset.ck] = el.value.trim(); rerender = false; }
      if (el.dataset.cdisc) {
        const d = el.dataset.cdisc;
        const set = new Set(cat.disciplines);
        if (el.checked) set.add(d); else set.delete(d);
        cat.disciplines = Object.keys(DISCIPLINES).filter((x) => set.has(x));
      }
      if (el.dataset.crule) cat[el.dataset.crule] = el.value;
    } else if (rRow) {
      const r = c.rules[rRow.dataset.r];
      const k = el.dataset.rk;
      if (k === 'baseTime') {
        const t = parseTime(el.value);
        el.classList.toggle('invalid', t === null);
        if (t === null) return;
        r.baseTime = t;
      } else {
        const n = Number(el.value);
        if (!Number.isFinite(n) || (k === 'pointsPerSecond' && n < 1)) { el.classList.add('invalid'); return; }
        r[k] = n;
      }
    } else if (el.dataset.hk) {
      const v = el.value.trim();
      c.handicap[el.dataset.hk] = v === '' ? null : Number(v);
      rerender = false;
    } else if (el.dataset.teamsize !== undefined) {
      c.teamSize = Math.max(1, Math.min(6, Number(el.value) || 2));
      rerender = false;
    } else if (el.dataset.clubs !== undefined) {
      const map = {};
      for (const line of el.value.split('\n')) {
        const i = line.lastIndexOf('=');
        if (i > 0) map[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      }
      c.clubAbbreviations = map;
      rerender = false;
    } else return;
    persist();
    if (rerender) render();
  });

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const race = getRace();
    const c = race.config;
    const gi = Number(btn.closest('[data-g]')?.dataset.g);
    const ci = Number(btn.closest('[data-c]')?.dataset.c);
    switch (btn.dataset.act) {
      case 'apply-template': {
        const key = root.querySelector('[data-template]').value;
        if (!confirm(`Použít šablonu „${TEMPLATES[key].label}“? Současné nastavení se přepíše.`)) return;
        applyTemplate(race, key);
        break;
      }
      case 'g-up': if (gi > 0) [c.groups[gi - 1], c.groups[gi]] = [c.groups[gi], c.groups[gi - 1]]; break;
      case 'g-down': if (gi < c.groups.length - 1) [c.groups[gi + 1], c.groups[gi]] = [c.groups[gi], c.groups[gi + 1]]; break;
      case 'g-merge': mergeGroupWithNext(c, gi); break;
      case 'g-del':
        if (!confirm(`Odebrat skupinu „${c.groups[gi].title}“?`)) return;
        c.groups.splice(gi, 1);
        break;
      case 'g-add':
        c.groups.push({ id: `g-${Date.now().toString(36)}`, title: 'Nová skupina', categories: [], sex: 'F' });
        break;
      case 'c-add': {
        const code = (prompt('Kód nové kategorie (např. U13):') ?? '').trim();
        if (!code) return;
        if (c.categories.some((x) => x.code === code)) { alert('Taková kategorie už je.'); return; }
        const lr = Object.keys(c.rules).find((k) => k.startsWith('laserRun')) ?? 'laserRunU15';
        c.categories.push({ code, portal: code, label: code, disciplines: ['ocr', 'swim', 'laserRun'], laserRun: lr, lrDistance: '' });
        break;
      }
      case 'c-del': {
        const cat = c.categories[ci];
        const n = race.athletes.filter((a) => a.category === cat.code).length;
        if (!confirm(`Odebrat kategorii ${cat.label}?${n ? ` Má ${n} závodníků, ti zůstanou bez kategorie.` : ''}`)) return;
        c.categories.splice(ci, 1);
        c.groups.forEach((g) => { g.categories = g.categories.filter((x) => x !== cat.code); });
        break;
      }
      case 'r-add': {
        const name = (prompt('Název nové tabulky (laser-run začněte slovem laserRun, např. laserRunU11):') ?? '').trim();
        if (!name || c.rules[name]) return;
        c.rules[name] = { baseTime: 60000, basePoints: 500, pointsPerSecond: 1 };
        break;
      }
      default: return;
    }
    persist();
    render();
  });

  return render;
}
