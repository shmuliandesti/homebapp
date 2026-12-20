// Optional store searches for food lists. These open searches, not automatic carts.
export const STORES = [
  { id: 'walmart', name: 'Walmart', search: 'https://www.walmart.com/search?q=' },
  { id: 'target', name: 'Target', search: 'https://www.target.com/s?searchTerm=' },
  { id: 'giant-eagle', name: 'Giant Eagle', search: 'https://www.gianteagle.com/grocery/search?q=' },
  { id: 'kroger', name: 'Kroger', search: 'https://www.kroger.com/search?query=' },
];
export const storeOf = (id) => STORES.find((s) => s.id === id) || null;
export function nearbyStores(places) {
  const names = (places || []).map((p) => String(p.name || '').toLowerCase());
  return STORES.filter((s) => names.some((name) => name === s.name.toLowerCase() || name.startsWith(s.name.toLowerCase() + ' ')));
}
export function searchUrl(id, name) {
  const store = storeOf(id);
  return store ? store.search + encodeURIComponent(String(name || '').trim()) : '';
}
export function withStore(list, id) {
  const next = { ...list };
  // Store.upsert merges fields, so an explicit empty value clears a prior choice.
  next.store = storeOf(id) ? id : '';
  return next;
}