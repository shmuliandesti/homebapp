import test from 'node:test';
import assert from 'node:assert/strict';
import { choreEmoji, pickKid, kidModeProfile } from '../public/js/choreview.js';
test('chores: emoji shows only when one was chosen', () => {
  assert.equal(choreEmoji({ emoji: '🧸' }), '🧸');
  assert.equal(choreEmoji({ emoji: '' }), '');
  assert.equal(choreEmoji({}), '');
  assert.equal(choreEmoji({ emoji: '⭐' }), '');
  assert.equal(choreEmoji({ emoji: '  ' }), '');
});
test('chores: kid filter falls back to Everyone', () => {
  assert.equal(pickKid('a', ['a', 'b']), 'a');
  assert.equal(pickKid('gone', ['a']), '');
  assert.equal(pickKid('', ['a']), '');
});

import { rewardKids, saveKids, ringPct } from '../public/js/choreview.js';
test('Kid mode follows a child Simple-view profile only', () => {
  const people = [{ id: 'parent', role: 'parent' }, { id: 'child', role: 'kid' }, { id: 'gone', role: 'kid', deleted: true }];
  assert.equal(kidModeProfile('child', people)?.id, 'child');
  for (const id of ['', 'family', 'parent', 'gone', 'unknown']) assert.equal(kidModeProfile(id, people), null);
});

test('rewards: who can get it', () => {
  assert.deepEqual(rewardKids({}, ['a', 'b']), ['a', 'b']);
  assert.deepEqual(rewardKids({ kids: [] }, ['a', 'b']), ['a', 'b']);
  assert.deepEqual(rewardKids({ kids: ['b'] }, ['a', 'b']), ['b']);
  assert.deepEqual(rewardKids({ kids: ['gone'] }, ['a', 'b']), ['a', 'b']);
  assert.deepEqual(saveKids(['a', 'b'], ['a', 'b']), []);
  assert.deepEqual(saveKids([], ['a', 'b']), []);
  assert.deepEqual(saveKids(['b'], ['a', 'b']), ['b']);
});
test('rewards: ring fill', () => {
  assert.equal(ringPct(5, 10), 50);
  assert.equal(ringPct(12, 10), 100);
  assert.equal(ringPct(-3, 10), 0);
  assert.equal(ringPct(0, 0), 100);
});
