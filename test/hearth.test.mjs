import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MORE_GROUPS, groupedMore, simpleWho, eventFor } from '../public/js/hearth.js';

const app = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
const routes = [...app.slice(app.indexOf('const ROUTES = '), app.indexOf('\n', app.indexOf('const ROUTES = '))).matchAll(/\['([a-z]+)',/g)].map((m) => m[1]);

test('Warm Hearth keeps every feature: each section is on the More screen exactly once', () => {
  assert.ok(routes.length >= 9 && routes.includes('home'));
  const listed = groupedMore(routes).flatMap(([, ks]) => ks);
  assert.deepEqual([...listed].sort(), routes.filter((k) => k !== 'home').sort());
  assert.equal(new Set(listed).size, listed.length);
  assert.deepEqual(groupedMore(routes).map(([g]) => g), MORE_GROUPS.map(([g]) => g));
});

test('More: a section that is in no group still shows up', () => {
  const g = groupedMore(['home', 'calendar', 'brandnew']);
  assert.deepEqual(g, [['Plan', ['calendar']], ['More', ['brandnew']]]);
});

test('Home: every section has a tile, and the folded cards are still there', () => {
  const home = app.slice(app.indexOf('function viewHomeCrisp()'), app.indexOf('function viewHomeSimple('));
  assert.match(home, /ROUTES\.filter\(\(\[k\]\) => k !== 'home'\)\.map\(/);
  assert.match(home, /cards\.slice\(0, nTop\)/); assert.match(home, /cards\.slice\(nTop\)\.join\(''\)\}\$\{hcPlanCard\(\)\}/);
});

test('Simple view: off unless chosen; a removed person falls back to everyone', () => {
  assert.equal(simpleWho(null, ['a']), '');
  assert.equal(simpleWho('', ['a']), '');
  assert.equal(simpleWho('family', ['a']), 'family');
  assert.equal(simpleWho('a', ['a', 'b']), 'a');
  assert.equal(simpleWho('gone', ['a', 'b']), 'family');
});

test('Simple view: a person sees their own events and everyone’s, not other people’s', () => {
  assert.equal(eventFor({ who: ['a'] }, 'a'), true);
  assert.equal(eventFor({ who: ['b'] }, 'a'), false);
  assert.equal(eventFor({ who: ['family'] }, 'a'), true);
  assert.equal(eventFor({ who: [] }, 'a'), true);
  assert.equal(eventFor({}, 'a'), true);
  assert.equal(eventFor({ who: ['b'] }, 'family'), true);
});
