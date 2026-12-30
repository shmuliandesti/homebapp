import { choreStars } from './routines.js';
import { _t } from './i18n.js';
// The snapshot the Android home-screen widgets show. Pure function of the family document
// (already decrypted on this device) plus the Shabbos times and the budget summary.
// Only what the widgets need goes in; it never leaves the phone.
import { addDays, dow, fmtTime, occurrences, today as todayIso } from './util.js';

export const WIDGET_DAYS = 7; // a week ahead, so widgets stay right past midnight until the next sync

const SLOT_LABELS = { breakfast: _t('Breakfast'), lunch: _t('Lunch'), dinner: _t('Dinner'), snack: _t('Snack'), 'shabbos-dinner': _t('Shabbos dinner'), 'shabbos-lunch': _t('Shabbos lunch'), 'seudah-shlishit': _t('Seudah shlishit'), motzei: _t('Motzei Shabbos') };
const SLOT_ORDER = ['breakfast', 'lunch', 'shabbos-dinner', 'dinner', 'shabbos-lunch', 'seudah-shlishit', 'motzei', 'snack'];
const FAMILY_COLOR = '#526B55';

const live = (doc, c) => (doc[c] || []).filter((x) => x && !x.deleted);

function fmtMoney(milli) {
  const v = (milli || 0) / 1000;
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 });
}

function lowCats(snap) {
  const out = [];
  for (const g of snap.groups || []) for (const c of g.categories || []) {
    if (c.available < 0) out.push({ ...c, level: 'over' });
    else if (c.budgeted > 0 && c.available > 0 && c.available < c.budgeted * 0.15) out.push({ ...c, level: 'low' });
  }
  return out.sort((a, b) => a.available - b.available);
}

export function buildWidgetData({ doc, shabbos = null, money = null, day = todayIso(), now = Date.now() }) {
  const members = live(doc, 'members');
  const byId = new Map(members.map((m) => [m.id, m]));
  const colorsOf = (ev) => {
    const ids = ev.who || [];
    if (!ids.length || ids.includes('family')) return [FAMILY_COLOR];
    const cs = [...new Set(ids.map((i) => byId.get(i)?.color).filter(Boolean))];
    return cs.length ? cs : [FAMILY_COLOR];
  };
  const days = Array.from({ length: WIDGET_DAYS }, (_, i) => addDays(day, i));
  const last = days[days.length - 1];

  // Calendar: each day's events, times already formatted.
  const events = {};
  for (const d of days) events[d] = [];
  for (const ev of occurrences(live(doc, 'events'), day, last)) {
    const time = ev.allDay ? _t('All day') : fmtTime(ev.start) + (ev.end ? '–' + fmtTime(ev.end) : '');
    events[ev.on].push({ time, title: ev.title || _t('(no title)'), colors: colorsOf(ev) });
  }

  // Meals: each day's planned slots and the recipe names in them.
  const mealsById = new Map(live(doc, 'meals').map((m) => [m.id, m]));
  const meals = {};
  for (const d of days) meals[d] = [];
  for (const p of live(doc, 'mealPlan')) {
    if (!meals[p.date]) continue;
    const ids = Array.isArray(p.mealIds) ? p.mealIds : p.mealId ? [p.mealId] : [];
    const names = ids.map((id) => mealsById.get(id)?.name).filter(Boolean);
    const text = names.length ? names.join(', ') : p.text || '';
    if (!text) continue;
    meals[p.date].push({ slot: SLOT_LABELS[p.slot] || p.slot, key: p.slot, text });
  }
  for (const d of days) meals[d].sort((a, b) => SLOT_ORDER.indexOf(a.key) - SLOT_ORDER.indexOf(b.key));
  for (const d of days) meals[d] = meals[d].map(({ slot, text }) => ({ slot, text }));

  // Grocery: open items on the grocery list (the Walmart list is counted separately).
  const groceryAll = live(doc, 'grocery').filter((g) => !g.done);
  const onGrocery = groceryAll.filter((g) => (g.list || 'grocery') === 'grocery');
  const grocery = {
    open: onGrocery.length,
    walmartOpen: groceryAll.length - onGrocery.length,
    items: onGrocery.slice().sort((a, b) => (a.aisle || '').localeCompare(b.aisle || '') || (a.createdAt || 0) - (b.createdAt || 0)).map((g) => g.name).slice(0, 30),
  };

  // Chores: per kid, total stars and each day's chores with done flags.
  const chores = live(doc, 'chores');
  const starLog = live(doc, 'starLog');
  const kids = members.filter((m) => m.role === 'kid').map((k) => {
    const stars = starLog.filter((s) => s.kidId === k.id).reduce((a, s) => a + (s.stars || 0), 0);
    const byDay = {};
    for (const d of days.slice(0, 3)) {
      byDay[d] = chores.filter((c) => c.kidId === k.id && (!c.days || !c.days.length || c.days.includes(dow(d))))
        .map((c) => ({ title: c.title, emoji: c.emoji || '⭐', stars: choreStars(c), done: starLog.some((s) => s.choreId === c.id && s.date === d) }));
    }
    return { name: k.name, color: k.color || FAMILY_COLOR, emoji: k.emoji || '', stars, days: byDay };
  });

  // Money: a few formatted numbers, or nothing when there is no budget data yet.
  let moneyOut = null;
  if (money && Array.isArray(money.groups)) {
    moneyOut = {
      live: !!money.live,
      readyToAssign: fmtMoney(money.readyToAssign),
      spent: fmtMoney(-(money.activity || 0)),
      low: lowCats(money).slice(0, 4).map((c) => ({ name: c.name, available: fmtMoney(c.available), level: c.level })),
      asOf: money.fetchedAt || money.at || null,
    };
  }

  const sh = shabbos && !shabbos.error ? {
    candles: shabbos.candles || null, candlesDate: shabbos.candlesDate || null,
    havdalah: shabbos.havdalah || null, havdalahDate: shabbos.havdalahDate || null,
    parsha: shabbos.parsha || null, holiday: shabbos.holiday || null, location: shabbos.location || null,
  } : null;

  return { v: 1, generatedAt: now, from: day, family: (doc.family && doc.family.name) || _t('Our Family'), events, meals, grocery, kids, money: moneyOut, shabbos: sh };
}
