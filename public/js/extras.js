import { _t } from './i18n.js';
// v1.5 helpers (pure, no DOM; tested in test/v15.test.mjs): reminders, morning summary, "What can I make?",
// leftovers, usual items, chore repeats + streaks, holiday copy + guest scaling, budgets, birthdays.
import { parseIng, normName, amountText } from './lists.js';

const pad = (n) => String(n).padStart(2, '0');
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (iso, hhmm = '00:00') => { const [y, m, d] = iso.split('-').map(Number); const [h, mi] = (hhmm || '00:00').split(':').map(Number); return new Date(y, m - 1, d, h || 0, mi || 0); };
const addDaysIso = (iso, n) => { const d = at(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const daysBetweenIso = (a, b) => Math.round((at(b) - at(a)) / 864e5);

// ---- calendar reminders. ev.remind = minutes before (10, 30, 60, 1440); 0/absent = none.
export const REMIND_OPTIONS = [[0, _t('No reminder')], [10, _t('10 minutes before')], [30, _t('30 minutes before')], [60, _t('1 hour before')], [120, _t('2 hours before')], [1440, _t('1 day before')]];
export const MAX_REMIND_MINUTES = 20160;
export function reminderMinutes(ev) {
  const values = Array.isArray(ev.reminders) ? ev.reminders : Number(ev.remind) > 0 ? [ev.remind] : [];
  return [...new Set(values.map(Number).filter(m => Number.isInteger(m) && m >= 0 && m <= MAX_REMIND_MINUTES))].sort((a,b) => a-b);
}
export function customReminderMinutes(value, unit) {
  const n = Number(value); const factor = { minutes: 1, hours: 60, days: 1440 }[unit];
  const minutes = n * factor;
  return String(value).trim() && Number.isFinite(n) && n > 0 && Number.isInteger(minutes) && minutes <= MAX_REMIND_MINUTES ? minutes : null;
}
export function reminderChoiceLabel(m) {
  if (m === 0) return _t('At event time');
  const n = m % 1440 === 0 ? m / 1440 : m % 60 === 0 ? m / 60 : m;
  return m % 1440 === 0 ? _t('{0} day{1} before', n, n === 1 ? '' : 's') : m % 60 === 0 ? _t('{0} hour{1} before', n, n === 1 ? '' : 's') : _t('{0} minute{1} before', n, n === 1 ? '' : 's');
}
/** The choices for "Remind me": the standard ones plus whatever this event already uses. */
export function remindChoices(cur) {
  const m = Number(cur) || 0; const out = REMIND_OPTIONS.filter(([v]) => v > 0);
  if (m > 0 && !out.some(([v]) => v === m)) out.push([m, m % 1440 === 0 ? _t('{0} days before', m / 1440) : m % 60 === 0 ? _t('{0} hours before', m / 60) : _t('{0} minutes before', m)]);
  return out.sort((x, y) => x[0] - y[0]);
}
// occs: [{ id, title, on (date), start ('HH:MM'), allDay, remind }] → reminders due in [from, to] (Date ms).
export function dueReminders(occs, fromMs, toMs) {
  const out = [];
  for (const o of occs) {
    if (o.deleted) continue;
    const startAt = at(o.on, o.allDay ? '09:00' : o.start || '09:00').getTime();
    for (const m of reminderMinutes(o)) {
    const fire = startAt - m * 60e3;
    if (fire >= fromMs && fire <= toMs) out.push({ key: `${o.id}|${o.on}|${m}`, title: o.title, on: o.on, start: o.allDay ? '' : o.start || '', fire, startAt, minutes: m });
    }
  }
  return out.sort((a, b) => a.fire - b.fire);
}
export const remindLabel = (m) => m === 0 ? _t('now') : m >= 1440 && m % 1440 === 0 ? _t('in {0} day{1}', m / 1440, m === 1440 ? '' : 's') : m >= 60 ? (m % 60 === 0 ? _t('in {0} hour{1}', m / 60, m === 60 ? '' : 's') : _t('in {0} min', m)) : _t('in {0} min', m);
// Morning summary: is it due now? (time 'HH:MM', lastShown iso date)
export function morningDue(now, time, lastShown) {
  if (!time) return false;
  const today = isoOf(now);
  return lastShown !== today && now >= at(today, time);
}

// ---- "What can I make?" — recipes ranked by how few ingredients are missing.
const STAPLES = new Set(['salt', 'pepper', 'water', 'oil', 'olive oil', 'black pepper', 'sugar']);
const key = (raw) => normName(parseIng(raw).name).replace(/\b(fresh|chopped|diced|large|small|medium|minced|sliced|grated|ground)\b/g, '').replace(/\s+/g, ' ').trim();
export function haveMatches(have, ing) {
  const k = key(ing); if (!k) return true;
  if (STAPLES.has(k)) return true;
  return have.some((h) => { const hk = key(h); return hk && (hk === k || k.includes(hk) || hk.includes(k)); });
}
export function rankRecipes(recipes, have) {
  return recipes.filter((r) => (r.ingredients || []).length)
    .map((r) => { const missing = r.ingredients.filter((i) => !haveMatches(have, i)); return { recipe: r, missing, have: r.ingredients.length - missing.length, total: r.ingredients.length }; })
    .filter((x) => x.have > 0)
    .sort((a, b) => a.missing.length - b.missing.length || b.have - a.have || a.recipe.name.localeCompare(b.recipe.name));
}

// ---- leftovers: { id, name, made, useBy, done }. Default use-by: 3 days for meat/fish/dairy/rice, else 4.
export function defaultUseBy(name, made) {
  return addDaysIso(made, /chicken|meat|beef|fish|salmon|tuna|turkey|shnitzel|schnitzel|brisket|dairy|milk|cheese|rice|soup|egg/i.test(name || '') ? 3 : 4);
}
export function leftoverStatus(l, today) {
  const left = daysBetweenIso(today, l.useBy);
  return { left, level: left < 0 ? 'expired' : left <= 1 ? 'soon' : 'ok', label: left < 0 ? _t('use-by passed {0} day{1} ago', -left, left === -1 ? '' : 's') : left === 0 ? _t('use today') : left === 1 ? _t('use by tomorrow') : _t('use within {0} days', left) };
}

// ---- usual items: counts of how often each item was added to a list.
export function bumpUsual(usual, name, list, now = Date.now()) {
  const n = normName(parseIng(name).name);
  return { ...(usual || {}), id: `u:${list}:${n}`, key: n, name: (usual && usual.name) || parseIng(name).name, list, n: ((usual && usual.n) || 0) + 1, last: now };
}
export function topUsuals(usuals, openNames, k = 8) {
  const open = new Set(openNames.map((x) => normName(parseIng(x).name)));
  return usuals.filter((u) => u.n >= 2 && !open.has(u.key) && !u.hidden).sort((a, b) => b.n - a.n || b.last - a.last).slice(0, k);
}

// ---- chores: c.freq 'daily' | 'weekly' (c.days) | 'monthly' (c.monthDay). Older chores have only days
// (none = every day), which reads as daily/weekly exactly as before. interval and repeatAnchor add
// custom every-N-days/weeks/months schedules without changing older records.
export function choreFreq(c) { return c.freq || (c.days && c.days.length && c.days.length < 7 ? 'weekly' : 'daily'); }
export function choreInterval(c) { const n = Number(c?.interval); return Number.isInteger(n) && n >= 1 && n <= 99 ? n : 1; }
const choreAnchor = (c) => c.repeatAnchor || c.date || c.createdOn || '';
const validIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const weekStart = (iso) => { const d = at(iso); d.setDate(d.getDate() - d.getDay()); return isoOf(d); };
const monthDiff = (a, b) => { const x = at(a), y = at(b); return (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth(); };
const nthWeekday = (d) => Math.ceil(d.getDate() / 7);
export function choreOn(c, iso) {
  const f = choreFreq(c); const d = at(iso); const interval = choreInterval(c); const anchor = choreAnchor(c);
  if (c.date && iso < c.date) return false;
  if (f === 'once') return c.date === iso;
  if (f === 'yearly') return !!c.date && c.date.slice(5) === iso.slice(5);
  if (f === 'monthly') {
    if (interval > 1 && validIso(anchor)) { const diff = monthDiff(anchor, iso); if (diff < 0 || diff % interval) return false; }
    const by = c.monthBy || 'date';
    if (by === 'weekday') { const wd = Number.isInteger(c.wd) ? c.wd : (validIso(anchor) ? at(anchor).getDay() : 0); const nth = Number(c.nth) || (validIso(anchor) ? nthWeekday(at(anchor)) : 1); return d.getDay() === wd && nthWeekday(d) === nth; }
    if (by === 'last') { const wd = Number.isInteger(c.wd) ? c.wd : (validIso(anchor) ? at(anchor).getDay() : 0); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return d.getDay() === wd && d.getDate() + 7 > last; }
    const md = Number(c.monthDay) || (validIso(c.date) ? Number(c.date.slice(8, 10)) : 1); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return d.getDate() === Math.min(md, last);
  }
  if (f === 'weekly') {
    const days = Array.isArray(c.days) ? c.days : [];
    if (days.length && !days.includes(d.getDay())) return false;
    if (interval > 1 && validIso(anchor)) { const diff = daysBetweenIso(weekStart(anchor), weekStart(iso)); return diff >= 0 && diff % (interval * 7) === 0; }
    return true;
  }
  if (f === 'daily' && interval > 1 && validIso(anchor)) { const diff = daysBetweenIso(anchor, iso); return diff >= 0 && diff % interval === 0; }
  return true;
}
// Streak: consecutive scheduled days done, counting back from today (today counts once done; an
// unticked today does not break it yet). doneOn(iso) → bool.
export function choreStreak(c, today, doneOn, maxBack = 400) {
  let n = 0; let iso = today; let first = true;
  for (let i = 0; i < maxBack; i++, iso = addDaysIso(iso, -1)) {
    if (c.createdOn && iso < c.createdOn) break;
    if (!choreOn(c, iso)) continue;
    if (doneOn(iso)) n++;
    else if (!first) break;
    first = false;
  }
  return n;
}

// ---- holidays: copy to new dates; guest scaling (an adult = 1, a child = 0.5).
export function scaleIng(raw, f) {
  if (!f || Math.abs(f - 1) < 0.01) return raw;
  const p = parseIng(raw); if (p.q == null) return raw;
  const q = Math.round(p.q * f * 4) / 4 || 0.25;
  return `${amountText([{ q, u: p.u }]).replace(/^×/, '')} ${p.name}`.trim();
}
// Holiday h with its plans and todos → new holiday + copies on new dates (plans shift by day number).
export function copyHoliday(h, plans, todos, { id, name, start }) {
  const nh = { ...h, id, name: name || h.name, start };
  delete nh.updatedAt;
  const shift = daysBetweenIso(h.start, start);
  if (Array.isArray(h.dates) && h.dates.length) nh.dates = h.dates.map((d) => addDaysIso(d, shift)); // picked dates move together
  delete nh.hebcal;
  const np = plans.filter((p) => p.holidayId === h.id && !p.deleted).map((p) => {
    const slot = String(p.slot).replace(`hol:${h.id}:`, `hol:${id}:`); const date = addDaysIso(p.date, shift);
    const c = { ...p, id: `${date}|${slot}`, date, slot, holidayId: id }; delete c.updatedAt; return c;
  });
  const nt = todos.filter((t) => t.listId === `hol:${h.id}` && !t.deleted).map((t) => { const c = { ...t, id: undefined, listId: `hol:${id}`, done: false, due: t.due ? addDaysIso(t.due, shift) : '' }; delete c.updatedAt; delete c.id; return c; });
  return { holiday: nh, plans: np, todos: nt };
}

// ---- budgets: { id, category, amount } monthly; spending from YNAB categories or manual entries.
export function budgetLevel(spent, amount) {
  const pct = amount > 0 ? (spent / amount) * 100 : 0;
  return { pct, level: pct >= 100 ? 'over' : pct >= 80 ? 'low' : '' };
}
export function monthSpend(entries, month /* 'YYYY-MM' */) {
  const out = {};
  for (const e of entries) if (!e.deleted && String(e.date || '').startsWith(month)) out[e.category] = (out[e.category] || 0) + (Number(e.amount) || 0);
  return out;
}

// ---- birthdays & anniversaries: next occurrence on or after today, days to go, age/years turning.
export function nextOccurrence(dateIso, today) {
  const [y, m, d] = dateIso.split('-').map(Number); const t = at(today);
  let year = t.getFullYear();
  const mk = (yy) => { const last = new Date(yy, m, 0).getDate(); return isoOf(new Date(yy, m - 1, Math.min(d, last))); };
  let next = mk(year); if (next < today) next = mk(++year);
  return { date: next, days: daysBetweenIso(today, next), turning: y > 1900 ? year - y : null };
}
export function upcomingDates(items, today, limit = 6) {
  return items.map((x) => ({ ...x, ...(x.nextHeb ? { date: x.nextHeb, days: daysBetweenIso(today, x.nextHeb), turning: null } : nextOccurrence(x.date, today)) }))
    .filter((x) => x.days >= 0).sort((a, b) => a.days - b.days).slice(0, limit);
}
