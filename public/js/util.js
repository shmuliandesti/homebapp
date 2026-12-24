export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// Dates are local 'YYYY-MM-DD' strings throughout.
export const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => iso(new Date());
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const addMonths = (s, n) => { const d = parse(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return iso(d); };
export const dow = (s) => parse(s).getDay();
export const startOfWeek = (s) => addDays(s, -dow(s)); // Sunday-first, like a Jewish week
export const startOfMonth = (s) => s.slice(0, 8) + '01';
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Shabbos'];
// Settings → "Kosher / Jewish features": off = Saturday is called Saturday everywhere.
let jewishNames = true;
export function setJewishNames(on) { jewishNames = !!on; DOW[6] = 'Sat'; DOW_LONG[6] = on ? 'Shabbos' : 'Saturday'; }
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function fmtDate(s, opts = { weekday: 'long', month: 'long', day: 'numeric' }) {
  const d = parse(s);
  if (jewishNames && opts.weekday === 'long' && d.getDay() === 6) {
    if (!['year', 'month', 'day', 'era', 'dateStyle'].some((key) => opts[key] !== undefined)) return 'Shabbos';
    const rest = d.toLocaleDateString(undefined, { ...opts, weekday: undefined });
    return 'Shabbos, ' + rest;
  }
  return d.toLocaleDateString(undefined, opts);
}
// The owner's chosen short to-do date, independent of the device's display locale.
export function fmtTodoDate(s) {
  return s ? parse(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
}
export function fmtTime(hhmm) {
  if (!hhmm) return '';
  let [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return m ? `${h}:${pad(m)}${ap}` : `${h}${ap}`;
}
export const toMin = (hhmm) => { if (!hhmm) return 0; const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

// ---------- recurrence ----------
// event.recur: { freq: 'none'|'daily'|'weekly'|'monthly'|'yearly', days: [0..6], until: 'YYYY-MM-DD',
//                monthBy: 'date'|'weekday'|'last' (monthly only; missing = 'date' for older events),
//                nth: 1..5, wd: 0..6 (for monthBy 'weekday' / 'last') }
// event.exceptions: ['YYYY-MM-DD'] dates removed from a series
export const daysInMonth = (s) => { const d = parse(s); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
export const nthOfMonth = (s) => Math.ceil(parse(s).getDate() / 7);               // 1st..5th weekday of its kind
export const isLastOfMonth = (s) => parse(s).getDate() + 7 > daysInMonth(s);       // last weekday of its kind
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth'];
export const ordinal = (n) => ORD[n] || n + 'th';
// The monthly choices Samsung Calendar offers for a start date.
export function monthlyOptions(date) {
  const d = parse(date); const wd = d.getDay(); const name = DOW_LONG[wd] === 'Shabbos' ? 'Shabbos' : DOW_LONG[wd];
  const n = nthOfMonth(date);
  const out = [{ by: 'date', label: `Monthly on day ${d.getDate()}` }];
  if (n <= 4) out.push({ by: 'weekday', nth: n, wd, label: `Monthly on the ${ordinal(n)} ${name}` });
  if (isLastOfMonth(date)) out.push({ by: 'last', wd, label: `Monthly on the last ${name}` });
  return out;
}
export function recurLabel(r, date) {
  if (!r || !r.freq || r.freq === 'none') return '';
  if (r.freq !== 'monthly') return { daily: 'Every day', weekly: 'Every week', yearly: 'Every year' }[r.freq] || '';
  const o = monthlyOptions(date).find((x) => x.by === (r.monthBy || 'date'));
  if (o) return o.label;
  if (r.monthBy === 'weekday') return `Monthly on the ${ordinal(r.nth)} ${DOW_LONG[r.wd]}`;
  if (r.monthBy === 'last') return `Monthly on the last ${DOW_LONG[r.wd]}`;
  return 'Every month';
}
export function occursOn(ev, day) {
  if (day < ev.date) return false;
  const r = ev.recur || { freq: 'none' };
  if (r.until && day > r.until) return false;
  if ((ev.exceptions || []).includes(day)) return false;
  switch (r.freq) {
    case 'daily': return true;
    case 'weekly': { const days = r.days && r.days.length ? r.days : [dow(ev.date)]; return days.includes(dow(day)); }
    case 'monthly': {
      const by = r.monthBy || 'date';
      if (by === 'weekday') {
        const wd = r.wd ?? dow(ev.date); const nth = r.nth || nthOfMonth(ev.date);
        return dow(day) === wd && nthOfMonth(day) === nth;
      }
      if (by === 'last') { const wd = r.wd ?? dow(ev.date); return dow(day) === wd && isLastOfMonth(day); }
      return parse(day).getDate() === parse(ev.date).getDate();
    }
    case 'yearly': return day.slice(5) === ev.date.slice(5);
    default: return day === ev.date;
  }
}
export function occurrences(events, from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const ev of events) if (occursOn(ev, d)) out.push({ ...ev, on: d });
  }
  out.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : (a.allDay ? -1 : b.allDay ? 1 : toMin(a.start) - toMin(b.start))));
  return out;
}

export function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
}
export const money = (milli, cur = 'USD') => (milli / 1000).toLocaleString(undefined, { style: 'currency', currency: cur, maximumFractionDigits: Math.abs(milli) >= 1000000 ? 0 : 2 });
