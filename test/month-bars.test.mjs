import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MONTH_BARS, monthBars } from '../public/js/calview.js';

const app = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');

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
const px = (text, prop) => {
  const m = new RegExp(prop + ':\\s*([0-9.]+)px').exec(text);
  assert.ok(m, prop + ' is missing from ' + text.trim().slice(0, 60));
  return Number(m[1]);
};

test('phone month grid keeps its own, larger entry limit', () => {
  assert.equal(MONTH_BARS, 5);
  assert.deepEqual(monthBars([]), { shown: [], more: 0 });
  assert.deepEqual(monthBars([1, 2, 3, 4, 5]), { shown: [1, 2, 3, 4, 5], more: 0 });
  assert.deepEqual(monthBars([1, 2, 3, 4, 5, 6, 7]), { shown: [1, 2, 3, 4, 5], more: 2 });
});

test('the day box carries both forms and the panel follows the tapped day', () => {
  assert.ok(app.includes('<div class="cal-day-entries">'), 'desktop grid keeps full titles');
  assert.ok(app.includes('<div class="cal-day-bars">'), 'phone grid gets the slim bar stack');
  assert.ok(app.includes('cv.monthBars(items)'), 'the bar stack uses the phone limit');
  assert.ok(app.includes('class="cal-day-panel"'), 'the tapped day has a details panel under the grid');
  assert.ok(app.includes('calDayPanel(sel, occ, jl)'), 'the panel shows the day the family tapped');
});

test('phones show bars and the panel; desktop keeps titles and no panel', () => {
  assert.ok(block('.cal-full-grid .cal-day-entries {', mobile).includes('display: none'), 'phones hide the full-title entries');
  assert.ok(block('.cal-day-bars {', mobile).includes('display: flex'), 'phones show the bar stack');
  assert.ok(block('.cal-day-panel {', mobile).includes('display: block'), 'phones show the day panel');
  assert.ok(/font-size: \.85rem/.test(block('.cal-day-panel .cal-day-detail .cal-entry {', mobile)), 'panel text is smaller');
  assert.ok(block('.cal-day-bars {', desktop).includes('display: none'), 'desktop keeps the bars hidden');
  assert.ok(block('.cal-day-panel {', desktop).includes('display: none'), 'desktop keeps the panel hidden');
});

test('the bar stack, the date and "+N more" all fit inside the phone day box', () => {
  const day = block('.cal-full-grid .cal-month-day {', mobile);
  const bars = block('.cal-day-bars {', mobile);
  const more = block('.cal-full-grid .cal-more {', mobile);
  const date = block('.cal-date {', desktop);
  const bar = block('.cal-bar {', desktop);
  const need = px(date, 'height') + px(date, 'margin-bottom')
    + MONTH_BARS * px(bar, 'height') + (MONTH_BARS - 1) * px(bars, 'gap')
    + px(more, 'min-height') + px(more, 'margin-top');
  assert.ok(need <= px(day, 'height') - px(day, 'padding') * 2,
    `${need}px of content needs a taller day box than ${px(day, 'height')}px`);
});
