import { _t, RTL } from './i18n.js';
// Swipe-to-delete with Undo (Esti, 2026-11-08 2:52 PM: "a swipe-to-delete with an option to undo").
// Plain rules first (no DOM), so a native app can mirror them exactly; the DOM wiring is attachSwipe() below.

export const SLOP_PX = 10;          // movement before we decide a direction
export const H_RATIO = 1.5;         // horizontal only when |dx| is at least 1.5x |dy|
export const FULL_RATIO = 0.4;      // a swipe past 40% of the row width deletes
export const REVEAL_PX = 88;        // width of the Delete button left showing
export const UNDO_MS = 6000;        // how long the Undo bar stays

// Which way a gesture goes: null (not decided yet), 'x' (swipe the row), 'y' (let the page scroll).
export function swipeAxis(dx, dy, slop = SLOP_PX) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax < slop && ay < slop) return null;
  return ax >= ay * H_RATIO ? 'x' : 'y';
}
// Where the row sits while dragging: left only, never past its own width.
export function swipeOffset(dx, width, start = 0) { return Math.max(-width, Math.min(0, start + dx)); }
// What a release does: 'delete' past 40%, 'open' (leave the Delete button) past half the button, else 'close'.
export function swipeRelease(offset, width, reveal = REVEAL_PX) {
  const left = -offset;
  if (width > 0 && left >= width * FULL_RATIO) return 'delete';
  if (left >= reveal / 2) return 'open';
  return 'close';
}

// The Undo stack: the newest delete is the one Undo restores. Each entry is a full copy of the item
// plus where it sat in its collection, so Undo puts back the exact item (same id and every field).
export class UndoStack {
  constructor(max = 5) { this.max = max; this.items = []; }
  push(entry) { this.items.push(entry); if (this.items.length > this.max) this.items.shift(); return entry; }
  latest() { return this.items[this.items.length - 1] || null; }
  pop() { return this.items.pop() || null; }
  clear() { this.items = []; }
  get size() { return this.items.length; }
}
// A snapshot of an item before it is deleted. orderAt keeps its place in a list sorted by time added.
export function snapshotItem(item, index = -1) {
  const copy = JSON.parse(JSON.stringify(item));
  if (copy.orderAt == null) copy.orderAt = item.updatedAt || 0;
  return { item: copy, index };
}
// Put a snapshot back into a collection array (a plain list of {id, ...}; deleted ones are tombstones).
// The tombstone with the same id is replaced in place; with no tombstone left (a sync dropped it) the item
// goes back at its old index. Returns the restored item. The caller stamps updatedAt so the restore
// wins over the tombstone on every device.
export function restoreInto(arr, snap, stamp = Date.now()) {
  const it = { ...snap.item, updatedAt: stamp };
  delete it.deleted;
  const i = arr.findIndex((x) => x.id === it.id);
  if (i >= 0) arr[i] = it;
  else if (snap.index >= 0 && snap.index <= arr.length) arr.splice(snap.index, 0, it);
  else arr.push(it);
  return it;
}
// Undo for a change that touches several records (a list and its items, a routine and its chores).
// copyLists remembers every collection before the change; changesSince says which records it touched.
export const copyLists = (doc) => Object.fromEntries(Object.entries(doc).filter(([, v]) => Array.isArray(v)).map(([c, v]) => [c, [...v]]));
export function changesSince(lists, doc) {
  const out = [];
  for (const [coll, arr] of Object.entries(doc)) {
    if (!Array.isArray(arr)) continue;
    const was = new Map((lists[coll] || []).map((x, i) => [x.id, [x, i]]));
    for (const x of arr) {
      const [old, i] = was.get(x.id) || [];
      if (old === x || ((!old || old.deleted) && x.deleted)) continue;
      out.push({ coll, id: x.id, before: old && !old.deleted ? snapshotItem(old, i) : null, stamp: x.updatedAt || 0 });
    }
  }
  return out;
}
// Put those records back. One that was edited again meanwhile keeps the newer edit.
export function restoreChanges(doc, changes, stamp = Date.now()) {
  for (const { coll, id, before, stamp: at } of changes) {
    const arr = doc[coll] || (doc[coll] = []); const i = arr.findIndex((x) => x.id === id); const cur = arr[i];
    if (cur && !cur.deleted && (cur.updatedAt || 0) > at) continue;
    const t = Math.max(stamp, (cur?.updatedAt || at) + 1);
    if (before) restoreInto(arr, before, t); else if (cur) arr[i] = { id, deleted: true, updatedAt: t };
  }
}
// The Undo bar's words.
export const undoLabel = (name) => _t('Deleted “{0}”', name);

// Wrap a row so swiping it left reveals a red Trash button behind it. The row keeps its own element,
// class and layout; it only gains the `swipe-front` hook the drag moves. `tag` matches the list it sits in
// (li inside a ul, div anywhere else).
const attr = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function swipeRow(id, label, row, tag = 'div', cls = '') {
  return `<${tag} class="g-swipe ${cls}" data-id="${attr(id)}"><button type="button" class="swipe-back" tabindex="-1" aria-label="${_t('Delete {0}', attr(label))}">${_t('Delete')}</button><div class="swipe-front">${row}</div></${tag}>`;
}

// ---- DOM wiring (web only). Rows: `rowSel` elements with data-id, each holding a `.swipe-front` that moves
// over a `.swipe-back` Delete button. Pointer events cover touch, pen and mouse.
export function attachSwipe(root, { rowSel, onDelete }) {
  let g = null;            // the gesture in progress
  let openRow = null;      // a row left showing its Delete button
  let swallowClick = false;
  const front = (row) => row.querySelector('.swipe-front');
  const setX = (row, x, anim) => { const f = front(row); if (!f) return; f.style.transition = anim ? 'transform .2s ease' : 'none'; f.style.transform = x ? `translateX(${RTL ? -x : x}px)` : ''; row.classList.toggle('swiping', x < 0); };
  const close = (row) => { if (row) { setX(row, 0, true); row.classList.remove('open'); } if (openRow === row) openRow = null; };
  root.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const row = e.target.closest(rowSel);
    if (openRow && openRow !== row) close(openRow);
    if (!row || e.target.closest('.swipe-back')) return;
    g = { row, id: e.pointerId, x0: e.clientX, y0: e.clientY, axis: null, start: row === openRow ? -REVEAL_PX : 0, x: 0, w: row.getBoundingClientRect().width };
  });
  root.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = (e.clientX - g.x0) * (RTL ? -1 : 1), dy = e.clientY - g.y0;
    if (!g.axis) {
      g.axis = swipeAxis(dx, dy);
      if (g.axis === 'y') { g = null; return; }
      if (g.axis === 'x') { try { g.row.setPointerCapture(e.pointerId); } catch {} }
    }
    if (g.axis === 'x') { e.preventDefault(); g.x = swipeOffset(dx, g.w, g.start); setX(g.row, g.x, false); }
  });
  const end = (e, cancelled) => {
    if (!g || e.pointerId !== g.id) return;
    const { row, axis, x, w } = g; g = null;
    if (axis !== 'x') return;
    swallowClick = true; setTimeout(() => { swallowClick = false; }, 350);
    const what = cancelled ? 'close' : swipeRelease(x, w);
    if (what === 'delete') { setX(row, -w, true); row.classList.add('gone'); setTimeout(() => onDelete(row.dataset.id), 180); openRow = null; }
    else if (what === 'open') { setX(row, -REVEAL_PX, true); row.classList.add('open'); openRow = row; }
    else close(row);
  };
  root.addEventListener('pointerup', (e) => end(e, false));
  root.addEventListener('pointercancel', (e) => end(e, true));
  // A swipe is not a tap: the click that follows it must not open the item or tick it.
  root.addEventListener('click', (e) => {
    if (swallowClick && e.target.closest(rowSel)) { e.preventDefault(); e.stopPropagation(); swallowClick = false; return; }
    const del = e.target.closest('.swipe-back');
    if (del) { e.preventDefault(); e.stopPropagation(); const row = del.closest(rowSel); openRow = null; if (row) onDelete(row.dataset.id); return; }
    if (openRow && e.target.closest(rowSel) === openRow) { e.preventDefault(); e.stopPropagation(); close(openRow); }
  }, true);
}
