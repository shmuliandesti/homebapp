import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { quickAddItems, QA_BY_ROUTE } from '../public/js/quickadd.js';
import * as fun from '../public/js/fun.js';

const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));

test('settings: only behind the gear, top right (Esti, Nov 8 11:30)', () => {
  // not in the More menu, not in the Menu Bar sections, not a quick-add bubble
  const more = app.slice(app.indexOf('<div class="more-menu"'), app.indexOf('<div class="more-menu"') + 600);
  assert.ok(!/settings/i.test(more), 'More has no Settings entry');
  assert.ok(!/\['settings',/.test(app.slice(app.indexOf('const ROUTES'), app.indexOf('const ROUTES') + 800)), 'Settings is not a Menu Bar section');
  assert.ok(!Object.keys(QA_BY_ROUTE).includes('settings'));
  assert.ok(!quickAddItems({ features: ['settings'] }).length);
  // the gear sits in the one top bar every page renders (rerender's shell), and in the Plan Your Week header
  const shell = app.slice(app.indexOf('function rerender()'), app.indexOf('function updateSync()'));
  assert.match(shell, /<header class="topbar">[\s\S]*href="#\/settings"[^>]*aria-label="Settings"/);
  assert.ok(!/\$\{[^}]*\?\s*`<a class="icon-btn" href="#\/settings"/.test(shell), 'the gear is not conditional');
  assert.match(app, /class="icon-btn wp-gear" href="#\/settings" data-wp="gear"/);
  assert.match(app, /a === 'gear'\) \{ d\.close\(\)/);
});

test('settings: the page renders for members with an age, so More opens from it (bug: funAgeLabel)', () => {
  assert.ok(!/\bfunAgeLabel\(/.test(app), 'no call to the undefined funAgeLabel');
  assert.match(app, /fun\.ageLabel\(fun\.ageYears\(m\)\)/);
  assert.equal(typeof fun.ageLabel, 'function');
  assert.equal(typeof fun.ageLabel(7), 'string');
});
