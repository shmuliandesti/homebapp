import { _t } from './i18n.js';
// Walmart list helpers. Walmart has no public consumer cart API. What works (verified in a
// real browser on 2026-11-06, as a guest with no login): Walmart's affiliate add-to-cart link
//   https://affil.walmart.com/cart/addToCart?items=ITEMID|QTY,ITEMID|QTY
// It redirects to walmart.com and drops every in-stock item into the shopper's cart with the
// quantity given. An out-of-stock item shows "Unable to add to Cart" with a "Go to cart" button.
// The app no longer matches items to products (Esti, 2026-11-08: matching removed from the UI); Shop calls
// shopQueue with no matches, so every item opens as a search. The cart helpers stay as a tested library.

export const CART_BASE = 'https://affil.walmart.com/cart/addToCart?items=';
export const norm = (name) => String(name || '').toLowerCase().replace(/^\s*\d+(\.\d+)?\s*(x|lbs?|oz|pk|pack|ct|cans?|bottles?|bags?|boxes?|dozen|doz)?\.?\s+/, '').replace(/\s+/g, ' ').trim();
export const searchUrl = (name) => 'https://www.walmart.com/search?q=' + encodeURIComponent(String(name || '').trim());
export const productUrl = (id) => 'https://www.walmart.com/ip/' + id;
// An Android intent:// link that opens the Walmart app (com.walmart.android) at that walmart.com address,
// and falls back to the https address in the browser when the app is missing or doesn't take it.
// affil.walmart.com links are sent to the app as the www.walmart.com/affil/… address they redirect to
// (www.walmart.com is the host the app is verified for).
export function appIntent(httpsUrl) {
  const u = new URL(httpsUrl);
  let host = u.host, path = u.pathname;
  if (host === 'affil.walmart.com') { host = 'www.walmart.com'; path = '/affil' + path; }
  const data = host + path + u.search.replace(/\|/g, '%7C');
  return `intent://${data}#Intent;scheme=https;package=com.walmart.android;S.browser_fallback_url=${encodeURIComponent(httpsUrl)};end`;
}
export const isShortLink = (s) => /^(https?:\/\/)?(walmrt\.us|wmt\.co|goto\.walmart\.com)\//i.test(String(s || '').trim());

// "https://www.walmart.com/ip/Great-Value-Whole-Milk-1-Gallon/10450114?athbdg=L1600" → { id:'10450114', title:'Great Value Whole Milk 1 Gallon' }
// "walmart.com/ip/10450114", "10450114", "…addToCart?items=10450114|2" also work.
export function parseItem(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  let m = s.match(/\/ip\/(?:([^/?#]+)\/)?(\d{5,13})(?:[/?#]|$)/i);
  if (m) return { id: m[2], title: m[1] ? decodeURIComponent(m[1]).replace(/-/g, ' ').replace(/\s+/g, ' ').trim() : '' };
  m = s.match(/[?&]items=(\d{5,13})/i);
  if (m) return { id: m[1], title: '' };
  m = s.match(/^#?(\d{5,13})$/);
  if (m) return { id: m[1], title: '' };
  // A shared text like "Check out this item at Walmart: https://…/ip/…/123456"
  m = s.match(/https?:\/\/\S+/);
  if (m && m[0] !== s) return parseItem(m[0]);
  return null;
}

// items: [{ id, qty }] → one link that adds them all. Same item twice adds the quantities.
export function cartUrl(items) {
  const q = new Map();
  for (const it of items) if (it && /^\d{5,13}$/.test(String(it.id))) q.set(String(it.id), (q.get(String(it.id)) || 0) + Math.max(1, Math.min(99, Number(it.qty) || 1)));
  if (!q.size) return '';
  return CART_BASE + [...q].map(([id, n]) => `${id}|${n}`).join(',');
}

// ---- "Open next" run (Esti, 2026-11-08 10:21 AM: "keep the next button the entire time. Don't let it disappear
// if there are items in the list."). Pure, tested in test/plan.test.mjs. The run is kept in localStorage, so an
// Android reload when the Walmart app opens no longer wipes it. run = { queue: [{ kind, url|q, label, ids, opened }], at }
export function shopQueue(open, matchOf, cartUrlOf) {
  const ms = open.filter((g) => matchOf(g.name)); const rest = open.filter((g) => !matchOf(g.name));
  const q = [];
  if (ms.length) q.push({ kind: 'cart', url: cartUrlOf(ms.map((g) => ({ id: matchOf(g.name).itemId, qty: g.qty || 1 }))), label: _t('{0} matched item{1} → cart', ms.length, ms.length > 1 ? 's' : ''), ids: ms.map((g) => g.id) });
  for (const g of rest) q.push({ kind: 'search', q: g.name, label: g.qty > 1 ? `${g.name} ×${g.qty}` : g.name, ids: [g.id] });
  return q;
}
/** A stored run, read safely. Also reads the older shape { queue, i } (steps up to i were opened). */
export function loadRun(raw) {
  let r; try { r = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; }
  if (!r || !Array.isArray(r.queue)) return null;
  const i = Number.isInteger(r.i) ? r.i : -1;
  const queue = r.queue.filter((s) => s && Array.isArray(s.ids) && (s.kind === 'cart' ? s.url : s.q != null))
    .map((s, j) => ({ ...s, opened: typeof s.opened === 'boolean' ? s.opened : j <= i }));
  return queue.length ? { queue, at: r.at || 0 } : null;
}
/** Bring a run up to date with the list: items checked done drop out, items added since are appended. */
export function reconcileRun(run, fresh, openIds) {
  if (!run) return null;
  const open = new Set(openIds); const freshCart = fresh.find((s) => s.kind === 'cart');
  const kept = run.queue.map((s) => ({ ...s, ids: s.ids.filter((id) => open.has(id)) })).filter((s) => s.ids.length)
    .map((s) => {
      if (s.kind === 'cart' && freshCart && s.ids.length !== freshCart.ids.length && !s.opened) return { ...freshCart, opened: false };
      if (s.kind === 'search' && !s.opened) {
        const current = fresh.find((f) => f.kind === 'search' && f.ids.some((id) => s.ids.includes(id)));
        if (current) return { ...s, q: current.q, label: current.label };
      }
      return s;
    });
  const covered = new Set(kept.flatMap((s) => s.ids));
  for (const s of fresh) { const ids = s.ids.filter((id) => !covered.has(id)); if (ids.length) { kept.push({ ...s, ids, opened: false }); ids.forEach((id) => covered.add(id)); } }
  return kept.length ? { ...run, queue: kept } : null;
}
export const newRun = (fresh, at = Date.now()) => ({ queue: fresh.map((s) => ({ ...s, opened: false })), at });
/** What the bar shows. Hidden only when the list has no open items. */
export function runView(run, fresh) {
  if (!fresh.length) return { show: false };
  if (!run) return { show: true, shop: true, active: false, opened: 0, total: fresh.length, next: fresh[0], allOpened: false };   // before a run: the Shop pill
  const next = run.queue.find((s) => !s.opened) || null;
  return { show: true, shop: false, active: true, opened: run.queue.filter((s) => s.opened).length, total: run.queue.length, next, allOpened: !next };
}
/** Open the next step: { run, step } (step null when everything was opened). */
export function markNext(run) {
  const i = run.queue.findIndex((s) => !s.opened); if (i < 0) return { run, step: null };
  const queue = run.queue.map((s, j) => (j === i ? { ...s, opened: true } : s));
  return { run: { ...run, queue }, step: queue[i] };
}

// ---- Coming back from Walmart (Esti picked "B", 2026-11-08): Shop / Open next records an active run with a time;
// when the app is visible again within 2 hours with items left, it goes back to Lists → Walmart.
export const RUN_ACTIVE_KEY = 'homebase.walmart.runActive';
export const RETURN_WINDOW_MS = 2 * 3600e3;
export function shouldReturn({ active, now, openCount, allOpened, sheetOpen, inputFocused, onWalmartTab }) {
  if (!active || !Number.isFinite(active.at)) return false;            // no run, or stopped
  if (now - active.at > RETURN_WINDOW_MS || active.at - now > 60e3) return false;
  if (!openCount || allOpened) return false;                           // nothing left, or finished
  if (sheetOpen || inputFocused) return false;                         // never interrupt
  return !onWalmartTab;
}
