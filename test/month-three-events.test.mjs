import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const calview = plainSource(fs.readFileSync(new URL('../public/js/calview.js', import.meta.url), 'utf8'));

// The phone Month rules live in the media block that also carries the day-box height.
const calRule = css.indexOf('.cal-full-grid .cal-month-day { height:');
const mobileStart = css.lastIndexOf('@media(max-width:699px)', calRule);
const mobile = css.slice(mobileStart);
const desktop = css.slice(0, mobileStart);

// Every rule here sits on its own line, so match the whole line: ".cal-date {" must not land
// inside ".cal-month-day.other .cal-date {".
const block = (sel, hay) => {
  const line = hay.split('\n').find((l) => l.trim().startsWith(sel));
  assert.ok(line, sel + ' is styled');
  return line;
};
const rem = (text, prop) => {
  const m = new RegExp(prop + ':\\s*([0-9.]+)rem').exec(text);
  assert.ok(m, prop + ' is missing from ' + text.trim().slice(0, 60));
  return Number(m[1]);
};

test('the slim color bars and the day panel are gone', () => {
  assert.ok(!calview.includes('MONTH_BARS'), 'the phone bar limit is removed');
  assert.ok(!app.includes('cal-day-bars'), 'no bar stack in the markup');
  assert.ok(!app.includes('cal-day-panel'), 'no day panel in the markup');
  assert.ok(!css.includes('.cal-bar'), 'no bar styling left');
});

test('every screen shows three events per day, the rest behind "+N more"', () => {
  assert.ok(calview.includes('export const MONTH_MAX = 3;'), 'three events per day box');
  assert.ok(app.includes("${shown.map(monthCellHtml).join('')}"), 'the cell renders the day\'s first three items');
  assert.ok(app.includes('cv.monthSlice(items)'), 'the cell uses the shared per-day limit');
  assert.ok(!app.includes('cv.monthBars'), 'the bar helper is no longer used');
});

test('phones show those three in smaller text and keep "+N more"', () => {
  const day = block('.cal-full-grid .cal-month-day {', mobile);
  assert.ok(day.includes('height: auto'), 'the day box grows instead of clipping');
  assert.ok(!mobile.includes('.cal-full-grid .cal-day-entries { display: none'), 'phones keep the full-title entries');
  const entry = block('.cal-full-grid .cal-entry {', mobile);
  assert.ok(rem(entry, 'font-size') < 0.72, 'phone entry text is smaller than the desktop .72rem');
  assert.ok(block('.cal-full-grid .cal-entry .lic {', mobile).includes('display: none'), 'phones drop the tiny icons');
  assert.ok(!/display: none/.test(block('.cal-full-grid .cal-more {', mobile)), 'phones keep "+N more"');
});

test('desktop keeps "+N more" and its larger text', () => {
  assert.ok(!/\.cal-full-grid \.cal-more \{[^}]*display: none/.test(desktop), 'desktop keeps "+N more" visible');
  assert.ok(/\.cal-entry \{[^}]*font-size: \.72rem/.test(desktop), 'desktop keeps its larger entry text');
});
