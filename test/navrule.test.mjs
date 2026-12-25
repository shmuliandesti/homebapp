import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNav, toggleNav, canTurnOff, NAV_MIN, NAV_MAX } from '../public/js/navrule.js';
const R = ['home', 'calendar', 'lists', 'meals', 'chores', 'money', 'holidays', 'fun', 'brain'];
const D = ['home', 'calendar', 'lists', 'brain'];
test('Menu Bar: defaults include Brain Dump immediately before More', () => {
  assert.equal(NAV_MIN, 3); assert.equal(NAV_MAX, 4);
  assert.deepEqual(normalizeNav(null, R, D), D);
  assert.deepEqual(normalizeNav('junk', R, D), D);
});
test('Menu Bar: existing picks migrate with Brain Dump required and last', () => {
  assert.deepEqual(normalizeNav(['home', 'calendar', 'lists'], R, D), D);
  assert.deepEqual(normalizeNav(['home', 'fun', 'money', 'lists'], R, D), ['home', 'fun', 'money', 'brain']);
  assert.deepEqual(normalizeNav(['brain', 'calendar', 'home'], R, D), ['calendar', 'home', 'brain']);
  assert.deepEqual(normalizeNav([], R, D), ['home', 'calendar', 'brain']);
  for (const saved of [null, [], ['fun'], ['a', 'b'], R, ['money', 'chores', 'fun', 'lists'], ['brain', 'brain']]) {
    const bar = normalizeNav(saved, R, D);
    assert.ok(bar.includes('home'));
    assert.equal(bar.at(-1), 'brain');
    assert.equal(bar.filter(k => k === 'brain').length, 1);
    assert.ok(bar.length >= 3 && bar.length <= 4);
  }
});
test('Menu Bar: neither required tab can be removed', () => {
  for (const key of ['home', 'brain']) {
    assert.equal(canTurnOff(D, key), false);
    const result = toggleNav(D, key, false);
    assert.equal(result.refused, true);
    assert.deepEqual(result.bar, D);
  }
});
test('Menu Bar: optional sections remain editable without displacing Brain Dump', () => {
  const removed = toggleNav(D, 'lists', false);
  assert.deepEqual(removed.bar, ['home', 'calendar', 'brain']);
  assert.equal(toggleNav(removed.bar, 'calendar', false).refused, true);
  assert.deepEqual(toggleNav(removed.bar, 'fun', true).bar, ['home', 'calendar', 'fun', 'brain']);
  const added = toggleNav(D, 'fun', true);
  assert.deepEqual(added.bar, ['home', 'calendar', 'fun', 'brain']);
  assert.equal(added.moved, 'lists');
});
