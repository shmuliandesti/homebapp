import { _t } from './i18n.js';
import { addDays, startOfWeek } from './util.js';
import { choreFreq } from './extras.js';
import { STARTERS } from './templates.js';
// Family badges (Dec 29): what each badge is for and when it is earned. Plain rules, no page code and no store.
//
// Synced data: `badges` = badges parents made, plus the small reward a parent added to a built-in badge;
// `badgeTicks` = one row per thing that counts and is not already in the chore history; `badgeAwards` = what was earned.
// Ids are built from what happened, so two devices noticing the same thing write the same row.
// Counts only go up: there are no streaks and no comparing children.

export const FAMILY_ID = 'family';
// group: 'own' = a person earns it, 'family' = everyone together, 'given' = a parent gives it.
export const BADGES = [
  { id: 'helping', group: 'own', emoji: '🤝', name: _t('Helping Hand'), about: _t('Finish a chore.'), tiers: [1, 10, 25] },
  { id: 'routine', group: 'own', emoji: '🧩', name: _t('Routine Pro'), about: _t('Finish every chore in a routine.'), tiers: [1, 5, 25] },
  { id: 'early', group: 'own', emoji: '🌅', name: _t('Early Bird'), about: _t('Finish a chore before 9 in the morning.'), tiers: [1, 5, 25] },
  { id: 'kitchen', group: 'own', emoji: '🍳', name: _t('Kitchen Helper'), about: _t('Plan a meal, save a recipe, or do a kitchen or table chore.'), tiers: [1, 5, 25] },
  { id: 'list', group: 'own', emoji: '🛒', name: _t('List Helper'), about: _t('Check off things on a shopping list.'), tiers: [5, 25, 50] },
  { id: 'planner', group: 'own', emoji: '🗓️', name: _t('Planner'), about: _t('Add events to the family calendar.'), tiers: [1, 10, 25] },
  { id: 'erev', group: 'own', emoji: '🕯️', name: _t('Erev Shabbos Star'), about: _t('Finish a chore on a Friday.'), tiers: [1, 5, 18], jewish: true },
  { id: 'challah', group: 'own', emoji: '🍞', name: _t('Challah Helper'), about: _t('Finish a chore that has “challah” in its name.'), tiers: [1, 5, 18], jewish: true },
  { id: 'guest', group: 'own', emoji: '🚪', name: _t('Guest Welcomer'), about: _t('Finish a chore that has “guests” or “company” in its name.'), tiers: [1, 5, 18] },
  { id: 'full', group: 'family', emoji: '🏡', name: _t('Full House'), about: _t('Everyone finishes all of the day’s chores (two or more).'), tiers: [1, 5, 25] },
  { id: 'morning', group: 'family', emoji: '☀️', name: _t('Smooth Morning'), about: _t('Every morning routine is finished before noon.'), tiers: [1, 5, 25] },
  { id: 'table', group: 'family', emoji: '🍽️', name: _t('Table Ready'), about: _t('Dinner was planned every night of the week.'), tiers: [1, 4, 12] },
  { id: 'weekend', group: 'family', emoji: '🧹', name: _t('Weekend Reset'), about: _t('Every weekly chore is finished that week (two or more).'), tiers: [1, 4, 12] },
  { id: 'leftovers', group: 'family', emoji: '♻️', name: _t('Zero-Waste Week'), about: _t('Leftovers were used and none went past their date that week.'), tiers: [1, 4, 12] },
  { id: 'shabbos', group: 'family', emoji: '✨', name: _t('Shabbos Ready'), about: _t('The Friday checklist is finished before candle lighting.'), tiers: [1, 5, 18], jewish: true },
  { id: 'yomtov', group: 'family', emoji: '🎊', name: _t('Yom Tov Ready'), about: _t('A holiday’s to-do list is finished before the holiday.'), tiers: [1, 3, 8], jewish: true },
  { id: 'kind', group: 'given', emoji: '💛', name: _t('Kindness Star'), about: _t('Did something thoughtful without being asked.') },
  { id: 'peace', group: 'given', emoji: '🕊️', name: _t('Peacemaker'), about: _t('Shared, apologized or helped solve a disagreement.') },
  { id: 'brave', group: 'given', emoji: '🦁', name: _t('Brave Try'), about: _t('Tried something new or hard.') },
  { id: 'quiet', group: 'given', emoji: '🌙', name: _t('Quiet Hero'), about: _t('Helped when no one was watching.') },
  { id: 'big', group: 'given', emoji: '🫶', name: _t('Big Helper'), about: _t('Looked out for someone in the family.') },
];
const BY_ID = new Map(BADGES.map((b) => [b.id, b]));

/** Built-in badges for this family plus the ones parents made. `rows` = the badges collection. */
export function allBadges(rows = [], jewish = true) {
  const live = rows.filter((r) => r && !r.deleted); const extra = new Map(live.map((r) => [r.id, r]));
  return [...BADGES.filter((b) => jewish || !b.jewish).map((b) => ({ ...b, perk: extra.get(b.id)?.perk || '' })),
    ...live.filter((r) => r.custom).map((r) => ({ id: r.id, group: 'given', custom: true, emoji: r.emoji || '🏅', name: r.name, about: r.about || '', perk: r.perk || '' }))];
}
/** How an award reads, even after its custom badge was deleted. */
export const badgeOf = (award, rows = []) => allBadges(rows).find((b) => b.id === award.badge) || { id: award.badge, group: 'given', custom: true, gone: true, emoji: award.emoji || '🏅', name: award.name || _t('Badge'), about: '', perk: '' };

const WORDS = {
  kitchen: /\bdish(es|washer)?\b|\b(table|kitchen|cook|cooking|bake|baking|lunch|lunches|dinner|supper|breakfast|meal|meals)\b|plato|\bmesa\b|cocin|horne|almuerzo|\bcena\b|desayuno|כלים|שולחן|מטבח|לבשל|לאפות|טיש|קאך|קיך|באקן|געפעס|סאפער|פרישטאג|посуд|\bстол|со стола|на стол|готовить|кухн|печь|обед|ужин|завтрак|🍽|🍳|🍴/iu,
  challah: /\bc?hall(ah|a|os|ot|ahs)\b|jal[áa]\b|חלה|חלות|(^|\s)хал[аыу]/iu,
  guest: /\b(guests?|company|visitors?)\b|invitad|hu[eé]sped|אורח|געסט|гост/iu,
};
export const matchesWord = (kind, c) => WORDS[kind].test(`${c?.emoji || ''} ${c?.title || ''}`);

const isoOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const at = (day, hm) => new Date(`${day}T${hm}:00`).getTime();
const isFriday = (day) => new Date(day + 'T12:00:00').getDay() === 5;

/** How many ticks of one kind are kept per person: past the highest level more rows would change nothing. */
export const TICK_MAX = 60;
export const tickId = (kind, who, what) => `${kind}|${who}|${what}`;
export function mayTick(ticks, kind, who) { return ticks.filter((x) => !x.deleted && x.id.startsWith(`${kind}|${who}|`)).length < TICK_MAX; }

/** How many times a badge was reached by a person (or by the family). */
export function countFor(badgeId, who, { log = [], chores = [], routines = [], ticks = [] }) {
  const own = ticks.filter((x) => !x.deleted && x.id.startsWith(`${badgeId}|${who}|`)).length;
  if (BY_ID.get(badgeId)?.group === 'family') return own;
  // A routine from before Dec 30 kept its id, so its older history still counts.
  const routine = new Set(routines.map((r) => r.id)); const chore = new Map([...routines, ...chores].map((c) => [c.id, c]));
  const mine = log.filter((s) => !s.deleted && s.choreId && s.kidId === who && !s.part);
  if (badgeId === 'helping') return mine.length;
  if (badgeId === 'routine') return new Set(mine.filter((s) => s.badgeKinds ? s.badgeKinds.includes('routine') : routine.has(s.choreId)).map((s) => `${s.routineId || s.choreId}|${s.date}`)).size;
  if (badgeId === 'early') return mine.filter((s) => isoOf(s.completedAt || s.updatedAt) === s.date && new Date(s.completedAt || s.updatedAt).getHours() < 9).length;
  if (badgeId === 'erev') return new Set(mine.filter((s) => isFriday(s.date)).map((s) => s.date)).size;
  if (WORDS[badgeId]) return own + mine.filter((s) => s.badgeKinds ? s.badgeKinds.includes(badgeId) : matchesWord(badgeId, chore.get(s.choreId))).length;
  return own;
}
/** The highest level reached and the next one: { count, level, next }. */
export function progress(badge, count) {
  const tiers = badge.tiers || []; const got = tiers.filter((n) => n <= count);
  return { count, level: got.length, reached: got[got.length - 1] || 0, next: tiers[got.length] || 0 };
}

/** What the family did together today or this week, as ticks: { id, on, by } (`by` = the rows it rests on). */
export function familyTicks(x) {
  const out = []; const add = (kind, what, by) => out.push({ id: tickId(kind, FAMILY_ID, what), on: x.today, by });
  const logOn = (day, ids) => x.log.filter((s) => s.choreId && s.date === day && (!ids || ids.has(s.choreId)));
  for (const day of [x.today, addDays(x.today, -1)]) {
    const rows = x.rowsOn(day);
    if (rows.length > 1 && rows.every((r) => r.done)) add('full', day, logOn(day).map((s) => s.id));
    const early = rows.filter((r) => r.c.routineId && r.c.time && r.c.time < '12:00');
    if (early.length && early.every((r) => r.done)) {
      const done = logOn(day, new Set(early.map((r) => r.c.id)));
      if (done.length && done.every((s) => (s.completedAt || s.updatedAt) < at(day, '12:00'))) add('morning', day, done.map((s) => s.id));
    }
  }
  const week = startOfWeek(x.today); const last = addDays(week, -7); const daysOf = (w) => [...Array(7)].map((_, i) => addDays(w, i));
  for (const w of [week, last]) {
    const due = x.chores.filter((c) => choreFreq(c) === 'weekly').flatMap((c) => daysOf(w).filter((d) => x.choreOn(c, d)).map((d) => [c, d]));
    if (due.length > 1 && due.every(([c, d]) => x.fullyDone(c, d))) add('weekend', w, due.flatMap(([c, d]) => logOn(d, new Set([c.id])).map((s) => s.id)));
  }
  // Dinner and leftovers are judged once the week is over.
  if (daysOf(last).every(x.dinnerOn)) add('table', last, []);
  const inLast = (d) => !!d && d >= last && d < week;
  if (x.leftovers.some((l) => l.done && inLast(l.usedOn)) && !x.leftovers.some((l) => inLast(l.useBy) && (!l.done || (l.usedOn && l.usedOn > l.useBy)))) add('leftovers', last, []);
  if (x.jewish) {
    const friday = addDays(week, 5); const cut = x.candles?.date === friday && /^\d{2}:\d{2}$/.test(x.candles.time) ? at(friday, x.candles.time) : null;
    for (const l of x.lists.filter((r) => r.fromTemplate === 'tpl-friday' || String(r.name || '').startsWith(STARTERS[0].name))) {
      const items = x.grocery.filter((g) => g.list === l.id); const when = Math.max(0, ...items.map((g) => g.updatedAt || 0));
      if (cut && items.length && items.every((g) => g.done) && when >= at(week, '00:00') && when < cut) { add('shabbos', friday, items.map((g) => g.id)); break; }
    }
    for (const h of x.holidays) {
      const todos = x.todos.filter((t) => t.listId === `hol:${h.id}`);
      if (h.start && todos.length && todos.every((t) => t.done && isoOf(t.updatedAt) < h.start)) add('yomtov', h.id, todos.map((t) => t.id));
    }
  }
  return out.filter((t) => mayTick(x.ticksAll || [], t.id.split('|')[0], FAMILY_ID));
}

/** Everything to save after something changed: ticks and awards to add, and ones to take back because the chore was unticked today.
 *  A badge a parent removed (off) never comes back by itself. */
export function evaluate(x) {
  const have = new Map(x.ticksAll.map((t) => [t.id, t])); const fresh = familyTicks(x); const freshIds = new Set(fresh.map((t) => t.id));
  const alive = new Set([...x.log, ...x.grocery.filter((g) => g.done), ...x.todos.filter((t) => t.done)].map((r) => r.id));
  const ticks = fresh.filter((t) => !have.has(t.id) || have.get(t.id).deleted);
  const dropTicks = x.ticksAll.filter((t) => !t.deleted && t.on === x.today && (t.by || []).some((id) => !alive.has(id)) && !freshIds.has(t.id)).map((t) => t.id);
  const gone = new Set(dropTicks); const now = [...x.ticksAll.filter((t) => !t.deleted && !gone.has(t.id)), ...ticks];
  const raw = new Map(x.awardsAll.map((a) => [a.id, a])); const awards = []; const dropAwards = [];
  for (const b of allBadges(x.badges, x.jewish).filter((r) => r.tiers)) {
    for (const who of b.group === 'family' ? [FAMILY_ID] : x.people) {
      const count = countFor(b.id, who, { log: x.log, chores: x.chores, routines: x.routines, ticks: now });
      for (const n of b.tiers) {
        const id = `auto|${b.id}|${who}|${n}`; const old = raw.get(id);
        if (count >= n) { if (!old || (old.deleted && !old.off)) awards.push({ id, badge: b.id, who, tier: n, date: x.today, auto: true, ...(b.perk ? { perk: b.perk } : {}) }); }
        else if (old && !old.deleted && old.date === x.today) dropAwards.push(id);
      }
    }
  }
  return { ticks, dropTicks, awards, dropAwards };
}

/** One entry per badge for a shelf: the newest award, how many, and all of them (newest first). */
export function shelf(awards, who, rows = [], jewish = true) {
  const m = new Map();
  for (const a of awards.filter((r) => !r.deleted && r.who === who).sort((a, b) => (b.at || 0) - (a.at || 0) || (b.tier || 0) - (a.tier || 0))) {
    const b = badgeOf(a, rows); if (b.jewish && !jewish) continue;
    if (!m.has(b.id)) m.set(b.id, { badge: b, awards: [] }); m.get(b.id).awards.push(a);
  }
  return [...m.values()].map((e) => ({ ...e, level: e.badge.tiers ? e.badge.tiers.indexOf(Math.max(...e.awards.map((a) => a.tier || 0))) + 1 : 0 }));
}
/** A badge a parent makes. */
export function cleanCustom({ name, emoji, about, perk }) {
  const n = String(name || '').trim().slice(0, 30); if (!n) return { error: _t('Type a badge name') };
  return { badge: { custom: true, name: n, emoji: String(emoji || '').trim() || '🏅', about: String(about || '').trim().slice(0, 120), perk: String(perk || '').trim().slice(0, 80) } };
}
