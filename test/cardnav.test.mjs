import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HOME_CARDS, cardSheet, cardTarget, cardHref, cardAttrs, isInnerControl, isActivateKey, NAV_DELAY_MS, NAV_DELAY_REDUCED_MS, INNER_CONTROLS } from '../public/js/cardnav.js';

const ROUTES = ['home', 'calendar', 'lists', 'meals', 'chores', 'money', 'holidays', 'fun', 'settings'];

test('Home cards: each card opens its matching page', () => {
  const want = { morning: '#/calendar', today: '#/calendar', leftovers: '#/meals', dates: '#/settings', holiday: '#/holidays', money: '#/money', chores: '#/chores', meals: '#/meals', todos: '#/lists', list: '#/lists', fun: '#/fun' };
  for (const [k, href] of Object.entries(want)) assert.equal(cardHref(k), href, k);
  assert.deepEqual(Object.keys(HOME_CARDS).filter((k) => HOME_CARDS[k].route).sort(), Object.keys(want).sort());
  for (const c of Object.values(HOME_CARDS)) { assert.ok(c.sheet || ROUTES.includes(c.route), JSON.stringify(c)); assert.ok(c.label && c.label.length > 3); }
  assert.equal(HOME_CARDS.todos.act, 'list-tab'); assert.equal(HOME_CARDS.todos.v, 'todos');
  assert.equal(HOME_CARDS.dates.scroll, 'set-dates');
});
test('Home cards: the Shabbos / zmanim card opens a sheet, not a page', () => {
  assert.equal(cardSheet('shabbos'), 'zmanim'); assert.equal(cardHref('shabbos'), null);
  const a = cardAttrs('shabbos'); assert.match(a, /role="button"/); assert.match(a, /aria-haspopup="dialog"/); assert.match(a, /tabindex="0"/);
  assert.equal(cardSheet('money'), null);
});
test('Home cards: a card with no page stays plain', () => {
  for (const k of ['hello', '', undefined, 'nope']) { assert.equal(cardTarget(k), null); assert.equal(cardHref(k), null); assert.equal(cardAttrs(k), ''); }
});
test('Home cards: accessible attributes (role link, focusable, labelled)', () => {
  const a = cardAttrs('money');
  assert.match(a, /data-go="money"/); assert.match(a, /role="link"/); assert.match(a, /tabindex="0"/); assert.match(a, /aria-label="Money\. Open Budget"/);
  assert.match(cardAttrs('holiday', 'Pesach "2027" & <co>. Open Holidays'), /aria-label="Pesach &quot;2027&quot; &amp; &lt;co>\. Open Holidays"/);
});
test('Home cards: Enter and Space open a focused card', () => {
  assert.ok(isActivateKey('Enter') && isActivateKey(' '));
  assert.ok(!isActivateKey('Tab') && !isActivateKey('a') && !isActivateKey('Escape'));
});
test('Home cards: the pop stays quick (≤150 ms before navigating)', () => {
  assert.ok(NAV_DELAY_MS > 0 && NAV_DELAY_MS <= 150); assert.ok(NAV_DELAY_REDUCED_MS <= NAV_DELAY_MS);
});
// tiny fake DOM: an element knows its ancestors; closest() matches by tag or a marker the selector names
function el(tag, parent = null, attrs = {}) {
  const e = { tag, parent, attrs,
    matches(sel) { return sel.split(',').map((x) => x.trim()).some((x) => x === tag || (x === 'a[href]' && tag === 'a' && attrs.href) || (x === '[data-act]' && attrs['data-act']) || (x === '[data-go]' && attrs['data-go'])); },
    closest(sel) { for (let n = this; n; n = n.parent) if (n.matches(sel)) return n; return null; },
    contains(o) { for (let n = o; n; n = n.parent) if (n === this) return true; return false; } };
  return e;
}
test('Home cards: inner buttons, checkboxes and links keep their own action', () => {
  const card = el('section', null, { 'data-go': 'chores' });
  const h2 = el('h2', card); const text = el('span', h2);
  const chip = el('button', card, { 'data-act': 'toggle-chore' }); const chipEmoji = el('span', chip);
  const tick = el('input', card, { 'data-act': 'toggle-todo' });
  const link = el('a', h2, { href: '#/chores' });
  const div = el('div', card, { 'data-act': 'edit-event' });
  assert.equal(isInnerControl(text, card), false);
  assert.equal(isInnerControl(card, card), false);
  for (const t of [chip, chipEmoji, tick, link, div]) assert.equal(isInnerControl(t, card), true, t.tag);
  assert.equal(isInnerControl(null, card), false);
  for (const s of ['button', 'input', 'a[href]', 'select', 'textarea', 'label', '[data-act]']) assert.ok(INNER_CONTROLS.includes(s), s);
});
test('Home cards: every summary card on Home carries its data-go key', () => {
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  for (const k of Object.keys(HOME_CARDS)) assert.ok(app.includes(`cardAttrs('${k}'`) || app.includes(`hcTile('${k}'`), k);
  assert.ok(app.includes("zmanimSheet(today())"), 'Shabbos card opens the zmanim sheet');
  const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  const block = css.slice(css.indexOf('tappable Home cards'));
  assert.match(block, /cursor: pointer/); assert.match(block, /-webkit-tap-highlight-color: transparent/);
  assert.match(block, /scale\(\.97\)/); assert.match(block, /prefers-reduced-motion/);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(block), 'no new hex colors');
});

test('Home cards: no top-right "Calendar →" style links now that the whole card opens its page', () => {
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const home = app.slice(app.indexOf('function viewHome() {'), app.indexOf('\n}\n', app.indexOf('function viewHome() {')));
  assert.ok(!/class="more"/.test(home), 'viewHome has no .more links');
  const lo = app.slice(app.indexOf('function leftoversCard'), app.indexOf('\n}\n', app.indexOf('function leftoversCard')));
  const dc = app.slice(app.indexOf('function datesCard'), app.indexOf('\n}\n', app.indexOf('function datesCard')));
  assert.ok(!/class="more"/.test(lo) && !/class="more"/.test(dc));
});
