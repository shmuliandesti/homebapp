import { _t } from './i18n.js';
// Holidays: a named holiday over 1+ days, guest counts, up to 4 meals a day, and its own to-do list.
// Its meals ARE meal-plan items (collection mealPlan), so the planner and the holiday screen edit the
// same record: id `${date}|hol:${holidayId}:${n}`, slot `hol:${holidayId}:${n}`, with
// { holidayId, label, time, mealIds, foods }. Its to-dos are todos with listId `hol:${holidayId}`.
import { addDays } from './util.js';

export const MAX_HOLIDAY_MEALS = 4;
export const MAX_HOLIDAY_DAYS = 14;
export const holSlot = (hid, n) => `hol:${hid}:${n}`;
export const holPlanId = (date, hid, n) => `${date}|${holSlot(hid, n)}`;
export const holListId = (hid) => `hol:${hid}`;
export const parseHolSlot = (slot) => { const m = /^hol:(.+):(\d+)$/.exec(String(slot || '')); return m ? { hid: m[1], n: Number(m[2]) } : null; };
// A holiday's days. Since 2026-11-07 a holiday can carry any set of picked dates (`dates`, Esti: "multi select
// dates and apply them to the holiday"); older holidays are `start` + `days` in a row and read exactly as before.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export function normalizeDates(list) {
  return [...new Set((Array.isArray(list) ? list : []).map(String).filter((d) => ISO.test(d)))].sort().slice(0, MAX_HOLIDAY_DAYS);
}
export function legacyDays(h) {
  const n = Math.max(1, Math.min(MAX_HOLIDAY_DAYS, Number(h?.days) || 1));
  return h?.start ? [...Array(n)].map((_, i) => addDays(h.start, i)) : [];
}
export function holidayDays(h) {
  const d = normalizeDates(h?.dates);
  return d.length ? d : legacyDays(h);
}
/** Picked dates → the holiday's stored fields. `start`/`days` stay filled (first date, span) so older app
 *  copies that only know start + days still show the holiday around the right dates. */
export function datesFields(dates) {
  const d = normalizeDates(dates); if (!d.length) return null;
  const span = Math.round((Date.parse(d[d.length - 1] + 'T12:00:00Z') - Date.parse(d[0] + 'T12:00:00Z')) / 864e5) + 1;
  return { dates: d, start: d[0], days: Math.min(span, 400) };
}
/** Opening an older holiday in the picker: its current days, unchanged. */
export const migrateHoliday = (h) => ({ ...h, dates: holidayDays(h) });
export const isContiguous = (dates) => { const d = normalizeDates(dates); return d.every((x, i) => i === 0 || addDays(d[i - 1], 1) === x); };
export function toggleDate(dates, day) { const s = new Set(normalizeDates(dates)); if (s.has(day)) s.delete(day); else s.add(day); return normalizeDates([...s]); }
/** Every date from a to b (either order), inclusive. */
export function dateRange(a, b) { if (!ISO.test(a) || !ISO.test(b)) return []; let [x, y] = a <= b ? [a, b] : [b, a]; const out = []; while (x <= y && out.length < 400) { out.push(x); x = addDays(x, 1); } return out; }
/** Long-press / shift-click: add the whole range from the last tapped date to this one. */
export const addRange = (dates, a, b) => normalizeDates([...normalizeDates(dates), ...dateRange(a, b)]);
export function datesDiff(before, after) { const b = new Set(before), a = new Set(after); return { added: [...a].filter((d) => !b.has(d)).sort(), removed: [...b].filter((d) => !a.has(d)).sort() }; }
/** Days being removed that still have meals on them (these need a confirm). */
export function removedWithMeals(plans, h, newDates) {
  const { removed } = datesDiff(holidayDays(h), normalizeDates(newDates));
  return removed.map((date) => ({ date, meals: (plans || []).filter((p) => !p.deleted && p.holidayId === h.id && p.date === date).length })).filter((x) => x.meals);
}

// Per-meal guest count (Esti, 2026-11-07: "Each meal they add per day should have a guest count"; 10:02 PM: "Remove
// the starting count for guests when creating a holiday"). 2026-11-08 9:28 AM: "Each meal for holidays should allow
// for adult guest and child guest count" → each holiday meal has its own `adults` and `kids`, each blank (null) or 1+.
// Migration (read-time, nothing rewritten): a meal that only has the older single `guests` count reads it as adults.
// Old holiday-level adults/children stay in storage, unused and hidden.
// 2026-11-08 9:46 AM: counts are display-only; nothing (shopping included) reads them.
export const MAX_MEAL_GUESTS = 199;
const clampCount = (v) => { const n = Math.round(Number(v) || 0); return n > 0 ? Math.min(MAX_MEAL_GUESTS, n) : null; };
const hasOwn = (p, k) => !!p && Object.prototype.hasOwnProperty.call(p, k);
/** A holiday meal → { adults, kids }, each a count or null. An old single count becomes adults. */
export function mealCounts(p) {
  if (!p) return { adults: null, kids: null };
  if (hasOwn(p, 'adults') || hasOwn(p, 'kids')) return { adults: clampCount(p.adults), kids: clampCount(p.kids) };
  return { adults: clampCount(p.guests), kids: null };
}
/** "4 adults · 2 kids"; only the parts that are set; '' when both are blank. No abbreviations. */
export function guestText(c) {
  const { adults, kids } = c || {};
  return [adults ? _t('{0} adult{1}', adults, adults === 1 ? '' : 's') : '', kids ? _t('{0} kid{1}', kids, kids === 1 ? '' : 's') : ''].filter(Boolean).join(' · ');
}
/** The meal with one count changed (key 'adults' | 'kids'); both counts written, `guests` kept as the total for older app versions. */
export function withCount(p, key, value) {
  const c = { ...mealCounts(p), [key]: clampCount(value) };
  return { ...p, adults: c.adults, kids: c.kids, guests: (c.adults || 0) + (c.kids || 0) || null };
}
/** − / +: blank + 1 → 1; 1 − 1 → blank. */
export function stepGuests(n, d) {
  const cur = Math.round(Number(n) || 0); if (cur <= 0) return d > 0 ? 1 : null;
  const v = cur + d; return v <= 0 ? null : Math.min(MAX_MEAL_GUESTS, v);
}
/** A typed count ("12", "", "abc") → a count or blank. */
export const parseGuests = (v) => { const n = Math.round(Number(String(v ?? '').trim())); return String(v ?? '').trim() && n > 0 ? Math.min(MAX_MEAL_GUESTS, n) : null; };

// Hebcal prefill: the dates of a named Jewish holiday in Hebcal's list (e.g. "Pesach I" … "Pesach VIII").
const ALIASES = [['pesach', 'passover'], ['sukkot', 'sukkos', 'succos', 'sukkoth'], ['shavuot', 'shavuos'], ['rosh hashana', 'rosh hashanah', 'rosh hashono'], ['yom kippur'], ['chanukah', 'hanukkah', 'chanuka', 'hanukah'], ['purim'], ['shmini atzeret', 'shemini atzeret', 'shmini atzeres', 'shemini atzeres'], ['simchat torah', 'simchas torah'], ['tu bishvat', "tu b'shvat"], ['lag baomer', 'lag b\'omer']];
const fold = (s) => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function hebcalKey(name) {
  const n = fold(name); if (!n) return null;
  for (const group of ALIASES) if (group.some((a) => n === a || n.startsWith(a + ' ') || n.includes(a))) return group[0];
  return null;
}
/** Hebcal items ({date, title, category}) → the first run of dates for that holiday on or after `from`.
 *  Sukkot also takes Shmini Atzeret / Simchat Torah when they follow straight on. */
export function hebcalHolidayDates(items, name, from = '') {
  const key = hebcalKey(name); if (!key) return [];
  const want = key === 'sukkot' ? ['sukkot', 'shmini atzeret', 'simchat torah'] : [key];
  const hit = (i) => { if (/^erev\b|\bsheni\b|\bkatan\b|labehemot|^shushan\b|^ta'?anit\b|^fast\b|: 1 candle$/i.test(String(i.title).trim())) return false; const k = hebcalKey(String(i.title).replace(/\s+[IVX]+$|\s*\(.*\)$|\s*\d+\s*candles?$|:.*$/gi, '')); return k && want.includes(k); };
  const days = normalizeDates((items || []).filter((i) => i && i.category === 'holiday' && String(i.date).slice(0, 10) >= from && hit(i)).map((i) => String(i.date).slice(0, 10)));
  if (!days.length) return [];
  const out = [days[0]]; for (let i = 1; i < days.length && addDays(out[out.length - 1], 1) === days[i]; i++) out.push(days[i]);
  return out;
}
// The holiday's meal plans for one date, by time (meals without a time last), then meal number.
export function holidayMealsOn(plans, hid, date) {
  return (plans || []).filter((p) => !p.deleted && p.holidayId === hid && p.date === date).sort((a, b) => ((a.time || '99:99') < (b.time || '99:99') ? -1 : (a.time || '99:99') > (b.time || '99:99') ? 1 : (parseHolSlot(a.slot)?.n ?? 0) - (parseHolSlot(b.slot)?.n ?? 0)));
}
// Next free meal number (0..3) on that date, or -1 when the day already has 4.
export function nextMealNo(plans, hid, date) {
  const used = new Set(holidayMealsOn(plans, hid, date).map((p) => parseHolSlot(p.slot)?.n));
  for (let n = 0; n < MAX_HOLIDAY_MEALS; n++) if (!used.has(n)) return n;
  return -1;
}
// When a holiday's dates change, its meals on dates that are no longer in it.
export function mealsOutside(plans, h) {
  const days = new Set(holidayDays(h));
  return (plans || []).filter((p) => !p.deleted && p.holidayId === h.id && !days.has(p.date));
}
