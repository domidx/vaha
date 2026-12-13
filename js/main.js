import * as store from './store.js';
import * as fmt from './format.js';
import * as sync from './sync.js';
import * as auth from './auth.js';
import * as ui from './ui.js';

await store.init();
fmt.setDateFormat(store.getMeta('dateFormat') || 'DD-MM-YYYY');
ui.applyTheme(store.getMeta('theme') || 'system');
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ((store.getMeta('theme') || 'system') === 'system') ui.applyTheme('system'); });

sync.setFirstSyncHandler(async ({ local, drive }) => {
  const c = await ui.dialog({
    title: 'Data on both this device and Drive',
    html: `<p>This device has <b>${local}</b> readings and Drive has <b>${drive}</b>. How should they be combined?</p>
      <fieldset class="radios"><label><input type="radio" name="m" value="merge" checked> Merge (Drive wins on conflicts)</label>
      <label><input type="radio" name="m" value="drive"> Use Drive data only</label>
      <label><input type="radio" name="m" value="local"> Use this device's data only</label></fieldset>`,
    actions: [{ label: 'Cancel', value: 'cancel' }, { label: 'Continue', value: 'ok', kind: 'primary' }],
  });
  return c.value === 'ok' ? (c.el.querySelector('input[name=m]:checked')?.value || 'merge') : 'cancel';
});

sync.initStatus();
ui.start();

if (auth.configured()) {
  store.onWrite(() => sync.queue(1500));
  window.addEventListener('online', () => { auth.resetBackoff(); sync.queue(300); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync.queue(500); });
  sync.queue(100);
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) {
          ui.toast('Update available', { ms: 60000, action: { label: 'Reload', fn: () => w.postMessage('skipWaiting') } });
        }
      });
    });
  }).catch(() => {});
  // Reload when an update takes over. Not on the very first install: there the new worker only claims the page.
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
}
if (navigator.storage?.persist) { const off = store.onWrite(() => { off(); navigator.storage.persist().catch(() => {}); }); }   // ask once, after the first save
