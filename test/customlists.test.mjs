import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { walmartMove, WALMART_LIST_ID, MAX_CUSTOM_LISTS, customLists, canAddList, makeList, renameList, deletePlan, listTabs, resolveTab, foodLists, listPhrase, addItems, nameProblem } from '../public/js/customlists.js';
import { mergeDocs, emptyDoc, COLLECTIONS } from '../public/js/store.js';

let n = 0; const save = (x) => ({ ...x, id: x.id || `g${++n}` });

// Dec 20 2026: the built-in Walmart list became a regular store list, so the limit went from 2 to 3 and Walmart left the tabs.
test('custom lists: create up to 3, the fourth is blocked and the + goes away', () => {
  assert.equal(MAX_CUSTOM_LISTS, 3);
  let rows = [];
  assert.deepEqual(listTabs(rows).map((t) => t.label), ['Grocery', 'To-dos', '+']);
  const a = makeList('  Shabbos  ', rows, 'a1', 1); assert.ok(a.list); assert.equal(a.list.name, 'Shabbos'); assert.equal(a.list.id, 'cl-a1');
  rows = [a.list];
  const b = makeList('Sushi orders', rows, 'b2', 2); assert.ok(b.list); rows = [...rows, b.list];
  assert.ok(b.list.order > a.list.order);
  assert.equal(canAddList(rows), true);
  const w = makeList('Walmart', rows, 'w3', 3); assert.ok(w.list, 'Walmart is a name like any other now'); rows = [...rows, w.list];
  assert.equal(canAddList(rows), false);
  assert.deepEqual(listTabs(rows).map((t) => t.label), ['Grocery', 'To-dos', 'Shabbos', 'Sushi orders', 'Walmart']);
  const c = makeList('Pesach', rows, 'c3'); assert.ok(c.error); assert.ok(!c.list);
  // a deleted one frees the slot again
  rows = [{ ...a.list, deleted: true }, b.list, w.list];
  assert.equal(canAddList(rows), true); assert.ok(makeList('Pesach', rows, 'c3').list);
});

test('custom lists: names are required, full and unique', () => {
  assert.ok(makeList('   ', [], 'x').error);
  assert.ok(makeList('grocery', [], 'x').error);
  assert.ok(makeList('To-dos', [], 'x').error);
  const rows = [makeList('Shabbos', [], 'a').list];
  assert.ok(makeList('shabbos', rows, 'b').error);
  assert.equal(nameProblem('Shabbos', rows, rows[0].id), '');   // renaming to itself is fine
  const long = 'A very long list name that goes on'; assert.equal(makeList(long, [], 'l').list.name, long.slice(0, 24));
});

test('custom lists: rename keeps the id (so the items stay), delete removes its items and usuals only', () => {
  const l = makeList('Shabbos', [], 'a').list;
  const r = renameList(l, 'Shabbos food', [l]); assert.equal(r.list.name, 'Shabbos food'); assert.equal(r.list.id, l.id);
  assert.ok(renameList(l, '', [l]).error);
  const grocery = [{ id: 'g1', name: 'Milk' }, { id: 'g2', name: 'Wine', list: l.id }, { id: 'g3', name: 'Paper towels', list: 'walmart' }, { id: 'g4', name: 'Fish', list: l.id, deleted: true }];
  const usuals = [{ id: `u:${l.id}:wine`, list: l.id }, { id: 'u:grocery:milk', list: 'grocery' }];
  assert.deepEqual(deletePlan(l.id, grocery, usuals), { items: ['g2'], usuals: [`u:${l.id}:wine`] });
  // a tab that was deleted on another device falls back to Grocery
  assert.equal(resolveTab(l.id, [{ ...l, deleted: true }]), 'grocery');
  assert.equal(resolveTab(l.id, [l]), l.id);
  assert.equal(resolveTab('new-list', []), 'grocery');
  assert.equal(resolveTab('todos', []), 'todos');
});

test('custom lists: adding from a meal puts the recipe items on her list, with the for: recipe and merging', () => {
  const l = makeList('Shabbos', [], 'a').list;
  const open = [{ id: 'g0', name: 'eggs', list: undefined }];     // eggs are on Grocery, not on her list
  const out = addItems(open, [{ name: '2 eggs', src: 'Challah' }, { name: '1 cup sugar', src: 'Challah' }, { name: '1 cup sugar', src: 'Kugel' }], '', l.id, { save, aisleOf: () => 'Baking' });
  const items = out.map((x) => x.item);
  assert.equal(items.filter((x) => !x.merged).length, items.length);
  assert.ok(items.every((x) => x.list === l.id), 'every item is on her list');
  const sugar = items.filter((x) => /sugar/.test(x.name)).pop();
  assert.equal(out[2].merged, true, 'second sugar merges into the first');
  assert.deepEqual(sugar.sources.map((s) => s.name), ['Challah', 'Kugel']);
  assert.equal(sugar.amounts[0].q, 2);
  // Grocery adds carry no list field (backward compatible); Walmart stays 'walmart'
  assert.equal(addItems([], ['Milk'], '', 'grocery', { save })[0].item.list, undefined);
  assert.equal(addItems([], ['Milk'], '', 'walmart', { save })[0].item.list, 'walmart');
  // the same item typed again on her list merges into the open one (no duplicate row)
  const again = addItems([{ id: 'z', name: 'Wine', list: l.id }], ['wine'], '', l.id, { save });
  assert.equal(again.length, 1); assert.equal(again[0].merged, true); assert.equal(again[0].item.id, 'z');
});

test('custom lists: the add-to picker and toasts include her lists', () => {
  const rows = [makeList('Shabbos', [], 'a').list, makeList('Sushi orders', [makeList('Shabbos', [], 'a').list], 'b').list];
  assert.deepEqual(foodLists(rows).map(([, l]) => l), ['Grocery', 'Shabbos', 'Sushi orders']);
  assert.equal(listPhrase('grocery', rows), 'grocery list');
  assert.equal(listPhrase('cl-a', rows), 'Shabbos list');
});

test('custom lists: the list definitions sync across devices like every collection', () => {
  assert.ok(COLLECTIONS.includes('lists'));
  const a = emptyDoc(); const b = emptyDoc();
  a.lists = [{ id: 'cl-1', name: 'Shabbos', order: 1, updatedAt: 10 }];
  b.lists = [{ id: 'cl-1', name: 'Shabbos food', order: 1, updatedAt: 20 }, { id: 'cl-2', name: 'Sushi', order: 2, updatedAt: 5 }];
  const m = mergeDocs(a, b);
  assert.deepEqual(customLists(m.lists).map((l) => l.name), ['Shabbos food', 'Sushi']);
  // a delete (tombstone) on one device wins over the older row on the other
  const c = mergeDocs(m, { ...emptyDoc(), lists: [{ id: 'cl-2', deleted: true, updatedAt: 30 }] });
  assert.deepEqual(customLists(c.lists).map((l) => l.name), ['Shabbos food']);
  // an older doc without the collection keeps it
  const old = { ...emptyDoc() }; delete old.lists;
  assert.equal(mergeDocs(old, m).lists.length, 2);
});

test('custom lists: wired into the app (tabs, picker, quick add, Home tile)', () => {
  const app = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /from '\.\/customlists\.js'/);
  assert.match(app, /foodLists\(/, 'the add-to picker offers her lists');
  assert.match(app, /listTabs\(/);
  assert.match(app, /groceryLeft = store\.list\('grocery'\)\.filter\(\(g\) => !g\.done && onList\(g, 'grocery'\)\)/, 'Home tile counts Grocery only');
});

test('retired Walmart list: its items and usuals move to a regular Walmart store list, nothing is lost', () => {
  assert.equal(walmartMove([], [{ id: 'g1', name: 'Milk' }, { id: 'g2', name: 'Gone', list: 'walmart', deleted: true }], []), null, 'nothing on it: nothing to do');
  const grocery = [{ id: 'g1', name: 'Milk' }, { id: 'g2', name: 'Eggs', list: 'walmart', qty: 2 }, { id: 'g3', name: 'Bread', list: 'walmart', done: true }, { id: 'g4', name: 'Wine', list: 'cl-a' }];
  const usuals = [{ id: 'u:walmart:eggs', list: 'walmart', name: 'Eggs', n: 4 }, { id: 'u:grocery:milk', list: 'grocery', name: 'Milk' }];
  const mv = walmartMove([{ id: 'cl-a', name: 'Shabbos', order: 1 }], grocery, usuals, 5);
  assert.deepEqual(mv.list, { id: WALMART_LIST_ID, name: 'Walmart', store: 'walmart', order: 2, createdAt: 5 });
  assert.equal(mv.target, WALMART_LIST_ID);
  assert.deepEqual(mv.items, [{ id: 'g2', name: 'Eggs', list: WALMART_LIST_ID, qty: 2 }, { id: 'g3', name: 'Bread', list: WALMART_LIST_ID, done: true }]);
  assert.deepEqual(mv.usuals, [{ from: 'u:walmart:eggs', to: { id: `u:${WALMART_LIST_ID}:eggs`, list: WALMART_LIST_ID, name: 'Eggs', n: 4 } }]);
  // a family that already has a Walmart store list keeps it: late items from another device join it
  const again = walmartMove([{ id: 'cl-x', name: 'Big shop', store: 'walmart', order: 1 }], grocery, []);
  assert.equal(again.list, null); assert.equal(again.target, 'cl-x'); assert.ok(again.items.every((g) => g.list === 'cl-x'));
  const app = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.ok(!app.includes('function viewWalmart(') && !app.includes(", '', 'walmart')"), 'no built-in Walmart list left in the app');
});
