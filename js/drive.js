// Minimal Google Drive v3 REST client for the single data file.
import * as auth from './auth.js';
import { FILE_NAME } from './config.js';

const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
export class DriveError extends Error {
  constructor(status, reason, msg) { super(msg || reason || `Drive error ${status}`); this.name = 'DriveError'; this.status = status; this.reason = reason; }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function call(url, init = {}) {
  let reauthed = false;
  for (let attempt = 0; ; attempt++) {
    const token = await auth.getToken({ interactive: false });
    let res;
    try { res = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } }); } catch { throw new DriveError(0, 'network', 'Network unavailable'); }
    if (res.ok) return res;
    let reason = '';
    try { const j = await res.clone().json(); reason = j.error?.errors?.[0]?.reason || j.error?.message || ''; } catch { /* not json */ }
    if (res.status === 401) { auth.invalidate(); if (!reauthed) { reauthed = true; continue; } throw new DriveError(401, 'auth', 'Google sign-in expired'); }
    const rate = res.status === 429 || res.status >= 500 || (res.status === 403 && /rate/i.test(reason));
    if (rate && attempt < 5) { await sleep(1000 * 2 ** attempt); continue; }
    throw new DriveError(res.status, reason, `Drive error ${res.status}${reason ? ': ' + reason : ''}`);
  }
}

const FIELDS = 'id,name,trashed,modifiedTime,md5Checksum,appProperties';

// The working file lives in the hidden per-app folder (appDataFolder), invisible in My Drive.
async function listFiles(q, { spaces = 'drive', fields = 'id,name,modifiedTime', pageSize } = {}) {
  const p = { q, spaces, orderBy: 'modifiedTime desc', fields: `files(${fields})` };
  if (pageSize) p.pageSize = String(pageSize);
  return (await (await call(`${API}/files?${new URLSearchParams(p)}`)).json()).files || [];
}
export async function findFile() {
  return (await listFiles(`name='${FILE_NAME}' and trashed=false`, { spaces: 'appDataFolder', fields: FIELDS }))[0] || null;
}
export async function getMeta(id) { return (await call(`${API}/files/${id}?fields=${FIELDS}`)).json(); }
export async function download(id) { return (await call(`${API}/files/${id}?alt=media`)).text(); }

async function multipart(meta, csv) {
  const b = 'vaha' + Math.random().toString(36).slice(2);
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: text/csv\r\n\r\n${csv}\r\n--${b}--`;
  const res = await call(`${UP}/files?uploadType=multipart&fields=${FIELDS}`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body });
  return res.json();
}
export function create(csv, appProperties) {
  return multipart({ name: FILE_NAME, mimeType: 'text/csv', parents: ['appDataFolder'], appProperties: { app: 'vaha', ...appProperties } }, csv);
}
// Visible backup copy in the root of My Drive (needs the drive.file scope).
export function createBackup(name, csv) {
  return multipart({ name, mimeType: 'text/csv', parents: ['root'], appProperties: { app: 'vaha', kind: 'backup' } }, csv);
}
export const BACKUP_SINGLE = 'Vaha backup.csv';
export const listBackups = () => listFiles(`name contains 'Vaha backup' and trashed=false and 'root' in parents`, { pageSize: 30 });
// Single-file backup: overwrite "Vaha backup.csv" in My Drive (Drive keeps earlier versions of it), or create it the first time.
export async function backupToSingleFile(csv) {
  const found = (await listFiles(`name='${BACKUP_SINGLE}' and trashed=false and 'root' in parents`, { fields: 'id' }))[0];
  if (found) { await update(found.id, csv); return { id: found.id, updated: true }; }
  const c = await createBackup(BACKUP_SINGLE, csv);
  return { id: c.id, updated: false };
}

export async function update(id, csv) {
  const res = await call(`${UP}/files/${id}?uploadType=media&fields=id,md5Checksum,modifiedTime`, { method: 'PATCH', headers: { 'Content-Type': 'text/csv' }, body: csv });
  return res.json();
}
export async function patchProps(id, props) {
  const res = await call(`${API}/files/${id}?fields=${FIELDS}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appProperties: props }) });
  return res.json();
}
