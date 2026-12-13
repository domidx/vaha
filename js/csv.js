import { parseDateDayFirst, parseNum, todayISO } from './format.js';
import { LIMITS, enrich, round } from './calc.js';

const ALIASES = {
  date: ['date', 'datum', 'datum merania'],
  weight: ['weight_kg', 'weight', 'kg'],
  bodyfat: ['bodyfat_pct', 'bodyfat', 'body_fat', 'body fat', 'bf', 'fat_pct', 'tuk %'],
  waist: ['waist_cm', 'waist', 'belly', 'pas cm'],
};

function tokenize(text, delim) {
  const rows = []; let row = []; let cell = ''; let q = false; let line = 1; let startLine = 1;
  const push = () => { row.push(cell); cell = ''; };
  const endRow = () => { push(); if (row.some(c => c.trim() !== '')) rows.push({ cells: row, line: startLine }); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else { if (c === '\n') line++; cell += c; }
    } else if (c === '"') q = true;
    else if (c === delim) push();
    else if (c === '\r') { /* ignore */ } else if (c === '\n') { endRow(); line++; startLine = line; } else cell += c;
  }
  if (cell !== '' || row.length) endRow();
  return rows;
}

export function parseCsv(text) {
  text = String(text).replace(/^\uFEFF/, '');
  const firstLine = text.split('\n').find(l => l.trim()) || '';
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = tokenize(text, delim);
  const out = { readings: [], skipped: [], total: 0, error: null };
  if (!rows.length) { out.error = 'The file is empty.'; return out; }
  const head = rows[0].cells.map(h => h.trim().toLowerCase());
  const col = {};
  for (const [k, names] of Object.entries(ALIASES)) col[k] = head.findIndex(h => names.includes(h));
  if (col.date < 0 || col.weight < 0) { out.error = 'Header not recognised. Expected: date,weight_kg,bodyfat_pct,waist_cm'; return out; }
  const map = new Map(); const today = todayISO();
  for (const { cells, line } of rows.slice(1)) {
    out.total++;
    const get = k => (col[k] >= 0 ? (cells[col[k]] ?? '').trim() : '');
    const date = parseDateDayFirst(get('date'));
    if (!date) { out.skipped.push({ line, reason: 'invalid date' }); continue; }
    if (date > today) { out.skipped.push({ line, reason: 'date in the future' }); continue; }
    const num = (k, label) => {
      const v = parseNum(get(k));
      if (v == null) return null;
      const [lo, hi] = LIMITS[k];
      if (Number.isNaN(v) || v < lo || v > hi) throw new Error(`invalid ${label}`);
      return v;
    };
    try {
      const weight = num('weight', 'weight');
      if (weight == null) throw new Error('missing weight');
      map.set(date, { date, weight, bodyfat: num('bodyfat', 'body fat'), waist: num('waist', 'waist') });
    } catch (e) { out.skipped.push({ line, reason: e.message }); }
  }
  out.readings = [...map.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  return out;
}

const n1 = v => (v == null ? '' : String(+Number(v).toFixed(1)));
export function serializeCsv(readings, { calculated = false, height = null, from = null, to = null } = {}) {
  const sorted = [...readings].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const inRange = r => (!from || r.date >= from) && (!to || r.date <= to);
  if (!calculated) {
    const sel = sorted.filter(inRange);
    return 'date,weight_kg,bodyfat_pct,waist_cm\n' + sel.map(r => `${r.date},${n1(r.weight)},${n1(r.bodyfat)},${n1(r.waist)}`).join('\n') + (sel.length ? '\n' : '');
  }
  const cols = ['date', 'weight_kg', 'bodyfat_pct', 'waist_cm', 'fat_kg', 'weight_change_kg', 'fat_change_kg', 'waist_change_cm'];
  if (height) cols.push('bmi');
  const f = (x, d) => (x == null ? '' : String(round(x, d)));
  const lines = enrich(sorted, height).filter(inRange).map(r => [r.date, n1(r.weight), n1(r.bodyfat), n1(r.waist), f(r.v.fat, 4), f(r.d.weight, 1), f(r.d.fat, 4), f(r.d.waist, 1), ...(height ? [f(r.v.bmi, 1)] : [])].join(','));
  return cols.join(',') + '\n' + lines.join('\n') + (lines.length ? '\n' : '');
}
