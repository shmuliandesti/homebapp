import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { missingFor } from '../public/js/meals.js';
import * as fun from '../public/js/fun.js';
import * as sit from '../public/js/sitter.js';

const read = (p) => fs.readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
const app = read('js/app.js');
const css = read('styles.css');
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

test('Meals page: tabs, dark tonight hero, missing-items bar with one-tap send to Walmart, ingredients under every dish', () => {
  const v = body('viewMealsBento');
  for (const s of ["'This Week'", '`Recipes (', "'Shabbos'", 'Tonight’s Dinner', 'Missing Items', 'data-act="meal-miss-send"', 'Send to Walmart', 'meal-miss-open']) assert.ok(v.includes(s), s);
  assert.ok(body('xDish').includes('xIngs(ings, has)'), 'each dish lists its ingredients');
  const send = app.slice(app.indexOf("'meal-miss-send':"), app.indexOf("'recipe-to-grocery':"));
  assert.ok(send.includes('missingFor(dishes, has)') && send.includes(", '', 'walmart');"), 'send goes to the Walmart list');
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

test('Every page has its chosen layout', () => {
  assert.ok(body('viewHome').includes('viewHomeCrisp()'));
  for (const s of ["xCard(`Shabbos", "'Up Next Today'", "xCard('Tasks'", "'Dinner & Walmart'", "'Monthly Budget'", 'Full Zmanim →']) assert.ok(body('viewHomeCrisp').includes(s), 'Home: ' + s);
  for (const s of ["'month', 'Month'", "'week', 'Week'", "'agenda', 'Agenda'", 'class="x-grid"', 'x-tiles', 'calPeoplePills()']) assert.ok(body('viewCalendarBento').includes(s), 'Calendar: ' + s);
  assert.ok(body('calPeoplePills').includes('data-act="toggle-member"'), 'people pills reuse the multi-select rule');
  assert.ok(body('viewLists').includes('x-tiles list-hub') && body('viewLists').includes('data-act="list-tab"'));
  for (const s of ['Today’s Progress', "'person', 'By Person'", "'schedule', 'By Schedule'", "'done', 'Done'"]) assert.ok(body('tasksBento').includes(s), 'Tasks: ' + s);
  assert.ok(body('xTaskRow').includes('choreview.choreEmoji(c)') && body('xTaskRow').includes("emo ? `<span class=\"x-emo\""), 'no default star, no empty icon gap');
  for (const s of ["label: 'Spent'", "label: 'Remaining'", "label: 'Next Bill'", "label: 'Budget Health'"]) assert.ok(body('moneyKpis').includes(s), 'Money: ' + s);
  assert.ok(body('moneyActivity').includes('+ Import'));
  for (const s of ['Next Up', 'Prep', 'Upcoming Year', '${done} of ${todos.length} done']) assert.ok(body('holidaysTop').includes(s), 'Holidays: ' + s);
  for (const s of ['Kosher Mode', 'Sync Status', 'Menu Bar (Pick 3 or 4)', 'Home (locked)', 'Account & Backup', 'Download a backup', 'Restore from backup', 'Change family passcode']) assert.ok(body('settingsBento').includes(s), 'Settings: ' + s);
  assert.match(app, /'nav-pill': \(el\) => \{[\s\S]*?toggleNav\(navBar\(\), k, !on\)/, 'the Menu Bar pills keep the Home-locked 3–4 rule');
});

test('Clean UI tokens live in :root; dark hero and hairline cards use them', () => {
  const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')));
  for (const t of ['--bg: #F4F5F7', '--card: #FFFFFF', '--hairline: #E5E7EB', '--hero: #1E293B', '--hero-muted: #94A3B8', '--hero-pink: #F9A8D4', '--hero-mint: #6EE7B7', '--brand: #B04A72']) assert.ok(root.includes(t), t);
  assert.match(css, /\.x-hero \{[^}]*background: var\(--hero\)/);
  assert.match(css, /\.x-card \{[^}]*border: 1px solid var\(--hairline\)/);
  assert.match(css, /\.x-pills button\[aria-pressed="true"\], \.x-pill\.on \{ background: var\(--sel-pill\); color: var\(--sel-ink\)/, 'selected pills use --sel-pill / --sel-ink');
  assert.match(css, /\.x-btn \.lic, \.x-btn \.svg-ic \{ color: var\(--on-color\) !important; \}/, 'icons on filled buttons are white');
});

test('the private link stays the only address', () => {
  for (const f of ['js/native.js', '../src/lib/homebase-worker.server.js']) { const s = read(f); assert.ok(s.includes('hb-7x4k9m.sites.tab.bot'), f); assert.ok(!s.includes('home-base.sites.tab.bot'), f); }
});
