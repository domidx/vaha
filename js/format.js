import { round } from './calc.js';
// Date and number formatting. Dates are stored as ISO YYYY-MM-DD strings and never go through time zones.
export const DATE_FORMATS = ['DD-MM-YYYY', 'DD/MM/YYYY', 'DD.MM.YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY'];
export const pad = n => String(n).padStart(2, '0');
let current = 'DD-MM-YYYY';

export function setDateFormat(f) { if (DATE_FORMATS.includes(f)) current = f; }
export function getDateFormat() { return current; }

export function fmtDate(iso, f = current) {
  if (!iso) return '–';
  const [y, m, d] = iso.split('-');
  return f.replace('YYYY', y).replace('MM', m).replace('DD', d);
}

function make(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

// Parse user text in the chosen format. ISO (year first) is always accepted too.
export function parseDate(text, f = current) {
  const t = String(text ?? '').trim();
  let m = t.match(/^(\d{4})[-\/.\s](\d{1,2})[-\/.\s](\d{1,2})$/);
  if (m) return make(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[-\/.\s](\d{1,2})[-\/.\s](\d{4})$/);
  if (m) return f.startsWith('MM') ? make(+m[3], +m[1], +m[2]) : make(+m[3], +m[2], +m[1]);
  return null;
}

// Day-first parser used for CSV import (never month-first).
export function parseDateDayFirst(t) { return parseDate(t, 'DD-MM-YYYY'); }

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const toUTC = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export function daysBetween(a, b) { return Math.round((toUTC(b) - toUTC(a)) / 864e5); }
export function weekday(iso) { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(toUTC(iso)).getUTCDay()]; }
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtNum(n, d = 1) { return n == null || Number.isNaN(n) ? '–' : round(n, d).toFixed(d); }
export function fmtSigned(n, d = 1) {
  if (n == null) return '–';
  const r = round(n, d);
  if (r === 0) return (0).toFixed(d);
  return (r > 0 ? '+' : '−') + Math.abs(r).toFixed(d);
}
// '' -> null (empty), invalid -> NaN, else number (accepts decimal comma)
export function parseNum(s) {
  const t = String(s ?? '').trim().replace(',', '.');
  if (t === '') return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
