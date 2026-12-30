// Family badges: when each kind is earned, that nothing is lost by missing a day, and what a parent decides sticks.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from '../public/js/badges.js';
import { mergeDocs, emptyDoc, COLLECTIONS } from '../public/js/store.js';

const T = '2026-12-29'; const at = (d, h = 14) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();   // a Tuesday; its week starts Dec 27
const ctx = (o = {}) => ({ today: T, jewish: true, people: ['k'], badges: [], log: [], chores: [], grocery: [], lists: [], todos: [], leftovers: [], holidays: [], candles: null, rowsOn: () => [], choreOn: () => false, fullyDone: () => false, dinnerOn: () => false, ticksAll: [], awardsAll: [], ...o });
const did = (n, d = T, h = 14, choreId = 'c') => ({ id: `${choreId}|${d}|${n}`, kidId: 'k', choreId, date: d, stars: 1, updatedAt: at(d, h) });
const got = (r) => r.awards.map((a) => a.id).sort();

test('badges: chores add up through the levels, and missed days take nothing away', () => {
  const log = [...Array(10)].map((_, i) => did(i, `2026-${String(i + 1).padStart(2, '0')}-02`));
  assert.deepEqual(got(b.evaluate(ctx({ log }))).filter((x) => x.includes('helping')), ['auto|helping|k|1', 'auto|helping|k|10']);
  assert.deepEqual(b.progress(b.BADGES.find((x) => x.id === 'helping'), 10), { count: 10, level: 2, reached: 10, next: 25 });
});
test('badges: unticking a chore the same day takes its badge back, an older badge stays, and it can be earned again', () => {
  const a = { id: 'auto|helping|k|1', badge: 'helping', who: 'k', tier: 1, auto: true };
  assert.deepEqual(b.evaluate(ctx({ awardsAll: [{ ...a, date: T }] })).dropAwards, [a.id]);
  assert.deepEqual(b.evaluate(ctx({ awardsAll: [{ ...a, date: '2026-12-20' }] })).dropAwards, []);
  assert.ok(got(b.evaluate(ctx({ log: [did(1)], awardsAll: [{ id: a.id, deleted: true }] }))).includes(a.id));
});
test('badges: one a parent removed does not come back by itself', () => {
  assert.ok(!got(b.evaluate(ctx({ log: [did(1)], awardsAll: [{ id: 'auto|helping|k|1', deleted: true, off: true }] }))).includes('auto|helping|k|1'));
});
test('badges: early means before 9 on the day itself', () => {
  const n = (log) => b.countFor('early', 'k', { log });
  assert.equal(n([did(1, T, 8)]), 1); assert.equal(n([did(1, T, 9)]), 0); assert.equal(n([{ ...did(1, T, 8), updatedAt: at('2026-12-30', 8) }]), 0);
});
test('badges: Full House needs everyone, and at least two chores', () => {
  const rows = (...done) => ({ rowsOn: (d) => (d === T ? done.map((x, i) => ({ c: { id: 'c' + i }, done: x })) : []) });
  const has = (o) => b.familyTicks(ctx(o)).some((x) => x.id === `full|family|${T}`);
  assert.ok(has(rows(true, true))); assert.ok(!has(rows(true, false))); assert.ok(!has(rows(true)));
});
test('badges: a family badge goes back when one of its chores is unticked today', () => {
  const tick = { id: `full|family|${T}`, on: T, by: ['x'] };
  assert.deepEqual(b.evaluate(ctx({ ticksAll: [tick] })).dropTicks, [tick.id]);
  assert.deepEqual(b.evaluate(ctx({ ticksAll: [{ ...tick, on: '2026-12-28' }] })).dropTicks, []);
});
test('badges: Smooth Morning is before noon', () => {
  const c = { id: 'm', time: '07:00', steps: [{ title: 'Dress' }] };
  const run = (h) => b.familyTicks(ctx({ rowsOn: (d) => (d === T ? [{ c, done: true }] : []), log: [did(1, T, h, 'm')] })).some((x) => x.id.startsWith('morning'));
  assert.ok(run(8)); assert.ok(!run(12));
});
test('badges: dinner and leftovers are judged on a whole finished week', () => {
  const has = (o, k) => b.familyTicks(ctx(o)).some((x) => x.id === `${k}|family|2026-12-20`);
  assert.ok(has({ dinnerOn: () => true }, 'table')); assert.ok(!has({ dinnerOn: (d) => d !== '2026-12-23' }, 'table'));
  const used = { done: true, usedOn: '2026-12-22', useBy: '2026-12-23' };
  assert.ok(has({ leftovers: [used] }, 'leftovers')); assert.ok(!has({ leftovers: [used, { done: false, useBy: '2026-12-24' }] }, 'leftovers'));
});
test('badges: Shabbos Ready is before candle lighting, only with Jewish features on, and only for this week’s list', () => {
  const fri = '2027-01-01'; const list = { id: 'l', name: 'Anything', fromTemplate: 'tpl-friday' };
  const run = (time, o = {}) => b.familyTicks(ctx({ today: fri, lists: [list], candles: { date: fri, time: '16:50' }, grocery: [{ id: 'g', list: 'l', done: true, updatedAt: new Date(time).getTime() }], ...o })).some((x) => x.id === `shabbos|family|${fri}`);
  assert.ok(run(`${fri}T16:49:00`)); assert.ok(!run(`${fri}T16:51:00`)); assert.ok(!run(`${fri}T12:00:00`, { jewish: false })); assert.ok(!run('2026-12-25T12:00:00'));
});
test('badges: Yom Tov Ready needs the whole list before the holiday starts', () => {
  const run = (day, done = true) => b.familyTicks(ctx({ holidays: [{ id: 'h', start: '2026-12-29' }], todos: [{ id: 't', listId: 'hol:h', done, updatedAt: at(day) }] })).some((x) => x.id === 'yomtov|family|h');
  assert.ok(run('2026-12-28')); assert.ok(!run('2026-12-29')); assert.ok(!run('2026-12-28', false));
});
test('badges: Jewish badges hide when Jewish features are off, on shelves too', () => {
  assert.ok(!b.allBadges([], false).some((x) => ['erev', 'challah', 'shabbos', 'yomtov'].includes(x.id)));
  assert.equal(b.shelf([{ badge: 'erev', who: 'k', tier: 1 }], 'k', [], false).length, 0);
});
test('badges: kitchen, challah and guest chores are known by their words, in every language', () => {
  for (const [k, ...ws] of [['kitchen', 'Set the table', 'Wash dishes', 'Poner la mesa', 'שטעל דעם טיש', 'לערוך שולחן', 'Помыть посуду'], ['challah', 'Bake challah', 'חלה באקן', 'Купить халу'], ['guest', 'Beds for guests', 'אורחים', 'Комната для гостей']]) for (const title of ws) assert.ok(b.matchesWord(k, { title }), `${k}: ${title}`);
  assert.ok(!b.matchesWord('kitchen', { title: 'Feed the stable cat' })); assert.ok(!b.matchesWord('challah', { title: 'Sweep the hall' }));
});
test('badges: a deleted custom badge stays readable where it was earned', () => {
  const r = b.shelf([{ badge: 'x', who: 'k', name: 'Bedtime Champ', emoji: '🛏️' }], 'k', []);
  assert.equal(r[0].badge.name, 'Bedtime Champ'); assert.ok(b.cleanCustom({ name: ' ' }).error);
});
test('badges: awards from two devices are both kept, and a removal wins over an older copy', () => {
  for (const c of ['badges', 'badgeTicks', 'badgeAwards']) assert.ok(COLLECTIONS.includes(c));
  const doc = (rows) => ({ ...emptyDoc(), badgeAwards: rows });
  assert.equal(mergeDocs(doc([{ id: 'a', updatedAt: 1 }]), doc([{ id: 'b', updatedAt: 1 }])).badgeAwards.length, 2);
  assert.equal(mergeDocs(doc([{ id: 'a', updatedAt: 1 }]), doc([{ id: 'a', deleted: true, off: true, updatedAt: 2 }])).badgeAwards[0].off, true);
});

test('badges: earning a routine is remembered when its steps or title change', () => {
 const log = [{ ...did(1), badgeKinds: ['helping', 'routine', 'kitchen'], completedAt: at(T, 8) }];
 assert.equal(b.countFor('routine', 'k', { log }), 1); assert.equal(b.countFor('kitchen', 'k', { log }), 1);
 assert.equal(b.countFor('early', 'k', { log: log.map((s) => ({ ...s, updatedAt: at(T, 16) })) }), 1);
});
test('badges: a missing candle-lighting time never makes up a deadline', () => {
 const d='2027-01-01';
 assert.ok(!b.familyTicks(ctx({today:d, lists:[{id:'l',fromTemplate:'tpl-friday'}],grocery:[{id:'g',list:'l',done:true,updatedAt:at(d,12)}]})).some((x)=>x.id.startsWith('shabbos')));
});

test('badges: adults get badges without stars and spending stars never counts as a chore', () => {
 const log=[{...did(1),kidId:'p',stars:0},{id:'reward',kidId:'p',rewardId:'r',stars:-3}];
 assert.equal(b.countFor('helping','p',{log}),1);
});
test('badges: weekly chores require every occurrence, including shared completions', () => {
 const cs=[{id:'a',freq:'weekly'},{id:'b',freq:'weekly'}];
 const run=(done)=>b.familyTicks(ctx({chores:cs,choreOn:(_,d)=>d==='2026-12-28',fullyDone:done})).some(x=>x.id==='weekend|family|2026-12-27');
 assert.ok(run(()=>true)); assert.ok(!run(c=>c.id==='a'));
});
test('badges: rechecking and merging the same award creates no duplicate', () => {
 const a={id:'auto|helping|k|1',badge:'helping',who:'k',tier:1,date:T,auto:true};
 assert.ok(!got(b.evaluate(ctx({log:[did(1)],awardsAll:[a]}))).includes(a.id));
 assert.equal(mergeDocs({badgeAwards:[{...a,updatedAt:1}]},{badgeAwards:[{...a,updatedAt:2}]}).badgeAwards.length,1);
});
