import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIng, normName, mergeIngredient, amountText, sourcesText, sourcesOf, addAllState } from '../public/js/lists.js';
import fs from 'node:fs';

test('parse ingredient amounts', () => {
  assert.deepEqual(parseIng('2 cups flour'), { q: 2, u: 'cup', name: 'flour' });
  assert.deepEqual(parseIng('1 1/2 lb ground beef'), { q: 1.5, u: 'lb', name: 'ground beef' });
  assert.deepEqual(parseIng('½ cup sugar'), { q: 0.5, u: 'cup', name: 'sugar' });
  assert.deepEqual(parseIng('3 eggs'), { q: 3, u: '', name: 'eggs' });
  assert.deepEqual(parseIng('eggs'), { q: null, u: '', name: 'eggs' });
});
test('names match with light normalizing', () => {
  assert.equal(normName('Eggs'), normName('egg'));
  assert.equal(normName(' Tomatoes '), normName('tomato'));
  assert.equal(normName('Berries'), normName('berry'));
  assert.notEqual(normName('glass'), normName('gla'));
});
test('merging: recipes recorded, same-unit amounts added, other units kept apart, same recipe ×2', () => {
  let open = [];
  const add = (raw, src) => { const { item, merged } = mergeIngredient(open, raw, src); if (merged) open = open.map((g) => (g.id === item.id ? item : g)); else open.push({ ...item, id: 'g' + open.length }); return merged; };
  assert.equal(add('2 cups flour', 'Lasagna'), false);
  assert.equal(add('1 cup Flour', 'Shakshuka'), true);
  assert.equal(open.length, 1);
  assert.equal(amountText(open[0].amounts), '3 cups'); assert.equal(sourcesText(open[0].sources), 'Lasagna, Shakshuka');
  add('1 lb flour', 'Challah');
  assert.equal(amountText(open[0].amounts), '3 cups + 1 lb');
  add('2 cups flour', 'Lasagna');
  assert.equal(sourcesText(open[0].sources), 'Lasagna ×2, Shakshuka, Challah');
  add('eggs', 'Shakshuka'); add('3 eggs', 'Cake');
  const eggs = open.find((g) => normName(g.name) === 'egg');
  assert.equal(amountText(eggs.amounts), '×3'); assert.equal(sourcesText(eggs.sources), 'Shakshuka, Cake');
  assert.equal(open.length, 2);
});
test('older items (no amounts/sources) merge and read fine', () => {
  const old = { id: 'x', name: '2 cups flour', fromMeal: 'Lasagna', done: false };
  assert.deepEqual(sourcesOf(old), [{ name: 'Lasagna', n: 1 }]);
  const { item, merged } = mergeIngredient([old], '1 cup flour', 'Cake');
  assert.ok(merged); assert.equal(item.id, 'x'); assert.equal(item.name, 'flour'); assert.equal(amountText(item.amounts), '3 cups');
  assert.equal(item.fromMeal, 'Lasagna, Cake');
  const plain = mergeIngredient([{ id: 'y', name: 'Milk' }], 'milk', 'Pancakes').item;
  assert.equal(plain.name, 'Milk'); assert.deepEqual(plain.amounts, []); assert.equal(sourcesText(plain.sources), 'Pancakes');
});

test('"Add all" follows the item checkboxes: all → on, some → off (partial), none → off', () => {
  assert.deepEqual(addAllState([true, true, true]), { checked: true, indeterminate: false });
  assert.deepEqual(addAllState([true, false, true]), { checked: false, indeterminate: true });
  assert.deepEqual(addAllState([false, false]), { checked: false, indeterminate: false });
  assert.deepEqual(addAllState([]), { checked: false, indeterminate: false });
  // deselect one, then reselect it → back on
  const c = [true, true, true]; c[1] = false; assert.equal(addAllState(c).checked, false); c[1] = true; assert.equal(addAllState(c).checked, true);
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const sheetFn = app.slice(app.indexOf('function addToListSheet'), app.indexOf('\n}\n', app.indexOf('function addToListSheet')));
  assert.match(sheetFn, /glist\.addAllState\(/);
  assert.ok(!/name === 'ing'\) \{ master\.checked = false/.test(sheetFn));
});
