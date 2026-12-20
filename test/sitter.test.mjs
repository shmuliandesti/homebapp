import test from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../public/js/sitter.js';
test('tonight ends 6 AM tomorrow; 24h; 3 days', () => {
  const n = new Date(2026, 10, 9, 19, 0).getTime();
  assert.equal(new Date(s.expiryFor('tonight', n)).toString(), new Date(2026, 10, 10, 6, 0).toString());
  assert.equal(s.expiryFor('24h', n) - n, 86400000);
  const late = new Date(2026, 10, 10, 1, 0).getTime();
  assert.equal(new Date(s.expiryFor('tonight', late)).toString(), new Date(2026, 10, 10, 6, 0).toString());
});
test('link round trip and expiry', () => {
  const id = 'a'.repeat(64); const key = s.toUrlKey('ab+/cd' + 'x'.repeat(30) + '==');
  assert.deepEqual(s.parseLink('#/s/' + id + '/' + key), { id, key });
  assert.equal(s.parseLink('#/s/xyz/abc'), null);
  assert.equal(s.fromUrlKey(s.toUrlKey('ab+/cd==')), 'ab+/cd==');
  assert.equal(s.isExpired({ expiresAt: 10 }, 11), true); assert.equal(s.isExpired({ expiresAt: 10 }, 9), false);
});
test('snapshot carries only the page, steps split', () => {
  const snap = s.buildSnapshot({ familyName: 'S', kids: [{ name: 'Miri', color: 'x', id: 'secret' }], steps: [{ time: '19:00', text: 'Bed' }, { time: '', text: 'Fish' }, { text: '' }], info: { contacts: [{ label: 'Mom', phone: '773' }, { label: 'x' }] }, expiresAt: 5, nowMs: 1 });
  assert.deepEqual(snap.kids, [{ name: 'Miri', color: 'x' }]);
  assert.equal(snap.steps.length, 2); assert.equal(snap.info.contacts.length, 1); assert.equal(snap.info.emergency, '911');
  const sp = s.splitSteps(snap.steps); assert.equal(sp.timed[0].text, 'Bed'); assert.equal(sp.anytime[0].text, 'Fish');
});
test('from routines: evening only', () => {
  const r = s.fromRoutines([{ kidName: 'Miri', c: { title: 'Bedtime routine', time: '19:00', emoji: '🌙', steps: [{ title: 'Bath' }, { title: 'Books' }] } }, { kidName: 'Miri', c: { title: 'Morning', time: '07:00' } }]);
  assert.deepEqual(r, [{ time: '19:00', emoji: '🌙', text: 'Miri: Bedtime routine (Bath, Books)' }]);
});
