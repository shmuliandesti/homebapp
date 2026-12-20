import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Runs the real client data layer (store.js) against the real Worker (_worker.js) in-process:
// two "devices" with their own localStorage, one shared server store.
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const { default: worker } = await import(path.join(root, '../src/lib/homebase-worker.server.js'));
const kv = new Map();
const env = { DATA: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) }, ASSETS: { fetch: async () => new Response('asset') } };
let failNext = null; // (url, init) => Response | null, to simulate a failure midway
globalThis.fetch = async (url, init = {}) => {
  if (failNext) { const r = failNext(String(url), init); if (r) return r; }
  return worker.fetch(new Request('https://hb.test' + url, init), env);
};
const mkStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; };
const devA = mkStorage(), devB = mkStorage();
const on = (dev) => { globalThis.localStorage = dev; };
on(devA);
const S = await import(path.join(root, 'js/store.js'));

async function setupFamily(pass) {
  const v = await S.deriveVault(pass);
  const doc = S.emptyDoc();
  doc.familyId = 'fam-1';
  doc.members = [{ id: 'm-esti', name: 'Esti', role: 'parent', updatedAt: 1 }, { id: 'm-kid', name: 'Kid', role: 'kid', updatedAt: 1 }];
  doc.grocery = [{ id: 'g1', name: 'Challah', updatedAt: 1 }];
  const ad = new S.CloudAdapter(v.id, v.rawKey);
  const r = await ad.save(doc, { create: true });
  assert.ok(r.ok);
  return { session: { mode: 'cloud', vaultId: v.id, rawKey: v.rawKey, parentId: 'm-esti' }, doc: r.doc };
}

test('change passcode: new code works, old code is retired, other device told, nothing lost', async () => {
  on(devA);
  const a = await setupFamily('oldpass1');
  // device B joined with the old passcode and has an unsynced edit
  on(devB);
  const bStore = new S.Store(new S.CloudAdapter(a.session.vaultId, a.session.rawKey));
  await bStore.init();
  assert.equal(bStore.list('grocery').length, 1);

  on(devA);
  await assert.rejects(S.changePasscode({ session: a.session, doc: a.doc, current: 'wrongpass', next: 'newpass22' }), /isn’t the current passcode/);
  await assert.rejects(S.changePasscode({ session: a.session, doc: a.doc, current: 'oldpass1', next: 'short' }), /at least 6/);
  const res = await S.changePasscode({ session: a.session, doc: a.doc, current: 'oldpass1', next: 'newpass22' });
  assert.notEqual(res.session.vaultId, a.session.vaultId);
  assert.ok(devA.getItem(S.BACKUP_KEY), 'local backup written before migrating');

  // new code opens it
  const vNew = await S.deriveVault('newpass22');
  const fresh = await new S.CloudAdapter(vNew.id, vNew.rawKey).fetchRemote();
  assert.equal(fresh.exists, true);
  assert.deepEqual(fresh.doc.grocery.map((g) => g.name), ['Challah']);
  // old code no longer opens it, and the ciphertext is gone from the server
  const vOld = await S.deriveVault('oldpass1');
  await assert.rejects(new S.CloudAdapter(vOld.id, vOld.rawKey).fetchRemote(), S.PasscodeChangedError);
  const tomb = JSON.parse(kv.get('vault:' + vOld.id));
  assert.equal(tomb.retired, true); assert.equal(tomb.data, undefined);

  // device B (old code) makes an edit: server refuses (no fork), B learns, B keeps its edit locally
  on(devB);
  bStore.upsert('grocery', { id: 'g2', name: 'Eggs' });
  clearTimeout(bStore.saveTimer);
  await bStore.flush();
  assert.equal(bStore.status, 'retired');
  const tomb2 = JSON.parse(kv.get('vault:' + vOld.id));
  assert.equal(tomb2.retired, true, 'old vault not re-created');
  const bLocal = await new S.LocalAdapter().load();
  assert.ok(bLocal.grocery.some((g) => g.name === 'Eggs'));

  // B rejoins with the new code: same family, its edit merges in
  const bNew = new S.CloudAdapter(vNew.id, vNew.rawKey);
  const remote = await bNew.fetchRemote();
  assert.ok(S.sameFamily(bLocal, remote.doc));
  const merged = await bNew.save(S.mergeDocs(remote.doc, bLocal));
  assert.ok(merged.ok);
  on(devA);
  const aAgain = await new S.CloudAdapter(vNew.id, vNew.rawKey).fetchRemote();
  assert.deepEqual(aAgain.doc.grocery.filter((g) => !g.deleted).map((g) => g.name).sort(), ['Challah', 'Eggs']);

  // the retired code can't be used to set up a new family either
  const reuse = await worker.fetch(new Request('https://hb.test/api/vault/' + vOld.id, { method: 'PUT', body: JSON.stringify({ iv: 'x', data: 'y', rev: 1 }) }), env);
  assert.equal(reuse.status, 410);
});

test('a failure midway rolls back: old passcode still works, new vault removed', async () => {
  on(devA);
  const a = await setupFamily('rollback1');
  const vNew = await S.deriveVault('rollback2');
  failNext = (url, init) => (url.endsWith('/retire') ? new Response('{"ok":false}', { status: 500 }) : null);
  await assert.rejects(S.changePasscode({ session: a.session, doc: a.doc, current: 'rollback1', next: 'rollback2' }), /Nothing was changed/);
  failNext = null;
  const old = await new S.CloudAdapter(a.session.vaultId, a.session.rawKey).fetchRemote();
  assert.equal(old.exists, true);
  assert.equal(kv.has('vault:' + vNew.id), false, 'half-made new vault deleted');
  // and a retry then works
  const res = await S.changePasscode({ session: a.session, doc: a.doc, current: 'rollback1', next: 'rollback2' });
  assert.equal(res.session.vaultId, vNew.id);
});

test('an edit saved by another device during the change is not lost', async () => {
  on(devA);
  const a = await setupFamily('racepass1');
  let injected = false;
  failNext = (url, init) => {
    if (!injected && url.endsWith('/retire')) {
      injected = true;
      // another device writes to the old vault right before the retire lands
      return (async () => {
        const saved = failNext; failNext = null;
        const other = new S.CloudAdapter(a.session.vaultId, a.session.rawKey);
        const r = await other.fetchRemote();
        r.doc.todos = [{ id: 't1', title: 'Call plumber', updatedAt: Date.now() }];
        await other.save(r.doc, { remoteOnly: true });
        failNext = saved;
        return null;
      })().then(() => worker.fetch(new Request('https://hb.test' + url, init), env));
    }
    return null;
  };
  const res = await S.changePasscode({ session: a.session, doc: a.doc, current: 'racepass1', next: 'racepass2' });
  failNext = null;
  const vNew = await S.deriveVault('racepass2');
  const got = await new S.CloudAdapter(vNew.id, vNew.rawKey).fetchRemote();
  assert.ok(got.doc.todos.some((t) => t.title === 'Call plumber'));
  assert.equal(res.session.vaultId, vNew.id);
});

test('a passcode another family already uses is refused', async () => {
  on(devA);
  await setupFamily('takenpass1');
  const b = await setupFamily('mineonly1');
  // different family id on the taken one
  const vT = await S.deriveVault('takenpass1');
  const t = new S.CloudAdapter(vT.id, vT.rawKey); const r = await t.fetchRemote();
  r.doc.familyId = 'other'; r.doc.members = [{ id: 'x', name: 'X', role: 'parent', updatedAt: 1 }];
  await t.save(r.doc, { remoteOnly: true });
  await assert.rejects(S.changePasscode({ session: b.session, doc: b.doc, current: 'mineonly1', next: 'takenpass1' }), /pick a different one/);
  assert.equal((await new S.CloudAdapter(b.session.vaultId, b.session.rawKey).fetchRemote()).exists, true);
});
