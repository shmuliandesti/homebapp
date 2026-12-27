import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../public/js/brain-photo.js';
import { cleanPlan, childMay } from '../public/js/assistant.js';
import { COLLECTIONS, mergeDocs, emptyDoc } from '../public/js/store.js';

const blank = { target_id: '', title: '', items: [], list_id: '', date: '', start: '', end: '', who: [], reminder_minutes: 0, stars: 0, days: [], steps: [], slot: '', done: false, notes: '', location: '', repeat: '', prep_date: '', prep_time: '' };
const ctx = { today: '2026-12-27', memberIds: ['mom', 'avi'], kidIds: ['avi'], listIds: [], slotKeys: ['dinner'], find: () => null, viewer: { id: 'mom', role: 'parent' } };

test('a picture can be for a meal plan, a new recipe or a coupon', () => {
  assert.deepEqual(p.PURPOSES.map((x) => x.key), ['meals', 'recipe', 'coupon']);
  assert.equal(p.purposeOf('budget'), null);
  assert.equal(p.askText('coupon', ''), 'Add the coupon in this picture.');
  assert.equal(p.askText('meals', ' for next week '), 'for next week');
});
test('only picture files of a sensible size are accepted, and they are never enlarged', () => {
  assert.equal(p.scanFileError({ type: 'image/jpeg', size: 2e6 }), '');
  assert.notEqual(p.scanFileError({ type: 'application/pdf', size: 10 }), '');
  assert.notEqual(p.scanFileError({ type: 'image/jpeg', size: p.SCAN_MAX_BYTES + 1 }), '');
  assert.deepEqual(p.fitSize(4000, 3000), { w: 1600, h: 1200 });
  assert.deepEqual(p.fitSize(800, 600), { w: 800, h: 600 });
});
test('a recipe read from a picture keeps its ingredients and directions', () => {
  const plan = cleanPlan({ actions: [{ ...blank, op: 'add', kind: 'recipe', title: 'potato kugel', items: ['5 lb potatoes', '2 onions', ''], notes: '1. Grate.\n2. Bake.', slot: 'pareve' }] }, ctx);
  assert.equal(plan.actions.length, 1);
  const a = plan.actions[0];
  assert.deepEqual(a.ingredients, ['5 lb potatoes', '2 onions']); assert.equal(a.meal, 'pareve'); assert.match(a.directions, /Grate/);
});
test('an unreadable recipe is named as skipped, never saved empty', () => {
  const plan = cleanPlan({ actions: [{ ...blank, op: 'add', kind: 'recipe', title: 'Something' }] }, ctx);
  assert.equal(plan.actions.length, 0); assert.equal(plan.skipped.length, 1);
});
test('a coupon keeps details only: offer, store, code and expiry', () => {
  const plan = cleanPlan({ actions: [{ ...blank, op: 'add', kind: 'coupon', title: '$2 off Tide', location: 'Target', date: '2027-01-15', items: ['0123456789'], notes: 'One per customer' }] }, ctx);
  const a = plan.actions[0];
  assert.deepEqual({ store: a.store, expires: a.expires, code: a.code, notes: a.notes }, { store: 'Target', expires: '2027-01-15', code: '0123456789', notes: 'One per customer' });
  assert.equal(Object.keys(a).some((k) => /photo|image|picture/i.test(k)), false);
});
test('a child may not save recipes or coupons', () => {
  assert.equal(childMay({ op: 'add', kind: 'coupon', title: 'x' }, 'avi'), false);
  assert.equal(childMay({ op: 'add', kind: 'recipe', title: 'x' }, 'avi'), false);
});
test('coupons sync between devices and sort by soonest expiry', () => {
  assert.ok(COLLECTIONS.includes('coupons'));
  const a = emptyDoc(); const b = emptyDoc();
  a.coupons = [{ id: 'c1', title: 'Old', updatedAt: 1 }]; b.coupons = [{ id: 'c1', deleted: true, updatedAt: 2 }, { id: 'c2', title: 'New', updatedAt: 2 }];
  const m = mergeDocs(a, b);
  assert.deepEqual(m.coupons.filter((c) => !c.deleted).map((c) => c.id), ['c2']);
  assert.deepEqual(p.sortCoupons([{ id: 'n' }, { id: 'l', expires: '2027-03-01' }, { id: 's', expires: '2027-01-01' }]).map((c) => c.id), ['s', 'l', 'n']);
  assert.equal(p.couponActive({ expires: '2026-12-26' }, '2026-12-27'), false);
  assert.equal(p.couponActive({}, '2026-12-27'), true);
});
