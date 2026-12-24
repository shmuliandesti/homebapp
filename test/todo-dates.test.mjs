import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtTodoDate, setJewishNames, today, parse } from '../public/js/util.js';

test('short to-do dates use the chosen weekday, month and day format', () => {
  assert.equal(fmtTodoDate('2026-12-22'), 'Tue, Dec 22');
  assert.equal(fmtTodoDate('2026-12-23'), 'Wed, Dec 23');
  assert.equal(fmtTodoDate('2027-01-05'), 'Tue, Jan 5');
  assert.equal(fmtTodoDate(''), '');
  assert.equal(fmtTodoDate(today()), parse(today()).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }));
});

test('short to-do dates keep Sat in Jewish mode', () => {
  setJewishNames(true);
  assert.equal(fmtTodoDate('2026-12-26'), 'Sat, Dec 26');
  setJewishNames(false);
  assert.equal(fmtTodoDate('2026-12-26'), 'Sat, Dec 26');
  setJewishNames(true);
});