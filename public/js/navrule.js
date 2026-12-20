// Menu Bar rule (pure, no DOM; tested in test/navrule.test.mjs).
// The Menu Bar holds 3 or 4 sections (plus ⋮ More). Home is always one of them and can't be switched off.
export const NAV_MIN = 3;
export const NAV_MAX = 4;
export const NAV_REQUIRED = 'home';
export const NAV_HINT = 'Keep at least 3 (Home is always on)';

/** A device's saved Menu Bar → a valid one. Unknown/duplicate keys go; a missing Home is added first; a bar
 *  under 3 is filled from the defaults (then the other sections). Nothing the user chose is dropped unless the
 *  bar is over the maximum, where the last picks go to More. `saved` null/invalid → the defaults. */
export function normalizeNav(saved, routes, defaults) {
  const known = (k) => routes.includes(k);
  if (!Array.isArray(saved)) saved = null;
  let v = (saved || defaults).filter((k, i, a) => known(k) && a.indexOf(k) === i);
  if (!v.includes(NAV_REQUIRED)) v = [NAV_REQUIRED, ...v];
  for (const k of [...defaults, ...routes]) if (v.length < NAV_MIN && known(k) && !v.includes(k)) v.push(k);
  return v.slice(0, NAV_MAX);
}

/** Can this section be switched off right now? */
export function canTurnOff(bar, key) {
  return key !== NAV_REQUIRED && bar.includes(key) && bar.length > NAV_MIN;
}

/** Switch `key` on or off. Returns { bar, moved, refused }: `moved` is the section pushed to More when a 5th is
 *  switched on (the last non-Home one before it, as before); `refused` is set when the rule keeps it on. */
export function toggleNav(bar, key, on) {
  bar = [...bar];
  if (on) {
    if (bar.includes(key)) return { bar, moved: null, refused: false };
    const next = [...bar, key]; let moved = null;
    if (next.length > NAV_MAX) {
      for (let i = next.length - 2; i >= 0; i--) if (next[i] !== NAV_REQUIRED) { moved = next.splice(i, 1)[0]; break; }
    }
    return { bar: next, moved, refused: false };
  }
  if (!bar.includes(key)) return { bar, moved: null, refused: false };
  if (!canTurnOff(bar, key)) return { bar, moved: null, refused: true };
  return { bar: bar.filter((k) => k !== key), moved: null, refused: false };
}
