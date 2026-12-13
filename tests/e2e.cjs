// Run from the repo root with: python3 -m http.server 8099 &   then   node tests/e2e.cjs
const { chromium } = require('playwright');
const crypto = require('crypto'); const fs = require('fs');
const BASE = 'http://localhost:8099/';
const md5 = s => crypto.createHash('md5').update(s).digest('hex');
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };

function fakeDrive() {
  const d = { file: null, down: false, uploads: 0, props: {} };
  d.set = csv => { d.file = { id: 'F1', csv, md5: md5(csv) }; };
  d.handler = async route => {
    const r = route.request(), u = new URL(r.url()), m = r.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (d.down) return route.abort('internetdisconnected');
    const json = (o, st = 200) => route.fulfill({ status: st, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(o) });
    const meta = () => ({ id: d.file.id, name: 'Vaha.csv', md5Checksum: d.file.md5, modifiedTime: 'x', appProperties: { app: 'vaha', ...d.props } });
    if (u.pathname === '/drive/v3/files' && m === 'GET') return json({ files: d.file ? [meta()] : [] });
    if (u.pathname === '/upload/drive/v3/files' && m === 'POST') {
      const parts = r.postData().split(/--vaha\w+/); const csv = parts[2].split('\r\n\r\n')[1].replace(/\r\n$/, '');
      d.set(csv); d.uploads++; return json(meta());
    }
    const id = u.pathname.split('/').pop();
    if (u.pathname.startsWith('/upload') && m === 'PATCH') { d.set(r.postData()); d.uploads++; return json(meta()); }
    if (m === 'PATCH') { Object.assign(d.props, JSON.parse(r.postData()).appProperties); return json(meta()); }
    if (u.searchParams.get('alt') === 'media') return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/csv' }, body: d.file.csv });
    return json(meta());
  };
  return d;
}
async function newPage(browser, drive, { signedIn = true } = {}) {
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await ctx.addInitScript(si => { if (si) localStorage.setItem('vaha.signedIn', '1'); }, signedIn);
  await ctx.route('**/js/config.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync('js/config.js', 'utf8').replace("CLIENT_ID = ''", "CLIENT_ID = 'test'") }));
  await ctx.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: "window.google={accounts:{oauth2:{initTokenClient:c=>({requestAccessToken:()=>setTimeout(()=>c.callback({access_token:'t',expires_in:3600}),10)}),revoke(){}}}};" }));
  await ctx.route('https://www.googleapis.com/**', drive.handler);
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.errs = errs;
  await p.goto(BASE + 'index.html'); await p.waitForTimeout(500);
  return p;
}
const add = async (p, date, w) => { await p.evaluate(() => { location.hash = '#/add'; }); await p.waitForSelector('#f-date'); await p.fill('#f-date', date); await p.fill('#f-weight', String(w)); await p.click('button[type=submit]'); await p.waitForTimeout(300); };
const poke = async p => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(1800); };
const status = p => p.locator('#sync').getAttribute('data-state');
const csvRows = d => d.file.csv.trim().split('\n').slice(1).map(l => l.split(',')[0]);

(async () => {
  const b = await chromium.launch();
  // A: create + upload sorted, past insert
  let d = fakeDrive(); let p = await newPage(b, d);
  await add(p, '10-03-2026', 80); await add(p, '03-03-2026', 81); await p.waitForTimeout(2500);
  ok(await status(p) === 'synced', 'A status synced after writes'); ok(JSON.stringify(csvRows(d)) === '["2026-03-03","2026-03-10"]', 'A Drive file created, sorted: ' + csvRows(d));
  // B: remote adds a row elsewhere, local adds one -> both kept (acceptance 10)
  d.set(d.file.csv + '2026-03-17,79.5,,\n'); await add(p, '24-03-2026', 78); await p.waitForTimeout(2500);
  ok(JSON.stringify(csvRows(d)) === '["2026-03-03","2026-03-10","2026-03-17","2026-03-24"]', 'B merge keeps remote+local: ' + csvRows(d));
  await p.evaluate(() => { location.hash = '#/history'; }); await p.waitForTimeout(300);
  ok((await p.locator('.hlist .hrow').count()) === 4, 'B local shows 4 rows');
  // C: Drive unreachable -> pending, then back -> uploaded (acceptance 8/9)
  d.down = true; await add(p, '31-03-2026', 77); await add(p, '07-04-2026', 76); await p.waitForTimeout(2500);
  ok(await status(p) === 'pending', 'C status pending while offline'); ok((await p.locator('#sync').innerText()).includes('2 changes'), 'C shows 2 changes waiting');
  d.down = false; const before = d.uploads; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(2000);
  ok(await status(p) === 'synced' && d.uploads === before + 1 && csvRows(d).length === 6, 'C one upload after reconnect, 6 rows');
  // E: unchanged sync must not repaint (chart drag position kept)
  await p.evaluate(() => { location.hash = '#/charts'; }); await p.waitForTimeout(500);
  await p.evaluate(() => { window.__plot = document.querySelector('.plot svg'); });
  await poke(p); ok(await p.evaluate(() => window.__plot.isConnected), 'E no-change sync leaves Charts DOM untouched');
  const up = d.uploads; await poke(p); ok(d.uploads === up, 'E no-change sync uploads nothing');
  ok(p.errs.length === 0, 'A-E no page errors ' + p.errs);

  // D: first sync against a corrupt Drive file must NOT overwrite it
  d = fakeDrive(); d.set('this is not,a vaha file\nfoo,bar\n'); const orig = d.file.csv;
  p = await newPage(b, d); await add(p, '10-03-2026', 80); await p.waitForTimeout(2500);
  ok(d.file.csv === orig && d.uploads === 0, 'D corrupt Drive file left untouched'); ok(await status(p) === 'error', 'D status error');
  // D2: first sync with good remote shows the merge dialog, "merge" unions
  d = fakeDrive(); d.set('date,weight_kg,bodyfat_pct,waist_cm\n2026-01-01,90,,\n');
  d.down = true; p = await newPage(b, d); await add(p, '10-03-2026', 80); await p.waitForTimeout(2000); d.down = false;
  await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForSelector('#dlg[open]', { timeout: 4000 });
  await p.click('#dlg .dact button[value=ok]'); await p.waitForTimeout(1500);
  ok(JSON.stringify(csvRows(d)) === '["2026-01-01","2026-03-10"]', 'D2 first-sync merge: ' + csvRows(d));

  // F: dialog Enter -> primary; Esc/cancel unaffected
  await p.evaluate(() => { location.hash = '#/settings'; }); await p.waitForTimeout(300);
  await p.click('#s-exp'); await p.waitForSelector('#dlg[open]'); await p.check('input[name=em][value=range]'); await p.focus('#x-from'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  ok(!(await p.evaluate(() => document.getElementById('dlg').open)), 'F Enter in export dialog closes it'); 
  // F2: export via Enter downloads (primary action, not cancel)
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 3000 }).catch(() => null), (async () => { await p.click('#s-exp'); await p.waitForSelector('#dlg[open]'); await p.focus('#x-calc'); await p.keyboard.press('Enter'); })()]);
  ok(!!dl, 'F2 Enter in export dialog runs Export, not Cancel');
  // G: malformed hash
  await p.evaluate(() => { location.hash = '#/edit/%E0%A4%A'; }); await p.waitForTimeout(300);
  ok(p.errs.length === 0, 'G malformed hash: no page error ' + p.errs);
  // H: native date picker wiring still updates the text field + preview
  await p.evaluate(() => { location.hash = '#/add'; }); await p.waitForSelector('#f-date');
  await p.evaluate(() => { const n = document.querySelector('[data-nat=f-date]'); n.value = '2026-03-10'; n.dispatchEvent(new Event('change')); });
  ok((await p.inputValue('#f-date')) === '10-03-2026' && (await p.inputValue('#f-weight')) === '80.0' && (await p.innerText('#n-date')).includes('exists'), 'H picker fills date, loads existing reading, shows notice');
  // I: different-account button on missing banner
  d.file = null; await p.evaluate(() => { location.hash = '#/home'; }); 
  await b.close();

  // first-visit reload (fresh context, real SW)
  const b2 = await chromium.launch(); const c2 = await b2.newContext(); const q = await c2.newPage(); let navs = 0; q.on('framenavigated', f => { if (f === q.mainFrame()) navs++; });
  await q.goto(BASE + 'index.html'); await q.waitForTimeout(2500); ok(navs === 1, 'J first visit: no reload (navigations=' + navs + ')');
  const keys = await q.evaluate(() => caches.keys()); ok(keys.length === 1 && keys[0] === 'vaha-v1.5.1', 'J cache name ' + keys);
  await b2.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
