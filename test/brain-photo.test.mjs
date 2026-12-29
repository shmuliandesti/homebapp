import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../public/js/brain-photo.js';
import { cleanPlan, childMay } from '../public/js/assistant.js';
import { COLLECTIONS, mergeDocs, emptyDoc } from '../public/js/store.js';

const blank = { target_id: '', title: '', items: [], list_id: '', date: '', start: '', end: '', who: [], reminder_minutes: 0, stars: 0, days: [], steps: [], slot: '', done: false, notes: '', location: '', repeat: '', prep_date: '', prep_time: '' };
const ctx = { today: '2026-12-27', memberIds: ['mom', 'avi'], kidIds: ['avi'], listIds: [], slotKeys: ['dinner'], find: () => null, viewer: { id: 'mom', role: 'parent' } };

test('a picture can be for school events, a meal plan, a new recipe, inventory or a coupon', () => {
  assert.deepEqual(p.PURPOSES.map((x) => x.key), ['events', 'meals', 'recipe', 'inventory', 'coupon']);
  assert.equal(p.askText('events', ''), 'Add the dated events in this picture to the calendar.');
  assert.equal(p.askText('events', ' For Avi, remind me an hour before '), 'For Avi, remind me an hour before');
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
  assert.equal(childMay({ op: 'add', kind: 'event', title: 'School concert', date: '2027-01-10' }, 'avi'), false);
  assert.equal(childMay({ op: 'add', kind: 'coupon', title: 'x' }, 'avi'), false);
  assert.equal(childMay({ op: 'add', kind: 'recipe', title: 'x' }, 'avi'), false);
});
test('a school notice gives separate selectable events with readable details', () => {
  const plan = cleanPlan({ actions: [
    { ...blank, op: 'add', kind: 'event', title: 'School concert', date: '2027-01-10', start: '18:00', end: '19:30', location: 'School hall', notes: 'Bring a water bottle', who: ['avi'], reminder_minutes: 60 },
    { ...blank, op: 'add', kind: 'event', title: 'School closed', date: '2027-01-11' },
  ] }, ctx);
  assert.equal(plan.actions.length, 2);
  const [concert, closed] = plan.actions;
  assert.deepEqual([concert.date, concert.start, concert.end, concert.location, concert.notes, concert.who, concert.remind], ['2027-01-10', '18:00', '19:30', 'School hall', 'Bring a water bottle', ['avi'], 60]);
  assert.deepEqual([closed.allDay, closed.start, closed.end, closed.who, closed.remind], [true, '', '', ['family'], 0]);
  assert.ok(plan.actions.every((a) => a.on));
  closed.on = false;
  assert.equal(plan.actions.filter((a) => a.on).length, 1);
});
test('an incomplete school date is skipped rather than saved on a guessed day', () => {
  const plan = cleanPlan({ actions: [{ ...blank, op: 'add', kind: 'event', title: 'Class trip', date: 'January 12' }] }, ctx);
  assert.equal(plan.actions.length, 0);
  assert.equal(plan.skipped[0].name, 'Class trip');
  assert.match(plan.skipped[0].reason, /didn’t guess/);
});
test('school pictures do not invent an end time; ordinary events keep their fallback', () => {
  assert.equal(p.eventEnd({ start: '18:00', end: '', printedEndOnly: true }), '');
  assert.equal(p.eventEnd({ start: '18:00', end: '19:30', printedEndOnly: true }), '19:30');
  assert.equal(p.eventEnd({ allDay: true, end: '19:30', printedEndOnly: true }), '');
  assert.equal(p.eventEnd({ start: '18:00', end: '' }), null);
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
