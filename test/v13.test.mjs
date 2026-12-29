import { plainSource } from './plain-source.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const imp = (p) => import(path.join(root, p));
// store.js needs a localStorage for its Store; a tiny one is enough here.
globalThis.localStorage ??= { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } };

test('re-adding a deleted id brings it back (the chore "stops selecting" bug)', async () => {
  const { Store, LocalAdapter } = await imp('js/store.js');
  const s = new Store(new LocalAdapter()); s.changed = () => {};
  const id = 'chore1|2026-11-06';
  for (let i = 0; i < 9; i++) {
    if (s.get('starLog', id)) s.remove('starLog', id);
    else s.upsert('starLog', { id, kidId: 'k', choreId: 'chore1', date: '2026-11-06', stars: 1 });
    assert.equal(!!s.get('starLog', id), i % 2 === 0, 'tap ' + (i + 1));
  }
  // same for a meal slot cleared then planned again
  s.upsert('mealPlan', { id: 'd|dinner', mealIds: ['a'] }); s.remove('mealPlan', 'd|dinner'); s.upsert('mealPlan', { id: 'd|dinner', mealIds: ['b'] });
  assert.deepEqual(s.get('mealPlan', 'd|dinner').mealIds, ['b']);
  assert.equal(s.get('mealPlan', 'd|dinner').deleted, undefined);
});

test('a revived item wins the merge over its older tombstone', async () => {
  const { mergeDocs, emptyDoc } = await imp('js/store.js');
  const a = { ...emptyDoc(), starLog: [{ id: 'x', deleted: true, updatedAt: 10 }] };
  const b = { ...emptyDoc(), starLog: [{ id: 'x', stars: 1, updatedAt: 20 }] };
  assert.equal(mergeDocs(a, b).starLog[0].stars, 1);
  assert.equal(mergeDocs(b, a).starLog[0].stars, 1);
});

test('old Shabbos-slot plans move to standard slots and nothing is dropped', async () => {
  const { migrateLegacyPlans, daySlots, customSlots } = await imp('js/meals.js');
  const plans = [
    { id: '2026-11-06|shabbos-dinner', date: '2026-11-06', slot: 'shabbos-dinner', mealIds: ['soup', 'chicken'], updatedAt: 1 },
    { id: '2026-11-06|dinner', date: '2026-11-06', slot: 'dinner', mealIds: ['chicken', 'salad'], updatedAt: 1 },
    { id: '2026-11-07|shabbos-lunch', date: '2026-11-07', slot: 'shabbos-lunch', mealId: 'cholent', updatedAt: 1 },
    { id: '2026-11-07|seudah-shlishit', date: '2026-11-07', slot: 'seudah-shlishit', mealIds: ['challah'], updatedAt: 1 },
    { id: '2026-11-07|motzei', date: '2026-11-07', slot: 'motzei', text: 'Pizza', updatedAt: 1 },
    { id: '2026-11-07|snack', date: '2026-11-07', slot: 'snack', mealIds: ['fruit'], updatedAt: 1 },
    { id: '2026-11-08|motzei', date: '2026-11-08', slot: 'motzei', deleted: true, updatedAt: 1 },
  ];
  const { upserts, removes } = migrateLegacyPlans(plans);
  const by = Object.fromEntries(upserts.map((p) => [p.id, p]));
  assert.deepEqual(by['2026-11-06|dinner'].mealIds, ['chicken', 'salad', 'soup']);
  assert.deepEqual(by['2026-11-07|lunch'].mealIds, ['cholent']);
  assert.deepEqual(by['2026-11-07|snack'].mealIds, ['fruit', 'challah']);
  assert.equal(by['2026-11-07|snack'].foods, 'Pizza');
  assert.deepEqual(removes.sort(), ['2026-11-06|shabbos-dinner', '2026-11-07|motzei', '2026-11-07|seudah-shlishit', '2026-11-07|shabbos-lunch']);
  // applying it, then running again, is a no-op
  const after = plans.filter((p) => !removes.includes(p.id) && !by[p.id]).concat(upserts);
  assert.deepEqual(migrateLegacyPlans(after), { upserts: [], removes: [] });
  // slots: 4 standard + named custom ones
  assert.deepEqual(daySlots([]).map(([k]) => k), ['breakfast', 'lunch', 'dinner', 'snack']);
  const cs = [{ id: 'custom-2', name: 'Kids supper' }, { id: 'custom-1', name: ' Melave malka ' }, { id: 'custom-3', name: '' }];
  assert.deepEqual(customSlots(cs), [{ key: 'custom-1', name: 'Melave malka' }, { key: 'custom-2', name: 'Kids supper' }]);
  assert.equal(daySlots(cs).length, 6);
});

test('holiday days and meal slots', async () => {
  const hol = await imp('js/holidays.js');
  const h = { id: 'h1', start: '2026-11-26', days: 3 };
  assert.deepEqual(hol.holidayDays(h), ['2026-11-26', '2026-11-27', '2026-11-28']);
  assert.deepEqual(hol.parseHolSlot('hol:h1:2'), { hid: 'h1', n: 2 });
  const plans = [0, 1, 3].map((n) => ({ id: hol.holPlanId('2026-11-26', 'h1', n), date: '2026-11-26', slot: hol.holSlot('h1', n), holidayId: 'h1' }));
  assert.equal(hol.nextMealNo(plans, 'h1', '2026-11-26'), 2);
  plans.push({ id: 'x', date: '2026-11-26', slot: hol.holSlot('h1', 2), holidayId: 'h1' });
  assert.equal(hol.nextMealNo(plans, 'h1', '2026-11-26'), -1);
  assert.equal(hol.mealsOutside(plans, { ...h, start: '2026-11-27', days: 1 }).length, 4);
});

test('Walmart Shop links: intent:// for the app with an https fallback', async () => {
  const w = await imp('js/walmart.js');
  const s = w.appIntent(w.searchUrl('paper towels'));
  assert.equal(s, 'intent://www.walmart.com/search?q=paper%20towels#Intent;scheme=https;package=com.walmart.android;S.browser_fallback_url=' + encodeURIComponent('https://www.walmart.com/search?q=paper%20towels') + ';end');
  const c = w.appIntent(w.cartUrl([{ id: '10450114', qty: 2 }]));
  assert.ok(c.startsWith('intent://www.walmart.com/affil/cart/addToCart?items=10450114%7C2#Intent;'));
  assert.ok(c.includes('S.browser_fallback_url=' + encodeURIComponent('https://affil.walmart.com/cart/addToCart?items=10450114|2')));
});

test('server reads Walmart search results (organic first)', async () => {
  const { parseWalmartSearch } = await imp('../src/lib/homebase-worker.server.js');
  const data = { props: { pageProps: { initialData: { searchResult: { itemStacks: [{ items: [
    { __typename: 'Product', usItemId: '111111', name: 'Sponsored milk', isSponsoredFlag: true, imageInfo: { thumbnailUrl: 'https://i5.walmartimages.com/a.jpg' } },
    { __typename: 'AdPlaceholder' },
    { __typename: 'Product', usItemId: '10450114', name: 'Great Value Whole Milk, 1 Gallon', isSponsoredFlag: false, priceInfo: { linePrice: '$3.12' } },
  ] }] } } } } };
  const html = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`;
  const items = parseWalmartSearch(html);
  assert.equal(items[0].id, '10450114'); assert.equal(items[1].id, '111111'); assert.equal(items.length, 2);
  assert.deepEqual(parseWalmartSearch('<title>Robot or human?</title>'), []);
});

test('Kosher / Jewish features: on for existing families, off for new ones; pastel colors', async () => {
  const { seedDoc, COLORS, LEGACY_COLORS } = await imp('js/seed.js');
  const d = seedDoc({ family: 'X', parents: ['A'], kids: [{ name: 'K' }], sample: true });
  assert.equal(d.family.kosher, false);
  assert.ok(!d.mealPlan.some((p) => /shabbos|seudah|motzei/.test(p.slot)), 'starter plans use standard slots');
  assert.equal(seedDoc({ family: 'X', parents: ['A'], kids: [], sample: false, kosher: true }).family.kosher, true);
  assert.deepEqual(COLORS, ['#F4B3C2', '#A6DEC4', '#C8B6F0', '#F5DC84', '#A7CDF0', '#F8C2A0']);
  for (const to of Object.values(LEGACY_COLORS)) assert.ok(COLORS.includes(to));
  const { setJewishNames, DOW, DOW_LONG, fmtDate } = await imp('js/util.js');
  setJewishNames(false); assert.equal(DOW_LONG[6], 'Saturday'); assert.ok(!fmtDate('2026-11-07').includes('Shabbos'));
  setJewishNames(true); assert.equal(DOW[6], 'Sat');
});

test('Jewish day labels: abbreviated Saturday has no added date; full names keep Shabbos', async () => {
  const { setJewishNames, DOW, DOW_LONG, fmtDate } = await imp('js/util.js');
  setJewishNames(true);
  assert.equal(DOW[6], 'Sat');
  assert.equal(DOW_LONG[6], 'Shabbos');
  assert.equal(fmtDate('2026-12-26', { weekday: 'short' }), 'Sat');
  assert.equal(fmtDate('2026-12-26', { weekday: 'long' }), 'Shabbos');
  assert.match(fmtDate('2026-12-26', { weekday: 'long', month: 'long', day: 'numeric' }), /^Shabbos, .*26/);
  assert.match(fmtDate('2026-12-26', { weekday: 'short', month: 'short', day: 'numeric' }), /^Sat.*26/);
  assert.equal(fmtDate('2026-12-27', { weekday: 'short' }), 'Sun');
  setJewishNames(false);
  assert.equal(DOW[6], 'Sat');
  assert.equal(DOW_LONG[6], 'Saturday');
  assert.equal(fmtDate('2026-12-26', { weekday: 'long' }), 'Saturday');
  setJewishNames(true);
});

test('app: wall mode is gone, colors come from CSS variables', async () => {
  const fs = await import('node:fs');
  const app = plainSource(fs.readFileSync(path.join(root, 'js/app.js'), 'utf8'));
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.ok(!/renderWall|#\/wall"|wall tablet/i.test(app));
  assert.ok(!/#[0-9a-f]{6}\b/i.test(app), 'no hex colors in app.js');
  const body = css.slice(css.indexOf('}', css.indexOf(':root')) + 1);
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(body), 'every color in styles.css is a variable from :root');
  assert.ok(css.includes('--family:'));
});
