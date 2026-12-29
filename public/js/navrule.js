import { _t } from './i18n.js';
// Menu Bar rule (pure, no DOM; tested in test/navrule.test.mjs).
// The Menu Bar holds 2 to 5 sections (plus More), up to 6 icons total. Home and Brain Dump are required; Brain Dump is always last, immediately before More.
export const NAV_MIN = 2;
export const NAV_MAX = 5;
export const NAV_REQUIRED = ['home', 'brain'];
export const NAV_HINT = _t('Home, Brain Dump and More are required. Up to 6 icons total.');

/** A device's saved Menu Bar → a valid one. Unknown/duplicate keys go; a missing Home is added first and Brain Dump is kept last; a bar
 *  under 2 is filled from the defaults (then the other sections). Nothing the user chose is dropped unless the
 *  bar is over the maximum, where the last picks go to More. `saved` null/invalid → the defaults. */
export function normalizeNav(saved, routes, defaults) {
  const known = (k) => routes.includes(k);
  if (!Array.isArray(saved)) saved = null;
  let v = (saved || defaults).filter((k, i, a) => known(k) && a.indexOf(k) === i);
  v = ['home', ...v.filter((k) => !NAV_REQUIRED.includes(k))];
  for (const k of [...defaults, ...routes]) if (v.length < NAV_MIN - 1 && known(k) && k !== 'brain' && !v.includes(k)) v.push(k);
  return [...v.slice(0, NAV_MAX - 1), 'brain'];
}

/** Can this section be switched off right now? */
export function canTurnOff(bar, key) {
  return !NAV_REQUIRED.includes(key) && bar.includes(key) && bar.length > NAV_MIN;
}

/** Switch `key` on or off. Returns { bar, moved, refused }: `moved` is the section pushed to More when a 6th section is
 *  switched on (the last optional section before it, as before); `refused` is set when the rule keeps it on. */
export function toggleNav(bar, key, on) {
  bar = [...bar];
  if (on) {
    if (bar.includes(key)) return { bar, moved: null, refused: false };
    const next = [...bar.filter((k) => k !== 'brain'), key, 'brain']; let moved = null;
    if (next.length > NAV_MAX) {
      for (let i = next.length - 3; i >= 0; i--) if (!NAV_REQUIRED.includes(next[i])) { moved = next.splice(i, 1)[0]; break; }
    }
    return { bar: next, moved, refused: false };
  }
  if (!bar.includes(key)) return { bar, moved: null, refused: false };
  if (!canTurnOff(bar, key)) return { bar, moved: null, refused: true };
  return { bar: bar.filter((k) => k !== key), moved: null, refused: false };
}
