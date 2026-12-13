// Google Identity Services token model. The access token lives in memory only.
import { CLIENT_ID, SCOPE } from './config.js';

const FLAG = 'vaha.signedIn';
let token = null, exp = 0, client = null, pending = null, lastFail = 0, gsiPromise = null;

export class AuthError extends Error { constructor(code) { super(code); this.name = 'AuthError'; this.code = code; } }

export const configured = () => !!CLIENT_ID;
export function wasSignedIn() { try { return localStorage.getItem(FLAG) === '1'; } catch { return false; } }
function setFlag(v) { try { v ? localStorage.setItem(FLAG, '1') : localStorage.removeItem(FLAG); } catch { /* ignore */ } }
const hasToken = () => !!token && Date.now() < exp - 60000;
export const invalidate = () => { token = null; };
// Lets the next non-interactive attempt try again (called when the network comes back).
export const resetBackoff = () => { lastFail = 0; };

function loadGsi() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiPromise) return gsiPromise;
  gsiPromise = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => res(); s.onerror = () => { gsiPromise = null; s.remove(); rej(new AuthError('offline')); };
    document.head.appendChild(s);
  });
  return gsiPromise;
}

async function request(prompt, timeoutMs) {
  await loadGsi();
  if (!client) {
    client = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope: SCOPE,
      callback: r => pending && pending.ok(r),
      error_callback: e => pending && pending.fail(e),
    });
  }
  if (pending) pending.fail({ type: 'superseded' });
  return new Promise((res, rej) => {
    const timer = setTimeout(() => { pending = null; rej(new AuthError('timeout')); }, timeoutMs);
    pending = {
      ok: r => {
        clearTimeout(timer); pending = null;
        if (r.error || !r.access_token) return rej(new AuthError(r.error || 'denied'));
        token = r.access_token; exp = Date.now() + (Number(r.expires_in) || 3600) * 1000; setFlag(true); res(token);
      },
      fail: e => { clearTimeout(timer); pending = null; rej(new AuthError(e?.type || 'error')); },
    };
    client.requestAccessToken({ prompt });
  });
}

// interactive=true must be called from a user gesture (button click).
export async function getToken({ interactive = false, prompt = '' } = {}) {
  if (hasToken()) return token;
  if (!interactive) {
    if (!wasSignedIn()) throw new AuthError('signed-out');
    if (navigator.onLine === false) throw new AuthError('offline');
    if (Date.now() - lastFail < 5 * 60000) throw new AuthError('needs-auth');
    try { return await request('', 15000); } catch (e) { if (e.code !== 'offline') lastFail = Date.now(); throw e; }
  }
  lastFail = 0;
  return request(prompt, 120000);
}

export function signOut() {
  try { if (token && globalThis.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {}); } catch { /* ignore */ }
  token = null; setFlag(false);
}
