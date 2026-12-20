import test from 'node:test';
import assert from 'node:assert/strict';
import * as wm from '../public/js/walmart.js';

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
  const fs = await import('node:fs'); const app = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /localStorage\.setItem\(SHOP_KEY/); assert.ok(!/sessionStorage\.setItem\(SHOP_KEY/.test(app));
  assert.match(app, /'wm-stop': \(\) => \{ setShopRun\(null\); try \{ localStorage\.removeItem\(walmart\.RUN_ACTIVE_KEY\)/);
  assert.match(app, /addEventListener\('pageshow'/);
});

test('walmart bar: before a run it is the Shop pill; a run turns it into Open next (Esti, Nov 8 10:44 AM)', () => {
  const open = items(['milk', 'eggs']); const fresh = wm.shopQueue(open, noMatch, cart);
  assert.equal(wm.runView(null, fresh).shop, true, 'no run: Shop pill');
  const run = wm.markNext(wm.newRun(fresh)).run;
  assert.equal(wm.runView(run, fresh).shop, false, 'a run: the Open next bar');
});
