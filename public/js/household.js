import { addDays, iso, parse } from './util.js';
export const mapsUrl = address => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(String(address).trim())}`;
export const recipeMatches = (r, kind, kosherOn) => !kosherOn || !kind || r.kind === kind;
export function nextTodo(t, today) {
  const freq = t.recur?.freq; if (!t.due || !freq || freq === 'none') return null;
  const origin = parse(t.repeatAnchor || t.due); let d = t.due; let n = 0;
  do { n++; const base = parse(t.due); if (freq === 'daily' || freq === 'weekly') d = addDays(t.due, n * (freq === 'daily' ? 1 : 7)); else { const m = base.getMonth() + n * (freq === 'yearly' ? 12 : 1); const last = new Date(base.getFullYear(), m + 1, 0).getDate(); d = iso(new Date(base.getFullYear(), m, Math.min(origin.getDate(), last))); } } while (d <= today && n < 4000);
  if (t.recur.until && d > t.recur.until) return null;
  return { ...t, id: `${t.seriesId || t.id}|${d}`, seriesId: t.seriesId || t.id, repeatAnchor: t.repeatAnchor || t.due, due: d, done: false };
}
export function prepFromInput(day, text, at) { if (!text.trim()) return null; const ms = new Date(at).getTime(); if (!Number.isFinite(ms)) return null; return { text: text.trim().slice(0,300), offset: ms - parse(day).getTime() }; }
export const prepAt = p => p.date && p.prep ? parse(p.date).getTime() + p.prep.offset : null;
export function extraReminders(doc, from, days, opts = {}) {
  const rows = []; const now = opts.now ?? Date.now();
  const add = (key, at, title, body, url) => { if (at >= now && at <= parse(addDays(from, days + 1)).getTime()) rows.push({ key, at, title, body, url }); };
  for (const t of doc.todos || []) if (!t.deleted && !t.done && t.due && t.reminderTime) add('todo-' + t.id, new Date(`${t.due}T${t.reminderTime}`).getTime(), t.title, 'To-do reminder', '#/lists');
  for (const p of doc.mealPlan || []) if (!p.deleted && p.prep && p.date) add('prep-' + p.id, prepAt(p), 'Prep Ahead', p.prep.text, '#/meals');
  for (let i=0; i<days; i++) {
    const day = addDays(from,i);
    for (const c of doc.chores || []) if (!c.deleted && c.reminderTime && opts.choreOccurs?.(c,day) && !opts.choreDone?.(c,day)) add(`chore-${c.id}-${day}`, new Date(`${day}T${c.reminderTime}`).getTime(), c.title, 'Chore reminder', '#/chores');
    if (opts.morning?.on) add('morning-' + day, new Date(`${day}T${opts.morning.time || '07:30'}`).getTime(), 'Good morning ☀️', opts.summary(day), '#/home');
    if (opts.pantry?.on && parse(day).getDay() === Number(opts.pantry.day)) add('pantry-' + day, new Date(`${day}T${opts.pantry.time || '10:00'}`).getTime(), 'Pantry check', 'Check your staples and add what you need to Groceries.', '#/lists?pantry=1');
  }
  for (const d of doc.dates || []) if (!d.deleted && d.kind === 'yahrtzeit' && d.nextDate && d.reminderTime) add('yahrtzeit-' + d.id + '-' + d.nextDate, new Date(`${addDays(d.nextDate,d.reminderPrevious ? -1 : 0)}T${d.reminderTime}`).getTime(), 'Yahrtzeit · ' + d.label, d.hebLabel || d.nextDate, '#/home');
  return rows;
}
