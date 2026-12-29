// Closed-app reminders on this device (Dec 24). The server learns only WHEN a reminder is due; its
// wording is encrypted here with the family key and decrypted again by the service worker (sw.js).
export function deviceId() { let id=localStorage.getItem('homebase.push.device');if(!id){id=crypto.randomUUID();localStorage.setItem('homebase.push.device',id);}return id; }
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const unb64u = (s) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');

export const supported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof PushManager !== 'undefined' && typeof Notification !== 'undefined';
/** iPhone and iPad only deliver web notifications to a site added to the Home Screen. */
export const needsHomeScreen = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.standalone || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches));

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('homebase-push', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
/** The service worker needs the family key to read a reminder; it cannot see the page's storage. */
export async function rememberSession(session) {
  try {
    const db = await idb();
    await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); if (session) tx.objectStore('kv').put({ vault: session.vaultId, rawKey: session.rawKey }, 'session'); else tx.objectStore('kv').delete('session'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    db.close();
  } catch { /* private mode: reminders then show a plain "Home Base reminder" */ }
}
/** The words the service worker uses when it has no reminder text to show. */
export async function rememberLang(lang) {
  try { const db = await idb(); db.transaction('kv', 'readwrite').objectStore('kv').put(lang, 'lang'); db.close(); } catch { /* private mode */ }
}
const post = (session, body) => fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json', 'x-homebase-vault': session.vaultId }, body: JSON.stringify(body) }).then((r) => r.ok);

/** Turns on notifications for this device. Returns 'on' | 'denied' | 'unsupported' | 'homescreen' | 'failed'. */
export async function enable(session, reg) {
  if (!session || session.mode !== 'cloud' || !session.vaultId) return 'failed';
  if (!supported()) return needsHomeScreen() ? 'homescreen' : 'unsupported';
  const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (perm !== 'granted') return 'denied';
  try {
    reg = reg || (await navigator.serviceWorker.ready);
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const k = await fetch('/api/push').then((r) => r.json());
      if (!k || !k.ok) return 'failed';
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(k.key) });
    }
    await rememberSession(session);
    return (await post(session, { op: 'subscribe', endpoint: sub.endpoint })) ? 'on' : 'failed';
  } catch { return 'failed'; }
}
/** Signing out: forget the family key here, stop this device's notifications and tell the server. Never throws. */
export async function disable(session, reg) {
  await rememberSession(null); lastSent=null;
  try {
    if (!('serviceWorker' in navigator)) return;
    reg = reg || (await navigator.serviceWorker.getRegistration());
    const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    if (!sub) return;
    if (session && session.vaultId) await Promise.race([post(session, { op: 'unsubscribe', endpoint: sub.endpoint }).catch(() => false), new Promise((r) => setTimeout(r, 2500))]);
    await sub.unsubscribe();
  } catch { /* offline or unsupported: the key is already gone, so nothing can be read here */ }
}
export async function isOn(reg) {
  try { if (!supported() || Notification.permission !== 'granted') return false; reg = reg || (await navigator.serviceWorker.getRegistration()); return !!(reg && (await reg.pushManager.getSubscription())); } catch { return false; }
}

let lastSent = null;
/** Sends the family's upcoming reminder times (wording encrypted) so they can fire with the app closed. */
export async function syncReminders(session, rows, personal = []) {
  if (!session || session.mode !== 'cloud' || !session.vaultId || !session.rawKey) return false;
  const plain = JSON.stringify({ rows,personal,device:deviceId() });
  if (plain === lastSent) return true;
  try {
    const key = await crypto.subtle.importKey('raw', unb64(session.rawKey), 'AES-GCM', false, ['encrypt']);
    const reminders = [];
    const reg=await navigator.serviceWorker.getRegistration(); const sub=reg && await reg.pushManager.getSubscription();
    for (const r of [...rows, ...(sub ? personal : []).map(r=>({...r,key:`device:${deviceId()}:${r.key}`,recipient:sub?.endpoint || ''}))]) {
      const text = JSON.stringify({ title: r.title, body: r.body, url:r.url });
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
      const h = hex(await crypto.subtle.digest('SHA-256', enc.encode(session.rawKey + '|' + text))).slice(0, 32);
      reminders.push({ key: r.key, at: r.at, h, recipient:r.recipient || null, payload: JSON.stringify({ iv: b64(iv), data: b64(data), h }) });
    }
    if (await post(session, { op: 'sync', device:deviceId(), endpoint:sub?.endpoint || '', reminders })) { lastSent = plain; return true; }
  } catch { /* offline: the next change tries again */ }
  return false;
}
