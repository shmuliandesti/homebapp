import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Store, emptyDoc } from '../public/js/store.js';

const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));

test('event editor hyperlinks the saved location address without an Open Google Maps button', () => {
  assert.ok(!app.includes('Open Google Maps'), 'separate Open Google Maps button is removed');
  assert.ok(app.includes('class="ev-loc-link" href="${esc(hh.mapsUrl(ev.location))}"'), 'address itself is a Google Maps hyperlink');
});

test('Store.flush keeps a newer event title edit made while a conflicting save is in flight', async () => {
  let finishFirst;
  const firstStarted = new Promise((r) => { finishFirst = r; });
  let releaseFirst;
  const gate = new Promise((r) => { releaseFirst = r; });
  let saves = 0;
  let lastSavedTitle = '';

  const adapter = {
    kind: 'cloud',
    async load() { return null; },
    async save(doc) {
      saves += 1;
      if (saves === 1) {
        const stale = structuredClone(doc);
        finishFirst();
        await gate;
        // Simulate a 409 conflict merge returning a new object with the older title.
        return { ok: true, doc: stale };
      }
      lastSavedTitle = doc.events[0]?.title || '';
      return { ok: true, doc };
    },
  };

  const s = new Store(adapter);
  s.doc = { ...emptyDoc(), events: [{ id: 'ev1', title: 'Old title', date: '2026-12-28', updatedAt: 100 }] };

  const firstFlush = s.flush();
  await firstStarted;

  // User edits the title and saves while the earlier flush is still awaiting the server.
  s.upsert('events', { id: 'ev1', title: 'New title', date: '2026-12-28' });
  assert.equal(s.get('events', 'ev1').title, 'New title');

  releaseFirst();
  await firstFlush;

  // The stale conflict-merged response must not revert the user's new title.
  assert.equal(s.get('events', 'ev1').title, 'New title');

  // And the follow-up flush saves the new title to the server.
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(saves, 2);
  assert.equal(lastSavedTitle, 'New title');
});