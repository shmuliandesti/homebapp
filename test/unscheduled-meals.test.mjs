import test from 'node:test';
import assert from 'node:assert/strict';
import { isUnscheduledMeal, combineMealPlans, foodsOf, planIdsOf } from '../public/js/meals.js';
import { mergeDocs } from '../public/js/store.js';

test('unscheduled meals appear only while they have no date and have not been removed', () => {
  assert.equal(isUnscheduledMeal({ id: 'tacos', date: '' }), true);
  assert.equal(isUnscheduledMeal({ id: 'tacos', date: '2026-12-29' }), false);
  assert.equal(isUnscheduledMeal({ id: 'tacos', deleted: true }), false);
});

test('choosing a day adds the idea without replacing existing foods or recipes', () => {
  const p = combineMealPlans({ foods: 'Salad', mealIds: ['r1'], time: '18:00' }, { foods: 'Tacos', mealIds: ['r2'] }, '2026-12-29', 'dinner');
  assert.deepEqual(foodsOf(p), ['Salad', 'Tacos']);
  assert.deepEqual(planIdsOf(p), ['r1', 'r2']);
  assert.deepEqual([p.id, p.date, p.slot, p.time], ['2026-12-29|dinner', '2026-12-29', 'dinner', '18:00']);
});

test('two devices keep separate meal ideas, and scheduling removes the unscheduled copy during sync', () => {
  const a = { mealPlan: [{ id: 'tacos', date: '', foods: 'Tacos', updatedAt: 1 }] };
  const b = { mealPlan: [{ id: 'pasta', date: '', foods: 'Pasta', updatedAt: 2 }] };
  const merged = mergeDocs(a, b);
  assert.deepEqual(merged.mealPlan.filter(isUnscheduledMeal).map((p) => p.foods), ['Tacos', 'Pasta']);
  const scheduled = mergeDocs(merged, { mealPlan: [{ id: 'tacos', deleted: true, updatedAt: 3 }, { ...combineMealPlans(null, a.mealPlan[0], '2026-12-29', 'dinner'), updatedAt: 3 }] });
  assert.deepEqual(scheduled.mealPlan.filter(isUnscheduledMeal).map((p) => p.foods), ['Pasta']);
  assert.deepEqual(foodsOf(scheduled.mealPlan.find((p) => p.date)), ['Tacos']);
});