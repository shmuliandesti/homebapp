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
