import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { monthSlice, moreLabel, weekOrder, weekLabel, MONTH_MAX, softHyphenate } from '../public/js/calview.js';

const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');

test('month A: up to 3 per day, the rest become a "+N more"', () => {
  assert.equal(MONTH_MAX, 3);
  assert.deepEqual(monthSlice([]), { shown: [], more: 0 });
  assert.deepEqual(monthSlice(['a', 'b']), { shown: ['a', 'b'], more: 0 });
  assert.deepEqual(monthSlice(['a', 'b', 'c', 'd']), { shown: ['a', 'b', 'c'], more: 1 });
  assert.equal(moreLabel(2), '+2 more'); assert.equal(moreLabel(0), '');
});

test('week A: all-day first, then by time; label is "Sun 8"', () => {
  const evs = [{ t: 'c', start: '15:00' }, { t: 'a', allDay: true }, { t: 'b', start: '08:00' }, { t: 'd', start: '08:00' }];
  assert.deepEqual(weekOrder(evs).map((e) => e.t), ['a', 'b', 'd', 'c']);
  assert.equal(weekLabel('Sun', 8), 'Sun 8');
});

test('calendar week/month markup: day rows, Free, wrapped titles, never "…"', () => {
  assert.ok(app.includes('class="wk-day'), 'week renders one row per day');
  assert.ok(app.includes('<span class="wk-free">Free</span>'), 'empty days say Free');
  assert.ok(/data-act="new-event" data-day="\$\{day\}"/.test(app), 'tapping a day row adds an event for that day');
  assert.ok(app.includes('cv.monthSlice(items)'), 'month uses the 3-per-day rule');
  for (const sel of ['.wk-title', '.month .m-title', '.month .more']) {
    const rule = css.split(sel + ' {').slice(1).map((r) => r.split('}')[0]).join(' ');
    assert.ok(rule.length, sel + ' is styled');
    assert.ok(!/text-overflow:\s*ellipsis/.test(rule), sel + ' never uses …');
  }
  assert.ok(/\.wk-title \{[^}]*white-space: normal/.test(css), 'week titles wrap');
  assert.ok(/\.month \.m-title \{[^}]*max-height: 2\.4em/.test(css), 'month titles wrap onto up to 2 lines');
  assert.ok(/\.month \.more \{[^}]*color: var\(--brand\)/.test(css), '+N more is rose');
});

test('month titles never split mid-word: soft hyphens at syllables, CSS word-break normal', () => {
  const show = (s) => softHyphenate(s).replace(/\u00AD/g, '-');
  assert.equal(show('Pediatrician appointment'), 'Pedia-tri-cian appoint-ment');
  assert.equal(show('Grandma visiting'), 'Grand-ma visi-ting');
  assert.equal(show('Chanukah: 1 Candle'), 'Cha-nu-kah: 1 Can-dle');
  assert.equal(softHyphenate('Swim'), 'Swim'); // short words untouched
  assert.equal(softHyphenate('Pediatrician').replace(/\u00AD/g, ''), 'Pediatrician'); // text itself unchanged
  assert.ok(app.includes('${esc(cv.softHyphenate(o.title))}'));
  assert.match(css, /\.month \.m-title \{ word-break: normal; overflow-wrap: normal;[^}]*hyphens: auto/);
});

test('month today: highlight only on the date number, no ring under the chips', () => {
  const last = css.slice(css.lastIndexOf('.month .cell.today, .month .cell.today:hover'));
  assert.match(last, /^\.month \.cell\.today, \.month \.cell\.today:hover \{ border-color: transparent; box-shadow: none; \}/);
  assert.match(last, /\.month \.cell\.today \.num \{[^}]*background: var\(--brand\)/);
  assert.ok(!/\.month \.cell\.today \.num \{[^}]*(padding: \d|margin-bottom|height)/.test(last.replace(/padding: 0 \d+px/g, '')), 'number keeps its line box, so chips start where they do on other days');
});
