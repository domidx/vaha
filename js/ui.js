// All screens, dialogs and toasts.
import * as store from './store.js';
import * as calc from './calc.js';
import * as fmt from './format.js';
import * as csv from './csv.js';
import * as sync from './sync.js';
import * as auth from './auth.js';
import * as drive from './drive.js';
import { drawChart } from './chart.js';
import { VERSION, CLIENT_ID } from './config.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const height = () => store.getMeta('height');

const ICON = {
  home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chart: '<path d="M4 20V4M4 20h16M8 15l4-5 3 3 5-7"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>', down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/>',
};
const svg = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

// ---------- toast & dialog ----------
export function toast(msg, { action, ms = 4000 } = {}) {
  const t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="link">${esc(action.label)}</button>` : ''}`;
  if (action) $('button', t).onclick = () => { action.fn(); t.remove(); };
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), action ? Math.max(ms, 8000) : ms);
}
export function dialog({ title, html = '', actions, onOpen }) {
  const d = $('#dlg');
  const main = actions.find(a => a.kind === 'primary');   // hidden first submit button: Enter in a field runs the primary action, not Cancel
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><div class="dbody">${html}</div>${main ? `<button hidden value="${esc(main.value)}" tabindex="-1" aria-hidden="true"></button>` : ''}<div class="dact">${actions.map(a => `<button class="btn ${a.kind || ''}" value="${esc(a.value)}">${esc(a.label)}</button>`).join('')}</div></form>`;
  d.returnValue = '';
  return new Promise(res => { d.onclose = () => res({ value: d.returnValue, el: d }); d.showModal(); if (onOpen) onOpen(d); });
}

const confirmDialog = async ({ title, html, ok, kind = 'primary' }) =>
  (await dialog({ title, html, actions: [{ label: 'Cancel', value: 'no' }, { label: ok, value: 'yes', kind }] })).value === 'yes';
const notice = (title, html) => dialog({ title, html, actions: [{ label: 'OK', value: 'ok', kind: 'primary' }] });
const emptyState = (title, body) => `<section class="card empty"><h2>${title}</h2>${body}</section>`;
const netMessage = (e, action, prefix) => (e.status === 0 || e.code === 'offline' ? `You are offline. Connect to the internet to ${action}.` : `${prefix}: ${e.message}`);
const setPref = async (k, v) => { await store.setMeta(k, v); route(true); };

// ---------- helpers ----------
const FIELDS = [
  ['weight', 'Weight', 'kg', 'var(--c-weight)'], ['bodyfat', 'Body fat', '%', 'var(--c-bodyfat)'],
  ['fat', 'Fat mass', 'kg', 'var(--c-fat)'], ['waist', 'Waist', 'cm', 'var(--c-waist)'], ['bmi', 'BMI', '', 'var(--c-bmi)'],
];
const arrowHTML = (k, d, { text = true } = {}) => {
  const dr = calc.dir(k, d);
  if (dr !== 'up' && dr !== 'down') return '';
  return `<span class="chg ${dr}" title="${dr === 'up' ? 'Higher' : 'Lower'} than previous">${svg(dr)}${text ? `<span>${fmt.fmtSigned(d, calc.PREC[k])}</span>` : ''}<span class="sr">${dr === 'up' ? 'up' : 'down'}</span></span>`;
};
const val = (k, v) => (v == null ? '–' : fmt.fmtNum(v, calc.PREC[k]));
const lastWith = (rows, k) => { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].v[k] != null) return rows[i]; return null; };

let cleanup = [];
const leave = () => { cleanup.forEach(f => f()); cleanup = []; };

// ---------- routing ----------
const ROUTES = {
  home: ['Home', home], history: ['History', history], charts: ['Charts', charts], settings: ['Settings', settings],
  add: ['Add reading', el => form(el, null)], edit: ['Edit reading', (el, arg) => form(el, arg)],
};
let current = 'home';
export function start() {
  $('#nav').innerHTML = `<div class="brand"><img src="icons/icon.svg" alt="" width="28" height="28"><span>Vaha</span></div>
    <a href="#/home" data-r="home">${svg('home')}<span>Home</span></a>
    <a href="#/history" data-r="history">${svg('list')}<span>History</span></a>
    <a href="#/add" data-r="add" class="add"><span class="plus">${svg('plus')}</span><span class="lbl">Add entry</span></a>
    <a href="#/charts" data-r="charts">${svg('chart')}<span>Charts</span></a>
    <a href="#/settings" data-r="settings">${svg('gear')}<span>Settings</span></a>`;
  window.addEventListener('hashchange', route);
  store.onChange(() => { if (['home', 'history', 'charts'].includes(current)) route(true); if (current === 'settings') settingsDynamic(); renderBanner(); });
  sync.onStatus(() => { renderSync(); renderBanner(); if (current === 'settings') settingsDynamic(); });
  $('#sync').onclick = onSyncClick;
  renderSync(); renderBanner(); route();
}
function route(keepScroll) {
  const m = location.hash.match(/^#\/([a-z]+)(?:\/(.+))?$/);
  const name = m && ROUTES[m[1]] ? m[1] : 'home';
  let arg = null;
  try { arg = m ? decodeURIComponent(m[2] || '') || null : null; } catch { /* malformed escape: treat as no argument */ }
  leave(); current = name;
  $('#title').textContent = ROUTES[name][0];
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === name || (name === 'edit' && a.dataset.r === 'history')));
  const el = $('#view');
  const y = keepScroll === true ? window.scrollY : 0;
  el.innerHTML = '';
  ROUTES[name][1](el, arg);
  window.scrollTo(0, y);
}

// ---------- sync status ----------
function renderSync() {
  const s = sync.status, n = store.outboxCount(), b = $('#sync');
  const last = store.getMeta('lastSyncAt');
  const t = last ? new Date(last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  const map = {
    local: ['Local only', ''], signedout: ['Sign in to sync', ''], syncing: ['Syncing…', 'spin'],
    synced: [`Synced${t ? ' ' + t : ''}`, 'ok'], pending: [n ? `Offline, ${n} change${n > 1 ? 's' : ''} waiting` : 'Offline', 'warn'],
    'needs-auth': ['Reconnect', 'warn'], error: ['Sync failed', 'bad'], missing: ['Drive file missing', 'bad'],
  };
  const [text, cls] = map[s.state] || ['', ''];
  b.className = `sync ${cls}`; b.innerHTML = `${svg('sync', cls === 'spin' ? 'spin' : '')}<span>${esc(text)}</span>`;
  b.title = s.message || ''; b.dataset.state = s.state;
}
async function onSyncClick() {
  const st = sync.status.state;
  if (st === 'local') { location.hash = '#/settings'; return; }
  if (st === 'missing') { location.hash = '#/settings'; return; }
  if (st === 'syncing') return;
  sync.syncNow({ interactive: st === 'signedout' || st === 'needs-auth' });
}
function renderBanner() {
  const b = $('#banner'); let h = '';
  if (!store.persistent) h += `<div class="banner bad">Data cannot be saved on this device (storage unavailable). Changes will be lost when you close the app.</div>`;
  if (sync.status.state === 'missing') h += `<div class="banner bad"><span>The data file is missing from Drive.</span><button class="btn small" id="bn-recreate">Create a new file from this device's data</button><button class="btn small" id="bn-switch">Sign in with a different account</button></div>`;
  if (sync.status.state === 'error') h += `<div class="banner bad"><span>Sync failed: ${esc(sync.status.message)}</span><button class="btn small" id="bn-retry">Retry</button></div>`;
  b.innerHTML = h;
  const r = $('#bn-recreate'); if (r) r.onclick = () => sync.recreate();
  const w = $('#bn-switch'); if (w) w.onclick = () => sync.switchAccount();
  const t = $('#bn-retry'); if (t) t.onclick = () => sync.syncNow({ interactive: true });
}

// ---------- Home ----------
function home(el) {
  const all = store.getReadings();
  if (!all.length) {
    el.innerHTML = emptyState('No readings yet', `<p class="muted">Add your first reading, or import your history from a CSV file.</p>
      <div class="row"><a class="btn primary" href="#/add">Add first reading</a><button class="btn" id="imp">Import from CSV</button></div>`);
    $('#imp').onclick = importFlow; return;
  }
  const rows = calc.enrich(all, height()); const last = rows[rows.length - 1];
  const age = fmt.daysBetween(last.date, fmt.todayISO());
  const ago = age <= 0 ? 'today' : age === 1 ? 'yesterday' : `${age} days ago`;
  const tiles = FIELDS.filter(f => f[0] !== 'bmi' || height()).map(([k, label, unit, color]) => {
    const r = lastWith(rows, k);
    if (!r) return `<div class="tile" style="--c:${color}"><div class="lbl">${label}</div><div class="val">–</div></div>`;
    const cat = k === 'bmi' ? `<div class="sub">${calc.bmiCategory(r.v.bmi)}</div>` : '';
    const from = r !== last ? `<div class="sub">from ${fmt.fmtDate(r.date)}</div>` : '';
    return `<div class="tile" style="--c:${color}"><div class="lbl">${label}</div>
      <div class="val">${val(k, r.v[k])}<span class="u">${unit}</span></div>
      <div class="chgrow">${arrowHTML(k, r.d[k]) || '<span class="chg none"></span>'}</div>${cat}${from}</div>`;
  }).join('');
  el.innerHTML = `<p class="when"><b>${fmt.weekday(last.date)} ${fmt.fmtDate(last.date)}</b> <span class="muted">· ${ago}</span></p>
    <section class="tiles">${tiles}</section>
    <div class="row"><a class="btn primary big" href="#/add">${svg('plus')} Add reading</a></div>
    <section><div class="sec-h"><h2>Recent readings</h2><a href="#/history">View all</a></div>
    <div class="hlist compact tbl" style="--cols:${height() ? 5 : 4}"><div class="hhead"><span>Date</span><span>Weight kg</span><span>Body fat %</span><span>Fat kg</span><span>Waist cm</span>${height() ? '<span>BMI</span>' : ''}</div>${rows.slice(-5).reverse().map(rowHTML).join('')}</div></section>`;
}

function rowHTML(r) {
  const cell = (k, label) => {
    const v = r.v[k]; if (k === 'bmi' && !height()) return '';
    return `<div class="c c-${k}" data-label="${label}"><span class="n">${val(k, v)}</span>${arrowHTML(k, r.d[k], { text: false })}</div>`;
  };
  return `<a class="hrow" href="#/edit/${r.date}">
    <div class="c c-date"><b>${fmt.fmtDate(r.date)}</b> <span class="muted wd">${fmt.weekday(r.date)}</span></div>
    ${cell('weight', 'kg')}${cell('bodyfat', '%')}${cell('fat', 'fat kg')}${cell('waist', 'cm')}${cell('bmi', 'BMI')}</a>`;
}

// ---------- History ----------
let histSort = 'desc', histYear = 'all';
function history(el) {
  const all = store.getReadings();
  if (!all.length) { el.innerHTML = emptyState('No readings yet', '<a class="btn primary" href="#/add">Add reading</a>'); return; }
  const rows = calc.enrich(all, height());
  const years = [...new Set(rows.map(r => r.date.slice(0, 4)))].sort().reverse();
  if (histYear !== 'all' && !years.includes(histYear)) histYear = 'all';
  const vis = rows.filter(r => histYear === 'all' || r.date.startsWith(histYear));
  if (histSort === 'desc') vis.reverse();
  el.innerHTML = `<div class="toolbar"><label>Year <select id="yr"><option value="all">All</option>${years.map(y => `<option ${y === histYear ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
    <span class="muted">${vis.length} reading${vis.length === 1 ? '' : 's'}</span></div>
    <div class="hlist tbl" style="--cols:${height() ? 5 : 4}"><div class="hhead"><button class="link" id="srt" aria-label="Sort by date">Date ${histSort === 'desc' ? '↓' : '↑'}</button><span>Weight kg</span><span>Body fat %</span><span>Fat kg</span><span>Waist cm</span>${height() ? '<span>BMI</span>' : ''}</div>
    ${vis.map(rowHTML).join('')}</div>
    <p class="muted foot">${all.length} readings, ${fmt.fmtDate(all[0].date)} to ${fmt.fmtDate(all[all.length - 1].date)}</p>`;
  $('#yr').onchange = e => { histYear = e.target.value; route(); };
  $('#srt').onclick = () => { histSort = histSort === 'desc' ? 'asc' : 'desc'; route(); };
}

// ---------- Add / Edit ----------
function form(el, editDate) {
  const all = store.getReadings();
  const editing = editDate ? store.getReading(editDate) : null;
  if (editDate && !editing) { toast('Reading not found'); location.hash = '#/history'; return; }
  const earlier = calc.enrich(all, null);
  const lw = k => lastWith(earlier, k)?.v[k] ?? null;
  const st = editing ? { ...editing } : { date: fmt.todayISO(), weight: lw('weight'), bodyfat: lw('bodyfat'), waist: lw('waist') };
  const num = (k, label, unit, req) => `<div class="field"><label for="f-${k}">${label} (${unit})${req ? '' : ' <span class="muted">optional</span>'}</label>
    <div class="stepper"><button type="button" class="st" data-k="${k}" data-s="-0.1" aria-label="Decrease ${label}">−</button>
    <input id="f-${k}" inputmode="decimal" autocomplete="off" value="${st[k] == null ? '' : fmt.fmtNum(st[k], 1)}" ${req ? 'required' : ''}>
    <button type="button" class="st" data-k="${k}" data-s="0.1" aria-label="Increase ${label}">+</button>${req ? '' : `<button type="button" class="link clr" data-k="${k}">Clear</button>`}</div>
    <div class="err" id="e-${k}"></div></div>`;
  el.innerHTML = `<form id="f" class="card form" novalidate>
    <div class="field"><label for="f-date">Date</label>${dateField('f-date', st.date)}
    <div class="err" id="e-date"></div><div class="note" id="n-date"></div></div>
    ${num('weight', 'Weight', 'kg', true)}${num('bodyfat', 'Body fat', '%', false)}${num('waist', 'Waist', 'cm', false)}
    <div class="preview" id="prev" aria-live="polite"></div>
    <div class="row"><button class="btn primary" type="submit">Save</button><a class="btn" href="#/${editing ? 'history' : 'home'}">Cancel</a>
    ${editing ? '<button class="btn danger push" type="button" id="del">Delete</button>' : ''}</div></form>`;

  const g = id => $('#' + id, el);
  const readNum = k => fmt.parseNum(g('f-' + k).value);
  const read = () => ({ date: fmt.parseDate(g('f-date').value), weight: readNum('weight'), bodyfat: readNum('bodyfat'), waist: readNum('waist') });
  const dateNote = () => {
    const d = fmt.parseDate(g('f-date').value); const n = g('n-date'); n.textContent = '';
    if (d && d > fmt.todayISO()) g('e-date').textContent = 'Date cannot be in the future';
    else g('e-date').textContent = g('f-date').value.trim() && !d ? `Use the format ${fmt.getDateFormat()}` : '';
    if (d && d !== editDate && store.getReading(d)) n.textContent = 'A reading for this date exists. Saving replaces it.';
    return d;
  };
  const preview = () => {
    const r = read(); const p = g('prev');
    if (!r.date || r.weight == null || Number.isNaN(r.weight)) { p.innerHTML = ''; return; }
    const cand = { date: r.date, weight: r.weight, bodyfat: Number.isNaN(r.bodyfat) ? null : r.bodyfat, waist: Number.isNaN(r.waist) ? null : r.waist };
    const list = store.getReadings().filter(x => x.date !== cand.date); list.push(cand); list.sort((a, b) => (a.date < b.date ? -1 : 1));
    const row = calc.enrich(list, height()).find(x => x.date === cand.date);
    const item = (k, label, unit) => (row.v[k] == null ? '' : `<div><span class="muted">${label}</span> <b>${val(k, row.v[k])}${unit ? ' ' + unit : ''}</b> ${arrowHTML(k, row.d[k]) || (row.d[k] == null ? '' : '<span class="muted">no change</span>')}</div>`);
    p.innerHTML = `<h3>Preview</h3><div class="pgrid">${item('weight', 'Weight', 'kg')}${item('bodyfat', 'Body fat', '%')}${item('fat', 'Fat mass', 'kg')}${item('waist', 'Waist', 'cm')}${height() ? item('bmi', 'BMI', '') : ''}</div>`;
  };
  const update = () => { dateNote(); preview(); };

  // date: text + native picker
  wireDates(el);   // the picker fills the text field and fires its 'change' event
  const loadExisting = () => {
    const d = fmt.parseDate(g('f-date').value);
    if (!editing && d && store.getReading(d)) { const r = store.getReading(d); ['weight', 'bodyfat', 'waist'].forEach(k => { g('f-' + k).value = r[k] == null ? '' : fmt.fmtNum(r[k], 1); }); }
  };
  g('f-date').addEventListener('change', () => { loadExisting(); update(); });
  g('f-date').addEventListener('input', update);
  ['weight', 'bodyfat', 'waist'].forEach(k => {
    const i = g('f-' + k);
    i.addEventListener('input', update);
    i.addEventListener('blur', () => { const v = readNum(k); if (v != null && !Number.isNaN(v)) i.value = fmt.fmtNum(v, 1); update(); });
  });
  // steppers with press-and-hold repeat
  $$('.st', el).forEach(b => {
    let t1, t2;
    const step = () => {
      const k = b.dataset.k, i = g('f-' + k); let v = readNum(k);
      if (v == null || Number.isNaN(v)) v = lw(k) ?? 0;
      v = Math.round((v + Number(b.dataset.s)) * 10) / 10; const [lo, hi] = calc.LIMITS[k];
      i.value = fmt.fmtNum(Math.min(hi, Math.max(lo, v)), 1); update();
    };
    const stop = () => { clearTimeout(t1); clearInterval(t2); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); step(); t1 = setTimeout(() => { t2 = setInterval(step, 100); }, 400); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); step(); } });
  });
  $$('.clr', el).forEach(b => { b.onclick = () => { g('f-' + b.dataset.k).value = ''; update(); }; });
  // Enter moves to next field; last field submits
  const order = ['f-date', 'f-weight', 'f-bodyfat', 'f-waist'];
  order.forEach((id, idx) => g(id).addEventListener('keydown', e => { if (e.key === 'Enter' && idx < order.length - 1) { e.preventDefault(); g(order[idx + 1]).focus(); g(order[idx + 1]).select?.(); } }));

  $('#f', el).onsubmit = async e => {
    e.preventDefault();
    const r = read(); const errs = calc.validate(r);
    const d = dateNote();
    ['weight', 'bodyfat', 'waist'].forEach(k => { g('e-' + k).textContent = errs[k] || ''; });
    if (!d) { g('e-date').textContent = g('e-date').textContent || `Use the format ${fmt.getDateFormat()}`; }
    if (!d || d > fmt.todayISO() || Object.keys(errs).length) { $('.err:not(:empty)', el)?.closest('.field')?.querySelector('input')?.focus(); return; }
    if (editing && d !== editDate && store.getReading(d)) {
      if (!await confirmDialog({ title: 'Replace existing reading?', html: `<p>A reading for ${esc(fmt.fmtDate(d))} already exists and will be replaced.</p>`, ok: 'Replace' })) return;
    }
    const ops = [];
    if (editing && d !== editDate) ops.push({ type: 'delete', date: editDate });
    ops.push({ type: 'upsert', reading: { date: d, weight: r.weight, bodyfat: r.bodyfat, waist: r.waist } });
    try { await store.apply(ops); } catch { toast('Could not save on this device', { ms: 8000 }); return; }
    toast('Saved'); location.hash = editing ? '#/history' : '#/home';
  };
  if (editing) $('#del', el).onclick = async () => {
    if (!await confirmDialog({ title: 'Delete this reading?', html: `<p>Reading of ${esc(fmt.fmtDate(editDate))} (${editing.weight} kg) will be deleted.</p>`, ok: 'Delete', kind: 'danger' })) return;
    const old = { ...editing };
    await store.apply([{ type: 'delete', date: editDate }]);
    location.hash = '#/history';
    toast('Reading deleted', { action: { label: 'Undo', fn: () => store.apply([{ type: 'upsert', reading: old }]) } });
  };
  update();
  if (!editing) g('f-weight').focus({ preventScroll: true });
}

// ---------- Charts ----------
const RANGES = [['3M', 91], ['6M', 182], ['1Y', 365], ['3Y', 1095], ['All', 0]];
function charts(el) {
  const all = store.getReadings();
  if (!all.length) { el.innerHTML = emptyState('No data to chart', '<a class="btn primary" href="#/add">Add reading</a>'); return; }
  const fields = FIELDS.filter(f => f[0] !== 'bmi' || height());
  const vis = new Set(store.getMeta('visibleSeries') || ['weight', 'bodyfat', 'waist']);
  const range = store.getMeta('chartRange') || '1Y';
  const trendOn = store.getMeta('trendOn') !== false;
  const scale = store.getMeta('chartScale') || 'norm';
  el.innerHTML = `<div class="controls card"><div class="checks" role="group" aria-label="Lines to show">${fields.map(([k, l, , c]) => `<button type="button" class="tog ${vis.has(k) ? 'on' : ''}" style="--c:${c}" data-k="${k}" aria-pressed="${vis.has(k)}"><i></i>${l}</button>`).join('')}</div>
    <div class="ranges" role="group" aria-label="Visible time span">${RANGES.map(([l]) => `<button class="chip ${l === range ? 'on' : ''}" data-r="${l}">${l}</button>`).join('')}
    <button type="button" id="trend" class="tog trend ${trendOn ? 'on' : ''}" style="--c:var(--accent)" aria-pressed="${trendOn}"><i></i>Trend lines</button></div>
    <div class="ranges" role="group" aria-label="Scale"><span class="muted small">Scale</span>
    <button class="chip ${scale === 'norm' ? 'on' : ''}" data-s="norm" title="Each line uses its own range, so trends are easy to compare">Compare shapes</button>
    <button class="chip ${scale === 'abs' ? 'on' : ''}" data-s="abs" title="All lines share one axis with real values">Actual values</button></div></div>
    <section class="card chart" id="chartcard"></section>`;
  const card = $('#chartcard', el);
  const shown = fields.filter(([k]) => vis.has(k));
  if (!shown.length) card.innerHTML = '<p class="muted pad">Tap a field above to draw its line.</p>';
  else {
    const rows = calc.enrich(all, height());
    const series = [];
    for (const [k, label, unit, colorVar] of shown) {
      const sr = rows.filter(r => r.v[k] != null);
      if (!sr.length) continue;
      const tr = calc.trend(sr.map(r => r.v[k]), 4);
      const color = getComputedStyle(document.documentElement).getPropertyValue(colorVar.slice(4, -1)).trim() || '#0f766e';
      series.push({ key: k, label, color, unit, dec: calc.PREC[k], trend: trendOn ? tr : null,
        points: sr.map(r => ({ date: r.date, v: r.v[k], change: r.d[k] == null ? '' : fmt.fmtSigned(r.d[k], calc.PREC[k]) })) });
    }
    if (!series.length) card.innerHTML = '<p class="muted pad">No data for the selected fields.</p>';
    else {
      const norm = scale === 'norm' && series.length > 1;
      card.innerHTML = `<div class="plot"></div>
        <p class="muted small legend">${series.map(s => `<span><i style="background:${s.color}"></i>${s.label}${s.unit ? ' (' + s.unit + ')' : ''}</span>`).join('')}${norm ? '<span>Each line is scaled to its own range over all your data; hover or tap for real values.</span>' : ''}</p>
        <p class="small winlbl"></p>
        <div class="tblwrap"><table class="sumtbl"><thead><tr><th>Field</th><th>First</th><th>Last</th><th>Change</th><th>Min</th><th>Max</th></tr></thead><tbody></tbody></table></div>`;
      const fillTable = ({ from, to }) => {
        $('.winlbl', card).innerHTML = `Visible: <b>${fmt.fmtDate(from)}</b> to <b>${fmt.fmtDate(to)}</b>`;
        $('tbody', card).innerHTML = series.map(s => {
          const pts = s.points.filter(p => p.date >= from && p.date <= to);
          const name = `<td><span class="nm"><i style="background:${s.color}"></i>${s.label}</span></td>`;
          if (!pts.length) return `<tr>${name}<td colspan="5" class="muted">no readings in view</td></tr>`;
          const mn = pts.reduce((a, b) => (b.v < a.v ? b : a)), mx = pts.reduce((a, b) => (b.v > a.v ? b : a));
          const d = s.dec;
          return `<tr>${name}<td>${pts[0].v.toFixed(d)}</td><td>${pts[pts.length - 1].v.toFixed(d)}</td><td><b>${fmt.fmtSigned(pts[pts.length - 1].v - pts[0].v, d)}</b></td><td>${mn.v.toFixed(d)}<small>${fmt.fmtDate(mn.date)}</small></td><td>${mx.v.toFixed(d)}<small>${fmt.fmtDate(mx.date)}</small></td></tr>`;
        }).join('');
      };
      const days = RANGES.find(r => r[0] === range)[1];
      cleanup.push(drawChart($('.plot', card), { series, normalize: scale === 'norm', windowDays: days, onWindow: fillTable }).destroy);
    }
  }
  $$('.tog[data-k]', el).forEach(b => b.onclick = () => { const set = new Set(vis); if (set.has(b.dataset.k)) set.delete(b.dataset.k); else set.add(b.dataset.k); setPref('visibleSeries', [...set]); });
  $$('.chip[data-r]', el).forEach(b => b.onclick = () => setPref('chartRange', b.dataset.r));
  $$('.chip[data-s]', el).forEach(b => b.onclick = () => setPref('chartScale', b.dataset.s));
  $('#trend', el).onclick = () => setPref('trendOn', !trendOn);
}

// ---------- Settings ----------
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (current === 'settings') route(true); });
function settings(el) {
  el.innerHTML = `<div class="settings">
  <section class="card"><h2>Profile</h2>
    <div class="field"><label for="s-h">Height (cm)</label><div class="inline"><input id="s-h" inputmode="decimal" value="${height() ?? ''}" placeholder="e.g. 178"><button class="btn" id="s-hs">Save</button></div>
    <div class="err" id="s-he"></div><p class="muted small">Used to calculate BMI. Leave empty to hide BMI.</p></div>
    <div class="field"><label for="s-df">Date format</label><select id="s-df">${fmt.DATE_FORMATS.map(f => `<option ${f === fmt.getDateFormat() ? 'selected' : ''}>${f}</option>`).join('')}</select>
    <p class="muted small">Changes only how dates are shown and typed. The data file always uses YYYY-MM-DD.</p></div></section>
  <section class="card"><h2>Appearance</h2><div class="field"><label for="s-th">Theme</label><select id="s-th">${['system', 'light', 'dark'].map(t => `<option value="${t}" ${(store.getMeta('theme') || 'system') === t ? 'selected' : ''}>${t[0].toUpperCase() + t.slice(1)}</option>`).join('')}</select></div></section>
  <section class="card" id="s-sync"></section>
  <section class="card"><h2>Data</h2><div class="row wrap"><button class="btn" id="s-imp">Import CSV</button><button class="btn" id="s-exp">Export CSV</button></div>
    <h3>Backup</h3><p class="muted small">Your working copy is stored in a hidden Vaha folder in your Google account. A backup saves a readable copy in the top level of My Drive, where you can see it and keep it: either one file, <b>Vaha backup.csv</b>, updated each time (Drive keeps earlier versions of it), or a new dated file each time.</p>
    <div class="row wrap"><button class="btn" id="s-bak">Back up to Drive</button><button class="btn" id="s-res">Restore from backup…</button></div>
    <div class="row wrap"><button class="btn danger" id="s-clr">Clear local data</button></div></section>
  <section class="card"><h2>About</h2><p>Vaha ${VERSION}</p><p class="muted small">Your data is stored on this device and in your own Google Drive. Nothing else receives it.</p>
    ${installEvt ? '<button class="btn" id="s-inst">Install app</button>' : ''}</section></div>`;
  $('#s-hs').onclick = async () => {
    const v = fmt.parseNum($('#s-h').value); const e = $('#s-he');
    if (v != null && (Number.isNaN(v) || v < calc.LIMITS.height[0] || v > calc.LIMITS.height[1])) { e.textContent = `Enter a height between ${calc.LIMITS.height[0]} and ${calc.LIMITS.height[1]} cm`; return; }
    e.textContent = ''; await store.setMeta('height', v); await store.setMeta('heightDirty', true); toast(v == null ? 'Height cleared' : 'Height saved'); sync.queue(500);
  };
  $('#s-df').onchange = async e => { fmt.setDateFormat(e.target.value); await store.setMeta('dateFormat', e.target.value); toast('Date format changed'); };
  $('#s-th').onchange = async e => { await store.setMeta('theme', e.target.value); applyTheme(e.target.value); };
  $('#s-imp').onclick = importFlow;
  $('#s-exp').onclick = exportFlow;
  $('#s-bak').onclick = backupFlow;
  $('#s-res').onclick = restoreFlow;
  $('#s-clr').onclick = async () => {
    const n = store.outboxCount();
    if (await confirmDialog({ title: 'Clear local data?', html: `<p>This removes all readings stored on this device. ${n ? `<b>${n} change${n > 1 ? 's' : ''} have not been uploaded yet and will be lost.</b> ` : ''}If you are signed in, the next sync restores your data from Drive.</p>`, ok: 'Clear', kind: 'danger' })) { await store.clearData(); toast('Local data cleared'); }
  };
  const inst = $('#s-inst'); if (inst) inst.onclick = async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; route(true); };
  settingsDynamic();
}
function settingsDynamic() {
  const el = $('#s-sync'); if (!el) return;
  const s = sync.status.state, last = store.getMeta('lastSyncAt'), notes = store.getMeta('syncNotes') || [], n = store.outboxCount();
  const signed = auth.wasSignedIn();
  el.innerHTML = `<h2>Google Drive</h2>
    ${!CLIENT_ID ? '<p class="muted">Google sync is not configured. Add your OAuth client ID to <code>js/config.js</code> (see README). The app works on this device in the meantime.</p>' : `
    <p>${signed ? 'Signed in to Google.' : 'Not signed in.'} Status: <b>${esc(s)}</b>${n ? `, ${n} change${n > 1 ? 's' : ''} waiting` : ''}.</p>
    <p class="muted small">Working file: <b>Vaha.csv</b> in this app's hidden folder in your Drive${last ? `. Last sync ${esc(new Date(last).toLocaleString())}` : ''}. The app can only see files it created itself.</p>
    <div class="row wrap">${signed ? '' : '<button class="btn primary" id="g-in">Sign in with Google</button>'}${s === 'needs-auth' ? '<button class="btn primary" id="g-re">Reconnect</button>' : ''}
    ${signed ? '<button class="btn" id="g-sync">Sync now</button><button class="btn" id="g-out">Sign out</button>' : ''}</div>
    ${notes.length ? `<details><summary>Sync notes (${notes.length})</summary><ul class="notes">${notes.slice(0, 20).map(x => `<li>${esc(fmt.fmtDate(x.date))}: ${esc(x.text)}</li>`).join('')}</ul></details>` : ''}`}`;
  const b = id => $('#' + id, el);
  ['g-in', 'g-re', 'g-sync'].forEach(id => { if (b(id)) b(id).onclick = () => sync.syncNow({ interactive: true }); });
  if (b('g-out')) b('g-out').onclick = () => { auth.signOut(); sync.initStatus(); settingsDynamic(); renderSync(); toast('Signed out'); };
}

// ---------- Import / Export ----------
export function applyTheme(t) {
  const r = document.documentElement;
  if (t === 'light' || t === 'dark') r.dataset.theme = t; else delete r.dataset.theme;
  try { localStorage.setItem('vaha.theme', t || 'system'); } catch { /* ignore */ }
  const dark = t === 'dark' || ((!t || t === 'system') && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name=theme-color]').setAttribute('content', dark ? '#0f1216' : '#0f766e');
  if (current === 'charts') route(true);
}
const dateField = (id, iso) => `<div class="dategrp"><input id="${id}" inputmode="numeric" autocomplete="off" placeholder="${fmt.getDateFormat()}" value="${fmt.fmtDate(iso)}"><button type="button" class="icon-btn" data-cal="${id}" aria-label="Open calendar">${svg('cal')}</button><input type="date" class="nat" data-nat="${id}" max="${fmt.todayISO()}" tabindex="-1" aria-hidden="true"></div>`;
function wireDates(root) {
  $$('[data-cal]', root).forEach(b => {
    const txt = $('#' + b.dataset.cal, root), nat = $(`[data-nat=${b.dataset.cal}]`, root);
    b.onclick = () => { const d = fmt.parseDate(txt.value); if (d) nat.value = d; try { nat.showPicker(); } catch { nat.focus(); nat.click(); } };
    nat.onchange = () => { if (nat.value) { txt.value = fmt.fmtDate(nat.value); txt.dispatchEvent(new Event('change')); } };
  });
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function exportFlow() {
  const all = store.getReadings();
  if (!all.length) { toast('Nothing to export yet'); return; }
  const st = { mode: 'all', from: all[0].date, to: all[all.length - 1].date, calc: false };
  let err = '';
  for (;;) {
    const html = `<fieldset class="radios"><label><input type="radio" name="em" value="all" ${st.mode === 'all' ? 'checked' : ''}> All readings (${all.length})</label>
      <label><input type="radio" name="em" value="range" ${st.mode === 'range' ? 'checked' : ''}> Select date range</label></fieldset>
      <div class="rangef"><div class="field"><label for="x-from">From</label>${dateField('x-from', st.from)}</div><div class="field"><label for="x-to">To</label>${dateField('x-to', st.to)}</div></div>
      <label class="chk"><input type="checkbox" id="x-calc" ${st.calc ? 'checked' : ''}><span>Include calculated columns</span></label><div class="err">${esc(err)}</div>`;
    const c = await dialog({
      title: 'Export CSV', html, actions: [{ label: 'Cancel', value: 'no' }, { label: 'Export', value: 'yes', kind: 'primary' }],
      onOpen: d => {
        wireDates(d);
        const toggle = () => { const r = $('input[name=em]:checked', d).value === 'range'; $$('.rangef input, .rangef .icon-btn', d).forEach(i => { i.disabled = !r; }); };
        $$('input[name=em]', d).forEach(i => i.addEventListener('change', toggle)); toggle();
      },
    });
    if (c.value !== 'yes') return;
    const d = c.el;
    st.mode = $('input[name=em]:checked', d).value; st.calc = $('#x-calc', d).checked;
    let from = null, to = null;
    if (st.mode === 'range') {
      from = fmt.parseDate($('#x-from', d).value); to = fmt.parseDate($('#x-to', d).value);
      st.from = from || st.from; st.to = to || st.to;
      if (!from || !to) { err = `Enter both dates as ${fmt.getDateFormat()}`; continue; }
      if (from > to) { err = '"From" must not be after "To"'; continue; }
      if (!all.some(r => r.date >= from && r.date <= to)) { err = 'No readings in this range'; continue; }
    }
    const text = csv.serializeCsv(all, { calculated: st.calc, height: height(), from, to });
    download(st.mode === 'range' ? `Vaha-${from}_to_${to}.csv` : `Vaha-${fmt.todayISO()}.csv`, text);
    return;
  }
}

async function backupFlow() {
  if (!auth.configured()) { toast('Google sync is not configured'); return; }
  if (!store.getReadings().length) { toast('Nothing to back up yet'); return; }
  const mode0 = store.getMeta('backupMode') || 'single';
  const c = await dialog({
    title: 'Back up to Drive',
    html: `<fieldset class="radios"><label><input type="radio" name="bm" value="single" ${mode0 === 'single' ? 'checked' : ''}> <span><b>Single file</b> <span class="muted">Vaha backup.csv, overwritten each time. Drive keeps earlier versions of it.</span></span></label>
      <label><input type="radio" name="bm" value="stamp" ${mode0 === 'stamp' ? 'checked' : ''}> <span><b>New file with date and time</b> <span class="muted">Vaha backup 2026-12-13 1432.csv, nothing is overwritten.</span></span></label></fieldset>
      <p class="muted small">Either way the file appears in the top level of My Drive.</p>`,
    actions: [{ label: 'Cancel', value: 'no' }, { label: 'Back up', value: 'yes', kind: 'primary' }],
  });
  if (c.value !== 'yes') return;
  const mode = $('input[name=bm]:checked', c.el).value;
  await store.setMeta('backupMode', mode);
  const text = csv.serializeCsv(store.getReadings());
  try {
    await auth.getToken({ interactive: true });
    if (mode === 'single') {
      const r = await drive.backupToSingleFile(text);
      toast(r.updated ? `Backup updated: ${drive.BACKUP_SINGLE} in My Drive` : `Backup created: ${drive.BACKUP_SINGLE} in My Drive`, { ms: 9000 });
    } else {
      const n = new Date();
      const name = `Vaha backup ${fmt.todayISO()} ${fmt.pad(n.getHours())}${fmt.pad(n.getMinutes())}.csv`;
      await drive.createBackup(name, text);
      toast(`Backup saved to My Drive: ${name}`, { ms: 9000 });
    }
  } catch (e) {
    toast(netMessage(e, 'back up', 'Backup failed'), { ms: 8000 });
  }
}
async function restoreFlow() {
  if (!auth.configured()) { toast('Google sync is not configured'); return; }
  let files;
  try { await auth.getToken({ interactive: true }); files = await drive.listBackups(); } catch (e) {
    toast(netMessage(e, 'restore', 'Could not list backups'), { ms: 8000 }); return;
  }
  if (!files.length) { await notice('No backups found', '<p>No "Vaha backup" files created by this app were found in your Drive.</p>'); return; }
  const c = await dialog({
    title: 'Restore from backup', html: `<p class="muted small">Pick a backup. You will see what would change before anything is imported.</p><fieldset class="radios">${files.map((f, i) => `<label><input type="radio" name="bk" value="${esc(f.id)}" ${i ? '' : 'checked'}> ${esc(f.name === drive.BACKUP_SINGLE ? `Single backup file, updated ${new Date(f.modifiedTime).toLocaleString()}` : f.name.replace(/^Vaha backup /, '').replace(/\.csv$/, ''))}</label>`).join('')}</fieldset>`,
    actions: [{ label: 'Cancel', value: 'no' }, { label: 'Continue', value: 'yes', kind: 'primary' }],
  });
  if (c.value !== 'yes') return;
  const id = $('input[name=bk]:checked', c.el)?.value;
  try { importText(await drive.download(id)); } catch (e) { toast(`Could not read the backup: ${e.message}`, { ms: 8000 }); }
}

function importFlow() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.csv,text/csv,text/plain';
  inp.onchange = async () => { const f = inp.files[0]; if (f) importText(await f.text()); };
  inp.click();
}
async function importText(text) {
  const p = csv.parseCsv(text);
  if (p.error) { await notice('Cannot import', `<p>${esc(p.error)}</p>`); return; }
  let nNew = 0, nSame = 0; const diff = [];
  for (const r of p.readings) {
    const ex = store.getReading(r.date);
    if (!ex) nNew++; else if (calc.sameReading(ex, r)) nSame++; else diff.push({ r, ex });
  }
  const skipped = p.skipped.length ? `<details><summary>${p.skipped.length} row${p.skipped.length > 1 ? 's' : ''} skipped</summary><ul class="notes">${p.skipped.slice(0, 20).map(s => `<li>line ${s.line}: ${esc(s.reason)}</li>`).join('')}</ul></details>` : '';
  const html = `<p>${p.readings.length} readings read: <b>${nNew}</b> new, <b>${diff.length}</b> differ from existing, ${nSame} unchanged.</p>
    ${diff.length ? `<ul class="notes">${diff.slice(0, 5).map(d => `<li>${esc(fmt.fmtDate(d.r.date))}: ${d.ex.weight} kg → ${d.r.weight} kg</li>`).join('')}${diff.length > 5 ? '<li>…</li>' : ''}</ul>` : ''}
    ${skipped}
    <fieldset class="radios"><label><input type="radio" name="mode" value="new" checked> Add new dates only</label>
    <label><input type="radio" name="mode" value="over"> Add new and overwrite existing dates</label></fieldset>`;
  const c = await dialog({ title: 'Import CSV', html, actions: [{ label: 'Cancel', value: 'no' }, { label: 'Import', value: 'yes', kind: 'primary' }] });
  if (c.value !== 'yes') return;
  const over = c.el.querySelector('input[name=mode]:checked')?.value === 'over';
  const ops = [...(over ? diff.map(d => d.r) : []), ...p.readings.filter(r => !store.getReading(r.date))].map(r => ({ type: 'upsert', reading: r }));
  if (ops.length) await store.apply(ops);
  toast(`Imported ${ops.length} reading${ops.length === 1 ? '' : 's'}`);
}
