import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as wp from '../public/js/plan.js';
import { occurrences } from '../public/js/util.js';
import { HOME_CARDS } from '../public/js/cardnav.js';
import { COLLECTIONS, mergeDocs } from '../public/js/store.js';

test('plan: week key is the Sunday of the week (device clock)', () => {
  assert.equal(wp.weekKey('2026-11-08'), '2026-11-08'); // a Sunday
  assert.equal(wp.weekKey('2026-11-14'), '2026-11-08'); // Shabbos is the same week
  assert.equal(wp.weekKey('2026-11-15'), '2026-11-15'); // next Sunday starts a new week
  assert.equal(wp.weekKey('2026-11-11'), '2026-11-08');
  assert.equal(wp.weekKey(new Date(2026, 0, 1, 23, 59)), '2025-12-28'); // across a year end
  assert.equal(wp.weekKey(new Date(2026, 2, 10, 1, 0)), '2026-03-08'); // across the clock change
  assert.deepEqual(wp.dinnerDays('2026-11-08'), ['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12']);
  assert.equal(wp.weekDays('2026-11-08')[6], '2026-11-14');
});

test('plan: 4 steps whether or not the kosher toggle is on; old Shabbos progress still loads', () => {
  assert.deepEqual(wp.planSteps(true), ['meals', 'activities', 'chores', 'review']);
  assert.deepEqual(wp.planSteps(false), ['meals', 'activities', 'chores', 'review']);
  const empty = wp.planProgress(null, {}, true);
  assert.equal(empty.n, 0); assert.equal(empty.total, 4); assert.equal(empty.next, 'meals');
  // content counts (any meal planned) and Next taps count
  const w = { done: { activities: true }, activities: [] };
  const a = wp.planProgress(w, { meals: 3 }, true);
  assert.equal(a.n, 2); assert.equal(a.next, 'chores'); assert.equal(a.left, 2);
  assert.deepEqual(wp.cardLines(a), { title: 'Next: Chores', sub: '2 steps left', pill: 'Continue' });
  assert.ok(wp.stepDone('meals', null, { meals: 1 }), 'meals counts once any meal is planned');
  // a week saved with the old Shabbos step loads; done.shabbos is just not counted
  const old = wp.planProgress({ done: { meals: true, shabbos: true, activities: true } }, {}, true);
  assert.equal(old.total, 4); assert.equal(old.n, 2); assert.equal(old.next, 'chores');
  const all = wp.planProgress({ done: { meals: 1, shabbos: 1, activities: 1, chores: 1, review: 1 } }, {}, false);
  assert.equal(all.n, 4); assert.equal(all.next, null); assert.equal(wp.cardLines(all).title, 'Week planned ✓');
  assert.equal(wp.cardLines(wp.planProgress({ done: { meals: 1, activities: 1, chores: 1 } }, {}, true)).sub, '1 step left');
  assert.equal(wp.ringDash(2, 4, 100), '50.00 100.00'); assert.equal(wp.ringDash(9, 4, 100), '100.00 100.00');
  // activities and chores count by content too
  assert.ok(wp.stepDone('activities', { activities: [{ id: 'a' }] }));
  assert.ok(wp.stepDone('chores', { chores: { c1: 'k1' } }));
  assert.ok(!wp.stepDone('review', { activities: [{ id: 'a' }] }));
});

test('plan: the Meals page has every day and every meal of the setup, Shabbos meals folded in', () => {
  const slots = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['custom-1', 'Melava malka']];
  const off = wp.mealCells('2026-11-08', slots, { kosherOn: false });
  assert.equal(off.length, 7); assert.equal(off[0].day, '2026-11-08'); assert.equal(off[6].day, '2026-11-14');
  assert.ok(off.every((d) => d.slots.length === 4)); assert.ok(off.every((d) => d.slots.every((c) => !c.shabbos)));
  const on = wp.mealCells('2026-11-08', slots, { kosherOn: true });
  const fri = on[5].slots; const sat = on[6].slots;
  assert.equal(fri.find((c) => c.slot === 'dinner').label, 'Friday night'); assert.ok(fri.find((c) => c.slot === 'dinner').shabbos);
  assert.equal(sat.find((c) => c.slot === 'lunch').label, 'Shabbos lunch');
  assert.equal(sat.find((c) => c.slot === 'snack').label, 'Shalosh seudos', 'shalosh seudos shows on its slot even when Snack is hidden');
  assert.equal(on[1].slots.length, 4); assert.equal(on[1].slots.find((c) => c.slot === 'dinner').label, 'Dinner');
  // hidden meals stay hidden (they are not in slots)
  assert.ok(!wp.mealCells('2026-11-08', [['dinner', 'Dinner']], {})[2].slots.some((c) => c.slot === 'breakfast'));
});

test('plan: Suggest fills every empty meal, matched to its kind, never repeating a recipe in the week', () => {
  const slots = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner']];
  const cells = wp.mealCells('2026-11-08', slots, { kosherOn: true }).flatMap((d) => d.slots);
  const recipes = [...Array.from({ length: 7 }, (_, i) => ({ id: 'b' + i, name: 'Pancakes ' + i, category: 'Breakfast' })),
    ...Array.from({ length: 10 }, (_, i) => ({ id: 'd' + i, name: 'Main ' + i, category: 'Dinner' })),
    ...Array.from({ length: 6 }, (_, i) => ({ id: 'x' + i, name: 'Thing ' + i }))];
  for (let seed = 0; seed < 100; seed++) {
    let x = seed + 1; const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
    const filled = { '2026-11-08|dinner': ['d0'], '2026-11-09|lunch': ['typed'] };
    const out = wp.suggestMeals(cells, filled, recipes, ['x5'], rnd);
    const ids = Object.values(out);
    assert.equal(new Set(ids).size, ids.length, 'no repeats among suggestions');
    assert.ok(!ids.includes('d0') && !ids.includes('x5'), 'nothing already used this week');
    assert.ok(!('2026-11-08|dinner' in out) && !('2026-11-09|lunch' in out), 'planned meals keep theirs');
    for (const [k, id] of Object.entries(out)) if (k.endsWith('|breakfast')) assert.ok(id.startsWith('b'), 'breakfast gets breakfast recipes first');
    assert.equal(ids.length, cells.length - 2, 'every empty meal is filled when there are enough recipes');
  }
  assert.equal(Object.keys(wp.suggestMeals(cells, {}, recipes.slice(0, 3), [])).length, 3, 'runs out instead of repeating');
  assert.deepEqual(wp.suggestMeals(cells, {}, [], []), {});
  assert.deepEqual(wp.suggestMeals(cells, {}, [{ id: 'z', deleted: true }], []), {});
});

test('plan: Suggest fills only empty days and never repeats a recipe in the week', () => {
  const recipes = Array.from({ length: 6 }, (_, i) => ({ id: 'r' + i, name: 'Recipe ' + i }));
  const days = wp.dinnerDays('2026-11-08');
  for (let seed = 0; seed < 200; seed++) {
    let x = seed + 1; const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
    const filled = { [days[0]]: ['r0'], [days[2]]: ['typed'] };
    const out = wp.suggestDinners(days, filled, recipes, ['r5'] /* used for Shabbos */, rnd);
    assert.deepEqual(Object.keys(out).sort(), [days[1], days[3], days[4]]);
    const ids = Object.values(out);
    assert.equal(new Set(ids).size, ids.length, 'no repeats among suggestions');
    assert.ok(!ids.includes('r0') && !ids.includes('r5'), 'nothing already used this week');
  }
  // runs out instead of repeating
  const few = wp.suggestDinners(days, {}, recipes.slice(0, 2), []);
  assert.equal(Object.keys(few).length, 2); assert.equal(new Set(Object.values(few)).size, 2);
  assert.deepEqual(wp.suggestDinners(days, {}, [], []), {});
  // deleted recipes are never suggested
  assert.deepEqual(wp.suggestDinners(days, {}, [{ id: 'z', deleted: true }], []), {});
});

test('plan: an activity creates a calendar event on its day, and removing it gives the event back', () => {
  const { wp: w1, event } = wp.addActivity({ id: '2026-11-08', week: '2026-11-08', activities: [] }, { id: 'a1', name: 'Zoo', day: '2026-11-10', week: '2026-11-08' }, 'ev1');
  assert.equal(event.id, 'ev1'); assert.equal(event.title, 'Zoo'); assert.equal(event.date, '2026-11-10'); assert.ok(event.allDay); assert.deepEqual(event.who, ['family']);
  assert.equal(w1.activities[0].eventId, 'ev1');
  const on = occurrences([event], '2026-11-10', '2026-11-10'); assert.equal(on.length, 1); assert.equal(on[0].title, 'Zoo');
  assert.equal(occurrences([event], '2026-11-11', '2026-11-11').length, 0, 'only that day');
  const { wp: w2, event: e2 } = wp.addActivity(w1, { id: 'a2', name: 'Bowling', day: '2026-11-12' }, 'ev2');
  assert.equal(w2.activities.length, 2); assert.equal(e2.date, '2026-11-12');
  assert.equal(wp.activitiesLine(w2.activities, (d) => ({ '2026-11-10': 'Tuesday', '2026-11-12': 'Thursday' })[d]), 'Zoo Tuesday, Bowling Thursday');
  const r = wp.removeActivity(w2, 'a1'); assert.equal(r.eventId, 'ev1'); assert.equal(r.wp.activities.length, 1);
  assert.equal(wp.addActivity(w1, { id: 'x', name: '  ', day: '2026-11-10' }, 'e').event, null, 'a blank activity adds nothing');
});

test('plan: Fun picks list saved ♡ first, search narrows, no duplicates', () => {
  const saved = [{ fav: true, place: { id: 'p2', name: 'Cleveland Zoo' } }, { fav: false, place: { id: 'p3', name: 'Lake Park' } }];
  const places = [{ id: 'p1', name: 'Bowling Alley' }, { id: 'p2', name: 'Cleveland Zoo' }];
  const all = wp.activityChoices(saved, places);
  assert.deepEqual(all.map((x) => x.name), ['Cleveland Zoo', 'Lake Park', 'Bowling Alley']); assert.ok(all[0].fav);
  assert.deepEqual(wp.activityChoices(saved, places, 'zoo').map((x) => x.id), ['p2']);
});

test('plan: Shabbos meals reuse the meal plan slots; chores helpers', () => {
  const s = wp.shabbosSlots('2026-11-08');
  assert.deepEqual(s.map((x) => [x.label, x.day, x.slot]), [['Friday night', '2026-11-13', 'dinner'], ['Shabbos lunch', '2026-11-14', 'lunch'], ['Shalosh seudos', '2026-11-14', 'snack']]);
  assert.equal(wp.shabbosSlots('2026-11-08', [{ key: 'custom-1', name: 'Seudah shlishit' }])[2].slot, 'custom-1');
  const chores = [{ id: 'c1', kidId: 'k1' }, { id: 'c2', kidId: 'k2' }, { id: 'c3', kidId: 'gone' }];
  assert.deepEqual(wp.assignmentOf(chores, ['k1', 'k2']), { c1: 'k1', c2: 'k2' });
  assert.deepEqual(wp.sameAsLastWeek(chores, { c1: 'k2', c2: 'k2', c3: 'k1' }, ['k1', 'k2']), [{ id: 'c1', kidId: 'k2' }, { id: 'c3', kidId: 'k1' }]);
  assert.equal(wp.choresAssigned(chores, ['k1', 'k2'], ['2026-11-08'], () => true), 2);
});

test('plan: Home card + data are additive (new collection, kept by an older merge)', async () => {
  assert.equal(HOME_CARDS.plan.sheet, 'plan');
  assert.ok(COLLECTIONS.includes('weekPlans'));
  const older = { family: {}, members: [{ id: 'm', updatedAt: 1 }] }; const newer = { family: {}, members: [], weekPlans: [{ id: '2026-11-08', updatedAt: 5 }] };
  assert.equal(mergeDocs(older, newer).weekPlans.length, 1);
  const fs = await import('node:fs');
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  assert.match(app, /\$\{hcPlanCard\(\)\}\s*<div class="hc-tiles">/, 'the card sits above the tile grid, outside it');
  const plan = plainSource(fs.readFileSync(new URL('../public/js/plan.js', import.meta.url), 'utf8'));
  assert.ok(!/…/.test(plan.replace(/\/\/.*$/gm, '')), 'no cut-off text');
});
