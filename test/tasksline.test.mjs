import test from 'node:test';
import assert from 'node:assert/strict';
import * as cv from '../public/js/choreview.js';
test('time format with AM/PM', () => {
  assert.deepEqual(cv.fmtTime('07:00'), { t: '7:00', ap: 'AM' });
  assert.deepEqual(cv.fmtTime('19:30'), { t: '7:30', ap: 'PM' });
  assert.deepEqual(cv.fmtTime('00:15'), { t: '12:15', ap: 'AM' });
  assert.deepEqual(cv.fmtTime('12:00'), { t: '12:00', ap: 'PM' });
  assert.equal(cv.fmtTime(''), null); assert.equal(cv.fmtTime('25:00'), null);
});
test('split day: timed sorted, untimed to Anytime', () => {
  const r = (id, time) => ({ c: { id, title: id, time } });
  const s = cv.splitDay([r('a', '16:00'), r('b', ''), r('c', '7:00'), r('d')]);
  assert.deepEqual(s.timed.map((x) => x.c.id), ['c', 'a']);
  assert.deepEqual(s.anytime.map((x) => x.c.id), ['b', 'd']);
});
test('steps parse with optional emoji', () => {
  const st = cv.parseSteps('🪥 Brush teeth\nGet dressed\n\n👗Shoes');
  assert.deepEqual(st, [{ emoji: '🪥', title: 'Brush teeth' }, { emoji: '', title: 'Get dressed' }, { emoji: '👗', title: 'Shoes' }]);
});
