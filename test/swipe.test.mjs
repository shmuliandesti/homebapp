import { plainSource } from './plain-source.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const sw = await import(path.join(root, 'js/swipe.js'));
const { mergeDocs } = await import(path.join(root, 'js/store.js'));

test('swipe direction locks only after 10px of mostly-horizontal movement', () => {
  assert.equal(sw.swipeAxis(-6, 2), null, 'under 10px: not decided');
  assert.equal(sw.swipeAxis(-14, 3), 'x');
  assert.equal(sw.swipeAxis(-12, 11), 'y', 'diagonal counts as a scroll');
  assert.equal(sw.swipeAxis(2, 30), 'y', 'a vertical scroll never swipes');
});

test('release: past 40% deletes, a short swipe opens or snaps back', () => {
  assert.equal(sw.swipeRelease(-170, 390), 'delete');
  assert.equal(sw.swipeRelease(-100, 390), 'open');
  assert.equal(sw.swipeRelease(-20, 390), 'close');
  assert.equal(sw.swipeOffset(-500, 390), -390, 'never past the row width');
  assert.equal(sw.swipeOffset(40, 390), 0, 'never to the right');
});

test('undo stack restores the latest delete first and stays small', () => {
  const s = new sw.UndoStack(3);
  for (const n of ['a', 'b', 'c', 'd']) s.push({ item: { id: n } });
  assert.equal(s.size, 3);
  assert.equal(s.pop().item.id, 'd');
  assert.equal(s.latest().item.id, 'c');
  s.clear(); assert.equal(s.pop(), null);
});

test('undo puts back the exact item in the same place, and wins over the delete after a sync', () => {
  const eggs = { id: 'e1', name: 'Eggs', amounts: [{ q: 12, u: '' }], aisle: 'Dairy', list: 'l_custom', sources: [{ name: 'Shakshuka', n: 1 }], fromMeal: 'Shakshuka', done: true, updatedAt: 100 };
  const arr = [{ id: 'm1', name: 'Milk', updatedAt: 90 }, eggs, { id: 'b1', name: 'Bread', updatedAt: 110 }];
  const snap = sw.snapshotItem(arr[1], 1);
  arr[1] = { id: 'e1', deleted: true, updatedAt: 200 };            // what store.remove leaves
  const other = { grocery: [{ id: 'e1', deleted: true, updatedAt: 200 }] }; // another device saw the delete
  const back = sw.restoreInto(arr, snap, 300);
  assert.equal(arr[1], back, 'same position');
  for (const k of ['id', 'name', 'aisle', 'list', 'fromMeal', 'done']) assert.equal(back[k], eggs[k]);
  assert.deepEqual(back.amounts, eggs.amounts); assert.deepEqual(back.sources, eggs.sources);
  assert.equal(back.orderAt, 100, 'keeps its place in a list sorted by time added');
  assert.ok(!back.deleted);
  const merged = mergeDocs({ grocery: arr }, other);
  const m = merged.grocery.find((x) => x.id === 'e1');
  assert.ok(!m.deleted && m.name === 'Eggs', 'the restore wins over the delete when two devices merge');
  // A tombstone already gone (a sync dropped it): the item goes back at its old index.
  const arr2 = [{ id: 'm1' }, { id: 'b1' }];
  sw.restoreInto(arr2, snap, 300); assert.equal(arr2[1].id, 'e1');
});

test('grocery rows can swipe; the item sheet Remove uses the same Undo', () => {
  const app = plainSource(fs.readFileSync(path.join(root, 'js/app.js'), 'utf8'));
  assert.ok(app.includes('class="g-swipe"') && app.includes('swipe-back') && app.includes('swipe-front'));
  assert.ok(/action === 'del'\) \{ deleteGrocery\(g\.id\)/.test(app), 'sheet Remove shows the Undo bar');
  assert.equal(sw.undoLabel('Eggs'), 'Deleted “Eggs”');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.ok(/\.g-swipe \{[^}]*touch-action: pan-y/.test(css), 'vertical scroll stays native');
});

test('undoing a delete brings back everything that went with it, and wins after a sync', () => {
  const doc = { rev: 0, lists: [{ id: 'l1', name: 'Costco', updatedAt: 5 }], grocery: [{ id: 'a', name: 'Milk', list: 'l1', updatedAt: 5 }, { id: 'b', name: 'Eggs', list: 'l1', updatedAt: 6 }, { id: 'c', name: 'Soap', updatedAt: 7 }] };
  const before = sw.copyLists(doc);
  doc.lists[0] = { id: 'l1', deleted: true, updatedAt: 100 };
  doc.grocery[0] = { id: 'a', deleted: true, updatedAt: 100 }; doc.grocery[1] = { id: 'b', deleted: true, updatedAt: 100 };
  const other = JSON.parse(JSON.stringify(doc));
  const changes = sw.changesSince(before, doc);
  assert.deepEqual(changes.map((c) => c.id), ['l1', 'a', 'b'], 'untouched items are left alone');
  sw.restoreChanges(doc, changes, 100);
  const m = mergeDocs(other, doc);
  assert.equal(m.lists[0].name, 'Costco');
  assert.deepEqual(m.grocery.map((g) => g.name), ['Milk', 'Eggs', 'Soap']);
});

test('undo reverts a changed record, drops a record the change added, and keeps a newer edit', () => {
  const doc = { events: [{ id: 'e', title: 'Class', updatedAt: 1 }, { id: 'f', title: 'Trip', updatedAt: 1 }] };
  const before = sw.copyLists(doc);
  doc.events[0] = { id: 'e', title: 'Class', exceptions: ['2027-01-04'], updatedAt: 50 };
  doc.events[1] = { id: 'f', title: 'Trip 2', updatedAt: 50 };
  doc.events.push({ id: 'n', title: 'New', updatedAt: 50 });
  const changes = sw.changesSince(before, doc);
  doc.events[1] = { id: 'f', title: 'Edited later', updatedAt: 60 };
  sw.restoreChanges(doc, changes, 70);
  assert.equal(doc.events[0].exceptions, undefined);
  assert.equal(doc.events[1].title, 'Edited later');
  assert.ok(doc.events[2].deleted);
});
