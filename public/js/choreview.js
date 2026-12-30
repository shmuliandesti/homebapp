import { LANG, clockParts } from './i18n.js';
// Chores page rules (plain module, no page code, so a native app can reuse it).
// Esti, Nov 8: "only insert the emoji into the line if it was chosen when creating the chore".
// Before Nov 8 the chore editor saved a star when the emoji box was left empty, so a lone star
// is treated as "none chosen".
export const DEFAULT_EMOJI = '\u2B50';
export function choreEmoji(c) {
  const e = String((c && c.emoji) || '').trim();
  if (!e || e === DEFAULT_EMOJI) return '';
  return e;
}
// Filter: '' = Everyone; a kid id that no longer exists falls back to Everyone.
export function pickKid(sel, kidIds) {
  return sel && kidIds.includes(sel) ? sel : '';
}

// A chore may belong to several people. kidId remains the first assignee for older devices;
// kidIds is the complete list, with an empty list meaning Everyone.
export function assigneesOf(c) {
  const many = Array.isArray(c?.kidIds) ? c.kidIds : [];
  return [...new Set([...many, c?.kidId].filter((id) => typeof id === 'string' && id))];
}
export const hasAssignee = (c, id) => !!id && assigneesOf(c).includes(id);
export const completionMode = (c) => c?.completionMode === 'any' ? 'any' : 'each';

// Kid mode belongs to a child selected for Simple view, never to a parent's chore filter.
export function kidModeProfile(simpleId, members) {
  if (!simpleId || simpleId === 'family') return null;
  return (members || []).find((m) => m && !m.deleted && m.id === simpleId && m.role === 'kid') || null;
}

// Completion is per person for a shared chore in "each" mode. In "any"
// mode one completion finishes the shared chore; single-person chores keep their original keys.
export function completionFor(rows, c, day, personId = '') {
  const matches = (rows || []).filter((s) => s && !s.deleted && s.choreId === c.id && s.date === day);
  if (completionMode(c) === 'any') return matches[0] || null;
  if (personId) return matches.find((s) => s.kidId === personId) || null;
  return matches.find((s) => !s.kidId) || matches[0] || null;
}
export function fullyDone(rows, c, day) {
  const ids = assigneesOf(c);
  if (completionMode(c) === 'any') return (rows || []).some((s) => s && !s.deleted && s.choreId === c.id && s.date === day);
  if (!ids.length) return !!completionFor(rows, c, day);
  return ids.every((id) => !!completionFor(rows, c, day, id));
}

// Rewards (Esti, Nov 8): r.kids lists who can get it; empty or missing = everyone.
export function rewardKids(r, kidIds) {
  const k = (r && Array.isArray(r.kids)) ? r.kids.filter((id) => kidIds.includes(id)) : [];
  return k.length ? kidIds.filter((id) => k.includes(id)) : kidIds.slice();
}
// What to store from the picker: nobody or everybody picked = [] (everyone, so new kids get it too).
export function saveKids(picked, kidIds) {
  const p = picked.filter((id) => kidIds.includes(id));
  return (!p.length || p.length === kidIds.length) ? [] : p;
}
// How full a kid's ring is for a reward, 0-100.
export function ringPct(have, cost) {
  if (!(cost > 0)) return 100;
  return Math.max(0, Math.min(100, Math.round((Math.max(0, have) / cost) * 100)));
}

// Tasks timeline (Esti, Nov 9: pick A per kid, B on Everyone, AM/PM pick A = small AM/PM by each time).
// c.time is 'HH:MM' (24h) or empty = "Anytime today".
export function cleanTime(v) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
  if (!m) return '';
  const h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return '';
  return String(h).padStart(2, '0') + ':' + m[2];
}
export function fmtTime(v) {
  const t = cleanTime(v); if (!t) return null;
  const h = Number(t.slice(0, 2));
  if (LANG !== 'en') return clockParts(h, t.slice(3));
  return { t: `${h % 12 || 12}:${t.slice(3)}`, ap: h < 12 ? 'AM' : 'PM' };
}
// rows: [{ c, ... }] -> { timed: sorted by time (then title), anytime: in given order }
export function splitDay(rows) {
  const timed = [], anytime = [];
  for (const r of rows) (cleanTime(r.c && r.c.time) ? timed : anytime).push(r);
  timed.sort((a, b) => cleanTime(a.c.time).localeCompare(cleanTime(b.c.time)) || String(a.c.title).localeCompare(String(b.c.title)));
  return { timed, anytime };
}
// Routine steps: one per line, an emoji first is optional ("🪥 Brush teeth").
const EMO_RE = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)\s*/u;
export function parseSteps(text) {
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 12).map((l) => {
    const m = EMO_RE.exec(l);
    return m ? { emoji: m[1], title: l.slice(m[0].length).trim() || m[1] } : { emoji: '', title: l };
  });
}
/** Only routines from before Dec 30 still carry steps; routines.js turns them into chores. */
export function stepsOf(c) { return Array.isArray(c && c.steps) ? c.steps.filter((s) => s && s.title) : []; }
// Step ticks of the old routines: one row per tick, id = `${day}|${choreId}#${stepIndex}`.
/** Ticks (and their removal marks) older than two weeks are dropped so the family's data stays small. */
export function pruneTicks(rows, today) {
  const d = new Date(today + 'T12:00:00'); d.setDate(d.getDate() - 14);
  const cut = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return (rows || []).filter((x) => x && String(x.id).slice(0, 10) >= cut);
}
