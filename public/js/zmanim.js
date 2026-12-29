import { _t, LANG, clockText } from './i18n.js';
// Today's zmanim (pure, no DOM; tested in test/zmanim.test.mjs). Esti, 2026-11-07: "The zmanim card on the home
// page should pop up when clicked, with all zmanim for that day." Data: Hebcal's zmanim endpoint for the family ZIP
// (https://www.hebcal.com/zmanim?cfg=json&zip=…&date=YYYY-MM-DD) plus that day's candle lighting / Havdalah.

/** The zmanim shown in the sheet: [key, label, helper, group, source]. source is a Hebcal key, or
 *  { from: key, min: N } for "N minutes after/before" where Hebcal has no key. Missing values are skipped.
 *  Esti, 2026-11-07: "make sure to include havdalah of 60 minutes, rabbeinu tam, etc." */
export const ZMANIM = [
  ['alos72', _t('Alos HaShachar'), _t('72 min'), 'morning', { from: 'sunrise', min: -72 }],
  ['alotHaShachar', _t('Alos HaShachar'), '16.1°', 'morning', 'alotHaShachar'],
  ['misheyakirMachmir', _t('Misheyakir'), '10.2°', 'morning', 'misheyakirMachmir'],
  ['misheyakir', _t('Misheyakir'), '11.5°', 'morning', 'misheyakir'],
  ['sunrise', _t('Netz HaChamah'), _t('Sunrise'), 'morning', 'sunrise'],
  ['sofZmanShmaMGA16Point1', _t('Sof Zman Krias Shema'), _t('MGA · 16.1°'), 'morning', 'sofZmanShmaMGA16Point1'],
  ['sofZmanShmaMGA', _t('Sof Zman Krias Shema'), _t('MGA · 72 min'), 'morning', 'sofZmanShmaMGA'],
  ['sofZmanShma', _t('Sof Zman Krias Shema'), _t('GRA'), 'morning', 'sofZmanShma'],
  ['sofZmanTfillaMGA16Point1', _t('Sof Zman Tefillah'), _t('MGA · 16.1°'), 'morning', 'sofZmanTfillaMGA16Point1'],
  ['sofZmanTfillaMGA', _t('Sof Zman Tefillah'), _t('MGA · 72 min'), 'morning', 'sofZmanTfillaMGA'],
  ['sofZmanTfilla', _t('Sof Zman Tefillah'), _t('GRA'), 'morning', 'sofZmanTfilla'],
  ['chatzot', _t('Chatzos'), _t('Midday'), 'afternoon', 'chatzot'],
  ['minchaGedola', _t('Mincha Gedola'), '', 'afternoon', 'minchaGedola'],
  ['minchaKetana', _t('Mincha Ketana'), '', 'afternoon', 'minchaKetana'],
  ['plagHaMincha', _t('Plag HaMincha'), '', 'afternoon', 'plagHaMincha'],
  ['sunset', _t('Shkiah'), _t('Sunset'), 'evening', 'sunset'],
  ['tzeit85deg', _t('Tzeis HaKochavim'), _t('8.5° · 3 stars'), 'evening', 'tzeit85deg'],
  ['tzeit42min', _t('Tzeis'), _t('42 min'), 'evening', 'tzeit42min'],
  ['tzeit50min', _t('Tzeis'), _t('50 min'), 'evening', 'tzeit50min'],
  ['tzeit72min', _t('Tzeis'), _t('72 min'), 'evening', 'tzeit72min'],
  ['chatzotNight', _t('Chatzos HaLailah'), _t('Midnight'), 'evening', { from: 'chatzot', min: 720 }],
];
/** Motzei Shabbos / Yom Tov: Havdalah at 50 and 60 minutes and Rabbeinu Tam, side by side (they replace the
 *  plain Tzeis 50 / 72 rows that day). */
export const HAVDALAH = [
  ['havdalah50', _t('Havdalah'), _t('50 min'), { from: 'sunset', min: 50 }],
  ['havdalah60', _t('Havdalah'), _t('60 min'), { from: 'sunset', min: 60 }],
  ['havdalahRT', _t('Rabbeinu Tam (72 min)'), _t('Havdalah'), { from: 'sunset', min: 72 }],
];
export const GROUPS = [['morning', _t('Morning')], ['afternoon', _t('Afternoon')], ['evening', _t('Evening')]];

/** Add minutes to a Hebcal time, keeping its own UTC offset ("…T17:14:00-05:00" + 60 → "…T18:14:00-05:00"). */
export function addMin(isoTime, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})$/.exec(String(isoTime || '')); if (!m) return '';
  // shift the wall clock and keep the location's own offset (the times are that place's local times)
  const local = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5] + n, +(m[6] || 0)); const d = new Date(local);
  const p2 = (x) => String(x).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}${m[7]}`;
}
const valueOf = (times, src) => (typeof src === 'string' ? times[src] : times[src.from] ? addMin(times[src.from], src.min) : '');

/** "2026-11-07T17:14:00-05:00" → "5:14pm" (the location's own wall clock, as Hebcal returns it). */
export function clock(isoTime) {
  const m = /T(\d{2}):(\d{2})/.exec(String(isoTime || '')); if (!m) return '';
  if (LANG !== 'en') return clockText(Number(m[1]), m[2]);
  let h = Number(m[1]); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return `${h}:${m[2]}${ap}`;
}

/** Hebcal's zmanim `times` + that day's calendar items → the rows of the sheet, in time order, each with its group.
 *  Candle lighting and Havdalah are added only when that day's calendar has them. */
export function buildZmanim(times = {}, items = [], day = '') {
  times = times || {}; const rows = [];
  const todays = (items || []).filter((i) => i && i.date && i.date.length > 10 && (!day || i.date.slice(0, 10) === day));
  const motzei = todays.some((i) => i.category === 'havdalah');
  for (const [key, label, sub, group, src] of ZMANIM) {
    if (motzei && (key === 'tzeit50min' || key === 'tzeit72min')) continue;
    const t = valueOf(times, src); if (t) rows.push({ key, label, sub, group, at: t, time: clock(t) });
  }
  if (motzei) for (const [key, label, sub, src] of HAVDALAH) { const t = valueOf(times, src); if (t) rows.push({ key, label, sub, group: 'evening', at: t, time: clock(t), special: true }); }
  for (const i of todays) {
    if (i.category === 'candles') rows.push({ key: 'candles', label: _t('Candle lighting'), sub: '', group: 'afternoon', at: i.date, time: clock(i.date), special: true });
    if (i.category === 'havdalah') { const tz = rows.find((r) => r.key === 'tzeit85deg'); if (tz && tz.at.slice(0, 16) === i.date.slice(0, 16)) { tz.sub = _t('8.5° · Havdalah'); tz.special = true; } else rows.push({ key: 'havdalah', label: _t('Havdalah'), sub: '8.5°', group: 'evening', at: i.date, time: clock(i.date), special: true }); }
  }
  const ord = { morning: 0, afternoon: 1, evening: 2 };
  return rows.sort((a, b) => ord[a.group] - ord[b.group] || Date.parse(a.at) - Date.parse(b.at) || (a.special ? 1 : 0) - (b.special ? 1 : 0));
}

/** Rows split into Morning / Afternoon / Evening (empty groups dropped). */
export function grouped(rows) { return GROUPS.map(([g, title]) => ({ g, title, rows: rows.filter((r) => r.group === g) })).filter((x) => x.rows.length); }

/** Index of the next upcoming zman at `now` (ms), or -1 when the day is over (or not today). */
export function nextIndex(rows, now = Date.now()) {
  return rows.findIndex((r) => Date.parse(r.at) > now);
}
export const isUpcoming = (row, now = Date.now()) => Date.parse(row.at) > now;

/** "YYYY-MM-DD" ± n days (UTC-safe). */
export function shiftDay(day, n) {
  const [y, m, d] = day.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
