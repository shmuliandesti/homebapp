import test from 'node:test';
import assert from 'node:assert/strict';
import { choreOn } from '../public/js/extras.js';
import { assigneesOf, completionFor, fullyDone, stepKey, routineDone } from '../public/js/choreview.js';
import { choreReminderRows, extraReminders } from '../public/js/household.js';

test('custom daily and multi-weekday weekly schedules use their start date', () => {
  const daily = { freq: 'daily', interval: 3, date: '2026-12-28' };
  assert.equal(choreOn(daily, '2026-12-28'), true);
  assert.equal(choreOn(daily, '2026-12-30'), false);
  assert.equal(choreOn(daily, '2026-12-31'), true);
  assert.equal(choreOn(daily, '2026-12-27'), false);
  const weekly = { freq: 'weekly', interval: 2, days: [2, 5], date: '2026-12-28' };
  assert.equal(choreOn(weekly, '2026-12-29'), true);
  assert.equal(choreOn(weekly, '2027-01-01'), true);
  assert.equal(choreOn(weekly, '2027-01-05'), false);
  assert.equal(choreOn(weekly, '2027-01-08'), false);
  assert.equal(choreOn(weekly, '2027-01-12'), true);
});

test('monthly schedules support intervals and nth or last weekdays', () => {
  const secondTuesday = { freq: 'monthly', interval: 2, monthBy: 'weekday', nth: 2, wd: 2, date: '2026-11-10' };
  assert.equal(choreOn(secondTuesday, '2026-11-10'), true);
  assert.equal(choreOn(secondTuesday, '2026-12-08'), false);
  assert.equal(choreOn(secondTuesday, '2027-01-12'), true);
  assert.equal(choreOn(secondTuesday, '2027-02-09'), false);
  const lastFriday = { freq: 'monthly', monthBy: 'last', wd: 5, date: '2026-11-27' };
  assert.equal(choreOn(lastFriday, '2026-11-27'), true);
  assert.equal(choreOn(lastFriday, '2026-12-25'), true);
  assert.equal(choreOn(lastFriday, '2026-12-18'), false);
});

test('shared chores support each-person and anyone-can-take-it completion', () => {
  const c = { id: 'c', kidId: 'k1', kidIds: ['k1', 'k2'], completionMode: 'each', steps: [{ title: 'One' }, { title: 'Two' }] };
  assert.deepEqual(assigneesOf(c), ['k1', 'k2']);
  const rows = [{ id: 'c|2026-12-28|k1', choreId: 'c', date: '2026-12-28', kidId: 'k1', stars: 2 }];
  assert.ok(completionFor(rows, c, '2026-12-28', 'k1'));
  assert.equal(completionFor(rows, c, '2026-12-28', 'k2'), null);
  assert.equal(fullyDone(rows, c, '2026-12-28'), false);
  rows.push({ id: 'c|2026-12-28|k2', choreId: 'c', date: '2026-12-28', kidId: 'k2', stars: 2 });
  assert.equal(fullyDone(rows, c, '2026-12-28'), true);
  assert.equal(stepKey(c, 'k2', 1), 'c|k2#1');
  assert.equal(routineDone(c, new Set([stepKey(c, 'k2', 0), stepKey(c, 'k2', 1)]), 'k2'), true);
  const any = { ...c, completionMode: 'any' };
  assert.equal(fullyDone([rows[0]], any, '2026-12-28'), true);
  assert.equal(stepKey(any, 'k2', 1), 'c#1');
});

test('open and closed chore reminder rows use the same custom schedule', () => {
  const c = { id: 'c', title: 'Laundry', reminderTime: '09:00', freq: 'weekly', interval: 2, days: [2, 5], date: '2026-12-28' };
  const doc = { chores: [c] }; const opts = { choreOccurs: choreOn, choreDone: () => false };
  const rows = choreReminderRows(doc, '2026-12-28', 7, opts);
  assert.deepEqual(rows.map((r) => r.key), ['chore-c-2026-12-29', 'chore-c-2027-01-01']);
  const pushed = extraReminders(doc, '2026-12-28', 7, { ...opts, now: new Date('2026-12-28T00:00:00').getTime() });
  assert.deepEqual(pushed.map((r) => r.key), rows.map((r) => r.key));
});
