// Sync engine: reconciles the local store with Vaha.csv on Drive (see spec section 5).
import * as store from './store.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { parseCsv, serializeCsv } from './csv.js';
import { sameReading, LIMITS } from './calc.js';

export const status = { state: 'local', message: '' };
const subs = new Set();
export const onStatus = cb => { subs.add(cb); return () => subs.delete(cb); };
function set(state, message = '') { status.state = state; status.message = message; subs.forEach(f => f(status)); }
export function initStatus() {
  if (!auth.configured()) set('local'); else if (!auth.wasSignedIn()) set('signedout'); else set(store.outboxCount() ? 'pending' : 'synced');
}

let running = false, again = false, timer = null, firstSyncHandler = null;
export const setFirstSyncHandler = f => { firstSyncHandler = f; };
export function queue(delay = 1500) {
  if (!auth.configured() || !auth.wasSignedIn()) { initStatus(); return; }
  clearTimeout(timer); timer = setTimeout(() => syncNow(), delay);
}

const toMap = arr => new Map((arr || []).map(r => [r.date, r]));
const csvOf = m => serializeCsv([...m.values()]);
const fmtNote = r => (r ? `${r.weight} kg${r.bodyfat != null ? `, ${r.bodyfat}%` : ''}${r.waist != null ? `, ${r.waist} cm` : ''}` : 'no reading');

async function addNotes(notes) {
  if (!notes.length) return;
  const old = store.getMeta('syncNotes') || [];
  await store.setMeta('syncNotes', [...notes.map(n => ({ at: new Date().toISOString(), ...n })), ...old].slice(0, 50));
}

export async function syncNow({ interactive = false, prompt = '' } = {}) {
  if (!auth.configured()) { set('local'); return; }
  if (running) { again = true; return; }
  running = true;
  try {
    const go = () => run(interactive, prompt);
    if (navigator.locks) await navigator.locks.request('vaha-sync', go); else await go();
  } catch (e) {
    if (e instanceof auth.AuthError) set(e.code === 'signed-out' ? 'signedout' : e.code === 'offline' ? 'pending' : 'needs-auth', e.code);
    else if (e instanceof drive.DriveError && e.status === 0) set('pending', 'offline');
    else if (e instanceof drive.DriveError && (e.status === 401 || (e.status === 403 && /^(insufficientPermissions|authError|forbidden)$/.test(e.reason)))) set('needs-auth', 'expired or revoked');
    else if (e && e.syncState) set(e.syncState, e.message);
    else set('error', e?.message || String(e));
  } finally {
    running = false;
    if (again) { again = false; queue(300); }
  }
}

// Download Vaha.csv and parse it. Refuses a file that is mostly unreadable so it is never overwritten.
async function readRemote(fileId) {
  const text = await drive.download(fileId);
  if (!text.trim()) return new Map();
  const parsed = parseCsv(text);
  if (parsed.error || (parsed.total && parsed.skipped.length / parsed.total > 0.2)) throw new Error('Drive file is not readable as Vaha data; not changing it');
  return toMap(parsed.readings);
}

async function syncHeight(fileId, meta) {
  const local = store.getMeta('height');
  if (store.getMeta('heightDirty')) {
    try {
      await drive.patchProps(fileId, { height_cm: local == null ? null : String(local) });
      await store.setMeta('heightDirty', false);
    } catch (e) { if (e instanceof drive.DriveError && e.status !== 0) return; throw e; }   // a failed height upload must not block the data sync
  } else {
    const rh = meta?.appProperties?.height_cm;
    const h = Number(rh);
    if (rh != null && String(local) !== rh && h >= LIMITS.height[0] && h <= LIMITS.height[1]) await store.setMeta('height', h);
  }
}

async function run(interactive, prompt) {
  set('syncing');
  await auth.getToken({ interactive, prompt });
  let fileId = store.getMeta('driveFileId');
  let meta = null;

  if (fileId) {
    try { meta = await drive.getMeta(fileId); if (meta.trashed) throw new drive.DriveError(404, 'trashed'); } catch (e) {
      if (e instanceof drive.DriveError && e.status === 404) { const err = new Error('The data file is missing from Drive'); err.syncState = 'missing'; throw err; }
      throw e;
    }
  } else {
    const found = await drive.findFile();
    if (found) { fileId = found.id; meta = found; await store.setMeta('driveFileId', fileId); } else {
      const local = store.getReadings();
      const h = store.getMeta('height');
      const created = await drive.create(serializeCsv(local), h ? { height_cm: String(h) } : {});
      await store.setMeta('driveFileId', created.id);
      await store.setMeta('heightDirty', false);
      await store.finishSync({ merged: local, maxId: store.maxOutboxId(), rev: created.md5Checksum });
      return set('synced');
    }
  }

  await syncHeight(fileId, meta);

  // First sync on this device against an existing file.
  if (!store.getMeta('baseSnapshot')) {
    const R = await readRemote(fileId);
    const L = toMap(store.getReadings());
    const maxId = store.maxOutboxId();   // taken together with L, so a write made while the dialog is open stays queued
    let M;
    if (!L.size) M = R; else if (!R.size) M = L; else {
      const choice = firstSyncHandler ? await firstSyncHandler({ local: L.size, drive: R.size }) : 'merge';
      if (choice === 'cancel') { const err = new Error('First sync cancelled'); err.syncState = 'signedout'; throw err; }
      M = choice === 'drive' ? R : choice === 'local' ? L : new Map([...L, ...R]);
    }
    let rev = meta.md5Checksum;
    if (csvOf(M) !== csvOf(R)) {
      const fresh = await drive.getMeta(fileId);
      if (fresh.md5Checksum !== meta.md5Checksum) { const err = new Error('Drive file changed during sync, retrying'); err.syncState = 'pending'; queue(500); throw err; }
      rev = (await drive.update(fileId, csvOf(M))).md5Checksum;
    }
    await store.finishSync({ merged: [...M.values()], maxId, rev });
    return set('synced');
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const changed = meta.md5Checksum !== store.getMeta('lastSyncedRevision');
    const baseMap = toMap(store.getMeta('baseSnapshot'));
    let R = baseMap;
    if (changed) {
      R = await readRemote(fileId);
    }
    const outbox = store.getOutbox();
    const maxId = outbox.length ? outbox[outbox.length - 1].id : store.maxOutboxId();
    const M = new Map(R); const notes = []; let deletes = 0;
    for (const op of outbox) {
      const mine = op.type === 'upsert' ? op.reading : null;
      if (changed) {
        const rv = R.get(op.date);
        if (!sameReading(baseMap.get(op.date), rv) && !sameReading(rv, mine)) notes.push({ date: op.date, text: `Kept this device's value (${fmtNote(mine)}); Drive had ${fmtNote(rv)}` });
      }
      if (op.type === 'upsert') M.set(op.date, mine); else { if (R.has(op.date)) deletes++; M.delete(op.date); }
    }
    if (M.size < R.size - deletes) throw new Error('Refused to upload: would lose rows');
    let rev = meta.md5Checksum;
    if (csvOf(M) !== csvOf(R)) {
      const fresh = await drive.getMeta(fileId);
      if (fresh.md5Checksum !== meta.md5Checksum) { meta = fresh; continue; }
      rev = (await drive.update(fileId, csvOf(M))).md5Checksum;
    }
    await store.finishSync({ merged: [...M.values()], maxId, rev });
    await addNotes(notes);
    return set('synced');
  }
  throw new Error('Drive file keeps changing; try again');
}

// Used after the Drive file went missing: forget it and create a new one from local data.
export async function recreate({ prompt = '' } = {}) {
  await store.resetSyncState();
  await store.setMeta('heightDirty', true);
  return syncNow({ interactive: true, prompt });
}
// Drop the link to the current account's file and sign in again with an account chosen by the user.
export async function switchAccount() {
  auth.signOut();
  await store.resetSyncState();
  initStatus();
  return syncNow({ interactive: true, prompt: 'select_account' });
}
