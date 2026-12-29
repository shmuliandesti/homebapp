import { plainSource } from './plain-source.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const read = (p) => (p.endsWith('.js') ? plainSource(fs.readFileSync(path.join(root, p), 'utf8')) : fs.readFileSync(path.join(root, p), 'utf8'));
const imp = (p) => import(path.join(root, p));

test('time typed in an event title is found and removed', async () => {
  const { detectTime, stripTime } = await imp('js/timeparse.js');
  const cases = [
    ['Dentist 3pm', '15:00', '', 'Dentist'],
    ['pickup at 4:30', '16:30', '', 'pickup'],
    ['lunch 12-1', '12:00', '13:00', 'lunch'],
    ['Meeting 10am to 2pm', '10:00', '14:00', 'Meeting'],
    ['Swim 3-5pm', '15:00', '17:00', 'Swim'],
    ['Shul 10-2pm', '10:00', '14:00', 'Shul'],
    ['Call mom at noon', '12:00', '', 'Call mom'],
    ['Dr Cohen 9.15 am', '09:15', '', 'Dr Cohen'],
    ['Flight 14:30', '14:30', '', 'Flight'],
    ['Party 7-9', '19:00', '21:00', 'Party'],
    ['Dentist at 3 pm tomorrow', '15:00', '', 'Dentist tomorrow'],
  ];
  for (const [title, start, end, rest] of cases) {
    const h = detectTime(title);
    assert.ok(h, 'no time found in ' + title);
    assert.equal(h.start, start, title);
    assert.equal(h.end, end, title);
    assert.equal(stripTime(title, h), rest, title);
  }
  for (const title of ['3 kids party', 'Buy 2 cups', 'Room 101', 'Apt 2b', 'Swim lesson']) assert.equal(detectTime(title), null, title);
});

test('monthly repeats: day of month, nth weekday, last weekday', async () => {
  const { occursOn, monthlyOptions } = await imp('js/util.js');
  // Fri Nov 6 2026 = 6th, first Friday
  assert.deepEqual(monthlyOptions('2026-11-06').map((o) => o.label), ['Monthly on day 6', 'Monthly on the first Friday']);
  // Fri Nov 27 2026 = 4th and last Friday
  assert.deepEqual(monthlyOptions('2026-11-27').map((o) => o.label), ['Monthly on day 27', 'Monthly on the fourth Friday', 'Monthly on the last Friday']);
  // Tue Nov 17 2026 = third Tuesday
  assert.equal(monthlyOptions('2026-11-17')[1].label, 'Monthly on the third Tuesday');
  const byDate = { date: '2026-11-06', recur: { freq: 'monthly' } };          // an older event: no monthBy
  assert.equal(occursOn(byDate, '2026-12-06'), true);
  assert.equal(occursOn(byDate, '2026-12-04'), false);
  const firstFri = { date: '2026-11-06', recur: { freq: 'monthly', monthBy: 'weekday', nth: 1, wd: 5 } };
  assert.equal(occursOn(firstFri, '2026-12-04'), true);
  assert.equal(occursOn(firstFri, '2027-01-01'), true);
  assert.equal(occursOn(firstFri, '2026-12-06'), false);
  assert.equal(occursOn(firstFri, '2026-12-11'), false);
  const lastFri = { date: '2026-11-27', recur: { freq: 'monthly', monthBy: 'last', wd: 5 } };
  assert.equal(occursOn(lastFri, '2026-12-25'), true);
  assert.equal(occursOn(lastFri, '2027-01-29'), true);
  assert.equal(occursOn(lastFri, '2027-01-22'), false);
  const thirdTue = { date: '2026-11-17', recur: { freq: 'monthly', monthBy: 'weekday', nth: 3, wd: 2, until: '2027-02-01' } };
  assert.equal(occursOn(thirdTue, '2026-12-15'), true);
  assert.equal(occursOn(thirdTue, '2027-01-19'), true);
  assert.equal(occursOn(thirdTue, '2027-02-16'), false); // past until
});

test('Walmart: product links → item ids, one add-to-cart link', async () => {
  const w = await imp('js/walmart.js');
  assert.deepEqual(w.parseItem('https://www.walmart.com/ip/Great-Value-Whole-Vitamin-D-Milk-Gallon-128-fl-oz/10450114?athbdg=L1600'), { id: '10450114', title: 'Great Value Whole Vitamin D Milk Gallon 128 fl oz' });
  assert.equal(w.parseItem('walmart.com/ip/44390948').id, '44390948');
  assert.equal(w.parseItem('44390948').id, '44390948');
  assert.equal(w.parseItem('Check out this item at Walmart https://www.walmart.com/ip/Fresh-Banana-Each/44390948').id, '44390948');
  assert.equal(w.parseItem('bananas'), null);
  assert.equal(w.isShortLink('https://walmrt.us/3xYzAb'), true);
  assert.equal(w.cartUrl([{ id: '10450114', qty: 2 }, { id: '44390948', qty: 3 }, { id: 'nope' }]), 'https://affil.walmart.com/cart/addToCart?items=10450114|2,44390948|3');
  assert.equal(w.cartUrl([{ id: '10450114' }, { id: '10450114', qty: 2 }]), 'https://affil.walmart.com/cart/addToCart?items=10450114|3');
  assert.equal(w.cartUrl([]), '');
  assert.equal(w.searchUrl('paper towels'), 'https://www.walmart.com/search?q=paper%20towels');
  assert.equal(w.norm('2 lb Chicken'), 'chicken');
});

test('older data keeps working (1 recipe per meal, monthly without monthBy, no new collections)', async () => {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const { Store, mergeDocs, emptyDoc } = await imp('js/store.js');
  const old = { version: 1, family: { name: 'F', zip: '44118', planLunch: false }, members: [{ id: 'm1', name: 'A', updatedAt: 1 }], meals: [{ id: 'r1', name: 'Soup', ingredients: ['carrot'], updatedAt: 1 }], mealPlan: [{ id: '2026-11-08|dinner', date: '2026-11-08', slot: 'dinner', mealId: 'r1', updatedAt: 1 }], events: [], chores: [], rewards: [], grocery: [{ id: 'g1', name: 'Milk', updatedAt: 1 }], todos: [], starLog: [] };
  const s = new Store({ kind: 'local', load: async () => old, save: async () => ({ ok: true }) });
  await s.init();
  assert.deepEqual(s.list('categories'), []);
  assert.deepEqual(s.list('walmart'), []);
  assert.equal(s.get('mealPlan', '2026-11-08|dinner').mealId, 'r1');
  const m = mergeDocs(s.doc, { ...emptyDoc(), categories: [{ id: 'cat:soups', name: 'Soups', updatedAt: 2 }] });
  assert.equal(m.categories.length, 1);
  assert.equal(m.meals.length, 1);
  // the app reads a plan as a list either way
  const app = read('js/app.js');
  assert.ok(read('js/meals.js').includes("Array.isArray(p.mealIds) ? p.mealIds : p.mealId ? [p.mealId] : []"));
  assert.ok(app.includes("mealIds: ids, mealId: ids[0] || ''"), 'new plans still write mealId for older copies');
});

test('v1.2 features are wired in', () => {
  const app = read('js/app.js');
  assert.ok(read('js/meals.js').includes("[['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack']]"));
  for (const s of ['MAX_RECIPES = 10', 'Add all', 'homebase.meals.hiddenSlots', 'EYE_ICON', 'MORE_ICON', "NAV_DEFAULT = ['home', 'calendar', 'lists', 'brain']", "['chores', icon('star'), 'Chores']", 'store-next', 'Directions', 'Category', 'detectTime', 'evBg', 'monthlyOptions']) assert.ok(app.includes(s), 'app.js lacks ' + s);
  const css = read('styles.css');
  assert.ok(css.includes('[hidden] { display: none !important; }'), 'hidden attribute must win over display:grid (All day hides the times)');
  const wk = read('../src/lib/homebase-worker.server.js');
  assert.ok(wk.includes('/api/walmart/resolve'));
});

test('walmart short-link resolver only follows walmart hosts', async () => {
  const { default: worker } = await imp('../src/lib/homebase-worker.server.js');
  const env = { DATA: { get: async () => null, put: async () => {} }, ASSETS: { fetch: async () => new Response('asset') } };
  const bad = await worker.fetch(new Request('https://x/api/walmart/resolve?u=' + encodeURIComponent('https://evil.example/ip/1/123456')), env);
  assert.equal(bad.status, 400);
  const direct = await (await worker.fetch(new Request('https://x/api/walmart/resolve?u=' + encodeURIComponent('https://www.walmart.com/ip/Milk/10450114')), env)).json();
  assert.equal(direct.url, 'https://www.walmart.com/ip/Milk/10450114');
});

test('Walmart list: Shop lives in the bottom bar, no per-item Walmart search button; Meals top is one tidy row (Nov 8)', () => {
  const app = read('js/app.js');
  // Board 09 (Dec 20): Start shopping is one wide button under the list; a run shows the progress card, Open next, Start over and Stop.
  assert.ok(app.includes(">Start shopping</button>") && app.includes("start: 'store-next'") && app.includes("next: 'store-next'") && app.includes("stop: 'store-stop'") && app.includes('searches opened'), 'Start shopping, Open next and Stop are on every store list (the built-in Walmart list was retired Dec 20)');
  assert.ok(!app.includes('class="btn primary wm-go"'), 'no Shop button in the header');
  assert.ok(!app.includes('class="wm-match'), 'no per-item Walmart search / product button');
  assert.ok(app.includes('placeholder="Add an item"'));
  for (const s of ['walmartMatchSheet', 'wmAutoMatch', 'wm-find', 'Save match', 'matched item']) assert.ok(!app.includes(s), 'matching removed: ' + s);
  assert.ok(app.includes('walmart.shopQueue(open, noMatch, walmart.cartUrl)'), 'Shop always opens searches');
  for (const s of ['class="meal-week-nav"', 'data-act="week-to-grocery"', 'data-act="meal-filter-open"', 'data-act="food-dump"', 'data-act="food-mode"', 'data-act="meal-this"']) assert.ok(app.includes(s), s);
  assert.ok(!app.includes('data-act="can-make"'), 'What can I make is inside Food Dump');
});

test('Walmart rows: name and quantity, only a recipe "for:" line under it (Esti, Nov 8 11:01 AM)', () => {
  const app = read('js/app.js');
  const body = (name) => { const i = app.indexOf(`function ${name}(`); return app.slice(i, app.indexOf('\n}\n', i)); };
  const w = body('walmartRow');
  assert.ok(w.includes('for: ') && !w.includes('opened in Walmart') && !w.includes('wm-sent') && !w.includes('wm-match') && !w.includes('wm-img'));
  assert.ok(body('groceryRow').includes('for: ') && body('groceryRow').includes('g-qty'), 'shopping list rows keep the for: line and quantity');
  assert.ok(body('todoRow').includes('chips-row'), 'to-do rows unchanged');
});

test('Grocery clean look B: aisle headers, Done (N) fold, every action still reachable (Esti, Nov 8)', () => {
  const app = read('js/app.js');
  const body = (name) => { const i = app.indexOf(`function ${name}(`); return app.slice(i, app.indexOf('\n}\n', i)); };
  const v = body('viewGrocery');
  assert.ok(v.includes('AISLES') && v.includes('guessAisle') && v.includes("'homebase.grocery.byAisle'"), 'aisle grouping kept');
  assert.ok(v.includes('Done (${done.length})') && v.includes('data-act="grocery-done"') && v.includes('data-act="clear-grocery"'), 'done fold with clear inside');
  assert.ok(v.includes('placeholder="Add an item"') && !v.includes('…'), 'slim add pill, no ellipsis');
  // Dec 25: "List options" is gone; 🪄 Organize takes its place on every list.
  assert.ok(v.includes('organizeBtn(') && !app.includes('List options</') && !app.includes('groceryMenuSheet') && !app.includes('Sort by aisle'), 'Organize replaces List options');
  assert.ok(body('viewTodos').includes("organizeBtn('todos:')") && app.includes('🪄'), 'Organize on To-dos');
  const s = body('groceryItemSheet');
  // Board 22 (Dec 20): Aisle and Move to list are pickers on the Edit item screen.
  for (const k of ['name="aisle"', 'name="list"', 'recipe:', 'value="del"', 'name="name"']) assert.ok(s.includes(k), 'item sheet: ' + k);
  assert.ok(app.includes("'grocery-item':") && app.includes("'grocery-done':") && app.includes('organize: (el)') && !app.includes("'grocery-menu'"));
});
