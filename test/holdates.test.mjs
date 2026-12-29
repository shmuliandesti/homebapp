import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import * as hol from '../public/js/holidays.js';
import { copyHoliday, scaleIng } from '../public/js/extras.js';
import { mealListGroups } from '../public/js/meals.js';

test('holiday dates: picked dates → one day each, in date order', () => {
  const h = { id: 'h1', name: 'Pesach', ...hol.datesFields(['2027-04-29', '2027-04-22', '2027-04-23', '2027-04-28', '2027-04-22', 'junk']) };
  assert.deepEqual(h.dates, ['2027-04-22', '2027-04-23', '2027-04-28', '2027-04-29']);
  assert.equal(h.start, '2027-04-22'); assert.equal(h.days, 8); // span kept for older app copies
  assert.deepEqual(hol.holidayDays(h), ['2027-04-22', '2027-04-23', '2027-04-28', '2027-04-29']);
  assert.equal(hol.isContiguous(h.dates), false); assert.equal(hol.isContiguous(['2026-12-31', '2027-01-01']), true);
  assert.equal(hol.datesFields([]), null);
});
test('holiday dates: tap toggles, range adds every day between (either direction)', () => {
  let d = hol.toggleDate([], '2026-11-26'); d = hol.toggleDate(d, '2026-11-28'); assert.deepEqual(d, ['2026-11-26', '2026-11-28']);
  d = hol.toggleDate(d, '2026-11-26'); assert.deepEqual(d, ['2026-11-28']);
  assert.deepEqual(hol.addRange(['2026-11-20'], '2026-11-30', '2026-11-27'), ['2026-11-20', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']);
  assert.deepEqual(hol.dateRange('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.ok(hol.normalizeDates(hol.dateRange('2026-01-01', '2026-03-01')).length <= hol.MAX_HOLIDAY_DAYS);
});
test('holiday dates: older holidays migrate with their days unchanged', () => {
  const old = { id: 'h1', name: 'Thanksgiving', start: '2026-11-26', days: 3, adults: 6, children: 2 };
  assert.deepEqual(hol.holidayDays(old), ['2026-11-26', '2026-11-27', '2026-11-28']);
  const m = hol.migrateHoliday(old);
  assert.deepEqual(m.dates, ['2026-11-26', '2026-11-27', '2026-11-28']); assert.equal(m.adults, 6); assert.equal(m.start, '2026-11-26'); assert.equal(m.days, 3);
  assert.deepEqual({ ...old, ...hol.datesFields(m.dates) }.days, 3);
  assert.deepEqual(hol.holidayDays({ id: 'x', dates: [], start: '2026-11-26', days: 1 }), ['2026-11-26']);
});
test('holiday dates: editing adds/removes days; removing a day with meals is flagged for a confirm', () => {
  const h = { id: 'h1', dates: ['2026-11-26', '2026-11-27', '2026-11-28'], start: '2026-11-26', days: 3 };
  const plans = [{ id: 'a', holidayId: 'h1', date: '2026-11-26' }, { id: 'b', holidayId: 'h1', date: '2026-11-27' }, { id: 'c', holidayId: 'h1', date: '2026-11-27' }, { id: 'd', holidayId: 'h2', date: '2026-11-28' }, { id: 'e', holidayId: 'h1', date: '2026-11-28', deleted: true }];
  assert.deepEqual(hol.datesDiff(h.dates, ['2026-11-26', '2026-11-29']), { added: ['2026-11-29'], removed: ['2026-11-27', '2026-11-28'] });
  assert.deepEqual(hol.removedWithMeals(plans, h, ['2026-11-26', '2026-11-29']), [{ date: '2026-11-27', meals: 2 }]);
  assert.deepEqual(hol.removedWithMeals(plans, h, ['2026-11-26', '2026-11-27']), []);
  assert.deepEqual(hol.mealsOutside(plans, { ...h, dates: ['2026-11-26'] }).map((p) => p.id), ['b', 'c']);
});
test('per-meal guests: a meal\'s own count, or blank (no holiday-wide or household default)', () => {
  assert.deepEqual(hol.mealCounts({ guests: 12 }), { adults: 12, kids: null });
  assert.deepEqual(hol.mealCounts({ guests: 0 }), { adults: null, kids: null });
  assert.equal(hol.mealCounts({ guests: 500 }).adults, hol.MAX_MEAL_GUESTS);
});
test('per-meal guests: − / + from blank, and typed counts', () => {
  assert.equal(hol.stepGuests(null, 1), 1); assert.equal(hol.stepGuests(null, -1), null);
  assert.equal(hol.stepGuests(1, -1), null); assert.equal(hol.stepGuests(12, 1), 13); assert.equal(hol.stepGuests(hol.MAX_MEAL_GUESTS, 1), hol.MAX_MEAL_GUESTS);
  assert.equal(hol.parseGuests('12'), 12); assert.equal(hol.parseGuests(''), null); assert.equal(hol.parseGuests('abc'), null); assert.equal(hol.parseGuests('0'), null); assert.equal(hol.parseGuests(' 7 '), 7);
});
test('guest counts are display-only: Add to list uses each recipe exactly as written', () => {
  const brisket = { name: 'Brisket', serves: 6, ingredients: ['3 lb brisket', '2 onions'] };
  const kugel = { name: 'Kugel', serves: 8, ingredients: ['2 lb potatoes', '6 eggs', '2 onions'] };
  const without = mealListGroups([brisket, kugel]);
  assert.deepEqual(without, [{ title: 'Brisket', items: ['3 lb brisket', '2 onions'] }, { title: 'Kugel', items: ['2 lb potatoes', '6 eggs', '2 onions'] }]);
  // the same meal with counts set gives the same list: nothing reads the counts
  const plan = { slot: 'hol:h1:0', mealIds: ['b', 'k'] };
  for (const counted of [hol.withCount(hol.withCount(plan, 'adults', 4), 'kids', 2), { ...plan, guests: 12 }, { ...plan, adults: 199, kids: 199 }]) {
    assert.ok(hol.mealCounts(counted).adults);
    assert.deepEqual(mealListGroups([brisket, kugel]), without);
  }
  assert.deepEqual(mealListGroups([brisket]), [{ title: 'Brisket', items: ['3 lb brisket', '2 onions'] }]);
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  assert.ok(!app.includes('function mealScaled') && !app.includes('for 👥') && !/mealServings|mealScale|scaleFactor|guestServings|KID_PORTION|guestLine/.test(app));
  const toList = app.slice(app.indexOf("'meal-to-grocery'"), app.indexOf("'view-recipe'"));
  assert.ok(!/mealCounts|guests|adults|kids|children/.test(toList));
  assert.equal(typeof hol.mealScale, 'undefined'); assert.equal(typeof hol.mealServings, 'undefined');
});
test('holiday meals: older holiday meals with no count read as blank, nothing rewritten', () => {
  const plan = { id: '2026-11-26|hol:h1:0', date: '2026-11-26', slot: 'hol:h1:0', holidayId: 'h1', mealIds: ['m1'] };
  assert.deepEqual(hol.mealCounts(plan), { adults: null, kids: null });
  assert.deepEqual(Object.keys(plan), ['id', 'date', 'slot', 'holidayId', 'mealIds']);
});
test('copying a holiday moves its picked dates together', () => {
  const h = { id: 'h1', name: 'Pesach', dates: ['2026-04-02', '2026-04-03', '2026-04-08'], start: '2026-04-02', days: 7, hebcal: 'pesach' };
  const plans = [{ id: '2026-04-03|hol:h1:0', date: '2026-04-03', slot: 'hol:h1:0', holidayId: 'h1', guests: 14 }];
  const c = copyHoliday(h, plans, [], { id: 'h2', name: 'Pesach 2027', start: '2027-04-22' });
  assert.deepEqual(c.holiday.dates, ['2027-04-22', '2027-04-23', '2027-04-28']); assert.equal(c.plans[0].date, '2027-04-23'); assert.equal(c.plans[0].guests, 14);
});
test('Hebcal prefill: a holiday name → its run of dates', () => {
  const items = [
    { date: '2027-04-21', title: 'Erev Pesach', category: 'holiday' }, ...[22, 23, 24, 25, 26, 27, 28, 29].map((d, i) => ({ date: `2027-04-${d}`, title: `Pesach ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][i]}`, category: 'holiday' })),
    { date: '2027-05-21', title: 'Pesach Sheni', category: 'holiday' },
    { date: '2027-10-02', title: 'Rosh Hashana 5788', category: 'holiday' }, { date: '2027-10-03', title: 'Rosh Hashana II', category: 'holiday' }, { date: '2027-09-03', title: 'Rosh Hashana LaBehemot', category: 'holiday' },
    { date: '2026-12-04', title: 'Chanukah: 1 Candle', category: 'holiday' }, { date: '2026-12-05', title: 'Chanukah: 2 Candles', category: 'holiday' },
  ];
  assert.equal(hol.hebcalHolidayDates(items, 'Pesach', '2026-11-08').length, 8);
  assert.equal(hol.hebcalHolidayDates(items, 'Passover 2027', '2026-11-08')[0], '2027-04-22');
  assert.deepEqual(hol.hebcalHolidayDates(items, 'rosh hashanah', '2026-11-08'), ['2027-10-02', '2027-10-03']);
  assert.deepEqual(hol.hebcalHolidayDates(items, 'Chanukah', '2026-11-08'), ['2026-12-05']);
  assert.deepEqual(hol.hebcalHolidayDates(items, 'Thanksgiving'), []);
  assert.equal(hol.hebcalKey('Sukkos'), 'sukkot'); assert.equal(hol.hebcalKey('Shavuos'), 'shavuot'); assert.equal(hol.hebcalKey('Birthday'), null);
});

test('guest counts live only on holiday meals (not the planner or leftovers)', async () => {
  const fs = await import('node:fs');
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const slotFn = app.slice(app.indexOf('function mealSlotHtml'), app.indexOf('\n}\n', app.indexOf('function mealSlotHtml')));
  const loFn = app.slice(app.indexOf('function leftoversCard'), app.indexOf('\n}\n', app.indexOf('function leftoversCard')));
  assert.ok(!slotFn.includes('guestStepper') && !loFn.includes('guestStepper'));
  assert.ok(app.includes("guestStepper('meal-guests'"));
});

test('holiday meal Adults / Kids: an old single count migrates to adults; nothing lost', () => {
  assert.deepEqual(hol.mealCounts({ guests: 7 }), { adults: 7, kids: null });
  assert.deepEqual(hol.mealCounts({}), { adults: null, kids: null });
  assert.deepEqual(hol.mealCounts(null), { adults: null, kids: null });
  assert.deepEqual(hol.mealCounts({ guests: 9, adults: 4, kids: 2 }), { adults: 4, kids: 2 }); // new counts win
  assert.deepEqual(hol.mealCounts({ guests: 9, adults: null, kids: 3 }), { adults: null, kids: 3 });
  const old = { id: 'x', guests: 7 };
  const next = hol.withCount(old, 'kids', hol.stepGuests(hol.mealCounts(old).kids, 1));
  assert.deepEqual([next.adults, next.kids, next.guests], [7, 1, 8]);
  assert.equal(old.adults, undefined); // read-time migration, input untouched
});
test('holiday meal Adults / Kids: steppers, typing, blank and the compact text', () => {
  let p = {};
  p = hol.withCount(p, 'adults', hol.stepGuests(hol.mealCounts(p).adults, 1)); assert.equal(p.adults, 1); assert.equal(p.kids, null);
  p = hol.withCount(p, 'kids', hol.parseGuests('2')); assert.deepEqual(hol.mealCounts(p), { adults: 1, kids: 2 });
  p = hol.withCount(p, 'adults', hol.stepGuests(1, -1)); assert.deepEqual(hol.mealCounts(p), { adults: null, kids: 2 });
  assert.equal(hol.guestText({ adults: 4, kids: 2 }), '4 adults · 2 kids');
  assert.equal(hol.guestText({ adults: 1, kids: null }), '1 adult');
  assert.equal(hol.guestText({ adults: null, kids: 1 }), '1 kid');
  assert.equal(hol.guestText({ adults: null, kids: null }), '');
});
test('holiday meal Adults / Kids: the steppers stay on holiday meals only', () => {
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const row = app.slice(app.indexOf('function holidayMealRow'), app.indexOf('\n}\n', app.indexOf('function holidayMealRow')));
  assert.match(row, /'Adults'/); assert.match(row, /'Kids'/);
  const form = app.slice(app.indexOf('function holidaySheet'), app.indexOf('\n}\n', app.indexOf('function holidaySheet')));
  assert.ok(!form.includes('guestStepper'));
});

test('holiday meal card layout: name + steppers on row 1, food on row 2; stepper taps never open the meal sheet', () => {
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const row = app.slice(app.indexOf('function holidayMealRow'), app.indexOf('\n}\n', app.indexOf('function holidayMealRow')));
  const top = row.indexOf('class="hm-top"'), counts = row.indexOf('class="hm-counts"'), food = row.indexOf('class="hm-f"');
  assert.ok(top > 0 && counts > top && food > counts, 'steppers sit in the top row, food after it');
  assert.ok(!row.includes('hm-gt'), 'no duplicate 👥 line');
  assert.match(app, /a === 'pick-meal' && e\.target\.closest\('\.hm-counts'\)\) return;/);
});

 test('holiday meal empty adults and kids display zero without changing saved counts', () => {
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const start = app.indexOf('function guestStepper(');
  const fn = app.slice(start, app.indexOf('\n}', start) + 2);
  const render = vm.runInNewContext(`(${fn})`, { hol, esc: String });
  for (const word of ['Adults', 'Kids']) {
    for (const count of [null, undefined, 0]) {
      const html = render('meal-guests', '', count, 'Dinner', word.toLowerCase(), word);
      assert.match(html, /value="0" placeholder="0"/);
      assert.match(html, /min="0"/);
      assert.match(html, /data-v="-1"[^>]*disabled/);
    }
    assert.match(render('meal-guests', '', 3, 'Dinner', word.toLowerCase(), word), /value="3"/);
  }
});
