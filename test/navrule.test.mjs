import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNav, toggleNav, canTurnOff, NAV_MIN, NAV_MAX, NAV_HINT } from '../public/js/navrule.js';

const R = ['home', 'calendar', 'lists', 'meals', 'chores', 'money', 'holidays', 'fun'];
const D = ['home', 'calendar', 'meals', 'lists'];

test('Menu Bar: limits and hint', () => {
  assert.equal(NAV_MIN, 3); assert.equal(NAV_MAX, 4);
  assert.equal(NAV_HINT, 'Keep at least 3 (Home is always on)');
});
test('Menu Bar: nothing saved → defaults; valid saves are kept as they are', () => {
  assert.deepEqual(normalizeNav(null, R, D), D);
  assert.deepEqual(normalizeNav('junk', R, D), D);
  assert.deepEqual(normalizeNav(['home', 'fun', 'money'], R, D), ['home', 'fun', 'money']);
  assert.deepEqual(normalizeNav(['chores', 'home', 'fun', 'money'], R, D), ['chores', 'home', 'fun', 'money']);
});
test('Menu Bar migration: missing Home is added first, short bars fill to 3 from the defaults, picks kept', () => {
  assert.deepEqual(normalizeNav(['fun'], R, D), ['home', 'fun', 'calendar']);
  assert.deepEqual(normalizeNav([], R, D), ['home', 'calendar', 'meals']);
  assert.deepEqual(normalizeNav(['money', 'fun'], R, D), ['home', 'money', 'fun']);
  assert.deepEqual(normalizeNav(['home'], R, D), ['home', 'calendar', 'meals']);
  assert.deepEqual(normalizeNav(['calendar', 'home'], R, D), ['calendar', 'home', 'meals']);
  assert.deepEqual(normalizeNav(['fun', 'fun', 'nope', 'money'], R, D), ['home', 'fun', 'money']);
  // A full bar without Home: Home goes first and the bar stays at the maximum of 4 (the last pick moves to More).
  assert.deepEqual(normalizeNav(['calendar', 'meals', 'lists', 'chores'], R, D), ['home', 'calendar', 'meals', 'lists']);
  for (const s of [null, [], ['fun'], ['a', 'b'], R, ['money', 'chores', 'fun', 'lists']]) {
    const v = normalizeNav(s, R, D);
    assert.ok(v.includes('home') && v.length >= 3 && v.length <= 4, JSON.stringify(v));
  }
});
test('Menu Bar: Home can never be switched off', () => {
  for (const bar of [D, ['home', 'fun', 'money']]) {
    assert.equal(canTurnOff(bar, 'home'), false);
    const r = toggleNav(bar, 'home', false); assert.equal(r.refused, true); assert.deepEqual(r.bar, bar);
  }
});
test('Menu Bar: can go down to 3, never below', () => {
  let r = toggleNav(D, 'lists', false); assert.deepEqual(r.bar, ['home', 'calendar', 'meals']); assert.equal(r.refused, false);
  assert.equal(canTurnOff(r.bar, 'calendar'), false);
  const r2 = toggleNav(r.bar, 'calendar', false); assert.equal(r2.refused, true); assert.deepEqual(r2.bar, ['home', 'calendar', 'meals']);
});
test('Menu Bar: switching on adds up to 4, then the last pick (never Home) moves to More', () => {
  let r = toggleNav(['home', 'fun', 'money'], 'lists', true); assert.deepEqual(r.bar, ['home', 'fun', 'money', 'lists']); assert.equal(r.moved, null);
  r = toggleNav(D, 'fun', true); assert.deepEqual(r.bar, ['home', 'calendar', 'meals', 'fun']); assert.equal(r.moved, 'lists');
  r = toggleNav(['calendar', 'meals', 'lists', 'home'], 'fun', true); assert.equal(r.moved, 'lists'); assert.ok(r.bar.includes('home'));
  r = toggleNav(['calendar', 'meals', 'home', 'lists'].slice(0, 4), 'fun', true); assert.ok(r.bar.includes('home')); assert.equal(r.bar.length, 4);
  r = toggleNav(['lists', 'calendar', 'meals', 'home'], 'fun', true); assert.equal(r.moved, 'meals'); assert.deepEqual(r.bar, ['lists', 'calendar', 'home', 'fun']);
});
test('Menu Bar: app.js and the Settings page use the rule', async () => {
  const fs = await import('node:fs');
  const app = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("from './navrule.js'"));
  assert.ok(app.includes('normalizeNav(') && app.includes('toggleNav(') && app.includes('NAV_HINT'));
  assert.ok(!/bar\.length <= 1/.test(app), 'old 1-minimum rule is gone');
});
