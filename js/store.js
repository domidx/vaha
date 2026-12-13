// Local-first store: in-memory state written through to IndexedDB. The UI only ever reads this.
import { sameReading } from './calc.js';
const DB = 'vaha', VER = 1;
let db = null;
export let persistent = true;
const S = { readings: new Map(), outbox: [], meta: {}, nextId: 0, sorted: null };
const changeCbs = new Set(), writeCbs = new Set();
let bc = null;

const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

function openDb() {
  return new Promise((res, rej) => {
    const o = indexedDB.open(DB, VER);
    o.onupgradeneeded = () => {
      const d = o.result;
      d.createObjectStore('readings', { keyPath: 'date' });
      d.createObjectStore('outbox', { keyPath: 'id' });
      d.createObjectStore('meta', { keyPath: 'name' });
    };
    o.onsuccess = () => res(o.result);
    o.onerror = () => rej(o.error);
  });
}

async function loadAll() {
  if (!db) return;
  const t = db.transaction(['readings', 'outbox', 'meta'], 'readonly');
  const [r, o, m] = await Promise.all([req(t.objectStore('readings').getAll()), req(t.objectStore('outbox').getAll()), req(t.objectStore('meta').getAll())]);
  S.readings = new Map(r.map(x => [x.date, x]));
  S.outbox = o.sort((a, b) => a.id - b.id);
  S.meta = Object.fromEntries(m.map(x => [x.name, x.value]));
  S.nextId = S.outbox.reduce((a, b) => Math.max(a, b.id), S.nextId);
  S.sorted = null;
}

export async function init() {
  try {
    if (!('indexedDB' in globalThis)) throw new Error('no idb');
    db = await openDb();
    await loadAll();
  } catch { persistent = false; db = null; }
  try {
    bc = new BroadcastChannel('vaha');
    bc.onmessage = async () => { await loadAll(); emit(false); };
  } catch { /* no BroadcastChannel */ }
}

// local: tell other tabs. notify: repaint this tab (skipped when only sync bookkeeping changed).
function emit(local, notify = true) {
  if (notify) changeCbs.forEach(f => f(local));
  if (local && bc) try { bc.postMessage('changed'); } catch { /* ignore */ }
}
export const onChange = cb => { changeCbs.add(cb); return () => changeCbs.delete(cb); };
export const onWrite = cb => { writeCbs.add(cb); return () => writeCbs.delete(cb); };

async function persist(fn) {
  if (!db) return;
  const t = db.transaction(['readings', 'outbox', 'meta'], 'readwrite');
  fn(t);
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
}

// ---- reads ----
export function getReadings() {
  if (!S.sorted) S.sorted = [...S.readings.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return S.sorted;
}
export const getReading = d => S.readings.get(d) || null;
export const getOutbox = () => S.outbox.slice();
export const outboxCount = () => S.outbox.length;
export const maxOutboxId = () => S.outbox.reduce((a, b) => Math.max(a, b.id), 0);
export const getMeta = k => (k in S.meta ? S.meta[k] : null);

export async function setMeta(k, v) {
  S.meta[k] = v;
  await persist(t => t.objectStore('meta').put({ name: k, value: v }));
}

const clean = r => ({ date: r.date, weight: r.weight, bodyfat: r.bodyfat ?? null, waist: r.waist ?? null });

// ops: [{type:'upsert', reading} | {type:'delete', date}]. Keeps only the latest outbox op per date.
// IndexedDB is written first; the in-memory state changes only if that succeeded, so the two never disagree.
export async function apply(ops) {
  let nextId = S.nextId;
  const readings = new Map(S.readings);
  let outbox = S.outbox;
  const removedIds = [], added = [];
  for (const op of ops) {
    const date = op.type === 'upsert' ? op.reading.date : op.date;
    outbox = outbox.filter(o => { if (o.date === date) { removedIds.push(o.id); return false; } return true; });
    if (op.type === 'upsert') readings.set(date, clean(op.reading)); else readings.delete(date);
    const e = { id: ++nextId, type: op.type, date };
    if (op.type === 'upsert') e.reading = clean(op.reading);
    outbox.push(e);
  }
  for (const e of outbox) if (e.id > S.nextId) added.push(e);
  await persist(t => {
    const rs = t.objectStore('readings'), os = t.objectStore('outbox');
    for (const op of ops) { if (op.type === 'upsert') rs.put(clean(op.reading)); else rs.delete(op.date); }
    removedIds.forEach(id => os.delete(id));
    added.forEach(e => os.put(e));
  });
  Object.assign(S, { readings, outbox, nextId, sorted: null });
  emit(true);
  writeCbs.forEach(f => f());
}

// Called by the sync engine after a successful reconcile.
export async function finishSync({ merged, maxId, rev }) {
  const removed = S.outbox.filter(o => o.id <= maxId).map(o => o.id);
  const outbox = S.outbox.filter(o => o.id > maxId);
  const readings = new Map(merged.map(r => [r.date, clean(r)]));
  for (const o of outbox) { if (o.type === 'upsert') readings.set(o.date, clean(o.reading)); else readings.delete(o.date); }
  const changed = readings.size !== S.readings.size || [...readings].some(([d, r]) => !sameReading(r, S.readings.get(d)));
  const base = merged.map(clean);
  const lastSyncAt = new Date().toISOString();
  await persist(t => {
    const rs = t.objectStore('readings'), os = t.objectStore('outbox'), ms = t.objectStore('meta');
    if (changed) { rs.clear(); readings.forEach(r => rs.put(r)); }
    removed.forEach(id => os.delete(id));
    ms.put({ name: 'baseSnapshot', value: base }); ms.put({ name: 'lastSyncedRevision', value: rev }); ms.put({ name: 'lastSyncAt', value: lastSyncAt });
  });
  Object.assign(S.meta, { baseSnapshot: base, lastSyncedRevision: rev, lastSyncAt });
  S.outbox = outbox;
  if (changed) { S.readings = readings; S.sorted = null; }
  emit(true, changed);   // the header status listens to sync, not to the store, so an unchanged sync repaints nothing
}

const SYNC_KEYS = ['driveFileId', 'lastSyncedRevision', 'baseSnapshot', 'lastSyncAt', 'syncNotes'];
export async function resetSyncState() {
  SYNC_KEYS.forEach(k => delete S.meta[k]);
  await persist(t => SYNC_KEYS.forEach(k => t.objectStore('meta').delete(k)));
}
export async function clearData() {
  S.readings = new Map(); S.outbox = []; S.sorted = null;
  SYNC_KEYS.forEach(k => delete S.meta[k]);
  await persist(t => {
    t.objectStore('readings').clear(); t.objectStore('outbox').clear();
    SYNC_KEYS.forEach(k => t.objectStore('meta').delete(k));
  });
  emit(true);
}
