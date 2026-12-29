import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { quickAddItems, sortBySize, QA_BY_ROUTE, QA_FEATURES } from '../public/js/quickadd.js';

const labels = (o) => quickAddItems(o).map((x) => x.label);

test('quick add: ALL features, Menu Bar and More alike, one bubble each (Esti, Nov 8 11:24)', () => {
  // the app passes every section except Home; the default is the same list
  assert.deepEqual(QA_FEATURES, ['calendar', 'lists', 'meals', 'chores', 'money', 'holidays', 'fun', 'sitter']);
  assert.deepEqual(labels({ kosherOn: false }).sort(), ['Babysitter', 'Budget', 'Event', 'Fun', 'List', 'Meal', 'Task']);
  assert.deepEqual(labels({ kosherOn: true, upcomingHoliday: true }).sort(), ['Babysitter', 'Budget', 'Event', 'Fun', 'Holiday', 'List', 'Meal', 'Task']);
  // it no longer depends on this device's Menu Bar
  assert.deepEqual(labels({ features: QA_FEATURES }), labels());
  // Fun has no add flow: its bubble just opens the page
  assert.deepEqual(QA_BY_ROUTE.fun.flow, { page: 'fun' });
  // Home has no bubble; gone for good: Recipe, Shopping item, Walmart item, To-do, Holiday meal
  assert.deepEqual(quickAddItems({ features: ['home'] }), []);
  const all = quickAddItems({ kosherOn: true, upcomingHoliday: true }).map((x) => x.label);
  for (const gone of ['Recipe', 'Shopping item', 'Walmart item', 'To-do', 'Holiday meal']) assert.ok(!all.includes(gone), gone);
});

test('quick add: Holiday (renamed from Holiday meal) keeps the kosher + coming-holiday gate', () => {
  const bar = ['home', 'calendar', 'holidays'];
  assert.ok(!labels({ bar }).includes('Holiday'));
  assert.ok(!labels({ bar, kosherOn: true }).includes('Holiday'));
  assert.ok(!labels({ bar, upcomingHoliday: true }).includes('Holiday'));
  assert.ok(labels({ bar, kosherOn: true, upcomingHoliday: true }).includes('Holiday'));
  assert.ok(!labels({ bar: ['home', 'calendar'], kosherOn: true, upcomingHoliday: true }).includes('Holiday'), 'not on the bar, no bubble');
});

test('quick add: the add flow each bubble opens', () => {
  const flow = Object.fromEntries(Object.values(QA_BY_ROUTE).map((x) => [x.k, x.flow]));
  assert.deepEqual(flow.event, { sheet: 'event' }); assert.deepEqual(flow.meal, { sheet: 'meal' });
  assert.deepEqual(flow.list, { list: 'grocery', focus: '#g-new' }); assert.deepEqual(flow.chore, { sheet: 'chore' });
  assert.deepEqual(flow.holiday, { sheet: 'holiday-meal' }); assert.deepEqual(flow.budget, { sheet: 'budget' });
  for (const x of Object.values(QA_BY_ROUTE)) assert.ok(!/\./.test(x.label), 'no abbreviations');
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  for (const s of ["f.sheet === 'event') return eventSheet(null, today())", "f.sheet === 'meal') return mealPickSheet(today(), 'dinner')", "f.sheet === 'chore') return actions['new-chore']()", "f.sheet === 'budget') return actions['new-budget']()", "actions['hol-add-meal']"]) assert.ok(app.includes(s), s);
  assert.ok(app.includes('id="g-new"'));
  assert.ok(app.includes("quickAddItems({ features: ROUTES.map(([r]) => r).filter((r) => r !== 'home')"), 'every feature, not just the Menu Bar');
  assert.ok(app.includes('if (f.page)'), 'a page bubble opens its page');
  assert.ok(app.includes("${(r === 'home' || r === 'more') && !simple ? quickAddHtml() : ''}"), 'Home and More show the Add panel (not in Simple view)');
  assert.ok(app.includes('qaSortRendered()'), 're-sorted by the rendered widths');
});

test('quick add: ordered by size, narrowest at the bottom (first in the column-reverse stack), widest on top', () => {
  const items = quickAddItems({ bar: ['home', 'calendar', 'meals', 'lists', 'holidays'], kosherOn: true, upcomingHoliday: true });
  const len = items.map((x) => x.label.length);
  assert.deepEqual(len, [...len].sort((a, b) => a - b));
  assert.equal(items.at(-1).label, 'Holiday', 'widest on top');
  // stable on ties, and by any size measure (app.js passes the rendered widths)
  assert.deepEqual(sortBySize([{ n: 'a', w: 90 }, { n: 'b', w: 70 }, { n: 'c', w: 90 }, { n: 'd', w: 60 }], (x) => x.w).map((x) => x.n), ['d', 'b', 'a', 'c']);
  const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.qa-stack \{[^}]*flex-direction: column-reverse/);
});
