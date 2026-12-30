import { _t } from './i18n.js';
// Home Base data layer.
// One document, many collections. Every item has {id, updatedAt} and deletes
// are tombstones ({deleted:true}), so two devices can merge cleanly.
// Adapters: LocalAdapter (this device only) and CloudAdapter (encrypted sync
// through /api/vault). Swap in a real backend by writing another adapter with
// the same load()/save() shape.

export const COLLECTIONS = ['members', 'events', 'chores', 'routines', 'rewards', 'grocery', 'todos', 'meals', 'mealPlan', 'starLog', 'categories', 'walmart', 'mealSlots', 'holidays', 'funSaved', 'leftovers', 'usuals', 'budgets', 'spend', 'dates', 'weekPlans', 'lists', 'sitter', 'stepTicks', 'templates', 'notificationPrefs', 'coupons', 'inventory', 'badges', 'badgeTicks', 'badgeAwards'];
const LOCAL_KEY = 'homebase.doc.v1';
const SESSION_KEY = 'homebase.session.v1';
export const BACKUP_KEY = 'homebase.backup.before-passcode-change';

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const now = () => Date.now();

export function emptyDoc() {
  const d = { version: 1, family: { name: _t('Our Family'), zip: '44118' }, rev: 0 };
  for (const c of COLLECTIONS) d[c] = [];
  return d;
}

// ---------- merge ----------
export function mergeDocs(a, b) {
  if (!a) return b; if (!b) return a;
  const out = { ...a };
  out.family = (b.familyUpdatedAt || 0) > (a.familyUpdatedAt || 0) ? b.family : a.family;
  out.familyUpdatedAt = Math.max(a.familyUpdatedAt || 0, b.familyUpdatedAt || 0);
  out.familyId = a.familyId || b.familyId;
  // A collection a newer app version added (not listed here yet) is kept, never dropped by a merge.
  for (const k of Object.keys(b)) if (!(k in out) && Array.isArray(b[k])) out[k] = b[k];
  for (const c of COLLECTIONS) {
    const map = new Map();
    for (const it of a[c] || []) map.set(it.id, it);
    for (const it of b[c] || []) {
      const cur = map.get(it.id);
      if (!cur || (it.updatedAt || 0) > (cur.updatedAt || 0)) map.set(it.id, it);
    }
    out[c] = [...map.values()];
  }
  return out;
}

// ---------- crypto helpers ----------
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function sha256Hex(text) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function deriveVault(passcode) {
  const norm = passcode.trim();
  const id = await sha256Hex('homebase-vault-id:v1:' + norm);
  const base = await crypto.subtle.importKey('raw', enc.encode(norm), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode('homebase-salt:' + id.slice(0, 16)), iterations: 150000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const raw = b64(await crypto.subtle.exportKey('raw', key));
  return { id, rawKey: raw };
}
async function importKey(raw) {
  return crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function pinHash(pin) { return sha256Hex('homebase-pin:v1:' + pin); }

// ---------- adapters ----------
export class LocalAdapter {
  kind = 'local';
  async load() { try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || null; } catch { return null; } }
  async save(doc) { localStorage.setItem(LOCAL_KEY, JSON.stringify(doc)); return { ok: true }; }
}

export class CloudAdapter {
  kind = 'cloud';
  constructor(vaultId, rawKey) { this.vaultId = vaultId; this.rawKey = rawKey; this.rev = null; this.local = new LocalAdapter(); }
  async _key() { if (!this.key) this.key = await importKey(this.rawKey); return this.key; }
  async _decrypt(payload) {
    const key = await this._key();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(payload.iv) }, key, unb64(payload.data));
    return JSON.parse(dec.decode(plain));
  }
  async _encrypt(doc) {
    const key = await this._key();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(doc)));
    return { iv: b64(iv), data: b64(ct) };
  }
  async fetchRemote() {
    const r = await fetch('/api/vault/' + this.vaultId, { cache: 'no-store' });
    if (!r.ok) throw new Error(_t('sync read failed ({0})', r.status));
    const j = await r.json();
    if (j.retired) { this.retired = true; throw new PasscodeChangedError(j.retiredAt); }
    if (!j.exists) return { exists: false };
    this.rev = j.rev;
    return { exists: true, rev: j.rev, doc: await this._decrypt(j), savedAt: j.savedAt };
  }
  async load() {
    const local = await this.local.load();
    try {
      const remote = await this.fetchRemote();
      if (!remote.exists) return local;
      return mergeDocs(local, remote.doc);
    } catch (e) { if (e instanceof PasscodeChangedError) return local; console.warn(e); this.offline = true; return local; }
  }
  async save(doc, opts = {}) {
    if (!opts.remoteOnly) await this.local.save(doc);
    if (this.retired) return { ok: false, retired: true };
    for (let attempt = 0; attempt < 3; attempt++) {
      const payload = await this._encrypt(doc);
      let r;
      try {
        const body = { ...payload, rev: 1, baseRev: this.rev ?? undefined };
        if (opts.create && this.rev == null) body.create = true;
        r = await fetch('/api/vault/' + this.vaultId, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      } catch (e) { this.offline = true; return { ok: false, offline: true }; }
      if (r.status === 410) { this.retired = true; return { ok: false, retired: true }; }
      if (r.status === 409) {
        const j = await r.json();
        this.rev = j.current.rev;
        const theirs = await this._decrypt(j.current);
        doc = mergeDocs(doc, theirs);
        if (!opts.remoteOnly) await this.local.save(doc);
        continue;
      }
      if (!r.ok) return { ok: false, status: r.status };
      const j = await r.json();
      this.rev = j.rev; this.offline = false;
      return { ok: true, doc, rev: j.rev };
    }
    return { ok: false };
  }
  async retire() {
    const r = await fetch('/api/vault/' + this.vaultId + '/retire', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseRev: this.rev }) });
    if (r.status === 409) { const j = await r.json(); this.rev = j.current.rev; return { ok: false, conflict: true, current: await this._decrypt(j.current) }; }
    if (!r.ok) return { ok: false, status: r.status };
    this.retired = true;
    return { ok: true };
  }
  async destroy() {
    const r = await fetch('/api/vault/' + this.vaultId, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseRev: this.rev }) });
    return { ok: r.ok };
  }
}

export class PasscodeChangedError extends Error {
  constructor(at) { super(_t('Passcode was changed — enter the new one')); this.name = 'PasscodeChangedError'; this.retiredAt = at; }
}

// Two docs belong to the same family when they share a familyId or any member id (ids are random UUIDs).
export function sameFamily(a, b) {
  if (!a || !b) return false;
  if (a.familyId && b.familyId) return a.familyId === b.familyId;
  const ids = new Set((a.members || []).map((m) => m.id));
  return (b.members || []).some((m) => ids.has(m.id));
}

const countItems = (doc) => COLLECTIONS.reduce((n, c) => n + (doc[c] || []).length, 0);

// ---------- change the family passcode ----------
// Order matters so a failure at any step leaves the old passcode working:
//   1 verify current · 2 local backup · 3 read + merge the latest synced copy
//   4 write it, encrypted with the new passcode, to the new vault (must not exist)
//   5 read it back and decrypt it to verify · 6 retire the old vault (tombstone)
// If 4–6 fail, the new vault is deleted again and nothing has changed.
export async function changePasscode({ session, doc, current, next, onStep = () => {} }) {
  const fail = (msg) => { const e = new Error(msg); e.userFacing = true; throw e; };
  if (!session || session.mode !== 'cloud') fail(_t('This device isn’t using sync, so there is no family passcode to change.'));
  current = String(current || '').trim(); next = String(next || '').trim();
  if (next.length < 6) fail(_t('The new passcode needs at least 6 characters.'));
  if (next === current) fail(_t('The new passcode is the same as the current one.'));
  onStep(_t('Checking your current passcode…'));
  const vOld = await deriveVault(current);
  if (vOld.id !== session.vaultId) fail(_t('That isn’t the current passcode.'));
  const vNew = await deriveVault(next);

  // 2. local backup, before anything touches the server
  localStorage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: new Date().toISOString(), doc }));

  // 3. latest synced copy under the old passcode
  onStep(_t('Getting the latest copy…'));
  const oldAd = new CloudAdapter(vOld.id, vOld.rawKey);
  let remote;
  try { remote = await oldAd.fetchRemote(); } catch (e) {
    if (e instanceof PasscodeChangedError) fail(_t('The passcode was already changed on another device. Sign in with the new one.'));
    fail(_t('Couldn’t reach sync. Changing the passcode needs internet. Nothing was changed.'));
  }
  let merged = remote.exists ? mergeDocs(doc, remote.doc) : { ...doc };
  if (!merged.familyId) merged.familyId = uid();
  merged.passcodeChangedAt = now();

  // 4. new vault
  onStep(_t('Re-encrypting with the new passcode…'));
  const newAd = new CloudAdapter(vNew.id, vNew.rawKey);
  try {
    const there = await newAd.fetchRemote();
    if (there.exists) {
      // Only a leftover of an earlier, interrupted change for this same family may be reused.
      if (!sameFamily(there.doc, merged)) fail(_t('That passcode can’t be used. Please pick a different one.'));
      merged = mergeDocs(merged, there.doc);
    }
  } catch (e) {
    if (e.userFacing) throw e;
    if (e instanceof PasscodeChangedError) fail(_t('That passcode was used before. Please pick a different one.'));
    if (e.name === 'OperationError') fail(_t('That passcode can’t be used. Please pick a different one.'));
    fail(_t('Couldn’t reach sync. Nothing was changed.'));
  }
  const rollback = async () => { try { if (newAd.rev != null) await newAd.destroy(); } catch { /* best effort */ } };
  let w = await newAd.save(merged, { remoteOnly: true, create: true });
  if (!w.ok) { await rollback(); fail(_t('Couldn’t save the new copy. Nothing was changed; the old passcode still works.')); }
  merged = w.doc;

  // 5. verify
  onStep(_t('Checking the new copy…'));
  try {
    const check = await new CloudAdapter(vNew.id, vNew.rawKey).fetchRemote();
    if (!check.exists || countItems(check.doc) < countItems(merged) || !sameFamily(check.doc, merged)) throw new Error('mismatch');
  } catch { await rollback(); fail(_t('The new copy didn’t check out. Nothing was changed; the old passcode still works.')); }

  // 6. retire the old vault; if another device saved meanwhile, fold that in first
  onStep(_t('Retiring the old passcode…'));
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await oldAd.retire(); } catch { r = { ok: false }; }
    if (r.ok) break;
    if (r.conflict && attempt < 4) {
      merged = mergeDocs(merged, r.current);
      w = await newAd.save(merged, { remoteOnly: true });
      if (w.ok) { merged = w.doc; continue; }
    }
    await rollback();
    fail(_t('Couldn’t finish the change. Nothing was changed; the old passcode still works.'));
  }
  const newSession = { ...session, vaultId: vNew.id, rawKey: vNew.rawKey, passcodeChangedAt: merged.passcodeChangedAt };
  delete newSession.rejoin;
  return { session: newSession, adapter: newAd, doc: merged };
}

// ---------- session ----------
export function getSession() { try { return JSON.parse(localStorage.getItem(SESSION_KEY)) || null; } catch { return null; } }
export function setSession(s) { if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); }

// ---------- store (observable) ----------
export class Store {
  constructor(adapter) { this.adapter = adapter; this.doc = emptyDoc(); this.listeners = new Set(); this.saveTimer = null; this.status = 'idle'; this._flushing = false; this._dirty = false; }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this.doc); }
  async init() { const d = await this.adapter.load(); if (d) this.doc = { ...emptyDoc(), ...d }; return this.doc; }
  list(c) { return (this.doc[c] || []).filter((x) => !x.deleted); }
  get(c, id) { return (this.doc[c] || []).find((x) => x.id === id && !x.deleted); }
  upsert(c, item) {
    const arr = this.doc[c] || (this.doc[c] = []);
    const it = { ...item, id: item.id || uid(), updatedAt: now() };
    if (!item.deleted) delete it.deleted;
    const i = arr.findIndex((x) => x.id === it.id);
    // Re-adding an id that was deleted (a chore ticked → unticked → ticked again, a meal slot
    // cleared and planned again) starts fresh: the tombstone's deleted flag must not carry over.
    if (i >= 0) arr[i] = arr[i].deleted ? it : { ...arr[i], ...it }; else arr.push(it);
    this.changed(); return it;
  }
  remove(c, id) {
    const arr = this.doc[c] || [];
    const i = arr.findIndex((x) => x.id === id);
    if (i >= 0) arr[i] = { id, deleted: true, updatedAt: now() };
    this.changed();
  }
  setFamily(patch) { this.doc.family = { ...this.doc.family, ...patch }; this.doc.familyUpdatedAt = now(); this.changed(); }
  changed() {
    this.emit();
    this._dirty = true;
    clearTimeout(this.saveTimer);
    this.status = 'saving';
    this.saveTimer = setTimeout(() => this.flush(), 400);
  }
  async flush() {
    if (this.paused || this._flushing) return;
    this._flushing = true;
    this._dirty = false;
    const ad = this.adapter;
    try {
      const res = await ad.save(this.doc);
      if (ad !== this.adapter || this.paused) return; // passcode changed on this device meanwhile
      if (res && res.retired) { this.status = 'retired'; for (const fn of this.listeners) fn(this.doc, 'status'); return; }
      // Merge instead of replacing so edits saved while this sync was in flight are never reverted.
      if (res && res.doc && res.doc !== this.doc) {
        const merged = mergeDocs(this.doc, res.doc);
        if (JSON.stringify(merged) !== JSON.stringify(this.doc)) { this.doc = merged; this.emit(); }
      }
      this.status = res && res.ok ? 'saved' : (res && res.offline ? 'offline' : 'error');
      for (const fn of this.listeners) fn(this.doc, 'status');
    } finally {
      this._flushing = false;
      if (this._dirty && !this.paused && ad === this.adapter) {
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => this.flush(), 200);
      }
    }
  }
  async pull() {
    if (this.adapter.kind !== 'cloud' || this.paused) return;
    const ad = this.adapter;
    try {
      const remote = await ad.fetchRemote();
      if (ad !== this.adapter || this.paused) return;
      if (remote.exists) {
        const merged = mergeDocs(this.doc, remote.doc);
        // Only re-draw when another device actually changed something (keeps typing undisturbed).
        if (JSON.stringify(merged) !== JSON.stringify(this.doc)) { this.doc = merged; this.emit(); }
      }
    } catch (e) {
      if (ad !== this.adapter) return;
      if (e instanceof PasscodeChangedError) { this.status = 'retired'; for (const fn of this.listeners) fn(this.doc, 'status'); }
      /* offline: keep local */
    }
  }
}
