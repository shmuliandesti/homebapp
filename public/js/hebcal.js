import { LANG, clockText, learnHebrew } from './i18n.js';
// Shabbos times + Jewish holidays from Hebcal (https://www.hebcal.com, CC BY 4.0).
// Cached in localStorage; refreshed at most every 12 hours.
// Times are the location's own wall-clock (the API returns them with the zip's offset).
function clock(hhmm) { let [h, m] = hhmm.split(':').map(Number); if (LANG !== 'en') return clockText(h, m); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return `${h}:${String(m).padStart(2, '0')}${ap}`; }
const TTL = 12 * 3600 * 1000;
function cached(key) { try { const c = JSON.parse(localStorage.getItem(key)); if (c && Date.now() - c.at < TTL) return c.data; } catch {} return null; }
function stash(key, data) { try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), data })); } catch {} }
async function getJSON(url, key) {
  const hit = cached(key); if (hit) return hit;
  const r = await fetch(url); if (!r.ok) throw new Error('hebcal ' + r.status);
  const j = await r.json(); stash(key, j); return j;
}
export async function shabbos(zip = '44118') {
  const j = await getJSON(`https://www.hebcal.com/shabbat?cfg=json&zip=${encodeURIComponent(zip)}&M=on`, 'hb.shabbat.' + zip);
  const items = j.items || [];
  const candles = items.find((i) => i.category === 'candles');
  const havdalah = items.find((i) => i.category === 'havdalah');
  const parsha = items.find((i) => i.category === 'parashat');
  const holiday = items.find((i) => i.category === 'holiday' && i.yomtov);
  for (const i of items) learnHebrew(i.title, i.hebrew);
  const t = (i) => (i && i.date.length > 10 ? clock(i.date.slice(11, 16)) : null);
  return {
    candles: t(candles), candlesDate: candles ? candles.date.slice(0, 10) : null, candlesAt: candles ? candles.date.slice(11, 16) : '', candlesMemo: candles?.memo,
    havdalah: t(havdalah), havdalahDate: havdalah ? havdalah.date.slice(0, 10) : null,
    parsha: parsha ? parsha.title : (candles?.memo || null), parshaHebrew: parsha?.hebrew,
    holiday: holiday?.title, location: j.location?.title,
  };
}
// Holidays + candle lighting for a date range (YYYY-MM-DD).
export async function holidays(start, end, zip = '44118') {
  const s = start.slice(0, 7) + '-01';
  const e = end;
  const url = `https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&min=on&mod=on&nx=on&mf=on&ss=on&c=on&M=on&geo=zip&zip=${encodeURIComponent(zip)}&start=${s}&end=${e}`;
  const j = await getJSON(url, `hb.cal.${zip}.${s}.${e}`);
  for (const i of j.items || []) learnHebrew(i.title, i.hebrew);
  return (j.items || []).map((i) => ({
    date: i.date.slice(0, 10),
    time: i.date.length > 10 ? clock(i.date.slice(11, 16)) : null,
    title: i.title, category: i.category, yomtov: !!i.yomtov, hebrew: i.hebrew,
  }));
}
export async function hebrewDate(day) {
  const j = await getJSON(`https://www.hebcal.com/converter?cfg=json&date=${day}&g2h=1&strict=1`, 'hb.hdate.' + day);
  return { en: `${j.hd} ${j.hm} ${j.hy}`, he: j.hebrew };
}

// Next Gregorian date of a Hebrew-calendar anniversary (birthday) on or after today. (v1.5)
// Adar in a leap year resolves to Adar II (Hebcal's rule), the usual custom for birthdays.
export async function nextHebrewAnniversary(dateIso, todayIso) {
  const b = await getJSON(`https://www.hebcal.com/converter?cfg=json&date=${dateIso}&g2h=1&strict=1`, 'hb.hdate.' + dateIso);
  const t = await getJSON(`https://www.hebcal.com/converter?cfg=json&date=${todayIso}&g2h=1&strict=1`, 'hb.hdate.' + todayIso);
  for (const hy of [t.hy, t.hy + 1]) {
    const hm = b.hm === 'Adar I' || b.hm === 'Adar II' ? 'Adar' : b.hm;
    const g = await getJSON(`https://www.hebcal.com/converter?cfg=json&hy=${hy}&hm=${encodeURIComponent(hm)}&hd=${b.hd}&h2g=1&strict=1`, `hb.h2g.${hy}.${hm}.${b.hd}`);
    const iso = `${g.gy}-${String(g.gm).padStart(2, '0')}-${String(g.gd).padStart(2, '0')}`;
    if (iso >= todayIso) return { date: iso, heb: `${b.hd} ${b.hm}`, years: hy - b.hy };
  }
  return null;
}

// All zmanim for one day + that day's candle lighting / Havdalah (Esti, 2026-11-07: tap the Shabbos card on Home).
export async function zmanimDay(day, zip = '44118') {
  const z = await getJSON(`https://www.hebcal.com/zmanim?cfg=json&zip=${encodeURIComponent(zip)}&date=${day}`, `hb.zman.${zip}.${day}`);
  let items = [];
  try { const c = await getJSON(`https://www.hebcal.com/hebcal?v=1&cfg=json&c=on&M=on&maj=on&geo=zip&zip=${encodeURIComponent(zip)}&start=${day}&end=${day}`, `hb.zcal.${zip}.${day}`); items = c.items || []; } catch {}
  let heb = null; try { heb = await hebrewDate(day); } catch {}
  return { times: z.times || {}, items, location: z.location?.title || '', lat: z.location?.latitude, lon: z.location?.longitude, heb };
}
