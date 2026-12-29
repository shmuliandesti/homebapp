import { _t } from './i18n.js';
// Tappable Home cards (pure, no DOM state; tested in test/cardnav.test.mjs).
// Esti, 2026-11-07: "click anywhere on each card and it'll take me to the corresponding page … pop or highlight when clicked".
// Each Home summary card names its key here; a card without an entry stays a plain card.

/** card key → where a tap anywhere on it goes. `act` reuses an existing action (the To-dos card opens the Lists
 *  page on its To-dos tab, like its "All →" link); `scroll` is an element id to bring into view after the jump. */
export const HOME_CARDS = {
  morning: { route: 'calendar', label: _t('Today at a glance. Open Calendar') },
  today: { route: 'calendar', label: _t('Today. Open Calendar') },
  leftovers: { route: 'meals', label: _t('Leftovers to use soon. Open Meals') },
  dates: { route: 'settings', scroll: 'set-dates', label: _t('Birthdays and dates. Open Birthdays & dates in Settings') },
  holiday: { route: 'holidays', label: _t('Next holiday. Open Holidays') },
  money: { route: 'money', label: _t('Money. Open Budget') },
  chores: { route: 'chores', label: _t('Today\'s chores. Open Chores') },
  meals: { route: 'meals', label: _t('This week\'s meals. Open Meal planner') },
  todos: { route: 'lists', act: 'list-tab', v: 'todos', label: _t('To-dos. Open Lists') },
  // compact Home tiles (homecompact.js) reuse the same tap behaviour
  list: { route: 'lists', act: 'list-tab', v: 'grocery', label: _t('Lists. Open the grocery list') },
  fun: { route: 'fun', label: _t('Fun. Open Fun') },
  // The one exception: the Shabbos / zmanim card opens today's zmanim in a sheet instead of a page.
  shabbos: { sheet: 'zmanim', label: _t('Shabbos and zmanim. Show today\'s zmanim') },
  // Plan Your Week (js/plan.js) opens its walkthrough, full screen, at the first unfinished step.
  plan: { sheet: 'plan', label: _t('Plan Your Week. Open the walkthrough') },
};

/** Things inside a card that keep their own action and never navigate the card. */
export const INNER_CONTROLS = 'a[href], button, input, select, textarea, label, summary, details, [data-act], [role="button"], [role="checkbox"], [role="switch"], [contenteditable=""], [contenteditable="true"]';

/** Where press feedback should hold before the jump (ms). Kept ≤150 so the page still feels instant. */
export const NAV_DELAY_MS = 140;
export const NAV_DELAY_REDUCED_MS = 80;

export const cardTarget = (key) => HOME_CARDS[key] || null;
export const cardHref = (key) => { const c = cardTarget(key); return c && c.route ? '#/' + c.route : null; };
export const cardSheet = (key) => cardTarget(key)?.sheet || null;

const attrEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** Attributes for a card's opening tag: role link, focusable, labelled, and its data-go key. '' when the key has no page. */
export function cardAttrs(key, label) {
  const c = cardTarget(key); if (!c) return '';
  const role = c.sheet ? 'role="button" aria-haspopup="dialog"' : 'role="link"';
  return `data-go="${attrEsc(key)}" ${role} tabindex="0" aria-label="${attrEsc(label || c.label)}"`;
}

/** Did this tap land on one of the card's own controls (so the card must not navigate)?
 *  `target` and `card` are DOM elements (anything with closest/contains works). */
export function isInnerControl(target, card) {
  if (!target || !card || typeof target.closest !== 'function') return false;
  const c = target.closest(INNER_CONTROLS);
  return !!c && c !== card && (typeof card.contains !== 'function' || card.contains(c));
}

/** Keys that open a focused card from the keyboard. */
export const isActivateKey = (key) => key === 'Enter' || key === ' ' || key === 'Spacebar';
