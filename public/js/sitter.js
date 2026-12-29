import { _t, LANG, clockText, dateText } from './i18n.js';
// Babysitter page (Esti, Nov 9: pick C, tonight as a timeline, "Anytime tonight" for things with no set time,
// Call Mom / Emergency on top, and a link she can share for a while that turns itself off).
// The link carries its own random key after the # (never sent to the server); the page is encrypted with it.
// Pure module, no page code, so a native app can reuse it.
export const LENGTHS = [['tonight', _t('Tonight')], ['24h', _t('24 hours')], ['3d', _t('3 days')]];
const pad = (n) => String(n).padStart(2, '0');
// "Tonight" ends at 6 AM tomorrow (local time).
export function expiryFor(choice, nowMs) {
  const n = new Date(nowMs);
  if (choice === '24h') return nowMs + 24 * 3600e3;
  if (choice === '3d') return nowMs + 72 * 3600e3;
  const e = new Date(n.getFullYear(), n.getMonth(), n.getDate() + (n.getHours() < 6 ? 0 : 1), 6, 0, 0);
  return e.getTime();
}
export const isExpired = (snap, nowMs) => !snap || !(snap.expiresAt > nowMs);
export function linkUrl(origin, id, key) { return `${origin}/#/s/${id}/${key}`; }
export function parseLink(hash) {
  const m = /^#\/s\/([0-9a-f]{64})\/([A-Za-z0-9_-]{20,})$/.exec(String(hash || ''));
  return m ? { id: m[1], key: m[2] } : null;
}
// base64url <-> base64 for the key in the link
export const toUrlKey = (b64) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromUrlKey = (k) => { const s = k.replace(/-/g, '+').replace(/_/g, '/'); return s + '==='.slice((s.length + 3) % 4); };
export function cleanTime(v) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim()); if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return ''; return pad(Number(m[1])) + ':' + m[2]; }
export function splitSteps(steps) {
  const timed = steps.filter((s) => cleanTime(s.time)).sort((a, b) => cleanTime(a.time).localeCompare(cleanTime(b.time)));
  return { timed, anytime: steps.filter((s) => !cleanTime(s.time)) };
}
export function fmtUntil(ms) {
  const d = new Date(ms); const h = d.getHours();
  if (LANG !== 'en') return `${dateText(d, { weekday: 'short' })} ${clockText(h, d.getMinutes())}`;
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  return `${day} ${h % 12 || 12}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}
// What the sitter sees. Only what's on this page goes into the link, nothing else from the family's data.
export function buildSnapshot({ lang, familyName, kids, steps, info, expiresAt, nowMs }) {
  return {
    v: 1, ...(lang && lang !== 'en' ? { lang } : {}), familyName: familyName || '', createdAt: nowMs, expiresAt,
    kids: (kids || []).map((k) => ({ name: k.name, color: k.color })),
    steps: (steps || []).map((s) => ({ time: cleanTime(s.time), emoji: s.emoji || '', text: s.text || '' })).filter((s) => s.text),
    info: {
      contacts: ((info && info.contacts) || []).filter((c) => c && c.phone).map((c) => ({ label: c.label || _t('Call'), phone: c.phone })),
      emergency: (info && info.emergency) || '911',
      allergies: (info && info.allergies) || '', rules: (info && info.rules) || '', wifi: (info && info.wifi) || '', address: (info && info.address) || '', notes: (info && info.notes) || '',
      hatzalah: info && info.hatzalah != null ? info.hatzalah : HATZALAH_CLEVELAND, poison: info && info.poison != null ? info.poison : POISON_CONTROL,
      pedi: (info && info.pedi) || '', pediPhone: (info && info.pediPhone) || '', doorCode: (info && info.doorCode) || '', kitchen: (info && info.kitchen) || '',
    },
  };
}
// Kids' timed tasks for tonight (3 PM on), as sitter steps.
export function fromRoutines(rows) {
  return rows.filter((r) => cleanTime(r.c.time) >= '15:00').map((r) => {
    const st = Array.isArray(r.c.steps) ? r.c.steps.map((s) => s.title).filter(Boolean) : [];
    return { time: cleanTime(r.c.time), emoji: r.c.emoji && r.c.emoji !== '\u2B50' ? r.c.emoji : '', text: `${r.kidName}: ${r.c.title}${st.length ? ` (${st.join(', ')})` : ''}` };
  });
}
export const telHref = (phone) => 'tel:' + String(phone || '').replace(/[^\d+]/g, '');

// Clean UI (Esti, Dec 19: "Babysitter should be option 1 but also include address, hatzalah, etc.").
// Hatzalah Cleveland's emergency line, checked on hatzalahcleveland.org on 2026-12-19 (it covers Beachwood, Cleveland
// Heights and University Heights; 911 stays the first call for fire/police). Poison Control is the national line.
// Both are only defaults: the family can change them in the sitter info.
export const HATZALAH_CLEVELAND = '216-888-1818';
export const POISON_CONTROL = '1-800-222-1222';
export const ADDRESS_HINT = _t('University Heights, OH 44118');
export const smsHref = (phone) => 'sms:' + String(phone || '').replace(/[^\d+]/g, '');
// Every number the sitter might need, in the order to call them. Empty numbers are left out.
export function emergencyList(info) {
  const i = info || {};
  const rows = [
    { label: _t('Hatzalah'), phone: i.hatzalah == null ? HATZALAH_CLEVELAND : i.hatzalah, kind: 'sos', sub: _t('Medical emergency') },
    { label: _t('Emergency'), phone: i.emergency || '911', kind: 'sos', sub: _t('Fire · police · ambulance') },
    { label: _t('Poison Control'), phone: i.poison == null ? POISON_CONTROL : i.poison, kind: 'help', sub: _t('Open 24 hours') },
    { label: i.pedi ? _t('Pediatrician · {0}', i.pedi) : _t('Pediatrician'), phone: i.pediPhone || '', kind: 'help', sub: '' },
    ...((i.contacts || []).map((c) => ({ label: c.label || _t('Call'), phone: c.phone, kind: 'family', sub: '' }))),
  ];
  return rows.filter((r) => String(r.phone || '').trim());
}
// House info rows for the card and the shared page (only the filled ones).
export function houseRows(info) {
  const i = info || {};
  return [[_t('Wi-Fi'), i.wifi], [_t('Door / alarm code'), i.doorCode], [_t('Allergies & health'), i.allergies], [_t('Kosher kitchen'), i.kitchen], [_t('House rules'), i.rules], [_t('Kids notes'), i.notes]]
    .filter(([, v]) => String(v || '').trim());
}
