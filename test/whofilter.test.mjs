import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { toggleWho, eventShown, whoLabel, initialOf } from '../public/js/whofilter.js';

const ms = [{ id: 'e', name: 'Esti' }, { id: 's', name: 'Shmuli' }, { id: 'm', name: 'Miri' }];

test('calendar people filter: her toggle rules (multi-select, Everyone clears, last off returns to Everyone)', () => {
  const sel = new Set();
  assert.equal(whoLabel(sel, ms), 'Everyone');
  toggleWho(sel, 'e'); assert.deepEqual([...sel], ['e']);                // picking a person clears Everyone
  toggleWho(sel, 'm'); assert.deepEqual([...sel].sort(), ['e', 'm']);    // multi-select
  assert.equal(whoLabel(sel, ms), 'Esti, Miri');                           // family order, full names
  toggleWho(sel, 'e'); assert.deepEqual([...sel], ['m']);                // tapping a selected person deselects
  toggleWho(sel, 'm'); assert.equal(sel.size, 0);                         // last one off → Everyone
  assert.equal(whoLabel(sel, ms), 'Everyone');
  toggleWho(sel, 's'); toggleWho(sel, 'm'); toggleWho(sel, 'family');     // Everyone clears the people
  assert.equal(sel.size, 0);
  toggleWho(sel, 'family'); assert.equal(sel.size, 0);                    // Everyone again stays Everyone
  assert.equal(initialOf(' miri'), 'M');
});

test('calendar people filter: whole-family events always show', () => {
  const evs = [{ id: 1, who: ['family'] }, { id: 2, who: [] }, { id: 3 }, { id: 4, who: ['e'] }, { id: 5, who: ['s', 'm'] }, { id: 6, who: ['s'] }];
  const shown = (sel) => evs.filter((ev) => eventShown(ev, new Set(sel))).map((ev) => ev.id);
  assert.deepEqual(shown([]), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(shown(['e']), [1, 2, 3, 4]);
  assert.deepEqual(shown(['m']), [1, 2, 3, 5]);
  assert.deepEqual(shown(['e', 'm']), [1, 2, 3, 4, 5]);
});

test('calendar people filter: app uses one stacked-faces button, not a row of pills', () => {
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  assert.ok(!app.includes('who-filter'), 'old per-person pill row is gone');
  assert.ok(app.includes("'toggle-member': (el) => { toggleWho(ui.calWho, el.dataset.id, members().map((m) => m.id))"), 'passes every member, so all picked → Everyone');
  assert.ok(app.includes('filter((e) => eventShown(e, ui.calWho))'));
  assert.ok(app.includes('class="who-face') && app.includes('data-act="who-done"') && app.includes('▾'));
  assert.ok(!/who-label[^\n]*…/.test(app), 'label is never cut off');
});

test('who filter: selecting every member collapses to Everyone (Esti, Nov 8 11:32)', () => {
  const all = ['esti', 'dovi', 'miri'];
  const s = new Set();
  toggleWho(s, 'esti', all); toggleWho(s, 'dovi', all);
  assert.deepEqual([...s], ['esti', 'dovi'], 'two of three stay picked');
  toggleWho(s, 'miri', all);
  assert.equal(s.size, 0, 'the last one picked → Everyone, the people unchecked');
  // the other rules hold
  toggleWho(s, 'miri', all); assert.deepEqual([...s], ['miri']);
  toggleWho(s, 'family', all); assert.equal(s.size, 0, 'Everyone clears the people');
  toggleWho(s, 'dovi', all); toggleWho(s, 'dovi', all); assert.equal(s.size, 0, 'deselecting the last person → Everyone');
  // a one-member family: picking that person is everyone
  assert.equal(toggleWho(new Set(), 'esti', ['esti']).size, 0);
  // without the member list there is no collapse (older callers)
  assert.equal(toggleWho(new Set(['a']), 'b').size, 2);
});
