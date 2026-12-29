import { _t } from './i18n.js';
// Brain dump (Esti, Nov 9: quick button on every page that opens a pop-up chat).
// Plain rules, no AI: each piece of what you type goes to Grocery, the Calendar or To-dos.
// Pure module (no page code) so a native app can reuse it.
const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_RX = /\b(today|tonight|tomorrow|tmrw|sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|wed|weds|thur?s?|fri|sat)\b\.?/i;
const DATE_RX = /\b(?:on\s+)?(\d{1,2})\/(\d{1,2})\b/;
const GROC_CUE = /^(?:(?:we|i)\s+)?(?:need(?:\s+to\s+(?:buy|get))?|buy|get some|grab|out of|pick up some|low on|add)\s+/i;
const TODO_VERB = /^(?:call|email|text|pay|book|make|schedule|return|order|pick up|drop off|cancel|send|sign|fix|clean|renew|remind|ask|bring|wash|fill|mail|print|reply|buy)\b/i;
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

// "Tues" on a Tuesday = today; otherwise the next one.
export function findDay(text, todayIso) {
  const t = fromIso(todayIso);
  const m = DAY_RX.exec(text);
  if (m) {
    const w = m[1].toLowerCase();
    let date;
    if (w === 'today' || w === 'tonight') date = todayIso;
    else if (w === 'tomorrow' || w === 'tmrw') { const d = new Date(t); d.setDate(d.getDate() + 1); date = iso(d); }
    else { const want = DOW.indexOf(w.slice(0, 3)); const d = new Date(t); d.setDate(d.getDate() + ((want - d.getDay() + 7) % 7)); date = iso(d); }
    return { date, index: m.index, length: m[0].length };
  }
  const n = DATE_RX.exec(text);
  if (n) {
    const mo = Number(n[1]), da = Number(n[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      let y = t.getFullYear(); if (new Date(y, mo - 1, da) < new Date(t.getFullYear(), t.getMonth(), t.getDate())) y += 1;
      return { date: `${y}-${pad(mo)}-${pad(da)}`, index: n.index, length: n[0].length };
    }
  }
  return null;
}
const cut = (s, hit) => (hit ? (s.slice(0, hit.index) + s.slice(hit.index + hit.length)) : s).replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/(^|\s)(on|at)\s*$/i, '').replace(/^[\s,.-]+|[\s,.-]+$/g, '').trim();
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const groceryItems = (s) => s.split(/\s*(?:,|\band\b|&|\+)\s*/i).map((x) => x.replace(/^(?:some|a|an|more)\s+/i, '').trim()).filter(Boolean);

// Split what was typed into pieces: lines, sentences, commas; food-only pieces after a grocery piece join it.
export function splitDump(text) {
  const verbs = TODO_VERB.source.replace(/^\^/, '');
  const andVerb = new RegExp(`\\s+(?:and|also)\\s+(?=${verbs})`, 'i');
  return String(text || '').split(/\n|[.;!?](?:\s|$)|,\s*|\s+then\s+/i).flatMap((s) => s.split(andVerb)).map((s) => s.trim()).filter(Boolean);
}

// opts: { today, aisleOf(name) -> aisle|'Other', detectTime(text), stripTime(text, hit), names: [{id,name}] }
export function classify(piece, opts) {
  const s = String(piece || '').trim(); if (!s) return null;
  const who = (opts.names || []).filter((m) => new RegExp(`\\b${m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(s)).map((m) => m.id);
  const g = GROC_CUE.exec(s);
  if (g && !TODO_VERB.test(s.slice(g[0].length))) return { kind: 'grocery', items: groceryItems(s.slice(g[0].length)).map(cap) };
  const hit = opts.detectTime ? opts.detectTime(s) : null;
  const day = findDay(s, opts.today);
  if (hit) {
    let title = opts.stripTime ? opts.stripTime(s, hit) : s;
    const d2 = findDay(title, opts.today); if (d2) title = cut(title, d2);
    return { kind: 'event', title: cap(title || s), date: (day && day.date) || opts.today, start: hit.start, end: hit.end || '', who: who.length ? who : ['family'] };
  }
  if (!TODO_VERB.test(s) && !day) {
    const items = groceryItems(s);
    if (items.length && items.every((x) => opts.aisleOf && opts.aisleOf(x) !== 'Other')) return { kind: 'grocery', items: items.map(cap) };
  }
  return { kind: 'todo', title: cap(day ? cut(s, day) || s : s), due: day ? day.date : '' };
}

// Whole dump -> list of actions, grocery pieces in a row merged into one.
export function sortDump(text, opts) {
  const out = [];
  for (const p of splitDump(text)) {
    const a = classify(p, opts); if (!a) continue;
    const prev = out[out.length - 1];
    if (a.kind === 'grocery' && prev && prev.kind === 'grocery') { for (const i of a.items) if (!prev.items.includes(i)) prev.items.push(i); continue; }
    out.push(a);
  }
  return out;
}

// Speech results -> one clean text. Chrome on Android repeats the growing sentence as new results
// ("drive", "drive to", "drive to doctor"); desktop Chrome sends separate pieces. Keep the newest
// version of a piece that grows, add pieces that don't.
export function speechText(parts) {
  const out = [];
  const norm = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  for (const raw of parts) {
    const t = String(raw || '').trim(); if (!t) continue;
    const last = out[out.length - 1];
    if (last !== undefined && (norm(t).startsWith(norm(last)) || norm(last).startsWith(norm(t)))) { if (t.length >= last.length) out[out.length - 1] = t; continue; }
    out.push(t);
  }
  return out.join(' ');
}

// ---------------------------------------------------------------- assistant plan
// The Brain dump assistant (the server's AI) answers with a reply and proposed actions. Nothing it
// says is trusted as is: cleanPlan keeps only what Home Base can really add, with real dates, times,
// people and lists, so the preview the family confirms is exactly what gets saved.
const ISO_RX = /^\d{4}-\d{2}-\d{2}$/;
const HM_RX = /^([01]\d|2[0-3]):[0-5]\d$/;
const tidy = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const validDate = (s) => ISO_RX.test(String(s)) && iso(fromIso(String(s))) === String(s);
export const validTime = (s) => HM_RX.test(String(s));
export const KIND_LABEL = { shopping: _t('Shopping'), event: _t('Calendar'), todo: _t('To-do') };
// An event with a start but no end lasts an hour (never past midnight).
export function endOf(start) {
  const [h, m] = String(start).split(':').map(Number); const t = h * 60 + m + 60;
  return t >= 24 * 60 ? '23:59' : `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}
export function cleanItems(list) {
  const out = []; const seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const n = tidy(x, 60); const k = n.toLowerCase();
    if (!n || seen.has(k)) continue;
    seen.add(k); out.push(cap(n)); if (out.length >= 40) break;
  }
  return out;
}
// ctx: { today, memberIds: [id], listIds: [id] }
export function cleanAction(a, ctx) {
  if (!a || typeof a !== 'object') return null;
  const members = new Set(ctx.memberIds || []);
  const who = (Array.isArray(a.who) ? a.who : []).filter((id) => members.has(id));
  if (a.kind === 'shopping' || a.kind === 'grocery') {
    const items = cleanItems(a.items);
    if (!items.length) return null;
    const list = (ctx.listIds || []).includes(a.list_id ?? a.list) ? (a.list_id ?? a.list) : 'grocery';
    return { kind: 'shopping', items, list };
  }
  const title = cap(tidy(a.title, 120));
  if (!title) return null;
  if (a.kind === 'event') {
    const start = validTime(a.start) ? a.start : '';
    const end = start && validTime(a.end) && a.end > start ? a.end : '';
    return { kind: 'event', title, date: validDate(a.date) ? a.date : ctx.today, start, end, allDay: !start, who: who.length ? [...new Set(who)] : ['family'] };
  }
  if (a.kind === 'todo') return { kind: 'todo', title, due: validDate(a.date ?? a.due) ? (a.date ?? a.due) : '', who: who[0] || '' };
  return null;
}
export function cleanPlan(raw, ctx) {
  const actions = [];
  for (const r of raw && Array.isArray(raw.actions) ? raw.actions.slice(0, 30) : []) {
    const a = cleanAction(r, ctx); if (!a) continue;
    const same = a.kind === 'shopping' && actions.find((x) => x.kind === 'shopping' && x.list === a.list);
    if (same) same.items = cleanItems([...same.items, ...a.items]); else actions.push(a);
  }
  return {
    reply: tidy(raw && raw.reply, 240) || (actions.length ? _t('Got it! Here’s what I put together.') : _t('I couldn’t find anything to add in that.')),
    closing: tidy(raw && raw.closing, 160) || (actions.length ? _t('Does everything look right?') : _t('Want to try again?')),
    actions,
  };
}
