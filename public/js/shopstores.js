// Optional store searches for food lists. These open searches, not automatic carts.
export const STORES = [
  { id: 'walmart', name: 'Walmart', search: 'https://www.walmart.com/search?q=' },
  { id: 'target', name: 'Target', search: 'https://www.target.com/s?searchTerm=' },
  { id: 'giant-eagle', name: 'Giant Eagle', search: 'https://www.gianteagle.com/grocery/search?q=' },
  { id: 'kroger', name: 'Kroger', search: 'https://www.kroger.com/search?query=' },
  { id: 'costco', name: 'Costco', search: 'https://www.costco.com/s?keyword=' },
  { id: 'instacart', name: 'Instacart', search: 'https://www.instacart.com/store/s?k=' },
  { id: 'shipt', name: 'Shipt', search: 'https://www.shipt.com/shop', manualSearch: true },
];
export const storeOf = (id) => STORES.find((s) => s.id === id) || null;
export function nearbyStores(places) {
  const names = (places || []).map((p) => String(p.name || '').toLowerCase());
  return STORES.filter((s) => names.some((name) => name === s.name.toLowerCase() || name.startsWith(s.name.toLowerCase() + ' ')));
}
export function searchUrl(id, name) {
  const store = storeOf(id);
  return store ? store.search + (store.manualSearch ? '' : encodeURIComponent(String(name || '').trim())) : '';
}
export function withStore(list, id) {
  const next = { ...list };
  // Store.upsert merges fields, so an explicit empty value clears a prior choice.
  next.store = storeOf(id) ? id : '';
  return next;
}
// Keep unconnected local shops visible without inventing a product-search URL.
export function otherNearbyStores(places) {
  const known = new Set(nearbyStores(places).map((s) => s.name.toLowerCase()));
  const seen = new Set();
  return (places || []).filter((p) => {
    const name = String(p.name || '').trim().toLowerCase();
    if (!name || !Number.isFinite(p.mi) || p.mi < 0 || p.mi > 15 || seen.has(name)) return false;
    if ([...known].some((k) => name === k || name.startsWith(k + ' '))) return false;
    seen.add(name); return true;
  }).sort((a, b) => a.mi - b.mi);
}
export function storeIcon(id) {
  if (id === 'target') return '<svg viewBox="0 0 32 32" width="30" height="30"><circle cx="16" cy="16" r="14" fill="currentColor"/><circle cx="16" cy="16" r="9" fill="white"/><circle cx="16" cy="16" r="5" fill="currentColor"/></svg>';
  if (id === 'walmart') return '<svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M16 3v6m0 14v6M4.7 9.5l5.2 3m12.2 7l5.2 3M4.7 22.5l5.2-3m12.2-7l5.2-3"/></svg>';
  if (id === 'giant-eagle') return '<span class="store-wordmark">giant<br>eagle</span>';
  if (id === 'kroger') return '<span class="store-wordmark">Kroger</span>';
  if (id === 'costco') return '<span class="store-wordmark">Costco</span>';
  if (id === 'instacart') return '<span class="store-wordmark">Instacart</span>';
  if (id === 'shipt') return '<span class="store-wordmark">Shipt</span>';
  return '';
}
