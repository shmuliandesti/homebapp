import test from 'node:test';
import assert from 'node:assert/strict';
import { plannedMealLines } from '../public/js/meals.js';

test('the meal planner names every planned meal in a day summary', () => {
  const planned = [
    { label: 'Breakfast', p: { foods: 'Pancakes' } },
    { label: 'Lunch', p: { foods: 'Soup' } },
    { label: 'Dinner', p: { foods: 'Salmon' } },
  ];
  assert.deepEqual(plannedMealLines(planned, (p) => p.foods), [
    { label: 'Breakfast', name: 'Pancakes' },
    { label: 'Lunch', name: 'Soup' },
    { label: 'Dinner', name: 'Salmon' },
  ]);
});

test('unplanned or unnamed meal slots do not pretend to be planned', () => {
  const planned = [{ label: 'Lunch', p: null }, { label: 'Snack', p: { foods: '' } }];
  assert.deepEqual(plannedMealLines(planned, (p) => p?.foods || ''), []);
});
