// Home Base service worker: shows reminder notifications and opens the app when one is tapped.
// It does not cache anything (the app always loads fresh from the server).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const url = new URL(e.notification.data?.url || './#/calendar', self.location.origin); if(url.origin!==self.location.origin)return;
    for (const c of all) { if ('focus' in c) { await c.navigate(url.href);await c.focus(); return; } }
    if (self.clients.openWindow) await self.clients.openWindow(url.href);
  })());
});

// A reminder came due. The push itself is empty: the wording is fetched (still encrypted with the
// family key) and decrypted here, so the server never reads it.
const ICON = { icon: 'icon-v4-192.png', badge: 'icon-v4-192.png' };
function savedSession() {
  return new Promise((res) => {
    try {
      const r = indexedDB.open('homebase-push', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onerror = () => res(null);
      r.onsuccess = () => { try { const g = r.result.transaction('kv').objectStore('kv').get('session'); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null); } catch { res(null); } };
    } catch { res(null); }
  });
}
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function showDue() {
  let shown = 0;
  try {
    const s = await savedSession();
    if (s && s.vault && s.rawKey) {
      const r = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json', 'x-homebase-vault': s.vault }, body: JSON.stringify({op:'due',endpoint:(await self.registration.pushManager.getSubscription())?.endpoint || ''}) });
      const j = await r.json();
      const key = await crypto.subtle.importKey('raw', unb64(s.rawKey), 'AES-GCM', false, ['decrypt']);
      for (const rem of (j && j.reminders) || []) {
        try {
          const p = JSON.parse(rem.payload);
          const text = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p.iv) }, key, unb64(p.data))));
          await self.registration.showNotification(String(text.title || 'Reminder'), { body: String(text.body || ''), tag: rem.key, data:{url:text.url || '#/calendar'}, ...ICON });
          shown++;
        } catch { /* a reminder from before a passcode change: skip it */ }
      }
    }
  } catch { /* offline or blocked: fall through to the plain notice */ }
  if (!shown) await self.registration.showNotification('Home Base reminder', { body: 'Open Home Base to see what’s coming up.', tag: 'homebase-reminder', ...ICON });
}
self.addEventListener('push', (e) => e.waitUntil(showDue()));
