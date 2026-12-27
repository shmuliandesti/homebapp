import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../public/js/backlog.js';

test('a backlog item with no picked date or time stays in the backlog', () => {
  assert.equal(b.choreFrom({ id: 't1', title: 'Call dentist tomorrow at 3pm' }, {}, '2026-12-27'), null);
  assert.equal(b.choreFrom({ id: 't1', title: 'Call dentist Dec 30' }, { date: '', time: '' }, '2026-12-27'), null);
});
test('a picked date makes a one-time chore for the same person', () => {
  const c = b.choreFrom({ id: 't1', title: 'Call dentist', who: 'mom', notes: 'ask about x-rays' }, { date: '2026-12-30' }, '2026-12-27');
  assert.equal(c.id, 'from-t1'); assert.equal(c.freq, 'once'); assert.equal(c.date, '2026-12-30');
  assert.equal(c.kidId, 'mom'); assert.equal(c.notes, 'ask about x-rays'); assert.equal(c.stars, 0);
});
test('a picked time alone means today', () => {
  const c = b.choreFrom({ id: 't1', title: 'Call dentist' }, { time: '14:00' }, '2026-12-27');
  assert.equal(c.date, '2026-12-27'); assert.equal(c.time, '14:00'); assert.equal(c.kidId, '');
});
test('stars are for children only', () => {
  assert.equal(b.choreFrom({ title: 'Tidy' , who: 'avi' }, { date: '2026-12-30' }, '2026-12-27', true).stars, 1);
  assert.equal(b.choreFrom({ title: 'Tidy' , who: 'dad' }, { date: '2026-12-30' }, '2026-12-27', false).stars, 0);
});
test('a weekly repeat keeps the picked weekday and starts on the picked day', () => {
  const c = b.choreFrom({ id: 't2', title: 'Trash' }, { date: '2026-12-30', repeat: 'weekly' }, '2026-12-27');
  assert.deepEqual(c.days, [3]);
  assert.equal(b.choreShows(c, '2026-12-23', '2026-12-27'), false);
  assert.equal(b.choreShows(c, '2026-12-30', '2026-12-27'), null);
});
test('a one-time chore shows on its date, then stays on today until done', () => {
  const c = { freq: 'once', date: '2026-12-22' };
  assert.equal(b.choreShows(c, '2026-12-22', '2026-12-27'), true);
  assert.equal(b.choreShows(c, '2026-12-27', '2026-12-27'), true);
  assert.equal(b.choreShows(c, '2026-12-25', '2026-12-27'), false);
  assert.equal(b.choreShows(c, '2026-12-27', '2026-12-27', ['2026-12-22']), false);
  assert.equal(b.choreShows(c, '2026-12-27', '2026-12-27', ['2026-12-27']), true);
  assert.equal(b.choreShows(c, '2026-12-28', '2026-12-28', ['2026-12-27']), false);
});
test('Schedule is never offered on Groceries or a store-synced list', () => {
  assert.equal(b.canSchedule('grocery', null), false);
  assert.equal(b.canSchedule('', null), false);
  assert.equal(b.canSchedule('l1', { id: 'l1', name: 'Costco run', store: 'costco' }), false);
  assert.equal(b.canSchedule('l2', { id: 'l2', name: 'Friday checklist', store: '' }), true);
});
test('only open, dated to-dos move to Chores', () => {
  const rows = [{ id: 'a', due: '2026-12-30' }, { id: 'b' }, { id: 'c', due: '2026-12-30', done: true }, { id: 'd', due: '2026-12-30', deleted: true }];
  assert.deepEqual(b.datedTodos(rows).map((t) => t.id), ['a']);
  assert.deepEqual(b.schedOfTodo({ due: '2026-12-30', recur: { freq: 'monthly' }, reminderTime: '09:00' }), { date: '2026-12-30', time: '', repeat: 'monthly', reminderTime: '09:00' });
});
