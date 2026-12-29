import { _t } from './i18n.js';
// Compact Home (pure helpers; tested in test/homecompact.test.mjs). Esti, 2026-11-07: "The home page is too long …
// condense and look nice … still a good idea of what's going on." On for everyone since she approved v4 (10:33 PM).
export const FLAG_KEY = 'homebase.homeCompact';
/** On for everyone since Esti approved it (2026-11-07): the build default wins over any preview-era flag. */
export const compactOn = (stored, buildDefault = false) => (buildDefault ? true : stored === 'on');

/** "HH:MM" → minutes. */
const mins = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** Today's events → the next one still ahead (timed, else all-day) and how many others are on today. */
export function nextEvent(evs, nowMin) {
  const list = (evs || []).slice().sort((a, b) => (a.allDay ? -1 : mins(a.start)) - (b.allDay ? -1 : mins(b.start)));
  const ahead = list.filter((e) => !e.allDay && mins(e.end || e.start) >= nowMin);
  const next = ahead[0] || list.find((e) => e.allDay) || null;
  return { next, more: Math.max(0, list.length - (next ? 1 : 0)), total: list.length, startsIn: next && !next.allDay ? mins(next.start) - nowMin : null };
}
/** "in 3 days" style countdown. */
export const daysAway = (n) => (n <= 0 ? _t('today') : n === 1 ? _t('tomorrow') : _t('in {0} days', n));
/** Month spending as a share of the budget: budgets (spent/amount rows) first, else a YNAB snapshot. */
export function budgetShare(rows, snap) {
  const r = (rows || []).filter((x) => Number(x.b?.amount) > 0);
  if (r.length) { const amt = r.reduce((a, x) => a + Number(x.b.amount), 0); const sp = r.reduce((a, x) => a + (Number(x.spent) || 0), 0); return { pct: Math.round((sp / amt) * 100), over: r.filter((x) => x.level === 'over').map((x) => x.b.category) }; }
  if (snap && Number(snap.budgeted) > 0) return { pct: Math.round((-Number(snap.activity) / Number(snap.budgeted)) * 100), over: [] };
  return null;
}
/** Open-Meteo WMO weather code → an emoji. */
export function wxEmoji(code, isDay = true) {
  const c = Number(code);
  if (c === 0) return isDay ? '☀️' : '🌙'; if (c <= 2) return isDay ? '🌤️' : '☁️'; if (c === 3) return '☁️'; if (c === 45 || c === 48) return '🌫️';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return '🌧️'; if ((c >= 71 && c <= 77) || c === 85 || c === 86) return '❄️'; if (c >= 95) return '⛈️';
  return '🌡️';
}
/** The one-line alert strip: reminders under an hour, budgets over, leftovers due today. Empty → no strip. */
export function alertsLine({ soon = null, over = [], leftovers = [] } = {}) {
  const parts = [];
  if (soon && soon.title != null && soon.in != null && soon.in >= 0 && soon.in < 60) parts.push(_t('⏰ {0} in {1} minute{2}', soon.title, soon.in, soon.in === 1 ? '' : 's'));
  if (over.length) parts.push(_t('🔴 {0} over budget', over.length === 1 ? over[0] : _t('{0} budgets', over.length)));
  if (leftovers.length) parts.push(_t('🥡 Use today: {0}{1}', leftovers.slice(0, 2).join(', '), leftovers.length > 2 ? '…' : ''));
  return parts.join(' · ');
}

// ---- Compact Home chores (Esti picked "A", 2026-11-07): who it's for = their profile color + first initial, never the name.
/** A member color from data, only if it's a plain CSS color (it lands in a style attribute). Else '' (muted stripe). */
export function safeColor(c) {
  const s = String(c == null ? '' : c).trim();
  return /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s) || /^(rgb|rgba|hsl|hsla)\([\d\s.,%]+\)$/i.test(s) ? s : '';
}
/** First letter of the first name, uppercased (a whole emoji/accented letter, not half of one). '' when no name. */
export function firstInitial(name) {
  const s = String(name == null ? '' : name).trim(); if (!s) return '';
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter().segment(s)][0].segment : Array.from(s)[0];
  return seg.toLocaleUpperCase();
}
/** Today's chores for the tile: not-done first (in order), then done ones; a chore checked on Home (pinned) keeps its place. */
export function choreOrder(rows, pinned = new Set()) {
  const keep = (r) => !r.done || pinned.has(r.c.id);
  return [...rows.filter(keep), ...rows.filter((r) => !keep(r))];
}
