import { _t } from './i18n.js';
// Plan Your Week (Esti, 2026-11-08 10:14 AM: "a card on the home page called Plan Your Week that assists in
// planning the week's meals, shabbos menu, activities, chores etc."; 10:18 AM she picked the progress-ring card).
// Pure functions (no DOM, no store), tested in test/plan.test.mjs.
//
// Data: one `weekPlans` item per week, id = the week key (the Sunday, YYYY-MM-DD):
//   { id, week, done: { meals: true, … }, activities: [{ id, name, day, placeId, eventId }], chores: { choreId: kidId } }
// Dinners and the Shabbos menu are NOT stored here: they live in the app's own meal plan (`mealPlan`),
// so the Meals page and the walkthrough show the same thing and nothing is typed twice.

const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDaysIso = (s, n) => { const d = parseIso(s); d.setDate(d.getDate() + n); return isoOf(d); };

/** The week key: the Sunday (device clock) of the week a date falls in. Accepts a Date or 'YYYY-MM-DD'. */
export function weekKey(d = new Date()) {
  const x = d instanceof Date ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : parseIso(d);
  x.setDate(x.getDate() - x.getDay());
  return isoOf(x);
}
/** The 7 dates Sunday → Saturday of a week key. */
export const weekDays = (wk) => Array.from({ length: 7 }, (_, i) => addDaysIso(wk, i));
/** Dinner days: Sunday to Thursday. */
export const dinnerDays = (wk) => weekDays(wk).slice(0, 5);

export const STEP_NAMES = { meals: _t('Meals'), shabbos: _t('Shabbos menu'), activities: _t('Activities'), chores: _t('Chores'), review: _t('Review') };
/** Steps in order: 4, whether or not the kosher toggle is on (Esti, 2026-11-08 10:41 AM: "all meals should be on one
 *  page"; the Shabbos meals fold into the Meals page on Friday and Shabbos). A week saved with the old Shabbos step
 *  (done.shabbos) still loads; that key is simply not counted any more. */
export const planSteps = () => ['meals', 'activities', 'chores', 'review'];

/** Does a step count as done? done = tapped Next / Done on it (stored), or it has content.
 *  content: { meals: n meals planned anywhere this week, activities: n } (meals counts once any one is planned) */
export function stepDone(key, wp, content = {}) {
  if (wp && wp.done && wp.done[key]) return true;
  if (key === 'meals') return (content.meals || 0) > 0;
  if (key === 'shabbos') return (content.shabbos || 0) > 0;
  if (key === 'activities') return ((wp && wp.activities) || []).length > 0;
  if (key === 'chores') return !!(wp && wp.chores && Object.keys(wp.chores).length);
  return false;
}
/** { steps, done: [keys], n, total, next (first unfinished key or null), left } */
export function planProgress(wp, content, kosherOn) {
  const steps = planSteps(kosherOn);
  const done = steps.filter((k) => stepDone(k, wp, content));
  const next = steps.find((k) => !done.includes(k)) || null;
  return { steps, done, n: done.length, total: steps.length, next, left: steps.length - done.length };
}
/** The Home card's lines. */
export function cardLines(pr) {
  if (!pr.next) return { title: _t('Week planned ✓'), sub: _t('All {0} steps done', pr.total), pill: _t('Review') };
  return { title: _t('Next: {0}', STEP_NAMES[pr.next]), sub: _t('{0} {1} left', pr.left, pr.left === 1 ? _t('step') : _t('steps')), pill: _t('Continue') };
}
/** The ring's arc: stroke-dasharray for a circle of circumference c. */
export const ringDash = (n, total, c) => { const f = total ? Math.max(0, Math.min(1, n / total)) : 0; return `${(f * c).toFixed(2)} ${c.toFixed(2)}`; };

/** "Suggest": fill empty dinner days from saved recipes, never repeating a recipe within the week.
 *  days: [iso] in order · filled: { iso: [mealIds] } (days already planned keep theirs) ·
 *  recipes: [{ id, name, category }] · used: ids already used anywhere this week · rnd: () => [0,1)
 *  Returns { iso: mealId } for the days it filled (fewer when it runs out of unused recipes). */
export function suggestDinners(days, filled, recipes, used = [], rnd = Math.random) {
  const taken = new Set([...used, ...Object.values(filled || {}).flat()]);
  const pool = (recipes || []).filter((r) => r && r.id && !r.deleted && !taken.has(r.id));
  // dinner-ish categories first when there are any (a "Dinner" or "Mains" category), then the rest
  const pref = (r) => (/dinner|main|supper|entr/i.test(r.category || '') ? 0 : /breakfast|dessert|snack|drink|baking|side/i.test(r.category || '') ? 2 : 1);
  const shuffled = pool.map((r) => ({ r, k: rnd() })).sort((a, b) => pref(a.r) - pref(b.r) || a.k - b.k).map((x) => x.r);
  const out = {}; let i = 0;
  for (const d of days) {
    if ((filled[d] || []).length) continue;
    const r = shuffled[i++]; if (!r) break;
    out[d] = r.id;
  }
  return out;
}

/** The Meals page of the walkthrough: every day Sunday → Shabbos, each with the family's meal slots (the same slots
 *  the Meals page shows, minus the ones hidden on this device). With the kosher toggle on, the Shabbos meals sit
 *  on Friday and Shabbos under their own names, on the same slots as before (shabbosSlots), even when hidden.
 *  slots: [[key, label]] · returns [{ day, slots: [{ day, slot, label, kind, shabbos }] }] */
export function mealCells(wk, slots, { kosherOn = false, customSlots = [] } = {}) {
  const sh = kosherOn ? shabbosSlots(wk, customSlots) : [];
  return weekDays(wk).map((day) => {
    const mine = sh.filter((x) => x.day === day);
    const out = (slots || []).map(([slot, label]) => { const s = mine.find((x) => x.slot === slot); return { day, slot, label: s ? s.label : label, kind: slotKind(slot, label), shabbos: !!s }; });
    for (const s of mine) if (!out.some((c) => c.slot === s.slot)) out.push({ day, slot: s.slot, label: s.label, kind: slotKind(s.slot, s.label), shabbos: true });
    return { day, slots: out };
  });
}
/** What kind of meal a slot or a recipe category is: breakfast · lunch · dinner · snack · dessert · null (any). */
export function slotKind(key, label = '') {
  const s = `${key || ''} ${label || ''}`.toLowerCase();
  if (/breakfast|brunch/.test(s)) return 'breakfast';
  if (/lunch/.test(s)) return 'lunch';
  if (/dinner|supper|main|entr/.test(s)) return 'dinner';
  if (/dessert|sweet|baking|cake/.test(s)) return 'dessert';
  if (/snack/.test(s)) return 'snack';
  return null;
}
/** "Suggest" on the Meals page: fill every empty slot from saved recipes, matched to the slot's kind where recipes
 *  have one (a "Breakfast" recipe goes to breakfast first), never repeating a recipe within the week.
 *  cells: [{ day, slot, kind }] · filled: { 'day|slot': [ids or 'typed'] } · used: ids already used this week ·
 *  Returns { 'day|slot': mealId } for the cells it filled (fewer when it runs out of unused recipes). */
export function suggestMeals(cells, filled, recipes, used = [], rnd = Math.random) {
  const taken = new Set([...used, ...Object.values(filled || {}).flat()]);
  const pool = (recipes || []).filter((r) => r && r.id && !r.deleted && !taken.has(r.id)).map((r) => ({ r, k: rnd(), kind: slotKind('', r.category || '') }))
    .sort((a, b) => a.k - b.k);
  const empty = (cells || []).filter((c) => !((filled || {})[`${c.day}|${c.slot}`] || []).length);
  const out = {}; const usedNow = new Set();
  const take = (c, ok) => { const x = pool.find((p) => !usedNow.has(p.r.id) && ok(p)); if (!x) return false; usedNow.add(x.r.id); out[`${c.day}|${c.slot}`] = x.r.id; return true; };
  // pass 1: same kind (lunch also takes dinner-kind mains when it has none) · pass 2: recipes with no kind · pass 3: anything left
  for (const c of empty) if (c.kind) take(c, (p) => p.kind === c.kind);
  for (const c of empty) if (!out[`${c.day}|${c.slot}`]) take(c, (p) => !p.kind || (c.kind === 'lunch' && p.kind === 'dinner') || (!c.kind && p.kind === 'dinner'));
  for (const c of empty) if (!out[`${c.day}|${c.slot}`]) take(c, (p) => !(c.kind === 'breakfast' && p.kind === 'dessert'));
  return out;
}

/** The calendar event an activity puts on its day (all day, the whole family). */
export function activityEvent(a, eventId) {
  return { id: eventId, title: a.name, date: a.day, allDay: true, start: '', end: '', who: ['family'], notes: _t('From Plan Your Week'), recur: { freq: 'none', days: [] }, remind: 0, planWeek: a.week || '' };
}
/** Add an activity to a week plan → { wp, event }. The event id is stored on the activity so removing it removes the event. */
export function addActivity(wp, { id, name, day, placeId = '', week = '' }, eventId) {
  const a = { id, name: String(name || '').trim(), day, placeId, eventId };
  if (!a.name || !a.day) return { wp, event: null };
  const next = { ...(wp || {}), activities: [...((wp && wp.activities) || []), a] };
  return { wp: next, event: activityEvent({ ...a, week }, eventId) };
}
export function removeActivity(wp, id) {
  const a = ((wp && wp.activities) || []).find((x) => x.id === id);
  return { wp: { ...(wp || {}), activities: ((wp && wp.activities) || []).filter((x) => x.id !== id) }, eventId: a ? a.eventId : null };
}

/** Fun picks for the Activities step: saved ♡ first, then the rest, filtered by a search, no duplicates. */
export function activityChoices(saved, places, q = '') {
  const seen = new Set(); const out = [];
  const needle = String(q || '').trim().toLowerCase();
  const push = (p, fav) => { if (!p || !p.name) return; const k = String(p.id || p.name).toLowerCase(); if (seen.has(k)) return; if (needle && !String(p.name).toLowerCase().includes(needle) && !String(p.kind || p.cat || '').toLowerCase().includes(needle)) return; seen.add(k); out.push({ id: String(p.id || p.name), name: p.name, fav }); };
  for (const s of (saved || []).filter((x) => x.fav && x.place)) push(s.place, true);
  for (const s of (saved || []).filter((x) => !x.fav && x.place)) push(s.place, false);
  for (const p of places || []) push(p, false);
  return out;
}

/** The Shabbos meals, mapped onto the app's existing meal slots (the same mapping the app's own move of the old
 *  Shabbos slots uses: Shabbos dinner → Friday Dinner, Shabbos lunch → Lunch, Seudah shlishit → Snack, unless the
 *  family named a custom meal for it). */
export function shabbosSlots(wk, customSlots = []) {
  const fri = addDaysIso(wk, 5); const sat = addDaysIso(wk, 6);
  const third = (customSlots || []).find((c) => /shalosh|shalosh|seuda|seudah|shlishit|third/i.test(c.name || ''));
  return [
    { key: 'fri', label: _t('Friday night'), day: fri, slot: 'dinner' },
    { key: 'lunch', label: _t('Shabbos lunch'), day: sat, slot: 'lunch' },
    { key: 'third', label: _t('Shalosh seudos'), day: sat, slot: third ? third.key : 'snack' },
  ];
}

/** Review counts for the chores step: how many chores are assigned to a kid this week. */
export function choresAssigned(chores, kidIds, days, on) {
  const ids = new Set(kidIds);
  return (chores || []).filter((c) => !c.deleted && ids.has(c.kidId) && days.some((d) => on(c, d))).length;
}
/** "Same as last week": the chore → kid moves needed to match last week's saved assignment. */
export function sameAsLastWeek(chores, lastAssign, kidIds) {
  const ids = new Set(kidIds); const moves = [];
  for (const c of chores || []) { const k = lastAssign && lastAssign[c.id]; if (k && ids.has(k) && c.kidId !== k) moves.push({ id: c.id, kidId: k }); }
  return moves;
}
export const assignmentOf = (chores, kidIds) => { const ids = new Set(kidIds); const out = {}; for (const c of chores || []) if (!c.deleted && ids.has(c.kidId)) out[c.id] = c.kidId; return out; };

/** A short "Zoo Tuesday, Park Thursday" line. */
export function activitiesLine(acts, dayName) {
  return (acts || []).slice().sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)).map((a) => `${a.name} ${dayName(a.day)}`).join(', ');
}
