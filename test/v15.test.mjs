import test from 'node:test';
import assert from 'node:assert/strict';
import * as x from '../public/js/extras.js';

test('reminders fire once in their window', () => {
  const occ = [{ id: 'e1', title: 'Dentist', on: '2026-11-10', start: '15:00', remind: 30 }, { id: 'e2', title: 'No rem', on: '2026-11-10', start: '15:00' }, { id: 'e3', title: 'Party', on: '2026-11-11', allDay: true, remind: 1440 }];
  const t = new Date(2026, 10, 10, 14, 30).getTime();
  const due = x.dueReminders(occ, t - 60e3, t + 60e3);
  assert.equal(due.length, 1); assert.equal(due[0].title, 'Dentist');
  const t2 = new Date(2026, 10, 10, 9, 0).getTime();
  assert.deepEqual(x.dueReminders(occ, t2 - 60e3, t2).map((r) => r.title), ['Party']);
  assert.ok(x.morningDue(new Date(2026, 10, 10, 8, 0), '07:30', '2026-11-09'));
  assert.ok(!x.morningDue(new Date(2026, 10, 10, 8, 0), '07:30', '2026-11-10'));
  assert.ok(!x.morningDue(new Date(2026, 10, 10, 7, 0), '07:30', ''));
});
test('what can I make ranks by missing count', () => {
  const rs = [{ id: 'a', name: 'Shakshuka', ingredients: ['6 eggs', '2 cans crushed tomatoes', '1 onion', 'salt'] }, { id: 'b', name: 'Omelet', ingredients: ['3 eggs', '1/4 cup milk'] }, { id: 'c', name: 'Soup', ingredients: ['carrots'] }];
  const r = x.rankRecipes(rs, ['Eggs', 'tomato', 'milk']);
  assert.deepEqual(r.map((y) => [y.recipe.name, y.missing.length]), [['Omelet', 0], ['Shakshuka', 1]]);
});
test('leftovers default use-by and status', () => {
  assert.equal(x.defaultUseBy('Chicken soup', '2026-11-06'), '2026-11-09');
  assert.equal(x.defaultUseBy('Kugel', '2026-11-06'), '2026-11-10');
  assert.equal(x.leftoverStatus({ useBy: '2026-11-07' }, '2026-11-06').level, 'soon');
  assert.equal(x.leftoverStatus({ useBy: '2026-11-05' }, '2026-11-06').level, 'expired');
  assert.equal(x.leftoverStatus({ useBy: '2026-11-10' }, '2026-11-06').level, 'ok');
});
test('usuals count and skip what is on the list', () => {
  let u = x.bumpUsual(null, '2 lb Bananas', 'grocery', 1); u = x.bumpUsual(u, 'banana', 'grocery', 2);
  assert.equal(u.n, 2); assert.equal(u.id, 'u:grocery:banana');
  const once = x.bumpUsual(null, 'milk', 'grocery', 3);
  assert.deepEqual(x.topUsuals([u, once], []).map((y) => y.name), ['Bananas']);
  assert.deepEqual(x.topUsuals([u], ['bananas']), []);
});
test('chore repeats: old chores read the same; weekly; monthly clamps to month end', () => {
  assert.equal(x.choreFreq({ days: [] }), 'daily'); assert.equal(x.choreFreq({ days: [1, 3] }), 'weekly');
  assert.ok(x.choreOn({ days: [] }, '2026-11-06'));
  assert.ok(x.choreOn({ days: [5] }, '2026-11-06')); assert.ok(!x.choreOn({ days: [1] }, '2026-11-06'));
  assert.ok(x.choreOn({ freq: 'monthly', monthDay: 31 }, '2026-11-30')); assert.ok(!x.choreOn({ freq: 'monthly', monthDay: 31 }, '2026-11-29'));
});
test('streaks count scheduled days in a row; an unticked today does not break it', () => {
  const done = new Set(['2026-11-03', '2026-11-04', '2026-11-05']);
  assert.equal(x.choreStreak({}, '2026-11-06', (d) => done.has(d)), 3);
  done.add('2026-11-06'); assert.equal(x.choreStreak({}, '2026-11-06', (d) => done.has(d)), 4);
  // weekly Mon/Wed: skips the other days
  const w = new Set(['2026-11-02', '2026-11-04', '2026-10-28']);
  assert.equal(x.choreStreak({ days: [1, 3] }, '2026-11-06', (d) => w.has(d)), 3);
});
test('holiday copy shifts by day number; scaleIng helper', () => {
  const h = { id: 'h1', name: 'Pesach 2026', start: '2026-04-01', days: 2, adults: 6, children: 4 };
  const plans = [{ id: '2026-04-02|hol:h1:1', date: '2026-04-02', slot: 'hol:h1:1', holidayId: 'h1', mealIds: ['m'] }];
  const todos = [{ id: 't', title: 'Kasher', listId: 'hol:h1', done: true, due: '2026-03-30' }];
  const c = x.copyHoliday(h, plans, todos, { id: 'h2', name: 'Pesach 2027', start: '2027-04-21' });
  assert.equal(c.holiday.adults, 6); assert.equal(c.plans[0].date, '2027-04-22'); assert.equal(c.plans[0].slot, 'hol:h2:1'); assert.equal(c.plans[0].id, '2027-04-22|hol:h2:1');
  assert.equal(c.todos[0].done, false); assert.equal(c.todos[0].listId, 'hol:h2'); assert.equal(c.todos[0].due, '2027-04-19');
  assert.equal(x.guestServings, undefined); assert.equal(x.scaleFactor, undefined); // counts are display-only
  assert.equal(x.scaleIng('2 cups flour', 2), '4 cups flour'); assert.equal(x.scaleIng('salt', 2), 'salt');
});
test('budgets and dates', () => {
  assert.equal(x.budgetLevel(80, 100).level, 'low'); assert.equal(x.budgetLevel(100, 100).level, 'over'); assert.equal(x.budgetLevel(10, 100).level, '');
  assert.deepEqual(x.monthSpend([{ date: '2026-11-02', category: 'Food', amount: 20 }, { date: '2026-10-30', category: 'Food', amount: 5 }, { date: '2026-11-03', category: 'Food', amount: '7.5' }], '2026-11'), { Food: 27.5 });
  assert.deepEqual(x.nextOccurrence('2018-11-10', '2026-11-06'), { date: '2026-11-10', days: 4, turning: 8 });
  assert.equal(x.nextOccurrence('2018-11-01', '2026-11-06').date, '2027-11-01');
  assert.equal(x.nextOccurrence('2020-02-29', '2027-01-01').date, '2027-02-28');
});
