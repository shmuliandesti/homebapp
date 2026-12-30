import { _t, hebDate } from './i18n.js';
import { addDays, iso, parse } from './util.js';
export const mapsUrl = address => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(String(address).trim())}`;
export const recipeMatches = (r, kind, kosherOn) => !kosherOn || !kind || r.kind === kind;
export const showMealShabbosCards = (day, kosherOn) => kosherOn && [5, 6].includes(parse(day).getDay());
export const missingMealListGroups = missing => missing.map(m => ({ title: m.for.join(', '), items: [m.item] }));
// Empty selections mean all; selections within a group are OR, groups combine with AND.
export function recipeFilterMatches(r, categories = [], statuses = [], kosherOn = true) {
  return (!categories.length || categories.includes(r.category || '__none')) &&
    (!kosherOn || !statuses.length || statuses.includes(r.kind));
}
export function leftoverInWeek(l, week) {
  if (!l || l.deleted || l.done || !/^\d{4}-\d{2}-\d{2}$/.test(l.made || '') || !/^\d{4}-\d{2}-\d{2}$/.test(l.useBy || '')) return false;
  // Compare week spans, not individual dates: retain food throughout its expiration week.
  return l.made <= addDays(week, 6) && l.useBy >= week;
}
export function nextTodo(t, today) {
  const freq = t.recur?.freq; if (!t.due || !freq || freq === 'none') return null;
  const origin = parse(t.repeatAnchor || t.due); let d = t.due; let n = 0;
  do { n++; const base = parse(t.due); if (freq === 'daily' || freq === 'weekly') d = addDays(t.due, n * (freq === 'daily' ? 1 : 7)); else { const m = base.getMonth() + n * (freq === 'yearly' ? 12 : 1); const last = new Date(base.getFullYear(), m + 1, 0).getDate(); d = iso(new Date(base.getFullYear(), m, Math.min(origin.getDate(), last))); } } while (d <= today && n < 4000);
  if (t.recur.until && d > t.recur.until) return null;
  return { ...t, id: `${t.seriesId || t.id}|${d}`, seriesId: t.seriesId || t.id, repeatAnchor: t.repeatAnchor || t.due, due: d, done: false };
}
export function prepFromInput(day, text, at) { if (!text.trim()) return null; const ms = new Date(at).getTime(); if (!Number.isFinite(ms)) return null; return { text: text.trim().slice(0,300), offset: ms - parse(day).getTime() }; }
export const prepAt = p => p.date && p.prep ? parse(p.date).getTime() + p.prep.offset : null;
// The same chore rows feed both open-app and closed-app reminders. The caller supplies the
// occurrence and completion rules so custom schedules and shared chores stay identical.
export function choreReminderRows(doc, from, days, opts = {}) {
  const rows = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    for (const c of doc.chores || []) if (!c.deleted && c.reminderTime && opts.choreOccurs?.(c, day) && !opts.choreDone?.(c, day)) rows.push({ key: `chore-${c.id}-${day}`, at: new Date(`${day}T${c.reminderTime}`).getTime(), title: c.title, body: _t('Chore reminder'), url: '#/chores' });
    for (const r of doc.routines || []) {
      if (r.deleted || !r.reminderTime) continue;
      const open = (doc.chores || []).some((c) => !c.deleted && c.routineId === r.id && opts.choreOccurs?.(c, day) && !opts.choreDone?.(c, day));
      if (open) rows.push({ key: `chore-${r.id}-${day}`, at: new Date(`${day}T${r.reminderTime}`).getTime(), title: r.title, body: _t('Routine reminder'), url: '#/chores' });
    }
  }
  return rows;
}
export function extraReminders(doc, from, days, opts = {}) {
  const rows = []; const now = opts.now ?? Date.now();
  const add = (key, at, title, body, url) => { if (at >= now && at <= parse(addDays(from, days + 1)).getTime()) rows.push({ key, at, title, body, url }); };
  for (const t of doc.todos || []) if (!t.deleted && !t.done && t.due && t.reminderTime) add('todo-' + t.id, new Date(`${t.due}T${t.reminderTime}`).getTime(), t.title, _t('To-do reminder'), '#/lists');
  for (const p of doc.mealPlan || []) if (!p.deleted && p.prep && p.date) add('prep-' + p.id, prepAt(p), _t('Prep Ahead'), p.prep.text, '#/meals');
  for (const r of choreReminderRows(doc, from, days, opts)) add(r.key, r.at, r.title, r.body, r.url);
  for (let i=0; i<days; i++) {
    const day = addDays(from,i);
    if (opts.morning?.on) add('morning-' + day, new Date(`${day}T${opts.morning.time || '07:30'}`).getTime(), _t('Good morning ☀️'), opts.summary(day), '#/home');
    if (opts.pantry?.on && parse(day).getDay() === Number(opts.pantry.day)) add('pantry-' + day, new Date(`${day}T${opts.pantry.time || '10:00'}`).getTime(), _t('Pantry check'), _t('Check your staples and add what you need to Groceries.'), '#/lists?pantry=1');
  }
  for (const d of doc.dates || []) if (!d.deleted && d.kind === 'yahrtzeit' && d.nextDate && d.reminderTime) add('yahrtzeit-' + d.id + '-' + d.nextDate, new Date(`${addDays(d.nextDate,d.reminderPrevious ? -1 : 0)}T${d.reminderTime}`).getTime(), _t('Yahrtzeit ·') + ' ' + d.label, hebDate(d.hebLabel) || d.nextDate, '#/home');
  return rows;
}
