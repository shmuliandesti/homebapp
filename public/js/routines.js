import { assigneesOf, completionMode, choreEmoji, cleanTime, splitDay, stepsOf } from './choreview.js';
import { choreFreq, choreInterval } from './extras.js';
import { addDays } from './util.js';
// Routines (Dec 30): plain rules, no page code and no store.
// A chore stands on its own, or it belongs to one routine (`routineId`, in `routineOrder`). Every chore keeps its own
// name, stars, people, days, time and history; the `routines` record is the group. Its people, days and time are what
// chores in it follow, unless a chore was given its own.

const PEOPLE = ['kidId', 'kidIds', 'completionMode'];
const DAYS = ['freq', 'days', 'interval', 'repeatAnchor', 'date', 'monthDay', 'monthBy', 'nth', 'wd'];
const KEYS = {
  people: (c) => [...assigneesOf(c)].sort().join() + (assigneesOf(c).length > 1 ? completionMode(c) : ''),
  days: (c) => {
    const f = choreFreq(c); const n = choreInterval(c); const start = c.repeatAnchor || c.date || '';
    if (f === 'once' || f === 'yearly') return `${f}|${c.date || ''}`;
    const on = f === 'weekly' ? [...(c.days || [])].sort().join() : f === 'monthly' ? [c.monthBy || 'date', c.nth || '', c.wd ?? '', c.monthDay || ''].join() : '';
    return `${f}|${n}|${on}|${start}`;
  },
  time: (c) => cleanTime(c.time),
};
const GROUPS = { people: PEOPLE, days: DAYS, time: ['time'] };
/** The people, days and time of a routine, to give to a chore in it. */
export const planOf = (r) => Object.fromEntries([...PEOPLE, ...DAYS, 'time'].map((k) => [k, r[k]]));
/** True when a chore simply follows its routine. */
export const follows = (c, r) => Object.keys(KEYS).every((g) => KEYS[g](c) === KEYS[g](r));
/** After a routine changed: what a chore in it becomes. Anything the chore was given as its own stays. */
export function followRoutine(c, before, after) {
  const out = { ...c };
  for (const g of Object.keys(GROUPS)) if (KEYS[g](c) === KEYS[g](before)) for (const k of GROUPS[g]) out[k] = after[k];
  return out;
}

/** Stars for one chore. A chore in a routine may be worth none; on its own it is worth at least one. */
export const choreStars = (c) => c?.routineId ? Math.max(0, Math.round(Number(c.stars ?? 1)) || 0) : (Number(c?.stars) || 1);
export const choresOf = (chores, routineId) => chores.filter((c) => !c.deleted && c.routineId === routineId).sort((a, b) => (a.routineOrder || 0) - (b.routineOrder || 0));

// A routine shows its own time while a chore still keeps it; otherwise the earliest, and only when every chore has one.
const timeOf = (b) => { const all = b.rows.map((r) => cleanTime(r.c.time)); const own = cleanTime(b.routine.time); return all.includes(own) ? own : all.every(Boolean) ? [...all].sort()[0] : ''; };
/**
 * A day's rows → what the page shows: a chore on its own, or a routine holding its rows (one per person).
 * rows: [{ c, k, done, personId }]. Each block: { key, c, k, done, rows, routine? }; `c` carries title, emoji and time.
 */
export function blocks(rows, routines) {
  const by = new Map(routines.filter((r) => !r.deleted).map((r) => [r.id, r])); const out = []; const seen = new Map();
  for (const r of rows) {
    const routine = by.get(r.c.routineId);
    if (!routine) { out.push({ key: `${r.c.id}|${r.personId || ''}`, c: r.c, k: r.k, personId: r.personId || '', done: r.done, rows: [r] }); continue; }
    const shared = completionMode(r.c) === 'any' && assigneesOf(r.c).length > 1;
    const key = `${routine.id}|${shared ? assigneesOf(r.c).join('+') : r.k?.id || ''}`;
    if (!seen.has(key)) { const b = { key, routine, k: r.k, personId: r.personId || '', rows: [] }; seen.set(key, b); out.push(b); }
    seen.get(key).rows.push(r);
  }
  for (const b of seen.values()) {
    b.rows.sort((x, y) => (x.c.routineOrder || 0) - (y.c.routineOrder || 0));
    b.done = b.rows.every((r) => r.done);
    b.c = { id: b.routine.id, title: b.routine.title, emoji: b.routine.emoji, time: timeOf(b), steps: b.rows.map((r) => r.c) };
  }
  return out;
}
/** Finished chores and routines are hidden unless asked for; an unfinished routine keeps its ticked chores in sight. */
export const visibleBlocks = (list, showCompleted = false) => list.filter((b) => showCompleted || !b.done);
export const byTime = (list) => { const { timed, anytime } = splitDay(list); return [...timed, ...anytime]; };

/** Kid mode: the day's open chores, one at a time; a routine's chores stay together and in order. */
export function kidQueue(rows, routines) {
  return byTime(blocks(rows, routines)).flatMap((b) => b.rows.map((r, i) => ({ done: r.done, choreId: r.c.id, personId: r.personId || '', key: `${r.c.id}|${r.personId || ''}`, emoji: choreEmoji(r.c), title: r.c.title, routine: b.routine ? b.routine.title : '', n: b.routine ? i + 1 : 0, of: b.routine ? b.rows.length : 0 }))).filter((s) => !s.done);
}

/** A total spread over n chores; what is left over goes to the last ones, so 2 stars over 5 is 0 0 0 1 1. */
export function shareOut(total, n) {
  const base = Math.floor(total / n); const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i >= n - extra ? 1 : 0));
}

/**
 * Before Dec 30 a routine was one chore with typed-in steps. Each becomes a routine (same id) and one real chore per step.
 * Stars stay the same in total, the last 60 days stay ticked, and steps ticked today stay ticked.
 * Ids and times come from the old record, so two devices make the same rows and a later edit always wins.
 * Returns the collections to replace, or null when there is nothing to do.
 */
export function splitOldRoutines(doc, { today, isKid = () => false, kinds = () => [], keepDays = 60 }) {
  const old = (doc.chores || []).filter((c) => c && !c.deleted && stepsOf(c).length);
  if (!old.length) return null;
  const maps = Object.fromEntries(['chores', 'routines', 'starLog'].map((k) => [k, new Map((doc[k] || []).map((x) => [x.id, x]))]));
  const put = (coll, rec) => { const cur = maps[coll].get(rec.id); if (!cur || (cur.updatedAt || 0) < rec.updatedAt) maps[coll].set(rec.id, rec); };
  const cut = addDays(today, -keepDays);
  for (const c of old) {
    const steps = stepsOf(c); const at = (c.updatedAt || 0) + 1; const stars = shareOut(Number(c.stars) || 1, steps.length);
    const keep = {}; for (const k of [...PEOPLE, ...DAYS, 'time', 'createdOn', 'sample']) if (c[k] !== undefined) keep[k] = c[k];
    const idOf = (i) => `${c.id}~${i}`;
    put('routines', { ...keep, id: c.id, title: c.title, emoji: c.emoji || '', notes: c.notes || '', reminderTime: c.reminderTime || '', updatedAt: at });
    steps.forEach((s, i) => put('chores', { ...keep, id: idOf(i), title: s.title, emoji: s.emoji || '', stars: stars[i], routineId: c.id, routineOrder: i, updatedAt: at }));
    maps.chores.set(c.id, { id: c.id, deleted: true, updatedAt: at });
    const eachPerson = assigneesOf(c).length > 1 && completionMode(c) !== 'any';
    const done = new Set();
    for (const s of (doc.starLog || []).filter((x) => x && !x.deleted && x.choreId === c.id && x.date >= cut)) {
      const got = shareOut(Math.max(0, s.stars || 0), steps.length); const last = steps.length - 1;
      if (s.date === today) done.add(s.kidId || '');
      steps.forEach((_, i) => put('starLog', { id: `${idOf(i)}|${s.date}${eachPerson ? `|${s.kidId || ''}` : ''}`, kidId: s.kidId || '', choreId: idOf(i), routineId: c.id, date: s.date, stars: got[i], completedAt: s.completedAt || s.updatedAt || 0, updatedAt: (s.updatedAt || 0) + 1,
        // It was one finished chore before, so badges still count it once.
        ...(i === last ? { badgeKinds: [...new Set([...(s.badgeKinds || ['helping', ...kinds(c)]), 'routine'])] } : { badgeKinds: [], part: true }) }));
      maps.starLog.set(s.id, { id: s.id, deleted: true, updatedAt: (s.updatedAt || 0) + 1 });
    }
    for (const t of (doc.stepTicks || []).filter((x) => x && !x.deleted && String(x.id).startsWith(`${today}|${c.id}`))) {
      const m = /^(?:\|(.*))?#(\d+)$/.exec(String(t.id).slice(today.length + 1 + c.id.length)); const i = m ? Number(m[2]) : -1;
      if (!m || i >= steps.length) continue;
      const who = m[1] || assigneesOf(c)[0] || ''; if (done.has(who)) continue;
      put('starLog', { id: `${idOf(i)}|${today}${eachPerson ? `|${who}` : ''}`, kidId: who, choreId: idOf(i), routineId: c.id, date: today, stars: isKid(who) ? stars[i] : 0, completedAt: t.updatedAt || 0, updatedAt: (t.updatedAt || 0) + 1, badgeKinds: ['helping'] });
    }
  }
  return Object.fromEntries(Object.entries(maps).map(([k, m]) => [k, [...m.values()]]));
}
