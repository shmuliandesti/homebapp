import test from 'node:test';
import assert from 'node:assert/strict';
import * as org from '../public/js/organize.js';

const items = [
  { id: 'a', name: 'Milk' }, { id: 'b', name: 'Yogurt' }, { id: 'c', name: 'Apples' }, { id: 'd', name: 'Bananas' },
  { id: 'e', name: 'Batteries' }, { id: 'f', name: 'Old bread', done: true }, { id: 'g', name: 'Gone', deleted: true },
];

test('only open item ids and names are sent', () => {
  assert.deepEqual(org.payload([{ id: 't', title: 'Call the dentist', who: 'm1', due: '2026-12-29' }, ...items.slice(5)]), [{ id: 't', name: 'Call the dentist' }]);
  assert.equal(org.canOrganize(items), true);
  assert.equal(org.canOrganize([items[0], items[5]]), false, 'one open item is nothing to organize');
});

test('items that fit nowhere go to Other', () => {
  const got = org.cleanGroups({ groups: [
    { name: ' Dairy ', ids: ['a', 'b', 'zzz'] }, { name: 'Produce', ids: ['c'] }, { name: 'produce', ids: ['d', 'a'] },
    { name: 'Power', ids: ['e'] }, { name: 'Bakery', ids: ['f'] },
  ] }, items);
  assert.deepEqual(got, { a: 'Dairy', b: 'Dairy', c: 'Produce', d: 'Produce', e: 'Other' });
  assert.deepEqual(org.cleanGroups({ groups: [{ name: 'Dairy', ids: ['a', 'b'] }] }, items), { a: 'Dairy', b: 'Dairy', c: 'Other', d: 'Other', e: 'Other' }, 'items left out go to Other');
  assert.deepEqual(org.cleanGroups(null, items.slice(0, 2)), { a: 'Other', b: 'Other' });
});

test('Other is always the last section, and new items sit there', () => {
  const rows = [{ id: 1, group: 'Produce' }, { id: 2, group: 'Other' }, { id: 3, group: 'Dairy' }, { id: 4 }, { id: 5, group: 'Zebra' }];
  assert.deepEqual(org.sections(rows).map(([n, l]) => [n, l.map((x) => x.id)]), [['Dairy', [3]], ['Produce', [1]], ['Zebra', [5]], ['Other', [2, 4]]]);
  assert.equal(org.isOrganized(rows), true);
  assert.equal(org.isOrganized(items), false);
});

test('organizing changes only the category, and Undo restores it', () => {
  const todos = [{ id: 'x', title: 'Buy stamps', due: '2026-12-29', who: 'm1', group: 'Errands' }, { id: 'y', title: 'Mail letter' }];
  const before = org.snapshot(todos);
  assert.deepEqual(before, [{ id: 'x', group: 'Errands' }, { id: 'y', group: '' }]);
  const map = org.cleanGroups({ groups: [{ name: 'Post office', ids: ['x', 'y'] }] }, todos);
  const after = todos.map((t) => ({ ...t, group: map[t.id] }));
  assert.deepEqual(after[0], { id: 'x', title: 'Buy stamps', due: '2026-12-29', who: 'm1', group: 'Post office' });
  const undone = after.map((t) => ({ ...t, group: before.find((p) => p.id === t.id).group }));
  assert.deepEqual(undone.map((t) => t.group), ['Errands', '']);
});
