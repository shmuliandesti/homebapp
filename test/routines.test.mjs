// Routines: real chores grouped together, and old "chore with steps" routines carried over without losing anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as r from '../public/js/routines.js';
import { countFor } from '../public/js/badges.js';
import { mergeDocs, emptyDoc, COLLECTIONS } from '../public/js/store.js';

const T = '2026-12-30'; const kid = (id) => id.startsWith('k');
const old = (o = {}) => ({ id: 'm', title: 'Morning', emoji: '☀️', kidId: 'k1', stars: 2, freq: 'daily', days: [], time: '07:00', steps: [{ emoji: '🪥', title: 'Teeth' }, { emoji: '', title: 'Dress' }, { emoji: '', title: 'Shoes' }], updatedAt: 100, ...o });
const opts = { today: T, isKid: kid, kinds: () => [] };
const split = (o, oo = opts) => { const d = { ...emptyDoc(), ...o }; return { ...d, ...r.splitOldRoutines(d, oo) }; };
const live = (l) => l.filter((x) => !x.deleted); const stars = (log) => live(log).reduce((n, s) => n + s.stars, 0);

test('routines: an old routine becomes a group of real chores worth the same stars', () => {
  const d = split({ chores: [old(), { id: 'x', title: 'Toys', stars: 1, updatedAt: 1 }] });
  assert.deepEqual(live(d.routines).map((x) => [x.id, x.title, x.time]), [['m', 'Morning', '07:00']]);
  assert.deepEqual(r.choresOf(d.chores, 'm').map((c) => [c.title, c.emoji, c.kidId, c.time]), [['Teeth', '🪥', 'k1', '07:00'], ['Dress', '', 'k1', '07:00'], ['Shoes', '', 'k1', '07:00']]);
  assert.equal(r.choresOf(d.chores, 'm').reduce((n, c) => n + r.choreStars(c), 0), 2);
  assert.ok(live(d.chores).some((c) => c.id === 'x')); assert.equal(r.splitOldRoutines(d, opts), null);
});
test('routines: star totals, redeemed stars and badge counts stay the same after the change', () => {
  const starLog = [{ id: `m|${T}`, choreId: 'm', kidId: 'k1', date: T, stars: 2, updatedAt: 5 }, { id: 'm|2026-12-29', choreId: 'm', kidId: 'k1', date: '2026-12-29', stars: 2, updatedAt: 5 }, { id: 'm|2026-01-02', choreId: 'm', kidId: 'k1', date: '2026-01-02', stars: 2, updatedAt: 5 }, { id: 'rw', kidId: 'k1', rewardId: 'a', date: T, stars: -3, updatedAt: 5 }];
  const d = split({ chores: [old()], starLog });
  assert.equal(stars(d.starLog), stars(starLog)); assert.equal(stars(d.starLog), 3);
  assert.equal(countFor('helping', 'k1', { log: d.starLog, chores: d.chores, routines: d.routines }), 3);
  assert.equal(countFor('routine', 'k1', { log: d.starLog, chores: d.chores, routines: d.routines }), 3);
});
test('routines: each person’s half-finished routine today stays half finished', () => {
  const d = split({ chores: [old({ kidIds: ['k1', 'k2'], completionMode: 'each' })], stepTicks: [{ id: `${T}|m|k1#0`, updatedAt: 9 }, { id: `${T}|m|k2#1`, updatedAt: 9 }, { id: '2026-12-29|m|k1#2', updatedAt: 9 }] });
  assert.deepEqual(live(d.starLog).map((s) => [s.choreId, s.kidId, s.date]).sort(), [['m~0', 'k1', T], ['m~1', 'k2', T]]);
});
test('routines: two devices make the same change, and a later edit wins', () => {
  assert.ok(COLLECTIONS.includes('routines'));
  const a = split({ chores: [old()] }); const b = split({ chores: [old()] });
  b.chores = b.chores.map((c) => (c.id === 'm~0' ? { ...c, title: 'Brush well', updatedAt: 500 } : c));
  const m = mergeDocs(a, b);
  assert.deepEqual(r.choresOf(m.chores, 'm').map((c) => c.title), ['Brush well', 'Dress', 'Shoes']); assert.equal(live(m.routines).length, 1);
});
test('routines: changing a routine moves the chores that follow it, not one with its own time', () => {
  const before = { kidId: 'k1', freq: 'daily', time: '07:00' }; const after = { ...before, kidId: 'k2', kidIds: ['k2'], time: '08:00' };
  const [a, b] = [{ ...before, title: 'a' }, { ...before, title: 'b', time: '07:30' }].map((c) => r.followRoutine(c, before, after));
  assert.deepEqual([a.kidId, a.time, b.kidId, b.time], ['k2', '08:00', 'k2', '07:30']); assert.ok(r.follows(a, after) && !r.follows(b, after));
});
test('routines: one block per person, done only when every chore is, and hidden only then', () => {
  const c = (id, routineId = '', o = 0) => ({ id, title: id, routineId, routineOrder: o, kidId: 'k1' });
  const row = (x, who, done) => ({ c: x, k: { id: who }, personId: who, done });
  const list = r.blocks([row(c('b', 'm', 1), 'k1', false), row(c('a', 'm', 0), 'k1', true), row(c('a', 'm', 0), 'k2', true), row(c('solo'), 'k1', true), row(c('lost', 'gone'), 'k1', false)], [{ id: 'm', title: 'Morning' }]);
  assert.deepEqual(list.map((b) => [b.c.title, b.done, b.rows.map((x) => x.c.id).join()]), [['Morning', false, 'a,b'], ['Morning', true, 'a'], ['solo', true, 'solo'], ['lost', false, 'lost']]);
  assert.deepEqual(r.visibleBlocks(list).map((b) => b.c.title), ['Morning', 'lost']); assert.equal(r.visibleBlocks(list, true).length, 4);
});
test('routines: kid mode shows a routine’s chores in order and leaves out finished ones', () => {
  const rows = [{ c: { id: 'x', title: 'Toys', time: '' } }, { c: { id: 'b', title: 'Dress', time: '07:00', routineId: 'm', routineOrder: 1 } }, { c: { id: 'a', title: 'Teeth', time: '07:00', routineId: 'm', routineOrder: 0 }, done: true }].map((x) => ({ done: false, k: { id: 'k1' }, personId: 'k1', ...x }));
  assert.deepEqual(r.kidQueue(rows, [{ id: 'm', title: 'Morning' }]).map((s) => [s.title, s.n, s.of]), [['Dress', 2, 2], ['Toys', 0, 0]]);
});
test('routines: the card shows the routine’s time, never one chore’s own time as if it were everyone’s', () => {
  const at = (time, ...times) => r.blocks(times.map((x, i) => ({ c: { id: 'c' + i, title: 'c', routineId: 'm', time: x }, k: { id: 'k1' }, personId: 'k1', done: false })), [{ id: 'm', title: 'M', time }])[0].c.time;
  assert.equal(at('07:00', '07:00', '06:30'), '07:00'); assert.equal(at('', '', '20:15'), ''); assert.equal(at('07:00', '09:00', '08:00'), '08:00');
});
