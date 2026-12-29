import { _t } from './i18n.js';
// Quick add (Esti, 2026-11-08 10:50 AM: "On the plus sign on the home page bottom right corner, give options for
// adding any of the features, not just Calendar"; she picked "C. Pop-up bubbles", a speed dial).
// Esti, 11:14 AM: "switch holiday meal to just holiday, get rid of Walmart, to do, and shopping and just have 'list'.
// Get rid of recipe. Basically, only the features on the bottom menu should be listed. Categorize it from biggest
// bubble on top to smallest on bottom."
// Esti, 11:24 AM: the + must show ALL features, the Menu Bar ones and everything under More; no longer limited to
// the bottom bar. Fun (and any feature without an add flow) gets a bubble that just opens its page.
// Pure (no DOM): which bubbles show, and which existing add flow (or page) each one opens.
// app.js runs the flow; nothing here builds a new form.
//   sheet: an existing add sheet · list: the Lists tab whose add box gets the focus · page: just open that page

// One bubble per feature (every section that can sit on the Menu Bar or under More). Home (the + lives there) has none.
export const QA_BY_ROUTE = {
  calendar: { k: 'event', label: _t('Event'), icon: 'calendar', flow: { sheet: 'event' } },
  meals: { k: 'meal', label: _t('Meal'), icon: 'utensils', flow: { sheet: 'meal' } },
  lists: { k: 'list', label: _t('List'), icon: 'cart', flow: { list: 'grocery', focus: '#g-new' } },
  chores: { k: 'chore', label: _t('Task'), icon: 'star', flow: { sheet: 'chore' } },
  money: { k: 'budget', label: _t('Budget'), icon: 'wallet', flow: { sheet: 'budget' } },
  // Same flow as the old "Holiday meal": kosher on and a holiday coming up, or no bubble.
  holidays: { k: 'holiday', label: _t('Holiday'), icon: 'party', flow: { sheet: 'holiday-meal' }, needsHoliday: true },
  // no add flow: the bubble opens the page
  fun: { k: 'fun', label: _t('Fun'), icon: 'ticket', flow: { page: 'fun' } },
  sitter: { k: 'sitter', label: _t('Babysitter'), icon: 'heart', flow: { page: 'sitter' } },
};
// Every feature, in the app's section order (Home excluded).
export const QA_FEATURES = ['calendar', 'lists', 'meals', 'chores', 'money', 'holidays', 'fun', 'sitter'];

/** Bubbles for the features (default: all of them; `bar` is the older name for the same list), in DOM order: the stack is column-reverse, so the first one sits at the bottom next to
 *  the +. Sorted narrowest first (bottom) to widest last (top), estimated by label length; app.js re-sorts by the
 *  rendered widths once they are on screen. Ties keep the Menu Bar order. */
export function quickAddItems({ features, bar, kosherOn = false, upcomingHoliday = false } = {}) {
  const out = [];
  for (const r of features || bar || QA_FEATURES) {
    const x = QA_BY_ROUTE[r];
    if (!x || out.some((y) => y.k === x.k)) continue;
    if (x.needsHoliday && !(kosherOn && upcomingHoliday)) continue;
    const { needsHoliday, ...item } = x;
    out.push({ ...item, route: r });
  }
  return sortBySize(out, (x) => x.label.length);
}

/** Narrowest first (bottom of the stack), widest last (top). Stable: equal sizes keep their order. */
export function sortBySize(items, size) {
  return items.map((x, i) => [x, size(x), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([x]) => x);
}
