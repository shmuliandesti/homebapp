import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as wm from '../public/js/walmart.js';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as shops from '../public/js/shopstores.js';
import { handleFun } from '../src/lib/homebase-worker.server.js';

test('nearby store choices include only supported chains found by location', () => {
  assert.deepEqual(shops.nearbyStores([{ name: 'Walmart Supercenter' }, { name: 'Giant Eagle' }, { name: 'Unknown Grocery' }]).map((s) => s.id), ['walmart', 'giant-eagle']);
  assert.deepEqual(shops.nearbyStores([]), []);
});
test('nearby store lookup validates location and restricts results to 15 miles', async (t) => {
  assert.equal((await handleFun(new URL('https://homebase.example/api/fun/stores?lat=999&lon=0'), {})).status, 400);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(decodeURIComponent(options.body), /around:24140,41,-81/);
    return Response.json({ elements: [{ tags: { name: 'Target' }, lat: 41, lon: -81 }, { tags: { name: 'Walmart' }, lat: 40, lon: -81 }] });
  });
  const response = await handleFun(new URL('https://homebase.example/api/fun/stores?lat=41&lon=-81'), {});
  assert.deepEqual((await response.json()).stores, [{ name: 'Target', mi: 0 }]);
});

test('store integrations encode item searches and only accept supported stores', () => {
  assert.equal(shops.searchUrl('target', ' milk & eggs '), 'https://www.target.com/s?searchTerm=milk%20%26%20eggs');
  assert.equal(shops.searchUrl('walmart', 'milk'), wm.searchUrl('milk'));
  assert.equal(shops.searchUrl('unknown', 'milk'), '');
  const list = { id: 'cl-a', name: 'Food', store: 'target' };
  assert.deepEqual(shops.withStore(list, 'walmart'), { ...list, store: 'walmart' });
  assert.deepEqual(shops.withStore(list, ''), { id: 'cl-a', name: 'Food', store: '' });
  assert.equal(shops.searchUrl('giant-eagle', 'milk'), 'https://www.gianteagle.com/grocery/search?q=milk');
  assert.equal(shops.searchUrl('kroger', 'eggs'), 'https://www.kroger.com/search?query=eggs');
  assert.equal(list.store, 'target');
});

test('Store shopping (Walmart and every other store list) opens a separate tab without navigating Home Base, including on Android', () => {
  const app = plainSource(readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const fn = app.match(/function openStore\(storeId, step\) \{[\s\S]*?\n\}/)[0];
  for (const userAgent of ['Desktop Chrome', 'Android Chrome']) {
    const calls = [];
    const location = { href: 'https://homebase.example/#/lists' };
    const context = { shopstores: shops, navigator: { userAgent }, location, window: { open: (...args) => { calls.push(args); return null; } } };
    runInNewContext(fn + '; openStore("walmart", { kind: "search", q: "milk" }); openStore("walmart", { kind: "cart", url: "https://www.walmart.com/cart" }); openStore("target", { kind: "search", q: "milk" });', context);
    assert.deepEqual(calls, [[wm.searchUrl('milk'), '_blank', 'noopener'], ['https://www.walmart.com/cart', '_blank', 'noopener'], [shops.searchUrl('target', 'milk'), '_blank', 'noopener']]);
    assert.equal(location.href, 'https://homebase.example/#/lists');
  }
});

for (const [id, expected] of [
  ['costco', 'https://www.costco.com/s?keyword=milk%20%26%20eggs'],
  ['instacart', 'https://www.instacart.com/store/s?k=milk%20%26%20eggs'],
  ['shipt', 'https://www.shipt.com/shop'],
]) test(`${id}: store lists keep shopping progress and open a separate tab`, () => {
  assert.equal(shops.searchUrl(id, ' milk & eggs '), expected);
  assert.equal(shops.withStore({ id: 'cl-a' }, id).store, id);
  const app = plainSource(readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  const fn = app.match(/function openStore\(storeId, step\) \{[\s\S]*?\n\}/)[0];
  const calls = [];
  runInNewContext(fn + `;openStore('${id}', {kind:'search',q:'milk & eggs'});`, { shopstores: shops, window: { open: (...args) => calls.push(args) } });
  assert.deepEqual(calls, [[expected, '_blank', 'noopener']]);
  const queue = wm.shopQueue([{ id: 'a', name: 'milk', qty: 2 }, { id: 'b', name: 'eggs', qty: 1 }], () => null, wm.cartUrl);
  const run = wm.markNext(wm.newRun(queue)).run;
  assert.equal(wm.runView(run, queue).opened, 1);
  assert.equal(wm.runView(run, queue).next.label, 'eggs');
  assert.equal(wm.markNext(wm.newRun(queue)).step.q, 'milk');
});

const items = (names) => names.map((n, i) => ({ id: 'g' + i, name: n, qty: 1 }));
const noMatch = () => null; const cart = () => 'https://walmart.example/cart';

test('walmart Open next: the bar shows whenever there are open items, even with no run', () => {
  const open = items(['milk', 'eggs', 'bread']); const fresh = wm.shopQueue(open, noMatch, cart);
  const v = wm.runView(null, fresh);
  assert.equal(v.show, true); assert.equal(v.active, false); assert.equal(v.next.label, 'milk'); assert.equal(v.opened, 0); assert.equal(v.total, 3);
  assert.equal(wm.runView(null, []).show, false, 'hidden only when nothing is open');
});
test('walmart Open next: steps through, then "All N opened" and Start over', () => {
  const open = items(['milk', 'eggs']); const fresh = wm.shopQueue(open, noMatch, cart);
  let run = wm.newRun(fresh); let r = wm.markNext(run); run = r.run; assert.equal(r.step.label, 'milk');
  let v = wm.runView(run, fresh); assert.deepEqual([v.opened, v.total, v.next.label, v.allOpened], [1, 2, 'eggs', false]);
  r = wm.markNext(run); run = r.run; v = wm.runView(run, fresh); assert.equal(v.allOpened, true); assert.equal(v.show, true); assert.equal(v.opened, 2);
  assert.equal(wm.markNext(run).step, null);
  const again = wm.markNext(wm.newRun(fresh)); assert.equal(again.step.label, 'milk', 'Start over restarts from the first open item');
});
test('walmart Open next: done items drop out, items added mid-run are appended', () => {
  let open = items(['milk', 'eggs', 'bread']); let run = wm.markNext(wm.newRun(wm.shopQueue(open, noMatch, cart))).run;
  open = open.filter((g) => g.name !== 'eggs').concat([{ id: 'g9', name: 'apples', qty: 1 }]);
  const fresh = wm.shopQueue(open, noMatch, cart);
  run = wm.reconcileRun(run, fresh, open.map((g) => g.id));
  assert.deepEqual(run.queue.map((s) => [s.label, s.opened]), [['milk', true], ['bread', false], ['apples', false]]);
  assert.equal(wm.runView(run, fresh).next.label, 'bread');
  assert.equal(wm.reconcileRun(run, [], []), null, 'no open items → no run');
});
test('shopping Open next uses renamed pending items without reopening completed steps', () => {
  const open = items(['milk', 'eggs']);
  const run = wm.markNext(wm.newRun(wm.shopQueue(open, noMatch, cart))).run;
  const fresh = wm.shopQueue(open.map((g) => ({ ...g, name: g.name === 'eggs' ? 'bread' : 'oat milk' })), noMatch, cart);
  const updated = wm.reconcileRun(run, fresh, open.map((g) => g.id));
  assert.deepEqual(updated.queue.map((s) => [s.q, s.opened]), [['milk', true], ['bread', false]]);
  assert.equal(wm.markNext(updated).step.label, 'bread');
});
test('walmart Open next: stored safely in localStorage shape, old sessionStorage shape still reads', () => {
  assert.equal(wm.loadRun('not json'), null); assert.equal(wm.loadRun(null), null); assert.equal(wm.loadRun('{"queue":5}'), null);
  const old = wm.loadRun(JSON.stringify({ queue: [{ kind: 'search', q: 'milk', label: 'milk', ids: ['g0'] }, { kind: 'search', q: 'eggs', label: 'eggs', ids: ['g1'] }], i: 0 }));
  assert.deepEqual(old.queue.map((s) => s.opened), [true, false]);
});
test('walmart auto-return: back to the Walmart tab within 2 hours, never interrupting', () => {
  const now = 1_800_000_000_000; const base = { active: { at: now - 10 * 60e3 }, now, openCount: 3, allOpened: false, sheetOpen: false, inputFocused: false, onWalmartTab: false };
  assert.equal(wm.shouldReturn(base), true);
  assert.equal(wm.shouldReturn({ ...base, active: { at: now - 2 * 3600e3 - 1 } }), false, 'older than 2 hours');
  assert.equal(wm.shouldReturn({ ...base, active: { at: now - 2 * 3600e3 + 1000 } }), true);
  assert.equal(wm.shouldReturn({ ...base, active: null }), false, 'stopped (no active run)');
  assert.equal(wm.shouldReturn({ ...base, allOpened: true }), false, 'finished');
  assert.equal(wm.shouldReturn({ ...base, openCount: 0 }), false, 'nothing left');
  assert.equal(wm.shouldReturn({ ...base, sheetOpen: true }), false, 'a sheet is open');
  assert.equal(wm.shouldReturn({ ...base, inputFocused: true }), false, 'typing');
  assert.equal(wm.shouldReturn({ ...base, onWalmartTab: true }), false, 'already there');
  assert.equal(wm.shouldReturn({ ...base, active: { at: 'x' } }), false);
});
test('walmart: the run lives in localStorage and Stop clears the active run', async () => {
  const fs = await import('node:fs'); const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  // Dec 20 2026: one run per store list (storeRunKey); the old Walmart run key is carried over once, then removed.
  assert.match(app, /localStorage\.setItem\(storeRunKey\(list, integration\), JSON\.stringify\(run\)\)/); assert.ok(!/sessionStorage\.setItem\(/.test(app));
  assert.match(app, /localStorage\.removeItem\(storeRunKey\(list, integration\)\); localStorage\.removeItem\(walmart\.RUN_ACTIVE_KEY\)/);
  assert.match(app, /localStorage\.setItem\(walmart\.RUN_ACTIVE_KEY, JSON\.stringify\(\{ at: Date\.now\(\), list \}\)\)/);
  assert.match(app, /addEventListener\('pageshow'/);
});

test('walmart bar: before a run it is the Shop pill; a run turns it into Open next (Esti, Nov 8 10:44 AM)', () => {
  const open = items(['milk', 'eggs']); const fresh = wm.shopQueue(open, noMatch, cart);
  assert.equal(wm.runView(null, fresh).shop, true, 'no run: Shop pill');
  const run = wm.markNext(wm.newRun(fresh)).run;
  assert.equal(wm.runView(run, fresh).shop, false, 'a run: the Open next bar');
});


test('nearby unconnected grocery shops remain visible, deduplicated and within 15 miles', () => {
  const places = [{ name: 'Walmart Supercenter', mi: 1 }, { name: 'Local Grocery', mi: 3 }, { name: 'local grocery', mi: 4 }, { name: 'Corner Market', mi: 2 }, { name: 'Far Grocery', mi: 16 }, { name: 'Missing distance' }];
  assert.deepEqual(shops.otherNearbyStores(places).map((p) => p.name), ['Corner Market', 'Local Grocery']);
  assert.equal(shops.searchUrl('Local Grocery', 'milk'), '', 'unconnected shops never get a made-up integration');
});
