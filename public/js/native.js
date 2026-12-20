// Android app glue (Capacitor). The same web code runs on the web and inside the Android app;
// on the web every function here falls back to plain browser behavior.
//
// Inside the app the page is served from https://localhost, so calls to our own sync API must
// name the server explicitly (API_ORIGIN), and the server answers CORS for the app's origin.
export const API_ORIGIN = 'https://hb-7x4k9m.sites.tab.bot';

const cap = () => (typeof window !== 'undefined' ? window.Capacitor : null);
export const isNative = () => { const c = cap(); return !!(c && typeof c.isNativePlatform === 'function' && c.isNativePlatform()); };

// '/api/vault/…' on the web (same origin), 'https://hb-7x4k9m.sites.tab.bot/api/vault/…' in the app.
export const api = (path) => (isNative() ? API_ORIGIN : '') + path;

function call(method, options = {}) {
  if (!isNative()) return Promise.resolve(null);
  try { return Promise.resolve(cap().nativePromise('HomeBase', method, options)).catch((e) => { console.warn('HomeBase.' + method, e); return null; }); }
  catch (e) { console.warn('HomeBase.' + method, e); return Promise.resolve(null); }
}

// Walmart, YNAB, Hebcal… open in the phone's own browser (or the app that handles the link,
// e.g. the Walmart app), never inside the Home Base WebView.
export function openExternal(url) {
  if (isNative()) return call('openExternal', { url });
  const w = window.open(url, '_blank');
  if (w) { try { w.opener = null; } catch {} } else location.href = url;
  return Promise.resolve(null);
}

// In the app, any tap on an outside https link goes to openExternal.
export function installLinkHandler() {
  if (!isNative()) return;
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.hasAttribute('download')) return;
    const href = a.href || '';
    if (/^https?:/i.test(href) && !href.startsWith(location.origin)) { e.preventDefault(); openExternal(href); }
  }, true);
}

// Saves a text file: Downloads in the app, a normal browser download on the web.
export async function saveFile(name, text, mime = 'application/json') {
  if (isNative()) { const r = await call('saveFile', { name, text, mime }); return !!(r && r.saved); }
  const blob = new Blob([text], { type: mime });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}

// Home-screen widgets read a small decrypted snapshot kept in the app's private storage
// (Android SharedPreferences: only this app can read it, and it is excluded from backups).
let lastWidgetJson = '';
export function saveWidgetData(data) {
  if (!isNative()) return Promise.resolve(null);
  const json = JSON.stringify(data);
  if (json === lastWidgetJson) return Promise.resolve(null);
  lastWidgetJson = json;
  return call('saveWidgetData', { json });
}
export function clearWidgetData() { lastWidgetJson = ''; return call('clearWidgetData'); }

// A widget tap opens the app at a section ('calendar', 'meals', 'grocery', 'chores', 'money', 'home').
export async function takeLaunchSection() { const r = await call('takeLaunchSection'); return (r && r.section) || null; }

// Wall mode keeps the screen on (the browser's Wake Lock API is not available in the app).
export function keepAwake(on) { return call('keepAwake', { on: !!on }); }
