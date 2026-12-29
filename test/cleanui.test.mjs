import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { missingFor } from '../public/js/meals.js';
import * as fun from '../public/js/fun.js';
import * as sit from '../public/js/sitter.js';

const read = (p) => (p.endsWith('.js') ? plainSource(fs.readFileSync(new URL('../public/' + p, import.meta.url), 'utf8')) : fs.readFileSync(new URL('../public/' + p, import.meta.url), 'utf8'));
const app = read('js/app.js');
const body = (name) => { const i = app.indexOf(`function ${name}(`); assert.ok(i >= 0, 'missing ' + name); return app.slice(i, app.indexOf('\n}\n', i)); };

// Clean UI redesign (Esti's picks, 2026-12-19).
test('Meals missing items: only what is not on a list, one row per ingredient, with every dish it is for', () => {
  const dishes = [{ name: 'Schnitzel', ingredients: ['Chicken cutlets', 'Eggs', 'Panko'] }, { name: 'Shakshuka', ingredients: ['eggs', 'Tomatoes'] }];
  const onList = new Set(['panko']);
  const m = missingFor(dishes, (i) => onList.has(i.toLowerCase()));
  assert.deepEqual(m.map((x) => x.item), ['Chicken cutlets', 'Eggs', 'Tomatoes']);
  assert.deepEqual(m.find((x) => x.item === 'Eggs').for, ['Schnitzel', 'Shakshuka']);
  assert.deepEqual(missingFor([], () => false), []);
  assert.deepEqual(missingFor([{ name: 'A', ingredients: ['', '  '] }], () => false), []);
});

test('Meals page: three sections, Food Dump, compact week tools and ingredients under every dish', () => {
  const v = body('viewMealsBento');
  for (const s of ["'This Week'", "'Recipes'", "'Inventory'", 'foodDumpMenu()', 'mealWeekNav(s)', 'inventoryView()']) assert.ok(v.includes(s), s);
  for (const s of ['data-act="food-dump"', 'data-act="food-mode"', 'data-act="meal-filter-open"', 'data-act="week-to-grocery"']) assert.ok(app.includes(s), s);
  for (const s of ['Tonight’s Dinner', 'Missing Items', 'data-act="meal-miss-send"', 'meal-miss-open']) assert.ok(!v.includes(s), 'removed: ' + s);
  assert.ok(body('xDish').includes('xIngs(ings, has)'), 'each dish lists its ingredients');
  assert.ok(app.includes("'week-to-grocery':"), 'the week list chooser remains available');
});

test('Fun: one Filter button holds every filter; the count shows on the button', () => {
  const ctx = { cats: [['parks', '🌳', 'Parks']], today: '2026-12-20', wet: false };
  const s0 = { r: fun.FUN_DEFAULT_R, cats: null, prices: [], view: 'all', indoor: null, day: '' };
  assert.equal(fun.funActiveCount(s0, ctx), 0);
  assert.equal(fun.funFilterLabel(0), 'Filter');
  const s2 = { ...s0, r: 5, prices: ['free'], view: 'saved' };
  assert.equal(fun.funActiveCount(s2, ctx), 3);
  assert.equal(fun.funFilterLabel(3), 'Filter (3)');
  const v = body('viewFun');
  assert.ok(v.includes('data-act="fun-filter"') && v.includes('Surprise us') && v.includes('Saved only') && v.includes('>Reset<') && v.includes('>Apply<'));
  assert.ok(!v.includes('class="fun-bar"'), 'the old row of filter chips is gone');
  assert.ok(app.includes('+ Plan') && app.includes("'Saved' : 'Save'"), 'place rows: Save and + Plan');
});

test('Babysitter: verified Hatzalah default, Poison Control, address, house info, on the shared page too', () => {
  assert.equal(sit.HATZALAH_CLEVELAND, '216-888-1818');
  assert.equal(sit.POISON_CONTROL, '1-800-222-1222');
  const l = sit.emergencyList({ contacts: [{ label: 'Esti', phone: '216-555-0100' }], pedi: 'Dr. Katz', pediPhone: '216-555-0199' });
  assert.deepEqual(l.map((x) => x.label), ['Hatzalah', 'Emergency', 'Poison Control', 'Pediatrician · Dr. Katz', 'Esti']);
  assert.equal(sit.emergencyList({ hatzalah: '' }).some((x) => x.label === 'Hatzalah'), false, 'a cleared number is left out');
  const snap = sit.buildSnapshot({ info: { address: '1 Main St', doorCode: '1234', kitchen: 'Dairy left' }, nowMs: 1, expiresAt: 2 });
  assert.equal(snap.info.address, '1 Main St'); assert.equal(snap.info.hatzalah, '216-888-1818'); assert.equal(snap.info.doorCode, '1234'); assert.equal(snap.info.kitchen, 'Dairy left');
  assert.deepEqual(sit.houseRows({ wifi: 'Net', notes: 'Bunny' }).map(([k]) => k), ['Wi-Fi', 'Kids notes']);
  assert.equal(sit.telHref('216-888-1818'), 'tel:2168881818'); assert.equal(sit.smsHref('(216) 555-0100'), 'sms:2165550100');
  assert.ok(body('renderSitterView').includes('sitContactsCard(snap.info, false)') && body('renderSitterView').includes('sitHouseCard(snap.info, false)'));
  assert.ok(body('viewSitter').includes('Babysitter Briefing') && body('viewSitter').includes('Copy sitter link →') && body('viewSitter').includes('Preview view'));
});

test('the private link stays the only address', () => {
  for (const f of ['js/native.js', '../src/lib/homebase-worker.server.js']) { const s = read(f); assert.ok(s.includes('hb-7x4k9m.sites.tab.bot'), f); assert.ok(!s.includes('home-base.sites.tab.bot'), f); }
});
