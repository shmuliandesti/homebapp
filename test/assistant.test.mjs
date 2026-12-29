import { plainSource } from './plain-source.mjs';
// Brain Dump family assistant (Dec 24): the rules the owner asked for, from her own wording.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as asst from '../public/js/assistant.js';
import { mergeDocs, COLLECTIONS } from '../public/js/store.js';
import { ticksOn, tickChanges, pruneTicks } from '../public/js/choreview.js';
import { remindChoices, dueReminders } from '../public/js/extras.js';

const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
const doc = () => ({
  family: { name: 'Shteierman', zip: '11230', token: 'SECRET-FAMILY-TOKEN' },
  ynabToken: 'SECRET-BUDGET-TOKEN',
  members: [{ id: 'p1', name: 'Esti', role: 'parent' }, { id: 'k1', name: 'Noah', role: 'kid' }, { id: 'k2', name: 'Lily', role: 'kid' }],
  events: [{ id: 'e1', title: 'Dentist', date: '2026-12-28', start: '15:00', end: '16:00', who: ['k1'], remind: 60 }],
  grocery: [{ id: 'g1', name: 'Milk', list: 'grocery', done: false }],
  todos: [{ id: 't1', title: 'Call plumber', done: false }],
  chores: [{ id: 'c1', title: 'Set table', kidId: 'k1', stars: 1, freq: 'daily' }, { id: 'c2', title: 'Feed fish', kidId: 'k2', stars: 2, freq: 'daily' }, { id: 'r1', title: 'Morning', kidId: 'k1', stars: 1, steps: [{ title: 'Brush teeth' }] }],
  rewards: [{ id: 'rw1', title: 'Ice cream', cost: 5, kids: [] }],
  budgets: [{ id: 'b1', category: 'Groceries', amount: 800, token: 'SECRET-BUDGET-TOKEN' }],
  spend: [{ id: 's1', amount: 45, category: 'Groceries', date: '2026-12-20' }],
  sitter: [{ id: 'st1', kind: 'step', text: 'Bath at 7', time: '19:00' }, { id: 'l1', kind: 'link', vid: 'SECRET-LINK-ID', rawKey: 'SECRET-LINK-KEY', expiresAt: 9e15 }],
});
const base = { today: '2026-12-24', now: '09:00', weekday: 'Thursday', stars: () => 7 };
const ctx = (over = {}) => ({
  today: '2026-12-24', memberIds: ['p1', 'k1', 'k2'], kidIds: ['k1', 'k2'], listIds: ['grocery', 'cl-walmart'], slotKeys: ['breakfast', 'lunch', 'dinner'],
  find: (kind, id) => { const c = asst.KIND_COLLECTION[kind]; return (c && doc()[c] || []).find((x) => x.id === id) || null; },
  openNames: (list) => new Set(list === 'grocery' ? ['milk'] : []), stars: () => 7, viewer: { id: 'p1', role: 'parent' }, ...over,
});
const blank = { op: 'add', kind: 'todo', target_id: '', title: '', items: [], list_id: '', date: '', start: '', end: '', who: [], reminder_minutes: 0, stars: 0, days: [], steps: [], slot: '', done: false, notes: '' };

test('never sends the budget token, the passcode key or a sitter share link', () => {
  const c = asst.buildContext(doc(), { ...base, viewer: { id: 'p1', name: 'Esti', role: 'parent' } });
  const sent = JSON.stringify(c);
  for (const secret of ['SECRET-BUDGET-TOKEN', 'SECRET-FAMILY-TOKEN', 'SECRET-LINK-ID', 'SECRET-LINK-KEY', '11230']) assert.ok(!sent.includes(secret), secret);
  assert.ok(sent.includes('Bath at 7') && sent.includes('Dentist') && sent.includes('read_only'));
  // the page sends nothing but that context, the words, and a picture the person chose with its purpose
  assert.ok(!/fd\.append\('(?!context|audio|text|image|purpose)/.test(app));
});

test('a child’s device sends only that child’s chores, routines and stars: no budget, no links, no calendar', () => {
  const c = asst.buildContext(doc(), { ...base, viewer: { id: 'k1', name: 'Noah', role: 'child' } });
  const data = JSON.parse(c.data);
  assert.deepEqual(Object.keys(data).sort(), ['my_chores', 'my_routines', 'my_stars', 'rewards']);
  assert.deepEqual(data.my_chores.map((x) => x.title), ['Set table']);
  assert.deepEqual(data.my_routines.map((x) => x.title), ['Morning']);
  assert.ok(!c.data.includes('Feed fish') && !c.data.includes('Dentist') && !c.data.includes('800'));
});

test('a child may only tick their own chores and spend their own stars', () => {
  const kid = { viewer: { id: 'k1', role: 'child' } };
  const plan = asst.cleanPlan({ actions: [
    { ...blank, op: 'update', kind: 'chore', target_id: 'c1', done: true, stars: 50, title: 'Easy' },
    { ...blank, op: 'update', kind: 'chore', target_id: 'c2', done: true },
    { ...blank, kind: 'event', title: 'Party', date: '2026-12-26' },
    { ...blank, op: 'share', kind: 'sitter_guide' },
    { ...blank, op: 'redeem', kind: 'reward', target_id: 'rw1', who: ['k1'] },
    { ...blank, op: 'redeem', kind: 'reward', target_id: 'rw1', who: ['k2'] },
  ] }, ctx(kid));
  assert.deepEqual(plan.actions.map((a) => `${a.op} ${a.kind} ${a.id}`), ['update chore c1', 'redeem reward rw1']);
  assert.equal(plan.actions[1].kid, 'k1');
  assert.deepEqual(plan.actions[0].patch, { done: true });   // cannot give itself stars or rename the chore
  assert.equal(plan.skipped.length, 4);
  assert.ok(plan.skipped.every((s) => /parent/.test(s.reason)));
});

test('every grocery item is its own ticked row; one already on the list is not added again', () => {
  const plan = asst.cleanPlan({ actions: [{ ...blank, kind: 'shopping', items: ['bananas', 'Bread', 'milk', 'cereal', 'Bananas'] }] }, ctx());
  assert.deepEqual(plan.actions.map((a) => a.item), ['Bananas', 'Bread', 'Milk', 'Cereal']);
  const milk = plan.actions.find((a) => a.item === 'Milk');
  assert.equal(milk.already, true); assert.equal(milk.on, false);
  assert.equal(asst.selected(plan.actions).length, 3);
  assert.equal(asst.saveLabel(3), 'Save 3 selected');
  plan.actions[0].on = false;
  assert.equal(asst.saveLabel(asst.selected(plan.actions).length), 'Save 2 selected');
});

test('the acceptance message becomes an event with a 2-hour reminder, a dinner and undated to-dos', () => {
  const plan = asst.cleanPlan({ reply: 'Done. The $45 wasn’t recorded.', actions: [
    { ...blank, kind: 'event', title: 'Haircut', date: '2026-12-31', start: '16:00', reminder_minutes: 120 },
    { ...blank, kind: 'meal', title: 'Salmon', date: '2026-12-25', slot: 'dinner' },
    { ...blank, kind: 'todo', title: 'Clean the refrigerator' }, { ...blank, kind: 'todo', title: 'Take out the trash' }, { ...blank, kind: 'todo', title: 'Plan a family outing' },
  ], skipped: [{ name: '$45 on groceries', reason: 'Money is read-only here, so this wasn’t recorded.' }] }, ctx());
  const ev = plan.actions[0];
  assert.deepEqual([ev.date, ev.start, ev.remind, ev.allDay], ['2026-12-31', '16:00', 120, false]);
  assert.deepEqual([plan.actions[1].kind, plan.actions[1].slot, plan.actions[1].date], ['meal', 'dinner', '2026-12-25']);
  assert.deepEqual(plan.actions.filter((a) => a.kind === 'todo').map((a) => a.due), ['', '', '']);
  assert.match(plan.skipped[0].reason, /wasn’t recorded/);
  assert.ok(plan.actions.every((a) => a.on));
});

test('never invents a date: an event or dinner with no real day is named as not added', () => {
  const plan = asst.cleanPlan({ actions: [{ ...blank, kind: 'event', title: 'Zoo trip', date: 'soon' }, { ...blank, kind: 'meal', title: 'Tacos', date: '2026-02-31' }] }, ctx());
  assert.equal(plan.actions.length, 0);
  assert.deepEqual(plan.skipped.map((s) => s.name), ['Zoo trip', 'Tacos']);
});

test('undated tacos and pasta stay meals, never to-dos or guessed dates', () => {
  const plan = asst.cleanPlan({ actions: ['Tacos', 'Pasta'].map((title) => ({ ...blank, kind: 'meal', title, slot: 'dinner' })) }, ctx());
  assert.deepEqual(plan.actions.map((a) => [a.title, a.kind, a.date, a.slot, a.on]), [['Tacos', 'meal', '', 'dinner', true], ['Pasta', 'meal', '', 'dinner', true]]);
  assert.deepEqual(plan.skipped, []);
});

test('the assistant sees unscheduled meals for follow-ups, and can schedule the same item', () => {
  const idea = { id: 'idea-tacos', date: '', slot: 'dinner', foods: 'Tacos', title: 'Tacos' };
  const c = asst.buildContext({ ...doc(), mealPlan: [idea] }, { ...base, planName: (p) => p.foods });
  assert.deepEqual(JSON.parse(c.data).meal_plan, [{ id: 'idea-tacos', date: '', slot: 'dinner', food: 'Tacos', unscheduled: true }]);
  const plan = asst.cleanPlan({ actions: [{ ...blank, op: 'update', kind: 'meal', target_id: idea.id, date: '2026-12-29' }] }, ctx({ find: () => idea }));
  assert.deepEqual(plan.actions[0].patch, { date: '2026-12-29' });
  assert.equal(plan.actions[0].id, idea.id);
  assert.equal(plan.actions[0].title, 'Tacos');
});

test('a child cannot add an unscheduled meal', () => {
  const plan = asst.cleanPlan({ actions: [{ ...blank, kind: 'meal', title: 'Tacos' }] }, ctx({ viewer: { id: 'k1', role: 'child' } }));
  assert.deepEqual(plan.actions, []);
  assert.equal(plan.skipped[0].name, 'Tacos');
});

test('“the kids should clean” is one chore per child, 1 star by default; a chore with no child is not guessed', () => {
  const plan = asst.cleanPlan({ actions: [{ ...blank, kind: 'chore', title: 'Clean room', who: ['k1'] }, { ...blank, kind: 'chore', title: 'Clean room', who: ['k2'] }, { ...blank, kind: 'chore', title: 'Sweep' }] }, ctx());
  assert.deepEqual(plan.actions.map((a) => [a.kid, a.stars]), [['k1', 1], ['k2', 1]]);
  assert.equal(plan.skipped[0].name, 'Sweep');
});

test('deleting, removing a person, spending stars and sharing each need their own confirmation; adding does not', () => {
  const plan = asst.cleanPlan({ actions: [
    { ...blank, op: 'delete', kind: 'event', target_id: 'e1' }, { ...blank, op: 'delete', kind: 'person', target_id: 'k2' },
    { ...blank, op: 'redeem', kind: 'reward', target_id: 'rw1', who: ['k1'] }, { ...blank, op: 'share', kind: 'sitter_guide' },
    { ...blank, kind: 'todo', title: 'Buy stamps' }, { ...blank, op: 'update', kind: 'event', target_id: 'e1', date: '2026-12-25' },
  ] }, ctx());
  assert.deepEqual(plan.actions.map(asst.needsConfirm), [true, true, true, true, false, false]);
  assert.equal(plan.actions[0].title, 'Dentist');   // the confirmation names the real item
  assert.match(app, /asst\.needsConfirm\(a\) && !confirm\(bdConfirmText\(a\)\)/);
});

test('a change to something that does not exist, or spending stars a child does not have, is refused by name', () => {
  const plan = asst.cleanPlan({ actions: [{ ...blank, op: 'update', kind: 'event', target_id: 'nope', title: 'Recital', date: '2026-12-25' }, { ...blank, op: 'redeem', kind: 'reward', target_id: 'rw1', who: ['k1'] }] }, ctx({ stars: () => 2 }));
  assert.equal(plan.actions.length, 0);
  assert.deepEqual(plan.skipped.map((s) => s.name), ['Recital', 'Ice cream']);
});

test('moving an event keeps its id, so its reminder moves with it', () => {
  const plan = asst.cleanPlan({ actions: [{ ...blank, op: 'update', kind: 'event', target_id: 'e1', date: '2026-12-25' }] }, ctx());
  assert.deepEqual(plan.actions[0], { op: 'update', kind: 'event', id: 'e1', title: 'Dentist', patch: { date: '2026-12-25' }, done: false, kid: '', on: true });
  const at = (date) => dueReminders([{ id: 'e1', title: 'Dentist', on: date, start: '15:00', remind: 120 }], 0, 9e15)[0];
  assert.equal(at('2026-12-25').fire - at('2026-12-28').fire, -3 * 864e5);
  assert.equal(dueReminders([], 0, 9e15).length, 0);   // a deleted event has no reminder left to send
});

test('the recording counter reads “1:22 of 5:00” and stops at five minutes', () => {
  assert.equal(asst.counter(82), '1:22 of 5:00');
  assert.equal(asst.counter(0), '0:00 of 5:00');
  assert.equal(asst.counter(999), '5:00 of 5:00');
  assert.equal(asst.MAX_RECORD_SEC, 300);
});

test('“Remind me” offers two hours before, and keeps a time the assistant set', () => {
  assert.ok(remindChoices(0).some(([v, l]) => v === 120 && l === '2 hours before'));
  assert.ok(!remindChoices(0).some(([v]) => v === 0));
  assert.ok(remindChoices(180).some(([v, l]) => v === 180 && l === '3 hours before'));
});

test('routine steps ticked on two devices both survive syncing', () => {
  assert.ok(COLLECTIONS.includes('stepTicks'));
  const day = '2026-12-24';
  const a = { stepTicks: [{ id: `${day}|r1#0`, updatedAt: 10 }] };
  const b = { stepTicks: [{ id: `${day}|r1#1`, updatedAt: 12 }] };
  const merged = mergeDocs(a, b);
  assert.deepEqual([...ticksOn(merged.stepTicks, day)].sort(), ['r1#0', 'r1#1']);
  // unticking on one device wins when it is the newer change
  const c = mergeDocs(merged, { stepTicks: [{ id: `${day}|r1#0`, deleted: true, updatedAt: 20 }] });
  assert.deepEqual([...ticksOn(c.stepTicks, day)], ['r1#1']);
  assert.deepEqual(tickChanges(new Set(['r1#0']), new Set(['r1#1']), day), { add: [`${day}|r1#1`], remove: [`${day}|r1#0`] });
  assert.deepEqual(pruneTicks([{ id: '2026-12-01|r1#0' }, { id: '2026-12-20|r1#0' }], day).map((x) => x.id), ['2026-12-20|r1#0']);
});

test('locking the device forgets the family key kept for reminders and stops its notifications', async () => {
  const pushSrc = plainSource(fs.readFileSync(new URL('../public/js/push.js', import.meta.url), 'utf8'));
  assert.match(pushSrc, /export async function disable[\s\S]*rememberSession\(null\)[\s\S]*op: 'unsubscribe'[\s\S]*sub\.unsubscribe\(\)/);
  assert.match(app, /setSession\(null\);\n[^\n]*\n  push\.disable\(was, swReg\)\.finally/);
});

test('household proposals: template copies, event address/notes, and meal prep stay in review', () => {
  const ctx={today:'2026-12-25',memberIds:['mom'],kidIds:[],listIds:['grocery'],slotKeys:['dinner'],templates:[{id:'tpl-friday',name:'Friday checklist'}],viewer:{role:'parent'}};
  const plan=asst.cleanPlan({actions:[{kind:'template',op:'add',target_id:'tpl-friday',title:'This Friday'},{kind:'event',title:'Dentist',date:'2026-12-31',start:'16:00',location:'123 Main Street',notes:'Bring card'},{kind:'meal',title:'Salmon',date:'2027-01-01',slot:'dinner',notes:'Thaw salmon',prep_date:'2026-12-31',prep_time:'19:00'}]},ctx);
  assert.equal(plan.actions.length,3);assert.equal(plan.actions[0].id,'tpl-friday');assert.equal(plan.actions[1].location,'123 Main Street');assert.equal(plan.actions[1].notes,'Bring card');assert.deepEqual(plan.actions[2].prep,{text:'Thaw salmon',date:'2026-12-31',time:'19:00'});
});
