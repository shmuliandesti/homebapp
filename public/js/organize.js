// 🪄 Organize (Esti, Dec 25): one tap groups a list's open items under categories the items have in common,
// with "Other" last for whatever fits nowhere. Plain rules only (no DOM), so they stay testable and a native
// app can mirror them. The category is saved on each item as `group`, so it syncs like any other field.

export const OTHER = 'Other';
export const MAX_ITEMS = 200;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const isOpen = (i) => i && !i.done && !i.deleted;
const nameOf = (i) => clean(i.name ?? i.title);

// Organizing needs at least two open items.
export const canOrganize = (items) => items.filter(isOpen).length >= 2;
// A list counts as organized once any open item carries a category.
export const isOrganized = (items) => items.some((i) => isOpen(i) && clean(i.group));
// What is sent to the assistant: the id and name of each open item, and nothing else.
export function payload(items) {
  return items.filter(isOpen).slice(0, MAX_ITEMS).map((i) => ({ id: String(i.id), name: nameOf(i).slice(0, 120) })).filter((x) => x.name);
}
// Turn the assistant's reply ({ groups: [{ name, ids }] }) into { id: category } for every open item.
// Unknown ids are ignored, an item keeps the first category it was given, names are trimmed and matched without
// regard to case, a category needs at least two items, and everything else (missing, single, "Other") is Other.
export function cleanGroups(reply, items) {
  const open = items.filter(isOpen);
  const known = new Set(open.map((i) => String(i.id)));
  const label = new Map(); // lower-case name -> the spelling first seen
  const given = new Map(); // id -> lower-case name
  for (const g of Array.isArray(reply?.groups) ? reply.groups : []) {
    const name = clean(g?.name).slice(0, 40); const key = name.toLowerCase();
    if (!name || key === OTHER.toLowerCase()) continue;
    if (!label.has(key)) label.set(key, name);
    for (const id of Array.isArray(g?.ids) ? g.ids : []) { const k = String(id); if (known.has(k) && !given.has(k)) given.set(k, key); }
  }
  const count = new Map();
  for (const key of given.values()) count.set(key, (count.get(key) || 0) + 1);
  const out = {};
  for (const i of open) { const key = given.get(String(i.id)); out[i.id] = key && count.get(key) >= 2 ? label.get(key) : OTHER; }
  return out;
}
// The sections to draw: [category, items] in A–Z order with Other always last. An item with no category
// (added since the last Organize) sits under Other.
export function sections(items) {
  const by = new Map();
  for (const i of items) { const g = clean(i.group) || OTHER; if (!by.has(g)) by.set(g, []); by.get(g).push(i); }
  return [...by.entries()].sort(([a], [b]) => (a === OTHER) - (b === OTHER) || a.localeCompare(b));
}
// What Undo needs: each open item's category before organizing ('' when it had none).
export const snapshot = (items) => items.filter(isOpen).map((i) => ({ id: i.id, group: clean(i.group) }));
