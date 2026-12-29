import { _t } from './i18n.js';
// Warm Hearth (Dec 20): pure helpers for the calm Home, the grouped "More" screen and Simple view.
// No DOM; tested in test/hearth.test.mjs.

/** The More screen: every section except Home, in three calm groups. */
export const MORE_GROUPS = [
  [_t('Plan'), ['brain', 'calendar', 'meals', 'lists']],
  [_t('Home'), ['chores', 'money']],
  [_t('Family'), ['holidays', 'fun', 'sitter']],
];

/** Groups for the More screen from the app's sections. Nothing is ever hidden: a section that is in no
 *  group lands in a last "More" group, and unknown keys in a group are skipped. Home is never listed. */
export function groupedMore(routes, groups = MORE_GROUPS) {
  const known = (routes || []).filter((k) => k !== 'home');
  const out = groups.map(([name, keys]) => [name, keys.filter((k) => known.includes(k))]).filter(([, keys]) => keys.length);
  const used = new Set(out.flatMap(([, keys]) => keys));
  const rest = known.filter((k) => !used.has(k));
  if (rest.length) out.push([_t('More'), rest]);
  return out;
}

export const SIMPLE_KEY = 'homebase.simple.v1';
/** Who Simple view is showing on this device: '' = off, 'family' = everyone, else a person's id.
 *  A saved person who no longer exists falls back to everyone (Simple view stays on). */
export function simpleWho(saved, memberIds = []) {
  const s = String(saved == null ? '' : saved);
  if (!s) return '';
  return s === 'family' || memberIds.includes(s) ? s : 'family';
}

/** Does this event belong on a person's Simple view? Everyone's events always do. */
export function eventFor(ev, personId) {
  const who = (ev && ev.who) || [];
  return !personId || personId === 'family' || !who.length || who.includes('family') || who.includes(personId);
}

/** Daily shortcuts link to existing sections, never duplicate their records. */
export const HOME_SHORTCUTS = [
  ['calendar', _t('Calendar'), 'calendar', 'calendar'],
  ['chores', _t('Chores'), 'broom', 'chores'],
  ['grocery', _t('Groceries'), 'basket', 'lists'],
  ['meals', _t('Meals'), 'utensils', 'meals'],
  ['lists', _t('Lists'), 'clipboard', 'lists'],
  ['rewards', _t('Rewards'), 'star', 'chores'],
];

/** Routines are tasks with steps; the full Tasks view keeps both kinds. */
export function taskRows(rows, section, hasSteps) {
  return section === 'routines' ? rows.filter((r) => hasSteps(r.c)) : rows;
}

/** Home summaries always open their named Meals view, independent of the last selected tab. */
export const mealTabForCard = () => 'week';
