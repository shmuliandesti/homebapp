import test from 'node:test';
import assert from 'node:assert/strict';
import * as bd from '../public/js/braindump.js';
import { detectTime, stripTime } from '../public/js/timeparse.js';
import { guessAisle } from '../public/js/seed.js';
const opts = { today: '2026-11-09', aisleOf: guessAisle, detectTime, stripTime, names: [{ id: 'm1', name: 'Miri' }] };
test('days: Tues from a Monday, today, tomorrow', () => {
  assert.equal(bd.findDay('call dentist Tues', '2026-11-09').date, '2026-11-10');
  assert.equal(bd.findDay('dinner tonight', '2026-11-09').date, '2026-11-09');
  assert.equal(bd.findDay('x tomorrow', '2026-11-09').date, '2026-11-10');
  assert.equal(bd.findDay('party monday', '2026-11-09').date, '2026-11-09');
  assert.equal(bd.findDay('party 11/20', '2026-11-09').date, '2026-11-20');
});
test('the mockup example sorts into grocery, to-do and calendar', () => {
  const r = bd.sortDump('Need milk and eggs, call the dentist Tues, Miri play date Thurs 4pm', opts);
  assert.deepEqual(r[0], { kind: 'grocery', items: ['Milk', 'Eggs'] });
  assert.deepEqual(r[1], { kind: 'todo', title: 'Call the dentist', due: '2026-11-10' });
  assert.equal(r[2].kind, 'event'); assert.equal(r[2].date, '2026-11-12'); assert.equal(r[2].start, '16:00'); assert.deepEqual(r[2].who, ['m1']);
  assert.equal(r[2].title, 'Miri play date');
});
test('plain food words go to grocery, other things to to-dos', () => {
  assert.equal(bd.classify('bananas', opts).kind, 'grocery');
  assert.equal(bd.classify('pick up dry cleaning friday', opts).kind, 'todo');
  assert.equal(bd.classify('pick up dry cleaning friday', opts).due, '2026-11-13');
});

test('voice style: "and call ..." starts a new piece', () => {
  const r = bd.sortDump('need bananas and call the plumber friday', opts);
  assert.deepEqual(r[0], { kind: 'grocery', items: ['Bananas'] });
  assert.equal(r[1].kind, 'todo'); assert.equal(r[1].title, 'Call the plumber'); assert.equal(r[1].due, '2026-11-13');
});

test('Android repeats the growing sentence: keep the last version only', () => {
  assert.equal(bd.speechText(['drive', 'drive to', 'drive to doctor']), 'drive to doctor');
  assert.equal(bd.speechText(['testing 1 2 3', 'testing 1 2 3 I want', 'testing 1 2 3 I want to be able to']), 'testing 1 2 3 I want to be able to');
  assert.equal(bd.speechText(['need milk', 'call mom']), 'need milk call mom');
  assert.equal(bd.speechText(['drive to doctor', 'drive to']), 'drive to doctor');
});

// ---- the assistant: what it proposes is checked before the family sees it
const ctx = { today: '2026-12-20', memberIds: ['m1', 'm2'], listIds: ['grocery', 'walmart', 'cl-1'] };
test('assistant plan: the owner example becomes three separate things', () => {
  const p = bd.cleanPlan({ reply: 'Got it! I’ve organized that into three things for you.', closing: 'Does everything look right?', actions: [
    { kind: 'shopping', title: 'Milk and eggs', items: ['milk', 'eggs'], list_id: 'walmart', date: '', start: '', end: '', who: [] },
    { kind: 'event', title: 'Harrison’s dentist appointment', items: [], list_id: '', date: '2026-12-22', start: '16:00', end: '', who: ['m1'] },
    { kind: 'todo', title: 'make lasagna', items: [], list_id: '', date: '', start: '', end: '', who: [] },
  ] }, ctx);
  assert.equal(p.reply, 'Got it! I’ve organized that into three things for you.');
  assert.deepEqual(p.actions, [
    { kind: 'shopping', items: ['Milk', 'Eggs'], list: 'walmart' },
    { kind: 'event', title: 'Harrison’s dentist appointment', date: '2026-12-22', start: '16:00', end: '', allDay: false, who: ['m1'] },
    { kind: 'todo', title: 'Make lasagna', due: '', who: '' },
  ]);
});
test('assistant plan: unknown lists, people, dates and times never reach the preview', () => {
  const p = bd.cleanPlan({ actions: [
    { kind: 'shopping', items: ['Bread', 'bread', ' '], list_id: 'costco' },
    { kind: 'shopping', items: ['Jam'], list_id: 'nope' },
    { kind: 'event', title: 'Party', date: '2026-02-31', start: '25:00', end: '09:00', who: ['stranger'] },
    { kind: 'todo', title: '', date: '2026-12-21' },
    { kind: 'delete-everything', title: 'x' },
    { kind: 'shopping', items: [] },
  ] }, ctx);
  assert.deepEqual(p.actions, [
    { kind: 'shopping', items: ['Bread', 'Jam'], list: 'grocery' },
    { kind: 'event', title: 'Party', date: '2026-12-20', start: '', end: '', allDay: true, who: ['family'] },
  ]);
  assert.equal(bd.cleanPlan(null, ctx).actions.length, 0);
  assert.equal(bd.cleanPlan({ actions: [] }, ctx).closing, 'Want to try again?');
});
test('assistant plan: an event without an end lasts an hour, never past midnight', () => {
  assert.equal(bd.endOf('16:00'), '17:00');
  assert.equal(bd.endOf('23:30'), '23:59');
});
