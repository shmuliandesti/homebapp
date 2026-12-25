// Closed-app reminders. The server only knows WHEN a family's reminder is due; its wording is stored
// encrypted with the family's own key. When one is due the server sends each of the family's devices
// an empty "wake up" push; the device then fetches the due reminders, decrypts them and shows them.
// Signing uses Web Crypto only, so it runs on the published server.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n;
const GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n;
const mod = (a: bigint) => ((a % P) + P) % P;
function inv(a: bigint): bigint {
  let [r0, r1, s0, s1] = [mod(a), P, 1n, 0n];
  while (r1 !== 0n) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [s0, s1] = [s1, s0 - q * s1];
  }
  return mod(s0);
}
type Pt = [bigint, bigint] | null;
function add(a: Pt, b: Pt): Pt {
  if (!a) return b;
  if (!b) return a;
  const [x1, y1] = a;
  const [x2, y2] = b;
  if (x1 === x2 && mod(y1 + y2) === 0n) return null;
  const l = x1 === x2 ? mod(3n * x1 * x1 - 3n) * inv(2n * y1) : mod(y2 - y1) * inv(x2 - x1);
  const x3 = mod(l * l - x1 - x2);
  return [x3, mod(l * (x1 - x3) - y1)];
}
/** The public point for a private number on the P-256 curve. */
export function publicPoint(d: bigint): [bigint, bigint] {
  let acc: Pt = null;
  let cur: Pt = [GX, GY];
  for (let k = d; k > 0n; k >>= 1n) {
    if (k & 1n) acc = add(acc, cur);
    cur = add(cur, cur);
  }
  if (!acc) throw new Error("bad key");
  return acc;
}
const b64u = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const toBytes = (n: bigint) => {
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
};

type Keys = { publicKey: string; signer: CryptoKey };
let cached: Promise<Keys> | null = null;
/** The site's notification signing keys, derived from the stored secret (the same on every server). */
export function signingKeys(): Promise<Keys> {
  cached ??= (async () => {
    const seed = process.env["PUSH_SIGNING_SEED"];
    if (!seed) throw new Error("PUSH_SIGNING_SEED is not set");
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`homebase-push:v1:${seed}`)));
    let d = 0n;
    for (const b of hash) d = (d << 8n) | BigInt(b);
    d = (d % (N - 1n)) + 1n;
    const [x, y] = publicPoint(d);
    const raw = new Uint8Array(65);
    raw[0] = 4;
    raw.set(toBytes(x), 1);
    raw.set(toBytes(y), 33);
    const signer = await crypto.subtle.importKey(
      "jwk",
      { kty: "EC", crv: "P-256", d: b64u(toBytes(d)), x: b64u(toBytes(x)), y: b64u(toBytes(y)) },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    return { publicKey: b64u(raw), signer };
  })();
  cached.catch(() => {
    cached = null;
  });
  return cached;
}

/** Only real browser push services may be called: https, and never a private or local address. */
export function validEndpoint(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || endpoint.length > 1000) return false;
  const h = u.hostname.toLowerCase();
  return (
    h === "fcm.googleapis.com" ||
    h === "updates.push.services.mozilla.com" ||
    h.endsWith(".push.apple.com") ||
    h.endsWith(".notify.windows.com") ||
    h.endsWith(".push.services.mozilla.com")
  );
}

/** Sends an empty wake-up push. Returns "gone" when the device no longer accepts pushes. */
export async function wake(endpoint: string): Promise<"ok" | "gone" | "failed"> {
  if (!validEndpoint(endpoint)) return "gone";
  const { publicKey, signer } = await signingKeys();
  const enc = new TextEncoder();
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(
    enc.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: "https://homebapp.lovable.app",
      }),
    ),
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signer, enc.encode(`${head}.${claims}`)),
  );
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { authorization: `vapid t=${head}.${claims}.${b64u(sig)}, k=${publicKey}`, ttl: "3600", urgency: "high", "content-length": "0" },
    });
    if (res.status === 404 || res.status === 410) return "gone";
    return res.ok ? "ok" : "failed";
  } catch {
    return "failed";
  }
}

export async function vaultExists(vault: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(vault)) return false;
  const { data } = await supabaseAdmin.from("vaults").select("id").eq("id", `vault:${vault}`).maybeSingle();
  return !!data;
}

export type Reminder = { key: string; at: number; payload: string; h: string; recipient?: string | null | undefined };
/** Replaces a family's upcoming reminders with the set its device just worked out. */
export async function syncReminders(vault: string, list: Reminder[], device?: string): Promise<void> {
  const { data: have, error } = await supabaseAdmin.from("push_reminders").select("key, fire_at, payload, sent_at, recipient").eq("vault", vault);
  if (error) throw new Error(error.message);
  const want = new Map(list.map((r) => [r.key, r]));
  const gone = (have ?? []).filter((r) => (!r.key.startsWith("device:") || (device && r.key.startsWith(`device:${device}:`))) && !want.has(r.key)).map((r) => r.key);
  if (gone.length) {
    const { error: e } = await supabaseAdmin.from("push_reminders").delete().eq("vault", vault).in("key", gone);
    if (e) throw new Error(e.message);
  }
  const old = new Map((have ?? []).map((r) => [r.key, r]));
  const rows = [];
  for (const r of list) {
    const cur = old.get(r.key);
    const fireAt = new Date(r.at).toISOString();
    const moved = !cur || new Date(cur.fire_at).getTime() !== r.at;
    let sameText = false;
    try {
      sameText = !!cur && (JSON.parse(cur.payload) as { h?: string }).h === r.h;
    } catch {
      sameText = false;
    }
    if (!moved && sameText && (cur?.recipient || null) === (r.recipient || null)) continue;
    // A reminder that moved fires again at its new time; one that only changed wording keeps its sent mark.
    rows.push({ vault, key: r.key, recipient: r.recipient || null, fire_at: fireAt, payload: r.payload, sent_at: moved ? null : (cur?.sent_at ?? null) });
  }
  if (rows.length) {
    const { error: e } = await supabaseAdmin.from("push_reminders").upsert(rows);
    if (e) throw new Error(e.message);
  }
}

/** Sends every reminder that has come due. Called once a minute by the scheduler. */
export async function sendDue(now = Date.now()): Promise<{ sent: number }> {
  const { data: due, error } = await supabaseAdmin
    .from("push_reminders")
    .select("vault, key, recipient")
    .is("sent_at", null)
    .lte("fire_at", new Date(now).toISOString())
    .gte("fire_at", new Date(now - 30 * 60e3).toISOString())
    .limit(500);
  if (error) throw new Error(error.message);
  // Old reminders are cleared a day after their time.
  await supabaseAdmin.from("push_reminders").delete().lt("fire_at", new Date(now - 864e5).toISOString());
  if (!due?.length) return { sent: 0 };
  const vaults = [...new Set(due.map((r) => r.vault))];
  // Mark first, so a slow push service can never make the next run send the same reminder twice.
  for (const v of vaults) {
    const keys = due.filter((r) => r.vault === v).map((r) => r.key);
    await supabaseAdmin.from("push_reminders").update({ sent_at: new Date(now).toISOString() }).eq("vault", v).in("key", keys);
  }
  const { data: subs } = await supabaseAdmin.from("push_subscriptions").select("endpoint, vault").in("vault", vaults).limit(2000);
  const results = await Promise.all((subs ?? []).filter(s=>due.some(r=>r.vault===s.vault && (!r.recipient || r.recipient===s.endpoint))).map(async (s) => [s.endpoint, await wake(s.endpoint)] as const));
  const dead = results.filter(([, r]) => r === "gone").map(([e]) => e);
  if (dead.length) await supabaseAdmin.from("push_subscriptions").delete().in("endpoint", dead);
  return { sent: due.length };
}
