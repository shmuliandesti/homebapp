import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as hc from '../public/js/homecompact.js';
import { HOME_CARDS } from '../public/js/cardnav.js';

test('compact Home: on for everyone (approved), whatever a preview device stored', async () => {
  assert.equal(hc.compactOn(null, true), true); assert.equal(hc.compactOn('off', true), true); assert.equal(hc.compactOn('on', true), true);
  assert.equal(hc.compactOn(null, false), false);
  const fs = await import('node:fs');
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  assert.match(app, /hc\.compactOn\(localStorage\.getItem\(hc\.FLAG_KEY\), true\)/);
  const v = JSON.parse(fs.readFileSync(new URL('../public/version.json', import.meta.url), 'utf8'));
  assert.ok(app.includes(`const APP_BUILD = '${v.build}'`), 'version.json matches the build in app.js');
});
test('compact Home: next event + how many more today', () => {
  const evs = [{ title: 'Dentist', start: '15:30', end: '16:00' }, { title: 'Swim', start: '09:00', end: '10:00' }, { title: 'Pizza night', start: '18:00' }, { title: 'Trash day', allDay: true }];
  const r = hc.nextEvent(evs, 12 * 60);
  assert.equal(r.next.title, 'Dentist'); assert.equal(r.more, 3); assert.equal(r.startsIn, 210);
  assert.equal(hc.nextEvent(evs, 15 * 60 + 40).next.title, 'Dentist'); // still on
  assert.equal(hc.nextEvent(evs, 23 * 60).next.title, 'Trash day');
  assert.equal(hc.nextEvent([], 600).next, null);
});
test('compact Home: budget share from budgets, else YNAB', () => {
  const rows = [{ b: { category: 'Groceries', amount: 800 }, spent: 600, level: '' }, { b: { category: 'Dining', amount: 200 }, spent: 250, level: 'over' }];
  assert.deepEqual(hc.budgetShare(rows, null), { pct: 85, over: ['Dining'] });
  assert.deepEqual(hc.budgetShare([], { budgeted: 4000000, activity: -2720000 }), { pct: 68, over: [] });
  assert.equal(hc.budgetShare([], null), null);
});
test('compact Home: one-line alerts only for what is urgent', () => {
  assert.equal(hc.alertsLine({ soon: { title: 'Dentist', in: 25 } }), '⏰ Dentist in 25 minutes');
  assert.equal(hc.alertsLine({ soon: { title: 'Dentist', in: 90 } }), '');
  assert.equal(hc.alertsLine({ over: ['Dining'], leftovers: ['Rice', 'Soup', 'Kugel'] }), '🔴 Dining over budget · 🥡 Use today: Rice, Soup…');
  assert.equal(hc.alertsLine(), '');
});
test('compact Home: helpers', () => {
  assert.equal(hc.daysAway(0), 'today'); assert.equal(hc.daysAway(1), 'tomorrow'); assert.equal(hc.daysAway(12), 'in 12 days');
  assert.equal(hc.wxEmoji(0), '☀️'); assert.equal(hc.wxEmoji(61), '🌧️'); assert.equal(hc.wxEmoji(73), '❄️'); assert.equal(hc.wxEmoji(3), '☁️');
  for (const k of ['today', 'meals', 'list', 'chores', 'money', 'dates', 'holiday', 'fun']) assert.ok(HOME_CARDS[k], k);
});

test('compact Home chores: initial, safe color, and order (Esti picked "A")', () => {
  assert.equal(hc.firstInitial('miri'), 'M'); assert.equal(hc.firstInitial('  Avi Cohen'), 'A'); assert.equal(hc.firstInitial(''), ''); assert.equal(hc.firstInitial(null), '');
  assert.equal(hc.firstInitial('élan'), 'É');
  assert.equal(hc.safeColor('#F4B3C2'), '#F4B3C2'); assert.equal(hc.safeColor('rgb(1, 2, 3)'), 'rgb(1, 2, 3)');
  assert.equal(hc.safeColor('red;background:url(x)'), ''); assert.equal(hc.safeColor('"><script>'), ''); assert.equal(hc.safeColor(undefined), '');
  const r = (id, done) => ({ c: { id }, done });
  const rows = [r('a', true), r('b', false), r('c', true), r('d', false)];
  assert.deepEqual(hc.choreOrder(rows).map((x) => x.c.id), ['b', 'd', 'a', 'c']);
  assert.deepEqual(hc.choreOrder(rows, new Set(['a'])).map((x) => x.c.id), ['a', 'b', 'd', 'c'], 'a chore checked on Home keeps its place');
});
test('compact Home chores tile: check circle toggles in place, never the first name', async () => {
  const fs = await import('node:fs');
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const fn = app.slice(app.indexOf('function hcChoreRow'), app.indexOf('const hcShort'));
  assert.match(fn, /class="hc-check[^"]*" data-act="toggle-chore" data-from="home"/, 'the circle reuses the toggle-chore action');
  assert.match(fn, /aria-label="\$\{esc\(aria\)\}"/); assert.match(fn, /Mark \$\{c\.title\}/);
  assert.ok(!/esc\(k\.name\)/.test(fn), 'the visible row never prints the member name');
  assert.match(app, /hcTile\('chores', 'star', 'Chores', choreRows\.slice\(0, HC_MAX\)/);
  const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.hc-check \{[^}]*width: 36px; height: 36px/, 'tap target at least 36px');
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.hc-check\.pop/);
  assert.ok(!/\.hc-ct \{[^}]*(ellipsis|nowrap|line-clamp)/.test(css), 'titles wrap, never truncate');
});
test('compact Home chores: initial badge on the check circle (Esti picked "3", 2026-11-08)', async () => {
  const fs = await import('node:fs');
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const fn = app.slice(app.indexOf('function hcChoreRow'), app.indexOf('const hcShort'));
  assert.match(fn, /<span class="hc-ring" aria-hidden="true">\$\{done \? '✓' : ''\}<\/span>/, 'empty circle, white ✓ when done, no letter inside');
  assert.match(fn, /\$\{col && ini \? `<b class="hc-badge" aria-hidden="true">\$\{esc\(ini\)\}<\/b>` : ''\}<\/button>/, 'badge inside the 36px button, in both states, none when unassigned');
  assert.ok(!/<\/button>[\s\S]*hc-badge/.test(fn), 'no initial after the circle');
  assert.ok(!/hc-ini/.test(fn), 'no letter inside the ring');
  const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.hc-check \{ position: relative;/, 'badge anchors to the circle button');
  assert.match(css, /\.hc-badge \{[^}]*position: absolute; inset-inline-end: 2px; bottom: 2px;[^}]*width: 14px; height: 14px;[^}]*border: 1\.5px solid var\(--card\); background: var\(--who-deep\); color: var\(--on-color\);[^}]*font-weight: 900/, 'small solid badge, white ring, bold white initial on the deeper shade');
  assert.match(css, /--who-deep: color-mix\(in srgb, var\(--who\) 35%, var\(--ink\)\)/, 'deeper shade so white text reads even on pale yellow');
  assert.match(css, /\.hc-chore\.done \.hc-ring \{[^}]*background: var\(--who-ink\)/, 'done fills the circle');
  assert.match(css, /\.hc-ring \{[^}]*color: var\(--on-color\)/, 'white ✓ on the fill');
  assert.match(css, /\.hc-chore\.nobody \{ --who-ink: var\(--muted\)/, 'unassigned: muted circle');
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.hc-check\.pop \.hc-ring, \.hc-check\.pop \.hc-badge \{ animation: none/);
});
