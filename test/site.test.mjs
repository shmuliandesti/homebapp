import { plainSource } from './plain-source.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const read = (p) => (p.endsWith('.js') ? plainSource(fs.readFileSync(path.join(root, p), 'utf8')) : fs.readFileSync(path.join(root, p), 'utf8'));
// The page that was index.html is now two files: the shared page head and the home page itself.
const page = () => ['__root.tsx', 'index.tsx'].map((f) => fs.readFileSync(path.join(root, '..', 'src', 'routes', f), 'utf8')).join('\n');

test('index has title, viewport and only local assets', () => {
  const html = page();
  assert.match(html, /title: "Home Base[^"]*"/);
  assert.match(html, /name: "viewport", content: "width=device-width, initial-scale=1/);
  for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const ref = m[1];
    if (/^https?:/.test(ref)) assert.fail('remote asset in index.html: ' + ref);
    assert.ok(fs.existsSync(path.join(root, ref.split('?')[0])), 'missing local asset ' + ref);
  }
});

test('every JS import resolves to a file', () => {
  for (const f of fs.readdirSync(path.join(root, 'js')).filter((x) => x.endsWith('.js'))) {
    const src = read('js/' + f);
    for (const m of src.matchAll(/from '(\.\/[^']+)'/g)) assert.ok(fs.existsSync(path.join(root, 'js', m[1])), `${f} imports missing ${m[1]}`);
  }
});

test('core features are present', () => {
  const app = read('js/app.js');
  for (const s of ['viewHolidays', 'item-to-grocery', 'meal-to-grocery', 'toggle-chore', 'redeem', "'day', 'week', 'month'", 'Candle lighting']) assert.ok(app.includes(s), 'app.js lacks ' + s);
  const y = read('js/ynab.js');
  assert.ok(y.includes('https://api.ynab.com/v1'));
  assert.ok(y.includes('15 * 60 * 1000'), '15-minute refresh cap');
  assert.ok(read('js/hebcal.js').includes('https://www.hebcal.com/shabbat'));
});

test('no placeholders left', () => {
  for (const f of ['js/app.js', 'styles.css']) assert.doesNotMatch(read(f), /lorem ipsum|\bTODO\b|\bFIXME\b|\{\{/, f);
});

test('YNAB token is never sent to our own API', () => {
  const store = read('js/store.js');
  assert.doesNotMatch(store, /ynab/i);
  const y = read('js/ynab.js');
  for (const m of y.matchAll(/fetch\(([^,)]+)/g)) assert.match(m[1], /API/, 'ynab.js fetches something other than the YNAB API: ' + m[1]);
});

test('recurrence + merge logic', async () => {
  const { occursOn } = await import(path.join(root, 'js/util.js'));
  const ev = { date: '2026-11-02', recur: { freq: 'weekly', days: [1, 3] }, exceptions: ['2026-11-04'] };
  assert.equal(occursOn(ev, '2026-11-09'), true);
  assert.equal(occursOn(ev, '2026-11-04'), false);
  assert.equal(occursOn(ev, '2026-11-10'), false);
  assert.equal(occursOn({ date: '2026-11-06', recur: { freq: 'none' } }, '2026-11-06'), true);
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const { mergeDocs, emptyDoc } = await import(path.join(root, 'js/store.js'));
  const a = emptyDoc(); const b = emptyDoc();
  a.grocery = [{ id: '1', name: 'Milk', updatedAt: 1 }, { id: '2', name: 'Eggs', updatedAt: 5 }];
  b.grocery = [{ id: '1', deleted: true, updatedAt: 3 }, { id: '3', name: 'Challah', updatedAt: 2 }];
  const m = mergeDocs(a, b);
  assert.deepEqual(m.grocery.filter((x) => !x.deleted).map((x) => x.name).sort(), ['Challah', 'Eggs']);
});

test('worker serves health and refuses bad vault ids', async () => {
  const { default: worker } = await import(path.join(root, '../src/lib/homebase-worker.server.js'));
  const kv = new Map();
  const env = { DATA: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v) }, ASSETS: { fetch: async () => new Response('asset') } };
  const h = await (await worker.fetch(new Request('https://x/api/health'), env)).json();
  assert.equal(h.sync, true);
  const id = 'a'.repeat(64);
  const put = await worker.fetch(new Request('https://x/api/vault/' + id, { method: 'PUT', body: JSON.stringify({ iv: 'x', data: 'y', rev: 1 }) }), env);
  assert.equal(put.status, 200);
  const got = await (await worker.fetch(new Request('https://x/api/vault/' + id), env)).json();
  assert.equal(got.rev, 1);
  const conflict = await worker.fetch(new Request('https://x/api/vault/' + id, { method: 'PUT', body: JSON.stringify({ iv: 'x', data: 'z', rev: 1, baseRev: 0 }) }), env);
  assert.equal(conflict.status, 409);
  assert.equal((await worker.fetch(new Request('https://x/api/vault/nothex'), env)).status, 404); // unknown API path
  assert.equal(await (await worker.fetch(new Request('https://x/'), env)).text(), 'asset');
});

test('manifest: pastel colors, every icon exists, one maskable', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.theme_color, '#F8F6EF'); assert.equal(m.background_color, '#F8F6EF');
  for (const i of m.icons) assert.ok(fs.existsSync(path.join(root, i.src)), 'missing icon ' + i.src);
  assert.ok(m.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));
  assert.match(page(), /rel: "apple-touch-icon", href: "\/apple-touch-icon-v4\.png"/);
});
