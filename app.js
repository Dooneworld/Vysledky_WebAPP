// Uživatelské rozhraní. Veškerá data jsou v objektu `race`, který se ukládá
// do prohlížeče (localStorage) a na požádání do souboru závodu (JSON).

import {
  createRace, loadRace, groupOf, swimBlocks, ocrBlocks, ocrPairs, moveInOcrOrder, drawOcrOrder, swimUnits, blockHeats, categoryOf, groupResults, groupDisciplines,
  laserRunStartList, disciplineResults, lrRuns, lrRunStartList, swimHeats, resultOf, newAthleteId,
} from './src/race.js';
import { importPortalEntries, importCardSys, importGenericEntries, parseCsv, GENERIC_TEMPLATE_HEADER, nameKey } from './src/importers.js';
import { parseTime, formatTime, formatSeconds, statusMark } from './src/time.js';
import { DISCIPLINES } from './src/config-cpm.js';
import { mountSettings } from './src/settings-ui.js';
import { mountTeams } from './src/teams-ui.js';
import { exportSheets, sheetsToCsv } from './src/export.js';

const STORAGE_KEY = 'cpm-vysledky:zavod';
let race = restore() ?? createRace();
let entryGroupId = race.config.groups[0]?.id;

// ---------- pomocné ----------

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? loadRace(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(race)); } catch { /* soukromé okno apod. */ }
  $('#race-title').textContent = race.info.name || '';
}

function message(kind, text, items = []) {
  const box = document.createElement('div');
  box.className = `msg ${kind}`;
  box.innerHTML = `<button type="button" class="link" aria-label="Zavřít">✕</button>${esc(text)}${
    items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}`;
  box.querySelector('button').onclick = () => box.remove();
  $('#messages').prepend(box);
}

function readSheet(file) {
  return file.arrayBuffer().then((buf) => {
    if (/\.(csv|txt)$/i.test(file.name)) {
      // CSV z českého Excelu bývá ve windows-1250, jinak UTF-8.
      let text = new TextDecoder('utf-8').decode(buf);
      if (text.includes('\uFFFD')) text = new TextDecoder('windows-1250').decode(buf);
      return parseCsv(text);
    }
    if (!window.XLSX) throw new Error('Knihovnu pro čtení Excelu se nepodařilo načíst (chybí internet?).');
    const wb = XLSX.read(buf, { type: 'array' });
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
  });
}

function athleteName(a) { return `${a.lastName} ${a.firstName}`.trim(); }
function byName(a, b) { return athleteName(a).localeCompare(athleteName(b), 'cs'); }
function birthYear(a) { return a.birthDate ? a.birthDate.slice(0, 4) : ''; }

function printHeader(subtitle) {
  const i = race.info;
  return `<div class="print-header">
    <div class="title">${i.name ? esc(i.name) : '<span class="no-print muted">Název závodu vyplňte na záložce Závod</span>'}</div>
    ${i.subtitle ? `<div class="sub">${esc(i.subtitle)}</div>` : ''}
    <div class="sub">${esc([i.date, i.organizer].filter(Boolean).join(' · '))}</div>
    <h3>${esc(subtitle)}</h3>
  </div>`;
}

function printFooter() {
  const i = race.info;
  const parts = [
    i.director && `Ředitel soutěže: ${i.director}`,
    i.referee && `Hlavní rozhodčí: ${i.referee}`,
    i.delegate && `Technický delegát: ${i.delegate}`,
  ].filter(Boolean);
  return `<div class="print-footer">${parts.map((p) => `<span>${esc(p)}</span>`).join('')}
    <span>Vytištěno ${esc(new Date().toLocaleString('cs-CZ'))}</span></div>`;
}

const groupsWithAthletes = () => race.config.groups.filter((g) => race.athletes.some((a) => groupOf(race, a)?.id === g.id));

// ---------- záložky ----------

const renderSettings = mountSettings(document.getElementById('tab-nastaveni'), { getRace: () => race, persist });

const renderTeams = mountTeams(document.getElementById('tab-druzstva'), {
  getRace: () => race, persist, printHeader, printFooter, athleteName, groupsWithAthletes,
});

const renderers = {
  zavod: renderInfo,
  druzstva: renderTeams,
  nastaveni: renderSettings,
  zavodnici: renderAthletes,
  ocr: renderOcr,
  plavani: renderSwim,
  vysledky: renderEntry,
  laserrun: renderLaserRun,
  discipliny: renderDisciplines,
  listina: renderResults,
};
let activeTab = 'zavod';

function showTab(name) {
  activeTab = name;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === `tab-${name}`));
  renderers[name]();
  try { sessionStorage.setItem('cpm-vysledky:tab', name); } catch { /* nic */ }
}

$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (b) showTab(b.dataset.tab);
});
document.addEventListener('click', (e) => { if (e.target.closest('[data-print]')) window.print(); });

// ---------- soubor závodu ----------

$('#btn-new').onclick = () => {
  if (race.athletes.length && !confirm('Založit nový závod? Neuložená data aktuálního závodu se ztratí.')) return;
  race = createRace();
  entryGroupId = race.config.groups[0]?.id;
  persist();
  showTab('zavod');
};

$('#btn-save').onclick = () => {
  const blob = new Blob([JSON.stringify(race, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  const safe = (race.info.name || 'zavod').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').slice(0, 60);
  a.href = URL.createObjectURL(blob);
  a.download = `${safe}.cpm.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};

$('#file-open').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    race = loadRace(JSON.parse(await file.text()));
    entryGroupId = race.config.groups[0]?.id;
    persist();
    message('ok', `Otevřen závod „${race.info.name || file.name}“ (${race.athletes.length} závodníků).`);
    showTab(activeTab);
  } catch (err) {
    message('err', `Soubor se nepodařilo otevřít: ${err.message}`);
  }
};

// ---------- údaje o závodu ----------

function renderInfo() {
  const f = $('#info-form');
  for (const el of f.elements) {
    if (el.name === 'swimLanes') el.value = race.config.swimLanes;
    else if (el.name) el.value = race.info[el.name] ?? '';
  }
}
$('#info-form').addEventListener('submit', (e) => e.preventDefault());
const onInfo = (e) => {
  const el = e.target;
  if (el.name === 'swimLanes') race.config.swimLanes = Math.max(1, Math.min(10, Number(el.value) || 6));
  else race.info[el.name] = el.value;
  persist();
};
$('#info-form').addEventListener('input', onInfo);
$('#info-form').addEventListener('change', onInfo);

// ---------- závodníci ----------

const ATHLETE_FIELDS = [
  ['lastName', 'Příjmení'], ['firstName', 'Jméno'], ['regNumber', 'Reg. číslo'], ['birthDate', 'Narozen'],
  ['sex', 'Pohlaví'], ['category', 'Kategorie'], ['clubShort', 'Oddíl'], ['swimEntryTime', 'Čas plavání'],
];

function renderAthletes() {
  const cats = race.config.categories;
  const list = [...race.athletes].sort((a, b) =>
    (cats.findIndex((c) => c.code === a.category) - cats.findIndex((c) => c.code === b.category))
    || String(a.sex).localeCompare(String(b.sex)) || byName(a, b));
  $('#athlete-count').textContent = race.athletes.length ? `(${race.athletes.length})` : '';
  if (!list.length) {
    $('#athletes').innerHTML = '<tr><td class="empty">Zatím žádní závodníci. Načtěte export přihlášek z portálu nebo je přidejte ručně.</td></tr>';
    return;
  }
  const head = `<tr>${ATHLETE_FIELDS.map(([, l]) => `<th>${l}</th>`).join('')}<th>Skupina</th><th></th></tr>`;
  const rows = list.map((a) => {
    const cell = ([k]) => {
      if (k === 'sex') {
        return `<td><select data-k="sex"><option value=""></option><option value="F"${a.sex === 'F' ? ' selected' : ''}>žena</option><option value="M"${a.sex === 'M' ? ' selected' : ''}>muž</option></select></td>`;
      }
      if (k === 'category') {
        return `<td><select data-k="category"><option value=""></option>${cats.map((c) =>
          `<option value="${esc(c.code)}"${a.category === c.code ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select></td>`;
      }
      if (k === 'swimEntryTime') return `<td><input class="time" data-k="swimEntryTime" value="${esc(formatTime(a.swimEntryTime, { alwaysMinutes: true }))}"></td>`;
      if (k === 'birthDate') return `<td><input data-k="birthDate" type="date" value="${esc(a.birthDate ?? '')}"></td>`;
      return `<td><input data-k="${k}" value="${esc(a[k] ?? '')}"></td>`;
    };
    const g = groupOf(race, a);
    return `<tr data-id="${esc(a.id)}">${ATHLETE_FIELDS.map(cell).join('')}
      <td class="muted" data-f="group">${esc(g?.title ?? '— doplňte kategorii a pohlaví')}</td>
      <td><button type="button" class="link" data-del title="Odebrat">Odebrat</button></td></tr>`;
  }).join('');
  $('#athletes').innerHTML = `<thead>${head}</thead><tbody>${rows}</tbody>`;
}

$('#athletes').addEventListener('change', (e) => {
  const tr = e.target.closest('tr[data-id]');
  const k = e.target.dataset.k;
  if (!tr || !k) return;
  const a = race.athletes.find((x) => x.id === tr.dataset.id);
  let v = e.target.value.trim();
  if (k === 'swimEntryTime') {
    v = v === '' ? null : parseTime(v);
    e.target.classList.toggle('invalid', e.target.value.trim() !== '' && v === null);
  }
  a[k] = v;
  if (k === 'clubShort') a.club = a.club || v;
  $('[data-f="group"]', tr).textContent = groupOf(race, a)?.title ?? '— doplňte kategorii a pohlaví';
  persist();
});

$('#athletes').addEventListener('click', (e) => {
  if (!e.target.closest('[data-del]')) return;
  const id = e.target.closest('tr').dataset.id;
  const a = race.athletes.find((x) => x.id === id);
  if (!confirm(`Odebrat závodníka ${athleteName(a)} včetně jeho výsledků?`)) return;
  race.athletes = race.athletes.filter((x) => x.id !== id);
  delete race.results[id];
  persist();
  renderAthletes();
});

$('#btn-add-athlete').onclick = () => {
  race.athletes.push({ id: newAthleteId(), firstName: '', lastName: '', regNumber: '', birthDate: '', sex: '', category: '', club: '', clubShort: '', swimEntryTime: null, source: 'manual' });
  persist();
  renderAthletes();
  // Nový řádek je bez jména, takže je v seznamu první; začneme psát příjmení.
  $('#athletes tbody tr input[data-k="lastName"]')?.focus();
};

/** Přidá nebo aktualizuje závodníky z importu (podle reg. čísla, jinak podle jména a roku narození). */
function mergeAthletes(athletes) {
  let added = 0;
  let updated = 0;
  const key = (a) => `${nameKey(`${a.firstName} ${a.lastName}`)}|${birthYear(a)}`;
  for (const a of athletes) {
    const existing = race.athletes.find((x) => (a.regNumber && x.regNumber === a.regNumber) || (!a.regNumber && key(x) === key(a)));
    if (existing) { Object.assign(existing, a, { id: existing.id }); updated += 1; } else { race.athletes.push(a); added += 1; }
  }
  persist();
  renderAthletes();
  return `${added} nových${updated ? `, ${updated} aktualizováno` : ''}`;
}

async function importEntries(file, importer, label) {
  if (!file) return;
  try {
    const { athletes, warnings } = importer(await readSheet(file), race.config);
    message(warnings.length ? 'warn' : 'ok', `Načteno ${label}: ${mergeAthletes(athletes)}.`, warnings);
  } catch (err) {
    message('err', `Import přihlášek se nepovedl: ${err.message}`);
  }
}

$('#file-portal').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; importEntries(f, importPortalEntries, 'z portálu'); };
$('#file-generic').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; importEntries(f, importGenericEntries, 'z tabulky'); };
$('#btn-template').onclick = () => {
  const sample = ['Nováková', 'Eva', '', '2011-05-01', 'Ž', 'U15', 'TJ Příklad', '1:15.00'];
  const csv = '\uFEFF' + [GENERIC_TEMPLATE_HEADER, sample].map((r) => r.join(';')).join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'prihlasky-vzor.csv';
  a.click();
  URL.revokeObjectURL(a.href);
};

// ---------- startovka plavání ----------

function renderSwim() {
  const units = swimUnits(race);
  if (!units.length) {
    $('#swim-plan').innerHTML = '';
    $('#swim-list').innerHTML = '<p class="empty">Nejdřív přidejte závodníky.</p>';
    return;
  }
  const blocks = swimBlocks(race, units);
  const maxNo = Math.max(units.length, ...blocks.map((b) => b.no));
  // Nastavení: která kategorie plave v kterém bloku.
  $('#swim-plan').innerHTML = `<table class="grid plan"><thead><tr><th>Kategorie</th><th class="num">Počet</th><th>Plave v bloku</th></tr></thead><tbody>${
    units.map((u) => {
      const no = blocks.find((b) => b.units.includes(u)).no;
      const count = race.athletes.filter((a) => a.category === u.category && a.sex === u.sex).length;
      return `<tr><td>${esc(u.title)}</td><td class="num">${count}</td><td><select data-block-of="${esc(u.id)}">${
        Array.from({ length: maxNo }, (_, i) => `<option value="${i + 1}"${i + 1 === no ? ' selected' : ''}>${i + 1}. blok</option>`).join('')
      }</select></td></tr>`;
    }).join('')
  }</tbody></table>
  <p class="muted">Kategorie se stejným číslem bloku plavou společně. Ženy a muži jsou vždy v samostatných rozplavbách.</p>`;

  let heatNo = 0;
  $('#swim-list').innerHTML = blocks.map((b) => {
    const mixed = b.units.length > 1;
    const heatHtml = blockHeats(race, b).map(({ sex, lanes }) => {
      heatNo += 1;
      return `<div><h3>${heatNo}. rozplavba – ${sex === 'F' ? 'ženy' : 'muži'}</h3><table class="grid"><thead><tr><th class="num">Dráha</th><th>Příjmení a jméno</th><th>Roč.</th>${mixed ? '<th>Kat.</th>' : ''}<th>Oddíl</th><th class="num">Přihl. čas</th><th class="num">Čas</th></tr></thead><tbody>${
        lanes.map(({ athlete: a, lane }) => `<tr><td class="num">${lane}</td><td>${esc(athleteName(a))}</td><td>${esc(birthYear(a))}</td>${mixed ? `<td>${esc(a.category)}</td>` : ''}<td>${esc(a.clubShort)}</td><td class="num">${esc(formatTime(a.swimEntryTime, { alwaysMinutes: true }))}</td><td></td></tr>`).join('')
      }</tbody></table></div>`;
    }).join('');
    const title = b.units.map((u) => u.title).join(' + ');
    return `<div class="print-block">${printHeader(`Startovní listina plavání – ${title}`)}
      <div class="block-start">Start: <input class="time no-print" data-block-start="${b.no}" value="${esc(b.start)}" placeholder="hh:mm"><span class="print-only">${esc(b.start || '______')}</span></div>
      <div class="heats">${heatHtml}</div>${printFooter()}</div>`;
  }).join('');
}

$('#tab-plavani').addEventListener('change', (e) => {
  const g = e.target.dataset.blockOf;
  const st = e.target.dataset.blockStart;
  if (g) { race.swimPlan.blockOf[g] = Number(e.target.value); persist(); renderSwim(); }
  if (st) { race.swimPlan.start[st] = e.target.value.trim(); persist(); }
});

// ---------- startovka OCR ----------

function renderOcr() {
  const units = swimUnits(race);
  if (!units.length) {
    $('#ocr-plan').innerHTML = '';
    $('#ocr-list').innerHTML = '<p class="empty">Nejdřív přidejte závodníky.</p>';
    return;
  }
  const blocks = ocrBlocks(race, units);
  const maxNo = Math.max(units.length, ...blocks.map((b) => b.no));
  $('#ocr-plan').innerHTML = `<table class="grid plan"><thead><tr><th>Kategorie</th><th class="num">Počet</th><th>Běží v bloku</th></tr></thead><tbody>${
    units.map((u) => {
      const no = blocks.find((b) => b.units.includes(u)).no;
      const count = race.athletes.filter((a) => a.category === u.category && a.sex === u.sex).length;
      return `<tr><td>${esc(u.title)}</td><td class="num">${count}</td><td><select data-ocr-block-of="${esc(u.id)}">${
        Array.from({ length: maxNo }, (_, i) => `<option value="${i + 1}"${i + 1 === no ? ' selected' : ''}>${i + 1}. blok</option>`).join('')
      }</select></td></tr>`;
    }).join('')
  }</tbody></table>
  <p class="muted">Dvojice jsou vždy ze stejné kategorie a pohlaví. Výchozí je pořadí přihlášení;
    tlačítkem <em>Rozlosovat</em> nebo šipkami ↑↓ u jmen ho změníte.</p>`;

  $('#ocr-list').innerHTML = blocks.map((b) => {
    const pairs = ocrPairs(race, b);
    const title = b.units.map((u) => u.title).join(' + ');
    let prevUnit = null;
    const rows = pairs.map((p) => {
      const sep = prevUnit && prevUnit !== p.unit ? ' class="unit-start"' : '';
      prevUnit = p.unit;
      const move = (a) => (a ? ` <span class="no-print move"><button type="button" class="link" data-ocr-move="-1" data-unit="${esc(p.unit.id)}" data-id="${esc(a.id)}" title="Posunout nahoru">↑</button><button type="button" class="link" data-ocr-move="1" data-unit="${esc(p.unit.id)}" data-id="${esc(a.id)}" title="Posunout dolů">↓</button></span>` : '');
      const cell = (a, lane) => `<td class="num">${lane}</td><td>${a ? esc(athleteName(a)) + move(a) : ''}</td><td>${a ? esc(birthYear(a)) : ''}</td><td>${a ? esc(a.category) : ''}</td><td>${a ? esc(a.clubShort) : ''}</td><td></td><td></td>`;
      return `<tr${sep}><td class="num" rowspan="2">${p.no}</td>${cell(p.a, 'A')}</tr><tr>${cell(p.b, 'B')}</tr>`;
    }).join('');
    return `<div class="print-block">${printHeader(`Startovní listina OCR – ${title}`)}
      <div class="block-start">Start: <input class="time no-print" data-ocr-start="${b.no}" value="${esc(b.start)}" placeholder="hh:mm"><span class="print-only">${esc(b.start || '______')}</span>
        <button type="button" class="no-print" data-ocr-draw="${b.no}">Rozlosovat</button></div>
      <table class="grid ocr"><thead><tr><th class="num">Dvojice</th><th class="num">Dráha</th><th>Příjmení a jméno</th><th>Roč.</th><th>Kat.</th><th>Oddíl</th><th class="num">Čas</th><th class="num">Pen.</th></tr></thead><tbody>${rows}</tbody></table>
      ${printFooter()}</div>`;
  }).join('');
}

$('#tab-ocr').addEventListener('change', (e) => {
  const g = e.target.dataset.ocrBlockOf;
  const st = e.target.dataset.ocrStart;
  if (g) { race.ocrPlan.blockOf[g] = Number(e.target.value); persist(); renderOcr(); }
  if (st) { race.ocrPlan.start[st] = e.target.value.trim(); persist(); }
});

$('#tab-ocr').addEventListener('click', (e) => {
  const mv = e.target.closest('[data-ocr-move]');
  const dr = e.target.closest('[data-ocr-draw]');
  if (mv) {
    const unit = swimUnits(race).find((u) => u.id === mv.dataset.unit);
    if (unit) moveInOcrOrder(race, unit, mv.dataset.id, Number(mv.dataset.ocrMove));
  } else if (dr) {
    const block = ocrBlocks(race).find((b) => b.no === Number(dr.dataset.ocrDraw));
    if (!block || !confirm('Rozlosovat pořadí dvojic v tomto bloku? Dosavadní pořadí se přepíše.')) return;
    drawOcrOrder(race, block);
  } else return;
  persist();
  renderOcr();
});

// ---------- zadávání výsledků ----------

const ENTRY_COLS = {
  ocr: [['ocr', 'OCR čas', 'time'], ['pen:ocr', 'Pen.', 'small']],
  fencing: [['fencingResult', 'Šerm V/D', 'small'], ['fencingPoints', 'Šerm b', 'small']],
  swim: [['swim', 'Plavání čas', 'time'], ['pen:swim', 'Pen.', 'small']],
  laserRun: [['laserRun', 'LR čas', 'time'], ['pen:laserRun', 'Pen.', 'small']],
};

let entryOrder = 'name';

/** Pořadí a označení startu pro zadávání podle startovky: Map id -> { i, label }. */
function startOrder(kind) {
  const map = new Map();
  let i = 0;
  if (kind === 'ocr') {
    for (const b of ocrBlocks(race)) {
      for (const p of ocrPairs(race, b)) {
        if (p.a) map.set(p.a.id, { i: i++, label: `${b.no}/${p.no}A` });
        if (p.b) map.set(p.b.id, { i: i++, label: `${b.no}/${p.no}B` });
      }
    }
  } else if (kind === 'swim') {
    let heat = 0;
    for (const b of swimBlocks(race)) {
      for (const h of blockHeats(race, b)) {
        heat += 1;
        for (const { athlete, lane } of h.lanes) map.set(athlete.id, { i: i++, label: `R${heat}/${lane}` });
      }
    }
  } else if (kind === 'laserRun') {
    for (const run of lrRuns(race)) {
      for (const r of lrRunStartList(race, run)) map.set(r.id, { i: i++, label: `${run.no}/č.${r.startNo}` });
    }
  }
  return map;
}

function renderEntry() {
  const groups = groupsWithAthletes();
  const sel = $('#entry-group');
  if (!groups.length) {
    sel.innerHTML = '';
    $('#entry').innerHTML = '<tr><td class="empty">Nejdřív přidejte závodníky.</td></tr>';
    return;
  }
  if (!groups.some((g) => g.id === entryGroupId)) entryGroupId = groups[0].id;
  sel.innerHTML = groups.map((g) => {
    const n = race.athletes.filter((a) => groupOf(race, a)?.id === g.id).length;
    return `<button type="button" data-group="${esc(g.id)}" class="${g.id === entryGroupId ? 'active' : ''}">${esc(g.title)} <span class="count">${n}</span></button>`;
  }).join('');
  const group = groups.find((g) => g.id === entryGroupId);
  const discs = groupDisciplines(race, group);
  const orders = [['name', 'podle jména'], ...[['ocr', 'podle startovky OCR'], ['swim', 'podle rozplaveb'], ['laserRun', 'podle startu laser-runu']].filter(([d]) => discs.includes(d))];
  if (!orders.some(([k]) => k === entryOrder)) entryOrder = 'name';
  $('#entry-order').innerHTML = `Řadit: ${orders.map(([k, l]) => `<button type="button" class="link${k === entryOrder ? ' active' : ''}" data-order="${k}">${l}</button>`).join(' · ')}`;
  const so = entryOrder === 'name' ? null : startOrder(entryOrder);
  const rows = race.athletes.filter((a) => groupOf(race, a)?.id === group.id).sort(byName);
  if (so) rows.sort((a, b) => (so.get(a.id)?.i ?? 1e9) - (so.get(b.id)?.i ?? 1e9));
  const head = `<tr>${so ? '<th>Start</th>' : ''}<th>Příjmení a jméno</th><th>Kat.</th><th>Oddíl</th>${discs.map((d) =>
    ENTRY_COLS[d].map(([, l]) => `<th class="num">${l}</th>`).join('') + (d === 'fencing' ? '' : `<th class="num">${DISCIPLINES[d]} b</th>`)).join('')
  }<th class="num">Celkem</th><th class="num">Poř.</th><th class="num">Handicap</th></tr>`;
  const body = rows.map((a) => {
    const r = race.results[a.id] ?? { penalties: {} };
    const val = (key) => {
      if (key === 'fencingResult') return r.fencing?.result ?? '';
      if (key === 'fencingPoints') return r.fencing?.points ?? '';
      if (key.startsWith('pen:')) return r.penalties?.[key.slice(4)] ?? '';
      return r[key] ?? '';
    };
    return `<tr data-id="${esc(a.id)}">${so ? `<td class="muted">${esc(so.get(a.id)?.label ?? '')}</td>` : ''}<td>${esc(athleteName(a))}</td><td>${esc(a.category)}</td><td>${esc(a.clubShort)}</td>${
      discs.map((d) => ENTRY_COLS[d].map(([key, , cls]) =>
        `<td><input class="${cls}" data-key="${key}" value="${esc(val(key))}"></td>`).join('') + (d === 'fencing' ? '' : `<td class="num" data-f="pts-${d}"></td>`)).join('')
    }<td class="num total" data-f="total"></td><td class="num" data-f="place"></td><td class="num" data-f="hc"></td></tr>`;
  }).join('');
  $('#entry').innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
  refreshEntryNumbers();
}

function refreshEntryNumbers() {
  const group = race.config.groups.find((g) => g.id === entryGroupId);
  if (!group) return;
  for (const r of groupResults(race, group)) {
    const tr = $(`#entry tr[data-id="${CSS.escape(r.id)}"]`);
    if (!tr) continue;
    for (const [d, p] of Object.entries(r.points)) {
      const td = $(`[data-f="pts-${d}"]`, tr);
      if (td) td.textContent = r.status[d] ?? p;
    }
    $('[data-f="total"]', tr).textContent = r.total;
    $('[data-f="place"]', tr).textContent = r.place ? `${r.place}.` : '';
    $('[data-f="hc"]', tr).textContent = r.handicap === null ? '' : formatSeconds(r.handicap);
    tr.classList.toggle('tie', r.tie);
  }
}

$('#entry-order').addEventListener('click', (e) => {
  const b = e.target.closest('[data-order]');
  if (b) { entryOrder = b.dataset.order; renderEntry(); }
});

$('#entry-group').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-group]');
  if (b) { entryGroupId = b.dataset.group; renderEntry(); }
});

$('#entry').addEventListener('change', (e) => {
  const tr = e.target.closest('tr[data-id]');
  const key = e.target.dataset.key;
  if (!tr || !key) return;
  const r = resultOf(race, tr.dataset.id);
  const raw = e.target.value.trim();
  let ok = true;
  if (key === 'fencingResult' || key === 'fencingPoints') {
    r.fencing ??= {};
    if (key === 'fencingPoints') { ok = raw === '' || Number.isFinite(Number(raw)); r.fencing.points = raw === '' ? null : Number(raw); }
    else r.fencing.result = raw;
  } else if (key.startsWith('pen:')) {
    r.penalties ??= {};
    ok = raw === '' || Number.isFinite(Number(raw));
    if (raw === '') delete r.penalties[key.slice(4)]; else r.penalties[key.slice(4)] = Number(raw);
  } else {
    ok = raw === '' || parseTime(raw) !== null || statusMark(raw) !== null;
    r[key] = statusMark(raw) ?? raw;
    if (statusMark(raw)) e.target.value = statusMark(raw);
  }
  e.target.classList.toggle('invalid', !ok);
  persist();
  refreshEntryNumbers();
});

// Enter skočí na stejné pole o řádek níž (rychlé zadávání po disciplínách).
$('#entry').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.dataset.key) return;
  e.preventDefault();
  const next = e.target.closest('tr').nextElementSibling?.querySelector(`[data-key="${e.target.dataset.key}"]`);
  e.target.dispatchEvent(new Event('change', { bubbles: true }));
  next?.focus();
  next?.select();
});

$('#file-cardsys').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const rows = await readSheet(file);
    const { matched, warnings } = importCardSys(rows, race.athletes);
    for (const m of matched) {
      resultOf(race, m.athleteId).fencing = { points: m.points, result: m.result, rank: m.rank };
    }
    persist();
    renderEntry();
    message(warnings.length ? 'warn' : 'ok', `Šerm z CardSysu: přiřazeno ${matched.length} závodníků.`, warnings);
  } catch (err) {
    message('err', `Import šermu se nepovedl: ${err.message}`);
  }
};

// ---------- startovka laser-runu ----------

function renderLaserRun() {
  const runs = lrRuns(race);
  if (!runs.length) { $('#lr-plan').innerHTML = ''; $('#lr-list').innerHTML = '<p class="empty">Nejdřív přidejte závodníky.</p>'; return; }
  const groups = runs.flatMap((r) => r.groups);
  const maxNo = Math.max(groups.length, ...runs.map((r) => r.no));
  $('#lr-plan').innerHTML = `<table class="grid plan"><thead><tr><th>Skupina</th><th>Trať</th><th>Běží v rozběhu</th></tr></thead><tbody>${
    groups.map((g) => {
      const no = runs.find((r) => r.groups.includes(g)).no;
      return `<tr><td>${esc(g.title)}</td><td>${esc(categoryOf(race, g.categories[0])?.lrDistance ?? '')}</td><td><select data-run-of="${esc(g.id)}">${
        Array.from({ length: maxNo }, (_, i) => `<option value="${i + 1}"${i + 1 === no ? ' selected' : ''}>${i + 1}. rozběh</option>`).join('')
      }</select></td></tr>`;
    }).join('')
  }</tbody></table>
  <p class="muted">Skupiny ve stejném rozběhu startují společně (MIX), handicap se ale počítá v každé skupině zvlášť
    od jejího vedoucího. Ztráta 1 bodu = ${race.config.handicap.secondsPerPoint} s, nejvýše ${race.config.handicap.maxHandicap} s.</p>`;

  $('#lr-list').innerHTML = runs.map((run) => {
    const list = lrRunStartList(race, run);
    const mixed = run.groups.length > 1;
    const dist = [...new Set(run.groups.map((g) => categoryOf(race, g.categories[0])?.lrDistance).filter(Boolean))].join(', ');
    const title = `${run.no}. rozběh – ${run.groups.map((g) => g.title).join(' + ')}${dist ? ` (${dist})` : ''}`;
    return `<div class="print-block">${printHeader(`Startovní listina laser-run – ${title}`)}
      <div class="block-start">Start rozběhu: <input class="time no-print" data-run-start="${run.no}" value="${esc(run.start)}" placeholder="hh:mm"><span class="print-only">${esc(run.start || '______')}</span></div>
      <table class="grid"><thead><tr><th class="num">St. č.</th><th>Příjmení a jméno</th><th>Kat.</th>${mixed ? '<th>Skupina</th>' : ''}<th>Oddíl</th><th class="num">Body před LR</th><th class="num">Handicap</th><th class="num">Čas startu</th></tr></thead><tbody>${
        list.map((r) => `<tr><td class="num">${r.startNo}</td><td>${esc(athleteName(r.athlete))}</td><td>${esc(r.athlete.category)}</td>${mixed ? `<td>${esc(r.group.title)}</td>` : ''}<td>${esc(r.athlete.clubShort)}</td><td class="num">${r.pointsBeforeLR}</td><td class="num">+${formatSeconds(r.handicap)}</td><td class="num">${esc(r.clock)}</td></tr>`).join('')
      }</tbody></table>
      ${printFooter()}</div>`;
  }).join('');
}

$('#tab-laserrun').addEventListener('change', (e) => {
  const g = e.target.dataset.runOf;
  const st = e.target.dataset.runStart;
  if (g) race.lrPlan.runOf[g] = Number(e.target.value);
  if (st) race.lrPlan.start[st] = e.target.value.trim();
  if (g || st) { persist(); renderLaserRun(); }
});

// ---------- výsledková listina ----------

function renderResults() {
  const groups = groupsWithAthletes();
  if (!groups.length) { $('#results-list').innerHTML = '<p class="empty">Nejdřív přidejte závodníky.</p>'; return; }
  $('#results-list').innerHTML = groups.map((g) => {
    const discs = groupDisciplines(race, g);
    const rows = groupResults(race, g);
    const discHead = discs.map((d) => (d === 'fencing'
      ? '<th class="num">Šerm V/D</th><th class="num">Šerm b</th>'
      : `<th class="num">${DISCIPLINES[d]} čas</th><th class="num">${DISCIPLINES[d]} b</th>`)).join('');
    const body = rows.map((r) => {
      const a = r.athlete;
      const res = r.result;
      const cells = discs.map((d) => {
        const pts = r.status[d] ?? r.points[d];
        const pen = res.penalties?.[d] ? ` <span class="muted">(−${res.penalties[d]})</span>` : '';
        if (d === 'fencing') return `<td class="num">${esc(res.fencing?.result ?? '')}</td><td class="num">${pts}${pen}</td>`;
        const t = statusMark(res[d]) ?? (parseTime(res[d]) === null ? '' : formatTime(parseTime(res[d])));
        return `<td class="num">${esc(t)}</td><td class="num">${pts}${pen}</td>`;
      }).join('');
      if (!r.started) {
        return `<tr><td class="num"></td><td>${esc(athleteName(a))}</td><td>${esc(birthYear(a))}</td><td>${esc(a.category)}</td><td>${esc(a.clubShort)}</td><td colspan="${discs.length * 2 + 1}" class="muted">nestartoval/a</td></tr>`;
      }
      return `<tr class="${r.tie ? 'tie' : ''}"><td class="num">${r.place}.</td><td>${esc(athleteName(a))}</td><td>${esc(birthYear(a))}</td><td>${esc(a.category)}</td><td>${esc(a.clubShort)}</td>${cells}<td class="num total">${r.total}</td></tr>`;
    }).join('');
    return `<div class="print-block">${printHeader(`Výsledková listina – ${g.title}`)}
      <div class="table-wrap"><table class="grid"><thead><tr><th class="num">Poř.</th><th>Příjmení a jméno</th><th>Roč.</th><th>Kat.</th><th>Oddíl</th>${discHead}<th class="num">Celkem</th></tr></thead><tbody>${body}</tbody></table></div>
      ${rows.some((r) => r.tie) ? '<p class="muted no-print">Žlutě jsou závodníci se stejným součtem bodů.</p>' : ''}
      ${printFooter()}</div>`;
  }).join('');
}

// ---------- výsledky disciplín ----------

let disciplineSel = 'ocr';

function renderDisciplines() {
  const groups = groupsWithAthletes();
  const used = Object.keys(DISCIPLINES).filter((d) => groups.some((g) => groupDisciplines(race, g).includes(d)));
  if (!used.length) { $('#disc-switch').innerHTML = ''; $('#disc-list').innerHTML = '<p class="empty">Nejdřív přidejte závodníky.</p>'; return; }
  if (!used.includes(disciplineSel)) disciplineSel = used[0];
  $('#disc-switch').innerHTML = used.map((d) => `<button type="button" data-disc="${d}" class="${d === disciplineSel ? 'active' : ''}">${DISCIPLINES[d]}</button>`).join('');
  const d = disciplineSel;
  const isLR = d === 'laserRun';
  $('#disc-list').innerHTML = groups.filter((g) => groupDisciplines(race, g).includes(d)).map((g) => {
    const rows = disciplineResults(race, g, d);
    const perfHead = d === 'fencing' ? '<th class="num">V/D</th>' : '<th class="num">Čas</th>';
    const body = rows.map((r) => {
      const res = r.result;
      const perf = d === 'fencing' ? esc(res.fencing?.result ?? '')
        : esc(statusMark(res[d]) ?? (parseTime(res[d]) === null ? '' : formatTime(parseTime(res[d]))));
      const pen = res.penalties?.[d] ? `−${res.penalties[d]}` : '';
      const pts = r.status[d] ?? (r.place === null ? '' : r.total);
      return `<tr class="${r.tie ? 'tie' : ''}"><td class="num">${r.place ? `${r.place}.` : ''}</td><td>${esc(athleteName(r.athlete))}</td><td>${esc(birthYear(r.athlete))}</td><td>${esc(r.athlete.category)}</td><td>${esc(r.athlete.clubShort)}</td><td class="num">${perf}</td><td class="num">${pen}</td><td class="num total">${pts}</td>${
        isLR ? `<td class="num">${r.finish == null ? '' : formatTime(r.finish)}</td><td class="num">${r.groupPlace ? `${r.groupPlace}.` : ''}</td>` : ''}</tr>`;
    }).join('');
    return `<div class="print-block">${printHeader(`Výsledky ${DISCIPLINES[d]} – ${g.title}`)}
      <div class="table-wrap"><table class="grid"><thead><tr><th class="num">Poř.</th><th>Příjmení a jméno</th><th>Roč.</th><th>Kat.</th><th>Oddíl</th>${perfHead}<th class="num">Pen.</th><th class="num">Body</th>${
        isLR ? '<th class="num">Handicap + čas</th><th class="num">Celkové poř.</th>' : ''}</tr></thead><tbody>${body}</tbody></table></div>
      ${printFooter()}</div>`;
  }).join('');
}

$('#disc-switch').addEventListener('click', (e) => {
  const b = e.target.closest('[data-disc]');
  if (b) { disciplineSel = b.dataset.disc; renderDisciplines(); }
});

// ---------- export ----------

function safeFileName() {
  return (race.info.name || 'zavod').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').slice(0, 60);
}

$('#btn-export').onclick = () => {
  const sheets = exportSheets(race);
  if (window.XLSX) {
    const wb = XLSX.utils.book_new();
    for (const sh of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sh.rows), sh.name.slice(0, 31));
    XLSX.writeFile(wb, `${safeFileName()}-vysledky.xlsx`);
    return;
  }
  // Bez knihovny Excelu (offline) aspoň CSV, které Excel otevře.
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([sheetsToCsv(sheets)], { type: 'text/csv;charset=utf-8' }));
  a.download = `${safeFileName()}-vysledky.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  message('warn', 'Knihovna pro Excel není načtená (chybí internet?), výsledky jsou uložené jako CSV.');
};

// ---------- start ----------

// Offline režim: po první návštěvě se aplikace načte i bez internetu.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* nevadí, jen nebude offline */ });
}

persist();
let initialTab = 'zavod';
try { initialTab = sessionStorage.getItem('cpm-vysledky:tab') || 'zavod'; } catch { /* nic */ }
showTab(renderers[initialTab] ? initialTab : 'zavod');
