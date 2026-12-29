import { _t } from './i18n.js';
// Custom food lists (Esti, 2026-11-08 11:17 AM: "an option for up to 2 more custom lists that people can add
// food items to and work with the platform"; she picked A, tabs with a +).
// Plain data, no DOM, so a future native app can reuse it as is:
//   store 'lists'   : { id, name, order }   one row per custom list, synced to the family like every collection
//   store 'grocery' : items keep g.list = the custom list's id (Grocery has no g.list, Walmart is 'walmart')
//   store 'usuals'  : u.list = the custom list's id
import { mergeIngredient, normName } from './lists.js';

// 3 since Dec 20 2026: the built-in Walmart list became a regular store list, so the family keeps the same room.
export const MAX_CUSTOM_LISTS = 10;
export const BUILTIN_LISTS = [['grocery', _t('Grocery')], ['todos', _t('To-dos')]];
export const NAME_MAX = 24;

const live = (rows) => (rows || []).filter((x) => x && !x.deleted && x.id);
// The custom lists in tab order (order, then when made, then id so every device agrees).
export function customLists(rows) {
  return live(rows).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
}
export const canAddList = (rows) => customLists(rows).length < MAX_CUSTOM_LISTS;
export const isCustomId = (id) => typeof id === 'string' && id.startsWith('cl-');
export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

// Why a name can't be used, or '' when it can. exceptId: the list being renamed.
export function nameProblem(name, rows, exceptId) {
  const n = cleanName(name);
  if (!n) return _t('Type a name for the list');
  const k = n.toLowerCase();
  if (BUILTIN_LISTS.some(([, l]) => l.toLowerCase() === k) || ['shopping', 'to-do', 'todos', 'to do'].includes(k)) return _t('“{0}” is already a list', n);
  if (customLists(rows).some((l) => l.id !== exceptId && l.name.toLowerCase() === k)) return _t('“{0}” is already a list', n);
  return '';
}

// A new list row, or { error } when the name is taken/empty or 2 already exist.
export function makeList(name, rows, id, now = Date.now()) {
  if (!canAddList(rows)) return { error: _t('You can have up to {0} of your own lists', MAX_CUSTOM_LISTS) };
  const p = nameProblem(name, rows); if (p) return { error: p };
  const cur = customLists(rows);
  return { list: { id: isCustomId(id) ? id : `cl-${id}`, name: cleanName(name), order: cur.length ? Math.max(...cur.map((l) => l.order ?? 0)) + 1 : 1, createdAt: now } };
}
export function renameList(list, name, rows) {
  const p = nameProblem(name, rows, list.id); if (p) return { error: p };
  return { list: { ...list, name: cleanName(name) } };
}
// What a delete removes: the list row, its items and its usuals (ids only; the caller tombstones them).
export function deletePlan(listId, grocery, usuals) {
  return { items: live(grocery).filter((g) => g.list === listId).map((g) => g.id), usuals: live(usuals).filter((u) => u.list === listId).map((u) => u.id) };
}

// The Lists tab row: Grocery, To-dos, her lists, then + while there is room.
export function listTabs(rows) {
  const t = [...BUILTIN_LISTS.map(([k, label]) => ({ k, label, custom: false })), ...customLists(rows).map((l) => ({ k: l.id, label: l.name, custom: true }))];
  if (canAddList(rows)) t.push({ k: 'new-list', label: '+', custom: false, add: true });
  return t;
}
// A saved tab that no longer exists (deleted on another device) falls back to Grocery.
export function resolveTab(tab, rows) {
  return listTabs(rows).some((t) => t.k === tab && !t.add) ? tab : 'grocery';
}
// Food lists an "Add to list" picker offers: Grocery, then her lists.
export function foodLists(rows) {
  return [['grocery', _t('Grocery')], ...customLists(rows).map((l) => [l.id, l.name])];
}
export const isFoodList = (k, rows) => foodLists(rows).some(([x]) => x === k);
export function listName(k, rows) {
  const f = foodLists(rows).find(([x]) => x === k) || BUILTIN_LISTS.find(([x]) => x === k);
  return f ? f[1] : '';
}
// The words a toast uses: "grocery list", "Walmart list", "Shabbos list".
export function listPhrase(k, rows) {
  if (k === 'grocery') return _t('grocery list');
  const n = listName(k, rows) || _t('list');
  return /\blist$/i.test(n) || n === _t('list') ? n : _t('{0} list', n);
}

// Add to one list (Grocery, Walmart or hers). names: strings or { name, src }; fromMeal: the recipe name when the
// whole batch is for one. An item already open on that list is merged (its recipe recorded, same-unit amounts
// added) instead of a duplicate. save(item) stores one item and returns it as saved (with its id).
// Returns [{ item, merged, raw }], one per item saved.
export function addItems(open, names, fromMeal, list, { aisleOf = () => '', save = (x) => x } = {}) {
  const cur = live(open).filter((g) => !g.done && (g.list || 'grocery') === list);
  const out = [];
  for (const it of names || []) {
    const raw = String(typeof it === 'string' ? it : it?.name ?? '').trim(); if (!raw) continue;
    const src = (typeof it === 'string' ? fromMeal : it.src) || '';
    const { item, merged } = mergeIngredient(cur, raw, src);
    if (!merged && !src && cur.some((g) => normName(g.name) === normName(item.name))) continue;
    if (!merged) { item.aisle = aisleOf(item.name); item.done = false; if (list !== 'grocery') item.list = list; }
    const saved = save(item) || item;
    if (merged) { const i = cur.findIndex((g) => g.id === item.id); cur[i] = saved; } else cur.push({ ...saved });
    out.push({ item: saved, merged, raw });
  }
  return out;
}

// The built-in Walmart list was retired (owner, Dec 20 2026): Walmart is a store integration like any other.
// Items (and usuals) still marked list 'walmart' move to a regular list with the Walmart store: the family's existing
// Walmart-store list, or a new one named Walmart with a fixed id so every device makes the same row.
// Returns null when there is nothing to move, else { target, list (a row to save, or null), items, usuals: [{ from, to }] }.
export const WALMART_LIST_ID = 'cl-walmart';
export function walmartMove(rows, grocery, usuals, now = Date.now()) {
  const items = live(grocery).filter((g) => g.list === 'walmart');
  if (!items.length) return null;
  const cur = customLists(rows);
  const have = cur.find((l) => l.id === WALMART_LIST_ID) || cur.find((l) => l.store === 'walmart');
  const list = have ? null : { id: WALMART_LIST_ID, name: 'Walmart', store: 'walmart', order: cur.length ? Math.max(...cur.map((l) => l.order ?? 0)) + 1 : 1, createdAt: now };
  const target = (have || list).id;
  return {
    target, list,
    items: items.map((g) => ({ ...g, list: target })),
    usuals: live(usuals).filter((u) => u.list === 'walmart').map((u) => ({ from: u.id, to: { ...u, id: `u:${target}:${String(u.id).split(':').slice(2).join(':')}`, list: target } })),
  };
}
