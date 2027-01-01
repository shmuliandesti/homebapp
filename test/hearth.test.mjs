import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MORE_GROUPS, groupedMore, simpleWho, eventFor, HOME_SHORTCUTS, mealTabForCard } from '../public/js/hearth.js';

const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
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

test('Daily essentials open the existing tools without duplicating grocery or rewards records', () => {
  assert.deepEqual(HOME_SHORTCUTS.map(([k]) => k), ['calendar', 'chores', 'grocery', 'meals', 'lists', 'rewards']);
  assert.equal(HOME_SHORTCUTS.find(([k]) => k === 'grocery')[3], 'lists');
  assert.equal(HOME_SHORTCUTS.find(([k]) => k === 'rewards')[3], 'chores');
});

test('Home leftover, dinner and planner cards open the weekly menu', () => {
  assert.equal(mealTabForCard('leftovers'), 'week');
  assert.equal(mealTabForCard('meals'), 'week');
});

test('final boards: setup ZIP, and relocated Home and Money features stay wired', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = plainSource(await readFile(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  // The ZIP typed at setup is the same family ZIP that Settings edits.
  assert.ok(app.includes("const zip = String(f.get('zip') || '').trim(); if (zip) doc.family.zip = zip;"));
  // Features the boards do not show stay reachable: Add, sorting chores, My budgets.
  // "See all" is gone from Home on purpose (Esti, Dec 22): the Home page always shows the full view.
  assert.ok(!app.includes('data-act="home-more"'), 'Home has no See all toggle');
  assert.ok(app.includes('<b>Add to Home Base</b>'));
  assert.ok(app.includes('data-act="task-view"') && app.includes('<summary>My budgets</summary>${budgetsCard()}'));
});
