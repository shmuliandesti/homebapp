import { eventShown } from './whofilter.js';

// Calendar Week (tight day rows) and Month (wrapped titles) helpers — plain data, no DOM,
// so a future native app can reuse the same rules (Esti picked Week A + Month A, 2026-11-08 11:50 AM).

export const MONTH_MAX = 2; // events shown per month box; the rest become "+N more"

// Phone month grid (Option 1, Dec 27): slim color bars instead of titles. The bar stack in
// public/styles.css is sized for exactly this many bars, so "+N more" matches what is shown.
export const MONTH_BARS = 5;
export const monthBars = (items, max = MONTH_BARS) => monthSlice(items, max);

// Split a day's items into what shows in the month box and how many are left over.
export function monthSlice(items, max = MONTH_MAX) {
  const list = items || [];
  if (list.length <= max) return { shown: list.slice(), more: 0 };
  return { shown: list.slice(0, max), more: list.length - max };
}
export const moreLabel = (n) => (n > 0 ? `+${n} more` : '');

// Month-only labels; leave the stored title and the day-detail title untouched.
export function monthTitle(entry) {
  const title = entry.type === 'meal' ? (entry.gridTitle ?? entry.title) : entry.title;
  if (entry.type !== 'event' || entry.allDay || !entry.start) return title;
  const [h, m] = entry.start.split(':').map(Number);
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h >= 12 ? 'p' : 'a'} ${title}`;
}

// Week rows: all-day items first, then by start time (stable for equal times).
export function weekOrder(evs) {
  return (evs || []).map((e, i) => [e, i]).sort(([a, ia], [b, ib]) => {
    const ka = a.allDay || !a.start ? -1 : toMinutes(a.start), kb = b.allDay || !b.start ? -1 : toMinutes(b.start);
    return ka - kb || ia - ib;
  }).map(([e]) => e);
}
function toMinutes(hhmm) { const [h, m] = String(hhmm).split(':').map(Number); return (h || 0) * 60 + (m || 0); }

// "Sun 8" style day label for the left of a week row (full day names from the app's DOW list).
export const weekLabel = (dowName, date) => `${dowName} ${date}`;


// Soft hyphens for month titles: a word that is wider than a narrow month box breaks at a
// syllable with a visible "-" instead of being split anywhere or cut off. Works with or without
// the browser's own hyphenation dictionary (CSS hyphens: auto); plain string in, plain string out.
const SHY = '\u00AD';
const VOW = /[aeiouyAEIOUY]/;
const ONSET = new Set(['bl', 'br', 'ch', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'ph', 'pl', 'pr', 'sc', 'sh', 'sp', 'st', 'th', 'tr', 'tw', 'wh', 'wr', 'qu', 'kn', 'ck']);
export function hyphenPoints(word, minWord = 6, before = 3, after = 2) {
  const w = String(word), n = w.length, pts = [];
  if (n < minWord) return pts;
  const v = [...w].map((c) => VOW.test(c));
  for (let i = 1; i < n; i++) {
    if (!v[i - 1]) continue; // a syllable ends after a vowel run …
    let j = i; while (j < n && !v[j]) j++;
    if (j >= n || j === i) continue; // … and the next one starts at the following vowel
    const cons = w.slice(i, j).toLowerCase(); let cut;
    if (cons.length === 1) cut = i; // V-CV  (Pe-di, Cha-nu)
    else if (ONSET.has(cons.slice(-2)) && cons !== 'ck') cut = j - 2; // V-CCV  (Pedia-trician)
    else if (cons.endsWith('ck')) cut = j; // keep "ck" with the first part
    else cut = j - 1; // VC-CV  (Kis-lev, Grand-ma)
    if (/^[^aeiouy]+e[sd]?$/i.test(w.slice(cut))) continue; // no break before a silent final "e" (con-fe-rence)
    if (cut >= before && n - cut >= after && !pts.includes(cut)) pts.push(cut);
  }
  const le = /[^aeiouyl]les?$/i.exec(w); // consonant + "le(s)" is its own syllable (Can-dles)
  if (le && le.index >= before && !pts.includes(le.index)) pts.push(le.index);
  return pts.sort((a, b) => a - b);
}
export function softHyphenate(text) {
  return String(text ?? '').replace(/[A-Za-z]+/g, (word) => {
    const pts = hyphenPoints(word); if (!pts.length) return word;
    let out = '', last = 0; for (const p of pts) { out += word.slice(last, p) + SHY; last = p; }
    return out + word.slice(last);
  });
}

// Only explicitly dated records belong in the month; meal ideas and undated tasks stay off it.
export function monthEntries(day, events, meals, tasks, types, who = new Set()) {
  return [
    ...(types.has('events') ? weekOrder(events.filter(e => e.on === day && eventShown(e, who))).map(e => ({ ...e, type: 'event' })) : []),
    ...(types.has('meals') ? meals.filter(m => m.date === day).map(m => ({ ...m, type: 'meal' })) : []),
    ...(types.has('tasks') ? tasks.filter(t => t.due === day && !t.deleted && eventShown({ who: t.who ? [t.who] : [] }, who)).map(t => ({ ...t, type: 'task' })) : []),
  ];
}
