import { Store, LocalAdapter, CloudAdapter, deriveVault, getSession, setSession, uid, emptyDoc, changePasscode, PasscodeChangedError, sameFamily, mergeDocs, BACKUP_KEY } from './store.js';
import { $, $$, esc, iso, parse, today, addDays, addMonths, daysBetween, setJewishNames, dow, startOfWeek, startOfMonth, DOW, DOW_LONG, MONTHS, fmtDate, fmtTodoDate, fmtTime, toMin, occurrences, occursOn, toast, money, monthlyOptions, recurLabel, nthOfMonth } from './util.js';
import { detectTime, stripTime } from './timeparse.js';
import * as walmart from './walmart.js';
import * as hebcal from './hebcal.js';
import * as ynab from './ynab.js';
import * as ba from './budgetapps.js';
import { seedDoc, guessAisle, AISLES, COLORS, LEGACY_COLORS } from './seed.js';
import { STD_SLOTS, CUSTOM_IDS, LEGACY_LABELS, daySlots, customSlots, isHolidaySlot, planIdsOf, foodsOf, migrateLegacyPlans, mealListGroups, mealIngredients, missingFor, isUnscheduledMeal, combineMealPlans } from './meals.js';
import * as wplan from './plan.js';
import { quickAddItems, sortBySize } from './quickadd.js';
import * as clists from './customlists.js';
import * as shopstores from './shopstores.js';
import { toggleWho, eventShown, whoLabel, initialOf } from './whofilter.js';
import * as cv from './calview.js';
import * as hol from './holidays.js';
import * as fun from './fun.js';
import * as zm from './zmanim.js';
import * as hc from './homecompact.js';
import { cardTarget, cardAttrs, isInnerControl, isActivateKey, NAV_DELAY_MS, NAV_DELAY_REDUCED_MS } from './cardnav.js';
import * as glist from './lists.js';
import { icon, iconFilled } from './icons.js';
import * as x15 from './extras.js';
import * as sw from './swipe.js';
import * as org from './organize.js';
import * as tpl from './templates.js';
import * as hh from './household.js';
import * as backlog from './backlog.js';
import * as bphoto from './brain-photo.js';
import * as food from './food-dump.js';
import * as foodMedia from './food-media.js';
import * as yahr from './yahrtzeit.js';
import * as nprefs from './notification-prefs.js';
import * as exports from './list-export.js';
import * as choreview from './choreview.js';
import * as bd from './braindump.js';
import * as asst from './assistant.js';
import * as push from './push.js';
import * as access from './access.js';
import * as photos from './person-photo.js';
import * as sit from './sitter.js';
import * as hearth from './hearth.js';
import { normalizeNav, toggleNav, canTurnOff, NAV_MAX, NAV_REQUIRED, NAV_HINT } from './navrule.js';

const app = document.getElementById('app');
let store = null;
let session = getSession();
const ui = {
  calView: 'month',
  calDate: today(),
  calTypes: new Set(['events', 'meals', 'tasks']),
  calFiltersOpen: false,
  calWho: new Set(),    // empty = Everyone
  chorePeriod: 'day',
  choreShowCompleted: false,
  choreFiltersOpen: false,
  choreDay: today(),
  choreWeek: startOfWeek(today()),
  recipeCat: '',
  recipeCategories: [],
  recipeStatuses: [],
  recipeShowStatus: true,
  recipeFiltersOpen: false,
  listTab: localStorage.getItem('homebase.listTab') || 'grocery',
  mealWeek: startOfWeek(today()),
  jewish: new Map(),   // 'from|to' -> items
  shabbos: null,
  hdate: null,
  money: null, moneyErr: null, moneyLoading: false,
};

// ---------------------------------------------------------------- helpers
const members = () => store.list('members');
const kids = () => members().filter((m) => m.role === 'kid');
const member = (id) => members().find((m) => m.id === id);
const FAMILY = { id: 'family', name: 'Everyone', color: 'var(--family)', emoji: '🏡' };
// Every profile's color on an event (one color = solid; several = split/striped).
function evColors(ev) {
  const ids = ev.who || [];
  if (!ids.length || ids.includes('family')) return [FAMILY.color];
  const cs = ids.map((i) => member(i)?.color).filter(Boolean);
  return cs.length ? [...new Set(cs)] : [FAMILY.color];
}
function evColor(ev) { return evColors(ev)[0]; }
// A CSS background: solid for one profile, hard-stop split for several.
// dir: 'v' (stacked, for the thin bar) or 'h' (side by side, for chips/dots).
function evBg(ev, dir = 'h') {
  const cs = evColors(ev);
  if (cs.length === 1) return cs[0];
  const step = 100 / cs.length;
  const stops = cs.map((c, i) => `${c} ${(i * step).toFixed(2)}% ${((i + 1) * step).toFixed(2)}%`).join(', ');
  return `linear-gradient(${dir === 'v' ? '180deg' : '90deg'}, ${stops})`;
}
const evMulti = (ev) => evColors(ev).length > 1;
function whoNames(ev) {
  const ids = ev.who || [];
  if (!ids.length || ids.includes('family')) return 'Everyone';
  return ids.map((i) => member(i)?.name).filter(Boolean).join(', ');
}
// Calendar filter: Everyone (show all) or one or more people (their events + whole-family ones).
const visibleEvents = () => store.list('events').filter((e) => eventShown(e, ui.calWho));
// Settings → Meals → "Kosher / Jewish features". Missing = on (every family set up before v1.3 had it);
// new families start with it off. Off hides meat/dairy/pareve, Shabbos times, Jewish holidays, Hebrew dates.
const kosher = () => store?.doc?.family?.kosher !== false;
const me = () => member(session?.parentId) || members().find((m) => m.role === 'parent');
function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
const initials = (n) => (n || '?').trim().slice(0, 1).toUpperCase();
function starsOf(kidId) { return store.list('starLog').filter((s) => s.kidId === kidId).reduce((a, s) => a + (s.stars || 0), 0); }
// Chores are for anyone in the family (Dec 27): a child, a parent, or Everyone (no owner). Stars stay for children.
const isKid = (id) => member(id)?.role === 'kid';
const EVERYONE = { id: '', name: 'Everyone', color: 'var(--family)' };
const choreOwner = (c) => {
  const ids = choreview.assigneesOf(c); const people = ids.map((id) => member(id)).filter(Boolean);
  if (!people.length) return EVERYONE;
  if (people.length === 1) return people[0];
  return { id: ids[0] || '', name: people.map((m) => m.name).join(' + '), color: 'var(--family)' };
};
function choreOnDay(c, day) { const r = backlog.choreShows(c, day, today(), c.freq === 'once' ? store.list('starLog').filter((s) => s.choreId === c.id).map((s) => s.date) : []); return r === null ? x15.choreOn(c, day) : r; }
function choresFor(kidId, day) { return store.list('chores').filter((c) => choreview.hasAssignee(c, kidId) && choreOnDay(c, day)); }
function allChoreRows(day) {
  const rows = [];
  for (const c of store.list('chores').filter((c) => choreOnDay(c, day))) {
    const ids = choreview.assigneesOf(c);
    if (ids.length > 1 && choreview.completionMode(c) !== 'any') {
      for (const id of ids) rows.push({ c, k: member(id) || EVERYONE, personId: id, done: !!choreDone(c.id, day, id) });
    } else rows.push({ c, k: choreOwner(c), personId: '', done: !!choreDone(c.id, day) });
  }
  return rows;
}
function markChoreDone(c, day, personId = '') {
  const ids = choreview.assigneesOf(c); const shared = ids.length > 1;
  const people = shared && choreview.completionMode(c) !== 'any' ? (personId && ids.includes(personId) ? [personId] : ids) : [personId || ids[0] || ''];
  let total = 0;
  for (const who of people) {
    const stars = isKid(who) ? (c.stars || 1) : 0;
    const id = shared && choreview.completionMode(c) !== 'any' ? `${c.id}|${day}|${who}` : `${c.id}|${day}`;
    store.upsert('starLog', { id, kidId: who, choreId: c.id, date: day, stars }); total += stars;
  }
  return total;
}
// 🔥 streak: scheduled days done in a row (v1.5)
const choreStreakOf = (c) => x15.choreStreak(c, today(), (d) => choreFullyDone(c, d));
const streakHtml = (c) => { const n = choreStreakOf(c); return n >= 2 ? `<span class="streak" title="${n} in a row">🔥 ${n}</span>` : ''; };
const choreWhen = (c) => {
  const f = x15.choreFreq(c); const n = x15.choreInterval(c);
  if (f === 'once') return fmtTodoDate(c.date);
  if (f === 'yearly') return `Yearly · ${fmtDate(c.date, { month: 'short', day: 'numeric' })}`;
  if (f === 'daily') return n === 1 ? 'Every day' : `Every ${n} days`;
  if (f === 'weekly') { const days = (c.days || []).slice().sort().map((x) => DOW[x]).join(', ') || 'Every week'; return `${n === 1 ? '' : `Every ${n} weeks · `}${days}`; }
  if (f === 'monthly') {
    let label;
    if (c.monthBy === 'weekday' || c.monthBy === 'last') label = recurLabel({ freq: 'monthly', monthBy: c.monthBy, nth: c.nth, wd: c.wd }, c.date || today()).replace(/^Monthly on (the )?/, '');
    else label = `day ${Number(c.monthDay) || Number((c.date || today()).slice(8, 10)) || 1}`;
    return `${n === 1 ? 'Monthly' : `Every ${n} months`} · ${label}`;
  }
  return 'Every day';
};
function choreDone(choreId, day, personId = '') {
  const c = store.get('chores', choreId);
  if (c) return choreview.completionFor(store.list('starLog'), c, day, personId);
  return store.list('starLog').find((s) => s.choreId === choreId && s.date === day && (!personId || s.kidId === personId));
}
function choreFullyDone(c, day) { return choreview.fullyDone(store.list('starLog'), c, day); }

// Every day: Breakfast, Lunch, Dinner, Snack, plus up to 3 custom meals from Settings → Meals.
// Holiday meals (slot "hol:…") show on their dates. Old Shabbos-slot plans are moved once (meals.js).
const slotDefs = () => daySlots(store.list('mealSlots'));
function allSlots() { return slotDefs(); }
function slotLabel(slot, p) {
  if (isHolidaySlot(slot)) return (p && p.label) || 'Holiday meal';
  const d = slotDefs().find(([k]) => k === slot);
  if (d) return d[1];
  const c = store.get('mealSlots', slot);
  return (c && (c.name || c.lastName)) || LEGACY_LABELS[slot] || 'Meal';
}
// Which slots this device shows (the 👁 filter), remembered per device. 'holidays' = holiday meals.
const HIDDEN_SLOTS_KEY = 'homebase.meals.hiddenSlots';
function hiddenSlots() { try { return new Set(JSON.parse(localStorage.getItem(HIDDEN_SLOTS_KEY)) || []); } catch { return new Set(); } }
function setHiddenSlots(set) { localStorage.setItem(HIDDEN_SLOTS_KEY, JSON.stringify([...set])); }
function mealSlots() { const h = hiddenSlots(); return allSlots().filter(([k]) => !h.has(k)); }
const holidayOf = (p) => (p && p.holidayId ? store.get('holidays', p.holidayId) : null);
// Holiday meals on a day (and any meal in a slot this app no longer lists, so nothing planned is ever hidden by a rename).
function extraPlansOn(day) {
  const known = new Set(allSlots().map(([k]) => k));
  return store.list('mealPlan').filter((p) => p.date === day && !known.has(p.slot) && (isHolidaySlot(p.slot) || planIds(p).length || foodsOf(p).length))
    .sort((a, b) => (a.time || '99') < (b.time || '99') ? -1 : (a.time || '99') > (b.time || '99') ? 1 : String(a.slot).localeCompare(String(b.slot)));
}
// Every planned meal on a day, in order: [{ slot, label, p }]. visibleOnly applies the 👁 filter.
function plannedOn(day, visibleOnly = false) {
  const h = visibleOnly ? hiddenSlots() : new Set();
  const out = [];
  for (const [k, l] of allSlots()) { if (h.has(k)) continue; const p = planFor(day, k); if (p && (mealsOf(p).length || foodsOf(p).length)) out.push({ slot: k, label: l, p }); }
  if (!h.has('holidays')) for (const p of extraPlansOn(day)) if (mealsOf(p).length || foodsOf(p).length) out.push({ slot: p.slot, label: slotLabel(p.slot, p), p });
  return out;
}
const MAX_RECIPES = 10;
const planFor = (day, slot) => store.get('mealPlan', `${day}|${slot}`);
// Older plans stored one recipe as mealId; newer ones a list (mealIds). Both read the same.
const planIds = (p) => planIdsOf(p);
const mealsOf = (p) => planIds(p).map((id) => store.get('meals', id)).filter(Boolean);
const mealOf = (p) => mealsOf(p)[0] || null;
const planName = (p) => [...mealsOf(p).map((m) => m.name), ...foodsOf(p)].join(', ');
function savePlan(day, slot, ids, extra = {}) {
  ids = [...new Set(ids)].slice(0, MAX_RECIPES);
  const cur = planFor(day, slot);
  if (!cur && isHolidaySlot(slot)) { const ps = hol.parseHolSlot(slot); if (ps && store.get('holidays', ps.hid)) extra = { holidayId: ps.hid, ...extra }; }
  const keep = isHolidaySlot(slot) || (extra.foods ?? foodsOf(cur).join('\n'));
  if (!ids.length && !keep) { store.remove('mealPlan', `${day}|${slot}`); return; }
  // mealId kept = first recipe, so an older copy of the app still shows something sensible.
  store.upsert('mealPlan', { ...(cur || {}), id: `${day}|${slot}`, date: day, slot, mealIds: ids, mealId: ids[0] || '', ...extra });
}
// Pastel theme: profiles still on an old default color move to the nearest pastel; custom picks stay.
function migratePalette() {
  for (const m of store.list('members')) { const to = LEGACY_COLORS[String(m.color || '').toUpperCase()]; if (to) store.upsert('members', { ...m, color: to }); }
}
// One-time move of old Shabbos-slot plans (Shabbos dinner → Dinner, Shabbos lunch → Lunch,
// seudah shlishit / motzei → Snack) on the same date. Nothing is dropped; see meals.js.
function migrateMeals() {
  const { upserts, removes } = migrateLegacyPlans(store.doc.mealPlan || []);
  if (!upserts.length && !removes.length) return;
  for (const p of upserts) store.upsert('mealPlan', p);
  for (const id of removes) store.remove('mealPlan', id);
  console.info('Home Base: moved', removes.length, 'Shabbos-slot meal plan(s) to the standard slots');
}
// A meal's type: meat if any recipe is meat, else dairy if any is dairy, else pareve.
function mealKind(ms) { const ks = ms.map((m) => m.kind); return ks.includes('meat') ? 'meat' : ks.includes('dairy') ? 'dairy' : ks.includes('pareve') ? 'pareve' : ''; }
const ingOf = (ms) => mealIngredients(ms);
// Recipe categories: the family's list plus any name already used on a recipe.
function categories() {
  const names = new Map();
  for (const c of store.list('categories')) names.set(c.name.toLowerCase(), c.name);
  for (const m of store.list('meals')) if (m.category && !names.has(m.category.toLowerCase())) names.set(m.category.toLowerCase(), m.category);
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}
function addCategory(name) {
  name = String(name || '').trim(); if (!name) return '';
  const ex = categories().find((c) => c.toLowerCase() === name.toLowerCase());
  if (ex) { if (!store.list('categories').some((c) => c.name.toLowerCase() === name.toLowerCase())) store.upsert('categories', { id: 'cat:' + name.toLowerCase(), name: ex }); return ex; }
  store.upsert('categories', { id: 'cat:' + name.toLowerCase(), name });
  return name;
}

// ---------------------------------------------------------------- jewish calendar
const SKIP_HOLIDAYS = /^(Sigd|Yitzhak Rabin|Ben-Gurion|Family Day|Hebrew Language|Jabotinsky|Herzl|Yom HaAliyah|Chag HaBanot|Leil Selichot)/;
async function loadShabbos() {
  try { ui.shabbos = await hebcal.shabbos(store.doc.family.zip || '44118'); } catch (e) { ui.shabbos = { error: true }; }
  try { ui.hdate = await hebcal.hebrewDate(today()); } catch {}
  rerender();
}
function jewishRange(from, to) {
  if (!kosher()) return [];
  const key = `${from.slice(0, 7)}|${to}`;
  if (ui.jewish.has(key)) return ui.jewish.get(key) || [];
  ui.jewish.set(key, null);
  hebcal.holidays(from, to, store.doc.family.zip || '44118').then((items) => {
    ui.jewish.set(key, items.filter((i) => ['holiday', 'roshchodesh', 'candles', 'havdalah', 'parashat'].includes(i.category) && !SKIP_HOLIDAYS.test(i.title)));
    rerender();
  }).catch(() => ui.jewish.set(key, []));
  return [];
}
function jewishOn(list, day) { return list.filter((i) => i.date === day); }
function jLabel(i, withTime = true) {
  if (i.category === 'candles') return `🕯️ Candles${withTime ? ' ' + i.time : ''}`;
  if (i.category === 'havdalah') return `✨ Havdalah${withTime ? ' ' + i.time : ''}`;
  if (i.category === 'parashat') return `📖 ${i.title}`;
  return (i.yomtov ? '🌟 ' : '') + i.title;
}

// ---------------------------------------------------------------- boot
async function boot() {
  ui.locked = false;
  if (!session) return renderAuth();
  const adapter = session.mode === 'cloud' ? new CloudAdapter(session.vaultId, session.rawKey) : new LocalAdapter();
  store = new Store(adapter);
  await store.init();
  if (store.adapter.retired) return renderRejoin();
  if (!store.list('members').length) { push.disable(session, swReg); setSession(null); session = null; return renderAuth(); }
  migrateMeals();
  migratePalette();
  migrateStepTicks();
  migrateDatedTodos();
  store.on((doc, kind) => { if (kind === 'status') { if (store.status === 'retired') renderRejoin(); else updateSync(); } else { migrateMeals(); migrateWalmartList(); migrateDatedTodos(); rerender(); pushSyncSoon(); } });
  window.addEventListener('hashchange', () => { ui.hcPinned = null; rerender(); store.pull(); });
  loadShabbos();
  loadMoney();
  // A device that already allowed notifications keeps getting them (also after a passcode change).
  if (session.mode === 'cloud') { push.isOn(swReg).then((on) => { if (on) {ui.pushOn=true;push.enable(session, swReg);} }); pushSyncSoon(); }
  setInterval(() => { if (document.visibilityState === 'visible') store.pull(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { store.pull(); loadMoney(); } });
  setInterval(() => { if (route() === 'home' && !document.querySelector('dialog[open]')) rerender(); }, 5 * 60000);
  if (location.hostname === 'localhost') window.__hbStore = store; // local dev/E2E hook only
  registerSW();
  checkReminders(); setInterval(checkReminders, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkReminders(); });
  migrateWalmartList();
  rerender();
  setTimeout(wmMaybeReturn, 0); // reopened after Android killed the tab while shopping at a store
}


// ---------------------------------------------------------------- v1.5: reminders + morning summary
// Reminders fire while Home Base is open or in the background on this device (a timer checks every
// 30 s): a system notification through the service worker when allowed, and always an in-app banner.
// With the app fully closed nothing can fire: that needs a push server, which this app does not have.
const REMINDED_KEY = 'homebase.reminded.v1';
const MORNING_KEY = 'homebase.morning.v1';
const morningPrefs = () => { let fallback={};try {fallback=JSON.parse(localStorage.getItem(MORNING_KEY)) || {};}catch{}return {...nprefs.readMorning(store?.doc || {},push.deviceId(),fallback),last:fallback.last}; };
const setMorningPrefs = p => {const current=morningPrefs();if(Object.hasOwn(p,'last'))localStorage.setItem(MORNING_KEY,JSON.stringify({...current,last:p.last}));if(store && (Object.hasOwn(p,'on') || Object.hasOwn(p,'time')))store.upsert('notificationPrefs',nprefs.morningPatch(push.deviceId(),current,p));};
let swReg = null;
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'http:' && location.hostname !== 'localhost') return;
  navigator.serviceWorker.register('sw.js').then((r) => { swReg = r; }).catch(() => {});
}
async function askNotify() {
  if (typeof Notification === 'undefined') { toast('This browser can’t show notifications — reminders show in the app'); return; }
  const p = await Notification.requestPermission();
  toast(p === 'granted' ? 'Notifications on for this device' : 'Notifications are off — reminders will show in the app');
  rerenderIf('settings');
}
async function notify(title, body, tag) {
  ui.banners = [...(ui.banners || []).filter((b) => b.tag !== tag), { title, body, tag }].slice(-3);
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const reg = swReg || (navigator.serviceWorker && (await navigator.serviceWorker.getRegistration()));
      if (reg) await reg.showNotification(title, { body, tag, icon: 'icon-v4-192.png', badge: 'icon-v4-192.png' });
      else new Notification(title, { body, tag, icon: 'icon-v4-192.png' });
    } catch {}
  }
  if (!document.querySelector('dialog[open]')) rerender();
}
function checkReminders() {
  if (!store || ui.locked) return;
  const now = Date.now();
  let shown = {}; try { shown = JSON.parse(localStorage.getItem(REMINDED_KEY)) || {}; } catch {}
  for (const k of Object.keys(shown)) if (now - shown[k] > 3 * 864e5) delete shown[k];
  const occ = occurrences(store.list('events'), addDays(today(), -1), addDays(today(), 15));
  for (const r of x15.dueReminders(occ, now - 20 * 60e3, now)) {
    if (shown[r.key]) continue; shown[r.key] = now;
    notify(r.title, `${fmtDate(r.on, { weekday: 'short', month: 'short', day: 'numeric' })}${r.start ? ' at ' + fmtTime(r.start) : ''} · ${x15.remindLabel(r.minutes)}`, r.key);
  }
  // Chores use the same occurrence and completion rules as closed-app push scheduling.
  const choreRows = hh.choreReminderRows(store.doc, today(), 1, { choreOccurs: (c, day) => choreOnDay(c, day), choreDone: (c, day) => choreFullyDone(c, day) });
  for (const r of choreRows) {
    if (r.at < now - 20 * 60e3 || r.at > now || shown[r.key]) continue;
    shown[r.key] = now; notify(r.title, r.body, r.key);
  }
  const mp = morningPrefs();
  if (mp.on && x15.morningDue(new Date(), mp.time || '07:30', mp.last)) { setMorningPrefs({ last: today() }); if(!ui.pushOn)notify('Good morning ☀️', morningText(), 'morning-' + today()); }
  localStorage.setItem(REMINDED_KEY, JSON.stringify(shown));
}
function morningText(t = today()) {
  const evs = occurrences(store.list('events'), t, t);
  const meals = plannedOn(t);
  const choresLeft = allChoreRows(t).filter((r) => !r.done).length;
  const lo = store.list('leftovers').filter((l) => !l.done && x15.leftoverStatus(l, t).level !== 'ok');
  const parts = [evs.length ? `${evs.length} event${evs.length > 1 ? 's' : ''}${evs[0] ? ` (first: ${evs[0].allDay ? '' : fmtTime(evs[0].start) + ' '}${evs[0].title})` : ''}` : 'no events'];
  if (meals.length) parts.push(meals.map(({ label, p }) => `${label}: ${planName(p)}`).join(' · '));
  if (choresLeft) parts.push(`${choresLeft} chore${choresLeft > 1 ? 's' : ''} to do`);
  if (lo.length) parts.push(`use soon: ${lo.map((l) => l.name).join(', ')}`);
  if(kosher() && dow(t)===5 && ui.shabbos?.candlesDate===t && ui.shabbos?.candles)parts.push('Candle lighting '+ui.shabbos.candles);
  return parts.join(' — ');
}
function bannersHtml() {
  return (ui.banners || []).map((b) => `<div class="banner reminder-banner" role="status"><span class="h-ic">${icon('bell', 20)}</span><span style="flex:1"><b>${esc(b.title)}</b><br><span class="small">${esc(b.body)}</span></span><button class="x" data-act="banner-close" data-tag="${esc(b.tag)}" aria-label="Dismiss">${icon('x', 18)}</button></div>`).join('');
}

// ---------------------------------------------------------------- auth / setup
function renderAuth(tab = 'welcome', msg = '') {
  const kidRow = (name = '', age = '') => `<div class="row"><input type="text" name="kid" placeholder="Child's name" value="${esc(name)}" aria-label="Child's name"><input type="text" name="kidage" placeholder="Age" value="${esc(age)}" style="max-width:84px" aria-label="Age"><button type="button" class="x" data-auth="rmkid" aria-label="Remove child">${icon('x', 18)}</button></div>`;
  const brand = `<span class="auth-brand">${iconFilled('home', 24)}<span>Home Base</span></span>`;
  const art = `<svg class="welcome-art" viewBox="0 0 280 170" aria-hidden="true"><path class="wa-bg" d="M0 170a140 140 0 0 1 280 0z"/><g class="wa-leaf"><path d="M52 150c-10-18-12-38-4-56 12 14 16 36 4 56zM52 150c-16-6-26-18-30-34 16 4 28 16 30 34z"/><path d="M228 150c10-18 12-38 4-56-12 14-16 36-4 56zM228 150c16-6 26-18 30-34-16 4-28 16-30 34z"/></g><g class="wa-house"><path d="M96 92v62h88V92"/><path d="M84 98l56-54 56 54"/></g><path class="wa-heart" d="M140 134c-14-9-21-17-21-25 0-7 5-12 11-12 4 0 8 2 10 6 2-4 6-6 10-6 6 0 11 5 11 12 0 8-7 16-21 25z"/></svg>`;
  const banner = msg ? `<div class="banner" role="alert">${esc(msg)}</div>` : '';
  const top = `<header class="auth-top"><button type="button" class="auth-back" data-auth="tab" data-v="welcome">${icon('chevron', 20)}<span>Back</span></button>${brand}</header>`;
  app.innerHTML = tab === 'welcome' ? `
  <main class="auth auth-welcome" id="main">
    <header class="auth-top">${brand}</header>
    ${art}
    <h1>Welcome to<br>Home Base</h1>
    <p class="lead">One calm place for family life.</p>
    ${banner}
    <button type="button" class="btn primary welcome-btn" data-auth="tab" data-v="start"><span>Set up our family</span>${icon('chevron', 20)}</button>
    <button type="button" class="btn welcome-btn outline" data-auth="tab" data-v="join"><span>Join on this device</span>${icon('chevron', 20)}</button>
    <p class="welcome-foot">Keep everyday family life organized and in sync.</p>
  </main>` : `
  <main class="auth auth-form" id="main">
    ${top}
    <h1>${tab === 'start' ? 'Set up our family' : 'Join on this device'}</h1>
    <p class="lead">${tab === 'start' ? 'A few quick details to get started.' : 'Enter your family passcode to open Home Base here.'}</p>
    ${banner}
      ${tab === 'start' ? `
      <form id="setup" class="grid">
        <div class="setup-step grid" data-step="1">
          <label class="field">Family name <input type="text" name="family" value="The Family" required></label>
          <label class="field">Family passcode <input type="password" name="pass" minlength="6" autocomplete="new-password" required placeholder="At least 6 characters"></label>
          <label class="field">ZIP code <input type="text" name="zip" inputmode="numeric" autocomplete="postal-code" maxlength="10" placeholder="Enter ZIP code"></label>
          <div class="auth-switches">
            <label class="auth-switch"><span><b>Kosher / Jewish features</b><small>Optional</small></span><input type="checkbox" class="switch" name="kosher"></label>
          </div>
          <button class="btn primary welcome-btn" type="button" data-auth="step2"><span>Create family</span>${icon('chevron', 20)}</button>
        </div>
        <div class="setup-step grid" data-step="2" hidden>
          <div class="grid two">
            <label class="field">Parent 1 <input type="text" name="p1" value="Esti" required></label>
            <label class="field">Parent 2 <input type="text" name="p2" placeholder="Name" value=""></label>
          </div>
          <div class="field"><span>Kids</span><div class="kids-edit" id="kids">${kidRow('', '3½')}${kidRow('', '1½')}</div>
            <button type="button" class="btn small" data-auth="addkid">+ Add a child</button></div>
          <div class="auth-switches">
            <label class="auth-switch"><span><b>Sync between our devices</b><small>Encrypted with your passcode</small></span><input type="checkbox" class="switch" name="cloud" checked></label>
            <label class="auth-switch"><span><b>Starter meals, chores &amp; rewards</b><small>A few examples to begin with</small></span><input type="checkbox" class="switch" name="sample" checked></label>
          </div>
          <button class="btn primary welcome-btn" type="submit">Create Home Base</button>
          <p class="note">You both use the passcode to sign in on your phones and tablets. Sync stores your family's data <b>encrypted with your passcode</b> — the server only ever sees scrambled data, and nobody (including us) can read it without the passcode. Lose the passcode and the synced copy can't be recovered, so keep it somewhere safe.</p>
        </div>
      </form>` : `
      <form id="join" class="grid">
        <label class="field">Family passcode <input type="password" name="pass" autocomplete="current-password" required></label>
        <button class="btn primary welcome-btn" type="submit">Open our Home Base</button>
        <p class="small muted">Use the passcode you chose when you set up Home Base on the first device.</p>
      </form>`}
    <button type="button" class="auth-back-link" data-auth="back">Back</button>
  </main>`;
  app.onclick = (e) => {
    const b = e.target.closest('[data-auth]'); if (!b) return;
    const a = b.dataset.auth;
    if (a === 'tab') renderAuth(b.dataset.v);
    // Setup is two short screens: the family first (board 21), then who is in it.
    const step = (n) => { app.querySelectorAll('.setup-step').forEach((x) => { x.hidden = x.dataset.step !== String(n); }); app.querySelector('.auth-form h1').textContent = n === 2 ? 'Who’s in the family' : 'Set up our family'; app.querySelector('.auth-form .lead').textContent = n === 2 ? 'Add the grown-ups and children.' : 'A few quick details to get started.'; window.scrollTo(0, 0); };
    if (a === 'step2') { const f = $('#setup'); const bad = [f.family, f.pass].find((i) => !i.checkValidity()); if (bad) { bad.reportValidity(); return; } step(2); }
    if (a === 'back') { const s2 = app.querySelector('.setup-step[data-step="2"]'); if (s2 && !s2.hidden) step(1); else renderAuth('welcome'); }
    if (a === 'addkid') $('#kids').insertAdjacentHTML('beforeend', kidRow());
    if (a === 'rmkid') b.closest('.row').remove();
  };
  const setup = $('#setup');
  if (setup) setup.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(setup);
    const btn = setup.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Setting up…';
    try {
      const pass = String(f.get('pass'));
      const names = f.getAll('kid').map(String); const ages = f.getAll('kidage').map(String);
      const kidList = names.map((n, i) => ({ name: n.trim() || `Kid ${i + 1}`, age: ages[i] || '' }));
      const doc = seedDoc({ family: String(f.get('family')), parents: [String(f.get('p1')), String(f.get('p2'))].filter((x) => x.trim()), kids: kidList, sample: !!f.get('sample'), kosher: !!f.get('kosher') });
      const zip = String(f.get('zip') || '').trim(); if (zip) doc.family.zip = zip;
      doc.familyId = uid();
      let s;
      if (f.get('cloud')) {
        const v = await deriveVault(pass);
        const probe = new CloudAdapter(v.id, v.rawKey);
        let exists = false;
        try { exists = (await probe.fetchRemote()).exists; } catch (err) {
          if (err instanceof PasscodeChangedError) throw new Error('That passcode was used before. Please choose a different one.');
          throw new Error('Couldn’t reach sync just now. Untick “Sync” to start on this device only, or try again.');
        }
        if (exists) { btn.disabled = false; btn.textContent = 'Create Home Base'; return renderAuth('join', 'A Home Base already uses that passcode — sign in here, or go back and choose a different passcode.'); }
        const res = await probe.save(doc, { create: true });
        if (!res.ok) throw new Error('Couldn’t save to sync. Try again in a moment.');
        s = { mode: 'cloud', vaultId: v.id, rawKey: v.rawKey };
      } else {
        await new LocalAdapter().save(doc);
        s = { mode: 'local' };
      }
      s.parentId = doc.members.find((m) => m.role === 'parent').id;
      setSession(s); session = s;
      location.hash = '#/home';
      boot();
    } catch (err) { btn.disabled = false; btn.textContent = 'Create Home Base'; toast(err.message); }
  };
  const join = $('#join');
  if (join) join.onsubmit = async (e) => {
    e.preventDefault();
    const pass = String(new FormData(join).get('pass'));
    const btn = join.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Opening…';
    try {
      const v = await deriveVault(pass);
      const ad = new CloudAdapter(v.id, v.rawKey);
      let r;
      try { r = await ad.fetchRemote(); } catch (err) {
        if (err instanceof PasscodeChangedError) return renderAuth('join', ui.locked ? 'That’s the old passcode. It was changed — enter the new one.' : 'That passcode was changed. Ask whoever changed it for the new one.');
        throw err;
      }
      if (!r.exists) { return renderAuth('join', 'No Home Base found with that passcode. Check it and try again.'); }
      // Keep anything this device had (e.g. edits made before it learned the passcode changed) when it is the same family.
      const prevSession = session;
      const localDoc = await ad.local.load();
      let doc = r.doc;
      if (localDoc && sameFamily(localDoc, r.doc)) {
        localStorage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: new Date().toISOString(), doc: localDoc }));
        doc = mergeDocs(r.doc, localDoc);
        const saved = await ad.save(doc);
        if (saved.ok) doc = saved.doc;
      } else {
        await ad.local.save(doc);
      }
      session = { mode: 'cloud', vaultId: v.id, rawKey: v.rawKey };
      const parentStillThere = prevSession && prevSession.parentId && (prevSession.parentId === 'family' || doc.members.some((m) => m.id === prevSession.parentId && !m.deleted));
      if (parentStillThere && sameFamily(localDoc, r.doc)) {
        session.parentId = prevSession.parentId;
        setSession(session);
        location.hash = location.hash || '#/home';
        location.reload();
        return;
      }
      setSession(session);
      return renderWho(doc);
    } catch (err) { btn.disabled = false; btn.textContent = 'Open our Home Base'; toast(err.message.includes('decrypt') || err.name === 'OperationError' ? 'That passcode didn’t unlock it.' : err.message); }
  };
}
// Another device changed the family passcode: this device's copy stays here (nothing is lost) and is
// merged into the family's data as soon as the new passcode is entered.
function renderRejoin() {
  if (ui.locked) return;
  ui.locked = true;
  if (store) { store.paused = true; clearTimeout(store.saveTimer); }
  if (session) { session.rejoin = true; setSession(session); }
  renderAuth('join', 'Passcode was changed — enter the new one. Everything on this device is kept and will sync once you’re back in.');
}
function renderWho(doc) {
  const parents = doc.members.filter((m) => m.role === 'parent' && !m.deleted);
  app.innerHTML = `<main class="auth" id="main"><div class="card"><h1>Who's this?</h1><p class="lead">So Home Base can say hi to the right person.</p>
  <div class="grid">${parents.map((p) => `<button class="btn" data-who="${p.id}"><span class="avatar" style="background:${p.color}">${esc(initials(p.name))}</span> ${esc(p.name)}</button>`).join('')}
  <button class="btn" data-who="family">🏡 Family</button></div></div></main>`;
  app.onclick = (e) => { const b = e.target.closest('[data-who]'); if (!b) return; session.parentId = b.dataset.who; setSession(session); location.hash = '#/home'; boot(); };
}

// ---------------------------------------------------------------- shell
const ROUTES = [['home', icon('home'), 'Home'], ['calendar', icon('calendar'), 'Calendar'], ['lists', icon('clipboard'), 'Lists'], ['meals', icon('utensils'), 'Meals'], ['chores', icon('star'), 'Chores'], ['money', icon('wallet'), 'Money'], ['holidays', icon('party'), 'Holidays'], ['fun', icon('ticket'), 'Fun'], ['sitter', icon('heart'), 'Babysitter'], ['brain', icon('mic'), 'Brain Dump']];
// The Menu Bar (bottom bar) holds 2 to 5 sections + "More" (⋮); Home and Brain Dump are required (navrule.js).
// Which ones is chosen per device in Settings.
const NAV_KEY = 'homebase.nav.v1';
const NAV_DEFAULT = ['home', 'calendar', 'lists', 'brain'];
function navBar() {
  let raw = null, v; try { raw = localStorage.getItem(NAV_KEY); v = JSON.parse(raw); } catch {}
  const ok = normalizeNav(v, ROUTES.map(([r]) => r), NAV_DEFAULT);
  // Migration: a saved bar under 3 or missing a required section is fixed once, on this device.
  if (raw != null && raw !== JSON.stringify(ok)) { try { localStorage.setItem(NAV_KEY, JSON.stringify(ok)); } catch {} }
  return ok;
}
const navMore = () => ROUTES.map(([k]) => k).filter((k) => !navBar().includes(k));
const routeInfo = (k) => ROUTES.find(([r]) => r === k);
const ROUTE_ICON = { home: 'home', calendar: 'calendar', lists: 'clipboard', meals: 'utensils', chores: 'star', money: 'wallet', holidays: 'party', fun: 'ticket', sitter: 'heart', brain: 'thought' };
const MORE_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" class="svg-ic"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>';
const DOTS_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" class="svg-ic dots"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
const EYE_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" class="svg-ic eye"><path d="M12 5C6.5 5 2.7 9.2 1.5 12c1.2 2.8 5 7 10.5 7s9.3-4.2 10.5-7C21.3 9.2 17.5 5 12 5Zm0 11.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Zm0-2.3a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z"/></svg>';
function tabbarHtml(r) {
  const bar = navBar(); const more = navMore();
  // Selected tab: filled icon + pill (styles.css "selected Menu Bar tab"); it pops only when the route just changed.
  const pop = lastRoute !== null && r !== lastRoute ? ' class="pop"' : '';
  const link = (k) => { const [, ic, l] = routeInfo(k); const on = r === k; return `<a href="#/${k}" ${on ? `aria-current="page"${pop}` : ''}><span class="ic" aria-hidden="true">${on ? iconFilled(ROUTE_ICON[k]) : k === 'brain' ? icon('thought') : ic}</span>${l}</a>`; };
  const moreActive = more.includes(r) || r === 'more';
  return `<nav class="tabbar" aria-label="Main" style="--tabs:${bar.length + 1}">${bar.map(link).join('')}
    <button type="button" class="more-btn${more.includes(r) && pop ? ' pop' : ''}" data-act="more" aria-haspopup="true" aria-expanded="${r === 'more'}" ${moreActive ? 'aria-current="page"' : ''}><span class="ic">${MORE_ICON}</span>More</button>
    <div class="more-side" aria-label="More sections">${more.map(link).join('')}</div>
  </nav>
  ${ui.moreOpen ? `<div class="more-scrim" data-act="more-close"></div><div class="more-menu" role="menu" aria-label="More"><p class="more-title">Everything</p>${hearth.groupedMore(ROUTES.map(([k]) => k)).map(([g, ks]) => `<div class="more-group" role="group" aria-label="${g}"><h3 aria-hidden="true">${g}</h3>${ks.map((k) => { const [, ic, l] = routeInfo(k); return `<a role="menuitem" href="#/${k}" data-act="more-close" ${r === k ? 'aria-current="page"' : ''}><span class="ic" aria-hidden="true">${ic}</span><span class="more-l">${l}</span><span class="more-chev" aria-hidden="true">${icon('chevron', 16)}</span></a>`; }).join('')}</div>`).join('')}</div>` : ''}`;
}
function viewMore() {
  const k0 = kosher();
  const label = { chores: 'Chores & rewards', holidays: k0 ? 'Holidays & zmanim' : 'Holidays' };
  const description = { calendar: 'Events and reminders', meals: 'Plans, recipes and leftovers', lists: 'Groceries, to-dos and custom lists', chores: 'Routines, stars and rewards', money: 'Your connected budget', holidays: k0 ? 'Dates, preparations and times' : 'Dates and preparations', fun: 'Family activities', sitter: 'Tonight’s guide and sharing', brain: 'Talk or type, and Home Base sorts it out' };
  const ic = { ...ROUTE_ICON, lists: 'list', chores: 'broom', sitter: 'users', brain: 'mic' };
  return `<div class="more-page">${hearth.groupedMore(ROUTES.map(([k]) => k)).map(([group, keys]) => `<section class="more-section"><h2>${esc(group)}</h2><div class="more-links">${keys.map((k) => `<a class="more-entry" href="#/${k}"><span class="more-icon">${icon(ic[k], 24)}</span><span><b>${esc(label[k] || routeInfo(k)[2])}</b><small>${esc(description[k] || '')}</small></span>${icon('chevron', 18)}</a>`).join('')}</div></section>`).join('')}<a class="more-entry more-settings" href="#/settings"><span class="more-icon">${icon('settings', 24)}</span><span><b>Settings</b><small>Family, location, connections and backups</small></span>${icon('chevron', 18)}</a><button type="button" class="more-entry more-settings" data-act="quick-add"><span class="more-icon">${icon('plus', 24)}</span><span><b>Add to Home Base</b><small>An event, task, grocery item, to-do and more</small></span>${icon('chevron', 18)}</button></div>`;
}
// ---- Warm Hearth: Simple view (per device) and the folded "today's details" on Home.
const HOME_MORE_KEY = 'homebase.homeMore.v1';
const simpleWho = () => { let v = ''; try { v = localStorage.getItem(hearth.SIMPLE_KEY) || ''; } catch {} return hearth.simpleWho(v, members().map((m) => m.id)); };
const setSimple = (v) => { try { v ? localStorage.setItem(hearth.SIMPLE_KEY, v) : localStorage.removeItem(hearth.SIMPLE_KEY); } catch {} };
// Opening a list adds its own step to the browser history on top of the Lists page, so Back (the phone's button,
// a back swipe or the arrow in the top bar) returns to Lists, never to Home.
function openListPage(k) {
  ui.listTab = k; ui.listOpen = true; localStorage.setItem('homebase.listTab', k);
  const there = route() === 'lists';
  if (!there) location.hash = '#/lists';
  history.pushState({ hbList: 1 }, '', '#/lists'); ui.listHist = true;
  if (there) { rerender(); window.scrollTo(0, 0); }
}
window.addEventListener('popstate', () => {
  if (!ui.listHist || history.state?.hbList) return;
  ui.listHist = false;
  if (ui.listOpen && route() === 'lists') { ui.listOpen = false; rerender(); window.scrollTo(0, 0); }
});
const route = () => { const r = location.hash.replace(/^#\/?/, '').split('/')[0].split('?')[0] || 'home'; return r === 'wall' ? 'home' : r; };
let lastRoute = null;
// Approved previews: every page opens with a serif title and one calm line; a list opens as its own page.
const TAGLINES = { more: 'All your family tools, neatly organized.', calendar: 'Plan the week, together.', lists: 'Keep everything in one place.', chores: 'Small steps, a calmer home.', meals: 'Simple meals for your week.', money: 'A clearer picture for your home.', holidays: 'Prepare with ease, celebrate with calm.', fun: 'Find your next day out.', sitter: 'Everything the sitter needs tonight.', settings: 'Make Home Base work for your family.', brain: 'Say it all. Home Base sorts it out.' };
const LIST_TAGS = { grocery: 'Plan your next trip with ease.', todos: 'A calmer home, one step at a time.' };
const listName = (l) => (l === 'Grocery' ? 'Groceries' : l);
function pageIntro(r, titles, sub) {
  let title = titles[r] || 'Home Base'; let tag = TAGLINES[r] || ''; let more = '';
  const meta = ['money', 'holidays', 'fun'].includes(r) || (r === 'calendar' && kosher() && ui.hdate) ? sub : '';
  if (r === 'lists' && ui.listOpen) { const lrows = store.list('lists'); const k = clists.resolveTab(ui.listTab, lrows); const cur = clists.listTabs(lrows).find((x) => x.k === k); title = listName(cur ? cur.label : 'List'); const n = store.list('grocery').filter((g) => !g.done && onList(g, k)).length; const items = `${n} ${n === 1 ? 'item' : 'items'}`;
    tag = cur && cur.custom ? (shopstores.storeOf(store.get('lists', k)?.store) ? `${items} to buy` : items) : LIST_TAGS[k] || 'Your list, ready when you are.';
    more = `<span class="intro-list-actions"><button type="button" class="icon-btn" data-act="share-list" data-id="${esc(k)}" aria-label="Share/Export ${esc(title)}" title="Share/Export">${icon('share',22)}</button>${cur && cur.custom ? `<button type="button" class="intro-more" data-act="list-more" data-id="${esc(k)}" aria-label="Edit ${esc(title)}">${MORE_ICON}</button>` : ''}</span>`; }
  if (r === 'lists' && !ui.listOpen) more = `<span class="intro-list-actions"><button type="button" class="icon-btn" data-act="export-mode" aria-label="${ui.exportMode ? 'Done selecting' : 'Share/Export lists'}" title="${ui.exportMode ? 'Done selecting' : 'Share/Export lists'}" aria-pressed="${!!ui.exportMode}">${icon(ui.exportMode ? 'x' : 'share',22)}</button></span>`;
  if (r === 'meals' && ui.mealTab === 'leftovers') { title = 'Leftovers'; tag = 'Good food goes further.'; }
  if (r === 'chores') tag = ({ routines: 'Good habits, brighter days.', rewards: 'Positive choices, real progress.' })[ui.taskSection] || tag;
  const listHub = r === 'lists' && !ui.listOpen;
  const selected = listHub && ui.exportMode ? ui.listMulti?.size || 0 : 0;
  const shareBox = selected ? `<div class="list-share-popover"><span role="status" aria-label="${selected} list${selected === 1 ? '' : 's'} selected">${selected} selected</span><button type="button" class="icon-btn" data-act="lists-pdf" aria-label="Share/Export selected lists" title="Share/Export selected lists">${icon('share',20)}</button></div>` : '';
  return `<div class="page-intro${more ? ' has-more' : ''}${listHub ? ' has-list-sharing' : ''}"><h1>${esc(title)}</h1><p>${esc(tag)}</p>${more}${shareBox}${meta ? `<small>${esc(meta)}</small>` : ''}</div>`;
}
function rerender() {
  if (!store || ui.locked) return;
  const r = route();
  const focusId = document.activeElement?.id;
  const barX = app.querySelector('.fun-bar')?.scrollLeft || 0;
  // Keep anything typed but not yet saved (a sync from another device re-draws the screen).
  const typed = [...app.querySelectorAll('main input[type=text], main input[type=search], main input[type=number], main textarea')]
    .filter((i) => i.value !== i.defaultValue && (i.id || i.name)).map((i) => [i.id ? '#' + CSS.escape(i.id) : `${i.form?.dataset.form ? `form[data-form="${i.form.dataset.form}"] ` : ''}[name="${i.name}"]`, i.value]);
  const titles = { more: 'More', home: 'Home Base', calendar: 'Calendar', lists: 'Lists', chores: ({ routines: 'Routines', rewards: 'Rewards' })[ui.taskSection] || 'Chores', meals: 'Meals', money: 'Money overview', holidays: 'Holidays', fun: 'Fun', sitter: 'Babysitter', settings: 'Settings', brain: 'Brain Dump' };
  setJewishNames(kosher());
  const sub = (() => { try { return pageSub(r); } catch { return ''; } })();   // Clean UI: every page has a one-line subtitle
  const simple = r === 'home' && !!simpleWho();   // Simple view: Home only, no Menu Bar or add buttons
  const body = ({ home: viewHome, calendar: viewCalendar, lists: viewLists, chores: viewChores, meals: viewMeals, money: viewMoney, holidays: viewHolidays, fun: viewFun, sitter: viewSitter, settings: viewSettings, more: viewMore, brain: viewBrain }[r] || viewHome)();
  const fab = { calendar: 'event', chores: 'chore', meals: null }[r];   // Home has the quick-add speed dial instead (quickAddHtml)
  app.innerHTML = `
  <div class="shell${simple ? ' simple' : ''} page-${esc(r)}">
    ${tabbarHtml(r)}
    <div class="content">
      <header class="topbar">
        ${r === 'home' ? '' : r === 'lists' && ui.listOpen ? `<a class="back" href="#/lists" data-act="lists-hub" aria-label="Back to Lists">${icon('chevron', 22)}</a>` : `<a class="back" href="#/home" aria-label="Back to Home">${icon('chevron', 22)}</a>`}
        <a class="hb-brand" href="#/home">${iconFilled('home', 22)}<span>Home Base</span></a>
        <span class="sync" id="sync"></span>
        <a class="icon-btn set-link" href="#/settings" title="Settings" aria-label="Settings" data-act="settings-home">${icon('settings', 22)}<span>Settings</span></a>
      </header>
      <main id="main">${r === 'home' ? '' : pageIntro(r, titles, sub)}${bannersHtml()}${body}</main>
    </div>
  </div>

  ${fab && !['calendar', 'chores'].includes(r) ? `<button class="fab" data-act="new-${fab}" aria-label="Add ${fab}">${icon('plus', 28)}</button>` : ''}${(r === 'home' || r === 'more') && !simple ? quickAddHtml() : ''}`;
  for (const [sel, v] of typed) { const el = app.querySelector(sel); if (el && el.value === el.defaultValue) el.value = v; }
  updateSync();
  if ((r === 'home' || r === 'more') && ui.quickAdd) qaSortRendered();
  if (barX) { const b = app.querySelector('.fun-bar'); if (b) b.scrollLeft = barX; }
  if (r === 'lists') { const lt = app.querySelector('.list-tabs'); const on = lt?.querySelector('[aria-pressed="true"]'); if (lt && on && lt.scrollWidth > lt.clientWidth) { const l = on.offsetLeft - lt.offsetLeft; if (l < lt.scrollLeft || l + on.offsetWidth > lt.scrollLeft + lt.clientWidth) lt.scrollLeft = Math.max(0, l - 24); } listTabsFade(lt); }
  if (r === 'lists') {   // "Create a new list" keeps its store choice and open picker when the screen re-draws (a sync, a timer)
    const nl = app.querySelector('.new-list-card');
    if (nl) {
      wireStorePicker(nl); const tg = nl.querySelector('[data-integrations]');
      nl.addEventListener('change', (e) => { if (e.target.name === 'store') ui.newListStore = e.target.value; });
      tg.addEventListener('click', () => { ui.newListPicker = tg.getAttribute('aria-expanded') === 'true'; });
      if (ui.newListPicker) tg.click();
    }
  }
  if (focusId) { const el = document.getElementById(focusId); if (el) el.focus(); }
  if (r !== lastRoute) { window.scrollTo(0, 0); lastRoute = r; }
}
// Soft fade on the side of the Lists tab row that has more tabs to scroll to.
function listTabsFade(lt) {
  if (!lt) return; const max = lt.scrollWidth - lt.clientWidth;
  lt.classList.toggle('fade-l', max > 1 && lt.scrollLeft > 2); lt.classList.toggle('fade-r', max > 1 && lt.scrollLeft < max - 2);
}
document.addEventListener('scroll', (e) => { if (e.target?.classList?.contains('list-tabs')) listTabsFade(e.target); }, true);
// "My budgets" stays open while the screen re-draws (for example after a budget is saved).
document.addEventListener('toggle', (e) => { if (e.target?.classList?.contains('money-budgets')) ui.budgetsOpen = e.target.open; }, true);
function updateSync() {
  const el = $('#sync'); if (!el || !store) return;
  const cloud = store.adapter.kind === 'cloud';
  const st = store.status;
  el.textContent = !cloud ? '' : st === 'retired' ? '⚠︎ Passcode changed' : st === 'saving' ? '⟳ Saving' : st === 'offline' || store.adapter.offline ? '⚠︎ Offline — saved here' : st === 'error' ? '⚠︎ Sync issue' : '✓ Synced';
  el.classList.toggle('ok', el.textContent === '✓ Synced');
}

// ---------------------------------------------------------------- Clean UI 2026-12 (Esti's picks, Dec 19)
// HubSpot-crisp cards + Modern Bento tiles. Small markup builders shared by every page; plain flex/grid only,
// so each maps 1:1 onto a React Native component (Card / Hero / Tile / Segmented / Pill).
const xBadge = (t, tone = '') => (t ? `<span class="x-badge ${tone}">${esc(t)}</span>` : '');
function xCard(title, body, { right = '', attrs = '', cls = '', bodyCls = '' } = {}) {
  return `<section class="x-card ${cls}" ${attrs}>${title != null ? `<header class="x-head"><h2>${esc(title)}</h2>${right}</header>` : ''}<div class="x-body ${bodyCls}">${body}</div></section>`;
}
function xHero({ eyebrow = '', tag = '', tagCls = '', title = '', foot = '', extra = '', attrs = '', cls = '' }) {
  return `<section class="x-hero ${cls}" ${attrs}><div class="x-eyebrow"><span>${esc(eyebrow)}</span>${tag ? `<span class="x-tag ${tagCls}">${esc(tag)}</span>` : ''}</div>
    <h2>${title}</h2>${extra}${foot ? `<div class="x-hero-foot">${foot}</div>` : ''}</section>`;
}
function xTile({ label, value, sub = '', on = false, cls = '', vcls = '', attrs = '', href = '', tag = 'button' }) {
  const [o, c] = href ? [`a href="${esc(href)}"`, 'a'] : tag === 'div' ? ['div', 'div'] : ['button type="button"', 'button'];
  return `<${o} class="x-tile ${on ? 'on' : ''} ${tag === 'div' && !href ? 'static' : ''} ${cls}" ${attrs}><span class="x-tl">${esc(label)}</span><span class="x-tv ${vcls}">${value}</span>${sub ? `<span class="x-ts">${sub}</span>` : ''}</${c}>`;
}
const xSeg = (act, cur, items, label = '') => `<div class="x-seg" role="group" aria-label="${esc(label)}">${items.map(([v, l]) => `<button type="button" data-act="${act}" data-v="${esc(v)}" aria-pressed="${cur === v}">${esc(l)}</button>`).join('')}</div>`;
const xBar = (pct, tone = '') => `<div class="x-bar ${tone}" role="presentation"><i style="width:${Math.max(0, Math.min(100, Math.round(pct || 0)))}%"></i></div>`;
const clock = (s) => String(s).replace(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i, (_, h, m, ap) => `${h}:${m || '00'} ${ap.toUpperCase()}`);
const tRow = (time, color, title, attrs = '', tag = 'button') => `<${tag}${tag === 'button' ? ' type="button"' : ''} class="t-row" ${attrs}><span class="t-time">${esc(clock(time))}</span><span class="t-dot" style="--c:${color}" aria-hidden="true"></span><span class="t-title">${title}</span>${tag === 'div' ? '' : icon('chevron', 18)}</${tag}>`;
const photoImage = (m) => { const src = photos.visiblePhoto(m, store?.doc?.family); return src ? `<img class="person-photo" src="${esc(src)}" width="192" height="192" alt="" decoding="async">` : ''; };
const personSymbol = (m) => m.id === 'family' || !m.id ? icon('everyone', 28) : photoImage(m) || esc(initials(m.name));
const avatarSymbol = (m) => m.id === 'family' ? icon('everyone', 28) : photoImage(m) || esc(m.emoji || initials(m.name));
const photoViewer = () => { const v = bdViewer(); return member(session?.parentId)?.role === 'kid' ? { role: 'child' } : v; };
const whoRow = (label, act, attr, list, on) => `<div class="home-people who-row" role="group" aria-label="${label}">${list.map((m) => `<button type="button" data-act="${act}" data-${attr}="${esc(m.id)}" aria-pressed="${on(m)}"><span class="person-initial" aria-hidden="true">${personSymbol(m)}</span><span>${esc(m.name)}</span></button>`).join('')}</div>`;
const xCheck = (attrs, on, label) => `<button type="button" class="x-check" ${attrs} aria-pressed="${!!on}" aria-label="${esc(label)}">${icon('check', 14)}</button>`;
const kindBadge = (k) => (k && kosher() ? xBadge(k, k) : '');
const daysLeftInMonth = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate(); };
// The page subtitle under the title in the top bar.
function pageSub(r) {
  const t = today(); const d = parse(t); const heb = ui.hdate && kosher() ? ui.hdate.en : '';
  if (r === 'home') return `${fmtDate(t, { weekday: 'long', month: 'long', day: 'numeric' })}${heb ? ' · ' + heb.replace(/\s+\d{4}$/, '') : ''}`;
  if (r === 'calendar') { const c = parse(ui.calDate); return `${MONTHS[c.getMonth()]} ${c.getFullYear()}${heb ? ' · ' + heb.replace(/^\d+\s+/, '') : ''}`; }
  if (r === 'lists') { const n = store.list('grocery').filter((g) => !g.done).length; const k = clists.listTabs(store.list('lists')).filter((x) => !x.add).length; return `${k} lists · ${n} item${n === 1 ? '' : 's'} open`; }
  if (r === 'meals') return `Week of ${fmtDate(ui.mealWeek, { month: 'short', day: 'numeric' })}${kosher() ? ' · Kosher mode on' : ''}`;
  if (r === 'chores') { let open = 0, done = 0; for (const x of allChoreRows(t)) (x.done ? done++ : open++); return `${open} chore${open === 1 ? '' : 's'} open · ${done} done today`; }
  if (r === 'money') return `${MONTHS[d.getMonth()]} ${d.getFullYear()} · ${daysLeftInMonth()} days left`;
  if (r === 'holidays') return `${kosher() && ui.hdate ? (ui.hdate.en.match(/\d{4}$/) || [''])[0] + ' · ' : ''}${store.doc.family.zip === '44118' || !store.doc.family.zip ? 'University Heights' : 'Zip ' + store.doc.family.zip}${kosher() ? ' zmanim' : ''}`;
  if (r === 'fun') return `Near ${store.doc.family.zip === '44118' || !store.doc.family.zip ? 'University Heights, OH 44118' : 'zip ' + store.doc.family.zip}`;
  if (r === 'sitter') return 'Ready to text to any babysitter';
  if (r === 'settings') return 'All controls reachable in one tap';
  return '';
}

// ---------------------------------------------------------------- views: home
// The color strip on an event: one segment per person in their color, their first initial
// tiny at the bottom of the segment. Everyone / no one = one segment in the family color.
function evStrip(o) {
  const ids = o.who || [];
  const fam = !ids.length || ids.includes('family');
  const people = fam ? [] : [...new Set(ids)].map((i) => member(i)).filter(Boolean);
  const segs = people.length ? people.map((m) => ({ c: m.color, i: initials(m.name) })) : [{ c: FAMILY.color, i: '' }];
  return `<span class="strip ${segs.length > 1 ? 'multi' : ''}" aria-hidden="true">${segs.map((x) => `<span class="seg" style="--c:${x.c}">${x.i ? `<i>${esc(x.i)}</i>` : ''}</span>`).join('')}</span>`;
}
function eventRow(o, showDate = false) {
  const time = o.allDay ? 'All day' : fmtTime(o.start) + (o.end ? ' – ' + fmtTime(o.end) : '');
  const when = (showDate ? fmtDate(o.on, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' : '') + time;
  return `<button class="ev" data-act="edit-event" data-id="${o.id}" data-on="${o.on}" aria-label="${esc(when)}: ${esc(o.title)} (${esc(whoNames(o))})">${evStrip(o)}
    <span class="ev-body"><span class="ev-time">${esc(when)}${o.recur && o.recur.freq !== 'none' ? ' <span class="rep" title="Repeats">↻</span>' : ''}</span><span class="ev-title">${esc(o.title)}</span></span></button>`;
}
function jRow(i) { return `<div class="ev jewish"><span class="strip" aria-hidden="true"><span class="seg" style="--c:var(--shabbos)"></span></span><span class="ev-body">${i.time ? `<span class="ev-time">${esc(i.time)}</span>` : ''}<span class="ev-title">${esc(jLabel(i, false))}</span></span></div>`; }

// ---- Compact Home (js/homecompact.js), on for everyone since Esti approved it:
// a slim Today strip (greeting, date, weather, next zman) + a 2-column grid of tiles, one or two lines each.
const compactHome = () => hc.compactOn(localStorage.getItem(hc.FLAG_KEY), true); // on for everyone (Esti approved v4, 2026-11-07 10:33 PM)
function loadHomeExtras() {
  const t = today(); const zip = store.doc.family.zip || '44118'; const k = zip + '|' + t;
  if (ui.hcZm?.k !== k && ui.hcZmLoading !== k) {
    ui.hcZmLoading = k;
    hebcal.zmanimDay(t, zip).then((z) => { ui.hcZm = { k, z }; ui.hcZmLoading = null; rerenderIf('home'); }).catch(() => { ui.hcZm = { k, z: null }; ui.hcZmLoading = null; });
  }
  const z = ui.hcZm?.k === k ? ui.hcZm.z : null;
  if (z && z.lat != null && (!ui.hcWx || ui.hcWx.k !== k || Date.now() - ui.hcWx.at > 30 * 60e3) && !ui.hcWxLoading) {
    ui.hcWxLoading = true;
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${z.lat}&longitude=${z.lon}&current=temperature_2m,weather_code,is_day&temperature_unit=fahrenheit&timezone=auto`)
      .then((r) => r.json()).then((d) => { ui.hcWx = { k, at: Date.now(), cur: d.current || null }; ui.hcWxLoading = false; rerenderIf('home'); })
      .catch(() => { ui.hcWx = { k, at: Date.now(), cur: null }; ui.hcWxLoading = false; });
  }
  // after the day's last zman, the strip shows tomorrow's first one
  const t2 = addDays(t, 1); const k2 = zip + '|' + t2;
  if (z && zm.nextIndex(zm.buildZmanim(z.times, z.items, t), Date.now()) < 0 && ui.hcZm2?.k !== k2 && ui.hcZm2Loading !== k2) {
    ui.hcZm2Loading = k2;
    hebcal.zmanimDay(t2, zip).then((z2) => { ui.hcZm2 = { k: k2, z: z2 }; ui.hcZm2Loading = null; rerenderIf('home'); }).catch(() => { ui.hcZm2Loading = null; });
  }
  return { z, z2: ui.hcZm2?.k === k2 ? ui.hcZm2.z : null, wx: ui.hcWx?.k === k ? ui.hcWx.cur : null };
}
const HC_MAX = 3; // items per tile (Esti, 10:10 PM: "Even 3 if it can fit compact")
// A tile: rose icon + title, up to 3 actual items (one per line), a muted "+N more", or a soft "Add…" line.
function hcTile(key, ic, title, items, more = 0, soft = '') {
  const lines = (items || []).filter(Boolean).slice(0, HC_MAX);
  const label = `${title}. ${lines.length ? lines.map((x) => (x && x.label != null ? x.label : String(x).replace(/<[^>]+>/g, ''))).join('; ') : soft}${more > 0 ? `; ${more} more` : ''}`;
  return `<section class="card hc-tile ${lines.length ? '' : 'soft'}" ${cardAttrs(key, label)}>
    <h3><span class="h-ic">${icon(ic, 18)}</span><span class="hc-t">${esc(title)}</span></h3>
    ${lines.length ? lines.map((x) => (x && x.raw != null ? x.raw : `<p class="hc-li ${String(x).startsWith('<span class="hc-cat">') ? 'flex' : ''}">${x}</p>`)).join('') : `<p class="hc-li hc-soft">${esc(soft)}</p>`}${more > 0 ? `<span class="hc-more">+${more} more</span>` : ''}</section>`;
}
// Compact Home chore row (Esti picked "A", 2026-11-07; 2026-11-08 9:53 AM she picked "3. Initial badge"):
// a stripe + an empty check circle in the member's deeper color (filled with a white ✓ once done), a small solid
// initial badge on the circle's bottom-right corner in both states, then the title (wraps, never cut).
// The first name is never shown. Unassigned: a muted circle and no badge.
function hcChoreRow({ c, k, done, personId = '' }, day) {
  const col = hc.safeColor(k && k.color); const ini = hc.firstInitial(k && k.name);
  const pop = ui.hcPop && ui.hcPop.id === c.id && Date.now() - ui.hcPop.at < 900 ? ' pop' : '';
  const aria = `Mark ${c.title} ${done ? 'not done' : 'done'}${k && k.name ? ' for ' + k.name : ''}`;
  return { label: `${c.title}${done ? ', done' : ''}`, raw: `<div class="hc-chore${done ? ' done' : ''}${col ? '' : ' nobody'}"${col ? ` style="--who:${col}"` : ''}>
    <button type="button" class="hc-check${pop}" data-act="toggle-chore" data-from="home" data-id="${esc(c.id)}" data-person="${esc(personId)}" data-day="${esc(day)}" aria-pressed="${done}" aria-label="${esc(aria)}"><span class="hc-ring" aria-hidden="true">${done ? '✓' : ''}</span>${col && ini ? `<b class="hc-badge" aria-hidden="true">${esc(ini)}</b>` : ''}</button>
    <span class="hc-ct">${esc(c.title)}</span></div>` };
}
const hcShort = (d) => fmtDate(d, { weekday: 'short' });
function viewHomeCompact() {
  const t = today(); const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes(); const t1 = addDays(t, 1);
  const { z, z2, wx } = loadHomeExtras();
  const toMinS = (x) => { const m = /^(\d{1,2}):(\d{2})/.exec(x || ''); return m ? +m[1] * 60 + +m[2] : -1; };
  const sortEv = (a, b) => (a.allDay ? -1 : toMinS(a.start)) - (b.allDay ? -1 : toMinS(b.start));
  const evs = occurrences(store.list('events'), t, t).sort(sortEv); const ne = hc.nextEvent(evs, nowMin);
  const evTom = occurrences(store.list('events'), t1, t1).sort(sortEv);
  const ahead = [...evs.filter((e) => e.allDay || toMinS(e.end || e.start) >= nowMin).map((e) => ({ e, d: t })), ...evTom.map((e) => ({ e, d: t1 }))];
  const evLine = ({ e, d }) => `<b>${d === t ? '' : 'Tomorrow '}${e.allDay ? 'all day' : esc(fmtTime(e.start))}</b> ${esc(e.title)}`;
  const mealOn = (d) => { const ms = plannedOn(d); return ms.find((m) => /dinner|supper/i.test(m.label)) || ms[ms.length - 1]; };
  const dinner = mealOn(t); const dTom = mealOn(t1);
  const lo = store.list('leftovers').filter((l) => !l.done).map((l) => ({ l, st: x15.leftoverStatus(l, t) })).sort((a, b) => a.st.left - b.st.left);
  const groceries = store.list('grocery').filter((g) => !g.done && onList(g, 'grocery'));
  const ks = kids(); const choresToday = [];
  choresToday.push(...allChoreRows(t));
  // Undone first; a chore checked here on Home keeps its row until the page is left (so a tap doesn't make it jump away).
  const choreRows = hc.choreOrder(choresToday, ui.hcPinned || new Set());
  const rows = budgetRows().filter((x) => Number(x.b.amount) > 0).sort((a, b) => b.pct - a.pct);
  let cats = rows.map((x) => ({ name: x.b.category, pct: Math.round(x.pct) }));
  if (!cats.length && ui.money?.groups) cats = ui.money.groups.flatMap((g) => g.categories).filter((c) => c.budgeted > 0).map((c) => ({ name: c.name, pct: Math.round((-c.activity / c.budgeted) * 100) })).sort((a, b) => b.pct - a.pct);
  const share = hc.budgetShare(budgetRows(), ui.money);
  const dates = (() => { try { return x15.upcomingDates(dateItems().filter((x) => !x.heb), t, 6); } catch { return []; } })();
  const hols = upcomingHolidays();
  const sv = store.list('funSaved').filter((x) => x.fav && x.place); const picks = sv.length ? sv.map((x) => x.place) : (ui.funRes?.places || []);
  // zman: the next one today (Kosher on); tapping it opens the zmanim sheet
  let zman = '';
  if (kosher() && z) {
    const zr = zm.buildZmanim(z.times, z.items, t); const i = zm.nextIndex(zr, Date.now());
    const r = i >= 0 ? zr[i] : z2 ? zm.buildZmanim(z2.times, z2.items, t1)[0] : null; const tm = i < 0 && r;
    const nm = r ? r.label.replace('(72 min)', '(72 minutes)') + (/^(GRA|MGA)/.test(r.sub) ? ' ' + r.sub.slice(0, 3) : r.key === 'havdalah50' || r.key === 'havdalah60' ? ' ' + r.sub.replace('min', 'minutes') : '') : '';
    zman = `<button type="button" class="hc-zman" data-act="zmanim-open" aria-haspopup="dialog" aria-label="All zmanim${r ? '. Next: ' + esc(nm) + ' ' + esc(r.time) + (tm ? ' tomorrow' : '') : ''}">${icon('clock', 16)}<span class="hc-znext">${r ? `${tm ? 'Tomorrow · ' : 'Next · '}${esc(nm)} <b>${esc(r.time)}</b>` : 'Zmanim'}</span><span class="hc-zall">All zmanim ${icon('chevron', 14)}</span></button>`;
  }
  const temp = wx && wx.temperature_2m != null ? `<span class="hc-wx" title="Weather now">${hc.wxEmoji(wx.weather_code, wx.is_day !== 0)} ${Math.round(wx.temperature_2m)}°</span>` : '';
  const alert = hc.alertsLine({ soon: ne.next && ne.startsIn != null ? { title: ne.next.title, in: ne.startsIn } : null, over: share?.over || [], leftovers: lo.filter((x) => x.st.level === 'bad').map((x) => x.l.name) });
  const hdate = ui.hdate && kosher() ? ` · <span class="nw">${esc(ui.hdate.en.replace(/\s+\d{4}$/, ''))}</span>` : '';
  const pctCls = (n) => (n >= 100 ? 'over' : n >= 80 ? 'low' : '');
  const tiles = [
    hcTile('today', 'calendar', 'Calendar', ahead.slice(0, HC_MAX).map(evLine), ahead.length - HC_MAX, 'Nothing coming up. Add an event…'),
    hcTile('meals', 'utensils', 'Meals', [dinner ? `<b>Tonight</b> ${esc(planName(dinner.p))}` : '', dTom ? `<b>Tomorrow</b> ${esc(planName(dTom.p))}` : '', ...lo.slice(0, 2).map((x) => `🥡 ${esc(x.l.name)} <span class="muted">· ${esc(x.st.label)}</span>`)], 0, 'Plan dinner…'),
    hcTile('list', 'cart', 'List', groceries.slice(0, HC_MAX).map((g) => esc(g.name)), groceries.length - HC_MAX, 'List is clear ✓'),
    ks.length ? hcTile('chores', 'star', 'Chores', choreRows.slice(0, HC_MAX).map((r) => hcChoreRow(r, t)), choreRows.length - HC_MAX, 'No chores today')
      : hcTile('chores', 'star', 'Chores', [], 0, 'Add your kids…'),
    hcTile('money', 'wallet', 'Money', cats.slice(0, HC_MAX).map((c) => `<span class="hc-cat">${esc(c.name)}</span><b class="hc-pct ${pctCls(c.pct)}">${c.pct}%</b>`), 0, ui.money ? 'Set a budget…' : 'Loading…'),
    dates.length ? hcTile('dates', 'gift', 'Birthdays', dates.slice(0, HC_MAX).map((x) => `${x.emoji} ${esc(x.label.replace(/’s (birthday|anniversary)$/i, ''))} <span class="muted nw">· ${esc(hc.daysAway(x.days))}</span>`), dates.length - HC_MAX) : '',
    hcTile('holiday', 'party', 'Holidays', hols.slice(0, HC_MAX).map((h) => { const n = daysBetween(t, h.start); return `${esc(h.name)} <span class="muted nw">· ${esc(n > 0 ? hc.daysAway(n) : 'now')}</span>`; }), hols.length - HC_MAX, 'Plan a holiday…'),
    hcTile('fun', 'ticket', 'Fun', picks.slice(0, HC_MAX).map((x) => `${sv.length ? '❤️ ' : ''}${esc(x.name || 'Place')}`), picks.length - HC_MAX, 'Find a day out…'),
  ].filter(Boolean);
  return `<section class="hc-strip" aria-label="Today">
      <div class="hc-top"><div class="hc-hi"><h2>${greeting()}${me() ? ', ' + esc(me().name) : ''} 👋</h2><p><span class="nw">${esc(fmtDate(t, { weekday: 'long', month: 'long', day: 'numeric' }))}</span>${hdate}</p></div>${temp}</div>
      ${zman ? `<div class="hc-row">${zman}</div>` : ''}
    </section>
    ${alert ? `<div class="hc-alert" role="status">${esc(alert)}</div>` : ''}
    ${hcPlanCard()}
    <div class="hc-tiles">${tiles.join('')}</div>`;
}
// Home, Option 1 "HubSpot Crisp" (Esti, Dec 19): Shabbos & Zmanim · Up Next Today · Tasks · Dinner & Walmart · Monthly Budget,
// each a hairline card with a header bar and divider rows. Every card still opens its page (cardAttrs).
function viewHomeCrisp() {
  const t = today(); const t1 = addDays(t, 1); const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
  const toMinS = (x) => { const m = /^(\d{1,2}):(\d{2})/.exec(x || ''); return m ? +m[1] * 60 + +m[2] : -1; };
  const sortEv = (a, b) => (a.allDay ? -1 : toMinS(a.start)) - (b.allDay ? -1 : toMinS(b.start));
  const person = ui.homeWho || 'family';
  const evs = occurrences(store.list('events'), t, t).filter((e) => hearth.eventFor(e, person)).sort(sortEv);
  const ahead = evs.filter((e) => e.allDay || toMinS(e.end || e.start) >= nowMin);
  const evTom = occurrences(store.list('events'), t1, t1).filter((e) => hearth.eventFor(e, person)).sort(sortEv);
  const ne = hc.nextEvent(evs, nowMin);
  const lo = store.list('leftovers').filter((l) => !l.done).map((l) => ({ l, st: x15.leftoverStatus(l, t) }));
  const share = hc.budgetShare(budgetRows(), ui.money);
  const alert = hc.alertsLine({ soon: ne.next && ne.startsIn != null ? { title: ne.next.title, in: ne.startsIn } : null, over: share?.over || [], leftovers: lo.filter((x) => x.st.level === 'bad').map((x) => x.l.name) });
  const cards = [];
  // Shabbos & Zmanim (Kosher on)
  if (kosher()) {
    const sh = ui.shabbos;
    const n = sh && sh.candlesDate ? daysBetween(t, sh.candlesDate) : null;
    const when = n == null ? '' : n <= 0 ? 'Tonight' : n === 1 ? 'Tomorrow' : `In ${n} days`;
    const body = !sh ? '<p class="x-empty">Loading Shabbos times…</p>' : sh.error ? '<p class="x-empty">Couldn’t load Shabbos times right now.</p>'
      : `<div class="x-cols"><div><span class="x-s">Candle Lighting</span><b>${esc(sh.candles || '—')}</b></div>${sh.havdalah ? `<div><span class="x-s">Havdalah</span><b>${esc(sh.havdalah)}</b></div>` : ''}<div class="x-right"><span class="x-s">${esc((sh.location || 'University Heights').split(',')[0])}</span><button type="button" class="x-link" data-act="zmanim-open">Full Zmanim →</button></div></div>`;
    cards.push(xCard(`Shabbos${sh && sh.parsha ? ' · ' + sh.parsha.replace(/^Parashat\s+/, '') : ''}`, body, { right: xBadge(when, 'lav'), attrs: cardAttrs('shabbos', 'Shabbos times. Open all zmanim'), cls: 'tap' }));
  }
  // Up Next Today
  const evRow = (e, d) => tRow(d === t1 ? 'Tomorrow' : e.allDay ? 'All day' : fmtTime(e.start), evColor(e), esc(e.title) + (d === t1 && !e.allDay ? ` <span class="x-muted">· ${esc(fmtTime(e.start))}</span>` : ''), `data-act="edit-event" data-id="${esc(e.id)}" data-on="${esc(e.on)}" title="${esc(whoNames(e))}"`);
  const upRows = ahead.length ? ahead.slice(0, 4).map((e) => evRow(e, t)).join('') + (ahead.length > 4 ? `<a class="x-link x-more" href="#/calendar">+${ahead.length - 4} more →</a>` : '')
    : evTom.length ? `<p class="x-empty">Nothing else today.</p>${evTom.slice(0, 2).map((e) => evRow(e, t1)).join('')}` : '<p class="x-empty">A quiet day. Tap + to add something.</p>';
  cards.push(xCard('Up Next Today', upRows, { right: ahead.length ? xBadge(`${ahead.length} event${ahead.length === 1 ? '' : 's'}`) : '', attrs: cardAttrs('today', 'Up next today. Open the calendar') }));
  const nTop = cards.length;   // Warm Hearth: these stay on top; the rest folds under "today's details"
  // Tasks
  const ks = kids(); const rows = [];
  rows.push(...allChoreRows(t).filter((r) => person === 'family' || r.personId === person || (!r.personId && choreview.hasAssignee(r.c, person))));
  const ordered = hc.choreOrder(rows, ui.hcPinned || new Set());
  const nDone = rows.filter((r) => r.done).length;
  const taskRow = ({ c, k, done, personId = '' }) => { const emo = choreview.choreEmoji(c); const tm = choreview.fmtTime(c.time);
    return `<div class="x-row ${done ? 'done' : ''}">${xCheck(`data-act="toggle-chore" data-from="home" data-id="${esc(c.id)}" data-person="${esc(personId)}" data-day="${t}"`, done, `${c.title}${done ? ', done' : ''}`)}${emo ? `<span class="x-emo" aria-hidden="true">${esc(emo)}</span>` : ''}<span class="x-main"><span class="x-t">${esc(c.title)}</span></span><span class="x-end x-muted">${done ? 'Done' : tm ? `${esc(tm.t)} ${tm.ap}` : esc(k.name)}</span></div>`; };
  cards.push(xCard('Chores', !ks.length ? '<p class="x-empty">Add your kids in Settings to start their chores.</p>' : rows.length ? ordered.slice(0, 5).map(taskRow).join('') + (ordered.length > 5 ? `<a class="x-link x-more" href="#/chores">+${ordered.length - 5} more →</a>` : '') : '<p class="x-empty">No chores today.</p>',
    { right: rows.length ? xBadge(`${nDone} of ${rows.length} done`, 'rose') : '', attrs: cardAttrs('chores', 'Chores. Open Chores') }));
  // Dinner & Walmart
  const mealOn = (d) => { const ms = plannedOn(d); return ms.find((m) => /dinner|supper/i.test(m.label)) || ms[ms.length - 1]; };
  const dinner = mealOn(t); const dk = dinner ? mealKind(mealsOf(dinner.p)) : '';
  const shopK = shopList(); const wmN = shopK === 'grocery' ? 0 : store.list('grocery').filter((g) => !g.done && onList(g, shopK)).length;
  const groceryLeft = store.list('grocery').filter((g) => !g.done && onList(g, 'grocery')).length;
  const listLine = [wmN ? `${clists.listPhrase(shopK, store.list('lists'))}: ${wmN} item${wmN === 1 ? '' : 's'} ready` : '', groceryLeft ? `Grocery: ${groceryLeft} item${groceryLeft === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') || 'Lists are clear';
  cards.push(xCard('Dinner & Lists', `<div class="x-row"><span class="x-main"><span class="x-t">${dinner ? esc(planName(dinner.p)) : 'Nothing planned for dinner yet'}</span><span class="x-s">${esc(listLine)}</span></span><a class="x-link" href="#/lists" data-act="home-open-list">Open →</a></div>`,
    { right: kindBadge(dk), attrs: cardAttrs('meals', 'Dinner and lists. Open Meals') }));
  // Monthly Budget
  const pct = share ? share.pct : null;
  cards.push(xCard('Monthly Budget', pct == null ? `<p class="x-empty">${ui.money ? 'Set a budget to see how the month is going.' : 'Loading your budget…'}</p>`
    : `<div class="x-body pad" style="padding:8px 0 6px">${xBar(pct, pct >= 100 ? 'over' : pct >= 85 ? 'low' : '')}<span class="x-s">${pct >= 100 ? 'Over budget this month' : `${100 - pct}% left · ${daysLeftInMonth()} days to go`}</span></div>`,
    { right: pct == null ? '' : xBadge(`${pct}% used`, pct >= 100 ? 'rose' : 'good'), attrs: cardAttrs('money', 'Monthly budget. Open Money') }));
  // Coming up: next holiday + birthdays (only when there is one)
  const hols = upcomingHolidays().slice(0, 2);
  const dates = (() => { try { return x15.upcomingDates(dateItems().filter((x) => !x.heb), t, 2); } catch { return []; } })();
  if (hols.length || dates.length) cards.push(xCard('Coming Up', hols.map((h) => { const n = daysBetween(t, h.start); return `<a class="x-row" href="#/holidays"><span class="x-main"><span class="x-t">${esc(h.name)}</span><span class="x-s">${esc(holidayWhen(h))}</span></span><span class="x-end x-muted">${esc(n > 0 ? hc.daysAway(n) : 'now')}</span></a>`; }).join('')
    + dates.map((x) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(x.emoji)} ${esc(x.label)}</span></span><span class="x-end x-muted">${esc(hc.daysAway(x.days))}</span></div>`).join(''), { attrs: cardAttrs('holiday', 'Coming up. Open Holidays') }));
  // Warm Hearth: a greeting, what's next, then one big tile per section (a picture, one word, one short line).
  const toBuy = groceryLeft + wmN;
  const tileSub = { calendar: ahead.length ? `${ahead.length} left today` : 'Nothing left today', lists: toBuy ? `${toBuy} to buy` : 'All clear', meals: dinner ? planName(dinner.p) : 'Plan dinner',
    chores: rows.length ? `${nDone} of ${rows.length} done` : 'None today', money: pct == null ? 'Budget' : `${pct}% used`, holidays: hols[0] ? hols[0].name : 'Plan ahead', fun: 'Ideas nearby', sitter: 'Info to share' };
  const nLists = clists.listTabs(store.list('lists')).filter((x) => !x.add).length; const left = rows.length - nDone;
  const subs = { calendar: ahead.length ? `${ahead.length} event${ahead.length === 1 ? '' : 's'} today` : 'Nothing left today', chores: !rows.length ? 'None today' : left ? `${left} left today` : 'All done today', grocery: groceryLeft ? `${groceryLeft} item${groceryLeft === 1 ? '' : 's'} to buy` : 'All clear', meals: dinner ? 'Dinner planned' : 'Plan dinner', lists: `${nLists} active lists`, rewards: 'See your stars' };
  const tiles = hearth.HOME_SHORTCUTS.map(([key, label, ic, target]) => `<a class="wh-tile ${key === 'rewards' ? 'reward-tile' : ''}" href="#/${target}" data-act="home-shortcut" data-v="${key}"><span class="wh-ic" aria-hidden="true">${icon(ic, 38)}</span><b>${label}</b><span class="wh-sub">${esc(subs[key])}</span></a>`).join('');
  const people = `<div class="home-people" role="group" aria-label="Today for">${[FAMILY, ...members()].map((m) => `<button type="button" data-act="home-who" data-v="${esc(m.id)}" aria-pressed="${person === m.id}"><span class="person-initial" aria-hidden="true">${personSymbol(m)}</span><span>${esc(m.name)}</span></button>`).join('')}</div>`;
  const dueTasks = rows.filter((x) => !x.done && choreview.cleanTime(x.c.time)).map((x) => { return { min: toMinS(choreview.cleanTime(x.c.time)), html: tRow(fmtTime(choreview.cleanTime(x.c.time)), 'var(--terra)', esc(x.c.title), `href="#/chores" title="${esc(x.k.name)}"`, 'a') }; });
  const dayRows = [...ahead.map((e) => ({ min: e.allDay ? -1 : toMinS(e.start), html: evRow(e, t) })), ...dueTasks].sort((a, b) => a.min - b.min);
  const open = localStorage.getItem(HOME_MORE_KEY) === '1';
  const quotes = [
    "Small steps make calm homes.",
    "One clear day at a time.",
    "The little things add up.",
    "Together is better.",
    "A quiet plan, a peaceful home.",
    "Start with what matters most.",
    "Family first, always.",
  ];
  const dayQuote = quotes[new Date().getDate() % quotes.length];
  const todayCard = `<section class="x-card hearth-today"><header class="x-head"><h2>${icon('leaf', 22)} Today</h2></header><div class="x-body">${dayRows.length ? dayRows.map((x) => x.html).join('') : upRows}</div></section>`;
  return `<div class="x-wrap wh-home"><div class="home-welcome">${people}<section class="wh-hello"><h1>${greeting()},</h1><p>${esc(dayQuote)}</p><span class="home-date">${esc(fmtDate(t, { weekday: 'long', month: 'long', day: 'numeric' }))}</span></section></div>
    ${alert ? `<div class="x-alert" role="status">${esc(alert)}</div>` : ''}${todayCard}
    <nav class="wh-tiles" aria-label="Daily essentials">${tiles}</nav>
    <div class="wh-rest">${cards.filter((_, i) => i !== nTop - 1).join('')}${hcPlanCard()}${leftoversCard(true)}${datesCard()}</div></div>`;
}
// Simple view (Warm Hearth): for kids and anyone who wants less on screen. One person, a few very large cards:
// today, chores (tap to check), stars, dinner. "Show everything" brings the full Home back. Saved per device.
function viewHomeSimple(id) {
  const t = today(); const who = id === 'family' ? null : member(id); const kid = !!who && who.role === 'kid';
  const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
  const toMinS = (x) => { const m = /^(\d{1,2}):(\d{2})/.exec(x || ''); return m ? +m[1] * 60 + +m[2] : -1; };
  const evs = occurrences(store.list('events'), t, t).filter((e) => hearth.eventFor(e, id)).sort((a, b) => (a.allDay ? -1 : toMinS(a.start)) - (b.allDay ? -1 : toMinS(b.start)))
    .filter((e) => e.allDay || toMinS(e.end || e.start) >= nowMin);
  const chip = (m) => `<button type="button" class="sv-who${id === m.id ? ' on' : ''}" data-act="simple-who" data-v="${esc(m.id)}" aria-pressed="${id === m.id}"><span class="avatar" style="background:${m.color}">${avatarSymbol(m)}</span><span>${esc(m.name)}</span></button>`;
  const rows = allChoreRows(t).filter((r) => !who || r.personId === who.id || (!r.personId && choreview.hasAssignee(r.c, who.id)));
  const choreRow = ({ c, k, done, personId = '' }) => { const emo = choreview.choreEmoji(c);
    return `<button type="button" class="sv-chore${done ? ' done' : ''}" data-act="toggle-chore" data-from="home" data-id="${esc(c.id)}" data-person="${esc(personId)}" data-day="${t}" aria-pressed="${done}"><span class="sv-box" aria-hidden="true">${done ? icon('check', 22) : ''}</span><span class="sv-ct">${emo ? esc(emo) + ' ' : ''}${esc(c.title)}</span>${kid ? '' : `<span class="sv-by">${esc(k.name)}</span>`}</button>`; };
  const ms = plannedOn(t); const dinner = ms.find((m) => /dinner|supper/i.test(m.label)) || ms[ms.length - 1];
  const toBuy = store.list('grocery').filter((g) => !g.done).length;
  return `<div class="sv">
    <section class="sv-hello"><h2>Hi${who ? ' ' + esc(who.name) : ', everyone'}</h2></section>
    <div class="sv-people" role="group" aria-label="Who is this?">${[FAMILY, ...members()].map(chip).join('')}</div>
    <a class="sv-card plain" href="#/calendar"><h3>Today</h3>${evs.length ? evs.slice(0, 4).map((e) => `<span class="sv-line"><b>${e.allDay ? 'All day' : esc(fmtTime(e.start))}</b><span>${esc(e.title)}</span></span>`).join('') : '<span class="sv-line">Nothing else today.</span>'}</a>
    ${kid || (!who && kids().length) ? `<section class="sv-card"><h3>${kid ? 'My chores' : 'Today’s chores'}</h3>${rows.length ? rows.map(choreRow).join('') : '<span class="sv-line">No chores today.</span>'}</section>` : ''}
    ${kid ? `<a class="sv-card terra sv-row" href="#/chores"><span class="sv-emo" aria-hidden="true">⭐</span><span><h3>My stars</h3><span class="sv-big">${starsOf(who.id)}</span></span></a>` : ''}
    <a class="sv-card sv-row" href="#/meals"><span class="sv-emo" aria-hidden="true">🍽️</span><span><h3>What’s for dinner</h3><span class="sv-big">${dinner ? esc(planName(dinner.p)) : 'Not planned yet'}</span></span></a>
    ${kid ? '' : `<a class="sv-card plain sv-row" href="#/lists"><span class="sv-emo" aria-hidden="true">🛒</span><span><h3>Shopping</h3><span class="sv-big">${toBuy ? `${toBuy} to buy` : 'All clear'}</span></span></a>`}
    ${bdMayUse() ? `<a class="sv-card plain sv-row" href="#/brain"><span class="sv-emo" aria-hidden="true">🎤</span><span><h3>Brain Dump</h3><span class="sv-big">${kid ? 'Ask about my chores' : 'Talk or type'}</span></span></a>` : ''}
    <button type="button" class="wh-more" data-act="simple-off">Show everything</button></div>`;
}
function viewHome() {
  const sv = simpleWho(); if (sv) return viewHomeSimple(sv);   // Simple view, when this device has it on
  if (!ui.homeLegacy) return viewHomeCrisp();   // Clean UI: Option 1 (HubSpot Crisp) is the Home page
  if (compactHome()) return viewHomeCompact();
  const t = today();
  const evs = occurrences(store.list('events'), t, t);
  const tomorrow = occurrences(store.list('events'), addDays(t, 1), addDays(t, 1));
  const jl = jewishOn(jewishRange(t, addDays(t, 40)), t).filter((i) => i.category === 'holiday' || i.category === 'roshchodesh');
  const sh = ui.shabbos;
  const days = [...Array(7)].map((_, i) => addDays(t, i));
  const mealDays = days.map((d) => [d, plannedOn(d)]).filter(([, l]) => l.length);
  const ks = kids();
  const snap = ui.money;
  const groceryLeft = store.list('grocery').filter((g) => !g.done && onList(g, 'grocery')).length;
  const todosLeft = store.list('todos').filter((g) => !g.done && !g.listId);
  const upcoming = upcomingHolidays().slice(0, 1);
  const mp = morningPrefs();
  const morningCard = mp.on && new Date().getHours() < 14 ? `<section class="card morning-card" ${cardAttrs('morning')}><h2><span class="h-ic">${icon('sparkles', 20)}</span>Today at a glance</h2><p class="small" style="margin:0">${esc(morningText())}</p></section>` : '';
  return `${morningCard}
  <section class="hello"><h2>${greeting()}${me() ? ', ' + esc(me().name) : ''} 👋</h2>
    <p>${evs.length ? `${evs.length} thing${evs.length > 1 ? 's' : ''} on today` : 'Nothing on the calendar today'}${groceryLeft ? ` · ${groceryLeft} on the grocery list` : ''}</p></section>
  <div class="grid dash">
    <section class="card today-card" aria-labelledby="h-today" ${cardAttrs('today')}>
      <h2 id="h-today"><span class="h-ic">${icon('calendar', 20)}</span>Today</h2>
      <div class="ev-list">${jl.map(jRow).join('')}${evs.map((o) => eventRow(o)).join('') || (jl.length ? '' : '<p class="empty">A quiet day. Tap + to add something.</p>')}</div>
      ${tomorrow.length ? `<p class="small muted ev-sub">Tomorrow</p><div class="ev-list">${tomorrow.slice(0, 3).map((o) => eventRow(o)).join('')}</div>` : ''}
    </section>
    ${leftoversCard(true)}
    ${datesCard()}
    ${kosher() ? `<section class="card shabbos-card" aria-labelledby="h-shab" ${cardAttrs('shabbos')}>
      <h2 id="h-shab"><span class="h-ic">${icon('sparkles', 20)}</span>Shabbos</h2>
      ${!sh ? '<p class="muted">Loading times…</p>' : sh.error ? '<p class="muted">Couldn’t load Shabbos times right now.</p>' : `
        <div class="muted small">Candle lighting${sh.candlesDate ? ' · ' + esc(fmtDate(sh.candlesDate, { weekday: 'long', month: 'short', day: 'numeric' })) : ''}</div>
        <div class="big">${esc(sh.candles || '—')}</div>
        <div class="row wrap" style="margin-top:10px;gap:14px">
          ${sh.havdalah ? `<div><div class="muted small">Havdalah</div><b>${esc(sh.havdalah)}</b></div>` : ''}
          ${sh.parsha ? `<div><div class="muted small">Parsha</div><b>${esc(sh.parsha.replace('Parashat ', ''))}</b></div>` : ''}
        </div>
        <p class="small muted" style="margin:10px 0 0">${esc(sh.location || 'University Heights 44118')}</p>`}
    </section>` : ''}
    ${upcoming.length ? upcoming.map((h) => `<section class="card hol-mini" ${cardAttrs('holiday', h.name + '. Open Holidays')}><h2><span class="h-ic">${icon('party', 20)}</span>${esc(h.name)}</h2><p class="small muted" style="margin:0">${esc(holidayWhen(h))}${(() => { const n = store.list('mealPlan').filter((x) => x.holidayId === h.id && !x.deleted).length; return n ? ` · ${n} meal${n > 1 ? 's' : ''} planned` : ''; })()}</p></section>`).join('') : ''}
    <section class="card" aria-labelledby="h-money" ${cardAttrs('money')}>
      <h2 id="h-money"><span class="h-ic">${icon('wallet', 20)}</span>Money</h2>
      ${moneyMini(snap)}
    </section>
    <section class="card span2 chores-mini" aria-labelledby="h-chores" ${cardAttrs('chores')}>
      <h2 id="h-chores"><span class="h-ic">${icon('star', 20)}</span>Today's chores</h2>
      ${ks.length ? `<div class="kid-minis">${ks.map((k) => kidChoresMini(k, t)).join('')}</div>` : '<p class="empty">Add your kids in Settings to start a chore chart.</p>'}
    </section>
    <section class="card" aria-labelledby="h-meals" ${cardAttrs('meals')}>
      <h2 id="h-meals"><span class="h-ic">${icon('utensils', 20)}</span>This week's meals</h2>
      ${mealDays.length ? `<div class="meals-mini">${mealDays.map(([d, list]) => `<div class="mm-day ${d === t ? 'today' : ''}"><span class="d">${d === t ? 'Today' : DOW[dow(d)]}</span><div class="mm-list">${list.map(({ label, p }) => `<div class="mm-row"><span class="mm-slot">${esc(label)}${p.time ? ' · ' + esc(fmtTime(p.time)) : ''}</span><span class="mm-names">${esc(planName(p))}</span></div>`).join('')}</div></div>`).join('')}</div>` : '<p class="empty">Nothing planned this week yet.</p>'}
    </section>
    ${todosLeft.length ? `<section class="card" aria-labelledby="h-todo" ${cardAttrs('todos')}><h2 id="h-todo"><span class="h-ic">${icon('list', 20)}</span>To-dos</h2><ul class="items todo-list">${todosLeft.slice(0, 5).map(todoRow).join('')}</ul></section>` : ''}
  </div>`;
}
// Home: a compact row per kid (progress + stars) with tap-to-toggle chore chips.
function kidChoresMini(k, day) {
  const cs = choresFor(k.id, day); const done = cs.filter((c) => choreDone(c.id, day, k.id)).length;
  const pct = cs.length ? Math.round((done / cs.length) * 100) : 0;
  return `<div class="kid-mini" style="--kid:${k.color}">
    <div class="km-head"><span class="avatar sm" style="background:${k.color}">${avatarSymbol(k)}</span>
      <div class="km-meta"><b>${esc(k.name)}</b><div class="km-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${cs.length}" aria-valuenow="${done}" aria-label="${esc(k.name)}: ${done} of ${cs.length} done"><span style="width:${pct}%"></span></div></div>
      <span class="km-count">${done}/${cs.length}</span><span class="stars sm">⭐ ${starsOf(k.id)}</span></div>
    ${cs.length ? `<div class="km-chips">${cs.map((c) => { const d = choreDone(c.id, day, k.id); return `<button class="chore-chip ${d ? 'done' : ''}" data-act="toggle-chore" data-id="${c.id}" data-person="${esc(k.id)}" data-day="${day}" aria-pressed="${!!d}"><span class="emo" aria-hidden="true">${esc(c.emoji || '⭐')}</span><span class="t">${esc(c.title)}</span>${streakHtml(c)}<span class="v">${d ? '✓' : '+' + (c.stars || 1)}</span></button>`; }).join('')}</div>` : '<p class="small muted" style="margin:6px 0 0">No chores today.</p>'}
  </div>`;
}
function moneyMini(snap) {
  if (!snap) return `<p class="empty">${ui.moneyErr ? esc(ui.moneyErr) : 'Loading…'}</p>`;
  const low = ynab.lowCategories(snap).slice(0, 3);
  return `${snap.live ? '' : '<span class="pill" style="background:var(--gold-soft)">Demo data</span>'}
    <div class="grid two" style="margin-top:8px;gap:10px">
      <div class="stat"><span class="muted small">Ready to assign</span><span class="n">${money(snap.readyToAssign)}</span></div>
      <div class="stat"><span class="muted small">Spent this month</span><span class="n">${money(-snap.activity)}</span></div>
    </div>
    ${low.length ? `<div class="grid" style="gap:6px;margin-top:12px">${low.map((c) => `<div class="alert ${c.level}"><span>${c.level === 'over' ? '🔴' : '🟠'}</span><span style="flex:1"><b>${esc(c.name)}</b> <span class="small muted">${c.level === 'over' ? 'overspent' : 'running low'}</span></span><span class="amt ${c.available < 0 ? 'neg' : ''}">${money(c.available)}</span></div>`).join('')}</div>` : '<p class="small muted">All categories look healthy.</p>'}`;
}

// ---------------------------------------------------------------- chores
function kidChores(k, day, compact = false) {
  const cs = choresFor(k.id, day);
  return `<div class="card kid-card" style="--kid:${k.color};box-shadow:none;border:1px solid var(--line)">
    <div class="row" style="margin-bottom:10px"><span class="avatar" style="background:${k.color}">${avatarSymbol(k)}</span><b style="flex:1;font-size:1.1rem">${esc(k.name)}</b><span class="stars">⭐ ${starsOf(k.id)}</span></div>
    <div class="grid" style="gap:8px">${cs.map((c) => { const d = choreDone(c.id, day, k.id); return `<button class="chore-btn ${d ? 'done' : ''}" data-act="toggle-chore" data-id="${c.id}" data-person="${esc(k.id)}" data-day="${day}" aria-pressed="${!!d}"><span class="emo" aria-hidden="true">${esc(c.emoji || '⭐')}</span><span class="t">${esc(c.title)}</span><span class="v">${d ? '✓' : '+' + (c.stars || 1) + '★'}</span></button>`; }).join('') || `<p class="empty">No chores today${compact ? '' : ' — tap + to add one'}.</p>`}</div>
  </div>`;
}
// Household tools stay inside the original screens and encrypted document.
const EXPORT_FONT = '/__l5e/assets-v1/f1b02a44-4961-4e96-926e-f54cf75a81b5/DejaVuSans.ttf';
const localDatetime = ms => { const d=new Date(ms); return `${iso(d)}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; };
const kindChips = (attr, selected='') => kosher() ? `<div class="chips">${[['','All'],['meat','Meat'],['dairy','Dairy'],['pareve','Pareve']].map(([k,l])=>`<button type="button" class="pill ${selected===k?'sel':''}" ${attr}="${k}" ${(attr==='data-lib-kind' || attr==='data-recipe-shelf-kind')?`data-act="recipe-kind" data-kind="${k}"`:''}>${l}</button>`).join('')}</div>` : '';
function completeTodo(t) { if(!t)return; const next=!t.done && hh.nextTodo(t,today()); store.upsert('todos',{...t,done:!t.done}); if(next && !store.get('todos',next.id))store.upsert('todos',next); }
const listTools = id => `<span class="list-tools">${route() === 'lists' && ui.listOpen ? '' : `<button type="button" class="icon-btn" data-act="share-list" data-id="${esc(id)}" aria-label="Share/Export ${esc(exportName(id))}" title="Share/Export">${icon('share',22)}</button>`}<button type="button" class="btn small ghost" data-act="save-template" data-id="${esc(id)}">Save as template</button></span>`;
function listRows(id) { return id==='todos' ? store.list('todos').filter(mainTodo) : id.startsWith('hol:') ? store.list('todos').filter(t=>t.listId===id) : store.list('grocery').filter(g=>onList(g,id)); }
function exportName(id) { return id==='todos'?'To-dos':id==='grocery'?'Groceries':id.startsWith('hol:')?(store.list('holidays').find(h=>hol.holListId(h.id)===id)?.name || 'Holiday preparation'):clists.listName(id,store.list('lists')) || 'List'; }
function shareExport(ids, template=null) {
  let blob=null, preparing=0; const getLists=include => template ? [exports.snapshot(template.name,template.items,true)] : ids.map(id=>exports.snapshot(exportName(id),listRows(id).map(r=>({...r,assignee:member(r.who)?.name || ''})),include));
  const d=sheet(`<h2>Share/Export</h2><p class="small muted">Send a snapshot, not a live link.</p>${template?'':'<label class="check"><input type="checkbox" name="include">Include completed items</label>'}<button type="button" class="btn" data-share-text>Share as text</button><button type="button" class="btn" data-copy-text>Copy text</button><button type="button" class="btn primary" data-pdf>Share or save PDF</button><p role="status" data-export-status></p><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>Close</button></div>`,()=>{});
  const lists=()=>getLists(!!d.querySelector('[name=include]')?.checked);
  d.querySelector('[data-share-text]').onclick=()=>{ const text=exports.textExport(lists()); if(navigator.share) navigator.share({text,title:'Home Base lists'}).catch(e=>{if(e.name!=='AbortError')toast('Use Copy text instead');}); else navigator.clipboard.writeText(text).then(()=>toast('Copied')).catch(()=>toast('Use Copy text')); };
  d.querySelector('[data-copy-text]').onclick=()=>navigator.clipboard.writeText(exports.textExport(lists())).then(()=>toast('Copied')).catch(()=>{ const ta=document.createElement('textarea');ta.value=exports.textExport(lists());d.querySelector('form').append(ta);ta.select();toast('Select and copy the text'); });
  const pdfButton=d.querySelector('[data-pdf]'), status=d.querySelector('[data-export-status]');
  const prepare=async()=>{ const own=++preparing; blob=null; pdfButton.disabled=true; pdfButton.textContent='Share or save PDF'; status.textContent='Preparing PDF…'; try { const next=await exports.pdfExport(lists(),EXPORT_FONT); if(own!==preparing)return; blob=next; pdfButton.disabled=false; status.textContent=''; }catch(e){ if(own!==preparing)return; pdfButton.disabled=false; pdfButton.textContent='Try PDF again'; status.textContent=e.message; } };
  pdfButton.onclick=()=>{ if(blob)exports.deliver(blob,'Home Base lists.pdf'); else prepare(); };
  d.querySelector('[name=include]')?.addEventListener('change',prepare);
  prepare();
}
function templatesCard() { const ts=tpl.allTemplates(store.doc.templates);return `<section class="templates-section" aria-label="Templates"><h2>Templates</h2>${ts.map(t=>`<div class="list-row template-row"><button type="button" class="template-open" data-act="edit-template" data-id="${esc(t.id)}" aria-label="Open ${esc(t.name)} template"><span class="lr-ic" aria-hidden="true">${icon(t.pantry?'basket':'clipboard',30)}</span><span class="lr-t"><b>${esc(t.name)}</b></span></button><button type="button" class="btn small" data-act="use-template" data-id="${esc(t.id)}">Use template ${icon('chevron',18)}</button></div>`).join('')}<button type="button" class="btn primary" data-act="new-template">New template</button></section>`; }
function templateSheet(t) { const isNew=!t; const d=sheet(`<h2>${isNew?'New template':'Edit template'}</h2><label class="field">Template name <input name="name" value="${esc(t?.name||'')}" required maxlength="24"></label><label class="field">Items (one per line) <textarea name="items" rows="9">${esc(t?.items.map(i=>i.name).join('\n')||'')}</textarea></label>${t?`<div class="template-actions"><button type="button" class="btn primary" data-template-use>Use template</button>${t.pantry?'<button type="button" class="btn" data-template-check>Run check</button>':''}<button type="button" class="icon-btn" data-template-export aria-label="Share/Export template">${icon('share',22)}</button></div>`:''}<div class="sheet-actions">${t?'<button class="btn danger" value="delete" formnovalidate>Delete template</button>':''}<button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save template</button></div>`,(f,act)=>{if(act==='delete'){if(!confirm(`Delete “${t.name}” template? Existing copies stay.`))return false;store.remove('templates',t.id);return;} const names=String(f.get('items')||'').split('\n').map(name=>name.trim()).filter(Boolean);const items=names.map(name=>({...t?.items.find(i=>i.name===name),name})); const result=isNew?tpl.makeTemplate(f.get('name'),store.doc.templates,items,uid()):{template:{...t,name:String(f.get('name')).trim(),items,starter:false}}; if(result.error){toast(result.error);return false;}store.upsert('templates',result.template);});d.querySelector('[data-template-use]')?.addEventListener('click',()=>{d.close();useTemplateSheet(t.id);});d.querySelector('[data-template-check]')?.addEventListener('click',()=>{d.close();pantrySheet(t.id);});d.querySelector('[data-template-export]')?.addEventListener('click',()=>{d.close();shareExport([],t);}); }
function saveTemplateSheet(id) { sheet(`<h2>Save as template</h2><label class="field">Template name <input name="name" value="${esc(exportName(id))}" required maxlength="24"></label><p class="small muted">Saves the items, not their ticks or dates.</p><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save template</button></div>`,f=>{const result=tpl.makeTemplate(f.get('name'),store.doc.templates,listRows(id),uid());if(result.error){toast(result.error);return false;}store.upsert('templates',result.template);}); }
function copyTemplate(t,name) { const r=clists.makeList(name,store.list('lists'),uid());if(r.error){toast(r.error);return null;}store.upsert('lists',r.list);for(const i of tpl.copyItems(t,r.list.id,uid))store.upsert('grocery',i);return r.list; }
function useTemplateSheet(id) { const t=tpl.allTemplates(store.doc.templates).find(t=>t.id===id);if(!t)return;sheet(`<h2>Use ${esc(t.name)}</h2><label class="field">New list name <input name="name" value="${esc(t.name)}" maxlength="24" required></label><p class="small muted">Your original template stays unchanged.</p><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Create copy</button></div>`,f=>{const l=copyTemplate(t,f.get('name'));if(!l)return false;openListPage(l.id);}); }
function pantryPref() { return store.get('notificationPrefs','pantry:'+push.deviceId()) || {}; }
function pantrySheet(id='tpl-pantry') {const t=tpl.allTemplates(store.doc.templates).find(t=>t.id===id);if(!t)return;const pref=pantryPref();const d=sheet(`<h2>${esc(t.name)} check</h2><p class="small muted">Tick what you need. Your template stays unchanged.</p>${t.items.map((i,n)=>`<label class="check item"><input type="checkbox" name="needed" value="${n}">${esc(i.name)}</label>`).join('')}<details><summary>Weekly nudge</summary><label class="check"><input type="checkbox" name="nudge" ${pref.on?'checked':''}>Remind me weekly on this device</label><label class="field">Day <select name="nudgeDay">${DOW_LONG.map((day,n)=>`<option value="${n}" ${Number(pref.day??4)===n?'selected':''}>${day}</option>`).join('')}</select></label><label class="field">Time <input type="time" name="nudgeTime" value="${esc(pref.time||'10:00')}"></label></details><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save" data-needed-label>Add 0 to Groceries</button></div>`,f=>{addGrocery(f.getAll('needed').map(n=>t.items[Number(n)].name),'','grocery');store.upsert('notificationPrefs',{id:'pantry:'+push.deviceId(),on:!!f.get('nudge'),day:Number(f.get('nudgeDay')),time:String(f.get('nudgeTime')||'10:00')});if(f.get('nudge'))enablePush(true);toast('Pantry check saved');});d.addEventListener('change',()=>d.querySelector('[data-needed-label]').textContent=`Add ${d.querySelectorAll('[name=needed]:checked').length} to Groceries`); }

function viewLists() {
  if(location.hash.includes('pantry=1')){history.replaceState(null,'','#/lists');setTimeout(()=>pantrySheet(),0);}
  const lrows = store.list('lists');
  const tab = clists.resolveTab(ui.listTab, lrows);
  const custom = clists.customLists(lrows).find((l) => l.id === tab);
  // Board 19: Lists is a short page of rows (picture, name, what is open), To-dos last, then New list, which opens
  // "Create a new list" right below it. A row opens that list as its own page; the top bar's Back returns here.
  const all = store.list('grocery');
  const tabs = clists.listTabs(lrows).filter((t) => !t.add);
  if (!ui.listOpen || tab !== ui.listTab) {
    ui.listOpen = false;
    const rowOf = (t) => {
      let sub = '', ic = 'clipboard';
      if (t.k === 'todos') { const td = store.list('todos').filter((x) => !x.done && (!x.listId || !x.listId.startsWith('hol:'))); const due = td.filter((x) => x.due && x.due <= today()).length; sub = due ? `${due} due` : `${td.length} open`; ic = 'check-circle'; }
      else { const open = all.filter((g) => !g.done && onList(g, t.k)); const fr = open.filter((g) => glist.sourcesOf(g).length).length; sub = `${open.length} open${fr ? ` · ${fr} from recipes` : ''}`; if (!t.custom || shopstores.storeOf((lrows.find((l) => l.id === t.k) || {}).store)) ic = 'basket'; }
      const selected = !!ui.listMulti?.has(t.k);
      return `<button type="button" class="list-row${ui.exportMode ? ' selecting' : ''}" data-act="${ui.exportMode ? 'export-select' : 'list-tab'}" data-id="${esc(t.k)}" data-v="${esc(t.k)}" ${ui.exportMode ? `role="checkbox" aria-checked="${selected}" aria-label="Select ${esc(listName(t.label))} for sharing"` : t.custom ? 'data-custom="1"' : ''}><span class="lr-ic" aria-hidden="true">${ui.exportMode ? `<span class="list-select-circle${selected ? ' selected' : ''}">${selected ? icon('check',20) : ''}</span>` : icon(ic, 30)}</span><span class="lr-t"><b>${esc(listName(t.label))}</b><small>${esc(sub)}</small></span>${ui.exportMode ? '' : icon('chevron', 18)}</button>`;
    };
    const ordered = [...tabs.filter((t) => t.k === 'todos'), ...tabs.filter((t) => t.k !== 'todos')];
    const create = ui.newList ? `<form class="new-list-card" data-form="new-list"><h2>Create a new list</h2>
      <label class="nl-name" for="nl-name">Name</label><input type="text" id="nl-name" name="name" maxlength="${clists.NAME_MAX}" placeholder="e.g. Weekend supplies" autocomplete="off" enterkeyhint="done" required>
      ${storePicker(ui.newListStore || '')}<button class="btn primary page-action" type="submit">Save list</button></form>` : '';
    return `<div class="x-wrap lists-hub" role="group" aria-label="Lists">${ordered.map(rowOf).join('')}<button type="button" class="btn primary page-action" data-act="new-list" aria-expanded="${!!ui.newList}">${icon('plus', 20)} New list</button>${create}${templatesCard()}</div>`;
  }
  return `<div class="x-wrap list-detail">${custom ? viewGrocery(custom.id) : tab === 'grocery' ? viewGrocery() : viewTodos()}</div>`;
}
// Tasks (was Chores). Esti, Nov 9: each kid's day as one timeline (routines + chores, a small AM/PM by each time),
// "Anytime today" for tasks with no time, reward rings at the bottom; Everyone = the family timeline with kid badges;
// a Kid mode button = one big step at a time. Emoji before the name only when one was chosen (Nov 8 rule).
const stepKey = (day) => 'homebase.steps.' + day;
// Routine steps ticked today are part of the family's synced data (collection stepTicks, one row per
// tick), so a routine started on one device shows the same on every device. They used to live only
// in this browser; those are carried over once (migrateStepTicks).
function doneSteps(day) { return choreview.ticksOn(store.list('stepTicks'), day); }
function saveSteps(day, set) { const ch = choreview.tickChanges(doneSteps(day), set, day); for (const id of ch.add) store.upsert('stepTicks', { id }); for (const id of ch.remove) store.remove('stepTicks', id); }
function migrateStepTicks() {
  const t = today();
  try { const old = JSON.parse(localStorage.getItem(stepKey(t)) || 'null'); if (Array.isArray(old)) { const ds = doneSteps(t); for (const k of old) ds.add(String(k)); saveSteps(t, ds); localStorage.removeItem(stepKey(t)); } } catch {}
  const kept = choreview.pruneTicks(store.doc.stepTicks || [], t); if (kept.length !== (store.doc.stepTicks || []).length) store.doc.stepTicks = kept;
}
function timeHtml(v) { const f = choreview.fmtTime(v); return f ? `<span class="tl-time">${esc(f.t)}<small>${f.ap}</small></span>` : ''; }
// Tasks, Option 1 top + Option 3 body (Esti, Dec 19): people pills, a dark progress box, then By Person | By Schedule |
// Done with clean person-grouped cards. Emoji only when one was chosen (choreview.choreEmoji): no default star, no gap.
// Keep the owner visible without repeating names in every subtitle.
function chorePersonIcons(c, k) {
  const shared = choreview.completionMode(c) === 'any' && choreview.assigneesOf(c).length > 1;
  const people = shared ? choreview.assigneesOf(c).map((id) => member(id)).filter(Boolean) : [k];
  const label = people.map((m) => m.name).join(', ') || 'Everyone';
  return `<span class="chore-people${shared ? ' shared' : ''}" role="group" aria-label="${esc(shared ? 'Up for grabs: ' : 'Assigned to: ')}${esc(label)}" title="${esc(label)}">${people.slice(0, 3).map((m) => `<span class="avatar chore-person" role="img" aria-label="${esc(m.name)}" style="background:${esc(m.color || 'var(--family)')}">${m.id ? avatarSymbol(m) : icon('everyone', 22)}</span>`).join('')}${people.length > 3 ? `<span class="avatar chore-person chore-person-more" aria-hidden="true">+${people.length - 3}</span>` : ''}</span>`;
}
function xTaskRow({ c, k, done, personId = '' }, t, showWho) {
  const emo = choreview.choreEmoji(c); const st = choreview.stepsOf(c); const ds = doneSteps(t); const tm = choreview.fmtTime(c.time);
  const isOn = (n) => done || ds.has(choreview.stepKey(c, personId, n)); const open = st.length > 0 && !!ui.choreOpen?.has(c.id);
  const late = c.freq === 'once' && c.date < t && !done;
  const whoText = choreview.completionMode(c) === 'any' && choreview.assigneesOf(c).length > 1 ? 'Up for grabs' : '';
  const sub = [done ? 'Done' : late ? `Overdue · ${esc(fmtTodoDate(c.date))}` : tm ? `${esc(tm.t)} ${tm.ap}` : 'Anytime', c.freq === 'once' && !late ? 'One-time' : '', showWho ? whoText : '', st.length ? `${st.filter((_, n) => isOn(n)).length} of ${st.length} sub-chores` : ''].filter(Boolean).join(' · ');
  // Sub-chores open inside the row (Dec 27): tick them one by one, or tick the chore itself to finish them all.
  const steps = open ? `<div class="sub-chores" role="group" aria-label="Sub-chores of ${esc(c.title)}">${st.map((x, n) => `<div class="x-row routine-step sub-chore ${isOn(n) ? 'done' : ''}">${xCheck(`data-act="routine-step" data-id="${esc(c.id)}" data-person="${esc(personId)}" data-step="${n}"${done ? ' disabled' : ''}`, isOn(n), `${x.title}${isOn(n) ? ', done' : ''}`)}<span class="x-main"><span class="x-t">${x.emoji ? esc(x.emoji) + ' ' : ''}${esc(x.title)}</span></span></div>`).join('')}</div>` : '';
  return `<div class="x-row task-row ${done ? 'done' : ''}" style="--who:${k.color}">${xCheck(`data-act="toggle-chore" data-id="${esc(c.id)}" data-person="${esc(personId)}" data-day="${t}"`, done, `${c.title}${done ? ', done' : ''}`)}${emo ? `<span class="x-emo" aria-hidden="true">${esc(emo)}</span>` : ''}<span class="x-main"><span class="x-t">${esc(c.title)}</span><span class="x-s">${sub}${streakHtml(c)}</span></span>${st.length ? `<button type="button" class="ch-edit sub-toggle${open ? ' open' : ''}" data-act="chore-open" data-id="${esc(c.id)}" aria-expanded="${open}" aria-label="${open ? 'Hide' : 'Show'} sub-chores of ${esc(c.title)}">${icon('chevron', 18)}</button>` : ''}${chorePersonIcons(c, k)}<button type="button" class="ch-edit" data-act="edit-chore" data-id="${esc(c.id)}" aria-label="Edit ${esc(c.title)}">${icon('chevron', 18)}</button></div>${steps}`;
}
function chorePeriodBar(t) {
  const period = ui.chorePeriod === 'week' ? 'week' : 'day';
  const day = ui.choreDay || t;
  const week = ui.choreWeek || startOfWeek(t);
  const label = period === 'day'
    ? fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric' })
    : `${fmtDate(week, { month: 'short', day: 'numeric' })} – ${fmtDate(addDays(week, 6), { month: 'short', day: 'numeric' })}`;
  return `<div class="chore-period"><div class="chore-period-tabs">${xSeg('chore-period', period, [['day', 'Day'], ['week', 'Week']], 'View chores by')}</div><div class="chore-period-nav"><button type="button" data-act="chore-move" data-v="-1" aria-label="${period === 'day' ? 'Previous day' : 'Previous week'}">${icon('chevron-left', 18)}</button><button type="button" class="chore-period-current" data-act="chore-today" aria-label="${period === 'day' ? 'Go to today' : 'Go to this week'}">${esc(label)}</button><button type="button" data-act="chore-move" data-v="1" aria-label="${period === 'day' ? 'Next day' : 'Next week'}">${icon('chevron', 18)}</button></div></div>`;
}

function routineCard({ c, k, done, personId = '' }, t, many) {
  const ds = doneSteps(t); const st = choreview.stepsOf(c); const isOn = (i) => done || ds.has(choreview.stepKey(c, personId, i)); const n = st.filter((_, i) => isOn(i)).length; const emo = choreview.choreEmoji(c);
  return `<section class="x-card routine-card"><button type="button" class="routine-head" data-act="edit-chore" data-id="${esc(c.id)}" aria-label="Edit ${esc(c.title)}"><span class="routine-ic" aria-hidden="true">${emo ? esc(emo) : icon('leaf', 26)}</span><span class="x-main"><span class="x-t">${esc(c.title)}</span><span class="x-s">${n} of ${st.length} completed${choreview.completionMode(c) === 'any' && choreview.assigneesOf(c).length > 1 ? ' · Up for grabs' : ''}</span></span>${chorePersonIcons(c, k)}${icon('chevron', 18)}</button>
    ${st.map((x, i) => `<div class="x-row routine-step ${isOn(i) ? 'done' : ''}">${xCheck(`data-act="routine-step" data-id="${esc(c.id)}" data-person="${esc(personId)}" data-step="${i}"${done ? ' disabled' : ''}`, isOn(i), `${x.title}${isOn(i) ? ', done' : ''}`)}<span class="x-main"><span class="x-t">${x.emoji ? esc(x.emoji) + ' ' : ''}${esc(x.title)}</span></span></div>`).join('')}
    <button type="button" class="routine-all" data-act="toggle-chore" data-id="${esc(c.id)}" data-person="${esc(personId)}" data-day="${t}">${done ? 'Undo routine' : 'Mark whole routine done'}</button></section>`;
}

function choreCompletedControl() {
  return `<div class="chore-filter-wrap"><button type="button" class="icon-btn chore-filter-button${ui.choreShowCompleted ? ' active' : ''}" data-act="chore-filter-open" aria-label="Chore filters" aria-expanded="${ui.choreFiltersOpen}" aria-controls="chore-filter-options">${icon('filter', 20)}</button>${ui.choreFiltersOpen ? `<div id="chore-filter-options" class="chore-filter-options" role="group" aria-label="Chore filter options"><label><input type="checkbox" data-act="chore-show-completed" ${ui.choreShowCompleted ? 'checked' : ''}> Show completed</label></div>` : ''}</div>`;
}
function tasksBento(ks, shown, all, sel, t) {
  const nDone = all.filter((r) => r.done).length; const pct = all.length ? Math.round((nDone / all.length) * 100) : 0;
  const pills = whoRow('Whose chores', 'chore-kid', 'v', [{ id: '', name: 'Everyone' }, ...ks], (m) => sel === m.id);
  const dayLabel = t === today() ? 'Today' : fmtDate(t, { weekday: 'long', month: 'short', day: 'numeric' });
  const hero = `<section class="today-progress"><span class="tp-ic" aria-hidden="true">${icon('leaf', 28)}</span><div><h2>${esc(dayLabel)}</h2><p>${nDone} of ${all.length} done</p>${xBar(pct)}</div></section>`;
  const sec = ui.taskSection === 'routines' ? 'routines' : 'tasks';
  const seg = xSeg('task-section', sec, [['tasks', 'Chores'], ['routines', 'Routines']], 'Chores view');
  const byTime = (rows) => { const { timed, anytime } = choreview.splitDay(rows); return [...timed, ...anytime]; };
  const many = !sel && shown.length > 1;
  const view = ui.taskView === 'schedule' ? 'schedule' : 'person';
  const order = (rows) => (many && view === 'person' ? shown.flatMap((k) => byTime(rows.filter((r) => r.k.id === k.id))) : byTime(rows));
  // The board's plain list: grouping is one small choice above it instead of a second row of tabs.
  const sort = many && sec === 'tasks' ? `<div class="task-sort"><button type="button" data-act="task-view" data-v="${view === 'person' ? 'schedule' : 'person'}" aria-label="Sorted ${view === 'person' ? 'by person' : 'by time'}. Change">${view === 'person' ? 'By person' : 'By time'} ${icon('chevron', 14)}</button></div>` : '';
  let list = '';
  if (sec === 'tasks') {
    const rows = order(choreview.visibleChoreRows(all, sec, ui.choreShowCompleted));
    list = `<section class="x-card task-list">${rows.map((r) => xTaskRow(r, t, many)).join('') || `<p class="x-empty">${nDone ? (t === today() ? 'All done for today 🎉' : 'All done for this day 🎉') : (t === today() ? 'No chores today.' : 'No chores on this day.')}</p>`}</section>`;
  } else if (sec === 'routines') {
    const rows = order(choreview.visibleChoreRows(all, sec, ui.choreShowCompleted));
    list = rows.map((r) => routineCard(r, t, many)).join('')
      || '<section class="x-card task-list"><p class="x-empty">No routines today. A routine is a chore with sub-chores.</p></section>';
  }
  return `${pills}${chorePeriodBar(t)}${hero}<div class="chore-view-toolbar">${seg}${choreCompletedControl()}</div>${sort}${list}`;
}
function choreWeekBento(ks, shown, sel, t) {
  const week = ui.choreWeek || startOfWeek(t);
  const days = wplan.weekDays(week);
  const sec = ui.taskSection === 'routines' ? 'routines' : 'tasks';
  const many = !sel && shown.length > 1;
  const view = ui.taskView === 'schedule' ? 'schedule' : 'person';
  const byTime = (rows) => { const { timed, anytime } = choreview.splitDay(rows); return [...timed, ...anytime]; };
  const order = (rows) => (many && view === 'person' ? shown.flatMap((k) => byTime(rows.filter((r) => r.k.id === k.id))) : byTime(rows));
  const allDays = days.map((day) => ({ day, rows: allChoreRows(day).filter((r) => !sel || r.personId === sel || (!r.personId && choreview.hasAssignee(r.c, sel))) }));
  const flat = allDays.flatMap((x) => x.rows);
  const nDone = flat.filter((r) => r.done).length; const pct = flat.length ? Math.round((nDone / flat.length) * 100) : 0;
  const pills = whoRow('Whose chores', 'chore-kid', 'v', [{ id: '', name: 'Everyone' }, ...ks], (m) => sel === m.id);
  const hero = `<section class="today-progress"><span class="tp-ic" aria-hidden="true">${icon('leaf', 28)}</span><div><h2>This week</h2><p>${nDone} of ${flat.length} done</p>${xBar(pct)}</div></section>`;
  const seg = xSeg('task-section', sec, [['tasks', 'Chores'], ['routines', 'Routines']], 'Chores view');
  const body = allDays.map(({ day, rows }) => {
    const visible = order(choreview.visibleChoreRows(rows, sec, ui.choreShowCompleted));
    const title = day === t ? 'Today' : fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric' });
    const empty = sec === 'routines' ? 'No routines.' : 'No chores.';
    const content = visible.length
      ? sec === 'routines' ? visible.map((r) => routineCard(r, day, many)).join('') : `<section class="x-card task-list">${visible.map((r) => xTaskRow(r, day, many)).join('')}</section>`
      : `<section class="x-card task-list"><p class="x-empty">${empty}</p></section>`;
    return `<section class="chore-week-day"><h3>${esc(title)}</h3>${content}</section>`;
  }).join('');
  return `${pills}${chorePeriodBar(t)}${hero}<div class="chore-view-toolbar">${seg}${choreCompletedControl()}</div><div class="chore-week-list">${body}</div>`;
}

function viewChores() {
  const t = today();
  const ks = members(); const kk = kids();
  if (!ks.length) return '<div class="card"><p class="empty">Add your family in Settings to start their chores.</p></div>';
  const rewards = store.list('rewards').sort((a, b) => a.cost - b.cost);
  const sel = choreview.pickKid(ui.choreKid, ks.map((k) => k.id));
  const profileKid = choreview.kidModeProfile(simpleWho(), ks);
  if (profileKid) return viewKidMode(profileKid, t);
  const shown = sel ? ks.filter((k) => k.id === sel) : [...ks, EVERYONE];
  const day = ui.choreDay || t;
  const all = allChoreRows(day).filter((r) => !sel || r.personId === sel || (!r.personId && choreview.hasAssignee(r.c, sel)));
  const others = ui.chorePeriod === 'week' ? '' : choresNotToday(sel, day);
  const isRw = ui.taskSection === 'rewards';
  const kidShown = sel && isKid(sel) ? kk.filter((k) => k.id === sel) : kk;
  if (isRw) {
    // Board 12: a star tile per child (tap one to see only theirs), then one card per reward.
    const starTiles = `<div class="star-tiles" role="group" aria-label="Whose rewards">${kk.map((k) => `<button type="button" class="star-tile" data-act="chore-kid" data-v="${sel === k.id ? '' : esc(k.id)}" aria-pressed="${sel === k.id}"><span class="person-initial" aria-hidden="true">${personSymbol(k)}</span><b>${esc(k.name)}</b><span>${icon('star', 20)} ${starsOf(k.id)} star${starsOf(k.id) === 1 ? '' : 's'}</span></button>`).join('')}</div>`;
    return `<div class="x-wrap pg-rewards">${starTiles}${rewardsCard(kidShown, rewards)}<a class="section-link" href="#/chores" data-act="task-section" data-v="tasks">${icon('broom', 20)} Chores and routines ${icon('chevron', 18)}</a></div>`;
  }
  const routines = ui.taskSection === 'routines';
  const body = ui.chorePeriod === 'week' ? choreWeekBento(ks, shown, sel, t) : tasksBento(ks, shown, all, sel, day);
  return `<div class="x-wrap pg-chores">${body}
    <button type="button" class="btn primary page-action" data-act="new-chore">${icon('plus', 20)} ${routines ? 'Add routine' : 'Add chore'}</button>
    ${others ? `<section class="card ch-list"><div class="ch-other" style="margin:0">${others}</div></section>` : ''}
    <a class="section-link" href="#/chores" data-act="task-section" data-v="rewards">${icon('star', 20)} See rewards and stars ${icon('chevron', 18)}</a></div>`;
}
// Kid mode: full screen, one step at a time, big picture, "I did it!".
function viewKidMode(k, t) {
  const ds = doneSteps(t);
  const rows = choresFor(k.id, t).map((c) => ({ c, personId: k.id, done: !!choreDone(c.id, t, k.id) }));
  const skip = ui.kidSkip || new Set();
  const q0 = choreview.kidQueue(rows, ds);
  const q = q0.filter((s) => !skip.has(s.key)).concat(q0.filter((s) => skip.has(s.key)));
  const s = q[0];
  const total = rows.reduce((n, r) => n + Math.max(1, choreview.stepsOf(r.c).length), 0);
  const left = q0.length;
  const dots = Array.from({ length: Math.min(total, 12) }, (_, i) => `<span class="${i < total - left ? 'on' : ''}"></span>`).join('');
  return `<section class="kid-mode" style="--who:${k.color}">
    <div class="km-top"><button type="button" class="km-exit" data-act="kid-exit" aria-label="Exit kid mode">${icon('x', 22)}</button><b>${esc(k.name)}</b><span class="km-stars">⭐ ${starsOf(k.id)}</span></div>
    <div class="km-dots" aria-hidden="true">${dots}</div>
    ${s ? `<div class="km-card">
        <div class="km-emo" aria-hidden="true">${esc(s.emoji || '⭐')}</div>
        <div class="km-title">${esc(s.title)}</div>
        <div class="km-sub">${s.of ? `${esc(s.routine)} · step ${s.n} of ${s.of}` : `${left} left today`}</div>
      </div>
      <button type="button" class="km-did" data-act="kid-did" data-id="${esc(s.choreId)}" data-person="${esc(s.personId || '')}" data-step="${s.step}">I did it!</button>
      ${q.length > 1 ? `<button type="button" class="km-skip" data-act="kid-skip" data-id="${esc(s.choreId)}" data-person="${esc(s.personId || '')}" data-step="${s.step}">Skip for now</button>` : ''}`
    : `<div class="km-card"><div class="km-emo" aria-hidden="true">🎉</div><div class="km-title">All done!</div><div class="km-sub">Great job, ${esc(k.name)}!</div></div>
      <button type="button" class="km-did" data-act="kid-exit">Done</button>`}
  </section>`;
}
// Rewards in the Chores look (Esti, Nov 8): plain rows, emoji + name + cost, a button per kid on the right,
// redeemed rewards fold into "Redeemed (N)", slim "Add a reward" pill.
function rewardsCard(ks, rewards) {
  const log = store.list('starLog').filter((s) => s.stars < 0).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const open = !!ui.redeemedOpen;
  // Pick B (Esti, Nov 8): an initial bubble per kid the reward is for, with a ring that fills as stars are earned.
  const row = (r) => {
    const forKids = choreview.rewardKids(r, ks.map((k) => k.id)).map((id) => ks.find((k) => k.id === id));
    const one = forKids.length === 1;
    return `<section class="x-card reward-card">
      <button type="button" class="reward-main" data-act="edit-reward" data-id="${r.id}" aria-label="Edit ${esc(r.title)}"><span class="reward-ic" aria-hidden="true">${r.emoji ? esc(r.emoji) : icon('star', 26)}</span><span class="x-main"><span class="x-t">${esc(r.title)}</span><span class="x-s">${r.cost} star${r.cost === 1 ? '' : 's'}</span></span></button>
      <div class="reward-kids">${forKids.map((k) => { const have = starsOf(k.id); const pct = choreview.ringPct(have, r.cost); const ok = pct >= 100;
        return ok ? `<button type="button" class="reward-redeem" data-act="redeem" data-id="${r.id}" data-kid="${k.id}" aria-label="${esc(k.name)} can get ${esc(r.title)}">${one ? 'Redeem' : `Redeem · ${esc(k.name)}`}</button>`
          : `<button type="button" class="reward-progress" data-act="redeem" data-id="${r.id}" data-kid="${k.id}" aria-label="${esc(k.name)} needs ${r.cost - have} more stars"><span>${one ? '' : esc(k.name) + ' · '}${r.cost - have} more star${r.cost - have === 1 ? '' : 's'} to go</span>${xBar(pct)}</button>`; }).join('')}</div>
    </section>`;
  };
  const red = (s) => { const k = member(s.kidId); return `<li class="ch-row done" style="--who:${k?.color || 'var(--muted)'}"><span class="rw-tt" style="flex:1;min-width:0"><span class="ch-name">${esc(s.note || 'Reward')}</span><span class="rw-cost">${esc(k?.name || '')} · ${-s.stars} stars · ${esc(fmtDate(s.date, { month: 'short', day: 'numeric' }))}</span></span><button type="button" class="rw-undo" data-act="undo-redeem" data-id="${s.id}" title="Give the stars back">Undo</button></li>`; };
  return `${rewards.length ? rewards.map(row).join('') : '<section class="x-card task-list"><p class="x-empty">Add a reward the kids can save stars for.</p></section>'}
    <button type="button" class="btn primary page-action" data-act="new-reward">${icon('plus', 20)} Add reward</button>
    ${log.length ? `<section class="x-card redeemed-card"><button type="button" class="g-done-toggle" data-act="redeemed-open" aria-expanded="${open}">${icon('clock', 20)}<span>Redeemed history (${log.length})</span><span class="g-chev ${open ? 'up' : ''}" aria-hidden="true">${icon('chevron', 18)}</span></button>
      ${open ? `<ul class="g-items">${log.map(red).join('')}</ul>` : ''}</section>` : ''}`;
}
function choresNotToday(sel, t) {
  // Everything not on today: repeating chores for other days and one-time chores still ahead. A finished one-time chore is gone.
  const others = store.list('chores').filter((c) => (!sel || choreview.hasAssignee(c, sel)) && !choreOnDay(c, t) && !(c.freq === 'once' && c.date < t));
  if (!others.length) return '';
  return `<p class="small muted" style="margin:12px 0 6px">Coming up and other days</p><div class="row wrap" style="gap:6px">${others.map((c) => `<button class="pill" style="border:0;cursor:pointer;background:var(--surface-3)" data-act="edit-chore" data-id="${c.id}">${choreview.choreEmoji(c) ? esc(choreview.choreEmoji(c)) + ' ' : ''}${esc(c.title)} · ${esc(choreWhen(c))}</button>`).join('')}</div>`;
}

const onList = (g, list) => (g.list || 'grocery') === list;
// list: 'grocery', or the id of one of her custom lists (same screen, its own items and usuals).
function viewGrocery(list = 'grocery') {
  const own = list !== 'grocery';
  const integration = shopstores.storeOf(store.get('lists', list)?.store);
  const items = store.list('grocery').filter((g) => onList(g, list));
  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  const byAisleOn = list === 'grocery' || localStorage.getItem('homebase.grocery.byAisle') !== 'off'; // groceries always by aisle
  // 🪄 Organize: once a list has been organized, its open items show under their saved categories, Other last.
  const organized = org.isOrganized(items);
  const byAisle = organized ? org.sections(open) : byAisleOn ? AISLES.map((a) => [a, open.filter((i) => (i.aisle || guessAisle(i.name)) === a)]).filter(([, l]) => l.length) : (open.length ? [['', open.slice().sort((a, b) => (a.orderAt || a.updatedAt || 0) - (b.orderAt || b.updatedAt || 0))]] : []);
  const usuals = x15.topUsuals(store.list('usuals').filter((u) => u.list === list), open.map((i) => i.name));
  const inId = own ? `g-new-${list}` : 'g-new';
  const doneOpen = !!(ui.groceryDoneOpen && ui.groceryDoneOpen[list]);
  // Board 19 (Groceries): add pill with a round +, Usuals with 🪄 Organize beside it, aisle sections with square
  // checks, a "Done (N)" bar, and the store note. Board 22 (her own lists): Add button, 🪄 Organize, round checks with
  // a quantity, the store card and Start shopping. Same data and actions for both.
  const row = own ? walmartRow : groceryRow;
  const optBtn = organizeBtn(`grocery:${list}`) + listTools(list);
  const usualChips = usuals.length ? `<div class="chips scroll g-usuals" aria-label="Usuals">${usuals.map((u) => `<button type="button" class="pill" data-act="usual-add" data-id="${esc(u.id)}">${icon('plus', 14)} ${esc(u.name)}</button>`).join('')}</div>` : '';
  const openHtml = byAisle.map(([a, l]) => `<div class="g-aisle">${a ? `<h3>${esc(a)}</h3>` : ''}<ul class="g-items">${l.map(row).join('')}</ul></div>`).join('') || (done.length ? '<p class="empty">All done.</p>' : '<p class="empty">The list is empty. Add items here, or tap “Add to list” on a meal.</p>');
  const doneHtml = done.length ? `<div class="g-done"><button type="button" class="g-done-toggle" data-act="grocery-done" data-list="${esc(list)}" aria-expanded="${doneOpen}"><span>Done (${done.length})</span><span class="g-chev ${doneOpen ? 'up' : ''}" aria-hidden="true">${icon('chevron', 18)}</span></button>
      ${doneOpen ? `<ul class="g-items g-done-list">${done.map(row).join('')}</ul><button type="button" class="g-clear" data-act="clear-grocery" data-list="${esc(list)}">Clear done items</button>` : ''}</div>` : '';
  if (!own) return `<div class="g-list lst gro-page">
    <form class="g-add add-pill" data-form="grocery" data-list="grocery"><label class="sr" for="g-new">Add grocery item</label><span class="add-plus" aria-hidden="true">${icon('plus', 20)}</span><input id="g-new" class="list-add-in" type="text" placeholder="Add an item" autocomplete="off" enterkeyhint="done"><button class="add-go" type="submit" aria-label="Add">${icon('plus', 20)}</button></form>
    <div class="sec-head"><h2>${usuals.length ? 'Usuals' : ''}</h2>${optBtn}</div>${usualChips}
    <div class="g-open">${openHtml}</div>${doneHtml}
    <button type="button" class="shop-info" data-act="new-store-list">${icon('cart', 28)}<span><b>Shopping at a store?</b><small>Make a list with a store. It uses the ZIP code in Settings and opens each item in a separate shopping tab.</small></span></button>
  </div>`;
  const sv = integration ? storeShoppingState(list, integration).view : { show: false };
  return `<div class="g-list lst shop-page custom-food-list">
    ${shopProgress(sv)}
    <form class="shop-add" data-form="grocery" data-list="${esc(list)}"><label class="sr" for="${esc(inId)}">Add ${esc(clists.listName(list, store.list('lists')))} item</label><input id="${esc(inId)}" class="list-add-in" type="text" placeholder="Add an item" autocomplete="off" enterkeyhint="done"><button class="btn shop-add-btn" type="submit">Add</button></form>
    <div class="sec-head"><span></span>${optBtn}</div>${usualChips}
    <div class="shop-card g-open">${openHtml}</div>${doneHtml}
    <div class="custom-store-card"><span class="custom-store-caption">Store for this list</span><button type="button" class="custom-store-choice" data-act="list-more" data-id="${esc(list)}" aria-label="Change store integration">${integration ? `<span class="store-logo store-logo-${esc(integration.id)}" aria-hidden="true">${shopstores.storeIcon(integration.id)}</span><span>${esc(integration.name)}</span>` : `${icon('basket', 26)}<span>Choose a store</span>`}${icon('chevron', 18)}</button></div>
    ${integration ? shopActions(sv, { name: integration.name, start: 'store-next', next: 'store-next', restart: 'store-restart', stop: 'store-stop', attrs: `data-list="${esc(list)}"`, tone: 'terra', startHelp: integration.manualSearch ? 'Opens Shipt in a separate tab. Search for the current item there.' : 'Opens each item in a separate tab.' }) : ''}
  </div>`;
}
function aisleSheet(g) {
  const cur = g.aisle || guessAisle(g.name);
  sheet(`<h2>Aisle for “${esc(g.name)}”</h2><div class="grid" style="gap:6px">${AISLES.map((a) => `<button class="item aisle-pick ${a === cur ? 'sel' : ''}" value="${esc(a)}">${esc(a)}${a === cur ? ` <span class="spacer"></span>${icon('check', 18)}` : ''}</button>`).join('')}</div>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button></div>`,
    (f, action) => { if (action && action !== 'save' && AISLES.includes(action)) { store.upsert('grocery', { ...g, aisle: action }); toast(`Moved to ${action}`); } });
}
// Tap an item: rename it, change its aisle, move it to another list, open its recipe, or remove it.
function groceryItemSheet(g) {
  // Board 22 "Edit item": Cancel / Save on top, then Item name, Aisle, Move to list, the recipe it came from,
  // Save changes and Remove item.
  const lrows = store.list('lists');
  const here = g.list || 'grocery';
  const lists = clists.foodLists(lrows);
  const meals = store.list('meals');
  const recipes = glist.sourcesOf(g).map((s) => meals.find((m) => (m.name || '').trim().toLowerCase() === s.name.trim().toLowerCase())).filter(Boolean);
  const aisle = g.aisle || guessAisle(g.name);
  sheet(`<label class="field" for="g-edit-name">Item name <input id="g-edit-name" name="name" type="text" value="${esc(g.name)}" autocomplete="off"></label>
    <label class="field">Aisle (optional) <select name="aisle">${AISLES.map((a) => `<option value="${esc(a)}" ${a === aisle ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
    <label class="field">Move to list <select name="list">${lists.map(([k, n]) => `<option value="${esc(k)}" ${k === here ? 'selected' : ''}>${esc(listName(n))}</option>`).join('')}</select></label>
    ${recipes.length ? `<div class="field-block"><span>Recipe source</span><div class="g-sheet-list">${recipes.map((m) => `<button class="item g-sheet-row" value="recipe:${esc(m.id)}" formnovalidate><span class="t"><b>${esc(m.name)}</b><span>Open recipe</span></span>${icon('chevron', 18)}</button>`).join('')}</div></div>` : ''}
    <div class="sheet-stack"><button class="btn primary" value="save">Save changes</button><button class="btn remove" value="del" formnovalidate>Remove item</button></div>`,
    (f, action) => {
      const cur = store.get('grocery', g.id) || g;
      if (action === 'del') { deleteGrocery(g.id); return; }
      if (action.startsWith('recipe:')) { const m = store.get('meals', action.slice(7)); if (m) setTimeout(() => recipeViewSheet(m), 60); return; }
      const name = String(f.get('name') || '').trim(); const a = String(f.get('aisle') || ''); const k = String(f.get('list') || here);
      const next = { ...cur }; let changed = false;
      if (name && name !== cur.name) { next.name = name; changed = true; }
      if (AISLES.includes(a) && a !== (cur.aisle || guessAisle(cur.name))) { next.aisle = a; changed = true; }
      const moved = lists.some(([x]) => x === k) && k !== (cur.list || 'grocery');
      if (moved) { next.list = k; changed = true; }
      if (changed) store.upsert('grocery', next);
      if (moved) toast(`Moved to ${listName(clists.listName(k, lrows))}`);
    }, 'Edit item');
}
// ---- 🪄 Organize (js/organize.js). One tap sends the open items' names to the assistant, saves the category it
// returns on each item (`group`, synced like any field) and shows Undo. Dates, people and done never change.
const ORG_ERR = {
  sync: 'Organize works once family sync is on. Turn it on in Settings, then try again.',
  credits: 'Organize is out of AI credits right now. Nothing was changed.',
  busy: 'Organize is busy. Give it a moment and try again.',
  offline: 'I couldn’t reach Organize. Check the internet and try again.',
};
const organizeBtn = (scope) => { const busy = ui.organizing === scope; return `<button type="button" class="list-opt org-btn" data-act="organize" data-scope="${esc(scope)}" ${busy ? 'disabled aria-busy="true"' : ''}><span aria-hidden="true">🪄</span><span>${busy ? 'Organizing…' : 'Organize'}</span></button>`; };
const mainTodo = (x) => !x.listId || !x.listId.startsWith('hol:') || !store.get('holidays', x.listId.slice(4));
// A scope names one list: "grocery:<list key>", "todos:" (the main to-dos) or "todos:<holiday list id>".
function orgScope(scope) {
  const at = scope.indexOf(':'); const coll = scope.slice(0, at); const key = scope.slice(at + 1);
  if (coll === 'grocery') return { coll, kind: 'shopping', items: store.list('grocery').filter((g) => onList(g, key)) };
  const all = store.list('todos');
  return { coll: 'todos', kind: 'todos', items: key ? all.filter((x) => x.listId === key) : all.filter(mainTodo) };
}
function setGroups(coll, groupOf) {
  const stamp = Date.now(); let n = 0;
  for (const it of store.doc[coll] || []) {
    if (it.deleted || !(it.id in groupOf)) continue;
    const g = groupOf[it.id] || '';
    if ((it.group || '') === g) continue;
    if (g) it.group = g; else delete it.group;
    it.updatedAt = stamp; n++;
  }
  if (n) store.changed();
  return n;
}
function organizeConsent(scope) {
  if (bdViewer().role === 'child') { toast('Ask a parent to turn on Organize on this device.'); return; }
  sheet(`<h2>Before you organize</h2>
    <p>Organize uses AI to group this list. Home Base sends only <b>the names of the items on this list</b> to <b>OpenAI’s AI models</b>, through Lovable’s AI service. Nothing is kept on the server.</p>
    <p class="small muted">This is the same permission Brain Dump uses. You can withdraw it any time in Settings. <a href="/privacy" target="_blank" rel="noopener">Read the privacy policy</a></p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Not now</button><button class="btn bd-agree" value="save">Agree and organize</button></div>`,
    () => { try { localStorage.setItem(BD_CONSENT_KEY, String(Date.now())); } catch {} organizeList(scope); });
}
async function organizeList(scope) {
  if (ui.organizing) return;
  const first = orgScope(scope);
  if (!org.canOrganize(first.items)) { toast('Nothing to organize yet. Add a few items first.'); return; }
  if (session?.mode !== 'cloud' || !session.vaultId) { toast(ORG_ERR.sync); return; }
  if (!bdConsent()) { organizeConsent(scope); return; }
  if (navigator.onLine === false) { toast(ORG_ERR.offline); return; }
  ui.organizing = scope; rerender();
  let res; let data = null;
  try {
    res = await fetch('/api/organize', { method: 'POST', headers: { 'content-type': 'application/json', 'x-homebase-vault': session.vaultId }, body: JSON.stringify({ kind: first.kind, items: org.payload(first.items) }) });
    data = await res.json();
  } catch { ui.organizing = ''; rerender(); toast(ORG_ERR.offline); return; }
  ui.organizing = '';
  if (!res.ok || !data || !data.ok) { rerender(); toast(ORG_ERR[data && data.error] || 'Organize couldn’t sort this list just now. Nothing was changed.'); return; }
  // The list may have changed while waiting: categorize what is open now (anything new goes to Other).
  const now = orgScope(scope).items;
  const prev = org.snapshot(now);
  if (!setGroups(first.coll, org.cleanGroups(data, now))) { rerender(); toast('Already organized.'); return; }
  undoStack.push({ kind: 'organize', coll: first.coll, prev, label: 'List organized' });
  showUndoBar();
}
function groceryRow(i) {
  const amt = i.amounts && i.amounts.length ? glist.amountText(i.amounts) : '';
  const src = glist.sourcesOf(i);
  // Swipe left to delete (js/swipe.js): the rose Delete sits behind the row and shows as it slides.
  return `<li class="g-swipe" data-id="${esc(i.id)}"><button type="button" class="swipe-back" tabindex="-1" aria-label="Delete ${esc(i.name)}">Delete</button><div class="g-row swipe-front ${i.done ? 'done' : ''}"><button type="button" class="g-tick" data-act="toggle-grocery" data-id="${i.id}" role="checkbox" aria-checked="${!!i.done}" aria-label="${esc(i.name)}">${icon('check', 16)}</button><button type="button" class="g-main" data-act="grocery-item" data-id="${i.id}" aria-label="Edit ${esc(i.name)}"><span class="g-name">${esc(i.name)}</span>${src.length ? `<span class="g-for">for: ${esc(glist.sourcesText(src))}</span>` : ''}</button>${amt ? `<span class="g-qty">${esc(amt)}</span>` : ''}${src.length ? '<span class="g-badge">Recipe</span>' : ''}${!i.done && backlog.canSchedule(i.list, store.get('lists', i.list)) ? `<button type="button" class="g-sched" data-act="item-schedule" data-id="${i.id}" aria-label="Schedule ${esc(i.name)}" title="Schedule">${icon('calendar', 18)}</button>` : ''}<span class="g-go" aria-hidden="true">${icon('chevron', 16)}</span></div></li>`;
}
// ---- Delete with Undo (swipe, or Remove in the item sheet). The item is deleted from the store at once
// (a normal tombstone, so every device sees it), and Undo puts the exact copy back with a newer time, so
// the restore wins over the delete on every device, also after a sync in between.
const undoStack = new sw.UndoStack(5);
let undoTimer = null;
// Delete anything with an Undo: the snapshot remembers its collection, so the same bar puts it back.
function deleteWithUndo(coll, id) {
  const arr = store.doc[coll] || [];
  const idx = arr.findIndex((x) => x.id === id && !x.deleted);
  if (idx < 0) return;
  undoStack.push({ ...sw.snapshotItem(arr[idx], idx), coll });
  store.remove(coll, id);
  showUndoBar();
}
const deleteGrocery = (id) => deleteWithUndo('grocery', id);
function undoGrocery() {
  const snap = undoStack.pop();
  hideUndoBar();
  if (!snap) return;
  if (snap.kind === 'organize') { setGroups(snap.coll, Object.fromEntries(snap.prev.map((x) => [x.id, x.group]))); return; }
  if (snap.kind === 'moved') store.remove('chores', snap.choreId);   // Undo a move to Chores: the chore goes, the item comes back
  const coll = snap.coll || 'grocery';
  sw.restoreInto(store.doc[coll] || (store.doc[coll] = []), snap);
  store.changed();
}
function showUndoBar() {
  const snap = undoStack.latest(); if (!snap) return;
  let b = document.getElementById('undo-bar');
  if (!b) {
    b = document.createElement('div'); b.id = 'undo-bar'; b.setAttribute('role', 'status');
    b.innerHTML = '<span class="undo-t"></span><span class="undo-dot" aria-hidden="true">·</span><button type="button" class="undo-btn">Undo</button>';
    b.querySelector('.undo-btn').addEventListener('click', (e) => { e.stopPropagation(); undoGrocery(); });
    document.body.appendChild(b);
  }
  b.querySelector('.undo-t').textContent = snap.label || sw.undoLabel(snap.item.name || 'item');
  document.getElementById('toast')?.classList.remove('show');
  b.classList.add('show');
  clearTimeout(undoTimer); undoTimer = setTimeout(() => { undoStack.clear(); hideUndoBar(); }, sw.UNDO_MS);
}
function hideUndoBar() { clearTimeout(undoTimer); document.getElementById('undo-bar')?.classList.remove('show'); }
sw.attachSwipe(document, { rowSel: '.g-list .g-swipe', onDelete: (id) => deleteGrocery(id) });
// Esti, Dec 22: the same left-swipe-to-trash everywhere a row can be deleted.
sw.attachSwipe(document, { rowSel: '.todo-list .g-swipe', onDelete: (id) => deleteWithUndo('todos', id) });
sw.attachSwipe(document, { rowSel: '.cal-swipe', onDelete: (id) => deleteWithUndo('events', id) });
sw.attachSwipe(document, { rowSel: '.lo-swipe', onDelete: (id) => deleteWithUndo('leftovers', id) });
sw.attachSwipe(document, { rowSel: '.rc-swipe', onDelete: (id) => deleteWithUndo('meals', id) });
const PERSON_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" class="svg-ic"><circle cx="12" cy="8" r="4.2"/><path d="M3.8 21c.6-4.4 4-7 8.2-7s7.6 2.6 8.2 7z"/></svg>';
const CAL_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" class="svg-ic"><path d="M7 2.5v3M17 2.5v3" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><rect x="3" y="4.5" width="18" height="16.5" rx="3.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 9.5h18" stroke="currentColor" stroke-width="2"/><rect x="7" y="13" width="3.4" height="3.4" rx=".8"/></svg>';
const todoDraft = (list) => (ui.todoDraft ||= {})[list || 'main'] ||= { who: '', due: '' };
// The assignee button in the add-to-do pill shows the person's own avatar, so it reads as them at a glance.
const whoAvatar = (id) => { const m = member(id); return m ? `<span class="person-initial who-mini" style="background:${m.color};color:var(--on-color)">${personSymbol(m)}</span>` : PERSON_ICON; };
const dueLabel = fmtTodoDate;
function whoChip(id, act, attrs) { const m = member(id); return m ? `<button type="button" class="chip-sm who" data-act="${act}" ${attrs} style="--c:${m.color}"><span class="dot"></span>${esc(m.name)}</button>` : ''; }
function todoForm(list) {
  const d = todoDraft(list); const key = list || 'main';
  return `<form class="todo-add" data-form="todo" data-list="${esc(list || '')}">
      <div class="todo-input add-pill"><span class="add-plus" aria-hidden="true">${icon('plus', 20)}</span><label class="sr" for="t-new-${esc(key)}">New to-do</label><input id="t-new-${esc(key)}" class="t-new" type="text" placeholder="Add to the backlog" autocomplete="off" enterkeyhint="done" data-list="${esc(list || '')}" value="${esc(d.text || '')}">
        <button type="button" class="ic-btn ${d.who ? 'on' : ''}" data-act="todo-who" data-list="${esc(key)}" aria-label="Assign to someone" title="Assign">${whoAvatar(d.who)}</button>
        <span class="ic-btn date-pick ${d.due ? 'on' : ''}" title="Schedule on a date">${CAL_ICON}<input type="date" class="date-overlay" data-act="todo-due" data-list="${esc(key)}" value="${esc(d.due)}" aria-label="Schedule on a date"></span>
        <button class="add-go" type="submit" aria-label="Add">${icon('plus', 20)}</button></div>
      ${d.who || d.due ? `<div class="chips-row">${d.who ? `${whoChip(d.who, 'todo-who', `data-list="${esc(key)}"`)}` : ''}${d.due ? `<button type="button" class="chip-sm" data-act="todo-due-clear" data-list="${esc(key)}">${icon('calendar', 14)} ${esc(dueLabel(d.due))} <span aria-hidden="true">${icon('x', 12)}</span><span class="sr">Clear date</span></button>` : ''}</div>` : ''}
    </form>`;
}
const sortTodos = (items) => items.sort((a, b) => (a.done - b.done) || ((a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : (a.updatedAt || 0) - (b.updatedAt || 0)));
function viewTodos() {
  // Board 19 (To-dos): add pill, then Today, Later, each holiday's preparation, and a "Done (N)" bar.
  const t = today(); const all = store.list('todos');
  const hols = store.list('holidays').sort((a, b) => (a.start || '') < (b.start || '') ? -1 : 1);
  const main = sortTodos(all.filter((x) => !x.done && mainTodo(x)));
  const done = sortTodos(all.filter((x) => x.done));
  const sec = (title, items) => (items.length ? `<section class="todo-sec"><h2>${esc(title)}</h2><ul class="todo-list">${items.map(todoRow).join('')}</ul></section>` : '');
  const doneOpen = !!ui.todoDoneOpen;
  // 🪄 Organize: an organized list shows its categories (Other last) in place of Today and Later; the due badge stays on each row.
  const mainHtml = org.isOrganized(main) ? org.sections(main).map(([g, l]) => sec(g, l)).join('') : sec(`Backlog (${main.length})`, main);
  const holBody = (items) => (!items.length ? '<ul class="todo-list"><p class="empty">No to-dos for this holiday yet.</p></ul>' : org.isOrganized(items) ? org.sections(items).map(([g, l]) => `<h3 class="todo-group">${esc(g)}</h3><ul class="todo-list">${l.map(todoRow).join('')}</ul>`).join('') : `<ul class="todo-list">${items.map(todoRow).join('')}</ul>`);
  return `<div class="lst todo-page">${todoForm('')}
    <div class="sec-head"><span></span>${organizeBtn('todos:')}${listTools('todos')}</div>
    ${mainHtml}${main.length ? '' : '<p class="empty">Your backlog is clear.</p>'}
    ${hols.length ? '<hr class="lst-rule">' : ''}${hols.map((h) => `<section class="todo-sec hol-todos" data-hol="${h.id}"><div class="sec-head"><h2>${esc(h.name)} <small>${esc(holidayWhen(h))}</small></h2>${organizeBtn(`todos:${hol.holListId(h.id)}`)}${listTools(hol.holListId(h.id))}</div>${todoForm(hol.holListId(h.id))}${holBody(sortTodos(all.filter((x) => !x.done && x.listId === hol.holListId(h.id))))}</section>`).join('')}
    ${done.length ? `<div class="g-done"><button type="button" class="g-done-toggle" data-act="todo-done" aria-expanded="${doneOpen}"><span>Done (${done.length})</span><span class="g-chev ${doneOpen ? 'up' : ''}" aria-hidden="true">${icon('chevron', 18)}</span></button>${doneOpen ? `<ul class="todo-list g-done-list">${done.map(todoRow).join('')}</ul>` : ''}</div>` : ''}
  </div>`;
}
function holidayTodoCard(h, inHoliday = false) {
  const items = sortTodos(store.list('todos').filter((t) => t.listId === hol.holListId(h.id)));
  return `<section class="card hol-todos" data-hol="${h.id}">${inHoliday ? '' : `<h2><span class="h-ic">${icon('party', 20)}</span>${esc(h.name)} <span class="small muted" style="font-weight:600">${esc(holidayWhen(h))}</span></h2>`}
    ${listTools(hol.holListId(h.id))}${todoForm(hol.holListId(h.id))}
    <ul class="items todo-list">${items.map(todoRow).join('') || '<p class="empty">No to-dos for this holiday yet.</p>'}</ul></section>`;
}
function todoRow(i) {
  // Square check, title, who it is for, a due badge, and an arrow: the row opens the to-do (rename, date, delete).
  const t = today(); const late = i.due && i.due < t && !i.done; const m = i.who ? member(i.who) : null;
  const due = i.due ? `<span class="due-badge ${late || (i.due === t && !i.done) ? 'now' : ''}">${esc(late ? `Overdue · ${dueLabel(i.due)}` : dueLabel(i.due))}</span>` : '';
  return sw.swipeRow(i.id, i.title, `<div class="todo-row ${i.done ? 'done' : ''}"><input type="checkbox" class="tick sq" data-act="toggle-todo" data-id="${i.id}" ${i.done ? 'checked' : ''} aria-label="${esc(i.title)}"><button type="button" class="todo-main" data-act="todo-edit" data-id="${i.id}" aria-label="Edit ${esc(i.title)}"><span class="t"><span class="todo-title">${esc(i.title)}</span>${m ? `<span class="chips-row"><span class="todo-who" style="--c:${m.color}"><span class="dot"></span>${esc(m.name)}</span></span>` : ''}</span>${due}${i.done ? icon('chevron', 16) : ''}</button>${i.done ? '' : `<button type="button" class="todo-sched" data-act="todo-schedule" data-id="${i.id}" aria-label="Schedule ${esc(i.title)}">${icon('calendar', 16)}<span>Schedule</span></button>`}</div>`, 'li');
}
// Person picker: Anyone + everyone in the family.
function personPicker(current, onPick) {
  sheet(`<h2>${PERSON_ICON} Who's it for?</h2>
    <div class="grid person-pick">${[{ id: '', name: 'Anyone', color: 'var(--muted)' }, ...members()].map((m) => `<button type="button" class="item pick-person ${current === m.id ? 'sel' : ''}" data-pick="${m.id}"><span class="avatar sm" style="background:${m.color}">${m.id ? esc(m.emoji || initials(m.name)) : '∗'}</span><span class="t"><b>${esc(m.name)}</b></span>${current === m.id ? '<span aria-hidden="true">✓</span>' : ''}</button>`).join('')}</div>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button></div>`, () => {});
  const d = document.querySelector('dialog.sheet:last-of-type');
  d.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (!b) return; onPick(b.dataset.pick); d.close(); });
}
function todoSheet(t) {
  const who = t.who ? member(t.who) : null;
  sheet(`<h2>Edit to-do</h2>
    <label class="field">To-do <input type="text" name="title" value="${esc(t.title)}" required></label>
    <label class="field">For <div style="display:flex;align-items:center;gap:8px">${who ? `<span class="person-initial" style="background:${who.color};width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-weight:700;border:3px solid var(--brand)">${esc(initials(who.name))}</span>` : ''}<select name="who"><option value="">Anyone</option>${members().map((m) => `<option value="${m.id}" ${t.who === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div></label>
    <label class="field">Notes <textarea name="notes">${esc(t.notes || '')}</textarea></label>
    ${t.done ? '' : `<button class="btn sched-btn" value="schedule">${icon('calendar', 18)} Schedule</button><p class="small muted" style="margin:0">It waits in the backlog until you pick a date or time. Then it moves to Chores.</p>`}
    <div class="sheet-actions"><button class="btn danger" value="delete" formnovalidate>Delete</button><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      if (action === 'delete') { store.remove('todos', t.id); return; }
      const next = store.upsert('todos', { ...t, title: String(f.get('title')).trim() || t.title, who: String(f.get('who') || ''), notes: String(f.get('notes') || '') });
      if (action === 'schedule') setTimeout(() => scheduleSheet('todos', next), 0);
    });
}
// Schedule (Dec 27): the only way a backlog item becomes a chore. The date and time come from these pickers,
// never from words typed into the task. coll is 'todos', or 'grocery' for an item on a list that may be scheduled.
function scheduleSheet(coll, item) {
  if (!item) return;
  sheet(`<h2>Schedule</h2>
    <p class="sheet-sub">${esc(item.title || item.name)}</p>
    <div class="grid two" style="gap:10px"><label class="field">Date <input type="date" name="date"></label><label class="field">Time (optional) <input type="time" name="time"></label></div>
    <label class="field">Repeat <select name="repeat">${[['none', 'Doesn’t repeat'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
    <label class="check">Remind me <input type="checkbox" name="notify"></label>
    <p class="small muted" style="margin:0">Picking a date or time moves this to Chores.</p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Move to Chores</button></div>`,
    (f) => {
      const date = String(f.get('date') || ''); const time = String(f.get('time') || '');
      if (!date && !time) { toast('Pick a date or time first'); return false; }
      moveToChores(coll, item, { date, time, repeat: String(f.get('repeat') || 'none'), reminderTime: f.get('notify') ? (time || '09:00') : '' });
    });
}
function moveToChores(coll, item, sched, quiet = false) {
  const chore = backlog.choreFrom({ id: item.id, title: item.title || item.name, who: item.who || '', notes: item.notes || '' }, sched, today(), isKid(item.who));
  if (!chore) return null;
  const arr = store.doc[coll] || []; const idx = arr.findIndex((x) => x.id === item.id && !x.deleted);
  if (idx >= 0 && !quiet) undoStack.push({ ...sw.snapshotItem(arr[idx], idx), coll, kind: 'moved', choreId: chore.id, label: `Moved to Chores · ${fmtTodoDate(chore.date)}` });
  if (idx >= 0) store.remove(coll, item.id);
  const saved = store.upsert('chores', chore);
  if (!quiet) { showUndoBar(); if (chore.reminderTime) enablePush(true); }
  return saved;
}
// To-dos given a date before the backlog existed (or on a device that has not updated yet) move to Chores.
function migrateDatedTodos() { for (const t of backlog.datedTodos(store.doc.todos)) moveToChores('todos', t, backlog.schedOfTodo(t), true); }

// ---------------------------------------------------------------- calendar
function calRange() {
  const d = ui.calDate;
  if (ui.calView === 'day') return [d, d];
  if (ui.calView === 'week') { const s = startOfWeek(d); return [s, addDays(s, 6)]; }
  const s = startOfWeek(startOfMonth(d));
  return [s, addDays(s, 41)];
}
function calPeoplePills() {
  const any = ui.calWho.size > 0;
  return whoRow('Show events for', 'cal-who', 'id', [FAMILY, ...members()], (m) => (m.id === 'family' ? !any : ui.calWho.has(m.id)));
}
function calDayItems(day, occ, jl) {
  const evs = cv.weekOrder(occ.filter((o) => o.on === day));
  const js = jewishOn(jl, day);
  return { evs, js };
}
function calDayCard(day, occ, jl, title) {
  const { evs, js } = calDayItems(day, occ, jl);
  const rows = [...js.map((j) => tRow(j.time || '', 'var(--shabbos)', esc(jLabel(j, false)), '', 'div')),
    ...evs.map((o) => sw.swipeRow(o.id, o.title, tRow(o.allDay ? 'All day' : fmtTime(o.start), evColor(o), esc(o.title) + (o.recur && o.recur.freq !== 'none' ? ' <span class="rep" title="Repeats">↻</span>' : ''), `data-act="edit-event" data-id="${esc(o.id)}" data-on="${esc(o.on)}" title="${esc(whoNames(o))}"`), 'div', 'cal-swipe'))];
  return xCard(title, (rows.join('') || '<p class="x-empty">Free. Nothing planned.</p>') + `<button type="button" class="x-link x-more" data-act="new-event" data-day="${day}">+ Add to ${esc(fmtDate(day, { weekday: 'long' }))}</button>`,
    { cls: 'day-card' });
}
function calendarEntries(day, occ) {
  const meals = plannedOn(day).map(({ slot, label, p }) => ({ ...p, slot, title: `${label}: ${planName(p)}`, gridTitle: planName(p) }));
  const dated = store.list('chores').filter((c) => c.freq === 'once' && c.date).map((c) => ({ id: c.id, title: c.title, due: c.date, who: c.kidId, chore: true }));
  return cv.monthEntries(day, occ, meals, [...store.list('todos'), ...dated], ui.calTypes, ui.calWho);
}
function entryAttrs(e) {
  const event = e.type === 'event'; const meal = e.type === 'meal';
  return event ? `data-act="edit-event" data-id="${esc(e.id)}" data-on="${esc(e.on)}"` : meal ? `data-act="pick-meal" data-day="${esc(e.date)}" data-slot="${esc(e.slot)}"` : `data-act="${e.chore ? 'edit-chore' : 'todo-edit'}" data-id="${esc(e.id)}"`;
}
function entryColor(e) {
  const event = e.type === 'event'; const meal = e.type === 'meal';
  return event ? evColor(e) : meal ? 'var(--brand)' : (member(e.who)?.color || 'var(--terra)');
}
function entryLabel(e) {
  const time = e.type === 'event' && !e.allDay && e.start ? fmtTime(e.start) + ' ' : '';
  return time + e.title;
}
function calendarEntryHtml(e, compact = false) {
  const event = e.type === 'event'; const meal = e.type === 'meal';
  const title = compact ? cv.monthTitle(e) : entryLabel(e);
  return `<button type="button" class="cal-entry cal-${e.type} ${e.done ? 'done' : ''}" ${entryAttrs(e)} style="--entry-color:${entryColor(e)}" aria-label="${event ? 'Event' : meal ? 'Meal' : 'Chore'}: ${esc(entryLabel(e))}" title="${esc(entryLabel(e))}">${icon(event ? 'calendar' : meal ? 'utensils' : 'check-circle', 13)}<span>${esc(cv.softHyphenate(title))}</span></button>`;
}
// One month cell item - a Jewish-holiday line or a calendar entry.
function monthCellHtml(it) {
  if (!it.holiday) return calendarEntryHtml(it.entry, true);
  const j = it.holiday;
  return `<div class="cal-entry cal-holiday" style="--entry-color:var(--shabbos)">${icon('star-david', 12)}<span>${esc(cv.softHyphenate(jLabel(j, false)))}${j.time ? ' ' + esc(j.time) : ''}</span></div>`;
}
function calendarDaySheet(day) {
  const occ = occurrences(visibleEvents(), day, day);
  const js = ui.calTypes.has('events') ? jewishOn(jewishRange(day, day), day) : [];
  const dialog = sheet(`<h2>${esc(fmtDate(day))}</h2><div class="cal-day-detail">${js.map(jRow).join('')}${calendarEntries(day, occ).map(e => calendarEntryHtml(e)).join('') || '<p class="x-empty">Nothing planned.</p>'}</div><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>Close</button><button type="button" class="btn primary" data-act="new-event" data-day="${day}">Add event</button></div>`, () => {});
  dialog.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || !actions[el.dataset.act]) return;
    e.preventDefault(); dialog.close(); actions[el.dataset.act](el);
  });
}
function viewCalendarBento() {
  if (!['day', 'week', 'month', 'agenda'].includes(ui.calView)) ui.calView = 'month';
  const sel = ui.calDate; const d = parse(sel); const t = today();
  let from, to;
  if (ui.calView === 'agenda') { from = sel; to = addDays(sel, 13); }
  else [from, to] = calRange();
  const occ = occurrences(visibleEvents(), from, ui.calView === 'month' ? addDays(to, 1) : to);
  const jl = jewishRange(from, addDays(to, 1));
  const title = ui.calView === 'month' ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : ui.calView === 'week' ? `${fmtDate(from, { month: 'short', day: 'numeric' })} – ${fmtDate(to, { month: 'short', day: 'numeric' })}` : ui.calView === 'agenda' ? `${fmtDate(from, { month: 'short', day: 'numeric' })} – ${fmtDate(to, { month: 'short', day: 'numeric' })}` : fmtDate(sel);
  const nav = `<div class="x-cal-nav"><button class="icon-btn" data-act="cal-move" data-v="-1" aria-label="Previous">‹</button><span class="title">${esc(title)}</span><button class="btn small" data-act="cal-today">Today</button><button class="icon-btn" data-act="cal-move" data-v="1" aria-label="Next">›</button></div>`;
  const seg = xSeg('cal-view', ui.calView === 'day' ? 'agenda' : ui.calView, [['month', 'Month'], ['week', 'Week'], ['agenda', 'Agenda']], 'Calendar view');
  let body = '';
  if (ui.calView === 'month') {
    const month = d.getMonth();
    const weeks = [...Array(6)].map((_, w) => addDays(from, w * 7)).filter((ws, w) => w < 5 || parse(ws).getMonth() === month);
    const cells = weeks.flatMap(ws => [...Array(7)].map((_, i) => addDays(ws, i))).map(day => {
      const entries = calendarEntries(day, occ);
      const js = ui.calTypes.has('events') ? jewishOn(jl, day).filter(j => j.category !== 'havdalah' && j.category !== 'parashat') : [];
      const holy = jewishOn(jl, day).some(j => j.category === 'holiday' && j.yomtov);
      const cls = [parse(day).getMonth() !== month ? 'other' : '', day === t ? 'today' : '', kosher() && (dow(day) === 6 || holy) ? 'shab' : ''].join(' ');
      const items = [...js.map(j => ({ holiday: j })), ...entries.map(e => ({ entry: e }))];
      // Up to three items of the day go into its box, the rest behind "+N more" - the same rule
      // on phones and desktop (cv.MONTH_MAX).
      const { shown, more } = cv.monthSlice(items);
      const moreBtn = more > 0 ? `<button type="button" class="cal-more" data-act="cal-day-open" data-day="${day}" aria-label="${esc(cv.moreLabel(more))} on ${esc(fmtDate(day))}">${esc(cv.moreLabel(more))}</button>` : '';
      return `<section class="cal-month-day ${cls}" role="gridcell" aria-label="${esc(fmtDate(day))}" data-testid="calendar-day-${day}"><button type="button" class="cal-date" data-act="cal-day-open" data-day="${day}" aria-label="Open ${esc(fmtDate(day))}">${parse(day).getDate()}</button><div class="cal-day-content"><div class="cal-day-entries">${shown.map(monthCellHtml).join('')}${moreBtn}</div></div></section>`;
    }).join('');
    const filters = `<div class="cal-filter-wrap"><button type="button" class="btn small cal-filter-button" data-act="cal-filter-open" aria-expanded="${ui.calFiltersOpen}" aria-label="Calendar filters">${icon('filter', 18)} Filters</button>${ui.calFiltersOpen ? `<div class="cal-filter-options" role="group" aria-label="Show on calendar">${[['events','calendar','Events'],['meals','utensils','Meals'],['tasks','check-circle','Dated chores']].map(([k, ic, label]) => `<button type="button" role="checkbox" aria-checked="${ui.calTypes.has(k)}" data-act="cal-type" data-v="${k}">${icon(ic, 18)} ${label}<span aria-hidden="true">${ui.calTypes.has(k) ? '✓' : '○'}</span></button>`).join('')}</div>` : ''}</div>`;
    body = `<section class="x-card cal-month-card"><div class="cal-month-toolbar">${nav}${filters}</div><div class="cal-type-legend">${[['events','calendar','Events'],['meals','utensils','Meals'],['tasks','check-circle','Dated chores']].map(([k,ic,label]) => `<span class="${ui.calTypes.has(k) ? '' : 'off'}">${icon(ic,14)}${label}</span>`).join('')}</div><div class="cal-full-grid" role="grid" aria-label="${esc(title)} calendar">${DOW.map(x => `<div class="dh" role="columnheader">${esc(x)}</div>`).join('')}${cells}</div></section>`;
  } else if (ui.calView === 'week') {
    body = viewCalendar({ bodyOnly: true });
  } else {
    const days = ui.calView === 'day' ? [sel] : [...Array(14)].map((_, i) => addDays(from, i));
    body = days.map((day) => { const { evs, js } = calDayItems(day, occ, jl); if (ui.calView === 'agenda' && !evs.length && !js.filter((j) => j.category === 'holiday' || j.category === 'candles').length && day !== sel) return '';
      return calDayCard(day, occ, jl, `${day === t ? 'Today · ' : ''}${fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric' })}`); }).join('') || '<p class="x-empty">Nothing in the next two weeks.</p>';
  }
  const strip = `<div class="calendar-strip" role="group" aria-label="Choose day">${Array.from({length:7}, (_, i) => addDays(startOfWeek(sel), i)).map((day) => `<button type="button" data-act="cal-pick" data-day="${day}" aria-pressed="${day === sel}" aria-label="${esc(fmtDate(day))}"><small>${esc(fmtDate(day, {weekday:'short'}))}</small><b>${parse(day).getDate()}</b></button>`).join('')}</div>`;
  return `<div class="x-wrap pg-cal ${ui.calView === 'month' ? 'cal-full-month' : ''}">${calPeoplePills()}${seg}${ui.calView === 'month' ? '' : nav}${body}<button type="button" class="btn primary page-action" data-act="new-event" data-day="${sel}">${icon('plus', 20)} Add event</button></div>`;
}
function viewCalendar(o = {}) {
  if (!o.bodyOnly) return viewCalendarBento();   // Clean UI: Option 2 (Compact Grid + Split)
  const [from, to] = calRange();
  const occ = occurrences(visibleEvents(), from, to);
  const jl = jewishRange(from, to);
  const d = parse(ui.calDate);
  const title = ui.calView === 'month' ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : ui.calView === 'week' ? `${fmtDate(from, { month: 'short', day: 'numeric' })} – ${fmtDate(to, { month: 'short', day: 'numeric' })}` : fmtDate(ui.calDate);
  let body = '';
  if (ui.calView === 'month') {
    const month = d.getMonth();
    body = `<div class="month" role="grid">${DOW.map((x) => `<div class="dh">${x === 'Shabbos' ? 'Shab' : x}</div>`).join('')}${[...Array(42)].map((_, i) => {
      const day = addDays(from, i);
      const evs = occ.filter((o) => o.on === day);
      const js = jewishOn(jl, day).filter((j) => j.category !== 'havdalah' && j.category !== 'parashat');
      const items = [...js.map((j) => `<span class="m-ev j"><span class="m-stripe" style="background:var(--shabbos)"></span><span class="m-title">${esc(cv.softHyphenate(j.category === 'candles' ? '🕯️ ' + j.time : jLabel(j)))}</span></span>`),
        ...evs.map((o) => `<span class="m-ev" style="--c:${evColor(o)}"><span class="m-stripe" style="background:${evBg(o, 'v')}"></span><span class="m-title">${o.allDay ? '' : `<span class="tm">${esc(fmtTime(o.start))} </span>`}${esc(cv.softHyphenate(o.title))}</span></span>`)];
      const { shown, more } = cv.monthSlice(items);
      return `<button class="cell ${parse(day).getMonth() !== month ? 'other' : ''} ${day === today() ? 'today' : ''} ${dow(day) === 6 && kosher() ? 'shab' : ''}" data-act="goto-day" data-day="${day}" aria-label="${esc(fmtDate(day))}: ${evs.length} events"><span class="num">${parse(day).getDate()}</span>${shown.join('')}${more ? `<span class="more">${cv.moreLabel(more)}</span>` : ''}</button>`;
    }).join('')}</div>`;
  } else if (ui.calView === 'week') {
    const days = [...Array(7)].map((_, i) => addDays(from, i));
    body = `<div class="wk">${days.map((day) => {
      const evs = cv.weekOrder(occ.filter((o) => o.on === day));
      const js = jewishOn(jl, day);
      const isToday = day === today();
      const lines = [...js.map((j) => `<div class="wk-ev j" data-act="wk-none"><span class="wk-stripe" style="background:var(--shabbos)"></span>${j.time ? `<span class="wk-time">${esc(j.time)}</span>` : ''}<span class="wk-title">${esc(jLabel(j, false))}</span></div>`),
        ...evs.map((o) => `<button type="button" class="wk-ev" data-act="edit-event" data-id="${o.id}" data-on="${o.on}" aria-label="${esc(o.allDay ? 'All day' : fmtTime(o.start))}: ${esc(o.title)} (${esc(whoNames(o))})"><span class="wk-stripe" style="background:${evBg(o, 'v')}"></span>${o.allDay ? '' : `<span class="wk-time">${esc(fmtTime(o.start))}${o.recur && o.recur.freq !== 'none' ? ' <span class="rep" title="Repeats">↻</span>' : ''}</span>`}<span class="wk-title">${esc(o.title)}</span></button>`)];
      return `<section class="wk-day ${isToday ? 'today' : ''} ${dow(day) === 6 && kosher() ? 'shab' : ''}" data-act="new-event" data-day="${day}" aria-label="${esc(fmtDate(day))}${isToday ? ', today' : ''}"><button type="button" class="wk-label" data-act="goto-day" data-day="${day}">${esc(cv.weekLabel(DOW[dow(day)], parse(day).getDate()))}</button>
        <div class="wk-list">${lines.length ? lines.join('') : '<span class="wk-free">Free</span>'}</div></section>`;
    }).join('')}</div>`;
  } else {
    const days = ui.calView === 'day' ? [from] : [...Array(7)].map((_, i) => addDays(from, i));
    body = `<div class="week" ${ui.calView === 'day' ? 'style="grid-template-columns:1fr"' : ''}>${days.map((day) => {
      const evs = occ.filter((o) => o.on === day);
      const js = jewishOn(jl, day);
      return `<section class="day ${day === today() ? 'today' : ''} ${dow(day) === 6 && kosher() ? 'shab' : ''}" aria-label="${esc(fmtDate(day))}"><h3><button class="btn ghost small" style="padding:0;min-height:0" data-act="goto-day" data-day="${day}">${DOW[dow(day)]} ${parse(day).getDate()}</button><span>${day === today() ? 'Today' : ''}</span></h3>
        ${js.map(jRow).join('')}${evs.map((o) => eventRow(o)).join('')}
        <button class="btn ghost small" data-act="new-event" data-day="${day}" style="justify-content:flex-start;color:var(--muted)">+ Add</button></section>`;
    }).join('')}</div>`;
  }
  if (o.bodyOnly) return body;
  return `<div class="cal-head">
      <span class="title">${esc(title)}</span>
      <div class="seg" role="group" aria-label="View">${['day', 'week', 'month'].map((v) => `<button data-act="cal-view" data-v="${v}" aria-pressed="${ui.calView === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div>
      <div class="row" style="gap:6px"><button class="icon-btn" data-act="cal-move" data-v="-1" aria-label="Previous">‹</button><button class="btn small" data-act="cal-today">Today</button><button class="icon-btn" data-act="cal-move" data-v="1" aria-label="Next">›</button></div>
    </div>
    ${whoButton()}
    ${body}`;
}

// ---------------------------------------------------------------- meals
const PLUS_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" class="svg-ic"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/></svg>';
// Meals, Option 1 + Missing Items + ingredients per dish (Esti, Dec 19): This Week | Recipes | Shabbos, a dark
// Tonight's Dinner hero, a Missing Items bar (what the week's planned meals need that isn't on Walmart or Grocery
// yet, one tap sends it to Walmart), and every dish with its ingredients right under it (green = already on a list).
const mealOnLists = () => { const s = new Set(clists.foodLists(store.list('lists')).flatMap(([k]) => [...openOnList(k)])); return (ing) => s.has(glist.normName(glist.parseIng(ing).name)); };
function weekDishes(start) {
  const out = [];
  for (let i = 0; i < 7; i++) { const day = addDays(start, i); for (const { p } of plannedOn(day, true)) for (const m of mealsOf(p)) out.push({ name: m.name, ingredients: ingOf([m]) }); }
  return out;
}
function xIngs(ings, has) {
  return ings.length ? `<div class="x-ings">${ings.map((x) => `<span class="x-ing ${has(x) ? 'have' : 'miss'}">${has(x) ? '✓ ' : ''}${esc(x)}</span>`).join('')}</div>` : '';
}
function xDish(day, slot, m, has) {
  const ings = ingOf([m]);
  return `<div class="x-dish"><div class="x-dish-h"><button type="button" class="x-t" style="text-align:left;background:none;border:0;padding:0;font:inherit;font-weight:700;color:inherit;cursor:pointer" data-act="view-recipe" data-id="${esc(m.id)}">${esc(m.name)}</button>${kindBadge(m.kind)}${ings.length ? `<button type="button" class="add-ic" data-act="item-to-grocery" data-meal="${esc(m.id)}" data-day="${day}" data-slot="${esc(slot)}" aria-label="Add ${esc(m.name)} ingredients to a list" title="Add ingredients to a list">${PLUS_ICON}</button>` : ''}</div>
    ${ings.length ? `<details class="dish-ingredients"><summary>${ings.length} ingredients</summary>${xIngs(ings, has)}</details>` : '<span class="x-s">No ingredients saved for this recipe</span>'}</div>`;
}
function xSlot(day, k, l, has) {
  const p = planFor(day, k); const ms = mealsOf(p); const foods = foodsOf(p);
  if (!ms.length && !foods.length) return '';
  const h = holidayOf(p); const holName = h ? h.name : p?.holidayName || '';
  return `<div class="x-slot"><button type="button" class="x-slot-l" style="background:none;border:0;text-align:left;cursor:pointer" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}" aria-label="Edit ${esc(l)}">${esc(l)}${p?.prep ? '<br><small>Prep Ahead</small>' : ''}${p?.time ? `<br><span style="font-weight:600">${esc(fmtTime(p.time))}</span>` : ''}${holName ? `<br>🎉 ${esc(holName)}` : ''}</button>
    <div class="x-slot-b">${ms.map((m) => xDish(day, k, m, has)).join('')}${foods.map((f) => `<div class="x-dish"><div class="x-dish-h"><button type="button" class="x-t" style="text-align:left;background:none;border:0;padding:0;font:inherit;font-weight:700;color:inherit;cursor:pointer" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}">${esc(f)}</button><button type="button" class="add-ic" data-act="food-to-grocery" data-food="${esc(f)}" data-day="${day}" data-slot="${esc(k)}" aria-label="Add ${esc(f)} to a list">${PLUS_ICON}</button></div>${xIngs([f], has)}</div>`).join('')}</div></div>`;
}
function xMealDay(day, has, label) {
  const hidden = hiddenSlots();
  const slots = [...mealSlots(), ...(hidden.has('holidays') ? [] : extraPlansOn(day).map((p) => [p.slot, slotLabel(p.slot, p)]))];
  const filled = slots.map(([k, l]) => xSlot(day, k, l, has)).filter(Boolean);
  const empty = mealSlots().find(([k]) => k === 'dinner' && !planFor(day, k)) || mealSlots().find(([k]) => !planFor(day, k));
  return `<div class="x-day-block"><div class="x-day-h ${day === today() ? 'today' : ''}"><span class="x-dl">${esc(label || `${DOW_LONG[dow(day)]} · ${fmtDate(day, { month: 'short', day: 'numeric' })}`)}</span>${empty ? `<button type="button" class="x-link small" data-act="pick-meal" data-day="${day}" data-slot="${esc(empty[0])}" aria-label="Plan ${esc(empty[1].toLowerCase())} for ${esc(DOW_LONG[dow(day)])}">${empty[0] === 'dinner' ? '+ Plan dinner' : '+ Add'}</button>` : ''}</div>
    ${filled.join('') || '<p class="x-empty" style="padding:2px 0 6px">Nothing planned.</p>'}</div>`;
}
function foodDumpMenu() {
  return `<div class="food-dump-wrap"><button class="icon-btn food-dump-btn" data-act="food-dump" aria-label="Food Dump" aria-expanded="${!!ui.foodDumpOpen}" aria-controls="food-dump-menu">${icon('wand', 20)}</button>
    ${ui.foodDumpOpen ? `<div class="food-dump-menu" id="food-dump-menu" role="menu" aria-label="Food Dump options">${Object.values(food.FOOD_MODES).map((m) => `<button type="button" class="food-dump-option" data-act="food-mode" data-mode="${m.key}" role="menuitem">${icon(m.icon, 20)}<span>${esc(m.name)}</span></button>`).join('')}</div>` : ''}</div>`;
}
function mealFilterMenu() {
  const hidden = hiddenSlots(); const slots = [...allSlots(), ['holidays', 'Holiday meals']];
  return `<div class="meal-filter-wrap"><button class="icon-btn ${hidden.size ? 'is-active' : ''}" data-act="meal-filter-open" aria-label="Meal filters" aria-expanded="${!!ui.mealFiltersOpen}" aria-controls="meal-filter-menu">${icon('filter', 20)}</button>
    ${ui.mealFiltersOpen ? `<div class="meal-filter-menu" id="meal-filter-menu"><b>Show meals</b>${slots.map(([k, label]) => `<label><input type="checkbox" data-meal-visible="${k}" ${hidden.has(k) ? '' : 'checked'}> ${esc(label)}</label>`).join('')}<button class="btn small" type="button" data-act="meal-filter-all">Show all</button><button class="btn small ghost" type="button" data-act="meal-filter-close">Done</button></div>` : ''}</div>`;
}
function mealWeekNav(s) {
  return `<div class="meal-week-nav" role="group" aria-label="Week">
    <button class="btn small" data-act="meal-move" data-v="-7" aria-label="Previous week">${icon('chevron-left', 18)}</button>
    <button class="btn small week-label" data-act="meal-this">${s === today() ? 'This week' : fmtDate(s)}</button>
    <button class="btn small" data-act="meal-move" data-v="7" aria-label="Next week">${icon('chevron', 18)}</button>
    <div class="meal-week-tools"><button class="btn small week-add" data-act="week-to-grocery" aria-label="Add week to list">${icon('plus', 15)}<span>Add week to list</span></button>${mealFilterMenu()}</div>
  </div>`;
}
function inventoryView() {
  const rows = store.list('inventory').slice().sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const child = bdViewer().role === 'child';
  return `<div class="inventory-shell"><div class="inventory-toolbar"><span class="small muted">${rows.length ? `${rows.length} item${rows.length === 1 ? '' : 's'} on hand` : 'Keep track of what is in the kitchen.'}</span>${child ? '' : `<button class="btn small" data-act="food-mode" data-mode="inventory">${icon('fridge', 16)} Fridge Peek</button>`}</div>
    <div class="inventory-list">${rows.length ? rows.map((i) => `<button class="inventory-row" data-act="inventory-edit" data-id="${esc(i.id)}"><span class="inventory-icon">${icon('fridge', 18)}</span><span class="inventory-copy"><b>${esc(i.name)}</b>${i.quantity || i.note ? `<small>${esc([i.quantity, i.note].filter(Boolean).join(' · '))}</small>` : ''}</span>${child ? '' : icon('pencil', 16)}</button>`).join('') : `<div class="empty-state"><span class="empty-icon">${icon('fridge', 28)}</span><p>No inventory yet.</p><p class="small">Add an item yourself or let Fridge Peek look at a picture.</p></div>`}</div>
    ${child ? '' : `<button class="meal-primary" data-act="inventory-edit">${icon('plus', 16)} Add item</button>`}</div>`;
}
function mealWeekBoard(s) {
  const t = today(), has = mealOnLists(), openDay = ui.mealDay || null;
  const legend = '<div class="x-legend"><span><span class="x-ing have">✓ on a list</span></span><span><span class="x-ing miss">missing</span></span></div>';
  const days = [...Array(7)].map((_, i) => addDays(s, i));
  return `${mealShabbosCards(t)}<div class="meal-week">${days.map((d) => { const ms = plannedOn(d); const dn = ms.find((m) => /dinner|supper/i.test(m.label)) || ms[ms.length - 1]; const on = openDay === d;
    return `<section class="meal-day ${d === t ? 'tonight' : ''}"><button type="button" class="meal-day-row" data-act="meal-day" data-day="${d}" aria-expanded="${on}"><b>${d === t ? 'Tonight' : esc(fmtDate(d, { weekday: 'short' }))}</b><span>${dn ? esc(planName(dn.p)) : '<i>Nothing planned</i>'}${ms.length > 1 ? ` <small>+${ms.length - 1} more</small>` : ''}</span>${icon('chevron', 18)}</button>${on ? `<div class="meal-day-body">${legend}${xMealDay(d, has)}</div>` : ''}</section>`; }).join('')}</div>`;
}
function recipeLibrary() {
  const rs = filteredRecipes();
  return `${recipeFilterMenu()}<div class="recipe-shelf">${rs.map((m) => sw.swipeRow(m.id, m.name, `<button type="button" class="recipe-shelf-row" data-act="view-recipe" data-id="${esc(m.id)}"><span class="recipe-symbol">${icon('utensils', 26)}</span><span><b>${esc(m.name)}</b>${recipeMetadata(m)}</span>${icon('chevron', 18)}</button>`, 'div', 'rc-swipe')).join('') || recipeEmpty()}</div><button type="button" class="meal-primary" data-act="meal-library">${icon('book', 24)}<span>Recipe library<small>Add recipes and manage categories</small></span></button>`;
}
function viewMealsBento() {
  const tab = ['recipes', 'inventory'].includes(ui.mealTab) ? ui.mealTab : 'week';
  const t = today(), s = ui.mealWeek;
  const seg = `<div class="meal-topline">${xSeg('meal-tab', tab, [['week', 'This Week'], ['recipes', 'Recipes'], ['inventory', 'Inventory']], 'Meals section')}${bdViewer().role === 'child' ? '' : foodDumpMenu()}</div>`;
  if (tab === 'recipes') return { top: seg, body: recipeLibrary('meal'), details: '' };
  if (tab === 'inventory') return { top: seg, body: inventoryView(), details: '' };
  const extras = `${unscheduledMealsCard()}${weeklyLeftoversCard(s)}`;
  const body = `<div class="meal-week-wrap">${mealWeekNav(s)}${mealWeekBoard(s)}<div class="meal-week-extras">${extras}</div></div>`;
  return { top: seg, body, details: '' };
}

function mealShabbosCards(day) {
  const sh = ui.shabbos;
  if (!hh.showMealShabbosCards(day, kosher()) || !sh || sh.error) return '';
  return `<div class="x-tiles meal-shabbos-cards" role="group" aria-label="Shabbos times">${xTile({ label: 'Candle Lighting', value: esc(sh.candles || '—'), sub: sh.candlesDate ? esc(fmtDate(sh.candlesDate, { weekday: 'long', month: 'short', day: 'numeric' })) : '', tag: 'div', cls: 'lav' })}${xTile({ label: 'Havdalah', value: esc(sh.havdalah || '—'), sub: sh.parsha ? esc(sh.parsha.replace(/^Parashat\s+/, 'Parshas ')) : '', tag: 'div' })}</div>`;
}
const recipeStatusLabel = k => ({ meat: 'Meat', dairy: 'Dairy', pareve: 'Parve' }[k] || k);
const filteredRecipes = () => store.list('meals').filter(m => hh.recipeFilterMatches(m, ui.recipeCategories, ui.recipeStatuses, kosher())).sort((a,b) => a.name.localeCompare(b.name));
const recipeEmpty = () => `<p class="empty">${store.list('meals').length ? 'No recipes match these filters. Clear filters to see all recipes.' : 'No recipes yet. Open the recipe library to add your first.'}</p>`;
function recipeMetadata(m, library = false) {
  return `<span class="recipe-meta"><small>${esc(m.category || 'No category')}</small>${kosher() && ui.recipeShowStatus && m.kind ? `<span class="tag ${esc(m.kind)}">${esc(recipeStatusLabel(m.kind))}</span>` : ''}${m.serves ? `<small>Serves ${esc(m.serves)}</small>` : ''}${library ? `<small>${(m.ingredients || []).length} ingredients${m.directions ? ' · has directions' : ''}</small>` : ''}</span>`;
}
function recipeFilterMenu() {
  const active = ui.recipeCategories.length || (kosher() && ui.recipeStatuses.length);
  const choices = (items, group, selected) => items.map(([v,label]) => `<label><input type="checkbox" data-recipe-toggle="${group}" value="${esc(v)}" ${selected.includes(v) ? 'checked' : ''}>${esc(label)}</label>`).join('');
  return `<div class="recipe-toolbar"><span class="small muted">${filteredRecipes().length} recipes</span><div class="recipe-filter-wrap"><button type="button" class="icon-btn chore-filter-button${active ? ' active' : ''}" data-recipe-control="open" aria-label="Recipe filters" aria-expanded="${ui.recipeFiltersOpen}" aria-controls="recipe-filter-options">${icon('filter',20)}</button>${ui.recipeFiltersOpen ? `<div class="recipe-filter-options" id="recipe-filter-options" role="group" aria-label="Recipe filter options"><fieldset><legend>Category</legend>${choices([...categories().map(c => [c,c]), ['__none','No category']], 'category', ui.recipeCategories)}</fieldset>${kosher() ? `<label class="recipe-status-switch"><input type="checkbox" data-recipe-toggle="show" ${ui.recipeShowStatus ? 'checked' : ''}>Show status</label><fieldset><legend>Status</legend>${choices([['meat','Meat'],['dairy','Dairy'],['pareve','Parve']], 'status', ui.recipeStatuses)}</fieldset>` : ''}<button type="button" class="btn ghost small" data-recipe-control="clear">Clear filters</button><button type="button" class="btn small" data-recipe-control="close">Close filters</button></div>` : ''}</div></div>`;
}
function weeklyLeftoversCard(week) {
  const rows = store.list('leftovers').filter(l => hh.leftoverInWeek(l,week)).sort((a,b) => a.useBy.localeCompare(b.useBy));
  return xCard('Leftovers', `<p class="small muted">Saved food to use through its expiration week.</p><div class="x-rows">${rows.map(l => { const st = x15.leftoverStatus(l,today()); return `<div class="x-row weekly-leftover ${st.level}"><button type="button" class="x-main weekly-leftover-open" data-act="edit-leftover" data-id="${esc(l.id)}" aria-label="Edit ${esc(l.name)}"><b>${esc(l.name)}</b><span class="x-s">Use by ${esc(fmtDate(l.useBy,{weekday:'short',month:'short',day:'numeric'}))}</span>${st.level === 'expired' ? `<span class="x-s leftover-warning">${esc(st.label)}</span>` : ''}</button><button type="button" class="x-btn" data-act="leftover-done" data-id="${esc(l.id)}" aria-label="Mark ${esc(l.name)} used">Mark used</button></div>`; }).join('') || '<p class="empty">No leftovers for this week.</p>'}</div><button type="button" class="btn" data-act="new-leftover">${icon('plus',18)} Add leftover</button>`);
}
// Filter controls also work inside the recipe-library dialog, which has its own redraw.
function redrawRecipeFilters(el, focusSelector) {
  const d = el.closest('dialog');
  if (d) d.dispatchEvent(new Event('recipe-filters-changed')); else rerender();
  (d || document).querySelector(focusSelector)?.focus();
}
document.addEventListener('click', e => {
  if (!store) return;
  const el = e.target.closest('[data-recipe-control]');
  if (!el) { if (ui.recipeFiltersOpen && !e.target.closest('.recipe-filter-wrap') && !document.querySelector('dialog[open]')) { ui.recipeFiltersOpen = false; rerender(); } return; }
  e.preventDefault();
  const action = el.dataset.recipeControl;
  if (action === 'clear') { ui.recipeCategories = []; ui.recipeStatuses = []; }
  else ui.recipeFiltersOpen = action === 'open' ? !ui.recipeFiltersOpen : false;
  redrawRecipeFilters(el, action === 'clear' ? '[data-recipe-control="clear"]' : '[data-recipe-control="open"]');
});
document.addEventListener('change', e => {
  const el = e.target; const group = el.dataset.recipeToggle;
  if (!store || !group) return;
  if (group === 'show') ui.recipeShowStatus = el.checked;
  else { const key = group === 'category' ? 'recipeCategories' : 'recipeStatuses'; ui[key] = el.checked ? [...new Set([...ui[key],el.value])] : ui[key].filter(v => v !== el.value); }
  redrawRecipeFilters(el, `[data-recipe-toggle="${group}"][value="${CSS.escape(el.value)}"]`);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ui.recipeFiltersOpen) { e.preventDefault(); ui.recipeFiltersOpen = false; redrawRecipeFilters(e.target, '[data-recipe-control="open"]'); }
});
function unscheduledMealsCard() {
  const ideas = store.list('mealPlan').filter(isUnscheduledMeal);
  return xCard('Unscheduled meals', `<p class="small muted">Meal ideas stay here until you choose a day.</p><div class="x-rows">${ideas.map((p) => `<div class="x-row"><span class="x-main"><b>${esc(planName(p))}</b><span class="x-s">${esc(slotLabel(p.slot))} · No day chosen</span></span><button type="button" class="x-btn" data-act="meal-idea" data-id="${esc(p.id)}" aria-label="Choose a day for ${esc(planName(p))}">Choose day</button></div>`).join('') || '<p class="empty">No unscheduled meals yet. Add an idea here or tell Brain Dump.</p>'}</div><button type="button" class="btn" data-act="meal-idea">${icon('plus', 18)} Add meal idea</button>`);
}
function mealIdeaSheet(id) {
  const current = id ? store.get('mealPlan', id) : null;
  if (id && !isUnscheduledMeal(current)) return;
  sheet(`<h2>${current ? 'Choose a day' : 'Add meal idea'}</h2><p class="sheet-sub">Leave the day empty to keep this in Unscheduled meals.</p>
    <label class="field">Dish <input type="text" name="dish" value="${esc(current ? planName(current) : '')}" required maxlength="120"></label>
    <label class="field">Day (optional) <input type="date" name="day"></label>
    <label class="field">Meal <select name="slot">${allSlots().map(([k, l]) => `<option value="${esc(k)}" ${k === (current?.slot || 'dinner') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <div class="sheet-actions">${current ? '<button class="btn danger" value="delete" formnovalidate>Remove meal idea</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      if (action === 'delete') { if (!confirm(`Remove “${planName(current)}” from Unscheduled meals?`)) return false; store.remove('mealPlan', id); return; }
      const title = String(f.get('dish') || '').trim(); const date = String(f.get('day') || ''); const slot = String(f.get('slot') || 'dinner');
      if (!title || (date && !asst.validDate(date)) || !allSlots().some(([k]) => k === slot)) return false;
      const incoming = current && title === planName(current) ? { ...current, slot } : { foods: title, mealIds: [], mealId: '', slot, ...(current?.prep?{prep:current.prep}:{}) };
      if (date) {
        store.upsert('mealPlan', combineMealPlans(planFor(date, slot), incoming, date, slot));
        if (current) store.remove('mealPlan', current.id);
        ui.mealWeek = startOfWeek(date); ui.mealDay = date;
        toast(`${title} planned`);
      } else { store.upsert('mealPlan', { ...incoming, id: current?.id || uid(), date: '' }); toast('Saved in Unscheduled meals'); }
    });
}
function viewMeals() {
  const xb = viewMealsBento();
  return `${xb.top}${xb.body}`;
}
// The previous 7-column planner grid. Not rendered since the Clean UI (xb.body replaced it); kept with mealSlotHtml for the native port.
function mealGridLegacy(days, hidden) {
  return `<div class="meal-grid">${days.map((day) => {
      const slots = mealSlots();
      const extra = hidden.has('holidays') ? [] : extraPlansOn(day);
      const html = slots.map(([k, l]) => mealSlotHtml(day, k, l)).join('') + extra.map((p) => mealSlotHtml(day, p.slot, slotLabel(p.slot, p))).join('');
      return `<section class="meal-day ${day === today() ? 'today' : ''}"><h3>${DOW_LONG[dow(day)]} <span class="muted small">${esc(fmtDate(day, { month: 'short', day: 'numeric' }))}</span></h3>
      ${html || '<p class="small muted" style="margin:0">All meals hidden for this day.</p>'}
    </section>`; }).join('')}</div>`;
}
// One food row: ➕ (adds only this item's ingredients) · name · type · ingredients (small).
function mealItemRow(day, slot, m) {
  const ings = ingOf([m]);
  return `<div class="meal-item">${ings.length ? `<button class="add-ic" data-act="item-to-grocery" data-meal="${m.id}" data-day="${day}" data-slot="${esc(slot)}" aria-label="Add ${esc(m.name)} ingredients to a list" title="Add ingredients to a list">${PLUS_ICON}</button>` : '<span class="add-ic none" aria-hidden="true"></span>'}<button class="mi-name" data-act="view-recipe" data-id="${m.id}" title="${esc(m.name)}">${esc(m.name)}</button>${kosher() ? (m.kind ? `<span class="tag ${m.kind}">${m.kind}</span>` : '<span></span>') : ''}${ings.length ? `<span class="mi-ings" title="${esc(ings.join(', '))}">${ings.map(esc).join(', ')}</span>` : ''}</div>`;
}
function foodRow(day, slot, f) {
  return `<div class="meal-item"><button class="add-ic" data-act="food-to-grocery" data-food="${esc(f)}" data-day="${day}" data-slot="${esc(slot)}" aria-label="Add ${esc(f)} to a list" title="Add to a list">${PLUS_ICON}</button><button class="mi-name" data-act="pick-meal" data-day="${day}" data-slot="${esc(slot)}" title="${esc(f)}">${esc(f)}</button><span></span></div>`;
}
function mealSlotHtml(day, k, l) {
  const p = planFor(day, k); const ms = mealsOf(p); const foods = foodsOf(p);
  const h = holidayOf(p); const holName = h ? h.name : p?.holidayName || '';
  const filled = ms.length || foods.length;
  const ingCount = ingOf(ms).length;
  return `<div class="slot ${filled ? 'filled' : ''} ${isHolidaySlot(k) ? 'hol' : ''}" data-slot="${esc(k)}">
    <div class="slot-head"><button class="slot-lbl" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}"><span class="lbl">${esc(l)}</span>${p?.time ? `<span class="tm">${esc(fmtTime(p.time))}</span>` : ''}${holName ? `<span class="hol-tag">🎉 ${esc(holName)}</span>` : ''}</button>
      ${ms.length > 1 && ingCount ? `<button class="mini-btn" data-act="meal-to-grocery" data-day="${day}" data-slot="${esc(k)}" title="Add the whole meal's ingredients">+ all</button>` : ''}
      ${filled ? `<button class="mini-btn edit" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}" aria-label="Edit ${esc(l)}">${icon('edit', 18)}</button>` : ''}</div>
    ${filled ? `<div class="meal-items">${ms.map((m) => mealItemRow(day, k, m)).join('')}${foods.map((f) => foodRow(day, k, f)).join('')}</div>` : `<button class="slot-empty" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}">+ Plan ${esc(l.toLowerCase())}</button>`}
  </div>`;
}

// ---------------------------------------------------------------- fun
// Places to go, for anyone (OpenStreetMap through /api/fun/*). Filters are this device's (localStorage);
// saved places / "been there" ratings sync with the family (collection funSaved). The filters live in one
// bar of chips; tapping a chip opens only that filter's options (ui.funOpen, not saved).
const FUN_KEY = 'homebase.fun.v1';
const APPLE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent || '');
const funCats = () => fun.FUN_CATS.filter(([k]) => k !== 'kosher' || kosher());
function funState() {
  if (!ui.fun) {
    let s = {}; try { s = JSON.parse(localStorage.getItem(FUN_KEY)) || {}; } catch {}
    const v = s.v;
    ui.fun = { r: fun.FUN_DEFAULT_R, cats: null, prices: [], useLoc: false, day: '', indoor: null, view: 'all', shown: 30, ...fun.funMigrate(s) };
    if (v !== 2) ui.fun.cats = null;   // v2: every category on by default ("All")
  }
  if (ui.fun.cats && !kosher()) { ui.fun.cats = ui.fun.cats.filter((c) => c !== 'kosher'); if (!ui.fun.cats.length) ui.fun.cats = null; }
  return ui.fun;
}
function saveFun() { const { r, cats, prices, useLoc } = ui.fun; localStorage.setItem(FUN_KEY, JSON.stringify({ v: 2, r, cats, prices, useLoc })); }
const funDay = (s) => s.day || today();
function funOrigin(s) {
  if (s.useLoc && ui.funLoc) return { lat: ui.funLoc.lat, lon: ui.funLoc.lon, label: 'your location' };
  const zip = (store.doc.family.zip || '44118').trim();
  const g = ui.funGeo && ui.funGeo.zip === zip ? ui.funGeo : null;
  if (!g) { loadFunGeo(zip); return null; }
  return g.ok ? g : { error: g.error || 'That zip code wasn’t found. Check it in Settings.' };
}
async function loadFunGeo(zip) {
  if (ui.funGeoLoading === zip) return; ui.funGeoLoading = zip;
  const key = 'homebase.fun.geo.' + zip;
  try { const c = JSON.parse(localStorage.getItem(key)); if (c && c.ok) { ui.funGeo = { ...c, zip }; ui.funGeoLoading = null; rerender(); return; } } catch {}
  try { const r = await fetch('/api/fun/geo?zip=' + encodeURIComponent(zip)); const d = await r.json(); ui.funGeo = { ...d, zip }; if (d.ok) localStorage.setItem(key, JSON.stringify(d)); }
  catch { ui.funGeo = { ok: false, zip, error: 'Couldn’t look up the zip code (offline?).' }; }
  ui.funGeoLoading = null; rerender();
}
const allCatIds = () => funCats().map(([k]) => k);
const funSelCats = (s) => (s.cats == null ? allCatIds() : s.cats.filter((c) => allCatIds().includes(c)));
function funSearchCats(s) {
  const c = funSelCats(s);
  return c.length ? c : allCatIds();
}
function loadFunPlaces(o, s) {
  const cats = funSearchCats(s);
  const key = `${o.lat.toFixed(2)},${o.lon.toFixed(2)}|${s.r}|${[...cats].sort().join(',')}`;
  if (ui.funRes && ui.funRes.key === key) return ui.funRes;
  const cacheKey = 'homebase.fun.res.' + key;
  try { const c = JSON.parse(localStorage.getItem(cacheKey)); if (c && Date.now() - c.at < 12 * 3600e3) { ui.funRes = { key, ...c }; return ui.funRes; } } catch {}
  ui.funRes = { key, loading: true, places: [], done: 0, total: cats.length };
  const merged = new Map(); const sources = {};
  const round = (want, n) => fetch(`/api/fun/places?lat=${o.lat}&lon=${o.lon}&r=${s.r}&cats=${want.join(',')}`).then((r) => r.json()).then((d) => {
    if (ui.funRes.key !== key) return;
    if (!d.ok) throw new Error(d.error || 'search failed');
    for (const pl of d.places || []) { const k = pl.id; const cur = merged.get(k); merged.set(k, cur ? { ...cur, cats: [...new Set([...(cur.cats || []), ...(pl.cats || [])])] } : pl); }
    Object.assign(sources, d.sources || {});
    const pend = (d.pending || []).filter((c) => want.includes(c));
    const places = [...merged.values()].sort((a, b) => a.mi - b.mi);
    if (pend.length && pend.length < want.length && n < 8) {
      ui.funRes = { key, loading: true, partial: true, places, sources, done: cats.length - pend.length, total: cats.length }; rerender();
      return round(pend, n + 1);
    }
    const v = { places, sources, at: Date.now() };
    ui.funRes = { key, ...v };
    if (places.length && !pend.length) { try { localStorage.setItem(cacheKey, JSON.stringify(v)); } catch {} }
    rerender();
  });
  round(cats, 0).catch(() => { if (ui.funRes.key === key) { ui.funRes = merged.size ? { key, places: [...merged.values()].sort((a, b) => a.mi - b.mi), sources, at: 0 } : { key, places: [], error: 'Couldn’t reach the places search. Try again in a minute.', at: 0 }; rerender(); } });
  return ui.funRes;
}
function loadFunWeather(o) {
  const k = `${o.lat.toFixed(1)},${o.lon.toFixed(1)}`;
  if (ui.funWx && ui.funWx.k === k && Date.now() - ui.funWx.at < 3 * 3600e3) return ui.funWx;
  if (ui.funWxLoading === k) return null; ui.funWxLoading = k;
  fetch(`https://api.open-meteo.com/v1/forecast?latitude=${o.lat}&longitude=${o.lon}&daily=weather_code,precipitation_probability_max&timezone=auto&forecast_days=7`)
    .then((r) => r.json()).then((d) => { ui.funWx = { k, at: Date.now(), daily: d.daily }; ui.funWxLoading = null; rerender(); })
    .catch(() => { ui.funWx = { k, at: Date.now(), daily: null }; ui.funWxLoading = null; });
  return null;
}
const funSavedOf = (p) => store.get('funSaved', 'fun:' + p.id);
const funRow = (p, s) => {
  const info = p.info || fun.placeInfo(p);
  const sv = funSavedOf(p);
  const price = fun.priceText(info);
  const est = info.price != null && !info.priceKnown;
  const ages = info.adult ? '21+' : '';   // no audience step: only the 21+ places are marked
  const cat = fun.FUN_CATS.find(([k]) => (p.cats || [p.cat]).includes(k));
  return `<li class="fun-row">
    <a class="fun-main" href="${esc(fun.mapsUrl(p, APPLE))}" target="_blank" rel="noopener" aria-label="${esc(p.name)}, open in ${APPLE ? 'Apple' : 'Google'} Maps">
      <span class="fun-ic" aria-hidden="true">${icon(cat && /libr|museum|learn/.test(cat[0]) ? 'book' : cat && /park|garden|outdoor/.test(cat[0]) ? 'leaf' : 'ticket', 28)}</span>
      <span class="t"><b>${esc(p.name)}</b><span class="fun-addr">${esc(p.address || 'Address not listed')}${p.approx ? ' (approx.)' : ''}</span>
      <span class="fun-meta">${p.mi != null ? `<span>${p.mi} mi</span>` : ''}${ages ? `<span title="Estimated from the type of place">${esc(ages)}</span>` : ''}${info.indoor ? '<span>Indoor</span>' : ''}${p.cat === 'kosher' || (p.cats || []).includes('kosher') ? '<span>Listed as kosher · check the hechsher</span>' : ''}${sv && sv.been ? `<span class="fun-been">✓ Been${sv.rating ? ' · ' + '★'.repeat(sv.rating) : ''}</span>` : ''}</span></span>
      <span class="fun-price ${est ? 'est' : ''}" title="${est ? 'Estimated from the type of place' : ''}">${esc(price)}${est ? '<small>est.</small>' : ''}</span>
    </a>
    <div class="fun-acts">
      <button class="x-pill fun-save ${sv && sv.fav ? 'on' : ''}" data-act="fun-fav" data-id="${esc(p.id)}" aria-pressed="${!!(sv && sv.fav)}" aria-label="Save ${esc(p.name)}">${icon('heart', 21)}<span class="sr">${sv && sv.fav ? 'Saved' : 'Save'}</span></button>
      <button class="icon-sm ${sv && sv.been ? 'on' : ''}" data-act="fun-been" data-id="${esc(p.id)}" aria-label="Been there">${icon('check', 20)}</button>
      <button class="x-link fun-plan" data-act="fun-cal" data-id="${esc(p.id)}" aria-label="Plan ${esc(p.name)} on the calendar">+ Plan</button>
      <a class="icon-sm map-alt" href="${esc(fun.mapsUrl(p, !APPLE))}" target="_blank" rel="noopener" aria-label="Open in ${APPLE ? 'Google' : 'Apple'} Maps">${icon('map', 20)}</a>
    </div></li>`;
};
function funCtx(s, w) {
  return { cats: funCats(), today: today(), days: [...Array(7)].map((_, i) => addDays(today(), i)), wet: !!(w && w.wet),
    dayLabel: (d) => (d === today() ? 'Today' : d === addDays(today(), 1) ? 'Tomorrow' : fmtDate(d, { weekday: 'long', month: 'short', day: 'numeric' })) };
}
function funWeather(s) {
  const o = funOrigin(s);
  const wx = o && !o.error ? loadFunWeather(o) : null;
  return { o, w: wx && wx.daily ? fun.wetDay(wx.daily, funDay(s)) : null };
}
function viewFun() {
  const s = funState();
  const { o, w } = funWeather(s);
  const day = funDay(s);
  const ctx = funCtx(s, w);
  const io = fun.funIo(s, ctx);
  let res = null, list = [];
  if (s.view === 'saved') {
    list = store.list('funSaved').filter((x) => x.fav || x.been).map((x) => ({ ...x.place, saved: x, mi: o && !o.error && x.place ? Math.round(fun.milesBetween(o.lat, o.lon, x.place.lat, x.place.lon) * 10) / 10 : null })).filter((p) => p && p.name)
      .map((p) => ({ ...p, info: fun.placeInfo(p) })).sort((a, b) => (a.mi ?? 1e9) - (b.mi ?? 1e9));
  } else if (o && !o.error) {
    res = loadFunPlaces(o, s);
    list = fun.funFilter(res.places || [], { cats: funSearchCats(s), prices: s.prices, io });
  }
  ui.funList = list;
  if (!fun.FUN_BAR_KEYS.includes(ui.funOpen)) ui.funOpen = null;
  const open = ui.funOpen;
  const savedN = store.list('funSaved').filter((x) => x.fav || x.been).length;
  // Clean UI (Option 3 + one Filter button): every filter lives in one panel; options apply as you tap them.
  const nSet = fun.funActiveCount(s, ctx);
  const from = o && !o.error ? (s.useLoc && ui.funLoc ? 'your location' : (o.label || store.doc.family.zip)) : (store.doc.family.zip || '44118');
  const section = (key) => `<h3>${esc(fun.FUN_PANEL_NAMES[key])}${key === 'dist' ? ` <span style="text-transform:none;letter-spacing:0;font-weight:600">· from ${esc(from)}</span>` : ''}</h3>${key === 'io' && ctx.wet ? `<p class="small muted fun-panel-note">${w.snow ? '❄️ Snow' : '🌧️ Rain'} likely, so indoor places come first unless you pick another.</p>` : ''}
      <div class="fun-opts">${fun.funOptions(key, s, ctx).map((x) => `<button type="button" class="x-pill ${x.sel ? 'on' : ''}" data-act="fun-pick" data-f="${key}" data-v="${esc(x.v)}" aria-pressed="${x.sel}">${x.loc ? icon('locate', 16) + ' ' : x.icon ? x.icon + ' ' : ''}${esc(x.label)}</button>`).join('')}</div>`;
  const panel = ui.funPanel ? `<div class="x-filter" id="fun-panel" role="group" aria-label="Filters">
      ${['dist', 'cat', 'price', 'when', 'io'].map(section).join('')}
      <h3>Show</h3><div class="fun-opts"><button type="button" class="x-pill ${s.view === 'saved' ? 'on' : ''}" data-act="fun-saved" aria-pressed="${s.view === 'saved'}">${icon('heart', 14)} Saved only${savedN ? ` (${savedN})` : ''}</button></div>
      <div class="x-filter-acts"><button type="button" class="btn small ghost" data-act="fun-clear">Reset</button><button type="button" class="x-btn" data-act="fun-filter">Apply</button></div></div>` : '';
  const bar = `<div class="x-fun-bar"><button type="button" class="x-pill ${nSet ? 'on' : ''}" id="fun-filter-btn" data-act="fun-filter" aria-expanded="${!!ui.funPanel}" aria-controls="fun-panel">${icon('filter', 16)} ${esc(fun.funFilterLabel(nSet))}</button></div>`;
  const surprise = `<button type="button" class="btn primary page-action" data-act="fun-surprise" ${list.length ? '' : 'disabled'}>${icon('sparkles', 18)} Surprise us</button>`;
  const pick = ui.funSurprise ? list.find((p) => p.id === ui.funSurprise) : null;
  const srcNote = res && res.sources ? Object.values(res.sources).map((x) => x.source).filter((x, i, a) => x && x !== 'none' && a.indexOf(x) === i) : [];
  return `<div class="fun${ui.funPanel ? ' filtering' : ''}">
  <section class="fun-top">
    ${bar}${xSeg('fun-view', s.view === 'saved' ? 'saved' : 'today', [['today', 'Discover'], ['saved', 'Saved']], 'Activities view')}
    ${panel}
  </section>
  ${pick ? `<section class="x-card x-surprise"><header class="x-head"><h2>Surprise pick</h2><button type="button" class="x-link small" data-act="fun-surprise">Another →</button></header><ul class="fun-list x-body">${funRow(pick, s)}</ul></section>` : ''}
  ${w && w.wet && io === 'indoor' && !s.indoor && s.view !== 'saved' ? `<div class="banner fun-rain" role="status"><span>${w.snow ? '❄️ Snow' : '🌧️ Rain'} likely ${day === today() ? 'today' : fmtDate(day, { weekday: 'long' })}${w.chance != null ? ` (${w.chance}%)` : ''}. Showing indoor places.</span></div>` : ''}
  <section class="card fun-results" aria-live="polite">
    ${o && o.error ? `<p class="empty">${esc(o.error)}</p>` : !o && s.view !== 'saved' ? '<p class="empty">Finding your area…</p>'
      : res && res.loading && !list.length ? `<p class="empty">Searching nearby places…${res.total > 3 ? ` (${res.done || 0} of ${res.total} kinds)` : ''}</p>`
      : res && res.error ? `<p class="empty">${esc(res.error)} <button class="btn small" data-act="fun-retry">Retry</button></p>`
      : list.length ? `<p class="small muted fun-count">${list.length} place${list.length === 1 ? '' : 's'}${s.view === 'saved' ? ' saved' : ' · nearest first'}</p>${res && res.loading ? `<p class="small muted fun-count">Still searching… ${res.done} of ${res.total} kinds of places so far</p>` : ''}<ul class="fun-list">${list.slice(0, s.shown || 30).map((p) => funRow(p, s)).join('')}</ul>${list.length > (s.shown || 30) ? `<button class="btn fun-more" data-act="fun-more">Load more (${list.length - (s.shown || 30)} more)</button>` : ''}${list.length < 5 && s.r < 50 && s.view !== 'saved' ? `<p class="small muted fun-hint" style="margin-top:8px">Only a few places are listed this close. <button class="btn small" data-act="fun-r" data-v="${fun.DISTANCES.find((d) => d > s.r)}">Try ${fun.DISTANCES.find((d) => d > s.r)} miles</button></p>` : ''}`
      : `<p class="empty">${s.view === 'saved' ? 'Nothing saved yet. Tap the heart on a place to save it, or the check when you’ve been.' : 'No places match. Try a bigger distance, another category, or another price.'}</p>`}
    ${surprise}<p class="small muted fun-foot">Places from OpenStreetMap${srcNote.length ? ` (${esc(srcNote.join(', '))})` : ''}. Prices marked “est.” are estimates by type of place, not the venue’s own. Tap a place to open it in ${APPLE ? 'Apple' : 'Google'} Maps; the map button opens ${APPLE ? 'Google' : 'Apple'} Maps.</p>
  </section></div>`;
}
const funPlaceById = (id) => (ui.funList || []).find((p) => p.id === id) || store.get('funSaved', 'fun:' + id)?.place;
const funPlain = (p) => ({ id: p.id, name: p.name, address: p.address || '', lat: p.lat, lon: p.lon, cat: p.cat, cats: p.cats, tags: p.tags || {} });
function funBeenSheet(p) {
  const sv = funSavedOf(p) || {};
  const d = sheet(`<h2><span class="h-ic">${icon('check', 20)}</span>${esc(p.name)}</h2><p class="small muted" style="margin:-6px 0 0">${esc(p.address || '')}</p>
    <div class="field"><span>How was it?</span><div class="stars-pick" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}" ${sv.rating === n ? 'checked' : ''}><span aria-label="${n} star${n > 1 ? 's' : ''}">★</span></label>`).join('')}</div></div>
    <label class="field">Note (optional) <textarea name="note" rows="2" placeholder="e.g. Great for toddlers, bring socks">${esc(sv.note || '')}</textarea></label>
    <div class="sheet-actions">${sv.been ? '<button class="btn danger" value="unbeen" formnovalidate>Not been</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      const base = { ...(sv.id ? sv : {}), id: 'fun:' + p.id, place: funPlain(p) };
      if (action === 'unbeen') { store.upsert('funSaved', { ...base, been: false, rating: 0, note: '' }); return; }
      store.upsert('funSaved', { ...base, been: true, beenOn: sv.beenOn || today(), rating: Number(f.get('rating')) || 0, note: String(f.get('note') || '').trim().slice(0, 500) });
      toast('Saved ✓');
    });
  d.querySelector('.stars-pick').addEventListener('change', () => {
    const v = Number(new FormData(d.querySelector('form')).get('rating'));
    d.querySelectorAll('.stars-pick label').forEach((l, i) => l.classList.toggle('on', i < v));
  });
  d.querySelector('.stars-pick').dispatchEvent(new Event('change'));
}

// ---------------------------------------------------------------- v1.5: leftovers + "What can I make?"
function leftoversCard(home = false) {
  const t = today();
  const all = store.list('leftovers').filter((l) => !l.done).map((l) => ({ l, st: x15.leftoverStatus(l, t) })).sort((a, b) => a.st.left - b.st.left);
  const list = home ? all.filter((x) => x.st.level !== 'ok') : all;
  if (home && !list.length) return '';
  if (!home) return `<div class="leftover-board">${list.map(({ l, st }) => sw.swipeRow(l.id, l.name, `<article class="leftover-tile ${st.level}"><button type="button" class="leftover-open" data-act="edit-leftover" data-id="${esc(l.id)}" aria-label="Edit ${esc(l.name)}"><span class="leftover-symbol">${icon('utensils', 38)}</span><span><b>${esc(l.name)}</b><small>Made ${esc(fmtDate(l.made, { weekday: 'long' }))}</small><small>${esc(st.label)}</small></span>${icon('chevron', 18)}</button><button type="button" class="leftover-used" data-act="leftover-done" data-id="${esc(l.id)}" aria-label="Mark ${esc(l.name)} used">Mark used</button></article>`, 'div', 'lo-swipe')).join('') || '<p class="empty">No leftovers in the fridge. Save one for a reminder before it goes bad.</p>'}</div><button type="button" class="meal-primary" data-act="new-leftover">${icon('plus', 28)}<span>Add leftover<small>Save for later</small></span></button>`;
  return `<section class="card leftovers-card" ${home ? cardAttrs('leftovers') : 'style="margin-bottom:12px"'}><h2><span class="h-ic">${icon('clock', 20)}</span>Leftovers${home ? ' to use soon' : ''} ${home ? '' : '<button class="btn small" style="margin-left:auto" data-act="new-leftover">+ Leftover</button>'}</h2>
    ${list.length ? `<ul class="items">${list.map(({ l, st }) => `<li class="item lo ${st.level}"><span class="t"><b>${esc(l.name)}</b><span>${esc(st.label)} · made ${esc(fmtDate(l.made, { weekday: 'short', month: 'short', day: 'numeric' }))}</span></span>${st.level !== 'ok' ? `<span class="lo-dot ${st.level}" aria-hidden="true"></span>` : ''}<button class="btn small ghost" data-act="leftover-done" data-id="${l.id}">Used</button><button class="x" data-act="edit-leftover" data-id="${l.id}" aria-label="Edit ${esc(l.name)}">${icon('edit', 16)}</button></li>`).join('')}</ul>` : '<p class="empty" style="padding:0">No leftovers in the fridge. Add one to get a reminder before it goes bad.</p>'}
  </section>`;
}
function leftoverSheet(l) {
  const isNew = !l; const t = today();
  l = l || { name: '', made: t, useBy: '' };
  const d = sheet(`<h2>${isNew ? 'Add a leftover' : 'Edit leftover'}</h2>
    <label class="field">What <input type="text" name="name" value="${esc(l.name)}" required placeholder="e.g. Chicken soup" list="lo-meals" autocomplete="off"><datalist id="lo-meals">${store.list('meals').map((m) => `<option value="${esc(m.name)}">`).join('')}</datalist></label>
    <div class="grid two"><label class="field">Made <input type="date" name="made" value="${esc(l.made)}" max="${t}"></label><label class="field">Use by <input type="date" name="useBy" value="${esc(l.useBy || x15.defaultUseBy(l.name, l.made))}"></label></div>
    <p class="small muted" style="margin:-4px 0 0">Use-by starts at 3 days for meat, fish, dairy, rice and soups, 4 for everything else. Change it if you like.</p>
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      if (action === 'delete') { store.remove('leftovers', l.id); return; }
      const name = String(f.get('name')).trim(); if (!name) return false;
      const made = String(f.get('made') || t);
      store.upsert('leftovers', { ...(isNew ? {} : l), name, made, useBy: String(f.get('useBy') || x15.defaultUseBy(name, made)), done: false });
      toast(isNew ? 'Leftover added' : 'Saved');
    });
  const form = d.querySelector('form'); let touched = !isNew;
  form.useBy.addEventListener('input', () => { touched = true; });
  const auto = () => { if (!touched) form.useBy.value = x15.defaultUseBy(form.name.value, form.made.value || t); };
  form.name.addEventListener('input', auto); form.made.addEventListener('change', auto);
}
function canMakeSheet() {
  const HAVE_KEY = 'homebase.have.v1';
  let have = []; try { have = JSON.parse(localStorage.getItem(HAVE_KEY)) || []; } catch {}
  const all = [...new Map(store.list('meals').flatMap((m) => m.ingredients || []).map((i) => [glist.normName(glist.parseIng(i).name), glist.parseIng(i).name])).values()].sort((a, b) => a.localeCompare(b));
  const d = sheet(`<h2>${icon('search', 20)} What can I make?</h2>
    <label class="field">What do you have? <span class="small muted">type, comma between items, or tick below</span><input type="text" id="have-in" value="${esc(have.join(', '))}" placeholder="e.g. eggs, tomatoes, feta" autocomplete="off"></label>
    <div class="chips have-chips">${all.slice(0, 80).map((i) => `<button type="button" class="pill ${have.some((h) => glist.normName(h) === glist.normName(i)) ? 'sel' : ''}" data-have="${esc(i)}">${esc(i)}</button>`).join('')}</div>
    <div id="can-list" class="grid" style="gap:6px;margin-top:6px"></div>
    <div class="sheet-actions"><button class="btn ghost" value="clear" formnovalidate>Clear</button><span class="spacer"></span><button class="btn primary" value="cancel" formnovalidate>Done</button></div>`,
    (f, action) => { if (action === 'clear') { localStorage.removeItem(HAVE_KEY); return; } });
  const inp = d.querySelector('#have-in');
  const cur = () => inp.value.split(',').map((x) => x.trim()).filter(Boolean);
  const draw = () => {
    const h = cur(); localStorage.setItem(HAVE_KEY, JSON.stringify(h));
    d.querySelectorAll('[data-have]').forEach((b) => b.classList.toggle('sel', h.some((x) => glist.normName(x) === glist.normName(b.dataset.have))));
    const ranked = h.length ? x15.rankRecipes(store.list('meals'), h) : [];
    d.querySelector('#can-list').innerHTML = !h.length ? '<p class="empty">Add what you have and recipes show here, best match first.</p>'
      : ranked.length ? ranked.slice(0, 25).map((x) => `<button type="button" class="item can-row" data-can="${x.recipe.id}"><span class="t"><b>${esc(x.recipe.name)}</b><span>${x.missing.length ? `missing: ${x.missing.length} · ${esc(x.missing.map((i) => glist.parseIng(i).name).join(', '))}` : 'you have everything'}</span></span><span class="pill ${x.missing.length ? '' : 'sel'}">${x.have}/${x.total}</span></button>`).join('')
      : '<p class="empty">No recipe uses those. Try another ingredient.</p>';
  };
  inp.addEventListener('input', draw);
  d.querySelector('.have-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-have]'); if (!b) return; const h = cur(); const k = glist.normName(b.dataset.have); const i = h.findIndex((x) => glist.normName(x) === k); if (i >= 0) h.splice(i, 1); else h.push(b.dataset.have); inp.value = h.join(', '); draw(); });
  d.querySelector('#can-list').addEventListener('click', (e) => { const b = e.target.closest('[data-can]'); if (!b) return; const m = store.get('meals', b.dataset.can); if (m) recipeViewSheet(m); });
  draw();
}

function inventorySheet(id) {
  const current = id ? store.get('inventory', id) : null;
  if (id && !current) return;
  sheet(`<h2>${current ? 'Edit inventory item' : 'Add inventory item'}</h2>
    <label class="field">Name <input name="name" required maxlength="80" value="${esc(current?.name || '')}" placeholder="e.g. eggs"></label>
    <label class="field">Quantity <input name="quantity" maxlength="60" value="${esc(current?.quantity || '')}" placeholder="e.g. 1 dozen"></label>
    <label class="field">Note <input name="note" maxlength="160" value="${esc(current?.note || '')}" placeholder="e.g. in the freezer"></label>
    <div class="sheet-actions">${current ? '<button class="btn ghost" value="delete" formnovalidate>Remove</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">${current ? 'Save' : 'Add item'}</button></div>`,
    (f, action) => {
      if (action === 'delete') { store.remove('inventory', id); toast('Removed from Inventory'); return; }
      if (action === 'cancel') return;
      const item = food.cleanInventoryItem({ name: String(f.get('name') || ''), quantity: String(f.get('quantity') || ''), note: String(f.get('note') || '') });
      if (!item) return false;
      store.upsert('inventory', { ...(current || {}), ...item }); toast(current ? 'Inventory updated' : 'Added to Inventory');
    });
}
function foodContext() {
  return {
    viewer: { role: bdViewer().role }, kosher: kosher(), categories: categories(),
    inventory: store.list('inventory').slice(0, 200).map((i) => ({ name: i.name || '', quantity: i.quantity || '', note: i.note || '' })),
    recipes: store.list('meals').slice(0, 120).map((m) => ({ name: m.name || '', ingredients: (m.ingredients || []).slice(0, 80) })),
  };
}
function foodError(error) {
  const messages = { sync: 'Turn on family sync before using Food Dump.', credits: 'The kitchen helper is out of credits. Please try again later.', busy: 'The kitchen helper is busy. Please try again in a moment.', unclear: 'I could not understand that. Try a clearer picture, recording or recipe.', 'too long': 'That recording is too long. Please choose a shorter one.', ai: 'The kitchen helper could not answer. Please try again.', server: 'Something went wrong. Please try again.', 'bad request': 'That Food Dump request could not be used.' };
  return messages[error] || (typeof error === 'string' && !['bad request', 'server'].includes(error) ? error : 'Food Dump could not finish. Please try again.');
}
async function foodCall(mode, fill) {
  if (session?.mode !== 'cloud' || !session.vaultId) throw new Error(foodError('sync'));
  const body = new FormData(); body.set('mode', mode); body.set('context', JSON.stringify(foodContext()));
  if (fill) await fill(body);
  const res = await fetch('/api/food-dump', { method: 'POST', headers: { 'x-homebase-vault': session.vaultId }, body });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(foodError(data?.error));
  return data.result;
}
function foodDumpSheet(mode, preset = '') {
  const def = food.foodMode(mode);
  if (!def || bdViewer().role === 'child') return;
  if (mode === 'suggest') return foodSuggestSheet();
  const inventory = mode === 'inventory', voice = mode === 'voice';
  if (voice) FOOD_REC.blob = null;
  const d = sheet(`<h2>${icon(def.icon, 21)} ${esc(def.name)}</h2>
    <p class="small muted">${inventory ? 'Take a picture or short video of the fridge, freezer or pantry. You will review every item before it is saved.' : voice ? 'Record or choose a recipe spoken aloud. You will review the recipe before it is saved.' : mode === 'url' ? 'Paste a recipe page address. You will review the recipe before it is saved.' : 'Take or choose a picture of a recipe. You will review it before it is saved.'}</p>
    ${inventory ? '<label class="field">Fridge, freezer or pantry <input type="file" name="media" accept="image/*,video/*" required></label>' : mode === 'photo' ? '<label class="field">Recipe picture <input type="file" name="image" accept="image/*" required></label>' : voice ? '<label class="field">Recording <input type="file" name="audio" accept="audio/*"></label><div class="food-record"><button class="btn small" type="button" data-food-record>Start recording</button><span class="small muted" data-food-record-status></span></div>' : '<label class="field">Recipe web address <input type="url" name="url" required placeholder="https://…" value="' + esc(preset) + '"></label>'}
    <p class="small food-status" data-food-status aria-live="polite"></p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">${inventory ? 'Look for food' : voice ? 'Create recipe' : 'Read recipe'}</button></div>`,
    (f, action, form) => { if (action === 'cancel') return; foodSubmit(d, form, mode); return false; });
  if (voice) {
    d.addEventListener('click', (e) => { if (e.target.closest('[data-food-record]')) foodRecordToggle(d); });
    d.addEventListener('close', () => foodRecordStop(), { once: true });
  }
  return d;
}
async function foodSubmit(d, form, mode) {
  const save = form.querySelector('button[value="save"]'); const status = d.querySelector('[data-food-status]');
  if (save) save.disabled = true; if (status) status.textContent = mode === 'suggest' ? 'Finding ideas…' : 'Reading…';
  try {
    const result = await foodCall(mode, async (body) => {
      if (mode === 'inventory') {
        const file = form.querySelector('[name="media"]')?.files?.[0];
        if (!file) throw new Error('Choose a picture or video first.');
        const frames = await foodMedia.prepareFoodMedia(file);
        frames.forEach((frame, i) => body.append('images', frame, `kitchen-${i + 1}.jpg`));
      } else if (mode === 'photo') {
        const file = form.querySelector('[name="image"]')?.files?.[0];
        if (!file) throw new Error('Choose a recipe picture first.');
        body.append('image', await foodMedia.prepareFoodMedia(file).then((x) => x[0]), 'recipe.jpg');
      } else if (mode === 'voice') {
        const file = form.querySelector('[name="audio"]')?.files?.[0];
        const audio = FOOD_REC.blob || file;
        if (!audio) throw new Error('Choose a recording or record one first.');
        if (audio.size < 1024) throw new Error('That recording is too short. Try again.');
        body.append('audio', audio, 'recipe.webm');
      } else if (mode === 'url') body.set('url', String(form.querySelector('[name="url"]')?.value || '').trim());
    });
    d.close();
    if (mode === 'voice') FOOD_REC.blob = null;
    if (mode === 'inventory') foodInventoryReview(result);
    else foodRecipeReview(result);
  } catch (error) {
    if (status) status.textContent = error.message || foodError('server');
    if (save) save.disabled = false;
  }
}
function foodInventoryReview(result) {
  const rows = food.inventoryReview(result?.items, store.list('inventory'));
  if (!rows.length) { toast('I could not recognize any food. Try a clearer picture.'); return; }
  const d = sheet(`<h2>Review Inventory</h2><p class="small muted">Only checked items are saved. Matching items already on hand are marked.</p>
    <div class="food-review-list">${rows.map((r, i) => `<label class="food-review-row ${r.already ? 'is-duplicate' : ''}"><input type="checkbox" data-food-item="${i}" ${r.on ? 'checked' : ''} ${r.already ? 'disabled' : ''}><span><b>${esc(r.name)}</b><small>${esc([r.quantity, r.note, r.already ? 'Already in Inventory' : r.update ? 'Updates the matching item' : ''].filter(Boolean).join(' · '))}</small></span></label>`).join('')}</div>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save" data-food-save>Approve & save</button></div>`,
    (f, action, form) => {
      if (action === 'cancel') return;
      const picked = rows.filter((r, i) => form.querySelector(`[data-food-item="${i}"]`)?.checked);
      picked.forEach((r) => { const old = r.existingId ? store.get('inventory', r.existingId) || {} : {}; store.upsert('inventory', { ...old, id: r.existingId || undefined, name: r.name, quantity: r.quantity || old.quantity || '', note: r.note || old.note || '' }); });
      toast(picked.length ? `Saved ${picked.length} inventory item${picked.length === 1 ? '' : 's'}` : 'Nothing saved');
    });
  const update = () => { const n = d.querySelectorAll('[data-food-item]:checked:not(:disabled)').length; const b = d.querySelector('[data-food-save]'); if (b) { b.disabled = !n; b.textContent = n ? `Approve & save (${n})` : 'Nothing selected'; } };
  d.addEventListener('change', update); update();
}
function foodRecipeReview(result) {
  const original = food.cleanRecipe(result, result?.source || '');
  if (!original) { toast('I could not read a recipe. Try a clearer picture, recording or page.'); return; }
  sheet(`<h2>Review recipe</h2><p class="small muted">Nothing is saved until you approve this recipe.</p>
    <label class="field">Recipe name <input name="name" required maxlength="120" value="${esc(original.name)}"></label>
    <label class="field">Ingredients <textarea name="ingredients" rows="7">${esc(original.ingredients.join('\n'))}</textarea></label>
    <label class="field">Directions <textarea name="directions" rows="7">${esc(original.directions)}</textarea></label>
    <div class="form-row"><label class="field">Servings <input name="serves" maxlength="40" value="${esc(original.serves)}"></label><label class="field">Category <input name="category" maxlength="40" value="${esc(original.category)}" list="food-categories"></label></div>
    <datalist id="food-categories">${categories().map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>
    <label class="field">Type <select name="kind"><option value="">Not specified</option>${['meat', 'dairy', 'pareve'].map((k) => `<option value="${k}" ${original.kind === k ? 'selected' : ''}>${k === 'pareve' ? 'Parve' : k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></label>
    ${original.source ? `<p class="small"><a href="${esc(original.source)}" target="_blank" rel="noopener">Open recipe source</a></p>` : ''}
    ${result?.heard ? `<details class="small"><summary>What I heard</summary><p>${esc(result.heard)}</p></details>` : ''}
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Approve & save</button></div>`,
    (f, action) => {
      if (action === 'cancel') return;
      const recipe = food.cleanRecipe({ name: String(f.get('name') || ''), ingredients: String(f.get('ingredients') || '').split('\n'), directions: String(f.get('directions') || ''), serves: String(f.get('serves') || ''), category: String(f.get('category') || ''), kind: String(f.get('kind') || ''), source: original.source });
      if (!recipe) return false;
      ui.mealTab = 'recipes';
      store.upsert('meals', { name: recipe.name, ingredients: recipe.ingredients, directions: recipe.directions, serves: recipe.serves, category: recipe.category, kind: recipe.kind, source: recipe.source });
      rerender(); toast('Recipe saved');
    });
}
function foodSuggestSheet() {
  const have = store.list('inventory').map((i) => i.name).filter(Boolean);
  const ranked = have.length ? x15.rankRecipes(store.list('meals'), have) : [];
  const d = sheet(`<h2>${icon('sparkles', 21)} What’s Cooking?</h2><p class="small muted">Your recipes are ranked against Inventory first. Online ideas are optional and always show their source.</p>
    <div class="food-suggest-section"><h3>From your recipes</h3>${!have.length ? '<p class="empty">Add a few items to Inventory first.</p>' : ranked.length ? ranked.slice(0, 12).map((x) => `<button class="food-suggest-row" type="button" data-food-local="${esc(x.recipe.id)}"><span><b>${esc(x.recipe.name)}</b><small>${x.missing.length ? `${x.missing.length} missing` : 'You have everything'}</small></span><strong>${x.have}/${x.total}</strong></button>`).join('') : '<p class="empty">No close recipe matches yet.</p>'}</div>
    <div class="food-suggest-section"><h3>Online ideas</h3><button class="btn small" type="button" data-food-online ${have.length ? '' : 'disabled'}>${icon('search', 15)} Find online ideas</button><div id="food-online-results" aria-live="polite"></div></div>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Done</button></div>`, () => {});
  d.addEventListener('click', async (e) => {
    const local = e.target.closest('[data-food-local]');
    if (local) { const m = store.get('meals', local.dataset.foodLocal); d.close(); if (m) recipeViewSheet(m); return; }
    const imported = e.target.closest('[data-food-import]');
    if (imported) { const url = imported.dataset.foodImport; d.close(); foodDumpSheet('url', url); return; }
    const button = e.target.closest('[data-food-online]');
    if (!button) return;
    button.disabled = true; button.textContent = 'Finding ideas…';
    try {
      const result = await foodCall('suggest');
      const ideas = food.cleanSuggestions(result?.suggestions);
      d.querySelector('#food-online-results').innerHTML = ideas.length ? ideas.map((x) => `<div class="food-online-row"><a href="${esc(x.url)}" target="_blank" rel="noopener"><b>${esc(x.name)}</b>${x.reason ? `<small>${esc(x.reason)}</small>` : ''}</a><button class="btn small" type="button" data-food-import="${esc(x.url)}">Review for Recipes</button></div>`).join('') : '<p class="empty">No online ideas found.</p>';
      button.textContent = 'Find more ideas'; button.disabled = false;
    } catch (error) { d.querySelector('#food-online-results').innerHTML = `<p class="food-status">${esc(error.message)}</p>`; button.textContent = 'Try again'; button.disabled = false; }
  });
}
const FOOD_REC = { rec: null, stream: null, chunks: [], blob: null, timer: null };
async function foodRecordToggle(d) {
  const button = d.querySelector('[data-food-record]'); const status = d.querySelector('[data-food-record-status]');
  if (FOOD_REC.rec?.state === 'recording') { FOOD_REC.rec.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { if (status) status.textContent = 'Recording is not available here. Choose a recording instead.'; return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream); FOOD_REC.rec = rec; FOOD_REC.stream = stream; FOOD_REC.chunks = []; FOOD_REC.blob = null;
    rec.ondataavailable = (e) => { if (e.data.size) FOOD_REC.chunks.push(e.data); };
    rec.onstop = () => {
      FOOD_REC.blob = new Blob(FOOD_REC.chunks, { type: rec.mimeType || 'audio/webm' });
      stream.getTracks().forEach((t) => t.stop()); FOOD_REC.stream = null; FOOD_REC.rec = null;
      if (FOOD_REC.timer) clearTimeout(FOOD_REC.timer);
      if (button) button.textContent = 'Record again'; if (status) status.textContent = 'Recording ready to review.';
    };
    rec.start(); if (button) button.textContent = 'Stop recording'; if (status) status.textContent = 'Recording…';
    FOOD_REC.timer = setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, 300000);
  } catch { if (status) status.textContent = 'Microphone access was not available. Choose a recording instead.'; }
}
function foodRecordStop() {
  if (FOOD_REC.rec?.state === 'recording') FOOD_REC.rec.stop();
  FOOD_REC.stream?.getTracks().forEach((t) => t.stop()); FOOD_REC.stream = null;
  if (FOOD_REC.timer) clearTimeout(FOOD_REC.timer);
}

// "Copy from last year": the holiday's meals, foods, to-dos (unticked) and guests on new dates.
function copyHolidaySheet(h) {
  const next = (() => { const [y, m, d] = h.start.split('-').map(Number); const t = today(); let yy = y + 1; let iso = `${yy}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; while (iso < t) { yy++; iso = `${yy}-${iso.slice(5)}`; } return iso; })();
  const nPlans = store.list('mealPlan').filter((p) => p.holidayId === h.id).length; const nTodos = store.list('todos').filter((t) => t.listId === `hol:${h.id}`).length;
  sheet(`<h2>Copy “${esc(h.name)}”</h2><p class="small muted" style="margin:-6px 0 0">Copies ${nPlans} meal${nPlans === 1 ? '' : 's'}, ${nTodos} to-do${nTodos === 1 ? '' : 's'} (unticked) and the guest counts. Pick the new first day; the meals keep their day number.</p>
    <label class="field">Name <input type="text" name="name" value="${esc(h.name.replace(/\b(19|20)\d{2}\b/, (y) => String(Number(y) + 1)))}" required></label>
    <label class="field">First day <input type="date" name="start" value="${next}" required></label>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Copy</button></div>`,
    (f) => {
      const start = String(f.get('start') || ''); if (!start) return false;
      const { holiday, plans, todos } = x15.copyHoliday(h, store.list('mealPlan'), store.list('todos'), { id: uid(), name: String(f.get('name')).trim() || h.name, start });
      const carry=plans.some(p=>p.prep) && confirm('Keep Prep Ahead reminders on the copied meals? Their times move with the new dates.');if(!carry)plans.forEach(p=>delete p.prep);
      store.upsert('holidays', holiday); for (const p of plans) store.upsert('mealPlan', p); for (const t of todos) store.upsert('todos', t);
      toast(`Copied to ${fmtDate(start, { month: 'short', day: 'numeric', year: 'numeric' })}`);
    });
}
// Guest counts are display-only (Esti, 2026-11-08 9:46 AM: "The guest count should not be connected to anything.
// It's simply to let the user know how many guests they're hosting."). Add to list always uses each recipe as written.

// ---------------------------------------------------------------- v1.5: birthdays & anniversaries
// Profile birthdates (Settings → people, the same field Fun reads ages from) + custom dates (dates
// collection: { id, label, date, kind, heb }). Hebrew-calendar dates only with Kosher on (per person:
// m.hebBday; per custom date: heb).
function dateItems() {
  const out = [];
  for (const m of members()) if (m.birthdate) {
    out.push({ key: 'm:' + m.id, label: `${m.name}’s birthday`, date: m.birthdate, emoji: '🎂', color: m.color });
    if (kosher() && m.hebBday) out.push({ key: 'mh:' + m.id, label: `${m.name}’s Hebrew birthday`, date: m.birthdate, emoji: '🎂', color: m.color, heb: true });
  }
  for (const d of store.list('dates')) if (d.date || d.hebrewYear) {
    if (d.kind === 'yahrtzeit') { if (kosher()) out.push({ key:'d:'+d.id, label:'Yahrtzeit · '+d.label, date:d.date || '2000-01-01', emoji:'🕯', id:d.id, heb:true, yahrtzeit:true }); continue; }
    if (!d.heb || !kosher()) out.push({ key: 'd:' + d.id, label: d.label, date: d.date, emoji: d.kind === 'anniversary' ? '💍' : d.kind === 'birthday' ? '🎂' : '📌', id: d.id });
    else out.push({ key: 'd:' + d.id, label: d.label, date: d.date, emoji: d.kind === 'anniversary' ? '💍' : '🎂', id: d.id, heb: true });
  }
  return out;
}
function loadHebDates() {
  const t = today(); ui.hebNext ||= {};
  for (const x of dateItems().filter((x) => x.heb)) {
    const k = x.key + '|' + x.date + '|' + t; if (k in ui.hebNext) continue;
    ui.hebNext[k] = null;
    (x.yahrtzeit ? Promise.resolve(yahr.nextYahrtzeit(store.get('dates',x.id),t)) : hebcal.nextHebrewAnniversary(x.date, t)).then((r) => { ui.hebNext[k] = r || false; if(x.yahrtzeit && r){const rec=store.get('dates',x.id);if(rec.nextDate!==r.date)store.upsert('dates',{...rec,nextDate:r.date});} rerenderIf('home'); }).catch(() => { ui.hebNext[k] = false; });
  }
}
function datesCard() {
  const t = today(); const items = dateItems(); if (!items.length) return '';
  loadHebDates();
  const ready = items.map((x) => { if (!x.heb) return x; const r = ui.hebNext?.[x.key + '|' + x.date + '|' + t]; return r ? { ...x, nextHeb: r.date, hebLabel: r.heb, hebYears: r.years } : null; }).filter(Boolean);
  const up = x15.upcomingDates(ready, t, 5);
  if (!up.length) return '';
  return `<section class="card dates-card" aria-labelledby="h-dates" ${cardAttrs('dates')}><h2 id="h-dates"><span class="h-ic">${icon('gift', 20)}</span>Birthdays & dates</h2>
    <ul class="items">${up.map((x) => `<li class="item date-row"><span class="emo" aria-hidden="true">${x.emoji}</span><span class="t"><b>${esc(x.label)}</b><span>${esc(fmtDate(x.date === x.nextHeb ? x.date : (x.nextHeb || x.date), { weekday: 'short', month: 'short', day: 'numeric' }))}${x.heb ? ` · ${esc(x.hebLabel)}${x.hebYears ? ` · ${x.emoji === '💍' ? x.hebYears + ' years' : 'turns ' + x.hebYears}` : ''}` : x.turning ? ` · ${x.label.includes('anniversary') || x.emoji === '💍' ? x.turning + ' years' : 'turns ' + x.turning}` : ''}</span></span><span class="count ${x.days <= 7 ? 'soon' : ''}">${x.days === 0 ? 'Today!' : x.days === 1 ? 'Tomorrow' : `${x.days} days`}</span></li>`).join('')}</ul>
  </section>`;
}
function dateSheet(dt) {
  const isNew = !dt; dt = dt || { label: '', date: '', kind: 'anniversary', heb: false };
  sheet(`<h2>${isNew ? 'Add a date' : 'Edit date'}</h2>
    <label class="field">Name <input type="text" name="label" value="${esc(dt.label)}" required placeholder="e.g. Our anniversary, Bubby’s birthday"></label>
    <div class="grid two"><label class="field">Date <input type="date" name="date" value="${esc(dt.date || '')}"></label>
    <label class="field">Kind <select name="kind">${[['anniversary', 'Anniversary'], ['birthday', 'Birthday'], ['other', 'Other'], ...(kosher() ? [['yahrtzeit','Yahrtzeit']] : [])].map(([v, l]) => `<option value="${v}" ${dt.kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    ${kosher() ? `<label class="item switch-row"><span class="t"><b>Hebrew date</b><span>Count down to it on the Hebrew calendar</span></span><input type="checkbox" class="switch" name="heb" ${dt.heb ? 'checked' : ''}></label>` : ''}
    ${kosher() ? `<details ${dt.kind === 'yahrtzeit' ? 'open' : ''}><summary>Yahrtzeit details</summary><p class="small muted">Enter the Hebrew date of passing, or a civil date above. Confirm the Hebrew date before saving. Uses Hebcal’s yahrtzeit calculation; confirm your family’s observance if needed.</p><label class="check"><input type="checkbox" name="afterSunset" ${dt.afterSunset?'checked':''}>Civil date was after sunset</label><div class="grid two"><label class="field">Hebrew year <input type="number" name="hebrewYear" min="5000" max="6500" value="${dt.hebrewYear||''}"></label><label class="field">Hebrew day <input type="number" name="hebrewDay" min="1" max="30" value="${dt.hebrewDay||''}"></label></div><label class="field">Hebrew month <select name="hebrewMonth">${[[1,'Nisan'],[2,'Iyyar'],[3,'Sivan'],[4,'Tamuz'],[5,'Av'],[6,'Elul'],[7,'Tishrei'],[8,'Cheshvan'],[9,'Kislev'],[10,'Tevet'],[11,'Shvat'],[12,'Adar / Adar I'],[13,'Adar II']].map(([n,l])=>`<option value="${n}" ${Number(dt.hebrewMonth||7)===n?'selected':''}>${l}</option>`).join('')}</select></label><label class="check"><input type="checkbox" name="dateNotify" ${dt.reminderTime?'checked':''}>Remind me</label><label class="check"><input type="checkbox" name="previous" ${dt.reminderPrevious?'checked':''}>The preceding evening</label><label class="field">Reminder time <input type="time" name="dateReminderTime" value="${esc(dt.reminderTime||'19:00')}"></label></details>` : ''}
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      if (action === 'delete') { store.remove('dates', dt.id); return; }
      const label = String(f.get('label')).trim(); const date = String(f.get('date') || ''); if (!label) return false;
      let yr={};if(f.get('kind')==='yahrtzeit'){try{const input={date,afterSunset:!!f.get('afterSunset'),hebrewYear:Number(f.get('hebrewYear')),hebrewMonth:Number(f.get('hebrewMonth')),hebrewDay:Number(f.get('hebrewDay'))};const h=yahr.confirmedHebrew(input);if(!h || !confirm(`Confirm Hebrew date of passing: ${h.hebLabel}?`))return false;yr={...h,date:iso(yahr.deathDate(input).greg()),reminderTime:f.get('dateNotify')?String(f.get('dateReminderTime')||'19:00'):'',reminderPrevious:!!f.get('previous'),heb:true};const next=yahr.nextYahrtzeit(yr,today());if(next)yr.nextDate=next.date;}catch{toast('Check the Hebrew date');return false;}}else if(!date){toast('Choose a date');return false;}
      store.upsert('dates', { ...(isNew ? {} : dt), label, date, kind: String(f.get('kind') || 'other'), heb: kosher() ? !!f.get('heb') : !!dt.heb, ...yr });
      if(yr.reminderTime)enablePush(true);
      toast(isNew ? 'Date added' : 'Saved');
    });
}

// ---------------------------------------------------------------- v1.5: monthly budgets
// budgets: { id, category, amount } per month. Spending comes from YNAB (this month's activity per
// category, matched by name) when a real token is in; otherwise from manual entries (spend:
// { id, date, category, amount, note }). Amber at 80 %, red at 100 %.
const usd = (n) => money(Math.round((Number(n) || 0) * 1000)); // budgets are in dollars; money() takes YNAB milliunits
// Which budget app the Money tab reads (Esti, Nov 8: YNAB, PocketSmith, Lunch Money, Monarch, Copilot; one at a time).
const ynabOn = () => !(ynab.getMode() === 'demo' || !ynab.getToken());
function activeBudget() {
  const p = ba.getProvider();
  if (p && p !== 'ynab' && ba.isConnected(p)) return p;
  return ynabOn() ? 'ynab' : 'demo';
}
const ynabLive = () => activeBudget() !== 'demo';
function budgetRows() {
  const month = today().slice(0, 7); const snap = ui.money; const live = ynabLive() && snap;
  const manual = x15.monthSpend(store.list('spend'), month);
  const ycat = {}; if (live) for (const g of snap.groups) for (const c of g.categories) ycat[c.name.toLowerCase()] = -c.activity / 1000;
  return store.list('budgets').sort((a, b) => a.category.localeCompare(b.category)).map((b) => {
    const spent = live ? (ycat[b.category.toLowerCase()] || 0) : (manual[b.category] || 0);
    return { b, spent, ...x15.budgetLevel(spent, Number(b.amount) || 0) };
  });
}
function budgetsCard() {
  const rows = budgetRows(); const live = ynabLive() && ui.money;
  const month = today().slice(0, 7);
  const recent = store.list('spend').filter((e) => String(e.date).startsWith(month)).sort((a, b) => (b.date > a.date ? 1 : -1)).slice(0, 6);
  return `<section class="card budgets-card" id="budgets" style="margin-bottom:14px"><h2><span class="h-ic">${icon('chart', 20)}</span>Budgets · ${esc(MONTHS[Number(month.slice(5)) - 1])}<span class="spacer"></span><button class="btn small" data-act="new-budget">+ Budget</button>${live ? '' : '<button class="btn small primary" data-act="new-spend">+ Spending</button>'}</h2>
    <p class="small muted" style="margin:-6px 0 8px">${live ? `Spending comes from ${esc(ba.providerOf(activeBudget())?.name || 'your budget app')} (this month, by category name).` : 'Spending you enter here. Connect a budget app and it fills in by itself.'}</p>
    ${rows.length ? rows.map(({ b, spent, pct, level }) => `<button class="budget ${level}" data-act="edit-budget" data-id="${b.id}"><div class="top"><b>${esc(b.category)}</b><span class="amt">${usd(spent)} <span class="muted small">of ${usd(Number(b.amount) || 0)}</span></span></div><div class="bar-track"><div class="bar-fill ${level}" style="width:${Math.min(100, pct).toFixed(0)}%"></div></div>${level ? `<div class="small budget-alert ${level}">${level === 'over' ? `Over by ${usd(spent - b.amount)}` : `${pct.toFixed(0)}% used · ${usd(b.amount - spent)} left`}</div>` : ''}</button>`).join('') : '<p class="empty" style="padding:0">Set a monthly budget for a category (Groceries, Eating out, Kids…).</p>'}
    ${!live && recent.length ? `<h3 class="sub-h" style="margin-top:12px">This month</h3><ul class="items">${recent.map((e) => `<li class="item"><span class="t"><b>${esc(e.note || e.category)}</b><span>${esc(e.category)} · ${esc(fmtDate(e.date, { month: 'short', day: 'numeric' }))}</span></span><span class="amt">${usd(e.amount)}</span><button class="x" data-act="edit-spend" data-id="${e.id}" aria-label="Edit">${icon('edit', 16)}</button></li>`).join('')}</ul>` : ''}
  </section>`;
}
function budgetCats() {
  const s = new Set(store.list('budgets').map((b) => b.category));
  if (ynabLive() && ui.money) for (const g of ui.money.groups) for (const c of g.categories) s.add(c.name);
  for (const c of ['Groceries', 'Eating out', 'Kids', 'Household', 'Gas', 'Gifts', 'Fun']) s.add(c);
  return [...s];
}
function budgetSheet(b) {
  const isNew = !b; b = b || { category: '', amount: '' };
  sheet(`<h2>${isNew ? 'New budget' : 'Edit budget'}</h2>
    <label class="field">Category <input type="text" name="category" value="${esc(b.category)}" required list="bud-cats" autocomplete="off" placeholder="e.g. Groceries"><datalist id="bud-cats">${budgetCats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <label class="field">Monthly amount <input type="number" name="amount" min="1" step="1" inputmode="decimal" value="${esc(b.amount)}" required></label>
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      if (action === 'delete') { store.remove('budgets', b.id); return; }
      const category = String(f.get('category')).trim(); const amount = Math.round(Number(f.get('amount')) * 100) / 100; if (!category || !(amount > 0)) return false;
      store.upsert('budgets', { ...(isNew ? {} : b), category, amount }); toast('Budget saved');
    });
}
function spendSheet(e) {
  const isNew = !e; e = e || { date: today(), category: store.list('budgets')[0]?.category || '', amount: '', note: '' };
  sheet(`<h2>${isNew ? 'Add spending' : 'Edit spending'}</h2>
    <div class="grid two"><label class="field">Amount <input type="number" name="amount" min="0.01" step="0.01" inputmode="decimal" value="${esc(e.amount)}" required></label><label class="field">Date <input type="date" name="date" value="${esc(e.date)}" required></label></div>
    <label class="field">Category <input type="text" name="category" value="${esc(e.category)}" required list="sp-cats" autocomplete="off"><datalist id="sp-cats">${budgetCats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <label class="field">Note <input type="text" name="note" value="${esc(e.note || '')}" placeholder="optional, e.g. Costco"></label>
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      if (action === 'delete') { store.remove('spend', e.id); return; }
      const amount = Math.round(Number(f.get('amount')) * 100) / 100; const category = String(f.get('category')).trim(); if (!(amount > 0) || !category) return false;
      store.upsert('spend', { ...(isNew ? {} : e), amount, category, date: String(f.get('date')), note: String(f.get('note') || '').trim() }); toast('Saved');
    });
}
// ---------------------------------------------------------------- holidays
// A holiday: { id, name, start, days, adults, children }. Its meals are meal-plan items (holidays.js),
// so the meal planner and this screen edit the same records. Its to-dos are todos with listId hol:<id>.
const holidayEnd = (h) => { const d = hol.holidayDays(h); return d.length ? d[d.length - 1] : h.start; };
function holidayWhen(h) {
  const ds = hol.holidayDays(h); if (!ds.length) return '';
  const n = ds.length;
  const f = (d) => fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' });
  if (n === 1) return f(ds[0]);
  if (hol.isContiguous(ds)) return `${f(ds[0])} – ${f(ds[n - 1])} · ${n} days`;
  return n <= 3 ? `${ds.map(f).join(', ')} · ${n} days` : `${f(ds[0])} – ${f(ds[n - 1])} · ${n} days picked`;
}
function upcomingHolidays() { const t = today(); return store.list('holidays').filter((h) => h.start && holidayEnd(h) >= t).sort((a, b) => (a.start < b.start ? -1 : 1)); }
// Holidays, Option 1 "Next Holiday Hero + Prep" (Esti, Dec 19): a dark countdown banner for the next Jewish holiday or
// fast (Kosher on; else her next planned holiday), the active holiday's prep checklist with a display-only count,
// then the year ahead with countdowns. Her planned holidays (meals, guests, to-dos) follow, unchanged.
function loadHolYear() {
  if (!kosher()) return null;
  const t = today(); const zip = store.doc.family.zip || '44118'; const k = `${zip}|${t}`;
  if (ui.holYear && ui.holYear.k === k) return ui.holYear.items;
  if (ui.holYearLoading === k) return null;
  ui.holYearLoading = k;
  hebcal.holidays(t, addDays(t, 365), zip).then((items) => { ui.holYear = { k, items }; ui.holYearLoading = null; rerenderIf('holidays'); })
    .catch(() => { ui.holYear = { k, items: [] }; ui.holYearLoading = null; });
  return null;
}
function yearHolidays(items, t) {
  const base = (s) => String(s).replace(/^Erev\s+/, '').replace(/:.*$/, '').replace(/\s*\(CH.{1,3}M\)$/, '').replace(/\s+[IVX]+$/, '').trim();
  const seen = new Set(); const out = [];
  for (const i of items || []) {
    if (i.category !== 'holiday' || i.date < t || /^Erev\s/.test(i.title) || /^Shabbat\s/.test(i.title) || SKIP_HOLIDAYS.test(i.title)) continue;
    const b = base(i.title); if (seen.has(b)) continue; seen.add(b);
    out.push({ name: b, date: i.date, hebrew: i.hebrew, yomtov: i.yomtov });
  }
  return out;
}
const inDays = (n) => (n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : `in ${n} days`);
function holidaysTop() {
  const t = today(); const items = loadHolYear(); const yr = items ? yearHolidays(items, t) : [];
  const planned = upcomingHolidays();
  let hero = '';
  if (kosher() && yr.length) {
    const h = yr[0]; const n = daysBetween(t, h.date); const nx = yr[1];
    const fb = (items || []).find((i) => i.date === h.date && /^Fast begins/i.test(i.title)); const fe = (items || []).find((i) => i.date === h.date && /^Fast ends/i.test(i.title));
    hero = xHero({ eyebrow: `Next Up · ${fmtDate(h.date, { weekday: 'short', month: 'short', day: 'numeric' })}`, tag: n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`,
      title: `${esc(h.name)}${fb && fb.time ? ` · Fast Begins ${esc(fb.time)}` : ''}`,
      foot: `${fe && fe.time ? `<span>Fast ends <b>${esc(fe.time)}</b></span>` : `<span>${esc(fmtDate(h.date, { weekday: 'long', month: 'long', day: 'numeric' }))}</span>`}${nx ? `<span>Next: <b>${esc(nx.name)}</b> (${daysBetween(t, nx.date)} days)</span>` : ''}` });
  } else if (planned.length) {
    const h = planned[0]; const n = daysBetween(t, h.start);
    hero = xHero({ eyebrow: 'Next Up', tag: n <= 0 ? 'Now' : n === 1 ? 'Tomorrow' : `In ${n} days`, title: esc(h.name), foot: `<span>${esc(holidayWhen(h))}</span>${planned[1] ? `<span>Next: <b>${esc(planned[1].name)}</b></span>` : ''}` });
  } else if (kosher() && !items) hero = xHero({ eyebrow: 'Next Up', title: 'Loading the Jewish calendar…' });
  // Active prep checklist: the next planned holiday's to-dos (the count is display-only)
  const act = planned[0];
  let prep = '';
  if (act) {
    const todos = sortTodos(store.list('todos').filter((x) => x.listId === hol.holListId(act.id)));
    const done = todos.filter((x) => x.done).length;
    prep = xCard(`${act.name} Prep · ${fmtDate(act.start, { month: 'short', day: 'numeric' })}`, (todos.map((x) => `<div class="x-row ${x.done ? 'done' : ''}">${xCheck(`data-act="toggle-todo" data-id="${esc(x.id)}"`, x.done, x.title)}<span class="x-main"><span class="x-t">${esc(x.title)}</span></span>${x.due ? `<span class="x-end x-muted">${esc(dueLabel(x.due))}</span>` : x.done ? '<span class="x-end x-muted">Done</span>' : ''}</div>`).join('') || '<p class="x-empty">No prep to-dos yet. Add them in the plan below.</p>'),
      { right: `<span class="x-badge lav" aria-label="${done} of ${todos.length} done">${done} of ${todos.length} done</span>` });
  }
  const yearRows = kosher() ? yr.slice(0, 12).map((h) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(h.name)} <span class="x-muted">· ${esc(fmtDate(h.date, { month: 'short', day: 'numeric' }))}</span></span>${h.hebrew ? `<span class="x-s" dir="rtl" lang="he" style="text-align:left">${esc(h.hebrew)}</span>` : ''}</span><span class="x-end x-muted">${esc(inDays(daysBetween(t, h.date)))}</span></div>`)
    : planned.map((h) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(h.name)}</span><span class="x-s">${esc(holidayWhen(h))}</span></span><span class="x-end x-muted">${esc(inDays(daysBetween(t, h.start)))}</span></div>`);
  const year = xCard('Upcoming Year', yearRows.join('') || `<p class="x-empty">${kosher() && !items ? 'Loading…' : 'Nothing coming up.'}</p>`);
  return `${hero}${prep}${year}`;
}
function viewHolidays() {
  const t = today();
  const all = store.list('holidays').sort((a, b) => ((a.start || '') < (b.start || '') ? -1 : 1));
  const up = all.filter((h) => !h.start || holidayEnd(h) >= t); const past = all.filter((h) => h.start && holidayEnd(h) < t).reverse();
  return `${kosher() ? `<button type="button" class="section-link" data-act="zmanim-open">${icon('clock', 20)} Zmanim · today’s times ${icon('chevron', 18)}</button>` : ''}${up[0] ? `<section class="holiday-next">${icon('leaf', 32)}<div><small>Next planned holiday</small><h2>${esc(up[0].name)}</h2><span>${esc(inDays(daysBetween(t, up[0].start)))}</span></div></section>` : ''}<h2 class="x-legacy-h">Your holiday plans</h2><div class="row wrap" style="margin-bottom:12px"><p class="small muted" style="margin:0;flex:1">Plan a holiday's meals, guests and to-dos. Its meals show in the meal planner, and its to-do list shows under Lists.</p><button class="btn primary small" data-act="new-holiday">+ New holiday</button></div>
    ${up.map(holidayCard).join('') || '<div class="card"><p class="empty">No holidays planned yet. Tap “+ New holiday”.</p></div>'}
    ${past.length ? `<details class="card past-hols"><summary>Past holidays (${past.length})</summary>${past.map(holidayCard).join('')}</details>` : ''}<details class="holiday-calendar"><summary>Dates & upcoming holidays</summary><div class="x-wrap">${holidaysTop()}</div></details>`;
}
function holidayCard(h) {
  const plans = store.list('mealPlan');
  const section = ui.holidaySections?.[h.id] || 'overview';
  return `<section class="card hol-card" data-hol="${h.id}">
    <div class="hol-head"><div style="flex:1;min-width:0"><h2 style="margin:0"><span class="h-ic">${icon('party', 20)}</span>${esc(h.name)}</h2><p class="small muted" style="margin:2px 0 0">${esc(holidayWhen(h))}</p></div>
      <button class="btn small" data-act="copy-holiday" data-id="${h.id}" title="Copy meals, foods, to-dos and guests to new dates">Copy</button><button class="btn small" data-act="edit-holiday" data-id="${h.id}">Edit</button></div>
    ${xSeg('holiday-section', section, [['overview', 'Overview'], ['meals', 'Meals'], ['todos', 'To-dos']], 'Holiday plan').replaceAll('data-act="holiday-section"', `data-act="holiday-section" data-id="${esc(h.id)}"`)}
    ${section === 'overview' ? `<p class="holiday-overview">${hol.holidayDays(h).length} planned days · ${plans.filter((p) => p.holidayId === h.id).length} meals · ${store.list('todos').filter((t) => t.listId === hol.holListId(h.id) && !t.done).length} to-dos left</p>` : ''}
    <div ${section === 'meals' ? '' : 'hidden'}>${hol.holidayDays(h).map((day) => { const ms = hol.holidayMealsOn(plans, h.id, day); return `<div class="hol-day"><h3>${esc(fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric' }))}</h3>
      ${ms.map((p) => holidayMealRow(day, p, h)).join('')}
      ${ms.length < hol.MAX_HOLIDAY_MEALS ? `<button class="btn ghost small add-hol-meal" data-act="hol-add-meal" data-id="${h.id}" data-day="${day}">+ Add a meal <span class="muted">(${ms.length}/${hol.MAX_HOLIDAY_MEALS})</span></button>` : ''}</div>`; }).join('')}</div>
    <div ${section === 'todos' ? '' : 'hidden'}><h3 class="sub-h" style="margin-top:14px"><span class="h-ic">${icon('list', 18)}</span>To-do list</h3>
    ${holidayTodoInner(h)}</div>
  </section>`;
}
function holidayTodoInner(h) {
  const items = sortTodos(store.list('todos').filter((t) => t.listId === hol.holListId(h.id)));
  return `${todoForm(hol.holListId(h.id))}<ul class="items todo-list">${items.map(todoRow).join('') || '<p class="small muted" style="margin:6px 0 0">No to-dos yet. They also show on the Lists page.</p>'}</ul>`;
}
// Adults / Kids counts on each holiday meal (Esti, 2026-11-08: "Each meal for holidays should allow for adult guest
// and child guest count"). Empty counts display 0; the first + sets 1; typed counts work too.
function guestStepper(act, data, g, lbl, name, word) {
  const w = word.toLowerCase();
  return `<span class="stepper hm-guests" role="group" aria-label="${word} for ${esc(lbl)}"><span class="hm-cl" aria-hidden="true">${word}</span><button type="button" class="x" data-act="${act}" ${data} data-v="-1" aria-label="Fewer ${w} for ${esc(lbl)}" ${g ? '' : 'disabled'}>−</button><input type="number" inputmode="numeric" min="0" max="${hol.MAX_MEAL_GUESTS}" class="hm-gin" name="${esc(name)}" data-act="${act}-set" ${data} value="${g ?? 0}" placeholder="0" aria-label="${word} for ${esc(lbl)}"><button type="button" class="x" data-act="${act}" ${data} data-v="1" aria-label="More ${w} for ${esc(lbl)}">+</button></span>`;
}
function holidayMealRow(day, p, h) {
  // Layout (Esti, 2026-11-08: "Put the food underneath the meal name and the guest count to the right of the meal name"):
  // row 1 = meal name + time on the left, Adults / Kids steppers right-aligned; row 2 = the food, full width.
  // The whole card opens the meal sheet; taps inside the steppers never do (guarded in the click handler).
  const ms = mealsOf(p); const foods = foodsOf(p); const c = hol.mealCounts(p); const lbl = p.label || 'Meal'; void h;
  const at = `data-day="${day}" data-slot="${esc(p.slot)}"`;
  const data = (k) => `${at} data-k="${k}"`;
  const food = [...ms.map((m) => m.name), ...foods].map(esc).join(', ');
  return `<div class="hol-meal-row hol-meal" data-act="pick-meal" ${at}>
    <div class="hm-top"><button type="button" class="hm-l" data-act="pick-meal" ${at} aria-label="Edit ${esc(lbl)}${p.time ? ` at ${esc(fmtTime(p.time))}` : ''}"><b>${esc(lbl)}</b>${p.time ? `<span>${esc(fmtTime(p.time))}</span>` : ''}</button>
    <div class="hm-counts">${guestStepper('meal-guests', data('adults'), c.adults, lbl, `adults-${day}-${p.slot}`, 'Adults')}${guestStepper('meal-guests', data('kids'), c.kids, lbl, `kids-${day}-${p.slot}`, 'Kids')}</div></div>
    <button type="button" class="hm-f" data-act="pick-meal" ${at} aria-label="Food for ${esc(lbl)}">${food || '<span class="muted">Add the food…</span>'}</button></div>`;
}
function holidaySheet(h) {
  const isNew = !h;
  h = h || { name: '', start: '', days: 1 };
  let picked = isNew ? [] : hol.migrateHoliday(h).dates; let touched = !isNew;
  let month = (picked[0] || today()).slice(0, 7); let anchor = picked[picked.length - 1] || null; let suggest = null;
  const d = sheet(`<h2>${isNew ? 'New holiday' : 'Edit holiday'}</h2>
    <label class="field">Holiday name <input type="text" name="name" value="${esc(h.name)}" required placeholder="e.g. Pesach, Thanksgiving, Sukkos"></label>
    <div class="field"><span>Dates <span class="small muted">tap days to add or remove · long-press or shift-click for a range</span></span>
      <div class="dp" role="group" aria-label="Pick the holiday's dates"><div class="dp-head"><button type="button" class="x" data-dpm="-1" aria-label="Previous month">${icon('chevron-left', 20)}</button><b class="dp-month" aria-live="polite"></b><button type="button" class="x" data-dpm="1" aria-label="Next month">${icon('chevron', 20)}</button></div>
        <div class="dp-grid" role="grid"></div></div>
      <div class="dp-suggest" hidden></div>
      <div class="dp-chips" aria-live="polite"></div></div>
    <p class="small muted" style="margin:-4px 0 0">Each meal gets its own 👥 guest count on the holiday’s page.</p>
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      if (action === 'delete') { setTimeout(() => deleteHolidaySheet(h), 50); return; }
      const dates = hol.normalizeDates(picked);
      if (!dates.length) { toast('Pick at least one date'); return false; }
      if (!isNew) {
        const gone = hol.removedWithMeals(store.list('mealPlan'), h, dates);
        if (gone.length && !confirm(`Remove ${gone.map((x) => fmtDate(x.date, { weekday: 'short', month: 'short', day: 'numeric' })).join(', ')} from ${h.name || 'this holiday'}? ${gone.reduce((a, x) => a + x.meals, 0)} meal${gone.reduce((a, x) => a + x.meals, 0) > 1 ? 's' : ''} planned on ${gone.length > 1 ? 'those days' : 'that day'} will stay in the meal planner.`)) return false;
      }
      // old holiday-level adults/children stay in storage as they were (hidden, unused)
      const next = { ...(isNew ? {} : h), name: String(f.get('name')).trim() || 'Holiday', ...hol.datesFields(dates) };
      if (suggest && suggest.dates.join() === dates.join()) next.hebcal = suggest.key;
      const saved = store.upsert('holidays', next);
      if (!isNew) moveHolidayMeals(h, saved);
      toast(isNew ? `🎉 ${saved.name} added` : 'Holiday saved');
      if (isNew && route() !== 'holidays') location.hash = '#/holidays';
    });
  const fmtS = (x) => fmtDate(x, { weekday: 'short', month: 'short', day: 'numeric' });
  const draw = () => {
    const [y, m] = month.split('-').map(Number); const first = `${month}-01`; const lead = dow(first);
    const dim = new Date(y, m, 0).getDate(); const set = new Set(picked); const t = today();
    d.querySelector('.dp-month').textContent = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const cells = [...'SMTWTFS'].map((c) => `<span class="dp-dow" aria-hidden="true">${c}</span>`);
    for (let i = 0; i < lead; i++) cells.push('<span></span>');
    for (let n = 1; n <= dim; n++) { const iso = `${month}-${String(n).padStart(2, '0')}`; const on = set.has(iso);
      cells.push(`<button type="button" class="dp-day ${on ? 'on' : ''} ${iso === t ? 'today' : ''}" data-d="${iso}" aria-pressed="${on}" aria-label="${esc(fmtDate(iso, { weekday: 'long', month: 'long', day: 'numeric' }))}">${n}</button>`); }
    d.querySelector('.dp-grid').innerHTML = cells.join('');
    d.querySelector('.dp-chips').innerHTML = picked.length ? picked.map((x, i) => `<span class="dp-chip">${i < 9 ? '' : ''}${esc(fmtS(x))}<button type="button" class="dp-rm" data-rm="${x}" aria-label="Remove ${esc(fmtS(x))}">${icon('x', 14)}</button></span>`).join('') + `<span class="small muted dp-count">${picked.length} day${picked.length > 1 ? 's' : ''}</span>`
      : '<span class="small muted">No dates picked yet.</span>';
    const sg = d.querySelector('.dp-suggest');
    if (suggest && suggest.dates.length && suggest.dates.join() !== picked.join()) { sg.hidden = false; sg.innerHTML = `<button type="button" class="btn small dp-use">${icon('calendar', 16)} Use Hebcal dates: ${esc(holidayWhen({ dates: suggest.dates }))}</button>`; }
    else { sg.hidden = true; sg.innerHTML = ''; }
  };
  const setPicked = (v) => { picked = hol.normalizeDates(v); touched = true; draw(); };
  let lp = null; let lpFired = false;
  const grid = d.querySelector('.dp-grid');
  grid.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-d]'); if (!b) return; lpFired = false; clearTimeout(lp);
    lp = setTimeout(() => { lpFired = true; if (anchor) setPicked(hol.addRange(picked, anchor, b.dataset.d)); else setPicked(hol.toggleDate(picked, b.dataset.d)); anchor = b.dataset.d; if (navigator.vibrate) try { navigator.vibrate(12); } catch {} }, 450); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => grid.addEventListener(ev, () => clearTimeout(lp)));
  grid.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-d]')) e.preventDefault(); });
  grid.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (!b) return; if (lpFired) { lpFired = false; return; }
    const x = b.dataset.d; setPicked(e.shiftKey && anchor ? hol.addRange(picked, anchor, x) : hol.toggleDate(picked, x)); anchor = x;
    d.querySelector(`[data-d="${x}"]`)?.focus(); });
  d.querySelectorAll('[data-dpm]').forEach((b) => b.addEventListener('click', () => { const [y, m] = month.split('-').map(Number); const dt = new Date(y, m - 1 + Number(b.dataset.dpm), 1); month = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`; draw(); }));
  d.querySelector('.dp-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) setPicked(picked.filter((x) => x !== b.dataset.rm)); });
  d.querySelector('.dp-suggest').addEventListener('click', (e) => { if (!e.target.closest('.dp-use') || !suggest) return; setPicked(suggest.dates); month = suggest.dates[0].slice(0, 7); draw(); });
  // Hebcal prefill: a Jewish holiday's name (Kosher on) brings its dates; a new holiday takes them right away.
  let sq = 0;
  const lookUp = async () => {
    const name = d.querySelector('[name=name]').value; const key = kosher() && hol.hebcalKey(name); const my = ++sq;
    if (!key) { suggest = null; draw(); return; }
    try {
      const from = today(); const items = await hebcal.holidays(from, addDays(from, 400), store.doc.family.zip || '44118');
      if (my !== sq || !d.isConnected) return;
      const dates = hol.hebcalHolidayDates(items, name, from); suggest = dates.length ? { key, dates } : null;
      if (suggest && !touched) { picked = dates; month = dates[0].slice(0, 7); }
      draw();
    } catch { suggest = null; }
  };
  let nt = null; d.querySelector('[name=name]').addEventListener('input', () => { clearTimeout(nt); nt = setTimeout(lookUp, 350); });
  draw(); if (h.name) lookUp();
  return d;
}
// Dates changed: a day that is still picked keeps its meals; meals on a day that was taken off (confirmed in the
// sheet) stay in the meal planner, marked with the holiday's name, so nothing planned is lost.
function moveHolidayMeals(before, after) {
  const keep = new Set(hol.holidayDays(after)); let kept = 0;
  for (const p of store.list('mealPlan').filter((x) => x.holidayId === after.id)) {
    if (keep.has(p.date)) continue;
    store.upsert('mealPlan', { ...p, holidayId: '', holidayName: after.name }); kept++;
  }
  if (kept) toast(`${kept} meal${kept > 1 ? 's' : ''} from the removed days stay in the meal planner`);
}
function deleteHolidaySheet(h) {
  const meals = store.list('mealPlan').filter((p) => p.holidayId === h.id);
  const todos = store.list('todos').filter((t) => t.listId === hol.holListId(h.id));
  sheet(`<h2>Delete “${esc(h.name)}”?</h2>
    ${meals.length ? `<div class="field"><span>Its ${meals.length} meal${meals.length > 1 ? 's' : ''} in the meal planner</span>
      <label class="check"><input type="radio" name="meals" value="keep" checked> Keep them in the meal planner</label>
      <label class="check"><input type="radio" name="meals" value="delete"> Delete them</label></div>` : ''}
    ${todos.length ? `<div class="field"><span>Its to-do list (${todos.length})</span>
      <label class="check"><input type="radio" name="todos" value="keep" checked> Move them to the main to-do list</label>
      <label class="check"><input type="radio" name="todos" value="delete"> Delete them</label></div>` : ''}
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn danger" value="save">Delete holiday</button></div>`,
    (f) => {
      for (const p of meals) { if (f.get('meals') === 'delete') store.remove('mealPlan', p.id); else store.upsert('mealPlan', { ...p, holidayId: '', holidayName: h.name }); }
      for (const t of todos) { if (f.get('todos') === 'delete') store.remove('todos', t.id); else { const { listId, ...rest } = t; store.upsert('todos', { ...rest, listId: '' }); } }
      store.remove('holidays', h.id);
      toast(`Deleted ${h.name}`);
    });
}

// ---------------------------------------------------------------- money
async function loadMoney(force = false) {
  const prov = activeBudget();
  if (prov === 'demo') { ui.money = ynab.demoSnapshot(); ui.moneyErr = null; rerenderIf('money', 'home'); return; }
  if (prov !== 'ynab') {
    const c0 = ba.getCache(prov); if (c0) ui.money = c0;
    if (ui.moneyLoading) return;
    ui.moneyLoading = true; rerenderIf('money');
    try { ui.money = await ba.refresh(prov, { force }); ui.moneyErr = null; } catch (e) { ui.moneyErr = e.message; }
    ui.moneyLoading = false; rerenderIf('money', 'home'); return;
  }
  const c = ynab.getCache(); if (c) ui.money = c;
  if (ui.moneyLoading) return;
  ui.moneyLoading = true; rerenderIf('money');
  try { ui.money = await ynab.refresh({ force }); ui.moneyErr = null; }
  catch (e) { ui.moneyErr = e.message; }
  ui.moneyLoading = false; rerenderIf('money', 'home');
}
function rerenderIf(...routes) { if (store && routes.includes(route())) rerender(); }
// Money, Option 2 "Bento KPI Grid" (Esti, Dec 19): Spent · Remaining · Groceries · Next Bill (or budget health when the
// budget app has no bills), then Recent Activity with + Import, then categories with progress bars.
function moneyKpis(snap) {
  const spent = -Number(snap.activity) || 0; const bud = Number(snap.budgeted) || 0; const pct = bud > 0 ? Math.round((spent / bud) * 100) : null;
  const rem = bud - spent;
  const cats = snap.groups.flatMap((g) => g.categories);
  const gro = cats.find((c) => /grocer/i.test(c.name)) || cats.filter((c) => c.budgeted > 0).sort((a, b) => a.activity - b.activity)[0];
  const over = cats.filter((c) => c.available < 0).length;
  const bills = (snap.bills || snap.scheduled || []).filter((b) => b && b.date && b.date >= today()).sort((a, b) => (a.date < b.date ? -1 : 1));
  const nb = bills[0];
  const details = `<div class="x-tiles">${xTile({ label: 'Spent', value: money(spent), sub: pct == null ? 'This month' : `${pct}% of budget`, tag: 'div' })}
    ${xTile({ label: 'Remaining', value: money(rem), vcls: rem < 0 ? 'bad' : 'good', sub: `${daysLeftInMonth()} days left`, tag: 'div' })}
    ${gro ? xTile({ label: gro.name, value: `${money(gro.available)} left`, vcls: gro.available < 0 ? 'bad' : '', sub: gro.budgeted ? `${money(-gro.activity)} / ${money(gro.budgeted)}` : `${money(-gro.activity)} spent`, tag: 'div' }) : xTile({ label: 'Top category', value: '—', sub: 'No categories yet', tag: 'div' })}
    ${nb ? xTile({ label: 'Next Bill', value: esc(fmtDate(nb.date, { month: 'short', day: 'numeric' })), sub: `${esc(nb.payee || nb.name || 'Bill')} · ${money(Math.abs(nb.amount || 0))}`, tag: 'div' })
      : xTile({ label: 'Budget Health', value: over ? `${over} over` : 'On track', vcls: over ? 'bad' : 'good', sub: `${esc((snap.labels && snap.labels.ready) || 'Ready to assign')}: ${money(snap.readyToAssign)}`, tag: 'div' })}</div>`;
  return `<section class="card month-summary"><header><h2>${esc(MONTHS[Number(snap.month.slice(5, 7)) - 1])} summary</h2><span>This month</span></header><div class="summary-values"><div><b>${money(spent)}</b><span>Spent</span></div><div><b class="${rem < 0 ? 'neg' : ''}">${money(rem)}</b><span>Remaining of ${money(bud)}</span></div></div>${xBar(pct == null ? 0 : Math.min(100, Math.max(0, pct)), rem < 0 ? 'over' : '')}<p class="summary-percent">${pct == null ? 'No assigned budget' : `${pct}% used`}</p><details class="summary-details"><summary>Budget details</summary>${details}</details></section>`;

}
// Saved coupons (added from a Brain Dump picture): soonest expiry first; ticking one as used removes it, with Undo.
function couponRows() {
  const t = today(); const rows = bphoto.sortCoupons(store.list('coupons'));
  if (!rows.length) return '<p class="x-empty">No coupons saved yet.</p>';
  return rows.map((c) => { const ok = bphoto.couponActive(c, t); const sub = [c.store, c.expires ? `${ok ? 'Expires' : 'Expired'} ${fmtTodoDate(c.expires)}` : '', c.code ? `Code ${c.code}` : '', c.notes].filter(Boolean).map(esc).join(' · ');
    return `<div class="x-row coupon-row ${ok ? '' : 'expired'}">${xCheck(`data-act="coupon-used" data-id="${esc(c.id)}"`, false, `Mark ${c.title} as used`)}<span class="x-main"><span class="x-t">${esc(c.title)}</span>${sub ? `<span class="x-s">${sub}</span>` : ''}</span></div>`; }).join('');
}
function moneyActivity(snap, prov, csv) {
  const imp = csv ? `<button type="button" class="x-link small" data-act="budget-app" data-k="${esc(prov)}">+ Import</button>` : `<a class="x-link small" href="#/settings" data-act="go-budget-apps">+ Import</a>`;
  const tx = snap.transactions.slice(0, ui.txAll ? 30 : 6);
  return xCard('Recent Activity', (tx.map((t) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(t.payee)}</span><span class="x-s">${esc(t.category || 'Uncategorized')} · ${esc(fmtDate(t.date, { weekday: 'short', month: 'short', day: 'numeric' }))}</span></span><span class="x-end amt ${t.amount < 0 ? '' : 'pos'}">${money(t.amount)}</span></div>`).join('') || '<p class="x-empty">No transactions in the last 30 days.</p>') + (snap.transactions.length > 6 ? `<button type="button" class="x-link x-more" data-act="tx-all">${ui.txAll ? 'Show fewer ▴' : `Show all (${Math.min(30, snap.transactions.length)}) ▾`}</button>` : ''), { right: imp });
}
function viewMoney() {
  const snap = ui.money;
  const mt = ui.moneyTab || 'categories';
  const moneyTabs = xSeg('money-tab', mt === 'budgets' ? 'categories' : mt, [['categories', 'Categories'], ['activity', 'Activity'], ['accounts', 'Accounts']], 'Money view');
  const prov = activeBudget(); const demo = prov === 'demo';
  const pInfo = ba.providerOf(prov); const csv = pInfo?.how === 'csv';
  const wait = prov === 'ynab' ? ynab.nextRefreshIn() : ba.nextRefreshIn(prov);
  const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const head = demo
    ? `<div class="budget-connection"><span>${icon('bank', 25)} <span><b>Demo budget</b><small>Example numbers, not your family’s spending.</small></span></span><a class="btn small primary" href="#/settings" data-act="go-budget-apps" style="margin-left:auto">Connect a budget app</a></div>`
    : `<div class="budget-connection"><span class="muted small"><b>${esc(pInfo?.name || 'Budget')}</b> · ${snap ? (csv ? 'Imported ' + when(snap.importedAt || snap.fetchedAt) : 'Updated ' + new Date(snap.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) : ''}${ui.moneyLoading ? ' · refreshing' : ''}</span><span class="spacer"></span>
       ${csv ? `<button class="btn small" data-act="budget-app" data-k="${prov}">Import a new file</button>` : `<button class="btn small" data-act="money-refresh" ${wait > 0 || ui.moneyLoading ? 'disabled' : ''}>${wait > 0 ? `Refresh in ${Math.ceil(wait / 60000)} min` : '⟳ Refresh'}</button>`}</div>`;
  const L = snap?.labels || { ready: 'Ready to assign', assigned: 'Assigned this month', spent: 'Spent this month' };
  if (!snap) return head + budgetsCard() + `<div class="card"><p class="empty">${ui.moneyErr ? '⚠︎ ' + esc(ui.moneyErr) : 'Loading your budget…'}</p></div>`;
  const low = ynab.lowCategories(snap);
  const monthName = (() => { const d = parse(snap.month.slice(0, 10)); return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); })();
  return `${head}${ui.moneyErr ? `<div class="banner" role="alert">⚠︎ ${esc(ui.moneyErr)} Showing the last saved numbers.</div>` : ''}
  ${moneyKpis(snap)}
  ${moneyTabs}<div ${mt === 'activity' ? '' : 'hidden'}>${moneyActivity(snap, prov, csv)}</div>
  <div class="money-sections" style="margin-top:2px;align-items:start">
    <section class="x-card money-cats" ${mt === 'categories' || mt === 'budgets' ? '' : 'hidden'} aria-label="Categories">
      ${snap.groups.map((g) => `<h3 class="money-group">${esc(g.name)}</h3>${g.categories.map((c) => {
        const lvl = c.available < 0 ? 'over' : (c.budgeted > 0 && c.available > 0 && c.available < c.budgeted * 0.15 ? 'low' : '');
        if (!c.budgeted) return `<div class="x-row cat-row"><span class="x-main"><span class="x-t">${esc(c.name)}</span><span class="x-s">Spent this month</span></span><span class="x-end avail" title="Spent">${money(-c.activity)}</span></div>`;
        return `<div class="x-row cat-row"><span class="x-main"><span class="x-t">${esc(c.name)}</span><span class="x-s">${money(c.budgeted)} budget · ${money(-c.activity)} spent</span></span><span class="x-end avail ${lvl}" title="Available">${c.available < 0 ? `${money(-c.available)} over` : `${money(c.available)} left`}</span></div>`;
      }).join('')}`).join('')}
    </section>
    <div class="grid" ${mt === 'accounts' ? '' : 'hidden'}>
      <section class="card"><h2><span class="h-ic">${icon('bank', 20)}</span>Accounts<a class="see-all money-manage" href="#/settings" data-act="go-budget-apps">Manage connections</a></h2>${snap.accounts.map((a) => `<div class="txn"><span class="t"><b>${esc(a.name)}</b><span>${esc(a.type)}</span></span><span class="amt ${a.balance < 0 ? 'neg' : ''}">${money(a.balance)}</span></div>`).join('') || '<p class="empty">No accounts.</p>'}</section>
    </div>
  </div>
  ${demo ? `<button type="button" class="btn primary page-action money-add" data-act="new-spend">${icon('plus', 20)} Add spending</button>` : ''}
  <details class="money-alerts"><summary>Assigned funds & alerts${low.length ? ` · ${low.length}` : ''}</summary>
  <p class="x-s" style="margin:-4px 2px 12px">${esc(L.ready)} · ${esc(monthName)}: <b class="${snap.readyToAssign < 0 ? 'amt neg' : ''}">${money(snap.readyToAssign)}</b> · ${esc(L.assigned)}: <b>${money(snap.budgeted)}</b></p>
  ${low.length ? `<section class="card" style="margin-top:14px"><h2><span class="h-ic">${icon('bell', 20)}</span>Heads up</h2><div class="grid" style="gap:6px">${low.map((c) => `<div class="alert ${c.level}"><span>${c.level === 'over' ? '🔴' : '🟠'}</span><span style="flex:1"><b>${esc(c.name)}</b> <span class="small muted">${esc(c.group)} · ${c.level === 'over' ? 'overspent' : 'under 15% left'}</span></span><span class="amt ${c.available < 0 ? 'neg' : ''}">${money(c.available)}</span></div>`).join('')}</div></section>` : ''}
  </details>
  <details class="money-alerts money-budgets" ${mt === 'budgets' || ui.budgetsOpen ? 'open' : ''}><summary>My budgets</summary>${budgetsCard()}</details>
  <section class="x-card" style="margin-top:14px"><header class="x-head"><h2>Coupons</h2></header><div class="x-body">
    ${couponRows()}
    <a class="btn coupon-add" href="#/brain">${icon('camera', 20)} Add a coupon with a picture</a>
    <p class="small muted" style="margin:8px 0 0">In Brain Dump, tap the camera and choose Coupon.</p>
  </div></section>
  <a class="section-link" href="#/settings" data-act="go-budget-apps">${icon('wallet', 20)} Manage connections ${icon('chevron', 18)}</a>`;
}

// ---------------------------------------------------------------- settings
// Grouped list rows (iOS/Material style): a small uppercase label, a card of rows, an optional muted footnote.
// Each row: rose line icon · label (+ muted helper) · control on the right. Look only; every data-act/form/id
// the handlers read is the same as before.
const setRow = ({ ic = '', lead = '', label, help = '', end = '', tag = 'div', attrs = '', cls = '' }) =>
  `<${tag} class="set-row${cls ? ' ' + cls : ''}" ${attrs}>${lead || (ic ? `<span class="set-ic">${icon(ic, 22)}</span>` : '')}<span class="set-t"><b>${label}</b>${help ? `<small>${help}</small>` : ''}</span>${end ? `<span class="set-end">${end}</span>` : ''}</${tag}>`;
const setGroup = (label, rows, { id = '', foot = '', card = 'div', cardAttrs = '' } = {}) =>
  `<section class="set-group"${id ? ` id="${id}"` : ''}>${label ? `<h2 class="set-label">${label}</h2>` : ''}<${card} class="set-card" ${cardAttrs}>${rows}</${card}>${foot ? `<p class="set-foot">${foot}</p>` : ''}</section>`;
const CHEV = () => icon('chevron', 18, 'chev');
const setAction = (label, attrs, cls = '') => `<button class="set-row set-action${cls ? ' ' + cls : ''}" ${attrs}>${label}</button>`;

function settingsNotifyRows() {
  const p = typeof Notification === 'undefined' ? 'none' : Notification.permission;
  if (p === 'granted') return setRow({ tag: 'button', attrs: 'type="button" data-act="notify-ask"', ic: 'bell', label: 'Notifications', help: push.needsHomeScreen() ? 'On iPhone, add Home Base to your Home Screen first' : 'On for this device, even when Home Base is closed. Tap to refresh.', end: `<span class="set-status">${icon('check', 14)} On</span>` })
    + setRow({ tag: 'button', attrs: 'type="button" data-act="notify-test"', ic: 'sparkles', label: 'Send a test notification', end: '<span class="set-link">Test</span>' });
  if (p === 'denied') return setRow({ ic: 'bell', label: 'Notifications', help: 'Blocked for this site in the browser settings; reminders show inside the app.', end: '<span class="set-val">Blocked</span>' });
  if (p === 'none') return setRow({ ic: 'bell', label: 'Notifications', help: 'This browser can’t show notifications; reminders show inside the app.', end: '<span class="set-val">Not available</span>' });
  return setRow({ tag: 'button', attrs: 'type="button" data-act="notify-ask"', ic: 'bell', label: 'Notifications', help: 'Get a heads-up before events', end: '<span class="set-link">Turn on</span>' });
}

function settingsNavRows() {
  const bar = navBar();
  return ROUTES.map(([k, , l]) => {
    const on = bar.includes(k); const req = NAV_REQUIRED.includes(k); const locked = req || (on && !canTurnOff(bar, k));
    return `<label class="set-row${locked ? ' locked' : ''}" ${locked ? 'data-act="nav-locked"' : ''}><span class="set-ic">${icon(ROUTE_ICON[k], 22)}</span><span class="set-t"><b>${esc(l)}</b></span><span class="set-end">${req ? `<span class="set-req">${icon('lock', 14)} Required</span>` : ''}<input type="checkbox" class="switch" data-act="nav-toggle" value="${k}" aria-label="${esc(l)} on the Menu Bar${req ? ' (required)' : ''}" ${on ? 'checked' : ''} ${locked ? 'disabled' : ''}></span></label>`;
  }).join('');
}

// Settings, Option 2 "Bento Settings Grid" (Esti, Dec 19): Kosher Mode + Sync Status tiles, the Menu Bar picker as pills
// (Home, Brain Dump and More locked, up to 6 icons, navrule.js), Account & Backup rows; every other setting follows below, unchanged.
function settingsBento() {
  const cloud = store.adapter.kind === 'cloud'; const st = store.status;
  const live = cloud && st !== 'error' && st !== 'offline' && st !== 'retired' && !store.adapter.offline;
  const bar = navBar();
  const tiles = `<div class="x-tiles">
    <button type="button" class="x-tile ${kosher() ? 'on' : ''}" data-act="kosher-tile" role="switch" aria-checked="${kosher()}" aria-label="Kosher mode: zmanim and holidays"><span class="x-tl">Kosher Mode</span><span class="x-tv">${kosher() ? 'On' : 'Off'}</span><span class="x-ts">Zmanim & Holidays</span></button>
    ${xTile({ label: 'Sync Status', value: cloud ? (live ? 'Live' : st === 'saving' ? 'Saving' : 'Offline') : 'Local', vcls: live ? 'good' : '', sub: cloud ? 'Encrypted vault' : 'This device only', tag: 'div' })}</div>`;
  const pills = ROUTES.filter(([k]) => !NAV_REQUIRED.includes(k)).map(([k, , l]) => { const on = bar.includes(k); const locked = on && !canTurnOff(bar, k);
    return `<button type="button" class="x-pill ${on ? 'on' : ''}" data-act="nav-pill" data-v="${k}" aria-pressed="${on}" ${locked ? 'aria-describedby="nav-hint-x"' : ''}>${esc(l)}</button>`; }).join('');
  const menu = xCard('Menu Bar (Up to 6 icons)', `<div class="x-pills" style="padding-top:10px;margin-bottom:8px"><button type="button" class="x-pill dark" data-act="nav-locked" aria-label="Home is always on the Menu Bar">${icon('lock', 14)} Home (locked)</button>${pills}<button type="button" class="x-pill dark" data-act="nav-locked" aria-label="Brain Dump is always on the Menu Bar">${icon('lock', 14)} Brain Dump (locked)</button></div>
    <p class="x-s" id="nav-hint-x" style="margin:0 0 8px">${bar.length <= 3 ? esc(NAV_HINT) : `${bar.length + 1} of ${NAV_MAX + 1} icons on the Menu Bar.`} The rest go under ⋮ More. Saved on this device. <button type="button" class="x-link small" data-act="nav-reset">Reset to default</button></p>`, { right: xBadge('Home & Brain Dump locked') });
  const more = navMore();
  const fam = members();
  const acct = xCard('Account & Backup', [
    `<button type="button" class="x-row" data-act="set-scroll" data-v="set-people"><span class="x-main"><span class="x-t">Family Members</span></span><span class="x-end x-muted">${esc(fam.slice(0, 4).map((m) => m.name).join(', '))}${fam.length > 4 ? ` +${fam.length - 4}` : ''} →</span></button>`,
    kosher() ? `<button type="button" class="x-row" data-act="set-scroll" data-v="set-family"><span class="x-main"><span class="x-t">Zmanim Location</span></span><span class="x-end x-muted">${esc(store.doc.family.zip || '44118')} →</span></button>` : '',
    `<button type="button" class="x-row" data-act="export"><span class="x-main"><span class="x-t">Download a backup</span></span><span class="x-end" style="color:var(--brand)">Save JSON →</span></button>`,
    `<label class="x-row" style="cursor:pointer"><span class="x-main"><span class="x-t">Restore from backup</span></span><span class="x-end x-muted">Import →</span><input type="file" accept="application/json" data-act="import" class="sr"></label>`,
    cloud ? `<button type="button" class="x-row" data-act="change-pass"><span class="x-main"><span class="x-t">Change family passcode</span></span><span class="x-end x-muted">Update →</span></button>` : '',
    more.length ? `<div class="x-row" style="display:block"><span class="x-s">More pages (not on the Menu Bar)</span><div class="x-pills" style="margin:6px 0 2px">${more.map((k) => `<a class="x-pill" href="#/${k}">${esc(routeInfo(k)[2])}</a>`).join('')}</div></div>` : '',
  ].join(''));
  return `<div class="x-wrap backup-panel">${acct}</div>`;
}
function viewSettings() {
  const cloud = store.adapter.kind === 'cloud';
  const token = ynab.getToken();
  const f = store.doc.family;
  const bar = navBar();
  const dates = store.list('dates').sort((a, b) => a.date.slice(5).localeCompare(b.date.slice(5)));
  const family = setGroup('Family',
    `<label class="set-row"><span class="set-ic">${icon('home', 22)}</span><span class="set-t"><b>Family name</b></span><input type="text" name="name" value="${esc(f.name)}" aria-label="Family name"></label>`
    + `<label class="set-row"><span class="set-ic">${icon('pin', 22)}</span><span class="set-t"><b>Zip code</b><small>For Fun${kosher() ? ' and Shabbos times' : ''}</small></span><input type="text" name="zip" inputmode="numeric" value="${esc(f.zip || '44118')}" aria-label="Zip code" class="short"></label>`
    + setAction('Save', 'type="submit"'), { id: 'set-family', card: 'form', cardAttrs: 'data-form="family"' });
  const people = setGroup('People',
    `<label class="set-row"><span class="set-ic">${icon('users', 22)}</span><span class="set-t"><b>Photo icons</b><small>Parents upload pictures. Off shows initials or emojis without deleting pictures.</small></span><span class="set-end"><input type="checkbox" class="switch" data-act="photo-icons" aria-label="Photo icons for the whole family" ${photos.photosEnabled(f) ? 'checked' : ''} ${photos.canManagePhotos(photoViewer()) ? '' : 'disabled'}></span></label>` + members().map((m) => setRow({ tag: 'button', attrs: `type="button" data-act="edit-member" data-id="${m.id}"`, lead: `<span class="avatar" aria-hidden="true" style="background:${m.color}">${avatarSymbol(m)}</span>`, cls: 'has-avatar', label: esc(m.name), help: (m.role === 'kid' ? 'Child' : 'Parent') + (fun.ageYears(m) != null ? ' · ' + esc(fun.ageLabel(fun.ageYears(m))) + (m.birthdate ? ' · birthday ' + esc(fmtDate(m.birthdate, { month: 'short', day: 'numeric' })) : '') : ''), end: CHEV() })).join('')
    + setRow({ tag: 'button', attrs: 'type="button" data-act="new-member"', ic: 'plus', label: 'Add a person', cls: 'set-add' }), { id: 'set-people' });
  const datesG = setGroup('Birthdays & dates',
    dates.map((d) => setRow({ tag: 'button', attrs: `type="button" data-act="edit-date" data-id="${d.id}"`, ic: 'gift', label: esc(d.label), help: esc(fmtDate(d.date, { month: 'long', day: 'numeric', year: 'numeric' })) + (d.heb && kosher() ? ' · Hebrew date' : ''), end: CHEV() })).join('')
    + setRow({ tag: 'button', attrs: 'type="button" data-act="new-date"', ic: 'plus', label: 'Add a date', cls: 'set-add' }),
    { id: 'set-dates', foot: 'Shown as a countdown on Home. People’s birthdays come from their profiles above.' });
  const remind = setGroup('Reminders & morning summary',
    settingsNotifyRows()
    + `<label class="set-row"><span class="set-ic">${icon('sun', 22)}</span><span class="set-t"><b>Morning summary</b><small>A closed-app notification on this device · reflects the last synced plan</small></span><span class="set-end"><input type="checkbox" class="switch" data-act="morning-toggle" aria-label="Morning summary" ${morningPrefs().on ? 'checked' : ''}></span></label>`
    + `<label class="set-row"><span class="set-ic">${icon('clock', 22)}</span><span class="set-t"><b>Summary time</b></span><input type="time" id="morning-time" value="${esc(morningPrefs().time || '07:30')}" aria-label="Morning summary time"></label>`,
    { id: 'set-remind', foot: 'Open Home Base at least every 30 days to refresh scheduled summaries and nudges. Delivery is best-effort, not an exact-time alarm. Reminders are set on each event (Remind me). With notifications on and family sync, they arrive even when Home Base is closed. On iPhone and iPad this works only after you add Home Base to your Home Screen; on Android, adding it to the Home Screen makes them more reliable.' });
  const device = setGroup('This device',
    setRow({ ic: cloud ? 'cloud' : 'phone', label: cloud ? 'Synced' : 'This device only', help: cloud ? 'On every device with your family passcode, encrypted before it leaves this one' : 'Saved in this browser. Set up sync from the start screen to share it.', end: cloud ? `<span class="set-status">${icon('check', 14)} On</span>` : '<span class="set-val">Local</span>' })
    + `<label class="set-row"><span class="set-ic">${icon('user', 22)}</span><span class="set-t"><b>Signed in as</b></span><select data-act="set-me" aria-label="Signed in as">${[...members().filter((m) => m.role === 'parent'), FAMILY].map((m) => `<option value="${m.id}" ${session.parentId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>`
    + `<label class="set-row"><span class="set-ic">${icon('heart', 22)}</span><span class="set-t"><b>Simple view</b><small>A calmer Home with a few big cards</small></span><select data-act="set-simple" aria-label="Simple view">${[{ id: '', name: 'Off' }, FAMILY, ...members()].map((m) => `<option value="${m.id}" ${simpleWho() === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>`
    + setRow({ tag: 'button', attrs: 'type="button" data-act="export"', ic: 'download', label: 'Download a backup', end: CHEV() })
    + `<label class="set-row" style="cursor:pointer"><span class="set-ic">${icon('upload', 22)}</span><span class="set-t"><b>Restore a backup</b></span><span class="set-end">${CHEV()}</span><input type="file" accept="application/json" data-act="import" class="sr"></label>`
    + (cloud ? setRow({ tag: 'button', attrs: 'type="button" data-act="change-pass"', ic: 'key', label: 'Change passcode', end: CHEV() }) : '')
    + setRow({ tag: 'button', attrs: 'type="button" data-act="rm-sample"', ic: 'trash', label: 'Remove sample items', help: 'Your own items stay', end: CHEV() }),
    { foot: cloud ? 'To add a phone or tablet: open this same link there, tap “Join on this device”, and type the family passcode.' : '' });
  const signout = setGroup('', setAction('Lock / sign out on this device', 'type="button" data-act="signout"', 'set-danger'), { id: 'set-signout' });
  const act = activeBudget();
  const appsG = setGroup('Budget app',
    ba.PROVIDERS.map((pv) => { const on = act === pv.k; const has = pv.k === 'ynab' ? !!token : ba.isConnected(pv.k);
      return setRow({ tag: 'button', attrs: `type="button" data-act="budget-app" data-k="${pv.k}"`, lead: `<span class="ba-logo ba-${pv.k}" aria-hidden="true">${esc(pv.name[0])}</span>`, label: esc(pv.name), help: on ? 'Showing on the Money tab' : (has ? 'Saved on this device · tap to use it' : esc(pv.help)), end: on ? '<span class="ba-on">Connected</span>' : `<span class="ba-pill">${pv.how === 'csv' ? 'Import' : 'Connect'}</span>` }); }).join(''),
    { id: 'budget-apps', foot: 'One budget app shows at a time. Keys and files stay only in this browser on this device, are never synced, and only <b>read</b> your budget. Monarch Money and Copilot Money don’t let other apps connect, so you import the CSV file they export.' });
  const ynabG = setGroup('YNAB',
    `<label class="set-row"><span class="set-ic">${icon('key', 22)}</span><span class="set-t"><b>Access token</b></span><input type="password" name="token" autocomplete="off" aria-label="YNAB Personal Access Token" placeholder="${token ? '•••••••• saved' : 'Paste token'}"></label>`
    + setAction('Save &amp; connect', 'type="submit"')
    + (token ? `<div id="ynab-budgets" class="set-budgets">${setRow({ tag: 'button', attrs: 'type="button" data-act="ynab-budgets"', ic: 'wallet', label: 'Choose which budget…', end: CHEV() })}</div>` : '')
    + `<label class="set-row"><span class="set-ic">${icon('chart', 22)}</span><span class="set-t"><b>Show demo data instead</b>${token ? '' : '<small>Connect a token to switch to your real budget</small>'}</span><span class="set-end"><input type="checkbox" class="switch" data-act="ynab-demo" aria-label="Show demo data instead" ${ynab.getMode() === 'demo' || !token ? 'checked' : ''} ${token ? '' : 'disabled'}></span></label>`
    + (token ? setAction('Remove token', 'type="button" data-act="ynab-forget"', 'set-danger') : ''),
    { id: 'ynab', card: 'form', cardAttrs: 'data-form="ynab"', foot: `🔒 Your token stays only in this browser on this device. Home Base sends it to <b>api.ynab.com</b> and nowhere else: it isn’t synced and never goes to the Home Base server. It only <b>reads</b> your budget. Make one in YNAB: Account Settings → Developer Settings → New Token. Refreshes at most every 15 minutes (YNAB allows 200 requests an hour; Home Base uses ~4 per refresh). Requests this hour: ${ynab.requestsLastHour()}.` });
  const meals = setGroup('Meals',
    `<label class="set-row kosher-row"><span class="set-ic">${icon('star-david', 22)}</span><span class="set-t"><b>Kosher / Jewish features</b><small>Meat · dairy · pareve, Shabbos times, Jewish holidays and Hebrew dates</small></span><span class="set-end"><input type="checkbox" class="switch" data-act="kosher-toggle" aria-label="Kosher / Jewish features" ${kosher() ? 'checked' : ''}></span></label>`
    + `<form data-form="meal-slots">${CUSTOM_IDS.map((id, n) => { const c = store.get('mealSlots', id); return `<label class="set-row"><span class="set-ic">${icon('utensils', 22)}</span><span class="set-t"><b>Custom meal ${n + 1}</b></span><input type="text" name="${id}" value="${esc(c?.name || '')}" maxlength="30" placeholder="${['Melave malka', 'Kids’ supper', 'Brunch'][n]}" autocomplete="off" aria-label="Custom meal ${n + 1}"></label>`; }).join('')}${setAction('Save meals', 'type="submit"')}</form>`,
    { id: 'meal-settings', foot: `Every day has Breakfast, Lunch, Dinner and Snack. Add up to ${CUSTOM_IDS.length} more; each shows every day in the meal planner, and the 👁 filter in Meals can hide any of them. Shared with the family.` });
  const nav = setGroup('Menu Bar',
    settingsNavRows() + setAction('Reset to default', 'type="button" data-act="nav-reset"'),
    { id: 'nav-settings', foot: `<span id="nav-hint" class="${bar.length <= 3 ? 'nav-hint' : ''}">${bar.length <= 3 ? `${icon('info', 14)} ${NAV_HINT}` : `${bar.length + 1} of ${NAV_MAX + 1} icons on the Menu Bar. Home, Brain Dump and More are always on.`}</span> The rest go under ⋮ More. Saved on this device.` });
  const about = setGroup('About',
    setRow({ ic: 'info', label: 'Home Base', end: '<span class="set-val">v1.5</span>' })
    + (bdConsent() ? setRow({ tag: 'button', attrs: 'type="button" data-bd="withdraw"', ic: 'mic', label: 'Brain Dump permission', help: 'Given on this device. Tap to withdraw and delete the saved conversation.', end: '<span class="set-link">Withdraw</span>' }) : setRow({ tag: 'a', attrs: 'href="#/brain"', ic: 'mic', label: 'Brain Dump permission', help: 'Not given yet on this device', end: CHEV() }))
    + setRow({ tag: 'a', attrs: 'href="/privacy" target="_blank" rel="noopener"', ic: 'lock', label: 'Privacy policy', end: CHEV() }),
    { foot: `${kosher() ? 'Shabbos times and holidays from <a href="https://www.hebcal.com" rel="noopener" target="_blank">Hebcal</a> (CC BY 4.0). ' : ''}Budget data from your YNAB account.` });
  const groups = { family: ['Family name and location', 'Set your family name and ZIP code', 'home', family], people: ['People and birthdays', 'Manage family members and important dates', 'user', people + datesG], reminders: ['Reminders and morning summary', 'Choose what to be reminded about', 'bell', remind], connections: ['Connections and budgets', 'Link accounts and choose your budget', 'wallet', appsG + ynabG], device: ['This device', 'Display, menu bar, and sync preferences', 'phone', device + nav], meals: ['Meals and Jewish features', 'Custom meals and relevant family traditions', 'utensils', meals], backup: ['Backup and sync', 'Keep your family data safe', 'cloud', settingsBento()], about: ['About Home Base', 'Details about your family organizer', 'info', about] };
  const selected = groups[ui.settingsSection];
  if (selected) return `<div class="settings-detail"><button type="button" class="section-back" data-act="settings-section" data-v="">${icon('chevron', 18)} All settings</button><h2>${selected[0]}</h2>${selected[3]}</div>`;
  return `<div class="settings-hub">${Object.entries(groups).map(([key, [label, help, ic]]) => `<button type="button" class="more-entry" data-act="settings-section" data-v="${key}"><span class="more-icon">${icon(ic, 24)}</span><span><b>${label}</b><small>${help}</small></span>${icon('chevron', 18)}</button>`).join('')}${signout}</div>`;
}

// ---------------------------------------------------------------- passcode + lock
function lockDevice() {
  const cloud = store.adapter.kind === 'cloud';
  const synced = cloud && store.status !== 'error' && store.status !== 'offline' && store.status !== 'saving' && store.status !== 'retired' && !store.adapter.offline;
  const msg = !cloud
    ? 'Sign out on this device? This device-only data stays in this browser, so you can set up again later.'
    : synced
      ? 'Lock Home Base on this device? Your data stays synced and is removed from this browser. To open it again, tap “Join on this device” and type the family passcode.'
      : 'Lock Home Base on this device? Some changes here haven’t synced yet, so this device keeps its copy until you sign back in.';
  if (!confirm(msg)) return;
  clearTimeout(store.saveTimer); store.paused = true;
  if (synced) { localStorage.removeItem('homebase.doc.v1'); localStorage.removeItem(BACKUP_KEY); }
  const was = session; setSession(null);
  // The reminder helper must forget the family key too, and this device stops getting the family's reminders.
  push.disable(was, swReg).finally(() => { location.hash = ''; location.reload(); });
}
function changePassSheet() {
  const d = sheet(`
    <h2><span class="h-ic">${icon('key', 20)}</span>Change family passcode</h2>
    <p class="small muted">Everyone signs in with the new passcode afterwards. This device stays signed in; your other phones and tablets will ask for the new one.</p>
    <label class="field">Current passcode <input type="password" name="current" autocomplete="current-password" required></label>
    <label class="field">New passcode <input type="password" name="next" minlength="6" autocomplete="new-password" required placeholder="At least 6 characters"></label>
    <label class="field">New passcode again <input type="password" name="again" minlength="6" autocomplete="new-password" required></label>
    <label class="check"><input type="checkbox" name="download" checked> Download a backup file first</label>
    <p class="small" data-pass-msg role="status" aria-live="polite"></p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Change passcode</button></div>`,
  (f, action, form) => {
    const msgEl = form.querySelector('[data-pass-msg]');
    const say = (t, bad) => { msgEl.textContent = t; msgEl.style.color = bad ? 'var(--bad-ink)' : ''; };
    const current = String(f.get('current')), next = String(f.get('next')).trim(), again = String(f.get('again')).trim();
    if (next.length < 6) { say('The new passcode needs at least 6 characters.', true); return false; }
    if (next !== again) { say('The two new passcodes don’t match.', true); return false; }
    const btns = form.querySelectorAll('button'); btns.forEach((b) => (b.disabled = true));
    (async () => {
      clearTimeout(store.saveTimer); store.paused = true;
      try {
        if (f.get('download')) actions.export();
        const res = await changePasscode({ session, doc: store.doc, current, next, onStep: (t) => say(t) });
        // Anything typed on this device while the change ran is folded in.
        const doc = mergeDocs(res.doc, store.doc);
        session = res.session; setSession(session);
        store.adapter = res.adapter; store.doc = { ...emptyDoc(), ...doc };
        store.paused = false; store.status = 'saved';
        await store.adapter.local.save(store.doc);
        if (countDiff(doc, res.doc)) store.changed();
        d.close();
        toast('Passcode changed ✓ Use the new one on your other devices');
        rerender();
      } catch (err) {
        store.paused = false;
        console.warn(err);
        say(err.userFacing ? err.message : 'Something went wrong. Nothing was changed; the old passcode still works.', true);
        btns.forEach((b) => (b.disabled = false));
      }
    })();
    return false;
  });
  return d;
}
const countDiff = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

// ---------------------------------------------------------------- quick add (js/quickadd.js)
// Home's + is a speed dial (Esti picked "C. Pop-up bubbles", 2026-11-08): tap it, Home dims and a stack of white
// pills fans out above it (bottom up: Event, Meal, Recipe, …); the + turns into a rose ×. Each pill opens that
// feature's existing add flow. Tapping the dim area or × closes it.
function qaNextHolidayDay() {
  const t = today();
  for (const h of upcomingHolidays()) { const day = hol.holidayDays(h).find((d) => d >= t); if (day) return { h, day }; }
  return null;
}
// Every feature, Menu Bar and More alike (Esti, 11:24 AM), Home excluded.
const qaItems = () => quickAddItems({ features: ROUTES.map(([r]) => r).filter((r) => r !== 'home'), kosherOn: kosher(), upcomingHoliday: !!qaNextHolidayDay() });
function quickAddHtml() {
  const open = !!ui.quickAdd;
  return `${open ? `<div class="qa-dim" data-act="quick-add" aria-hidden="true"></div>
    <section class="qa-sheet" aria-label="Add to Home Base"><span class="qa-grab" aria-hidden="true"></span><h2>Add to Home Base</h2><p>Capture it now, sort it later.</p>
    <div class="qa-stack" role="menu" aria-label="Add">${qaItems().map((x, i) => `<button class="qa-pill" role="menuitem" data-act="qa-go" data-k="${x.k}" style="--i:${i}"><span class="qa-lbl">${esc(x.label)}</span><span class="qa-ic">${icon(x.icon, 24)}</span></button>`).join('')}</div>
    <button type="button" class="qa-brain" data-act="qa-brain"><span class="qa-mic" aria-hidden="true">${icon('mic', 22)}</span><span><b>Brain Dump</b><small>Talk or type, and Home Base sorts it all out.</small></span>${icon('chevron', 18)}</button>
    <button type="button" class="qa-close" data-act="quick-add">Close</button></section>` : ''}
    `;
}
// Widest bubble on top, narrowest at the bottom by the + (Esti, 11:14 AM). quickAddItems sorts by label length;
// this re-sorts by the rendered widths (flex order, so the DOM and the animation index stay as they are).
function qaSortRendered() {
  const pills = [...app.querySelectorAll('.qa-stack .qa-pill')];
  if (!pills.length) return;
  sortBySize(pills, (b) => b.offsetWidth).forEach((b, i) => { b.style.order = String(i); b.style.setProperty('--i', String(i)); });
}
function quickAddGo(k) {
  const x = qaItems().find((y) => y.k === k); ui.quickAdd = false;
  if (!x) { rerender(); return; }
  const f = x.flow;
  if (f.list) {
    // the List bubble opens the list tab used last (Grocery, Walmart, To-dos or one of hers), its add box focused
    const t = clists.resolveTab(localStorage.getItem('homebase.listTab') || ui.listTab || f.list, store.list('lists'));
    ui.listTab = t; ui.listOpen = true; localStorage.setItem('homebase.listTab', t);
    const focus = t === 'grocery' ? f.focus : t === 'todos' ? '.t-new' : '.list-add-in';
    if (route() !== 'lists') location.hash = '#/lists'; else rerender();
    setTimeout(() => { const i = document.querySelector(focus); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } }, 120);
    return;
  }
  if (f.page) { if (route() !== f.page) location.hash = `#/${f.page}`; else rerender(); return; }
  rerender();
  if (f.sheet === 'event') return eventSheet(null, today());
  if (f.sheet === 'meal') return mealPickSheet(today(), 'dinner');
  if (f.sheet === 'chore') return actions['new-chore']();
  if (f.sheet === 'budget') return actions['new-budget']();
  if (f.sheet === 'holiday-meal') { const n = qaNextHolidayDay(); if (n) actions['hol-add-meal']({ dataset: { id: n.h.id, day: n.day } }); }
}

// ---------------------------------------------------------------- Plan Your Week (js/plan.js)
// A full-screen walkthrough, one step per screen. Dinners and the Shabbos menu are written into the meal plan
// itself (the Meals page shows the same thing), activities become calendar events, chores are the chores.
const wpWeek = () => wplan.weekKey(new Date());
const wpGet = (wk) => store.get('weekPlans', wk) || { id: wk, week: wk, done: {}, activities: [] };
const wpPut = (wp) => store.upsert('weekPlans', { ...wp, id: wp.week || wp.id, week: wp.week || wp.id });
const wpShabbos = (wk) => wplan.shabbosSlots(wk, customSlots(store.list('mealSlots')));
const wpHas = (day, slot) => { const p = planFor(day, slot); return !!(p && (planIds(p).length || foodsOf(p).length)); };
// The Meals step's cells: every day, every meal slot of her setup (hidden ones left out, Shabbos meals folded in).
const wpCells = (wk) => wplan.mealCells(wk, mealSlots(), { kosherOn: kosher(), customSlots: customSlots(store.list('mealSlots')) });
const wpFlatCells = (wk) => wpCells(wk).flatMap((d) => d.slots);
function wpContent(wk) {
  const cells = wpFlatCells(wk);
  return { meals: cells.filter((c) => wpHas(c.day, c.slot)).length, total: cells.length };
}
const wpProgress = (wk) => wplan.planProgress(wpGet(wk), wpContent(wk), kosher());
const wpKidIds = () => kids().map((k) => k.id);
const wpWeekChores = (wk) => { const days = wplan.weekDays(wk); return store.list('chores').filter((c) => days.some((d) => x15.choreOn(c, d))); };
function wpMarkDone(wk, key) { const wp = wpGet(wk); if (wp.done && wp.done[key]) return; wpPut({ ...wp, done: { ...(wp.done || {}), [key]: true } }); }
function wpSnapChores(wk) { wpPut({ ...wpGet(wk), chores: wplan.assignmentOf(wpWeekChores(wk), wpKidIds()) }); }

// Home card (Esti picked "B. Progress ring", 2026-11-08 10:18 AM): ring with N/5, the next step, steps left, Continue →.
function hcPlanCard() {
  const pr = wpProgress(wpWeek()); const L = wplan.cardLines(pr); const C = 2 * Math.PI * 21;
  return `<section class="card hc-plan${pr.next ? '' : ' all'}" ${cardAttrs('plan', `Plan Your Week. ${pr.n} of ${pr.total} steps done. ${L.title}. ${L.sub}`)}>
    <div class="hp-ring" aria-hidden="true"><svg viewBox="0 0 50 50" width="50" height="50"><circle class="hp-track" cx="25" cy="25" r="21"/><circle class="hp-arc" cx="25" cy="25" r="21" stroke-dasharray="${wplan.ringDash(pr.n, pr.total, C)}" transform="rotate(-90 25 25)"/></svg><span class="hp-n">${pr.n}/${pr.total}</span></div>
    <div class="hp-body"><h3>Plan Your Week</h3><p class="hp-next">${esc(L.title)}</p><p class="hp-sub">${esc(L.sub)}</p></div>
    <span class="hp-go">${esc(L.pill)} →</span></section>`;
}

const WP_ICONS = { meals: 'utensils', shabbos: 'flame', activities: 'ticket', chores: 'star', review: 'check-circle' };
const WP_SUBS = { meals: 'Every meal, Sunday to Shabbos. Pick a recipe or type one.', shabbos: 'Friday night, Shabbos lunch and shalosh seudos.', activities: 'Pick from Fun or type your own. Each one goes on the calendar.', chores: "This week's chores for each kid.", review: 'Your week at a glance.' };
const wpDayLabel = (d) => `<b>${esc(DOW_LONG[dow(d)])}</b><span>${esc(fmtDate(d, { month: 'long', day: 'numeric' }))}</span>`;
// The Meals page (Esti, 2026-11-08 10:41 AM: "all meals should be on one page and each day should include all meals
// that the person chose for their setup"): one card per day, its meals stacked.
function wpSlotRow(c) {
  const { day, slot } = c; const p = planFor(day, slot); const ms = mealsOf(p); const fs = foodsOf(p);
  const chips = [...ms.map((m) => `<span class="wp-chip">${esc(m.name)}<button type="button" class="wp-x" data-wp="rm-meal" data-day="${day}" data-slot="${esc(slot)}" data-id="${esc(m.id)}" aria-label="Remove ${esc(m.name)} from ${esc(c.label)}">${icon('x', 14)}</button></span>`),
    ...fs.map((f, i) => `<span class="wp-chip typed">${esc(f)}<button type="button" class="wp-x" data-wp="rm-food" data-day="${day}" data-slot="${esc(slot)}" data-i="${i}" aria-label="Remove ${esc(f)} from ${esc(c.label)}">${icon('x', 14)}</button></span>`)];
  const used = new Set(planIds(p));
  const recipes = store.list('meals').slice().sort((a, b) => a.name.localeCompare(b.name)).filter((m) => !used.has(m.id));
  return `<div class="wp-slot${chips.length ? ' has' : ''}${c.shabbos ? ' sh' : ''}"><div class="wp-sl">${c.shabbos ? icon('flame', 14) : ''}${esc(c.label)}</div>
    ${chips.length ? `<div class="wp-chips">${chips.join('')}</div>` : ''}
    <div class="wp-add"><select data-wpsel="meal" data-day="${day}" data-slot="${esc(slot)}" aria-label="Pick a recipe for ${esc(DOW_LONG[dow(day)])} ${esc(c.label)}"><option value="">Pick a recipe</option>${recipes.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select>
    <input type="text" data-wpin="food" data-day="${day}" data-slot="${esc(slot)}" placeholder="Or type it" aria-label="Type a dish for ${esc(DOW_LONG[dow(day)])} ${esc(c.label)}" enterkeyhint="done" maxlength="80"><button type="button" class="wp-plus" data-wp="add-food" data-day="${day}" data-slot="${esc(slot)}" aria-label="Add to ${esc(c.label)}">${icon('plus', 18)}</button></div></div>`;
}
function wpMealDay(dd) {
  const n = dd.slots.filter((c) => wpHas(c.day, c.slot)).length;
  return `<section class="wp-day wp-mday${dd.slots.some((c) => c.shabbos) ? ' sh-day' : ''}${dd.day === today() ? ' today' : ''}" data-day="${dd.day}"><div class="wp-dl">${wpDayLabel(dd.day)}<span class="wp-dn">${n} of ${dd.slots.length}</span></div>
    ${dd.slots.map(wpSlotRow).join('') || '<p class="small muted wp-none">All meals are hidden on this device.</p>'}</section>`;
}
// Esti picked "B. Compact week list" (2026-11-08): each day a bold header, its meals as wrapped chips. A filled chip
// (blush) reads "Breakfast: Eggs & toast", an empty one (white, rose outline) reads "Lunch +"; tapping either opens
// the Meals page's own pick-a-recipe-or-type sheet for that slot. 'cards' (one card per day, pickers inline) is kept
// as the other layout: switch WP_MEALS_LAYOUT.
const WP_MEALS_LAYOUT = 'list';   // 'list' | 'cards'
function wpMealList(wk) {
  return `<div class="wp-week">${wpCells(wk).map((dd) => `<section class="wp-wday${dd.slots.some((c) => c.shabbos) ? ' sh-day' : ''}${dd.day === today() ? ' today' : ''}" data-day="${dd.day}">
    <h3 class="wp-wd">${esc(DOW_LONG[dow(dd.day)])} <span>${esc(fmtDate(dd.day, { month: 'long', day: 'numeric' }))}</span></h3>
    <div class="wp-mchips">${dd.slots.map((c) => { const p = planFor(c.day, c.slot); const name = wpHas(c.day, c.slot) ? planName(p) : '';
      return `<button type="button" class="wp-mc${name ? ' on' : ''}${c.shabbos ? ' sh' : ''}" data-wp="pick" data-day="${c.day}" data-slot="${esc(c.slot)}" aria-label="${esc(DOW_LONG[dow(c.day)])} ${esc(c.label)}${name ? ': ' + esc(name) + '. Change' : '. Add'}">${c.shabbos ? icon('flame', 14) : ''}${name ? `<b>${esc(c.label)}:</b> ${esc(name)}` : `${esc(c.label)} <span class="wp-mplus" aria-hidden="true">+</span>`}</button>`; }).join('') || '<span class="small muted">All meals are hidden on this device.</span>'}</div></section>`).join('')}</div>`;
}
function wpAddRecipe(day, slot, id) { const p = planFor(day, slot); if (!id || planIds(p).includes(id)) return; savePlan(day, slot, [...planIds(p), id]); }
function wpAddFood(day, slot, text) {
  text = String(text || '').trim(); if (!text) return false;
  const m = store.list('meals').find((x) => x.name.trim().toLowerCase() === text.toLowerCase());
  if (m) { wpAddRecipe(day, slot, m.id); return true; }
  const p = planFor(day, slot); savePlan(day, slot, planIds(p), { foods: [...foodsOf(p), text].join('\n') }); return true;
}
function wpSuggest(wk) {
  const cells = wpFlatCells(wk); const filled = {}; const used = [];
  for (const c of cells) { const p = planFor(c.day, c.slot); filled[`${c.day}|${c.slot}`] = planIds(p).concat(foodsOf(p).length ? ['typed'] : []); }
  for (const d of wplan.weekDays(wk)) for (const { p } of plannedOn(d)) used.push(...planIds(p));
  const pick = wplan.suggestMeals(cells, filled, store.list('meals'), used);
  const n = Object.keys(pick).length;
  for (const [k, id] of Object.entries(pick)) { const [d, slot] = k.split('|'); wpAddRecipe(d, slot, id); }
  const empty = cells.filter((c) => !filled[`${c.day}|${c.slot}`].length).length;
  toast(n ? `✨ Filled ${n} ${n === 1 ? 'meal' : 'meals'} from your recipes${n < empty ? '. Add more recipes to fill the rest' : ''}` : empty ? 'No unused recipes left. Add a recipe or type a meal' : 'Every meal is already planned');
}
function wpCopyShabbos(wk) {
  const cur = wpShabbos(wk); const last = wpShabbos(addDays(wk, -7)); let n = 0;
  cur.forEach((x, i) => {
    const lp = planFor(last[i].day, last[i].slot); if (!lp || !(planIds(lp).length || foodsOf(lp).length)) return;
    const p = planFor(x.day, x.slot);
    const ids = [...new Set([...planIds(p), ...planIds(lp)])]; const foods = [...new Set([...foodsOf(p), ...foodsOf(lp)])];
    savePlan(x.day, x.slot, ids, { foods: foods.join('\n') }); n++;
  });
  toast(n ? `Copied ${n} ${n === 1 ? 'meal' : 'meals'} from last Shabbos` : 'Nothing was planned last Shabbos');
}
function wpActivityPicks(q) {
  return wplan.activityChoices(store.list('funSaved'), ui.funRes?.places || [], q).slice(0, 12);
}
const wpPickHtml = (st) => { const list = wpActivityPicks(st.q); return list.length ? list.map((c) => `<button type="button" class="wp-pick" data-wp="add-act" data-place="${esc(c.id)}" data-name="${esc(c.name)}"><span class="wp-pn">${c.fav ? `<span class="wp-fav" aria-label="Saved">${icon('heart', 15)}</span>` : ''}${esc(c.name)}</span><span class="wp-padd">${icon('plus', 16)} Add</span></button>`).join('')
  : `<p class="small muted wp-none">${st.q ? 'No match in Fun. Type it below as your own.' : 'Save places with ♡ on the Fun page and they show up here first. Or type your own below.'}</p>`; };
function wpAddActivity(wk, name, day, placeId = '') {
  const { wp, event } = wplan.addActivity(wpGet(wk), { id: uid(), name, day, placeId, week: wk }, uid());
  if (!event) return false;
  store.upsert('events', event); wpPut(wp);
  toast(`📅 ${event.title} added to ${DOW_LONG[dow(day)]} on the calendar`); return true;
}
function wpBody(key, wk, st) {
  if (key === 'meals') {
    const c = wpContent(wk);
    const tools = `<span class="wp-tb">${kosher() ? `<button type="button" class="btn small" data-wp="copy-shabbos">${icon('refresh', 16)} Copy last Shabbos</button>` : ''}<button type="button" class="btn small wp-suggest" data-wp="suggest">${icon('sparkles', 16)} Suggest</button></span>`;
    if (WP_MEALS_LAYOUT === 'cards') return `<div class="wp-tools"><span class="small muted">${c.meals} of ${c.total} planned</span>${tools}</div>${wpCells(wk).map(wpMealDay).join('')}`;
    return `<p class="small muted wp-mcount">${c.meals} of ${c.total} planned</p>${wpMealList(wk)}<div class="wp-tools wp-tools-end">${tools}</div>`;
  }
  if (key === 'activities') {
    const acts = (wpGet(wk).activities || []).slice().sort((a, b) => (a.day < b.day ? -1 : 1));
    const days = wplan.weekDays(wk);
    return `${acts.length ? `<div class="wp-acts">${acts.map((a) => `<div class="wp-act"><span class="wp-ad">${esc(DOW_LONG[dow(a.day)])}</span><span class="wp-an">${esc(a.name)}</span><button type="button" class="wp-x" data-wp="rm-act" data-id="${esc(a.id)}" aria-label="Remove ${esc(a.name)}">${icon('x', 16)}</button></div>`).join('')}</div>` : ''}
      <div class="field"><span class="small" style="font-weight:700">Which day?</span><div class="wp-days" role="group" aria-label="Which day">${days.map((d) => `<button type="button" class="wp-dp${st.day === d ? ' sel' : ''}" data-wp="act-day" data-day="${d}" aria-pressed="${st.day === d}">${esc(DOW_LONG[dow(d)])}</button>`).join('')}</div></div>
      <label class="wp-search">${icon('search', 18)}<input type="search" id="wp-q" placeholder="Search Fun" aria-label="Search Fun" value="${esc(st.q)}"></label>
      <div class="wp-picks" id="wp-picks">${wpPickHtml(st)}</div>
      <div class="wp-add wp-own"><input type="text" data-wpin="act" placeholder="Or type your own activity" aria-label="Your own activity" enterkeyhint="done" maxlength="80"><button type="button" class="btn small" data-wp="add-own">Add</button></div>`;
  }
  if (key === 'chores') {
    const ks = kids(); const ch = wpWeekChores(wk);
    if (!ks.length) return `<p class="empty">Add your kids in Settings to give them chores.</p>`;
    const kidOpts = (sel) => ks.map((k) => `<option value="${esc(k.id)}" ${k.id === sel ? 'selected' : ''}>${esc(k.name)}</option>`).join('');
    const freqText = (c) => choreWhen(c);
    const row = (c, k) => { const col = hc.safeColor(k && k.color); const ini = hc.firstInitial(k && k.name);
      return `<div class="hc-chore wp-chore${col ? '' : ' nobody'}"${col ? ` style="--who:${col}"` : ''}><span class="wp-cb" aria-hidden="true"><span class="hc-ring"></span>${col && ini ? `<b class="hc-badge">${esc(ini)}</b>` : ''}</span>
        <span class="wp-ct"><b>${esc(c.emoji || '')} ${esc(c.title)}</b><span>${esc(freqText(c))}</span></span>
        <select data-wpsel="reassign" data-id="${esc(c.id)}" aria-label="Who does ${esc(c.title)}">${k ? '' : '<option value="" selected>Nobody yet</option>'}${kidOpts(k && k.id)}</select></div>`; };
    const groups = ks.map((k) => ({ k, list: ch.filter((c) => choreview.hasAssignee(c, k.id)) }));
    const none = ch.filter((c) => !choreview.assigneesOf(c).length);
    return `<div class="wp-tools"><span class="small muted">${wplan.choresAssigned(ch, wpKidIds(), wplan.weekDays(wk), x15.choreOn)} assigned</span><button type="button" class="btn small" data-wp="same-chores">${icon('refresh', 16)} Same as last week</button></div>
      ${groups.map(({ k, list }) => `<div class="wp-kid" style="--who:${hc.safeColor(k.color) || 'var(--tick-line)'}"><h4><span class="wp-kdot">${esc(hc.firstInitial(k.name))}</span>${esc(k.name)} <span class="muted small">${list.length} ${list.length === 1 ? 'chore' : 'chores'}</span></h4>${list.map((c) => row(c, k)).join('') || '<p class="small muted wp-none">No chores this week</p>'}</div>`).join('')}
      ${none.length ? `<div class="wp-kid"><h4>Not assigned</h4>${none.map((c) => row(c, null)).join('')}</div>` : ''}
      <div class="wp-add wp-newchore"><input type="text" data-wpin="chore" placeholder="Add a chore" aria-label="New chore" enterkeyhint="done" maxlength="60"><select data-wpsel="chore-kid" aria-label="For">${kidOpts(st.choreKid || ks[0].id)}</select><button type="button" class="btn small" data-wp="add-chore">Add</button></div>`;
  }
  // review
  const c = wpContent(wk); const wp = wpGet(wk); const ch = wpWeekChores(wk);
  const dn = wpCells(wk).map((dd) => { const xs = dd.slots.map((x) => { const p = planFor(x.day, x.slot); return p && planName(p) ? `${x.label} ${planName(p)}` : ''; }).filter(Boolean); return xs.length ? `${DOW_LONG[dow(dd.day)]}: ${xs.join(' · ')}` : ''; }).filter(Boolean);
  const acts = wplan.activitiesLine(wp.activities, (d) => DOW_LONG[dow(d)]);
  const nCh = wplan.choresAssigned(ch, wpKidIds(), wplan.weekDays(wk), x15.choreOn);
  const card = (step, ic, title, lines) => `<button type="button" class="wp-sum" data-wp="go" data-step="${step}"><span class="h-ic">${icon(ic, 20)}</span><span class="wp-st"><b>${esc(title)}</b>${lines.map((l) => `<span>${esc(l)}</span>`).join('')}</span>${icon('chevron', 16)}</button>`;
  return `<div class="wp-sums">
      ${card('meals', 'utensils', `Meals ${c.meals} of ${c.total} planned`, dn)}
      ${card('activities', 'ticket', acts ? `Activities: ${acts}` : 'Activities: none yet', [])}
      ${card('chores', 'star', `Chores ${nCh} assigned`, [])}
    </div>
    <button type="button" class="btn wp-shop" data-wp="shop">${icon('cart', 18)} Add all to shopping list</button>`;
}
function wpShopGroups(wk) {
  const groups = []; const seen = new Set();
  const add = (title, p) => { const ms = mealsOf(p); if (!ms.length) return; const items = ingOf(ms).filter((x) => !seen.has(x.toLowerCase())); items.forEach((x) => seen.add(x.toLowerCase())); if (items.length) groups.push({ title: `${title}: ${ms.map((m) => m.name).join(', ')}`, items }); };
  for (const x of wpFlatCells(wk)) add(`${DOW_LONG[dow(x.day)]} ${x.shabbos ? x.label : x.label.toLowerCase()}`, planFor(x.day, x.slot));
  return groups;
}
function planSheet(start) {
  const wk = wpWeek();
  document.querySelector('dialog.plan-sheet')?.remove();
  const d = document.createElement('dialog'); d.className = 'plan-sheet'; d.setAttribute('aria-labelledby', 'wp-h');
  document.body.appendChild(d);
  const steps = () => wplan.planSteps(kosher());
  let key = start && steps().includes(start) ? start : wpProgress(wk).next || 'review';
  const st = { q: '', day: wplan.weekDays(wk).includes(today()) ? today() : wk, choreKid: '' };
  const draw = (keepScroll = true) => {
    const ss = steps(); if (!ss.includes(key)) key = ss[0];
    const i = ss.indexOf(key); const pr = wpProgress(wk); const body = d.querySelector('.wp-body'); const y = keepScroll && body ? body.scrollTop : 0;
    d.innerHTML = `<div class="wp-wrap">
      <header class="wp-head"><div class="wp-top"><span class="wp-count">Step ${i + 1} of ${ss.length}</span><span class="wp-tr"><a class="icon-btn wp-gear" href="#/settings" data-wp="gear" title="Settings" aria-label="Settings" data-act="settings-home">${icon('settings', 22)}</a><button type="button" class="x wp-close" data-wp="close" aria-label="Close">${icon('x', 20)}</button></span></div>
        <div class="wp-dashes" aria-hidden="true">${ss.map((k, j) => `<span class="${j === i ? 'cur' : ''}${pr.done.includes(k) ? ' done' : ''}"></span>`).join('')}</div>
        <h2 id="wp-h" tabindex="-1"><span class="h-ic">${icon(WP_ICONS[key], 22)}</span>${esc(wplan.STEP_NAMES[key])}${pr.done.includes(key) ? '<span class="wp-ok" aria-label="Done">✓</span>' : ''}</h2>
        <p class="small muted wp-sub">${esc(WP_SUBS[key])}</p></header>
      <div class="wp-body">${wpBody(key, wk, st)}</div>
      <footer class="wp-foot"><button type="button" class="btn ghost" data-wp="back" ${i === 0 ? 'disabled' : ''}>${icon('chevron-left', 18)} Back</button>
        ${key === 'review' ? '' : '<button type="button" class="btn ghost" data-wp="skip">Skip</button>'}
        <button type="button" class="btn primary" data-wp="next">${key === 'review' ? 'Done ✓' : 'Next'}</button></footer></div>`;
    const nb = d.querySelector('.wp-body'); if (nb) nb.scrollTop = y;
  };
  const go = (k) => { key = k; draw(false); d.querySelector('#wp-h')?.focus({ preventScroll: true }); };
  const move = (n) => { const ss = steps(); const i = ss.indexOf(key) + n; if (i >= 0 && i < ss.length) go(ss[i]); };
  const commit = (fn) => { fn(); draw(); };
  d.addEventListener('click', (e) => {
    if (e.target === d) return;
    const b = e.target.closest('[data-wp]'); if (!b || b.disabled) return;
    const a = b.dataset.wp; const { day, slot } = b.dataset;
    if (a === 'close') return d.close();
    if (a === 'gear') { d.close(); if (location.hash !== '#/settings') location.hash = '#/settings'; return; }   // the gear, top right on every page

    if (a === 'back') return move(-1);
    if (a === 'skip') return move(1);
    if (a === 'next') { wpMarkDone(wk, key); if (key === 'chores') wpSnapChores(wk); if (key === 'review') { d.close(); toast('Week planned ✓'); return; } return move(1); }
    if (a === 'go') return go(b.dataset.step);
    if (a === 'suggest') return commit(() => wpSuggest(wk));
    if (a === 'pick') return mealPickSheet(day, slot);   // the Meals page's own sheet; the store change re-draws this step
    if (a === 'copy-shabbos') return commit(() => wpCopyShabbos(wk));
    if (a === 'rm-meal') { const p = planFor(day, slot); return commit(() => savePlan(day, slot, planIds(p).filter((x) => x !== b.dataset.id))); }
    if (a === 'rm-food') { const p = planFor(day, slot); const fs = foodsOf(p); fs.splice(Number(b.dataset.i), 1); return commit(() => savePlan(day, slot, planIds(p), { foods: fs.join('\n') })); }
    if (a === 'add-food') { const inp = b.parentElement.querySelector('input'); if (!wpAddFood(day, slot, inp.value)) { inp.focus(); return; } return draw(); }
    if (a === 'act-day') { st.day = b.dataset.day; return draw(); }
    if (a === 'add-act') return commit(() => wpAddActivity(wk, b.dataset.name, st.day, b.dataset.place));
    if (a === 'add-own') { const inp = d.querySelector('[data-wpin=act]'); if (!String(inp.value).trim()) { inp.focus(); return; } return commit(() => wpAddActivity(wk, inp.value, st.day)); }
    if (a === 'rm-act') { const r = wplan.removeActivity(wpGet(wk), b.dataset.id); return commit(() => { if (r.eventId) store.remove('events', r.eventId); wpPut(r.wp); }); }
    if (a === 'same-chores') {
      return commit(() => {
        const last = store.get('weekPlans', addDays(wk, -7)); const moves = wplan.sameAsLastWeek(store.list('chores'), last && last.chores, wpKidIds());
        for (const m of moves) { const c = store.get('chores', m.id); if (c) store.upsert('chores', { ...c, kidId: m.kidId, kidIds: [m.kidId], completionMode: 'each' }); }
        wpSnapChores(wk); wpMarkDone(wk, 'chores');
        toast(moves.length ? `Moved ${moves.length} ${moves.length === 1 ? 'chore' : 'chores'} back to last week's kid` : "Same chores as last week ✓");
      });
    }
    if (a === 'add-chore') {
      const inp = d.querySelector('[data-wpin=chore]'); const title = String(inp.value).trim(); if (!title) { inp.focus(); return; }
      const kidId = d.querySelector('[data-wpsel=chore-kid]').value; st.choreKid = kidId;
      return commit(() => { store.upsert('chores', { createdOn: today(), title, emoji: '⭐', stars: 1, kidId, kidIds: [kidId], completionMode: 'each', freq: 'daily', days: [], monthDay: null }); wpSnapChores(wk); toast('Chore added'); });
    }
    if (a === 'shop') { const g = wpShopGroups(wk); if (!g.length) { toast('No planned recipes with ingredients this week'); return; } addToListSheet(`Week of ${fmtDate(wk, { month: 'long', day: 'numeric' })}`, g); }
  });
  d.addEventListener('change', (e) => {
    const el = e.target; const w = el.dataset.wpsel;
    if (w === 'meal' && el.value) return commit(() => wpAddRecipe(el.dataset.day, el.dataset.slot, el.value));
    if (w === 'reassign' && el.value) return commit(() => { const c = store.get('chores', el.dataset.id); if (c) store.upsert('chores', { ...c, kidId: el.value, kidIds: [el.value], completionMode: 'each' }); wpSnapChores(wk); });
    if (w === 'chore-kid') st.choreKid = el.value;
  });
  d.addEventListener('input', (e) => { if (e.target.id === 'wp-q') { st.q = e.target.value; const box = d.querySelector('#wp-picks'); if (box) box.innerHTML = wpPickHtml(st); } });
  d.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.dataset?.wpin) return; e.preventDefault();
    const t = e.target; const kind = t.dataset.wpin;
    if (kind === 'food') { if (wpAddFood(t.dataset.day, t.dataset.slot, t.value)) { draw(); d.querySelector(`[data-wpin=food][data-day="${t.dataset.day}"][data-slot="${CSS.escape(t.dataset.slot)}"]`)?.focus(); } }
    else if (kind === 'act') d.querySelector('[data-wp=add-own]')?.click();
    else if (kind === 'chore') d.querySelector('[data-wp=add-chore]')?.click();
  });
  // a sync from another device re-draws the step, unless something is being typed
  const off = store.on((doc, kind) => { if (kind === 'status' || !d.isConnected) return; const a = document.activeElement; if (a && d.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && a.value) return; draw(); });
  d.addEventListener('close', () => { off(); d.remove(); rerenderIf('home'); });
  draw(false); d.showModal(); d.querySelector('#wp-h')?.focus({ preventScroll: true });
  return d;
}

// ---------------------------------------------------------------- sheets
// Calendar people filter: one stacked-faces button; its popover lists Everyone + each person.
function whoButton() {
  const ms = members(); const open = !!ui.calWhoOpen; const any = ui.calWho.size > 0;
  const faces = ms.map((m) => `<span class="who-face ${any && !ui.calWho.has(m.id) ? 'off' : ''}" style="background:${m.color}" aria-hidden="true">${photoImage(m) || esc(initialOf(m.name))}</span>`).join('');
  const label = whoLabel(ui.calWho, ms);
  const row = (m) => { const on = m.id === 'family' ? !any : ui.calWho.has(m.id); return `<button class="who-opt ${on ? 'sel' : ''}" role="menuitemcheckbox" aria-checked="${on}" data-act="toggle-member" data-id="${m.id}"><span aria-hidden="true">${m.id === 'family' ? icon('everyone', 22) : `<span class="dot" style="background:${m.color}"></span>`}</span><span class="who-name">${esc(m.name)}</span><span class="who-check" aria-hidden="true">${on ? '✓' : ''}</span></button>`; };
  return `<div class="who-wrap">
      <button class="who-btn ${open || any ? 'on' : ''}" data-act="who-open" aria-haspopup="true" aria-expanded="${open}" aria-label="Show events for: ${esc(label)}"><span class="who-faces">${any ? faces : icon('everyone', 28)}</span><span class="who-label">${esc(label)} <span class="who-caret" aria-hidden="true">▾</span></span></button>
      ${open ? `<div class="who-pop" role="menu" aria-label="Show whose events">${[FAMILY, ...ms].map(row).join('')}<div class="who-foot"><button class="who-done" data-act="who-done">Done</button></div></div>` : ''}
    </div>`;
}
function sheet(html, onSubmit, bar = '') {
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.innerHTML = `<form class="sheet-inner${bar ? ' stack' : ''}" method="dialog">${bar ? `<header class="editor-top bar"><button type="button" class="ed-cancel" data-close>Cancel</button><h2>${esc(bar)}</h2><button type="submit" class="btn ed-save" value="save">Save</button></header>`
    : `<header class="editor-top"><button type="button" class="icon-btn ed-back" data-close aria-label="Close editor">${icon('chevron', 22)}</button><span class="hb-brand">${iconFilled('home', 20)} Home Base</span></header>`}${html}</form>`;
  document.body.appendChild(d);
  const form = d.querySelector('form');
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest?.('[data-close]')) d.close(); });
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'button' || e.target.type === 'submit') return;
    const save = form.querySelector('button[value="save"]');
    if (!save) return;
    e.preventDefault();
    form.requestSubmit(save);
  });
  form.addEventListener('submit', (e) => {
    const btn = e.submitter;
    if (btn && btn.value === 'cancel') return;
    e.preventDefault();
    const res = onSubmit(new FormData(form), btn ? btn.value : 'save', form);
    if (res !== false) d.close();
  });
  d.showModal();
  const first = form.querySelector('input[type=text]'); if (first && !first.value) first.focus();
  return d;
}
const whoPick = (selected = []) => `<div class="who-pick" role="group" aria-label="Who">${[FAMILY, ...members()].map((m) => `<label style="--c:${m.color}"><input type="checkbox" name="who" value="${m.id}" ${selected.includes(m.id) ? 'checked' : ''}><span>${m.id === 'family' ? icon('everyone', 22) : `<span class="dot" style="background:${m.color}"></span>`}${esc(m.name)}</span></label>`).join('')}</div>`;
const daysPick = (selected = [], name = 'days') => `<div class="days-pick" role="group" aria-label="Days">${DOW.map((x, i) => `<label><input type="checkbox" name="${name}" value="${i}" ${selected.includes(i) ? 'checked' : ''}><span>${x === 'Shabbos' ? 'Shab' : x}</span></label>`).join('')}</div>`;

// Repeat choices; "monthly" comes in Samsung's three flavours, labelled from the start date.
function repeatOptions(date, r, keepStale = true) {
  const mo = monthlyOptions(date);
  const cur = r.freq === 'monthly' ? 'monthly:' + (r.monthBy || 'date') : r.freq;
  const opts = [['none', 'Doesn’t repeat'], ['daily', 'Every day'], ['weekly', 'Every week'], ...mo.map((o) => ['monthly:' + o.by, o.label]), ['yearly', 'Every year']];
  // An older or edited series whose monthly kind no longer fits the date still shows what it is.
  if (keepStale && cur.startsWith('monthly:') && !opts.some(([v]) => v === cur)) opts.splice(3, 0, [cur, recurLabel(r, date)]);
  return opts.map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
}
function eventSheet(ev, on, prefill = null) {
  const isNew = !ev;
  ev = ev || { title: '', date: on || ui.calDate, start: '17:00', end: '18:00', allDay: false, who: ui.calWho.size ? [...ui.calWho] : ['family'], recur: { freq: 'none', days: [] }, ...(prefill || {}) };
  const r = ev.recur || { freq: 'none', days: [] };
  const recurring = r.freq !== 'none';
  const selectedReminders = x15.reminderMinutes(ev);
  const reminderOptions = [...new Set([0, ...x15.REMIND_OPTIONS.filter(([v]) => v > 0).map(([v]) => v), 2880, 10080, ...selectedReminders])].sort((a,b) => a-b);
  const d = sheet(`
    <h2>${isNew ? 'Add event' : 'Edit event'}</h2><p class="sheet-sub">A few details and you’re set.</p>
    <div class="field ev-title"><label for="ev-title">${icon('list', 20)}Title</label>
      <div class="hl-wrap"><div class="hl-back" aria-hidden="true"></div><input type="text" id="ev-title" name="title" value="${esc(ev.title)}" required placeholder="e.g. Dentist 3pm" autocomplete="off"></div>
      <div class="time-hit" hidden role="status"></div></div>
    <label class="field has-ic">${icon('calendar', 20)}Date <input type="date" name="date" value="${esc(ev.date)}" required></label>
    <div class="field ev-loc"><label for="ev-loc">${icon('pin', 20)}Location / address</label>
      <div class="ev-loc-body">${ev.location ? `<div class="ev-loc-view"><a class="ev-loc-link" href="${esc(hh.mapsUrl(ev.location))}" target="_blank" rel="noopener">${esc(ev.location)}</a><button type="button" class="ev-loc-edit" data-loc-edit>Edit</button></div>` : ''}<input type="text" id="ev-loc" name="location" value="${esc(ev.location || '')}" placeholder="Type an address" ${ev.location ? 'hidden' : ''}></div></div>
    <label class="field has-ic ev-switch">${icon('clock', 20)}All day <input type="checkbox" name="allDay" ${ev.allDay ? 'checked' : ''}></label>
    <div class="grid two" data-times><label class="field has-ic">${icon('clock', 20)}Starts <input type="time" name="start" value="${esc(ev.start || '')}"></label><label class="field has-ic">${icon('clock', 20)}Ends <input type="time" name="end" value="${esc(ev.end || '')}"></label></div>
    <div class="field ev-for"><span>${icon('users', 20)}For</span>${whoPick(ev.who || [])}</div>
    <label class="field has-ic">${icon('refresh', 20)}Repeat <select name="freq">${repeatOptions(ev.date, r)}</select></label>
    <div class="field" data-weekly ${r.freq === 'weekly' ? '' : 'hidden'}><span>On</span>${daysPick(r.days && r.days.length ? r.days : [dow(ev.date)])}</div>
    <label class="field has-ic ev-switch">${icon('bell', 20)}Remind me <input type="checkbox" name="remindOn" ${selectedReminders.length ? 'checked' : ''}></label>
    <div class="ev-reminders" data-remind ${selectedReminders.length ? '' : 'hidden'}>
      <p class="small muted">Choose one or more times. All-day events use 9:00 AM.</p>
      <div class="ev-reminder-options" role="group" aria-label="Notification times">${reminderOptions.map(m => `<label class="check"><input type="checkbox" name="reminderMinutes" value="${m}" ${selectedReminders.includes(m) ? 'checked' : ''}>${esc(x15.reminderChoiceLabel(m))}</label>`).join('')}</div>
      <div class="ev-reminder-custom"><label>Custom amount<input type="number" name="reminderAmount" min="0.01" max="20160" step="any" inputmode="decimal" placeholder="e.g. 45"></label><label>Custom unit<select name="reminderUnit"><option value="minutes">Minutes</option><option value="hours">Hours</option><option value="days">Days</option></select></label><button type="button" class="btn small" data-reminder-add>Add time</button></div>
      <p class="small muted">Custom times can be up to 14 days before the event.</p>
    </div>
    <label class="field has-ic" data-until ${recurring ? '' : 'hidden'}>${icon('calendar', 20)}Repeat ends <input type="date" name="until" value="${esc(r.until || '')}"></label>
    <label class="field">Notes <textarea name="notes">${esc(ev.notes || '')}</textarea></label>
    ${!isNew && recurring ? '<p class="small muted">Changes apply to every time this repeats.</p>' : ''}
    <div class="sheet-actions">
      ${!isNew ? (recurring ? `<button class="btn danger" value="delete-one" formnovalidate>Delete this day</button><button class="btn danger" value="delete" formnovalidate>Delete all</button>` : `<button class="btn danger" value="delete" formnovalidate>Delete</button>`) : ''}
      <span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save event</button></div>`,
    (f, action) => {
      if (action === 'delete') { store.remove('events', ev.id); toast('Event deleted'); return; }
      if (action === 'delete-one') { store.upsert('events', { ...ev, exceptions: [...(ev.exceptions || []), on] }); toast('Removed for that day'); return; }
      const [freq, monthBy] = String(f.get('freq')).split(':');
      let who = f.getAll('who');
      if (who.includes('family') || !who.length) who = ['family'];
      const days = f.getAll('days').map(Number);
      const date = String(f.get('date'));
      let title = String(f.get('title')).trim();
      if (hit && !hitUndone) title = stripTime(title, hit);   // the detected time moves into the time fields
      const recur = { freq, days: freq === 'weekly' ? (days.length ? days : [dow(date)]) : [], until: freq !== 'none' ? String(f.get('until') || '') : '' };
      if (freq === 'monthly') { recur.monthBy = monthBy || 'date'; if (recur.monthBy !== 'date') { recur.wd = dow(date); if (recur.monthBy === 'weekday') recur.nth = nthOfMonth(date); } }
      const reminders = f.get('remindOn') ? x15.reminderMinutes({ reminders: f.getAll('reminderMinutes') }) : [];
      if (f.get('remindOn') && !reminders.length) { toast('Choose at least one reminder time'); return false; }
      const item = {
        ...(isNew ? {} : ev), title, date, allDay: !!f.get('allDay'),
        start: f.get('allDay') ? '' : String(f.get('start') || ''), end: f.get('allDay') ? '' : String(f.get('end') || ''),
        who, location: String(f.get('location') || '').trim(), notes: String(f.get('notes') || ''), recur, reminders, remind: reminders.find(m => m > 0) || 0,
      };
      if (reminders.length) setTimeout(() => enablePush(true), 300);   // the event saves either way
      delete item.on;
      if (!item.title) return false;
      store.upsert('events', item);
      toast(isNew ? 'Event added' : 'Event saved');
    });
  const form = d.querySelector('form');
  form.querySelector('[data-reminder-add]').addEventListener('click', () => {
    const amount = form.elements.namedItem('reminderAmount');
    const minutes = x15.customReminderMinutes(amount.value, form.elements.namedItem('reminderUnit').value);
    if (minutes === null) { toast('Enter a time from 1 minute to 14 days before'); return; }
    const options = form.querySelector('.ev-reminder-options');
    let box = options.querySelector(`input[value="${minutes}"]`);
    if (!box) { options.insertAdjacentHTML('beforeend', `<label class="check"><input type="checkbox" name="reminderMinutes" value="${minutes}">${esc(x15.reminderChoiceLabel(minutes))}</label>`); box = options.querySelector(`input[value="${minutes}"]`); }
    box.checked = true; amount.value = '';
  });
  // --- time typed in the title: detect, highlight, fill the times, strip on save, undo
  const ti = form.querySelector('#ev-title'); const back = form.querySelector('.hl-back'); const chip = form.querySelector('.time-hit');
  let hit = null; let hitUndone = false; let before = null; let ignored = '';
  const paint = () => {
    const v = ti.value;
    back.innerHTML = hit && !hitUndone ? esc(v.slice(0, hit.index)) + `<mark>${esc(v.slice(hit.index, hit.index + hit.length))}</mark>` + esc(v.slice(hit.index + hit.length)) : esc(v);
    back.scrollLeft = ti.scrollLeft;
    if (hit && !hitUndone) {
      chip.hidden = false;
      chip.innerHTML = `<span>⏰ Time set to ${esc(fmtTime(hit.start))}–${esc(fmtTime(hit.end || addHour(hit.start)))} · “${esc(hit.text)}” comes out of the title when you save</span><button type="button" class="linkish" data-undo>Undo</button>`;
    } else chip.hidden = true;
  };
  const detect = () => {
    const h = detectTime(ti.value);
    if (h && h.text.toLowerCase() === ignored) { hit = null; paint(); return; }
    if (h) {
      if (!hit || hitUndone) before = { start: form.start.value, end: form.end.value, allDay: form.allDay.checked };
      hit = h; hitUndone = false;
      form.allDay.checked = false;
      form.start.value = h.start;
      form.end.value = h.end || addHour(h.start);
      sync();
    } else if (hit && !hitUndone) { restore(); hit = null; }
    paint();
  };
  const restore = () => { if (before) { form.start.value = before.start; form.end.value = before.end; form.allDay.checked = before.allDay; sync(); } };
  const addHour = (t) => { const [h, m] = t.split(':').map(Number); const x = Math.min(h * 60 + m + 60, 23 * 60 + 59); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
  chip.addEventListener('click', (e) => { if (!e.target.closest('[data-undo]')) return; ignored = hit ? hit.text.toLowerCase() : ''; hitUndone = true; restore(); paint(); toast('Kept as typed'); ti.focus(); });
  ti.addEventListener('input', detect);
  ti.addEventListener('scroll', () => { back.scrollLeft = ti.scrollLeft; });
  paint();
  form.querySelector('[data-loc-edit]')?.addEventListener('click', () => {
    form.querySelector('.ev-loc-view')?.remove();
    const loc = form.querySelector('#ev-loc');
    if (loc) { loc.hidden = false; loc.focus(); loc.select(); }
  });
  // --- Everyone ⇄ people
  form.querySelectorAll('input[name=who]').forEach((b) => b.addEventListener('change', () => {
    const boxes = [...form.querySelectorAll('input[name=who]')];
    if (b.value === 'family' && b.checked) boxes.forEach((x) => { if (x !== b) x.checked = false; });
    else if (b.value !== 'family' && b.checked) boxes.find((x) => x.value === 'family').checked = false;
    if (!boxes.some((x) => x.checked)) boxes.find((x) => x.value === 'family').checked = true;
  }));
  // --- repeat options follow the date
  form.date.addEventListener('change', () => {
    const [fq, by] = form.freq.value.split(':');
    const cur = fq === 'monthly' ? { freq: 'monthly', monthBy: by } : { freq: fq };
    form.freq.innerHTML = repeatOptions(form.date.value || ev.date, cur, false);
    if (fq === 'monthly' && !form.freq.value.startsWith('monthly')) form.freq.value = 'monthly:date';
  });
  function sync() {
    const fq = form.freq.value.split(':')[0];
    form.querySelector('[data-weekly]').hidden = fq !== 'weekly';
    form.querySelector('[data-until]').hidden = fq === 'none';
    form.querySelector('[data-times]').hidden = form.allDay.checked;
    form.querySelector('[data-remind]').hidden = !form.remindOn.checked;
    form.querySelectorAll('[data-remind] input, [data-remind] select, [data-remind] button').forEach(el => { el.disabled = !form.remindOn.checked; });
  }
  form.addEventListener('change', sync); sync();
}

function choreSheet(c) {
  const isNew = !c;
  c = c || { title: '', emoji: '', stars: 1, kidId: member(ui.choreKid)?.id || kids()[0]?.id || '', days: [] };
  const freq = x15.choreFreq(c); const start = c.date || c.repeatAnchor || today(); const interval = x15.choreInterval(c);
  const selectedPeople = choreview.assigneesOf(c);
  const monthChoice = c.monthBy === 'weekday' ? String(c.nth || 1) : c.monthBy === 'last' ? 'last' : 'date';
  const d0 = sheet(`<h2>${isNew ? 'New chore' : 'Edit chore'}</h2>
    <label class="field">Chore <input type="text" name="title" value="${esc(c.title)}" required placeholder="e.g. Put toys away, or Morning routine"></label>
    <div class="grid two"><label class="field">Emoji <input type="text" name="emoji" value="${esc(choreview.choreEmoji(c))}" maxlength="4" placeholder="e.g. 🧸"></label><label class="field">Stars <input type="number" name="stars" min="1" max="20" value="${c.stars || 1}"></label></div>
    <label class="field">Time <input type="time" name="time" value="${esc(choreview.cleanTime(c.time))}"></label>
    <p class="small muted" style="margin:-6px 0 0">No time = it goes under “Anytime today”.</p>
    <label class="check">Remind me <input type="checkbox" name="notify" ${c.reminderTime ? 'checked' : ''}></label><label class="field">Reminder time <input type="time" name="reminderTime" value="${esc(c.reminderTime || c.time || '09:00')}"></label>
    <p class="small muted" style="margin:-6px 0 0">Reminders follow this repeat schedule.</p>
    <label class="field">Sub-chores (one per line) <textarea name="steps" rows="4" placeholder="🪥 Brush teeth&#10;👗 Get dressed&#10;🥣 Breakfast">${esc(choreview.stepsText(c.steps))}</textarea></label>
    <div class="field" data-cwho><span>For</span><div class="who-pick chore-who" role="group" aria-label="Who does this chore">
      <label style="--c:var(--family)"><input type="checkbox" name="kidIds" value="" ${selectedPeople.length ? '' : 'checked'}><span>${icon('everyone', 22)}Everyone</span></label>
      ${members().map((k) => `<label style="--c:${k.color}"><input type="checkbox" name="kidIds" value="${esc(k.id)}" ${selectedPeople.includes(k.id) ? 'checked' : ''}><span><span class="dot" style="background:${k.color}"></span>${esc(k.name)}</span></label>`).join('')}
    </div><small class="small muted">Choose one or more people.</small></div>
    <div class="field" data-ccompletion hidden><span>Who completes it?</span><select name="completionMode" aria-label="Who completes it?"><option value="each" ${c.completionMode !== 'any' ? 'selected' : ''}>Each person must do it</option><option value="any" ${c.completionMode === 'any' ? 'selected' : ''}>Anyone can take it</option></select><small class="small muted" data-ccompletion-help>One completion finishes it for everyone.</small></div>
    <label class="field">Notes <textarea name="notes" rows="2">${esc(c.notes || '')}</textarea></label>
    <label class="field">Repeats <select name="freq">${[['once', 'Once'], ['daily', 'daily'], ['weekly', 'weekly'], ['monthly', 'monthly'], ['yearly', 'annually']].map(([v, l]) => `<option value="${v}" ${freq === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="field" data-cinterval>Repeat every <span class="chore-interval"><input type="number" name="interval" min="1" max="99" step="1" value="${interval}" aria-label="Repeat interval"><span data-interval-unit>days</span></span></label>
    <div class="field" data-cdays ${freq === 'weekly' ? '' : 'hidden'}><span>On</span>${daysPick(c.days || [])}</div>
    <div class="field" data-cmonth ${freq === 'monthly' ? '' : 'hidden'}><span>Monthly on</span><div class="chore-month"><select name="monthBy" aria-label="Monthly pattern">${[['date', 'Day of the month'], ['1', 'First weekday'], ['2', 'Second weekday'], ['3', 'Third weekday'], ['4', 'Fourth weekday'], ['last', 'Last weekday']].map(([v, l]) => `<option value="${v}" ${monthChoice === v ? 'selected' : ''}>${l}</option>`).join('')}</select><input type="number" name="monthDay" aria-label="Day of the month" min="1" max="31" value="${Number(c.monthDay) || Number(start.slice(8, 10))}"><select name="monthWday" aria-label="Monthly weekday">${DOW_LONG.map((day, n) => `<option value="${n}" ${Number(c.wd ?? dow(start)) === n ? 'selected' : ''}>${day}</option>`).join('')}</select></div></div>
    <label class="field" data-cdate><span data-cdate-label>Date</span><input type="date" name="date" value="${esc(start)}"></label>
    ${!isNew && c.freq === 'once' ? '<button class="btn ghost to-backlog" value="backlog" formnovalidate>Move back to backlog</button>' : ''}
    ${!isNew && choreStreakOf(c) >= 2 ? `<p class="small muted" style="margin:0">🔥 ${choreStreakOf(c)} in a row</p>` : ''}
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      if (action === 'delete') { store.remove('chores', c.id); return; }
      if (action === 'backlog') { store.remove('chores', c.id); store.upsert('todos', { title: c.title, who: c.kidId || '', notes: c.notes || '', done: false }); toast('Moved back to the backlog'); return; }
      const freq = String(f.get('freq') || 'daily'); const people = f.getAll('kidIds').map(String).filter(Boolean); const forId = people[0] || '';
      const date = String(f.get('date') || today()); const repeating = ['daily', 'weekly', 'monthly'].includes(freq);
      let days = [...new Set(f.getAll('days').map(Number))].sort(); if (freq === 'weekly' && !days.length) days = [dow(date)];
      const monthChoice = String(f.get('monthBy') || 'date'); const monthBy = monthChoice === 'date' ? 'date' : monthChoice === 'last' ? 'last' : 'weekday';
      const next = { ...(isNew ? { createdOn: today() } : c), reminderTime: f.get('notify') ? String(f.get('reminderTime') || '09:00') : '', title: String(f.get('title')).trim(), emoji: String(f.get('emoji') || '').trim(), time: choreview.cleanTime(f.get('time')), steps: choreview.parseSteps(f.get('steps')), stars: people.some((id) => isKid(id)) ? Math.max(1, Number(f.get('stars')) || 1) : 0, kidId: forId, kidIds: people, completionMode: people.length > 1 && String(f.get('completionMode')) === 'any' ? 'any' : 'each', notes: String(f.get('notes') || '').trim(), date, freq, days: freq === 'weekly' ? days : [], monthDay: freq === 'monthly' && monthBy === 'date' ? Math.max(1, Math.min(31, Number(f.get('monthDay')) || 1)) : null, interval: repeating ? Math.max(1, Math.min(99, Math.round(Number(f.get('interval')) || 1))) : 1, repeatAnchor: repeating ? date : (c.repeatAnchor || '') };
      if (freq === 'monthly') { next.monthBy = monthBy; next.nth = monthBy === 'weekday' ? Number(monthChoice) : null; next.wd = monthBy !== 'date' ? Number(f.get('monthWday')) : null; }
      else { delete next.monthBy; delete next.nth; delete next.wd; }
      store.upsert('chores', next);
      if (f.get('notify')) enablePush(true); toast(isNew ? 'Chore added' : 'Chore saved');
    });
  const cf = d0.querySelector('form');
  const syncC = () => {
    const freq = cf.freq.value; const people = [...cf.querySelectorAll('input[name=kidIds]:checked')].map((x) => x.value).filter(Boolean); const multiple = people.length > 1;
    cf.querySelector('[data-cdays]').hidden = freq !== 'weekly';
    cf.querySelector('[data-cmonth]').hidden = freq !== 'monthly';
    cf.querySelector('[data-cinterval]').hidden = !['daily', 'weekly', 'monthly'].includes(freq);
    cf.querySelector('[data-interval-unit]').textContent = freq === 'daily' ? 'days' : freq === 'weekly' ? 'weeks' : 'months';
    cf.querySelector('[data-cdate-label]').textContent = ['once', 'yearly'].includes(freq) ? 'Date' : 'Start date';
    cf.querySelector('[data-ccompletion]').hidden = !multiple;
    cf.querySelector('[data-ccompletion-help]').hidden = !multiple || cf.completionMode.value !== 'any';
    cf.monthDay.hidden = cf.monthBy.value !== 'date'; cf.monthWday.hidden = cf.monthBy.value === 'date';
    cf.reminderTime.disabled = !cf.notify.checked;
  };
  cf.freq.addEventListener('change', syncC); cf.monthBy.addEventListener('change', syncC); cf.completionMode.addEventListener('change', syncC); cf.notify.addEventListener('change', syncC);
  cf.querySelectorAll('input[name=kidIds]').forEach((b) => b.addEventListener('change', () => {
    const boxes = [...cf.querySelectorAll('input[name=kidIds]')];
    if (!b.value && b.checked) boxes.forEach((x) => { if (x !== b) x.checked = false; });
    else if (b.value && b.checked) boxes.find((x) => !x.value).checked = false;
    if (!boxes.some((x) => x.checked)) boxes.find((x) => !x.value).checked = true;
    syncC();
  }));
  syncC();
}

function budgetAppSheet(k) {
  const pv = ba.providerOf(k); if (!pv) return;
  const has = ba.isConnected(k); const on = activeBudget() === k;
  const d0 = sheet(`<h2>${esc(pv.name)}</h2>
    <p class="small muted" style="margin-top:0">${esc(pv.where)}</p>
    ${pv.how === 'api'
      ? `<label class="field">${k === 'pocketsmith' ? 'Developer key' : 'Access token'} <input type="password" name="key" autocomplete="off" placeholder="${has ? '•••••••• saved' : 'Paste it here'}"></label>
         <p class="small muted">🔒 It stays only on this device and is sent to <b>${esc(pv.host)}</b> and nowhere else. Home Base only reads your budget.</p>`
      : `<label class="field">CSV file <input type="file" name="file" accept=".csv,text/csv"></label>
         <p class="small muted">🔒 The file is read on this device only. Import a new one any time to update the numbers.</p>`}
    <div class="sheet-actions">${has ? '<button class="btn danger" value="forget" formnovalidate>Remove</button>' : ''}<span class="spacer"></span>${has && !on ? '<button class="btn ghost" value="use" formnovalidate>Use this</button>' : '<button class="btn ghost" value="cancel" formnovalidate>Cancel</button>'}<button class="btn primary" value="save">${pv.how === 'api' ? 'Save &amp; connect' : 'Import'}</button></div>`,
    (f, action) => {
      if (action === 'forget') { ba.forget(k); loadMoney(); toast(`${pv.name} removed from this device`); return; }
      if (action === 'use') { ba.setProvider(k); loadMoney(); toast(`Money now shows ${pv.name}`); location.hash = '#/money'; return; }
      const form = d0.querySelector('form');
      if (pv.how === 'api') {
        const key = String(f.get('key') || '').trim();
        if (!key) { if (has) { ba.setProvider(k); loadMoney(); location.hash = '#/money'; return; } toast('Paste your key first'); return false; }
        toast(`Checking with ${pv.name}…`);
        ba.connect(k, key).then(() => { toast(`Connected to ${pv.name}`); loadMoney(); location.hash = '#/money'; }).catch((e) => { toast(e.message); });
        return;
      }
      const file = form.querySelector('input[type=file]').files[0];
      if (!file) { toast('Pick the CSV file first'); return false; }
      file.text().then((txt) => { try { ba.importCSV(k, txt); toast(`Imported ${pv.name}`); loadMoney(); location.hash = '#/money'; } catch (e) { toast(e.message); } });
    });
}
function rewardSheet(r) {
  const isNew = !r;
  r = r || { title: '', emoji: '🎁', cost: 10 };
  const d0 = sheet(`<h2>${isNew ? 'New reward' : 'Edit reward'}</h2><label class="field">Reward <input type="text" name="title" value="${esc(r.title)}" required placeholder="e.g. Trip to the park"></label>
    <div class="grid two"><label class="field">Emoji <input type="text" name="emoji" value="${esc(r.emoji || '🎁')}" maxlength="4"></label><label class="field">Costs (stars) <input type="number" name="cost" min="1" max="999" value="${Number(r.cost) || 1}" required></label></div>
    <div class="field rw-who"><span>Who can get it?</span><div class="rw-pick">${kids().map((k) => { const on = !(r.kids && r.kids.length) || r.kids.includes(k.id); return `<label class="rw-pk" style="--c:${k.color}"><input type="checkbox" name="kids" value="${k.id}" ${on ? 'checked' : ''}><span class="rw-pk-b">${esc(initials(k.name))}</span><span class="rw-pk-n">${esc(k.name)}</span></label>`; }).join('')}</div>
      <button type="button" class="btn small rw-all" data-rw-all>Everyone</button></div>
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">${isNew ? 'Add reward' : 'Save'}</button></div>`,
    (f, action) => {
      if (action === 'delete') { if (!confirm(`Delete “${r.title}”? Stars already spent stay in the history.`)) return false; store.remove('rewards', r.id); toast('Reward deleted'); return; }
      store.upsert('rewards', { ...(isNew ? {} : r), title: String(f.get('title')).trim() || 'Reward', emoji: String(f.get('emoji') || '🎁'), cost: Math.max(1, Math.min(999, Math.round(Number(f.get('cost')) || 1))), kids: choreview.saveKids(f.getAll('kids').map(String), kids().map((k) => k.id)) });
      toast(isNew ? 'Reward added' : 'Reward saved');
    });
  d0?.querySelector('[data-rw-all]')?.addEventListener('click', () => d0.querySelectorAll('input[name=kids]').forEach((x) => { x.checked = true; }));
}
function redeemSheet(r, k) {
  const have = starsOf(k.id);
  sheet(`<h2>${esc(r.emoji || '🎁')} ${esc(r.title)}</h2>
    <p>Spend <b>${r.cost}</b> of ${esc(k.name)}'s <b>${have}</b> stars? ${esc(k.name)} will have <b>${have - r.cost}</b> left.</p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Not now</button><button class="btn primary" value="save">Redeem 🎉</button></div>`,
    () => {
      if (starsOf(k.id) < r.cost) { toast(`${k.name} needs ${r.cost - starsOf(k.id)} more stars`); return; }
      store.upsert('starLog', { kidId: k.id, rewardId: r.id, date: today(), stars: -r.cost, note: r.title });
      toast(`🎉 ${k.name} got ${r.title}!`);
    });
}
function memberSheet(m) {
  const isNew = !m;
  const mayPhoto = photos.canManagePhotos(photoViewer());
  let photo = photos.safePhoto(m?.photo), photoBusy = false;
  m = m || { name: '', role: 'kid', color: COLORS[members().length % COLORS.length], emoji: '' };
  const d = sheet(`<h2>${isNew ? 'Add a person' : 'Edit ' + esc(m.name)}</h2>
    <label class="field">Name <input type="text" name="name" value="${esc(m.name)}" required></label>
    ${mayPhoto && photos.photosEnabled(store.doc.family) ? `<div class="member-photo-edit"><span class="avatar" data-photo-preview style="background:${m.color}">${avatarSymbol(m)}</span><label class="field">Upload picture<input type="file" data-person-photo accept="image/jpeg,image/png,image/webp" aria-label="Upload person picture"></label><button type="button" class="btn small" data-photo-remove ${photo ? '' : 'hidden'}>Remove picture</button><p class="small muted">JPG, PNG or WebP, up to 8 MB. Centered and cropped to a circle. Saved with your family data.</p><p class="small" data-photo-status role="status"></p></div>` : `<p class="small muted">${mayPhoto ? 'Turn on Photo icons in People settings to upload a picture.' : 'Parents manage photo icons.'}</p>`}
    <div class="grid two"><label class="field">Role <select name="role"><option value="parent" ${m.role === 'parent' ? 'selected' : ''}>Parent</option><option value="kid" ${m.role === 'kid' ? 'selected' : ''}>Child</option></select></label>
    <label class="field">Emoji (optional) <input type="text" name="emoji" value="${esc(m.emoji || '')}" maxlength="4"></label></div>
    <div class="grid two"><label class="field">Birthday (optional) <input type="date" name="birthdate" value="${esc(m.birthdate || '')}" max="${today()}"></label>
    <label class="field">Or age <input type="text" name="age" value="${esc(m.age || '')}" placeholder="e.g. 3½ or 18 months"></label></div>
    <p class="small muted" style="margin:-4px 0 0">Used by Fun to find places that fit everyone’s ages, and for the birthday countdown on Home.</p>
    ${kosher() ? `<label class="item switch-row"><span class="t"><b>Also count the Hebrew birthday</b></span><input type="checkbox" class="switch" name="hebBday" ${m.hebBday ? 'checked' : ''}></label>` : ''}
    ${m.role === 'kid' || isNew ? `<div class="field"><span>View style</span><div class="seg"><button type="button" data-view="simple" aria-pressed="${m.simpleView}">Simple</button><button type="button" data-view="full" aria-pressed="${!m.simpleView}">Full</button></div><input type="hidden" name="simpleView" value="${m.simpleView ? '1' : ''}"></div>
    <div class="field"><span>Features this child can use</span>
      <label class="check"><input type="checkbox" name="feat-calendar" ${m.features?.calendar !== false ? 'checked' : ''}> Calendar</label>
      <label class="check"><input type="checkbox" name="feat-chores" ${m.features?.chores !== false ? 'checked' : ''}> Chores & Rewards</label>
      <label class="check"><input type="checkbox" name="feat-lists" ${m.features?.lists !== false ? 'checked' : ''}> Lists</label>
      <label class="check"><input type="checkbox" name="feat-meals" ${m.features?.meals !== false ? 'checked' : ''}> Meals</label>
      <label class="check"><input type="checkbox" name="feat-money" ${m.features?.money ? 'checked' : ''}> Money</label>
      <label class="check"><input type="checkbox" name="feat-brain" ${m.features?.brain ? 'checked' : ''}> Brain Dump</label>
    </div>` : ''}
    <div class="field"><span>Color</span><div class="swatches">${COLORS.map((c) => `<button type="button" data-color="${c}" style="background:${c}" aria-label="Color ${c}" aria-pressed="${c === m.color}"></button>`).join('')}</div><input type="hidden" name="color" value="${m.color}"></div>
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Remove</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action) => {
      if (photoBusy) { toast('Wait for the picture to finish.'); return false; }
      if (action === 'delete') { if (members().filter((x) => x.role === 'parent').length <= 1 && m.role === 'parent') { toast('Keep at least one parent'); return false; } store.remove('members', m.id); return; }
      store.upsert('members', { ...(isNew ? {} : m), ...(photos.canManagePhotos(photoViewer()) && photos.photosEnabled(store.doc.family) ? { photo } : {}), name: String(f.get('name')).trim(), role: String(f.get('role')), emoji: String(f.get('emoji') || ''), age: String(f.get('age') || ''), birthdate: /^\d{4}-\d{2}-\d{2}$/.test(String(f.get('birthdate') || '')) ? String(f.get('birthdate')) : '', hebBday: kosher() ? !!f.get('hebBday') : !!m.hebBday, color: String(f.get('color')) });
    });
  const paintPhoto = () => {
    const preview = d.querySelector('[data-photo-preview]');
    if (preview) preview.innerHTML = photo ? `<img class="person-photo" src="${esc(photo)}" width="192" height="192" alt="" decoding="async">` : esc(m.emoji || initials(m.name));
    const remove = d.querySelector('[data-photo-remove]'); if (remove) remove.hidden = !photo;
  };
  d.querySelector('[data-photo-remove]')?.addEventListener('click', () => { if (!photos.canManagePhotos(photoViewer())) return; photo = ''; paintPhoto(); });
  d.querySelector('[data-person-photo]')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0]; if (!file || !photos.canManagePhotos(photoViewer()) || !photos.photosEnabled(store.doc.family)) return;
    const status = d.querySelector('[data-photo-status]'); photoBusy = true; status.textContent = 'Preparing picture…';
    const save = d.querySelector('button[value="save"]'); save.disabled = true;
    try { photo = await photos.preparePhoto(file); paintPhoto(); status.textContent = 'Picture ready. Tap Save to keep it.'; }
    catch (error) { status.textContent = error.message || 'This picture could not be opened.'; }
    finally { photoBusy = false; save.disabled = false; e.target.value = ''; }
  });
  d.querySelector('.swatches').addEventListener('click', (e) => {
    const b = e.target.closest('[data-color]'); if (!b) return;
    d.querySelectorAll('[data-color]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    d.querySelector('[name=color]').value = b.dataset.color;
  });
}
const catChips = (cur, act, all = true) => { const cs = categories(); return cs.length ? `<div class="chips" role="group" aria-label="Category">${all ? `<button type="button" class="pill ${!cur ? 'sel' : ''}" data-cat="" ${act}>All</button>` : ''}${cs.map((c) => `<button type="button" class="pill ${cur === c ? 'sel' : ''}" data-cat="${esc(c)}" ${act}>${esc(c)}</button>`).join('')}${all ? `<button type="button" class="pill ${cur === '__none' ? 'sel' : ''}" data-cat="__none" ${act}>No category</button>` : ''}</div>` : ''; };
const recipeLine = (m) => [m.category, (m.ingredients || []).slice(0, 4).join(', ') + ((m.ingredients || []).length > 4 ? '…' : '')].filter(Boolean).map(esc).join(' · ');

// Pick up to 10 recipes for one meal slot.
function mealPickSheet(day, slot, preselect) {
  const cur = planFor(day, slot);
  const label = slotLabel(slot, cur);
  const holSlot = isHolidaySlot(slot);
  const showFoods = holSlot || foodsOf(cur).length;
  let chosen = preselect || planIds(cur).filter((id) => store.get('meals', id));
  const ms = store.list('meals').sort((a, b) => a.name.localeCompare(b.name));
  const d = sheet(`<h2>${esc(label)} · ${esc(fmtDate(day, { weekday: 'short', month: 'short', day: 'numeric' }))}</h2>
    <p class="small muted" style="margin:-6px 0 0" id="pick-count"></p>
    ${holSlot ? `<div class="grid two" style="gap:10px"><label class="field">Meal name <input type="text" name="label" value="${esc(cur?.label || '')}" placeholder="e.g. Dinner" autocomplete="off"></label><label class="field">Time <input type="time" name="time" value="${esc(cur?.time || '')}"></label></div>` : ''}
    ${showFoods ? `<label class="field">Foods <span class="small muted">one per line (no recipe needed)</span><textarea name="foods" rows="3" placeholder="Brisket&#10;Potato kugel">${esc(foodsOf(cur).join('\n'))}</textarea></label>` : ''}
    <label class="field">Search recipes <input type="search" id="meal-q" placeholder="Type to filter, or a new meal name" autocomplete="off"></label>
    ${catChips('', 'data-pick-cat')}${kindChips('data-pick-kind')}
    <details><summary>Prep Ahead</summary><label class="field">Prep note <input type="text" name="prepText" value="${esc(cur?.prep?.text || '')}"></label><label class="field">Prep reminder <input type="datetime-local" name="prepWhen" value="${cur?.prep ? localDatetime(hh.prepAt(cur)) : ''}"></label></details>
    <div class="grid pick-list" id="meal-list">${ms.map((m) => `<label class="item pick" data-name="${esc(m.name.toLowerCase())}" data-kind="${esc(m.kind || '')}" data-cat="${esc(m.category || '')}"><input type="checkbox" class="tick" name="meal" value="${m.id}" ${chosen.includes(m.id) ? 'checked' : ''}><span class="t"><b>${esc(m.name)}</b><span>${recipeLine(m)}</span></span>${kosher() && m.kind ? `<span class="tag ${m.kind}">${m.kind}</span>` : ''}</label>`).join('') || '<p class="empty">No recipes yet. Tap “+ New recipe”.</p>'}</div>
    <div class="sheet-actions">${cur ? `<button class="btn danger" value="clear" formnovalidate>${holSlot ? 'Remove meal' : 'Clear'}</button>` : ''}<button class="btn" value="new" formnovalidate>+ New recipe</button><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
    (f, action, form) => {
      if (action === 'clear') { store.remove('mealPlan', `${day}|${slot}`); return; }
      const ids = f.getAll('meal');
      const extra = { prep: hh.prepFromInput(day, String(f.get('prepText') || ''), String(f.get('prepWhen') || '')) };
      if (f.get('prepText') && !extra.prep) { toast('Choose a date and time for Prep Ahead'); return false; }
      if (extra.prep) enablePush(true);
      if (showFoods) extra.foods = String(f.get('foods') || '').split('\n').map((x) => x.trim()).filter(Boolean).join('\n');
      if (holSlot) { extra.label = String(f.get('label') || '').trim() || cur?.label || 'Meal'; extra.time = String(f.get('time') || ''); delete extra.text; }
      if (action === 'new') { if (ids.length >= MAX_RECIPES) { toast(`Up to ${MAX_RECIPES} recipes per meal`); return false; } setTimeout(() => recipeSheet(null, { day, slot, name: form.querySelector('#meal-q').value, keep: ids }), 50); return; }
      savePlan(day, slot, ids, extra);
      toast(ids.length || extra.foods ? `${extra.label || label} planned` : 'Slot cleared');
    });
  const q = d.querySelector('#meal-q');
  let cat = ''; let kind = '';
  d.querySelectorAll('[data-pick-kind]').forEach(b => b.addEventListener('click', () => { kind=b.dataset.pickKind; d.querySelectorAll('[data-pick-kind]').forEach(x => x.classList.toggle('sel',x===b)); filter(); }));
  const count = () => {
    const boxes = [...d.querySelectorAll('input[name=meal]')]; const n = boxes.filter((b) => b.checked).length;
    d.querySelector('#pick-count').textContent = `${n} of ${MAX_RECIPES} recipes chosen`;
    boxes.forEach((b) => { b.disabled = !b.checked && n >= MAX_RECIPES; b.closest('label').classList.toggle('off', b.disabled); });
  };
  const filter = () => { const v = q.value.toLowerCase(); d.querySelectorAll('#meal-list [data-name]').forEach((b) => (b.hidden = (v && !b.dataset.name.includes(v)) || (cat === '__none' ? !!b.dataset.cat : cat && b.dataset.cat !== cat) || (kind && b.dataset.kind !== kind))); };
  d.addEventListener('change', (e) => { if (e.target.name === 'meal') { if (d.querySelectorAll('input[name=meal]:checked').length > MAX_RECIPES) { e.target.checked = false; toast(`Up to ${MAX_RECIPES} recipes per meal`); } count(); } });
  d.querySelectorAll('[data-pick-cat]').forEach((b) => b.addEventListener('click', () => { cat = b.dataset.cat; d.querySelectorAll('[data-pick-cat]').forEach((x) => x.classList.toggle('sel', x === b)); filter(); }));
  q.addEventListener('input', filter);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const vis = [...d.querySelectorAll('#meal-list [data-name]')].filter((b) => !b.hidden); if (vis.length === 1) { const c = vis[0].querySelector('input'); c.checked = !c.checked; count(); } else if (!vis.length) d.querySelector('[value=new]').click(); } });
  count();
}
function recipeSheet(m, plan) {
  const isNew = !m;
  m = m || { name: plan?.name || '', kind: 'meat', ingredients: [], directions: '', category: ui.recipeCat && ui.recipeCat !== '__none' ? ui.recipeCat : '' };
  const cats = categories();
  const d = sheet(`<h2>${isNew ? 'New recipe' : 'Edit recipe'}</h2>
    <label class="field">Meal name <input type="text" name="name" value="${esc(m.name)}" required></label>
    <div class="grid ${kosher() ? 'two' : ''}" style="gap:10px"><label class="field" ${kosher() ? '' : 'hidden'}>Type <select name="kind">${['meat', 'dairy', 'pareve'].map((k) => `<option value="${k}" ${m.kind === k ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></label>
    <label class="field">Category <select name="category" data-cat-select><option value="">No category</option>${cats.map((c) => `<option ${m.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new">+ New category…</option></select></label></div>
    <label class="field" data-newcat hidden>New category name <input type="text" name="newcat" placeholder="e.g. Soups, Salads, Kugels" autocomplete="off"></label>
    <label class="field">Serves <span class="small muted">optional</span><input type="number" name="serves" min="1" max="200" inputmode="numeric" value="${esc(m.serves || '')}" placeholder="e.g. 6"></label>
    <label class="field">Ingredients <span class="small muted">one per line</span><textarea name="ing" rows="6">${esc((m.ingredients || []).join('\n'))}</textarea></label>
    <label class="field">Directions <span class="small muted">one step per line</span><textarea name="directions" rows="6" placeholder="1. Sauté the onions…">${esc(m.directions || '')}</textarea></label>
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">${plan ? 'Save & add to meal' : 'Save'}</button></div>`,
    (f, action) => {
      if (action === 'delete') { if (!confirm(`Delete “${m.name}”?`)) return false; store.remove('meals', m.id); return; }
      let category = String(f.get('category') || '');
      if (category === '__new') { category = addCategory(f.get('newcat')); if (!category) { toast('Type the new category name'); return false; } }
      const saved = store.upsert('meals', { ...(isNew ? {} : m), name: String(f.get('name')).trim(), kind: kosher() ? String(f.get('kind')) : (m.kind || ''), category,
        serves: Math.max(0, Math.min(200, Math.round(Number(f.get('serves')) || 0))) || '',
        ingredients: String(f.get('ing') || '').split('\n').map((s) => s.trim()).filter(Boolean), directions: String(f.get('directions') || '').replace(/\s+$/, '') });
      if (plan) { const ids = [...(plan.keep || planIds(planFor(plan.day, plan.slot))), saved.id]; savePlan(plan.day, plan.slot, ids); }
      toast('Recipe saved');
    });
  const sel = d.querySelector('[data-cat-select]'); const nc = d.querySelector('[data-newcat]');
  sel.addEventListener('change', () => { nc.hidden = sel.value !== '__new'; if (!nc.hidden) nc.querySelector('input').focus(); });
}
function recipeViewSheet(m) {
  const steps = String(m.directions || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const ingredients = m.ingredients || []; const has = mealOnLists();
  const missing = missingFor([{ name: m.name, ingredients }], has);
  const d = sheet(`<div class="recipe-view"><div class="recipe-title"><h2>${esc(m.name)}</h2>${kindBadge(m.kind)}</div>
    ${m.category ? `<p class="recipe-category">${esc(m.category)}</p>` : ''}
    <div class="recipe-facts"><span class="recipe-symbol">${icon('utensils', 52)}</span><div>${m.serves ? `<span>${icon('users', 20)} Serves ${esc(m.serves)}</span>` : ''}<span>${icon('list', 20)} ${ingredients.length} ingredients</span></div></div>
    <h3 class="sub-h">Ingredients</h3><div class="recipe-ingredients">${ingredients.map((raw, i) => { const item = glist.parseIng(raw); const on = has(raw); return `<button type="button" class="recipe-ingredient" data-recipe-ing="${i}" aria-label="Add ${esc(raw)} to a list"><span><b>${esc(item.name)}</b>${item.q != null ? `<small>${esc(glist.amountText([{ q: item.q, u: item.u }]))}</small>` : ''}</span><span class="ingredient-status ${on ? 'on-list' : 'missing'}"><i></i>${on ? 'On a list' : 'Missing'}</span>${icon('chevron', 18)}</button>`; }).join('') || '<p class="small muted">No ingredients saved yet.</p>'}</div>
    ${missing.length ? `<button type="button" class="meal-primary" data-recipe-missing>${icon('clipboard', 26)}<span>Add missing to list<small>Add ${missing.length} ingredient${missing.length === 1 ? '' : 's'}</small></span></button>` : ingredients.length ? '<p class="recipe-all-on">All ingredients are on your lists.</p>' : ''}
    <button type="submit" class="recipe-edit" value="edit" formnovalidate>${icon('edit', 22)}<span>Edit recipe</span>${icon('chevron', 18)}</button>
    <div class="recipe-directions"><h3 class="sub-h">Directions</h3>${steps.length ? `<ol class="steps">${steps.map((s) => `<li>${esc(s.replace(/^\d+[.)]\s*/, ''))}</li>`).join('')}</ol>` : '<p class="small muted">No directions yet.</p>'}</div>
    <button class="btn ghost" value="cancel" formnovalidate>Close</button></div>`,
    (f, action) => { if (action === 'edit') setTimeout(() => recipeSheet(store.get('meals', m.id)), 50); });
  d.classList.add('recipe-view-sheet');
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-recipe-ing], [data-recipe-missing]'); if (!b) return;
    const items = b.hasAttribute('data-recipe-missing') ? missing.map((x) => x.item) : [ingredients[Number(b.dataset.recipeIng)]];
    d.close(); addToListSheet(m.name, [{ title: m.name, items }]);
  });
}
// The recipe box: filter and group by Category.
function librarySheet() {
  const draw = () => {
    const ms = filteredRecipes();
    const groups = new Map();
    for (const m of ms) { const g = m.category || 'No category'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(m); }
    const keys = [...groups.keys()].sort((a, b) => (a === 'No category') - (b === 'No category') || a.localeCompare(b));
    return `${recipeFilterMenu()}<div class="lib-list">${keys.map((g) => `<div class="lib-group"><h4>${esc(g)} <span class="muted">${groups.get(g).length}</span></h4>${groups.get(g).map((m) => `<div class="item lib-item"><button type="button" class="t lib-open" data-open="${m.id}"><b>${esc(m.name)}</b>${recipeMetadata(m,true)}</button><button type="button" class="x" data-edit="${m.id}" aria-label="Edit ${esc(m.name)}">${icon('edit', 18)}</button></div>`).join('')}</div>`).join('') || recipeEmpty()}</div>`;
  };
  const d = sheet(`<h2><span class="h-ic">${icon('book', 20)}</span>Recipes</h2><div id="lib-body">${draw()}</div>
    <details class="cat-manage"><summary>Manage categories</summary>
      <div class="add-row" style="margin-top:8px"><input type="text" id="cat-new" placeholder="New category (e.g. Soups)" autocomplete="off"><button type="button" class="btn" id="cat-add">Add</button></div>
      <div id="cat-list" class="chips" style="margin-top:8px"></div></details>
    <div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>Close</button><button class="btn primary" value="new" formnovalidate>+ New recipe</button></div>`,
    (f, action) => { if (action === 'new') setTimeout(() => recipeSheet(null), 50); });
  const catList = () => { d.querySelector('#cat-list').innerHTML = categories().map((c) => `<span class="pill">${esc(c)} <button type="button" class="x tiny" data-rmcat="${esc(c)}" aria-label="Remove category ${esc(c)}">${icon('x', 14)}</button></span>`).join('') || '<span class="small muted">No categories yet.</span>'; };
  const redraw = () => { d.querySelector('#lib-body').innerHTML = draw(); catList(); };
  d.addEventListener('recipe-filters-changed', redraw);
  d.addEventListener('close', () => { ui.recipeFiltersOpen = false; if (route() === 'meals') rerender(); });
  d.addEventListener('click', (e) => {
    const t = e.target.closest('[data-lib-kind],[data-lib-cat],[data-open],[data-edit],[data-rmcat],#cat-add'); if (!t) return;
    if(t.dataset.libKind !== undefined){ui.recipeKind=t.dataset.libKind;redraw();}
    else if (t.dataset.libCat !== undefined) { ui.recipeCat = t.dataset.cat; redraw(); }
    else if (t.dataset.open) { d.close(); setTimeout(() => recipeViewSheet(store.get('meals', t.dataset.open)), 50); }
    else if (t.dataset.edit) { d.close(); setTimeout(() => recipeSheet(store.get('meals', t.dataset.edit)), 50); }
    else if (t.dataset.rmcat) {
      const c = t.dataset.rmcat; const used = store.list('meals').filter((m) => m.category === c);
      if (!confirm(used.length ? `Remove “${c}”? ${used.length} recipe${used.length > 1 ? 's' : ''} will move to No category.` : `Remove “${c}”?`)) return;
      for (const m of used) store.upsert('meals', { ...m, category: '' });
      for (const x of store.list('categories').filter((x) => x.name.toLowerCase() === c.toLowerCase())) store.remove('categories', x.id);
      if (ui.recipeCat === c) ui.recipeCat = '';
      ui.recipeCategories = ui.recipeCategories.filter(v => v !== c);
      redraw();
    } else if (t.id === 'cat-add') { const i = d.querySelector('#cat-new'); if (addCategory(i.value)) { i.value = ''; redraw(); } }
  });
  d.querySelector('#cat-new').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('#cat-add').click(); } });
  catList();
}
// 👁 Which meals to show on this device (standard, custom, holiday meals).
function mealViewSheet() {
  const h = hiddenSlots();
  const keys = [...allSlots(), ['holidays', 'Holiday meals']];
  sheet(`<h2>${EYE_ICON} Show which meals?</h2><p class="small muted" style="margin:-6px 0 0">Saved on this device only. Hidden meals keep anything already planned.</p>
    <div class="grid" style="gap:6px">${keys.map(([k, l]) => `<label class="item switch-row"><span class="t"><b>${esc(l)}</b><span>${k === 'holidays' ? 'On the holiday’s dates' : CUSTOM_IDS.includes(k) ? 'Custom · every day' : 'Every day'}</span></span><input type="checkbox" class="switch" name="show" value="${k}" ${h.has(k) ? '' : 'checked'}></label>`).join('')}</div>
    <p class="small muted">Add your own meal names in Settings → Meals.</p>
    <div class="sheet-actions"><button class="btn ghost" value="all" formnovalidate>Show all</button><span class="spacer"></span><button class="btn primary" value="save">Done</button></div>`,
    (f, action) => {
      const all = keys.map(([k]) => k);
      const show = action === 'all' ? all : f.getAll('show');
      // keep hidden flags for custom slots that are switched off in Settings right now
      const keepHidden = [...h].filter((k) => !all.includes(k));
      setHiddenSlots(new Set([...all.filter((k) => !show.includes(k)), ...keepHidden]));
      rerender();
    });
}
// "Add to list" checklist. groups: [{title, items:[name]}]. "Add all" is on by default;
// touching any single item turns it off (only the ticked items are added); turning it back on ticks everything.
function addToListSheet(title, groups) {
  // Grocery, Walmart and her own lists (customlists.js); the last one used is remembered on this device.
  const lrows = store.list('lists');
  const lists = clists.foodLists(lrows).map(([k, l]) => [k, `${k === 'grocery' ? `${icon('cart', 16)} ` : clists.isCustomId(k) ? `${icon('utensils', 16)} ` : ''}${esc(l)}`]);
  let list = localStorage.getItem('homebase.addTo') || 'grocery'; if (!lists.some(([k]) => k === list)) list = 'grocery';
  const all = groups.flatMap((g) => g.items);
  if (!all.length) { toast('No ingredients to add'); return; }
  let n = 0;
  const d = sheet(`<h2><span class="h-ic">${icon('cart', 20)}</span>Add to list</h2><p class="small muted" style="margin:-6px 0 0">${esc(title)}</p>
    <div class="row wrap" style="gap:8px"><span class="small" style="font-weight:700">Add to:</span><div class="seg to-lists" role="group" aria-label="Which list">${lists.map(([k, l]) => `<button type="button" data-tolist="${k}" aria-pressed="${list === k}">${l}</button>`).join('')}</div></div>
    <label class="item add-all"><input type="checkbox" class="switch" id="add-all" checked><span class="t"><b>Add all</b><span id="add-all-sub"></span></span></label>
    <div class="grid add-items" style="gap:4px">${groups.map((g) => `${groups.length > 1 || g.title !== title ? `<h4 class="grp">${esc(g.title)}</h4>` : ''}${g.items.map((it) => `<label class="item chk"><input type="checkbox" class="tick" name="ing" value="${esc(it)}" data-src="${esc(g.title)}" data-i="${n++}" checked><span class="t"><b>${esc(it)}</b><span class="on-list" hidden>already on this list</span></span></label>`).join('')}`).join('')}</div>
    <div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save" id="add-go">Add</button></div>`,
    (f) => {
      const pickedBoxes = [...d.querySelectorAll('input[name=ing]')].filter((b) => b.checked);
      const picked = pickedBoxes.map((b) => b.value);
      if (!picked.length) { toast('Nothing selected'); return false; }
      localStorage.setItem('homebase.addTo', list);
      const k = addGrocery(pickedBoxes.map((b) => ({ name: b.value, src: groups.length === 1 && groups[0].title === groups[0].items[0] && groups[0].items.length === 1 ? '' : b.dataset.src })), '', list);
      const ln = clists.listPhrase(list, lrows);
      toast(k ? `🛒 Added ${k} item${k > 1 ? 's' : ''} to the ${ln}` : `Already on the ${ln}`);
    });
  const master = d.querySelector('#add-all');
  const boxes = () => [...d.querySelectorAll('input[name=ing]')];
  const refresh = () => {
    const open = openOnList(list); const picked = boxes().filter((b) => b.checked).length;
    boxes().forEach((b) => { const el = b.closest('label').querySelector('.on-list'); el.hidden = !open.has(glist.normName(glist.parseIng(b.value).name)); el.textContent = 'on the list · will be combined'; });
    d.querySelector('#add-all-sub').textContent = master.checked ? `All ${boxes().length} items` : `${picked} of ${boxes().length} selected`;
    d.querySelector('#add-go').textContent = picked ? `Add ${picked} item${picked > 1 ? 's' : ''}` : 'Add';
    d.querySelectorAll('[data-tolist]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tolist === list));
  };
  master.addEventListener('change', () => { master.indeterminate = false; boxes().forEach((b) => (b.checked = master.checked)); refresh(); });
  const syncMaster = () => { const st = glist.addAllState(boxes().map((b) => b.checked)); master.checked = st.checked; master.indeterminate = st.indeterminate; };
  d.addEventListener('change', (e) => { if (e.target.name === 'ing') { syncMaster(); refresh(); } });
  d.querySelectorAll('[data-tolist]').forEach((b) => b.addEventListener('click', () => { list = b.dataset.tolist; refresh(); }));
  refresh();
}

// ---------------------------------------------------------------- walmart list
// Shop: every item opens as a Walmart search for its name, one after another, from the "Open next" bar here.
// On Android each link is an intent:// URL so it opens the Walmart app, with an https fallback.
// Product matching was removed (Esti, 2026-11-08 10:48 AM: "get rid of this whole matching system"); any saved
// matches stay in the `walmart` collection untouched, they are just no longer read.
const noMatch = () => null;
const SHOP_KEY = 'homebase.walmart.shopRun';
// The run lives in localStorage (an Android reload when the Walmart app opens wiped sessionStorage, and the bar with it).
// Back from the store's site or app: visible again (or reloaded after Android killed the tab) → Lists → that store
// list, unless a sheet is open, something is being typed, or the run is finished or stopped.
function wmMaybeReturn() {
  if (!store || ui.locked || document.visibilityState === 'hidden') return;
  let active = null; try { active = JSON.parse(localStorage.getItem(walmart.RUN_ACTIVE_KEY)); } catch {}
  if (!active || !active.list) return;
  const integration = shopstores.storeOf(store.get('lists', active.list)?.store); if (!integration) return;
  const st = storeShoppingState(active.list, integration); const ae = document.activeElement;
  if (!walmart.shouldReturn({ active, now: Date.now(), openCount: st.fresh.length, allOpened: !!st.view.allOpened, sheetOpen: !!document.querySelector('dialog[open]'), inputFocused: !!(ae && ae !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)), onWalmartTab: route() === 'lists' && ui.listOpen && ui.listTab === active.list })) return;
  ui.listTab = active.list; ui.listOpen = true; localStorage.setItem('homebase.listTab', active.list);
  if (route() !== 'lists') location.hash = '#/lists'; else rerender();
}
// The built-in Walmart list is retired (owner, Dec 20 2026: Walmart is a store integration like the others). Anything
// still on it moves to a regular list named Walmart with the Walmart store chosen, so nothing is lost. Runs on load and
// whenever another device syncs in old items.
function migrateWalmartList() {
  const mv = clists.walmartMove(store.list('lists'), store.list('grocery'), store.list('usuals'));
  if (!mv) return;
  if (mv.list) store.upsert('lists', mv.list);
  for (const g of mv.items) store.upsert('grocery', g);
  for (const u of mv.usuals) { store.remove('usuals', u.from); if (!store.get('usuals', u.to.id)) store.upsert('usuals', u.to); }
  try {
    const raw = localStorage.getItem(SHOP_KEY); if (raw) localStorage.setItem(storeRunKey(mv.target, { id: 'walmart' }), raw);
    localStorage.removeItem(SHOP_KEY); sessionStorage.removeItem(SHOP_KEY);
    for (const k of ['homebase.listTab', 'homebase.addTo']) if (localStorage.getItem(k) === 'walmart') localStorage.setItem(k, mv.target);
  } catch {}
  if (ui.listTab === 'walmart') ui.listTab = mv.target;
  console.info('Home Base: moved', mv.items.length, 'Walmart item(s) to the Walmart store list');
}
// Where "send to the store" goes: the family's Walmart store list, else their first list with a store, else Groceries.
function shopList() {
  const ls = clists.customLists(store.list('lists')).filter((l) => shopstores.storeOf(l.store));
  return (ls.find((l) => l.store === 'walmart') || ls[0] || { id: 'grocery' }).id;
}
function openStore(storeId, step) {
  const url = step.kind === 'cart' ? step.url : shopstores.searchUrl(storeId, step.q);
  // noopener can return null even when the tab opens. Never replace Home Base.
  window.open(url, '_blank', 'noopener');
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(wmMaybeReturn, 50); });
window.addEventListener('pageshow', () => setTimeout(wmMaybeReturn, 50));
// The run's progress card (ring, "2 of 6 searches opened", "Next up: Bread") and its buttons, shared by Walmart and
// her own store lists.
function shopProgress(v) {
  if (!v.show || v.shop) return '';
  const pct = Math.round((v.opened / Math.max(1, v.total)) * 100);
  return `<div class="shop-progress" role="status" aria-live="polite"><span class="shop-ring" style="--p:${pct}" aria-hidden="true"></span><span class="t"><b>${v.allOpened ? `All ${v.total} searches opened` : `${v.opened} of ${v.total} searches opened`}</b><small>${v.allOpened ? 'Start over to open them again' : `Next up: ${esc(v.next.label)}`}</small><span class="shop-line" aria-hidden="true"><i style="width:${pct}%"></i></span></span></div>`;
}
function shopActions(v, { name, start, next, restart, stop, attrs = '', tone = '', startHelp = '' }) {
  if (!v.show) return '';
  if (v.shop) return `<div class="shop-actions"><button type="button" class="btn shop-go ${tone}" data-act="${start}" ${attrs}>Start shopping</button><p class="shop-help">${esc(startHelp)}</p></div>`;
  return `<div class="shop-actions">${v.allOpened ? '' : `<button type="button" class="btn shop-go ${tone}" data-act="${next}" ${attrs}>Open next</button>`}
    <div class="shop-two"><button type="button" class="btn" data-act="${restart}" ${attrs}>${icon('refresh', 18)} Start over</button><button type="button" class="btn" data-act="${stop}" ${attrs}>${icon('x', 18)} Stop</button></div>
    <p class="shop-help">Add products and check out on ${esc(name)}.</p></div>`;
}
// Walmart rows (Esti, 2026-11-08 11:01 AM): check circle, name, quantity; the only line under the name is a recipe's
// "for: …" (no "opened in Walmart" date, no matched product). sentAt is still stored.
function walmartRow(i) {
  // Check circle · name (+ amount) · quantity · the recipe "for:" line only. Tap the name to edit; swipe left to delete.
  const q = i.qty || 1;
  return `<li class="g-swipe wm-item ${i.done ? 'done' : ''}" data-id="${esc(i.id)}"><button type="button" class="swipe-back" tabindex="-1" aria-label="Delete ${esc(i.name)}">Delete</button><div class="g-row swipe-front ${i.done ? 'done' : ''}"><button type="button" class="g-tick" data-act="toggle-grocery" data-id="${i.id}" role="checkbox" aria-checked="${!!i.done}" aria-label="${esc(i.name)}">${icon('check', 16)}</button>
    <button type="button" class="g-main" data-act="grocery-item" data-id="${i.id}" aria-label="Edit ${esc(i.name)}"><span class="g-name">${esc(i.name)}${i.amounts && i.amounts.length ? ` <span class="amt">${esc(glist.amountText(i.amounts))}</span>` : ''}</span>${glist.sourcesOf(i).length ? `<span class="g-for wm-src">for: ${esc(glist.sourcesText(glist.sourcesOf(i)))}</span>` : ''}</button>
    ${!i.done && backlog.canSchedule(i.list, store.get('lists', i.list)) ? `<button type="button" class="g-sched" data-act="item-schedule" data-id="${i.id}" aria-label="Schedule ${esc(i.name)}" title="Schedule">${icon('calendar', 18)}</button>` : ''}
    ${i.done ? '' : `<span class="qty" role="group" aria-label="Quantity"><button class="x" data-act="wm-qty" data-id="${i.id}" data-v="-1" aria-label="Fewer">−</button><b>${q}</b><button class="x" data-act="wm-qty" data-id="${i.id}" data-v="1" aria-label="More">+</button></span>`}</div></li>`;
}

// ---------------------------------------------------------------- her own food lists (customlists.js)
function storeChoiceRows(rows, selected) {
  return rows.map((s) => `<label class="store-choice"><input type="radio" name="store" value="${esc(s.id)}" ${s.id === selected ? 'checked' : ''}><span class="store-logo store-logo-${esc(s.id)}" aria-hidden="true">${shopstores.storeIcon(s.id)}</span><span>${esc(s.name)}${s.manualSearch ? '<small>Opens the shop; search each item there</small>' : ''}</span></label>`).join('');
}
function storePicker(selected = '') {
  return `<section class="store-integrations"><button type="button" class="store-integrations-toggle" data-integrations aria-expanded="false">${icon('basket', 24)}<span>Store integrations</span>${icon('chevron', 18)}</button>
    <div data-store-options hidden><div class="store-location">${icon('pin', 24)}<div><b>Using ZIP from Settings</b><p class="small muted" data-store-location>We’ll use your saved ZIP code to suggest supported stores.</p></div></div>
    <div data-store-choices><b>Supported stores</b><p class="small muted">Choose a store to use with this list.</p><div class="store-choice-list" role="group" aria-label="Supported stores">${storeChoiceRows(shopstores.STORES, selected)}</div></div>
    <label class="store-choice store-none"><input type="radio" name="store" value="" ${!shopstores.storeOf(selected) ? 'checked' : ''}><span>No integration</span></label>
    <p class="small muted">Opens each item in a separate tab at the selected store. Store sites handle product selection and checkout.</p></div></section>`;
}
function wireStorePicker(dialog) {
  let loaded = false;
  dialog.querySelector('[data-integrations]').addEventListener('click', (e) => {
    const panel = dialog.querySelector('[data-store-options]'); panel.hidden = !panel.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden && !loaded) { loaded = true; loadStoreChoices(dialog); }
  });
}
async function loadStoreChoices(dialog) {
  const zip = String(store.doc.family.zip || '').trim();
  const note = dialog.querySelector('[data-store-location]');
  note.textContent = zip ? `Finding stores within 15 miles of ${zip} from Settings…` : 'Add your ZIP code in Settings to find nearby stores. Supported stores are shown below.';
  if (!zip) return;
  try {
    const geoResponse = await fetch('/api/fun/geo?zip=' + encodeURIComponent(zip));
    const geo = await geoResponse.json(); if (!geoResponse.ok || !geo.ok) throw new Error();
    const response = await fetch(`/api/fun/stores?lat=${encodeURIComponent(geo.lat)}&lon=${encodeURIComponent(geo.lon)}`);
    const data = await response.json(); if (!response.ok || !data.ok) throw new Error();
    if (!dialog.isConnected) return;
    const nearby = shopstores.nearbyStores(data.stores); const ids = new Set(nearby.map((s) => s.id));
    const selected = dialog.querySelector('[name=store]:checked')?.value || '';
    const other = shopstores.STORES.filter((s) => !ids.has(s.id));
    const local = shopstores.otherNearbyStores(data.stores);
    dialog.querySelector('[data-store-choices]').innerHTML = `${nearby.length ? `<b>Nearby supported stores</b><p class="small muted">Choose a store to use with this list.</p><div class="store-choice-list" role="group" aria-label="Nearby supported stores">${storeChoiceRows(nearby, selected)}</div>` : ''}${local.length ? `<b class="store-group-title">Other nearby stores</b><div class="store-choice-list" role="list" aria-label="Other nearby stores">${local.map((s) => `<div class="store-choice store-local" role="listitem"><span class="store-logo" aria-hidden="true">${icon('basket', 26)}</span><span>${esc(s.name)}<small>${s.mi.toFixed(1)} miles · Shopping integration unavailable</small></span></div>`).join('')}</div>` : ''}<b class="store-group-title">${nearby.length ? 'Other supported stores' : 'Supported stores'}</b><div class="store-choice-list" role="group" aria-label="Other supported stores">${storeChoiceRows(other, selected)}</div>`;
    note.textContent = nearby.length || local.length ? `Near ${geo.label || zip} · within 15 miles. Store locations from OpenStreetMap; check pickup or delivery on the store’s website.` : `No stores found within 15 miles of ${zip}. Supported stores are listed below.`;
  } catch { if (dialog.isConnected) note.textContent = `Couldn’t check stores near ${zip}. Supported stores are shown below; try reopening Integrations later.`; }
}
const storeRunKey = (list, integration) => `homebase.store.shopRun:${list}:${integration.id}`;
function storeShoppingState(list, integration) {
  const open = store.list('grocery').filter((g) => onList(g, list) && !g.done);
  const fresh = walmart.shopQueue(open, noMatch, walmart.cartUrl);
  let saved = null; try { saved = walmart.loadRun(localStorage.getItem(storeRunKey(list, integration))); } catch {}
  const run = walmart.reconcileRun(saved, fresh, open.map((g) => g.id));
  return { fresh, run, view: walmart.runView(run, fresh) };
}
function shopStoreNext(list) {
  const integration = shopstores.storeOf(store.get('lists', list)?.store); if (!integration) return;
  const st = storeShoppingState(list, integration); if (!st.view.show) return;
  if (st.view.allOpened) { stopStoreRun(list); return; }
  const { run, step } = walmart.markNext(st.run || walmart.newRun(st.fresh)); if (!step) return;
  try { localStorage.setItem(storeRunKey(list, integration), JSON.stringify(run)); } catch {}
  const at = Date.now(); for (const id of step.ids) { const g = store.get('grocery', id); if (g) store.upsert('grocery', { ...g, sentAt: at }); }
  try { localStorage.setItem(walmart.RUN_ACTIVE_KEY, JSON.stringify({ at: Date.now(), list })); } catch {}
  rerender(); openStore(integration.id, step);
}
function stopStoreRun(list) {
  const integration = shopstores.storeOf(store.get('lists', list)?.store); if (!integration) return;
  try { localStorage.removeItem(storeRunKey(list, integration)); localStorage.removeItem(walmart.RUN_ACTIVE_KEY); } catch {} rerender();
}
// Up to 2, made with the + at the end of the Lists tabs; each works like Grocery. Synced to the family (store 'lists').
function newListSheet() {
  const rows = store.list('lists');
  if (!clists.canAddList(rows)) { toast(`You can have up to ${clists.MAX_CUSTOM_LISTS} of your own lists`); return; }
  const dialog = sheet(`<h2><span class="h-ic">${icon('utensils', 20)}</span>New list</h2>
    <p class="small muted" style="margin:-6px 0 0">A food list that works like Grocery: add from meals and recipes, usuals, aisles. Everyone in the family sees it. You can have ${clists.MAX_CUSTOM_LISTS}.</p>
    <label class="field">Name <input type="text" name="name" maxlength="${clists.NAME_MAX}" placeholder="e.g. Shabbos, Sushi orders" autocomplete="off" enterkeyhint="done" required></label>
    ${storePicker()}
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Make list</button></div>`,
    (f) => {
      const r = clists.makeList(f.get('name'), store.list('lists'), uid());
      if (r.error) { toast(r.error); return false; }
      store.upsert('lists', shopstores.withStore(r.list, f.get('store')));
      ui.listTab = r.list.id; ui.listOpen = true; localStorage.setItem('homebase.listTab', r.list.id);
      if (route() !== 'lists') location.hash = '#/lists'; else rerender();
      toast(`Made “${r.list.name}”`);
      setTimeout(() => document.getElementById(`g-new-${r.list.id}`)?.focus(), 80);
    });
  wireStorePicker(dialog);
}
function listMenuSheet(id) {
  // Board 22 "Edit list": Cancel / Save on top, List name, Store integrations (open), and delete at the bottom.
  const l = store.get('lists', id); if (!l || l.deleted) return;
  const count = store.list('grocery').filter((g) => g.list === id).length;
  const dialog = sheet(`<label class="field">List name <input type="text" name="name" value="${esc(l.name)}" maxlength="${clists.NAME_MAX}" autocomplete="off" enterkeyhint="done" required></label>
    ${storePicker(l.store)}
    <button class="link-danger" value="delete" formnovalidate>Delete this list</button>`,
    (f, action) => {
      if (action === 'delete') {
        if (!confirm(`Delete “${l.name}”${count ? ` and its ${count} item${count > 1 ? 's' : ''}` : ''}? This can’t be undone.`)) return false;
        const plan = clists.deletePlan(id, store.list('grocery'), store.list('usuals'));
        for (const g of plan.items) store.remove('grocery', g);
        for (const u of plan.usuals) store.remove('usuals', u);
        store.remove('lists', id);
        if (localStorage.getItem('homebase.addTo') === id) localStorage.setItem('homebase.addTo', 'grocery');
        ui.listTab = 'grocery'; ui.listOpen = false; localStorage.setItem('homebase.listTab', 'grocery'); rerender();
        toast(`Deleted “${l.name}”`); return;
      }
      const r = clists.renameList(l, f.get('name'), store.list('lists'));
      if (r.error) { toast(r.error); return false; }
      const next = shopstores.withStore(r.list, f.get('store'));
      if (next.name !== l.name || next.store !== l.store) { store.upsert('lists', next); toast('List saved'); }
    }, 'Edit list');
  wireStorePicker(dialog);
  dialog.querySelector('[data-integrations]').click();
}
// Long-press any of her list tabs → Rename / Delete (the tap that follows is swallowed).
let listLongPressed = false; let listLp = null;
document.addEventListener('pointerdown', (e) => {
  clearTimeout(listLp); listLongPressed = false;
  const b = e.target.closest?.('.list-tabs [data-custom], .lists-hub [data-custom]'); if (!b) return;
  // the hold only arms it: the sheet opens on the release's click, so that release can't land on the new sheet's backdrop
  listLp = setTimeout(() => { listLongPressed = b.dataset.v; if (navigator.vibrate) try { navigator.vibrate(12); } catch {} }, 550);
});
['pointerup', 'pointercancel', 'pointermove'].forEach((ev) => document.addEventListener(ev, (e) => { if (ev === 'pointermove' && !(e.movementX || e.movementY)) return; if (ev === 'pointermove' && Math.abs(e.movementX) + Math.abs(e.movementY) < 4) return; clearTimeout(listLp); }));
document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('.list-tabs [data-custom], .lists-hub [data-custom]')) e.preventDefault(); });

// ---------------------------------------------------------------- grocery helpers
// list: 'grocery' (the regular list), 'walmart', or one of her custom list ids. names: strings or { name, src }.
// An item already open on that list is merged (its recipe recorded, same-unit amounts added) instead of a
// duplicate (customlists.js addItems, lists.js mergeIngredient).
function addGrocery(names, fromMeal, list = 'grocery') {
  const done = clists.addItems(store.list('grocery'), names, fromMeal, list, { aisleOf: guessAisle, save: (item) => store.upsert('grocery', item) });
  for (const { raw } of done) { const uid0 = `u:${list}:${glist.normName(glist.parseIng(raw).name)}`; store.upsert('usuals', x15.bumpUsual(store.get('usuals', uid0), raw, list)); }
  return done.length;
}
const openOnList = (list) => new Set(store.list('grocery').filter((g) => !g.done && onList(g, list)).map((g) => glist.normName(glist.parseIng(g.name).name)));



// ---------------------------------------------------------------- babysitter page
// Esti, Nov 9 (pick C): tonight as a timeline + "Anytime tonight", Call buttons on top, and a link that turns off by itself.
// The link is a separate encrypted copy of just this page; its key lives after the # in the link only.
const SIT_INFO = 'sitter-info';
const sitInfo = () => store.get('sitter', SIT_INFO) || { id: SIT_INFO, kind: 'info', contacts: [], emergency: '911', allergies: '', rules: '', wifi: '', address: '', notes: '' };
const sitSteps = () => store.list('sitter').filter((x) => x.kind === 'step');
const sitLinks = () => store.list('sitter').filter((x) => x.kind === 'link');
const b64u8 = (u8) => btoa(String.fromCharCode(...u8));
function sitSnapshot(expiresAt) {
  return sit.buildSnapshot({ familyName: store.doc.family?.name || '', kids: kids(), steps: sitSteps(), info: sitInfo(), expiresAt, nowMs: Date.now() });
}
async function sitPush(l) { const a = new CloudAdapter(l.vid, l.rawKey); a.rev = l.rev ?? null; const r = await a.save(sitSnapshot(l.expiresAt), { remoteOnly: true, create: l.rev == null }); if (r.ok) store.upsert('sitter', { ...l, rev: r.rev }); return r.ok; }
let sitPushT = null;
function sitChanged() { clearTimeout(sitPushT); sitPushT = setTimeout(() => { for (const l of sitLinks()) if (l.expiresAt > Date.now()) sitPush(l).catch(() => {}); }, 800); }
async function sitCreate(len) {
  const vid = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const rawKey = b64u8(crypto.getRandomValues(new Uint8Array(32)));
  const l = { kind: 'link', vid, rawKey, expiresAt: sit.expiryFor(len, Date.now()), len, rev: null };
  const a = new CloudAdapter(vid, rawKey);
  const r = await a.save(sitSnapshot(l.expiresAt), { remoteOnly: true, create: true });
  if (!r.ok) { toast(r.offline ? 'No internet, try again in a moment' : 'Couldn’t make the link, try again'); return null; }
  return store.upsert('sitter', { ...l, rev: r.rev });
}
async function sitOff(l) {
  const a = new CloudAdapter(l.vid, l.rawKey); a.rev = l.rev; await a.destroy().catch(() => {});
  store.remove('sitter', l.id);
}
const sitUrl = (l) => sit.linkUrl(location.origin, l.vid, sit.toUrlKey(l.rawKey));
// Babysitter, Option 1 + Address, Hatzalah, etc. (Esti, Dec 19): dark share card, Tonight's Schedule, Address & Emergency
// Contacts (Hatzalah, 911, Poison Control, pediatrician, parents, backups), House Info. The shared read-only page shows
// the same cards (owner = false: no edit buttons).
function sitScheduleRows(steps, owner) {
  const { timed, anytime } = sit.splitSteps(steps);
  const row = (s) => { const f = choreview.fmtTime(s.time);
    if (owner) return tRow(f ? `${f.t} ${f.ap}` : 'Anytime', 'var(--brand)', esc(s.text), `data-act="sit-step" data-id="${esc(s.id)}" aria-label="Edit ${esc(s.text)}"`);
    return `<div class="x-row">${owner ? '' : `<button type="button" class="x-check" data-sitck aria-pressed="false" aria-label="${esc(s.text)}">${icon('check', 14)}</button>`}<span class="x-main"><span class="x-t">${f ? `${esc(f.t)} ${f.ap} · ` : ''}${s.emoji ? esc(s.emoji) + ' ' : ''}${esc(s.text)}</span></span>${f ? '' : '<span class="x-end x-muted">Anytime</span>'}${owner ? `<button type="button" class="ch-edit" data-act="sit-step" data-id="${esc(s.id)}" aria-label="Edit">${icon('edit', 16)}</button>` : ''}</div>`; };
  return [...timed, ...anytime].map(row).join('') || `<p class="x-empty">${owner ? 'Add what happens tonight: dinner, bath, bottle, bed.' : 'Nothing planned.'}</p>`;
}
function sitContactsCard(info, owner) {
  const addr = String(info.address || '').trim();
  const rows = sit.emergencyList(info).map((c) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(c.label)}</span><span class="x-s">${esc(c.phone)}${c.sub ? ' · ' + esc(c.sub) : ''}</span></span><a class="x-tel ${c.kind === 'sos' ? 'sos' : ''}" href="${esc(sit.telHref(c.phone))}">Call</a>${c.kind === 'family' ? `<a class="x-tel" href="${esc(sit.smsHref(c.phone))}">Text</a>` : ''}</div>`).join('');
  const addrRow = `<div class="x-row"><span class="x-main"><span class="x-s">Home address</span>${addr ? `<span class="x-t x-addr">${esc(addr)}</span>` : `<span class="x-t" style="color:var(--muted)">${owner ? `Add your street address (${esc(sit.ADDRESS_HINT)})` : 'Ask the family'}</span>`}</span>${addr ? `<a class="x-tel" href="${esc(fun.mapsUrl({ name: addr, address: addr }, APPLE))}" target="_blank" rel="noopener">Map</a>` : owner ? '<button type="button" class="x-link" data-act="sit-info">Add</button>' : ''}</div>`;
  return xCard('Address & Emergency Contacts', addrRow + rows + (owner && !(info.contacts || []).length ? '<p class="x-empty">Add Esti, Shmuli and a backup neighbor so the sitter can call or text.</p>' : ''), { right: owner ? '<button type="button" class="x-link small" data-act="sit-info">Edit</button>' : '' });
}
function sitHouseCard(info, owner) {
  const rows = sit.houseRows(info);
  if (!rows.length && !owner) return '';
  return xCard('House Info', rows.map(([k, v]) => `<div class="x-row"><span class="x-main"><span class="x-s">${esc(k)}</span><span class="x-t" style="font-weight:600;white-space:pre-wrap">${esc(v)}</span></span></div>`).join('') || '<p class="x-empty">Add Wi-Fi, the door code, allergies, kosher kitchen rules and notes about the kids.</p>',
    { right: owner ? '<button type="button" class="x-link small" data-act="sit-info">Edit</button>' : '' });
}
function viewSitter() {
  for (const l of sitLinks()) if (l.expiresAt <= Date.now()) sitOff(l);
  const info = sitInfo(); const links = sitLinks().filter((l) => l.expiresAt > Date.now());
  const len = ui.sitLen || 'tonight'; const l = links[0];
  const steps = sitSteps(); const bed = sit.splitSteps(steps).timed.find((s) => /bed|lights|sleep/i.test(s.text));
  const hero = `<section class="card sitter-duration"><h2>${icon('calendar', 22)} Sharing duration</h2><small class="muted">Babysitter Briefing · ${l ? 'Ready' : 'Not shared yet'}</small>${l ? `<p>Turns off ${esc(sit.fmtUntil(l.expiresAt))}</p><div class="sitter-link-actions"><button type="button" class="x-link" data-act="sit-send" data-id="${esc(l.id)}">Copy sitter link →</button><button type="button" class="x-link" data-act="sit-preview" data-id="${esc(l.id)}">Preview view</button><button type="button" class="x-link" data-act="sit-off" data-id="${esc(l.id)}">Turn off now</button></div>` : `<div class="sitter-lengths" role="group" aria-label="How long">${sit.LENGTHS.map(([k, n]) => `<button type="button" data-act="sit-len" data-v="${k}" aria-pressed="${len === k}"><span class="length-radio" aria-hidden="true"></span>${n}</button>`).join('')}</div>`}</section>`;
  const sched = xCard('Tonight’s guide', sitScheduleRows(steps, true) + `<div class="row" style="gap:14px;flex-wrap:wrap"><button type="button" class="x-link x-more" data-act="sit-step">+ Add a step</button><button type="button" class="x-link x-more" data-act="sit-fill">+ From bedtime routines</button></div>`,
    { right: bed ? xBadge(`Bedtime ${choreview.fmtTime(bed.time).t}`, 'rose') : '' });
  return `<div class="x-wrap sitter-layout">${hero}${sched}<div class="sitter-info-grid">${sitContactsCard(info, true)}${sitHouseCard(info, true)}</div>${l ? '' : `<button type="button" class="btn primary page-action" data-act="sit-make">Make sitter guide</button>`}
    <p class="small muted" style="margin:4px 2px 0">🔒 The babysitter sees only this page, nothing else in Home Base. Changes here update the link.</p></div>`;
}
function sitStepSheet(s) {
  const isNew = !s; s = s || { kind: 'step', time: '', emoji: '', text: '' };
  sheet(`<h2>${isNew ? 'Add a step' : 'Edit step'}</h2>
    <label class="field">What <input type="text" name="text" value="${esc(s.text)}" required placeholder="e.g. Yossi bottle, 6 oz"></label>
    <div class="grid two"><label class="field">Time (optional) <input type="time" name="time" value="${esc(sit.cleanTime(s.time))}"></label><label class="field">Emoji (optional) <input type="text" name="emoji" value="${esc(s.emoji)}" maxlength="4" placeholder="🍼"></label></div>
    <p class="small muted" style="margin:-6px 0 0">No time = it goes under “Anytime tonight”.</p>
    <div class="sheet-actions">${!isNew ? '<button class="btn danger" value="delete" formnovalidate>Delete</button>' : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
  (f, action) => {
    if (action === 'delete') store.remove('sitter', s.id);
    else store.upsert('sitter', { ...s, text: String(f.get('text')).trim(), time: sit.cleanTime(f.get('time')), emoji: String(f.get('emoji') || '').trim() });
    sitChanged();
  });
}
function sitInfoSheet() {
  const i = sitInfo(); const cs = [...(i.contacts || []), { label: '', phone: '' }, { label: '', phone: '' }].slice(0, Math.max(4, (i.contacts || []).length + 1));
  const parents = store.list('members').filter((m) => m.role !== 'kid' && !m.kid);
  if (!i.contacts?.length) parents.slice(0, 2).forEach((m, n) => { cs[n] = { label: m.name, phone: '' }; });
  sheet(`<h2>For the babysitter</h2>
    <label class="field">Home address <input type="text" name="address" value="${esc(i.address)}" placeholder="Street, ${esc(sit.ADDRESS_HINT)}" autocomplete="street-address"></label>
    <div class="field"><span>Family and backups (Call / Text)</span>${cs.map((c, n) => `<div class="row" style="gap:6px;margin-top:6px"><input type="text" name="cl${n}" value="${esc(c.label)}" placeholder="${['Esti', 'Shmuli', 'Neighbor', 'Grandma'][n] || 'Who'}" style="max-width:130px" aria-label="Who"><input type="tel" name="cp${n}" value="${esc(c.phone)}" placeholder="Phone" aria-label="Phone"></div>`).join('')}</div>
    <div class="grid two"><label class="field">Hatzalah <input type="tel" name="hatzalah" value="${esc(i.hatzalah == null ? sit.HATZALAH_CLEVELAND : i.hatzalah)}"></label><label class="field">Emergency number <input type="tel" name="emergency" value="${esc(i.emergency || '911')}"></label></div>
    <div class="grid two"><label class="field">Poison Control <input type="tel" name="poison" value="${esc(i.poison == null ? sit.POISON_CONTROL : i.poison)}"></label><label class="field">Door / alarm code <input type="text" name="doorCode" value="${esc(i.doorCode || '')}" autocomplete="off"></label></div>
    <div class="grid two"><label class="field">Pediatrician <input type="text" name="pedi" value="${esc(i.pedi || '')}" placeholder="Dr. name"></label><label class="field">Pediatrician phone <input type="tel" name="pediPhone" value="${esc(i.pediPhone || '')}"></label></div>
    <label class="field">Wi-Fi <input type="text" name="wifi" value="${esc(i.wifi)}" placeholder="Network · password"></label>
    <label class="field">Allergies and health <textarea name="allergies" rows="2" placeholder="e.g. Yossi: peanuts, EpiPen in the diaper bag">${esc(i.allergies)}</textarea></label>
    <label class="field">Kosher kitchen <textarea name="kitchen" rows="2" placeholder="e.g. Dairy cups on the left, meat dishes on the right; snacks in the pareve drawer">${esc(i.kitchen || '')}</textarea></label>
    <label class="field">House rules <textarea name="rules" rows="2" placeholder="e.g. No screens after 6:30">${esc(i.rules)}</textarea></label>
    <label class="field">Kids notes <textarea name="notes" rows="2" placeholder="e.g. Miri calms down with her pink bunny">${esc(i.notes)}</textarea></label>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save</button></div>`,
  (f) => {
    const g = (k) => String(f.get(k) || '').trim();
    const contacts = cs.map((_, n) => ({ label: g('cl' + n), phone: g('cp' + n) })).filter((c) => c.phone);
    store.upsert('sitter', { ...i, contacts, emergency: g('emergency') || '911', hatzalah: g('hatzalah'), poison: g('poison'), pedi: g('pedi'), pediPhone: g('pediPhone'), doorCode: g('doorCode'), kitchen: g('kitchen'), allergies: g('allergies'), rules: g('rules'), wifi: g('wifi'), address: g('address'), notes: g('notes') });
    sitChanged();
  });
}

async function sitShare(l) {
  const url = sitUrl(l);
  const text = `Here's tonight's page for the kids (bedtime, numbers, everything). It turns off ${sit.fmtUntil(l.expiresAt)}.`;
  if (navigator.share) { try { await navigator.share({ title: 'Babysitter page', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it to the babysitter.'); } catch { prompt('Copy this link for the babysitter:', url); }
}
// The babysitter's view: opened from the link, no setup, no passcode.
async function renderSitterView() {
  const app = document.getElementById('app');
  const lk = sit.parseLink(location.hash);
  const ended = (msg) => { app.innerHTML = `<div class="sit-view"><div class="card" style="text-align:center;padding:40px 20px"><div style="font-size:56px">🌙</div><h2>${esc(msg)}</h2><p class="muted">Ask the family for a new link if you need one.</p></div></div>`; };
  if (!lk) return ended('This link isn’t complete');
  let snap = null;
  try { const a = new CloudAdapter(lk.id, sit.fromUrlKey(lk.key)); const r = await a.fetchRemote(); if (r.exists) snap = r.doc; } catch { return ended('Couldn’t open the page. Check the internet and try again.'); }
  if (!snap || sit.isExpired(snap, Date.now())) return ended('This babysitter page has ended');
  const kidsLine = snap.kids.map((k) => k.name).join(' and ');
  app.innerHTML = `<div class="sit-view"><header class="topbar"><h1>${kidsLine ? `Babysitting ${esc(kidsLine)}` : 'Babysitter page'}<span class="sub">${esc(snap.familyName)} · until ${esc(sit.fmtUntil(snap.expiresAt))}</span></h1></header>
    <main id="main"><div class="x-wrap">${sitContactsCard(snap.info, false)}${xCard('Tonight’s Schedule', sitScheduleRows(snap.steps, false))}${sitHouseCard(snap.info, false)}</div></main></div>`;
  app.addEventListener('click', (e) => { const b = e.target.closest('[data-sitck]'); if (!b) return; const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.closest('.x-row, .ch-row').classList.toggle('done', on); });
}
// ---------------------------------------------------------------- brain dump
// Brain Dump is the family assistant (Dec 24): its own page. Hold the microphone and talk (or type);
// the server's AI answers from the family's information and proposes changes. Every proposal gets a
// checkbox, and nothing is saved until "Save N selected". Speech is never shown as a transcript.
// The conversation stays on this device. Rules live in assistant.js; this is the screen.
const BD_IC = { recipe: 'book', coupon: 'ticket', template:'clipboard', shopping: 'basket', event: 'calendar', todo: 'check', meal: 'utensils', chore: 'broom', routine: 'list', reward: 'gift', stars: 'star', leftover: 'leaf', inventory: 'fridge', place: 'pin', person: 'user', sitter_step: 'heart', sitter_guide: 'heart' };
const BD_CHAT_KEY = 'homebase.brain.chat.v1';
const BD_CONSENT_KEY = 'homebase.brain.consent.v1';
const BD_DRAFT_KEY = 'homebase.brain.draft.v1';
const BD_ERR = {
  sync: 'Brain Dump works once family sync is on. Turn it on in Settings, then come back.',
  unclear: 'I didn’t catch that. Hold the microphone and try again, or type it.',
  'too long': 'That was a lot at once. Try it in two shorter parts.',
  credits: 'Brain Dump is out of AI credits right now. Nothing was added.',
  busy: 'Brain Dump is busy. Give it a moment and try again.',
  offline: 'I couldn’t reach Brain Dump. Check the internet and try again.',
  nomic: 'I couldn’t find a microphone on this device. You can type instead.',
};
const bdLoadTurns = () => { try { const v = JSON.parse(localStorage.getItem(BD_CHAT_KEY)); return Array.isArray(v) ? v.slice(-40) : []; } catch { return []; } };
const BD = { turns: bdLoadTurns(), draft: (() => { try { return localStorage.getItem(BD_DRAFT_KEY) || ''; } catch { return ''; } })(), phase: 'idle', err: '', micHelp: false, review: null, rec: null, stream: null, chunks: [], t0: 0, hold: null, armed: false, locked: false, drop: false, wake: null, timer: 0, reqNo: 0, wantStop: false };
const bdSaveTurns = () => { try { localStorage.setItem(BD_CHAT_KEY, JSON.stringify(BD.turns.slice(-40))); } catch {} };
const bdSetDraft = (v) => { BD.draft = v; try { localStorage.setItem(BD_DRAFT_KEY, v); } catch {} };
const bdConsent = () => { try { return !!localStorage.getItem(BD_CONSENT_KEY); } catch { return false; } };
const bdLists = () => clists.foodLists(store.list('lists'));
const bdListName = (id) => listName((bdLists().find(([k]) => k === id) || ['', 'Grocery'])[1]);
const bdDay = (d) => fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' });
const bdTime = (a) => (a.start ? clock(fmtTime(a.start)) + (a.end ? ' – ' + clock(fmtTime(a.end)) : '') : 'All day');
const bdWho = (ids) => ids.map((id) => (id === 'family' ? 'Everyone' : member(id)?.name)).filter(Boolean).join(', ');
const bdRemind = (m) => (!m ? '' : m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? '' : 's'} before` : m % 60 === 0 ? `${m / 60} hour${m === 60 ? '' : 's'} before` : `${m} minutes before`);
// Who is using this device: a child when Simple view is set to that child here; otherwise the signed-in parent.
function bdViewer() {
  const sv = simpleWho(); const m = sv && sv !== 'family' ? member(sv) : null;
  if (m && m.role === 'kid') return { id: m.id, name: m.name, role: 'child' };
  const p = me(); return { id: p?.id || '', name: p?.name || '', role: 'parent' };
}
const bdMayUse = () => { const v = bdViewer(); return v.role !== 'child' || access.canUse(member(v.id), 'brain'); };
const bdFind = (kind, id) => { const r = (asst.KIND_COLLECTION[kind] && id ? store.get(asst.KIND_COLLECTION[kind], id) : null) || null; return r && kind === 'meal' ? { ...r, title: planName(r) } : r; };
function bdContext() {
  const now = new Date(); const custom = clists.customLists(store.list('lists')); const t = today();
  return asst.buildContext(store.doc, {
    today: t, now: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, weekday: now.toLocaleDateString('en-US', { weekday: 'long' }),
    viewer: bdViewer(), templates:tpl.allTemplates(store.doc.templates), slots: allSlots().map(([k, l]) => [k, l]), planName, stars: starsOf, choreDone: (id) => { const c = store.get('chores', id); return c ? choreFullyDone(c, t) : false; },
    lists: bdLists().map(([id, name]) => ({ id, name: String(name).slice(0, 40), store: shopstores.storeOf(custom.find((l) => l.id === id)?.store)?.name || '' })),
    history: BD.turns.filter((x) => x.text).map((x) => ({ role: x.role, text: x.role === 'assistant' ? [x.text, x.question, x.saved && x.saved.length ? `(Saved: ${x.saved.map((s) => s.note).join('; ')})` : ''].filter(Boolean).join(' ') : x.text })),
    pending: BD.review ? asst.pendingText(BD.review.actions) : '',
  });
}
const bdCleanCtx = () => ({ templates:tpl.allTemplates(store.doc.templates), today: today(), memberIds: members().map((m) => m.id), kidIds: kids().map((k) => k.id), listIds: bdLists().map(([k]) => k), slotKeys: allSlots().map(([k]) => k), find: bdFind, openNames: (list) => new Set(store.list('grocery').filter((g) => !g.done && onList(g, list)).map((g) => asst.norm(g.name))), stars: starsOf, viewer: bdViewer() });
// One review row in words: [what, details].
function bdLines(a) {
  const kidName = (id) => member(id)?.name || 'a child';
  if (a.op === 'share') return ['Share the babysitter guide', 'Makes a link the sitter can open'];
  if (a.op === 'redeem') return [a.title, `${kidName(a.kid)} spends ${a.stars} star${a.stars === 1 ? '' : 's'}`];
  if (a.op === 'delete') return [a.title, `Remove from ${asst.KIND_LABEL[a.kind]}`];
  if (a.op === 'update') {
    const p = a.patch; const bits = [];
    if (p.done) bits.push(a.kind === 'leftover' ? 'Mark as used' : a.kind === 'place' ? 'Mark as visited' : 'Mark as done');
    if (p.title) bits.push(`Rename to “${p.title}”`);
    if (p.date) bits.push(`Move to ${bdDay(p.date)}`);
    if (p.start) bits.push(`at ${bdTime(p)}`);
    if (p.slot) bits.push(`to ${slotLabel(p.slot)}`);
    if(p.location)bits.push(p.location);if(p.notes)bits.push(p.notes);if(p.quantity)bits.push(p.quantity);if(p.prep)bits.push('Prep Ahead '+p.prep.date+' '+p.prep.time);
    if (p.remind) bits.push(`Remind ${bdRemind(p.remind)}`);
    if (p.stars) bits.push(`${p.stars} star${p.stars === 1 ? '' : 's'}`);
    if (p.who) bits.push(`For ${bdWho([].concat(p.who))}`);
    if (p.kidTo) bits.push(`For ${kidName(p.kidTo)}`);
    return [a.title, bits.join(' · ')];
  }
  if (a.kind === 'template') return [a.title,'Independent list copy · Original stays unchanged'];
  if (a.kind === 'shopping') return [a.item, a.already ? 'Already on the list' : `${bdListName(a.list)} list`];
  if (a.kind === 'event') return [a.title, `${bdDay(a.date)} · ${bdTime(a)}${a.who.length ? ' · ' + bdWho(a.who) : ''}${a.location ? ' · '+a.location:''}${a.remind ? ' · Reminder ' + bdRemind(a.remind) : ''}`];
  if (a.kind === 'todo') return [a.title, `${a.due ? 'Chore · ' + bdDay(a.due) : 'Backlog · no date'}${a.who ? ' · ' + bdWho([a.who]) : ''}`];
  if (a.kind === 'meal') return [a.title, `${slotLabel(a.slot)} · ${a.date ? bdDay(a.date) : 'Unscheduled meals · No day chosen'}${a.prep?' · Prep Ahead '+a.prep.date+' '+a.prep.time:''}`];
  if (a.kind === 'inventory') return [a.title, `Inventory${a.quantity ? ' · ' + a.quantity : ''}${a.note ? ' · ' + a.note : ''}`];
  if (a.kind === 'recipe') return [a.title, `New recipe · ${a.ingredients.length} ingredient${a.ingredients.length === 1 ? '' : 's'}${a.directions ? ' · with directions' : ''}`];
  if (a.kind === 'coupon') return [a.title, `Coupon${a.store ? ' · ' + a.store : ''}${a.expires ? ' · expires ' + bdDay(a.expires) : ''}${a.code ? ' · ' + a.code : ''}`];
  if (a.kind === 'chore' || a.kind === 'routine') return [a.title, `${kidName(a.kid)} · ${a.days.length ? a.days.map((d) => DOW[d]).join(', ') : 'Every day'} · ${a.stars} star${a.stars === 1 ? '' : 's'}${a.steps.length ? ` · ${a.steps.length} steps` : ''}`];
  if (a.kind === 'reward') return [a.title, `Costs ${a.stars} star${a.stars === 1 ? '' : 's'}`];
  if (a.kind === 'stars') return [a.title, `${a.stars} bonus star${a.stars === 1 ? '' : 's'} for ${kidName(a.kid)}`];
  if (a.kind === 'leftover') return [a.title, `Made ${bdDay(a.date)}`];
  if (a.kind === 'person') return [a.title, a.role === 'kid' ? 'New child' : 'New parent'];
  return [a.title, a.start ? clock(fmtTime(a.start)) : 'Anytime tonight'];
}
// The question each risky change asks on its own, naming the item.
function bdConfirmText(a) {
  if (a.op === 'share') return 'Share the babysitter guide now? This makes a link that anyone who has it can open.';
  if (a.op === 'redeem') return `Spend ${a.stars} of ${member(a.kid)?.name || 'this child'}’s stars on “${a.title}”?`;
  if (a.kind === 'person') return `Remove ${a.title} from the family? Their chores and stars stay in the history.`;
  return `Delete “${a.title}” from ${asst.KIND_LABEL[a.kind]}?`;
}
// Saves one ticked row with the same store calls the rest of Home Base uses. Returns what Undo removes.
function bdApply(a) {
  const t = today();
  if (a.op === 'share') { (async () => { const l = sitLinks().find((x) => x.expiresAt > Date.now()) || (await sitCreate(ui.sitLen || 'tonight')); if (l) sitShare(l); else toast('The guide couldn’t be shared. Try from the Babysitter page.'); })(); return []; }
  if (a.op === 'redeem') { const s = store.upsert('starLog', { kidId: a.kid, rewardId: a.id, date: t, stars: -a.stars, note: a.title }); return [['starLog', s.id]]; }
  const coll = asst.KIND_COLLECTION[a.kind];
  if (a.op === 'delete') {
    if (a.kind === 'person') { const m = member(a.id); if (m && m.role === 'parent' && members().filter((x) => x.role === 'parent').length <= 1) { toast('Keep at least one parent'); return []; } }
    store.remove(coll, a.id); if (a.kind === 'sitter_step') sitChanged(); return [];
  }
  if (a.op === 'update') {
    const r = store.get(coll, a.id); if (!r) return []; const p = a.patch;
    if (a.kind === 'event') { const next = { ...r }; if (p.title) next.title = p.title; if (p.date) next.date = p.date; if (p.start) { const dur = r.start && r.end ? toMin(r.end) - toMin(r.start) : 60; next.start = p.start; next.allDay = false; const e = Math.min(toMin(p.start) + dur, 23 * 60 + 59); next.end = p.end || `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; } if(p.location)next.location=p.location;if(p.notes)next.notes=p.notes;if (p.remind) { next.remind = p.remind; next.reminders = [p.remind]; } if (p.who) next.who = p.who; store.upsert('events', next); }
    else if (a.kind === 'todo') {
      // One finished record: done, the next repeat and the move to Chores all come from it, as the checkbox does.
      const fin = { ...r, ...(p.title ? { title: p.title } : {}), ...(p.date ? { due: p.date } : {}), ...(p.who ? { who: p.who } : {}), ...(p.notes ? { notes: p.notes } : {}), ...(p.recur ? { recur: p.recur } : {}), ...(p.reminderTime ? { reminderTime: p.reminderTime } : {}) };
      if (p.done && !r.done) completeTodo({ ...fin, done: false });
      else if (fin.due && !fin.done) moveToChores('todos', fin, backlog.schedOfTodo(fin), true);
      else store.upsert('todos', fin);
    } else if (a.kind === 'shopping') store.upsert('grocery', { ...r, ...(p.title ? { name: p.title } : {}), ...(p.done ? { done: true } : {}) });
    else if (a.kind === 'inventory') store.upsert('inventory', { ...r, ...(p.title ? { name: p.title } : {}), ...(p.quantity ? { quantity: p.quantity } : {}), ...(p.notes ? { note: p.notes } : {}) });
    else if (a.kind === 'meal') {
      const day = p.date || r.date; const slot = p.slot || r.slot;
      const incoming = { ...r, slot, ...(p.prep ? {prep:hh.prepFromInput(day,p.prep.text,`${p.prep.date}T${p.prep.time}`)}:{}), ...(p.title ? { foods: p.title, text: '', mealIds: [], mealId: '' } : {}) };
      if (day && (day !== r.date || slot !== r.slot)) { store.upsert('mealPlan', combineMealPlans(planFor(day, slot), incoming, day, slot)); store.remove('mealPlan', r.id); }
      else store.upsert('mealPlan', incoming);
    } else if (a.kind === 'chore' || a.kind === 'routine') {
      if (p.title || p.stars || p.kidTo) store.upsert('chores', { ...r, ...(p.title ? { title: p.title } : {}), ...(p.stars ? { stars: p.stars } : {}), ...(p.kidTo ? { kidId: p.kidTo, kidIds: [p.kidTo], completionMode: 'each' } : {}) });
      const person = bdViewer().role === 'child' ? bdViewer().id : '';
      const complete = person ? !!choreDone(r.id, t, person) : choreFullyDone(r, t);
      if (p.done && !complete) {
        const st = choreview.stepsOf(r); const ids = choreview.assigneesOf(r); const stepPeople = ids.length > 1 && !person ? ids : [person];
        if (st.length) { const ds = doneSteps(t); for (const who of stepPeople) st.forEach((_, i) => ds.add(choreview.stepKey(r, who, i))); saveSteps(t, ds); }
        markChoreDone(r, t, person);
      }
    } else if (a.kind === 'reward') store.upsert('rewards', { ...r, ...(p.title ? { title: p.title } : {}), ...(p.stars ? { cost: p.stars } : {}) });
    else if (a.kind === 'leftover') store.upsert('leftovers', { ...r, ...(p.title ? { name: p.title } : {}), ...(p.done ? { done: true, usedOn: t } : {}) });
    else if (a.kind === 'place') store.upsert('funSaved', { ...r, ...(p.done ? { been: true, beenOn: r.beenOn || t } : {}) });
    else if (a.kind === 'person') { if (p.title) store.upsert('members', { ...r, name: p.title }); }
    else if (a.kind === 'sitter_step') { store.upsert('sitter', { ...r, ...(p.title ? { text: p.title } : {}), ...(p.start ? { time: sit.cleanTime(p.start) } : {}) }); sitChanged(); }
    return [];
  }
  if(a.kind==='template'){const template=tpl.allTemplates(store.doc.templates).find(t=>t.id===a.id);if(!template)return [];const l=copyTemplate(template,a.title);return l?[['lists',l.id],...store.list('grocery').filter(g=>g.list===l.id).map(g=>['grocery',g.id])]:[];}
  if (a.kind === 'shopping') { const before = new Set(store.list('grocery').map((g) => g.id)); addGrocery([a.item], '', a.list || 'grocery'); return store.list('grocery').filter((g) => !before.has(g.id)).map((g) => ['grocery', g.id]); }
  if (a.kind === 'event') { const ev = store.upsert('events', { title: a.title, location:a.location || '', notes:a.notes || '', date: a.date, start: a.allDay ? '' : a.start, end: bphoto.eventEnd(a) ?? bd.endOf(a.start), allDay: !!a.allDay, who: a.who, recur: { freq: 'none', days: [] }, remind: a.remind || 0 }); return [['events', ev.id]]; }
  if (a.kind === 'todo') {
    if (a.due) { const x = store.upsert('chores', backlog.choreFrom({ title: a.title, who: a.who || '', notes: a.notes || '' }, { date: a.due, repeat: a.recur?.freq, reminderTime: a.reminderTime || '' }, today(), isKid(a.who))); return [['chores', x.id]]; }
    const x = store.upsert('todos', { title: a.title, who: a.who || '', notes: a.notes || '', done: false }); return [['todos', x.id]];
  }
  if (a.kind === 'meal') {
    if (!a.date) {
      const hit = store.list('meals').find((m) => String(m.name).toLowerCase() === a.title.toLowerCase());
      const idea = store.upsert('mealPlan', { date: '', slot: a.slot, foods: hit ? '' : a.title, mealIds: hit ? [hit.id] : [], mealId: hit?.id || '' });
      return [['mealPlan', idea.id]];
    }
    const cur = planFor(a.date, a.slot); const hit = store.list('meals').find((m) => String(m.name).toLowerCase() === a.title.toLowerCase());
    const prep=a.prep?hh.prepFromInput(a.date,a.prep.text,`${a.prep.date}T${a.prep.time}`):null;
    if (hit) savePlan(a.date, a.slot, [...planIds(cur), hit.id],prep?{prep}:{}); else savePlan(a.date, a.slot, planIds(cur), { foods: [...foodsOf(cur), a.title].join('\n'),...(prep?{prep}:{}) });
    return cur ? [] : [['mealPlan', `${a.date}|${a.slot}`]];
  }
  if (a.kind === 'inventory') { const i = store.upsert('inventory', { name: a.title, quantity: a.quantity || '', note: a.note || '' }); return [['inventory', i.id]]; }
  if (a.kind === 'recipe') { const m = store.upsert('meals', { name: a.title, kind: a.meal || '', ingredients: a.ingredients, directions: a.directions || '', category: a.category || '', serves: a.serves || '', source: a.source || '' }); return [['meals', m.id]]; }
  if (a.kind === 'coupon') { const c = store.upsert('coupons', { title: a.title, store: a.store || '', expires: a.expires || '', code: a.code || '', notes: a.notes || '', addedOn: t }); return [['coupons', c.id]]; }
  if (a.kind === 'chore' || a.kind === 'routine') { const c = store.upsert('chores', { createdOn: t, title: a.title, emoji: '', time: '', steps: a.steps.map((s) => ({ emoji: '', title: s })), stars: a.stars, kidId: a.kid, freq: a.days.length ? 'weekly' : 'daily', days: a.days, monthDay: null }); return [['chores', c.id]]; }
  if (a.kind === 'reward') { const r = store.upsert('rewards', { title: a.title, emoji: '🎁', cost: a.stars, kids: [] }); return [['rewards', r.id]]; }
  if (a.kind === 'stars') { const s = store.upsert('starLog', { kidId: a.kid, date: t, stars: a.stars, note: a.title }); return [['starLog', s.id]]; }
  if (a.kind === 'leftover') { const l = store.upsert('leftovers', { name: a.title, made: a.date, useBy: x15.defaultUseBy(a.title, a.date), done: false }); return [['leftovers', l.id]]; }
  if (a.kind === 'person') { const m = store.upsert('members', { name: a.title, role: a.role, emoji: '', age: '', birthdate: '', color: COLORS[members().length % COLORS.length] }); return [['members', m.id]]; }
  if (a.kind === 'sitter_step') { const s = store.upsert('sitter', { kind: 'step', text: a.title, time: sit.cleanTime(a.start), emoji: '' }); sitChanged(); return [['sitter', s.id]]; }
  return [];
}
function bdReviewHtml() {
  const acts = BD.review.actions; const n = asst.selected(acts).length;
  return `<section class="bd-review" aria-label="Review before saving"><h2>Review before saving</h2><p class="bd-review-sub">Untick anything you don’t want.</p>
    <ul class="bd-rows">${acts.map((a, i) => { const [main, sub] = bdLines(a); const risky = asst.needsConfirm(a);
      return `<li><label class="bd-row${a.already ? ' already' : ''}${risky ? ' risky' : ''}"><input type="checkbox" data-bd-tick="${i}" ${a.on && !a.already ? 'checked' : ''} ${a.already ? 'disabled' : ''} aria-label="${esc(`${asst.KIND_LABEL[a.kind]}: ${main}`)}"><span class="bd-row-ic" aria-hidden="true">${icon(a.op === 'delete' ? 'trash' : BD_IC[a.kind], 20)}</span><span class="bd-row-t"><small>${esc(a.op === 'delete' ? 'Delete' : a.op === 'update' ? 'Change' : asst.KIND_LABEL[a.kind])}</small><b>${esc(main)}</b><span>${esc(sub)}</span></span></label></li>`; }).join('')}</ul>
    <div class="bd-review-act"><button type="button" class="btn bd-save" data-bd="save" ${n ? '' : 'disabled'}>${icon('check', 20)} <span data-bd-savelabel>${esc(asst.saveLabel(n))}</span></button><button type="button" class="btn ghost" data-bd="review-close">Not now</button></div></section>`;
}
function bdMicHelpHtml() {
  const ua = navigator.userAgent; const ios = /iPhone|iPad|iPod/.test(ua); const android = /Android/.test(ua);
  const how = ios ? 'On iPhone or iPad: open the Settings app, tap Safari (or your browser), tap Microphone, and choose Allow. Then come back and reload this page.'
    : android ? 'On Android: tap the lock or settings icon next to the web address, tap Permissions, then Microphone, and choose Allow. Then reload this page.'
      : 'On a computer: click the lock or settings icon next to the web address, find Microphone, and choose Allow. Then reload this page.';
  return `<div class="bd-help" role="alert"><b>Home Base can’t use the microphone yet</b><p>${how}</p><p>You can always type instead.</p><button type="button" class="bd-link" data-bd="help-close">Got it</button></div>`;
}
function viewBrain() {
  if (!bdMayUse()) return `<div class="x-wrap bd-page"><section class="card bd-note"><h2>Brain Dump is off for you</h2><p>Ask a parent to turn it on in Settings.</p></section></div>`;
  if (session?.mode !== 'cloud' || !session.vaultId) return `<div class="x-wrap bd-page"><section class="card bd-note"><h2>Turn on family sync first</h2><p>${esc(BD_ERR.sync)}</p><a class="btn" href="#/settings">Open Settings</a></section></div>`;
  if (!bdConsent()) return `<div class="x-wrap bd-page"><section class="card bd-consent"><h2>Before you start</h2>
    <p>Brain Dump uses AI to understand you. When you talk or type, Home Base sends:</p>
    <ul><li>your recording, your typed words or a picture you choose to add, and</li><li>the family information needed to answer: your calendar, lists, to-dos, chores, stars, meals, leftovers, holidays, saved places, people, the babysitter guide and your budget amounts.</li></ul>
    <p>It goes to <b>OpenAI’s AI models</b>, through Lovable’s AI service, only to turn what you say into answers and suggestions. Home Base does not keep a copy on its server, and the conversation is saved only on this device.</p>
    <p><b>Never sent:</b> your family passcode, your budget connection token, or any sharing links.</p>
    <p>You can withdraw this any time in Settings. <a href="/privacy" target="_blank" rel="noopener">Read the privacy policy</a></p>
    <div class="bd-consent-act"><button type="button" class="btn bd-agree" data-bd="agree">Agree and continue</button><a class="btn ghost" href="#/home">Not now</a></div></section></div>`;
  const child = bdViewer().role === 'child';
  const turns = BD.turns.map((x, i) => x.role === 'user'
    ? `<div class="bd-turn me"><p>${x.voice ? `${icon('mic', 16)} Voice message` : `${x.photo ? icon('camera', 16) + ' ' : ''}${esc(x.text)}`}</p></div>`
    : `<div class="bd-turn"><span class="bd-avatar" aria-hidden="true">${icon('home', 18)}</span><div class="bd-bubble"><p>${esc(x.text)}</p>${x.question ? `<p class="bd-q">${esc(x.question)}</p>` : ''}
        ${x.skipped && x.skipped.length ? `<div class="bd-skipped"><b>Not added</b><ul>${x.skipped.map((s) => `<li><b>${esc(s.name)}</b> ${esc(s.reason)}</li>`).join('')}</ul></div>` : ''}
        ${x.suggestions && x.suggestions.length ? `<div class="bd-suggestions"><b>Online ideas</b>${x.suggestions.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener"><b>${esc(s.name)}</b>${s.reason ? `<small>${esc(s.reason)}</small>` : ''}</a>`).join('')}</div>` : ''}
        ${x.saved && x.saved.length ? `<ul class="bd-added${x.undone ? ' undone' : ''}">${x.saved.map((s) => `<li><span aria-hidden="true">${icon(BD_IC[s.kind] || 'check', 16)}</span>${esc(s.text)}</li>`).join('')}</ul>${x.undo && x.undo.length && !x.undone ? `<button type="button" class="bd-link" data-bd="undo" data-i="${i}">Undo what was added</button>` : x.undone ? '<small class="muted">Undone.</small>' : ''}` : ''}
        ${x.closing && BD.review && i === BD.turns.length - 1 ? `<p class="bd-closing">${esc(x.closing)}</p>` : ''}</div></div>`).join('');
  const empty = `<div class="bd-empty"><span class="bd-empty-ic" aria-hidden="true">${icon('mic', 30)}</span><h2>${child ? 'Ask about your chores and stars' : 'Tell me what’s on your mind'}</h2><p>${child ? 'Hold the microphone and talk, or type below.' : 'Groceries, appointments, dinners, chores, things to do. Say it all at once, or ask a question. Nothing is saved until you review it.'}</p></div>`;
  const rec = BD.phase === 'recording';
  const bar = rec
    ? `<div class="bd-recbar${BD.armed ? ' armed' : ''}" role="status"><span class="bd-dot" aria-hidden="true"></span><span class="bd-count">${esc(asst.counter((Date.now() - BD.t0) / 1000))}</span>
        ${BD.locked ? '<button type="button" class="bd-link" data-bd="rec-cancel">Cancel</button>' : `<span class="bd-slide">${icon('chevron-left', 16)} Slide to Cancel</span>`}
        <button type="button" class="bd-mic live" data-bd-mic aria-label="${BD.locked ? 'Send recording' : 'Release to send'}">${icon(BD.locked ? 'send' : 'mic', 26)}</button></div>`
    : `<form class="bd-composer" data-bd-form><label class="sr" for="bd-text">Type to Brain Dump</label><textarea id="bd-text" name="dump" rows="1" placeholder="Type" enterkeyhint="send" ${BD.phase === 'thinking' ? 'disabled' : ''}>${esc(BD.draft)}</textarea>
        ${child ? '' : `<button type="button" class="bd-sendbtn bd-cam" data-bd="photo" aria-label="Add a picture" ${BD.phase === 'thinking' ? 'disabled' : ''}>${icon('camera', 22)}</button>`}
        <button type="submit" class="bd-sendbtn" aria-label="Send" ${BD.phase === 'thinking' ? 'disabled' : ''}>${icon('send', 22)}</button>
        <button type="button" class="bd-mic" data-bd-mic aria-label="Hold to talk" ${BD.phase === 'thinking' ? 'disabled' : ''}>${icon('mic', 26)}</button></form>`;
  return `<div class="x-wrap bd-page" data-phase="${BD.phase}"><div class="bd-thread" aria-live="polite">${turns || empty}
      ${BD.phase === 'thinking' ? '<div class="bd-turn"><span class="bd-avatar" aria-hidden="true">' + icon('home', 18) + '</span><div class="bd-bubble"><div class="bd-think" role="status" aria-label="Working on it"><span></span><span></span><span></span></div></div></div>' : ''}
      ${BD.review ? bdReviewHtml() : ''}
      ${BD.err ? `<p class="bd-err" role="alert">${esc(BD.err)}</p>` : ''}${BD.micHelp ? bdMicHelpHtml() : ''}</div>
    <div class="bd-dock">${bar}<div class="bd-dock-foot">${rec ? '<span>Up to 5 minutes. Release to send.</span>' : `<span>Hold the microphone to talk, up to 5 minutes.</span>${BD.turns.length ? '<button type="button" class="bd-link" data-bd="clear">Clear conversation</button>' : ''}`}</div></div></div>`;
}
const bdPaint = () => { if (route() === 'brain') { rerender(); const th = app.querySelector('.bd-thread'); if (th) window.scrollTo(0, document.body.scrollHeight); } };
const bdFail = (code) => { BD.phase = 'idle'; BD.err = BD_ERR[code] || 'Something went wrong on my side. Nothing was added. Please try again.'; bdPaint(); };
async function bdAsk(body) {
  if (session?.mode !== 'cloud' || !session.vaultId) return bdFail('sync');
  const my = ++BD.reqNo; const ctx = bdContext();
  const turn = { role: 'user', text: body.text || '', voice: !!body.audio, photo: !!body.image };
  BD.turns.push(turn); BD.phase = 'thinking'; BD.err = ''; BD.micHelp = false; bdPaint();
  const giveBack = () => { BD.turns = BD.turns.filter((x) => x !== turn); if (body.text && !BD.draft) bdSetDraft(body.text); };
  const fd = new FormData(); fd.append('context', JSON.stringify(ctx));
  if (body.audio) fd.append('audio', body.audio, `speech.${/mp4/.test(body.audio.type) ? 'mp4' : /ogg/.test(body.audio.type) ? 'ogg' : 'webm'}`); else fd.append('text', body.text);
  if (body.image) { fd.append('image', body.image, 'picture.jpg'); fd.append('purpose', body.purpose); }
  let res; let data = null;
  try { res = await fetch('/api/brain', { method: 'POST', headers: { 'x-homebase-vault': session.vaultId }, body: fd }); data = await res.json(); } catch { if (my === BD.reqNo) { giveBack(); bdFail('offline'); } return; }
  if (my !== BD.reqNo) return;
  if (!res.ok || !data || !data.ok) { giveBack(); return bdFail((data && data.error) || 'server'); }
  const plan = asst.cleanPlan(data.plan, bdCleanCtx());
  if (body.purpose === 'events') plan.actions.forEach((a) => { if (a.kind === 'event' && a.op === 'add') a.printedEndOnly = true; });
  turn.text = String(data.heard || body.text || '').slice(0, 3000);
  BD.turns.push({ role: 'assistant', text: plan.reply, question: plan.question, closing: plan.closing, skipped: plan.skipped, suggestions: plan.suggestions });
  BD.review = plan.actions.length ? { actions: plan.actions } : (plan.question ? BD.review : null);
  BD.phase = 'idle'; bdSaveTurns(); bdPaint();
}
function bdSave() {
  if (!BD.review) return;
  const saved = []; const undo = []; let remind = false;
  for (const a of asst.selected(BD.review.actions)) {
    if (bdViewer().role === 'child' && !asst.childMay(a, bdViewer().id)) continue;
    if (asst.needsConfirm(a) && !confirm(bdConfirmText(a))) continue;
    const [main, sub] = bdLines(a); const ids = bdApply(a);
    undo.push(...ids); if (a.kind === 'event' && (a.remind || a.patch?.remind)) remind = true;
    saved.push({ kind: a.kind, text: `${main} · ${sub}`, note: `${a.op} ${a.kind} "${main}"${ids[0] ? ` id ${ids[0][1]}` : a.id ? ` id ${a.id}` : ''}${a.date ? ` on ${a.date}` : ''}${a.start ? ` at ${a.start}` : ''}` });
  }
  BD.review = null;
  BD.turns.push({ role: 'assistant', text: saved.length ? `Saved ${saved.length} ${saved.length === 1 ? 'thing' : 'things'}.` : 'Okay, nothing was saved.', saved, undo });
  bdSaveTurns(); bdPaint();
  if (remind) enablePush(true);
}
const bdStopStream = () => { BD.stream?.getTracks().forEach((t) => t.stop()); BD.stream = null; clearInterval(BD.timer); try { BD.wake?.release(); } catch {} BD.wake = null; };
async function bdRecStart() {
  if (BD.phase !== 'idle') return;
  if (session?.mode !== 'cloud' || !session.vaultId) return bdFail('sync');
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { BD.hold = null; return bdFail('nomic'); }
  BD.phase = 'recording'; BD.err = ''; BD.micHelp = false; BD.armed = false; BD.locked = false; BD.drop = false; BD.wantStop = false; BD.t0 = Date.now(); BD.chunks = []; bdPaint();
  try { BD.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { BD.phase = 'idle'; BD.hold = null; if (e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError')) return bdFail('nomic'); BD.micHelp = true; return bdPaint(); }
  if (BD.phase !== 'recording') return bdStopStream();
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  let rec; try { rec = new MediaRecorder(BD.stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 }); } catch { bdStopStream(); return bdFail('nomic'); }
  BD.rec = rec; BD.t0 = Date.now();
  rec.ondataavailable = (e) => { if (e.data && e.data.size) BD.chunks.push(e.data); };
  rec.onstop = () => { const drop = BD.drop; const chunks = BD.chunks; bdStopStream(); BD.rec = null; BD.chunks = []; BD.phase = 'idle'; if (drop) return bdPaint(); const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }); if (blob.size < 1024) return bdFail('unclear'); bdAsk({ audio: blob }); };
  rec.start(1000);
  try { BD.wake = await navigator.wakeLock?.request('screen'); } catch { BD.wake = null; }   // keeps the screen on while recording
  clearInterval(BD.timer);
  BD.timer = setInterval(() => { const s = (Date.now() - BD.t0) / 1000; const c = app.querySelector('.bd-count'); if (c) c.textContent = asst.counter(s); if (s >= asst.MAX_RECORD_SEC) bdRecStop(false); }, 250);
  if (BD.wantStop) bdRecStop(BD.drop);
}
function bdRecStop(drop) {
  BD.drop = !!drop; BD.hold = null;
  if (BD.rec && BD.rec.state !== 'inactive') BD.rec.stop();
  else if (BD.phase === 'recording') { if (BD.stream) { bdStopStream(); BD.phase = 'idle'; bdPaint(); } else { BD.wantStop = true; if (drop) { BD.phase = 'idle'; bdPaint(); } } }
}
// Hold to talk: press and hold the microphone, release to send, slide left to cancel. A quick tap
// keeps recording until the next tap (for a mouse, a keyboard or anyone who can't hold).
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('[data-bd-mic]'); if (!b || b.disabled) return;
  if (BD.phase === 'recording') { e.preventDefault(); bdRecStop(false); return; }   // a second press always sends (also when a release got lost)
  e.preventDefault(); BD.hold = { x: e.clientX, t: Date.now() }; bdRecStart();
});
document.addEventListener('pointermove', (e) => { if (!BD.hold || BD.phase !== 'recording' || BD.locked) return; const armed = e.clientX - BD.hold.x < -70; if (armed !== BD.armed) { BD.armed = armed; app.querySelector('.bd-recbar')?.classList.toggle('armed', armed); } });
const bdRelease = () => {
  if (!BD.hold) return; const quick = Date.now() - BD.hold.t < 350; const armed = BD.armed; BD.hold = null;
  if (BD.phase !== 'recording') return;
  if (armed) return bdRecStop(true);
  if (quick) { BD.locked = true; return bdPaint(); }
  bdRecStop(false);
};
document.addEventListener('pointerup', bdRelease);
document.addEventListener('pointercancel', bdRelease);
document.addEventListener('keydown', (e) => {
  if (e.target.id === 'bd-text' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.form?.requestSubmit(); return; }
  const b = e.target.closest?.('[data-bd-mic]'); if (!b || (e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
  e.preventDefault(); if (BD.phase === 'recording') bdRecStop(false); else { BD.hold = null; bdRecStart().then(() => { if (BD.phase === 'recording') { BD.locked = true; bdPaint(); } }); BD.locked = true; }
});
document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('[data-bd-mic]')) e.preventDefault(); });
document.addEventListener('input', (e) => { if (e.target.id === 'bd-text') { bdSetDraft(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px'; } });
document.addEventListener('submit', (e) => {
  if (!e.target.matches?.('[data-bd-form]')) return; e.preventDefault();
  const v = String(e.target.querySelector('#bd-text')?.value || '').trim(); if (!v || BD.phase !== 'idle') return;
  const ta = e.target.querySelector('#bd-text'); ta.value = ''; ta.defaultValue = ''; bdSetDraft(''); bdAsk({ text: v.slice(0, 8000) });
});
// A picture for Brain Dump: pick what it is for, then it is sent once to be read. Nothing is saved until the review.
function bdPhotoPopup(html, onSubmit) {
  const d = sheet(html, onSubmit);
  d.classList.add('bd-photo-popup');
  d.setAttribute('aria-label', d.querySelector('h2').textContent);
  return d;
}
function bdPhotoSourceSheet() {
  if (bdViewer().role === 'child') return;
  const d = bdPhotoPopup(`<h2>Add a picture</h2>
    <div class="bd-photo-choices"><button type="button" class="btn bd-photo-choice" data-bd-photo-source="bd-camera">${icon('camera', 22)} Take picture</button><button type="button" class="btn bd-photo-choice" data-bd-photo-source="bd-photo">Choose picture</button></div>
    <input type="file" id="bd-camera" accept="image/*" capture="environment" hidden><input type="file" id="bd-photo" accept="image/*" hidden>
    <div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button></div>`, () => {});
  d.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-bd-photo-source]'); if (!b) return;
    // A modal makes controls outside it inert. Open its own input synchronously
    // while the tap still grants permission to open the device's picture picker.
    d.querySelector('#' + b.dataset.bdPhotoSource)?.click();
  });
}
function bdPhotoSheet(file) {
  const err = bphoto.scanFileError(file); if (err) { toast(err); return; }
  const url = URL.createObjectURL(file);
  const d = bdPhotoPopup(`<h2>What is this picture for?</h2>
    <img class="bd-photo-preview" src="${url}" alt="The picture you chose">
    <div class="bd-photo-choices">${bphoto.PURPOSES.map((p) => `<button class="btn bd-photo-choice" value="${p.key}"><b>${esc(p.label)}</b><small>${esc(p.hint)}</small></button>`).join('')}</div>
    <p class="small muted" style="margin:0">The picture is sent to OpenAI’s AI models, through Lovable’s AI service, only to read it. Home Base does not keep the picture. You review everything before it is saved.</p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>Cancel</button></div>`,
    (f, action) => {
      if (!bphoto.purposeOf(action)) return;
      const typed = String(BD.draft || '').trim().slice(0, 8000);
      bphoto.prepareScan(file).then((image) => { if (typed) bdSetDraft(''); bdAsk({ image, purpose: action, text: bphoto.askText(action, typed) }); }).catch((e) => toast(e.message || 'That picture could not be used.'));
    });
  d?.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
}
document.addEventListener('change', (e) => {
  const mealSlot = e.target.dataset?.mealVisible;
  if (mealSlot) { const hidden = hiddenSlots(); if (e.target.checked) hidden.delete(mealSlot); else hidden.add(mealSlot); setHiddenSlots(hidden); rerender(); return; }
  if (e.target.id === 'bd-photo' || e.target.id === 'bd-camera') { const file = e.target.files?.[0]; e.target.value = ''; if (file && bdViewer().role !== 'child') { e.target.closest('dialog')?.close(); bdPhotoSheet(file); } return; }
  const i = e.target.dataset?.bdTick; if (i === undefined || !BD.review) return;
  const a = BD.review.actions[Number(i)]; if (!a) return; a.on = e.target.checked;
  const n = asst.selected(BD.review.actions).length; const l = app.querySelector('[data-bd-savelabel]'); if (l) l.textContent = asst.saveLabel(n);
  const s = app.querySelector('[data-bd="save"]'); if (s) s.disabled = !n;
});
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-bd]'); if (!b || b.disabled) return; const k = b.dataset.bd;
  if (k === 'photo') { if (BD.phase === 'idle') bdPhotoSourceSheet(); return; }
  if (k === 'agree') { try { localStorage.setItem(BD_CONSENT_KEY, String(Date.now())); } catch {} bdPaint(); }
  else if (k === 'save') bdSave();
  else if (k === 'review-close') { BD.review = null; BD.turns.push({ role: 'assistant', text: 'Okay, nothing was saved.' }); bdSaveTurns(); bdPaint(); }
  else if (k === 'rec-cancel') bdRecStop(true);
  else if (k === 'help-close') { BD.micHelp = false; bdPaint(); }
  else if (k === 'clear') { BD.turns = []; BD.review = null; BD.err = ''; bdSaveTurns(); bdPaint(); }
  else if (k === 'undo') { const x = BD.turns[Number(b.dataset.i)]; if (x && x.undo) { for (const [c, id] of x.undo) store.remove(c, id); x.undone = true; bdSaveTurns(); bdPaint(); } }
  else if (k === 'withdraw') { if (!confirm('Withdraw your permission for Brain Dump? The conversation saved on this device is deleted, and nothing more is sent until you agree again.')) return; try { localStorage.removeItem(BD_CONSENT_KEY); localStorage.removeItem(BD_CHAT_KEY); localStorage.removeItem(BD_DRAFT_KEY); } catch {} BD.turns = []; BD.review = null; bdSetDraft(''); toast('Permission withdrawn'); rerender(); }
});
// Leaving the page never keeps the microphone on.
window.addEventListener('hashchange', () => { if (BD.phase === 'recording' && route() !== 'brain') bdRecStop(true); });

// ---------------------------------------------------------------- closed-app reminders (web push)
// Turns notifications on for this device; an event always saves whether or not this succeeds.
async function enablePush(quiet) {
  const r = await push.enable(session, swReg); ui.pushOn=r==='on';
  const msg = { on: 'Reminders will arrive on this device, even when Home Base is closed', denied: 'Notifications are off for this site, so reminders show only inside Home Base', homescreen: 'On iPhone, add Home Base to your Home Screen to get reminders', unsupported: 'This browser can’t show notifications; reminders show inside Home Base', failed: session?.mode === 'cloud' ? 'Notifications couldn’t be turned on right now' : 'Reminders with the app closed need family sync' }[r];
  if (!quiet || r !== 'on') toast(msg);
  pushSyncSoon(); rerenderIf('settings'); return r;
}
let pushT = 0;
function pushSyncSoon() {
  if (session?.mode !== 'cloud' || bdViewer().role === 'child') return;
  clearTimeout(pushT);
  pushT = setTimeout(() => {
    if (!store || ui.locked) return; const now = Date.now();
    const occ = occurrences(store.list('events'), addDays(today(), -1), addDays(today(), 49));
    const rows = asst.reminderRows(x15.dueReminders(occ, now - 20 * 60e3, now + 35 * 864e5), (r) => `${fmtDate(r.on, { weekday: 'short', month: 'short', day: 'numeric' })}${r.start ? ' at ' + clock(fmtTime(r.start)) : ''}`);
    const personal = hh.extraReminders(store.doc,today(),30,{now,morning:bdViewer().role==='child'?{}:morningPrefs(),pantry:bdViewer().role==='child'?{}:pantryPref(),summary:morningText,choreOccurs:(c,day)=>choreOnDay(c,day),choreDone:(c,day)=>choreFullyDone(c,day)});
    push.syncReminders(session, rows, personal).then(ok=>{if(ok)ui.remindersUntil=addDays(today(),30);});
  }, 1500);
}
// ---------------------------------------------------------------- actions
const actions = {
  'fun-view': (el) => { const st = funState(); st.view = el.dataset.v === 'saved' ? 'saved' : 'all'; saveFun(); rerender(); },
  'holiday-section': (el) => { (ui.holidaySections ||= {})[el.dataset.id] = el.dataset.v; rerender(); },
  'new-event': (el) => eventSheet(null, el.dataset.day),
  'edit-event': (el) => { const ev = store.get('events', el.dataset.id); if (ev) eventSheet(ev, el.dataset.on); },
  'new-chore': () => choreSheet(null),
  'chore-open': (el) => { const o = (ui.choreOpen ||= new Set()); o.has(el.dataset.id) ? o.delete(el.dataset.id) : o.add(el.dataset.id); rerender(); },
  'todo-schedule': (el) => scheduleSheet('todos', store.get('todos', el.dataset.id)),
  'item-schedule': (el) => scheduleSheet('grocery', store.get('grocery', el.dataset.id)),
  'edit-chore': (el) => choreSheet(store.get('chores', el.dataset.id)),
  'toggle-chore': (el) => {
    const { id, day } = el.dataset; const personId = el.dataset.person || '';
    if (el.dataset.from === 'home') { (ui.hcPinned ||= new Set()).add(id); ui.hcPop = choreDone(id, day, personId) ? null : { id, at: Date.now() }; }
    const c = store.get('chores', id); const done = choreDone(id, day, personId);
    if (choreview.stepsOf(c).length) { const ds = doneSteps(day); choreview.stepsOf(c).forEach((_, i) => { const key = choreview.stepKey(c, personId, i); if (done) ds.delete(key); else ds.add(key); }); saveSteps(day, ds); }
    if (done) store.remove('starLog', done.id);
    else { const n = markChoreDone(c, day, personId); if (n) toast(`⭐ +${n} for ${member(personId || c.kidId)?.name || ''}!`); }
  },
  'banner-close': (el) => { ui.banners = (ui.banners || []).filter((b) => b.tag !== el.dataset.tag); rerender(); },
  'notify-ask': () => enablePush(false),
  'notify-test': () => notify('Home Base', 'Reminders are working on this device.', 'test-' + Date.now()),
  'can-make': () => canMakeSheet(),
  'new-leftover': () => leftoverSheet(null),
  'edit-leftover': (el) => { const l = store.get('leftovers', el.dataset.id); if (l) leftoverSheet(l); },
  'leftover-done': (el) => { const l = store.get('leftovers', el.dataset.id); if (l) { store.upsert('leftovers', { ...l, done: true, usedOn: today() }); toast('Marked as used'); } },
  'usual-add': (el) => { const u = store.get('usuals', el.dataset.id); if (!u) return; const n = addGrocery([u.name], '', u.list || 'grocery'); toast(n ? `Added ${u.name}` : 'Already on the list'); },
  'grocery-aisle': (el) => { const g = store.get('grocery', el.dataset.id); if (g) aisleSheet(g); },
  'grocery-item': (el) => { const g = store.get('grocery', el.dataset.id); if (g) groceryItemSheet(g); },
  organize: (el) => { organizeList(el.dataset.scope || 'grocery:grocery'); },
  'kid-exit': () => { ui.kidMode = null; ui.kidSkip = new Set(); location.hash = '#/home'; },
  'kid-skip': (el) => { const c = store.get('chores', el.dataset.id); (ui.kidSkip ||= new Set()).add(choreview.stepKey(c || {}, el.dataset.person || ui.kidMode || '', Number(el.dataset.step))); rerender(); },
  'kid-did': (el) => {
    const t = today(); const id = el.dataset.id; const step = Number(el.dataset.step); const personId = el.dataset.person || ui.kidMode || ''; const c = store.get('chores', id); if (!c) return;
    if (ui.kidSkip) ui.kidSkip.delete(choreview.stepKey(c, personId, step));
    if (step >= 0) { const ds = doneSteps(t); ds.add(choreview.stepKey(c, personId, step)); saveSteps(t, ds); if (!choreview.routineDone(c, ds, personId)) { rerender(); return; } }
    if (!choreDone(id, t, personId)) { const n = markChoreDone(c, t, personId); if (n) toast(`⭐ +${n}!`); } else rerender();
  },
  'sit-len': (el) => { ui.sitLen = el.dataset.v; rerender(); },
  'sit-make': async (el) => { el.disabled = true; const l = await sitCreate(ui.sitLen || 'tonight'); if (l) { toast('Link made'); sitShare(l); } else el.disabled = false; },
  'sit-send': (el) => { const l = store.get('sitter', el.dataset.id); if (l) sitShare(l); },
  'sit-preview': (el) => { const l = store.get('sitter', el.dataset.id); if (l) window.open(sitUrl(l), '_blank'); },
  'sit-off': async (el) => { const l = store.get('sitter', el.dataset.id); if (!l) return; el.disabled = true; await sitOff(l); toast('Link turned off'); },
  'sit-step': (el) => sitStepSheet(el.dataset.id ? store.get('sitter', el.dataset.id) : null),
  'sit-info': () => sitInfoSheet(),
  'sit-fill': () => {
    const have = new Set(sitSteps().map((s) => s.text)); let n = 0;
    const rows = []; for (const k of kids()) for (const c of choresFor(k.id, today())) rows.push({ c, kidName: k.name });
    for (const s of sit.fromRoutines(rows)) if (!have.has(s.text)) { store.upsert('sitter', { kind: 'step', ...s }); n++; }
    toast(n ? `Added ${n} from tonight's routines` : 'No evening routines with a time yet'); sitChanged();
  },
  'brain-dump': () => { location.hash = '#/brain'; },
  'chore-kid': (el) => { ui.choreKid = el.dataset.v || ''; rerender(); },
  'task-section': (el) => { ui.taskSection = el.dataset.v; rerender(); },
  'chore-filter-open': () => { ui.choreFiltersOpen = !ui.choreFiltersOpen; rerender(); },
  'chore-show-completed': (el) => { ui.choreShowCompleted = el.checked; rerender(); },
  'task-view': (el) => { ui.taskView = el.dataset.v; rerender(); },
  'chore-period': (el) => { ui.chorePeriod = el.dataset.v === 'week' ? 'week' : 'day'; rerender(); },
  'chore-move': (el) => { const n = Number(el.dataset.v) || 0; if (ui.chorePeriod === 'week') ui.choreWeek = addDays(ui.choreWeek || startOfWeek(today()), n * 7); else ui.choreDay = addDays(ui.choreDay || today(), n); rerender(); },
  'chore-today': () => { ui.choreDay = today(); ui.choreWeek = startOfWeek(today()); rerender(); },
  // A routine's steps can be ticked from the Routines list too (same rule as Kid mode: the last step earns the stars).
  'routine-step': (el) => {
    const t = today(); const id = el.dataset.id; const personId = el.dataset.person || ''; const c = store.get('chores', id); if (!c || choreDone(id, t, personId)) return;
    const key = choreview.stepKey(c, personId, Number(el.dataset.step));
    const ds = doneSteps(t); if (ds.has(key)) { ds.delete(key); saveSteps(t, ds); rerender(); return; }
    ds.add(key); saveSteps(t, ds);
    if (choreview.routineDone(c, ds, personId)) { const n = markChoreDone(c, t, personId); if (n) toast(`⭐ +${n}!`); } else rerender();
  },
  'tx-all': () => { ui.txAll = !ui.txAll; rerender(); },
  'chore-done': () => { ui.choreDoneOpen = !ui.choreDoneOpen; rerender(); },
  'grocery-done': (el) => { const l = el.dataset.list || 'grocery'; ui.groceryDoneOpen = { ...(ui.groceryDoneOpen || {}), [l]: !(ui.groceryDoneOpen && ui.groceryDoneOpen[l]) }; rerender(); },
  'copy-holiday': (el) => { const h = store.get('holidays', el.dataset.id); if (h) copyHolidaySheet(h); },
  'new-date': () => dateSheet(null),
  'edit-date': (el) => { const d = store.get('dates', el.dataset.id); if (d) dateSheet(d); },
  'new-budget': () => budgetSheet(null),
  'edit-budget': (el) => { const b = store.get('budgets', el.dataset.id); if (b) budgetSheet(b); },
  'new-spend': () => spendSheet(null),
  'edit-spend': (el) => { const e = store.get('spend', el.dataset.id); if (e) spendSheet(e); },
  // ---- fun
  'fun-open': (el) => { ui.funOpen = fun.funOpenNext(ui.funOpen, el.dataset.f); rerender(); },
  'fun-pick': (el) => {
    const s = funState(); const f = el.dataset.f, v = el.dataset.v;
    ui.funOpen = null;
    if (f === 'dist' && v === 'loc') { actions['fun-loc'](); return; }
    const { w } = funWeather(s);
    Object.assign(s, fun.funApply(s, f, v, funCtx(s, w)));
    if (f === 'when') { const nw = funWeather(s).w; if (s.indoor === 'any' && !(nw && nw.wet)) s.indoor = null; }
    saveFun(); rerender();
  },
  'fun-filter': () => { ui.funPanel = !ui.funPanel; ui.funOpen = null; rerender(); },
  'fun-surprise': () => { const l = (ui.funList || []).filter((p) => p.id !== ui.funSurprise); if (!l.length) { toast('No places to pick from yet'); return; } ui.funSurprise = l[Math.floor(Math.random() * l.length)].id; rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  'fun-saved': () => { const s = funState(); ui.funOpen = null; s.view = s.view === 'saved' ? 'all' : 'saved'; rerender(); },
  'fun-clear': () => { ui.funOpen = null; Object.assign(funState(), fun.funClear(funState())); saveFun(); rerender(); },
  'fun-r': (el) => { const s = funState(); s.r = Number(el.dataset.v); s.shown = 30; saveFun(); rerender(); },
  'fun-more': () => { const s = funState(); s.shown = (s.shown || 30) + 30; rerender(); },
  'fun-retry': () => { ui.funRes = null; rerender(); },
  'fun-loc': () => {
    const s = funState();
    if (s.useLoc) { s.useLoc = false; saveFun(); rerender(); return; }
    if (!navigator.geolocation) { toast('Location isn’t available on this device'); return; }
    toast('Finding you…');
    navigator.geolocation.getCurrentPosition((pos) => { ui.funLoc = { lat: Math.round(pos.coords.latitude * 1000) / 1000, lon: Math.round(pos.coords.longitude * 1000) / 1000 }; s.useLoc = true; saveFun(); rerender(); },
      () => { toast('Couldn’t get your location — using the zip code'); s.useLoc = false; saveFun(); rerender(); }, { maximumAge: 600000, timeout: 10000 });
  },
  'fun-fav': (el) => { const p = funPlaceById(el.dataset.id); if (!p) return; const sv = funSavedOf(p); store.upsert('funSaved', { ...(sv || {}), id: 'fun:' + p.id, place: funPlain(p), fav: !(sv && sv.fav) }); toast(sv && sv.fav ? 'Removed from saved' : '♥ Saved'); },
  'fun-been': (el) => { const p = funPlaceById(el.dataset.id); if (p) funBeenSheet(p); },
  'fun-cal': (el) => {
    const p = funPlaceById(el.dataset.id); if (!p) return;
    const s = funState();
    eventSheet(null, funDay(s), { title: p.name, start: '10:00', end: '12:00', who: ['family'], notes: [p.address, fun.mapsUrl(p)].filter(Boolean).join('\n') });
  },
  'new-holiday': () => holidaySheet(null),
  'edit-holiday': (el) => { const h = store.get('holidays', el.dataset.id); if (h) holidaySheet(h); },
  'zmanim-open': () => zmanimSheet(today()),
  'meal-guests': (el) => {
    const { day, slot } = el.dataset; const p = planFor(day, slot); if (!p) return;
    const k = el.dataset.k === 'kids' ? 'kids' : 'adults';
    store.upsert('mealPlan', hol.withCount(p, k, hol.stepGuests(hol.mealCounts(p)[k], Number(el.dataset.v))));
  },
  'hol-guest': (el) => { const h = store.get('holidays', el.dataset.id); if (!h) return; const k = el.dataset.k; store.upsert('holidays', { ...h, [k]: Math.max(0, Math.min(99, (Number(h[k]) || 0) + Number(el.dataset.v))) }); },
  'hol-add-meal': (el) => { const { id, day } = el.dataset; const n = hol.nextMealNo(store.list('mealPlan'), id, day); if (n < 0) { toast(`Up to ${hol.MAX_HOLIDAY_MEALS} meals a day`); return; } mealPickSheet(day, hol.holSlot(id, n)); },
  'new-reward': () => rewardSheet(null),
  'del-reward': (el) => { if (confirm('Delete this reward?')) store.remove('rewards', el.dataset.id); },
  'edit-reward': (el) => { const r = store.get('rewards', el.dataset.id); if (r) rewardSheet(r); },
  redeem: (el) => {
    const r = store.get('rewards', el.dataset.id); const k = member(el.dataset.kid);
    if (!r || !k) return;
    const have = starsOf(k.id);
    if (have < r.cost) { toast(`${k.name} has ${have} star${have === 1 ? '' : 's'} — needs ${r.cost - have} more for ${r.title}`); return; }
    redeemSheet(r, k);
  },
  'undo-redeem': (el) => { const e = store.get('starLog', el.dataset.id); if (!e) return; if (!confirm(`Undo “${e.note || 'Reward'}”? The ${-e.stars} stars go back.`)) return; store.remove('starLog', e.id); toast('Stars given back'); },
  'redeemed-open': () => { ui.redeemedOpen = !ui.redeemedOpen; rerender(); },
  'all-redeemed': () => { ui.allRedeemed = !ui.allRedeemed; rerender(); },
  'list-tab': (el) => {
    if (listLongPressed) { const v = listLongPressed; listLongPressed = false; if (v === el.dataset.v) { listMenuSheet(v); return; } }
    // tapping her list's tab again (or its ⋯) opens Rename / Delete
    if (el.dataset.custom && ui.listTab === el.dataset.v && route() === 'lists' && !el.classList.contains('list-row')) { listMenuSheet(el.dataset.v); return; }
    openListPage(el.dataset.v);
  },
  // On the Lists page, New list opens "Create a new list" right below the button; elsewhere it opens as a sheet.
  'coupon-used': (el) => deleteWithUndo('coupons', el.dataset.id),
  'lists-pdf': () => shareExport([...ui.listMulti || []]),
  'export-mode': () => {ui.exportMode=!ui.exportMode;if(!ui.exportMode)ui.listMulti=new Set();rerender();},
  'export-select': el => { const sel = ui.listMulti ||= new Set(); sel.has(el.dataset.id) ? sel.delete(el.dataset.id) : sel.add(el.dataset.id); rerender(); },
  'share-list': el => shareExport([el.dataset.id]),
  'save-template': el => saveTemplateSheet(el.dataset.id),
  'new-template': () => templateSheet(null),
  'edit-template': el => templateSheet(tpl.allTemplates(store.doc.templates).find(t => t.id === el.dataset.id)),
  'use-template': el => useTemplateSheet(el.dataset.id),
  'pantry-check': el => pantrySheet(el.dataset.id || 'tpl-pantry'),
  'new-list': () => {
    if (route() !== 'lists' || ui.listOpen) { newListSheet(); return; }
    if (!ui.newList && !clists.canAddList(store.list('lists'))) { toast(`You can have up to ${clists.MAX_CUSTOM_LISTS} of your own lists`); return; }
    ui.newList = !ui.newList; ui.newListStore = ''; ui.newListPicker = false; rerender(); if (ui.newList) document.getElementById('nl-name')?.focus();
  },
  'new-store-list': () => {
    if (!clists.canAddList(store.list('lists'))) { toast(`You can have up to ${clists.MAX_CUSTOM_LISTS} of your own lists. Open one to choose its store.`); ui.listOpen = false; rerender(); return; }
    ui.listOpen = false; ui.newList = true; ui.newListStore = ''; ui.newListPicker = false; rerender(); window.scrollTo(0, 0); document.getElementById('nl-name')?.focus();
  },
  'todo-done': () => { ui.todoDoneOpen = !ui.todoDoneOpen; rerender(); },
  // Start over: every search is waiting again, and the run stays on screen.
  'store-restart': (el) => {
    const integration = shopstores.storeOf(store.get('lists', el.dataset.list)?.store); if (!integration) return;
    const st = storeShoppingState(el.dataset.list, integration); if (!st.view.show) return;
    try { localStorage.setItem(storeRunKey(el.dataset.list, integration), JSON.stringify(walmart.newRun(st.fresh))); } catch {} rerender();
  },
  'lists-hub': () => { if (ui.listHist && history.state?.hbList) { history.back(); return; } ui.listOpen = false; rerender(); window.scrollTo(0, 0); },
  'meal-day': (el) => { const cur = ui.mealDay || null; ui.mealDay = cur === el.dataset.day ? null : el.dataset.day; rerender(); },
  'store-next': (el) => shopStoreNext(el.dataset.list),
  'store-stop': (el) => stopStoreRun(el.dataset.list),
  'list-more': (el) => listMenuSheet(el.dataset.id),
  'toggle-grocery': (el) => { const g = store.get('grocery', el.dataset.id); store.upsert('grocery', { ...g, done: !g.done }); },
  'del-grocery': (el) => store.remove('grocery', el.dataset.id),
  'clear-grocery': (el) => { const l = el.dataset.list || 'grocery'; for (const g of store.list('grocery').filter((x) => x.done && onList(x, l))) store.remove('grocery', g.id); },
  'wm-qty': (el) => { const g = store.get('grocery', el.dataset.id); if (!g) return; store.upsert('grocery', { ...g, qty: Math.max(1, Math.min(99, (g.qty || 1) + Number(el.dataset.v))) }); },
  'todo-who': (el) => { const key = el.dataset.list || 'main'; const d = todoDraft(key === 'main' ? '' : key); personPicker(d.who, (id) => { d.who = id; rerender(); }); },
  'todo-due': (el) => { try { el.showPicker(); } catch {} },
  'todo-due-clear': (el) => { const key = el.dataset.list || 'main'; todoDraft(key === 'main' ? '' : key).due = ''; rerender(); },
  'todo-edit': (el) => { const t = store.get('todos', el.dataset.id); if (t) todoSheet(t); },
  'toggle-todo': (el) => completeTodo(store.get('todos', el.dataset.id)),
  'del-todo': (el) => store.remove('todos', el.dataset.id),
  'cal-filter-open': () => { ui.calFiltersOpen = !ui.calFiltersOpen; rerender(); },
  'cal-type': (el) => { const k = el.dataset.v; if (ui.calTypes.has(k)) ui.calTypes.delete(k); else ui.calTypes.add(k); rerender(); },
  'cal-day-open': (el) => calendarDaySheet(el.dataset.day),
  'cal-view': (el) => { ui.calView = el.dataset.v; rerender(); },
  'cal-pick': (el) => { ui.calDate = el.dataset.day; rerender(); },
  'home-who': (el) => { ui.homeWho = el.dataset.v; rerender(); },
  'home-shortcut': (el) => { const k = el.dataset.v; if (k === 'grocery') { openListPage('grocery'); return; } if (k === 'rewards') ui.taskSection = 'rewards'; else if (k === 'chores') ui.taskSection = 'tasks'; location.hash = el.getAttribute('href'); },
  'home-open-list': () => { const k = shopList(); const wm = store.list('grocery').some((g) => !g.done && onList(g, k)); openListPage(wm ? k : 'grocery'); },
  'cal-move': (el) => { const n = Number(el.dataset.v); ui.calDate = ui.calView === 'month' ? addMonths(ui.calDate, n) : addDays(ui.calDate, n * (ui.calView === 'week' ? 7 : ui.calView === 'agenda' ? 14 : 1)); rerender(); },
  'cal-today': () => { ui.calDate = today(); rerender(); },
  'goto-day': (el) => { ui.calDate = el.dataset.day; ui.calView = 'day'; rerender(); },
  // Everyone ⇄ people: picking Everyone clears the people; picking a person clears Everyone; clearing the last person returns to Everyone.
  'toggle-member': (el) => { toggleWho(ui.calWho, el.dataset.id, members().map((m) => m.id)); rerender(); },
  // One person at a time (Esti, Dec 22): tap a name for that calendar, tap Everyone for the whole family.
  'cal-who': (el) => { const id = el.dataset.id; ui.calWho = new Set(id && id !== 'family' ? [id] : []); rerender(); },
  'who-open': () => { ui.calWhoOpen = !ui.calWhoOpen; rerender(); },
  'who-done': () => { ui.calWhoOpen = false; rerender(); },
  'meal-move': (el) => { ui.mealWeek = addDays(ui.mealWeek, Number(el.dataset.v)); rerender(); },
  'meal-this': () => { ui.mealWeek = startOfWeek(today()); rerender(); },
  'pick-meal': (el) => mealPickSheet(el.dataset.day, el.dataset.slot),
  'meal-idea': (el) => mealIdeaSheet(el.dataset.id),
  'meal-library': () => librarySheet(),
  'meal-tab': (el) => { ui.mealTab = el.dataset.v; ui.foodDumpOpen = false; ui.mealFiltersOpen = false; rerender(); },
  'food-dump': () => { ui.foodDumpOpen = !ui.foodDumpOpen; ui.mealFiltersOpen = false; rerender(); },
  'food-mode': (el) => { if (bdViewer().role === 'child') return; ui.foodDumpOpen = false; rerender(); foodDumpSheet(el.dataset.mode); },
  'inventory-edit': (el) => { if (bdViewer().role === 'child') return; inventorySheet(el.dataset.id); },
  'meal-filter-open': () => { ui.mealFiltersOpen = !ui.mealFiltersOpen; ui.foodDumpOpen = false; rerender(); },
  'meal-filter-close': () => { ui.mealFiltersOpen = false; rerender(); },
  'meal-filter-all': () => { setHiddenSlots(new Set()); ui.mealFiltersOpen = true; rerender(); },
  'recipe-to-grocery': (el) => { const m = store.get('meals', el.dataset.meal); if (m) addToListSheet(m.name, [{ title: m.name, items: ingOf([m]) }]); },
  'meal-to-grocery': (el) => {
    const { day, slot } = el.dataset; const p = planFor(day, slot); const ms = mealsOf(p); if (!ms.length) return;
    const title = `${slotLabel(slot, p)} · ${fmtDate(day, { weekday: 'short', month: 'short', day: 'numeric' })}`;
    addToListSheet(title, mealListGroups(ms));
  },
  // ➕ on one food: only that item's ingredients.
  'item-to-grocery': (el) => {
    const m = store.get('meals', el.dataset.meal); if (!m) return;
    const { day, slot } = el.dataset;
    addToListSheet(`${m.name} · ${slotLabel(slot, planFor(day, slot))} ${fmtDate(day, { weekday: 'short' })}`, [{ title: m.name, items: ingOf([m]) }]);
  },
  'food-to-grocery': (el) => addToListSheet(el.dataset.food, [{ title: el.dataset.food, items: [el.dataset.food] }]),
  'view-recipe': (el) => { const m = store.get('meals', el.dataset.id); if (m) recipeViewSheet(m); },
  'week-to-grocery': () => {
    const groups = []; const seen = new Set();
    for (let i = 0; i < 7; i++) { const day = addDays(ui.mealWeek, i); for (const { label, p } of plannedOn(day, true)) { const ms = mealsOf(p); if (!ms.length) continue; const items = ingOf(ms).filter((x) => !seen.has(x.toLowerCase())); items.forEach((x) => seen.add(x.toLowerCase())); if (items.length) groups.push({ title: `${DOW[dow(day)]} ${label}: ${ms.map((m) => m.name).join(', ')}`, items }); } }
    if (!groups.length) { toast('No planned meals with ingredients this week'); return; }
    addToListSheet(`Week of ${fmtDate(ui.mealWeek, { month: 'short', day: 'numeric' })}`, groups);
  },
  'meal-view': () => mealViewSheet(),
  'meal-more': () => { ui.mealMore = !ui.mealMore; rerender(); },
  'quick-add': () => { ui.quickAdd = !ui.quickAdd; rerender(); },
  'qa-brain': () => { ui.quickAdd = false; location.hash = '#/brain'; },
  'qa-go': (el) => quickAddGo(el.dataset.k),
  'nav-pill': (el) => {
    const k = el.dataset.v; const on = navBar().includes(k); const res = toggleNav(navBar(), k, !on);
    if (res.refused) { toast(NAV_HINT); return; }
    if (res.moved) toast(`${routeInfo(res.moved)[2]} moved to More`);
    localStorage.setItem(NAV_KEY, JSON.stringify(res.bar)); rerender();
  },
  'recipe-kind': el => { ui.recipeKind = el.dataset.kind; const body = el.closest('dialog')?.querySelector('#lib-body'); if (body) { el.closest('dialog').close(); librarySheet(); } else rerender(); },
  'kosher-tile': () => { ui.recipeKind = ''; const on = !kosher(); store.setFamily({ kosher: on }); ui.jewish.clear(); ui.holYear = null; toast(on ? 'Kosher / Jewish features on' : 'Kosher / Jewish features off'); rerender(); },
  'settings-home': () => { ui.settingsSection = ''; if (route() === 'settings') rerender(); else location.hash = '#/settings'; },
  'settings-section': (el) => { ui.settingsSection = el.dataset.v; rerender(); window.scrollTo(0, 0); },
  'set-scroll': (el) => { ui.settingsSection = el.dataset.v === 'set-people' ? 'people' : 'family'; rerender(); document.getElementById(el.dataset.v)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  'nav-locked': () => toast(NAV_HINT),
  'nav-reset': () => { localStorage.removeItem(NAV_KEY); rerender(); toast('Menu Bar reset'); },
  more: () => { location.hash = route() === 'more' ? '#/home' : '#/more'; },
  'home-more': () => { const on = localStorage.getItem(HOME_MORE_KEY) === '1'; try { localStorage.setItem(HOME_MORE_KEY, on ? '0' : '1'); } catch {} rerender(); },
  'simple-on': () => { setSimple(session?.parentId && member(session.parentId) ? session.parentId : 'family'); rerender(); window.scrollTo(0, 0); },
  'simple-off': () => { setSimple(''); rerender(); window.scrollTo(0, 0); },
  'simple-who': (el) => { setSimple(el.dataset.v || 'family'); rerender(); },
  'more-close': (el) => { ui.moreOpen = false; if (el.tagName === 'A') { location.hash = el.getAttribute('href'); } rerender(); },
  'money-tab': (el) => { ui.moneyTab = el.dataset.v; rerender(); },
  'money-refresh': () => loadMoney(true),
  'budget-app': (el) => { const k = el.dataset.k; if (k === 'ynab') { ui.settingsSection = 'connections'; if (route() !== 'settings') location.hash = '#/settings'; else rerender(); ba.setProvider(ynab.getToken() ? 'ynab' : ''); if (ynab.getToken()) { ynab.setMode('live'); loadMoney(); toast('Money now shows YNAB'); } document.getElementById('ynab')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; } budgetAppSheet(k); },
  'go-budget-apps': () => { ui.settingsSection = 'connections'; if (route() === 'settings') rerender(); else location.hash = '#/settings'; },
  'new-member': () => memberSheet(null),
  'edit-member': (el) => memberSheet(member(el.dataset.id)),
  'ynab-forget': () => { ynab.setToken(''); ynab.setMode('demo'); loadMoney(); rerender(); toast('Token removed from this device'); },
  'ynab-budgets': async (el) => {
    el.disabled = true; el.textContent = 'Loading budgets…';
    try {
      const bs = await ynab.listBudgets();
      const cur = ynab.getBudgetId();
      $('#ynab-budgets').innerHTML = bs.map((b) => `<button class="btn small ${cur === b.id ? 'primary' : ''}" data-act="ynab-pick" data-id="${b.id}" data-name="${esc(b.name)}">${esc(b.name)}</button>`).join('');
    } catch (e) { toast(e.message); el.disabled = false; el.textContent = 'Choose which budget…'; }
  },
  'ynab-pick': (el) => { ynab.setBudgetId(el.dataset.id); localStorage.setItem('homebase.ynab.budget.name', el.dataset.name); ynab.setMode('live'); loadMoney(); toast('Using ' + el.dataset.name); location.hash = '#/money'; },
  export: () => {
    const blob = new Blob([JSON.stringify(store.doc, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `home-base-backup-${today()}.json`; a.click();
  },
  'rm-sample': () => { if (!confirm('Remove the sample events, chores and rewards? Your own items stay.')) return; let n = 0; for (const c of ['events', 'chores', 'rewards', 'todos']) for (const it of store.list(c)) if (it.sample) { store.remove(c, it.id); n++; } toast(`Removed ${n} sample items`); },
  signout: () => lockDevice(),
  'change-pass': () => changePassSheet(),
};
// The Lists tab and the Lists shortcuts always open the page of all lists, never the last opened list.
document.addEventListener('click', (e) => { const a = e.target.closest?.('.tabbar a[href="#/lists"], .more-entry[href="#/lists"], .wh-tile[data-v="lists"]'); if (a && ui.listOpen) { if (ui.listHist && history.state?.hbList && route() === 'lists') { e.preventDefault(); history.back(); return; } ui.listOpen = false; if (route() === 'lists') rerender(); } }, true);
document.addEventListener('click', (e) => {
  if (!store) return;
  if (ui.funOpen && !e.target.closest('.fun-top')) { ui.funOpen = null; rerender(); }   // Fun filter panel: a tap outside closes it
  if (ui.funPanel && !e.target.closest('.fun-top') && !e.target.closest('dialog')) { ui.funPanel = false; rerender(); }   // the one Filter panel too
  if (ui.calWhoOpen && !e.target.closest('.who-wrap')) { ui.calWhoOpen = false; rerender(); }   // Calendar people popover: a tap outside closes it
  if (ui.mealMore && (!e.target.closest('.mt-more') || e.target.closest('.mt-menu [data-act]'))) { ui.mealMore = false; if (!e.target.closest('[data-act="meal-more"]')) rerender(); }   // Meals ⋯ menu: a tap outside, or on an item, closes it
  if (ui.foodDumpOpen && !e.target.closest('.food-dump-wrap')) { ui.foodDumpOpen = false; rerender(); }
  if (ui.mealFiltersOpen && !e.target.closest('.meal-filter-wrap')) { ui.mealFiltersOpen = false; rerender(); }
  const el = e.target.closest('[data-act]');
  if (!el || el.closest('dialog')) return;
  const a = el.dataset.act;
  if (el.tagName === 'INPUT' && el.type === 'file') return;
  if (el.tagName === 'SELECT') return;
  if (a === 'pick-meal' && e.target.closest('.hm-counts')) return; // holiday meal card: stepper taps (incl. gaps/labels) never open the meal sheet
  if (el.tagName === 'INPUT' && (a === 'ynab-demo' || a === 'nav-toggle' || a === 'kosher-toggle' || a === 'morning-toggle')) return;
  if (actions[a]) { if (el.tagName !== 'INPUT') e.preventDefault(); actions[a](el); }
});
// ---- Zmanim sheet (js/zmanim.js): tap the Shabbos card on Home → every zman for the day, ‹ › to step days.
function zmanimSheet(day) {
  const zip = store.doc.family.zip || '44118';
  const d = sheet(`<div class="zm-head"><button type="button" class="x zm-nav" data-zm="-1" aria-label="Previous day">${icon('chevron-left', 22)}</button>
      <div class="zm-title"><h2 id="zm-h" tabindex="-1">Zmanim</h2><span class="small muted" id="zm-sub"></span></div>
      <button type="button" class="x zm-nav" data-zm="1" aria-label="Next day">${icon('chevron', 22)}</button>
      <button class="x zm-close" value="cancel" formnovalidate aria-label="Close">${icon('x', 20)}</button></div>
    <div id="zm-body" aria-live="polite"><p class="muted">Loading zmanim…</p></div>
    <p class="small muted zm-foot" id="zm-loc"></p>`, () => false);
  d.classList.add('zm-sheet'); d.setAttribute('aria-labelledby', 'zm-h'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
  let cur = day; let seq = 0; let highlightTimer;
  d.addEventListener('close', () => clearTimeout(highlightTimer));
  const draw = async () => {
    clearTimeout(highlightTimer);
    const my = ++seq; const isToday = cur === today();
    d.querySelector('#zm-h').textContent = isToday ? 'Today’s zmanim' : 'Zmanim';
    d.querySelector('#zm-sub').textContent = fmtDate(cur, { weekday: 'long', month: 'short', day: 'numeric' });
    d.querySelector('#zm-body').innerHTML = '<p class="muted">Loading zmanim…</p>';
    let z; try { z = await hebcal.zmanimDay(cur, zip); } catch { z = null; }
    if (my !== seq || !d.isConnected) return;
    if (!z) { d.querySelector('#zm-body').innerHTML = '<p class="muted">Couldn’t load zmanim right now.</p>'; return; }
    if (z.heb) d.querySelector('#zm-sub').textContent = `${fmtDate(cur, { weekday: 'long', month: 'short', day: 'numeric' })} · ${z.heb.en}`;
    const rows = zm.buildZmanim(z.times, z.items, cur);
    const renderRows = () => {
    if (my !== seq || !d.isConnected) return;
    const now = Date.now(); const nx = isToday ? zm.nextIndex(rows, now) : -1;
    const row = (r) => { const i = rows.indexOf(r); return `<li class="zm-row ${zm.isUpcoming(r, now) ? 'upcoming' : 'passed'} ${i === nx ? 'next' : ''} ${r.special ? 'special' : ''}" ${i === nx ? 'aria-current="time"' : ''}>
        <span class="t"><b>${esc(r.label)}</b>${r.sub || i === nx ? `<span>${i === nx ? '<span class="zm-next">Next</span> ' : ''}${esc(r.sub)}</span>` : ''}</span><span class="zm-time">${esc(r.time)}</span></li>`; };
    d.querySelector('#zm-body').innerHTML = rows.length ? zm.grouped(rows).map((gr) => `<h3 class="zm-group">${esc(gr.title)}</h3><ul class="zm-list">${gr.rows.map(row).join('')}</ul>`).join('')
      : '<p class="muted">No zmanim for this day.</p>';
    const nextAt = Math.min(...rows.filter((r) => zm.isUpcoming(r, now)).map((r) => Date.parse(r.at)));
    if (Number.isFinite(nextAt)) highlightTimer = setTimeout(renderRows, Math.min(nextAt - now + 1, 2147483647));
    };
    renderRows();
    d.querySelector('#zm-loc').textContent = z.location ? `${z.location} · from Hebcal` : 'From Hebcal';
  };
  d.querySelectorAll('[data-zm]').forEach((b) => b.addEventListener('click', () => { cur = zm.shiftDay(cur, Number(b.dataset.zm)); draw(); }));
  draw();
  d.querySelector('#zm-h').focus();
  return d;
}
// ---- New build check: an app left open picks up a newly published version the next time it comes to the foreground
// (or within 10 minutes), when nothing is being typed and no sheet is open. site/version.json is bumped per publish.
const APP_BUILD = '2026-12-29-definition-1';
async function checkBuild() {
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
    const { build } = await r.json(); if (!build || build === APP_BUILD) return;
    const busy = document.querySelector('dialog[open]') || [...document.querySelectorAll('main input[type=text], main input[type=search], main textarea')].some((i) => i.value !== i.defaultValue);
    if (!busy) location.reload();
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkBuild(); });
setInterval(() => { if (document.visibilityState === 'visible') checkBuild(); }, 10 * 60e3);
// ---- Tappable Home cards (js/cardnav.js): tap/Enter/Space anywhere on a card opens its page; its own buttons,
// checkboxes and links keep their own action. Press = .pressing (scale + blush ring), release = .popping, then go.
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let cardGoing = false;
function scrollToId(id) {
  if (!id) return;
  const go = () => { const el = document.getElementById(id); if (el) el.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }); };
  setTimeout(go, 60);
}
function openCard(card) {
  const c = cardTarget(card.dataset.go); if (!c || cardGoing) return;
  cardGoing = true;
  card.classList.remove('pressing'); card.classList.add('popping');
  setTimeout(() => card.classList.remove('popping'), 260); // a sheet card stays on screen, so let it settle
  setTimeout(() => {
    cardGoing = false;
    if (c.sheet === 'zmanim') { zmanimSheet(today()); return; }
    if (c.sheet === 'plan') { planSheet(); return; }
    if (c.act && actions[c.act]) actions[c.act]({ dataset: { v: c.v } });
    else if (route() !== c.route) { if (c.route === 'settings') ui.settingsSection = c.scroll === 'set-dates' ? 'people' : ''; if (c.route === 'meals') ui.mealTab = hearth.mealTabForCard(card.dataset.go); location.hash = '#/' + c.route; }
    else { if (c.route === 'meals') ui.mealTab = hearth.mealTabForCard(card.dataset.go); if (c.route === 'settings' && c.scroll === 'set-dates') ui.settingsSection = 'people'; rerender(); }
    scrollToId(c.scroll);
  }, reducedMotion() ? NAV_DELAY_REDUCED_MS : NAV_DELAY_MS);
}
const cardOf = (e) => { const card = e.target.closest?.('[data-go]'); return card && !card.closest('dialog') && !isInnerControl(e.target, card) ? card : null; };
let press = null; // the card under a press, so a re-draw mid-tap (a sync landing) doesn't swallow the tap
document.addEventListener('pointerdown', (e) => {
  press = null;
  if (!store || (e.button != null && e.button > 0)) return;
  const card = cardOf(e); if (!card) return;
  card.classList.add('pressing'); press = { el: card, go: card.dataset.go, x: e.clientX, y: e.clientY, t: Date.now() };
});
const unpress = () => document.querySelectorAll('.card.pressing').forEach((c) => c.classList.remove('pressing'));
let pointerOpened = 0;
document.addEventListener('pointerup', (e) => {
  const pr = press; press = null; setTimeout(unpress, 0);
  if (!pr || Date.now() - pr.t > 700 || Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > 12 || document.querySelector('dialog[open]')) return;
  // A tap opens the card on release, so a re-draw mid-tap (a sync landing) can't swallow it; the click that follows is ignored.
  const card = pr.el.isConnected ? pr.el : document.querySelector(`[data-go="${CSS.escape(pr.go)}"]`); const hit = document.elementFromPoint(e.clientX, e.clientY);
  if (card && hit && card.contains(hit) && !isInnerControl(hit, card)) { pointerOpened = Date.now(); openCard(card); }
});
document.addEventListener('pointercancel', unpress);
document.addEventListener('scroll', unpress, { passive: true });
document.addEventListener('click', (e) => {
  if (!store) return;
  // The "Edit →" link on Birthdays & dates (and any link with data-scroll) brings its section into view.
  const sl = e.target.closest?.('a[data-scroll]'); if (sl) { if (sl.dataset.scroll === 'set-dates') { ui.settingsSection = 'people'; if (route() === 'settings') rerender(); } scrollToId(sl.dataset.scroll); return; }
  const card = cardOf(e); if (!card) return;
  if (Date.now() - pointerOpened < 800) { e.preventDefault(); return; } // already opened on pointerup
  const sel = typeof getSelection === 'function' ? getSelection() : null; // selecting text inside the card, not tapping
  if (sel && !sel.isCollapsed && sel.anchorNode && card.contains(sel.anchorNode) && String(sel).trim()) return;
  e.preventDefault(); openCard(card);
});
document.addEventListener('keydown', (e) => {
  if (store && e.key === 'Escape' && ui.quickAdd && !document.querySelector('dialog[open]')) { ui.quickAdd = false; rerender(); document.querySelector('.qa-fab')?.focus(); return; }
  if (store && e.key === 'Escape' && ui.funOpen && !document.querySelector('dialog[open]')) { const k = ui.funOpen; ui.funOpen = null; rerender(); document.getElementById('fun-chip-' + k)?.focus(); return; }
  if (!store || !isActivateKey(e.key)) return;
  const card = e.target.closest?.('[data-go]');
  if (!card || card !== e.target || card.closest('dialog')) return;
  e.preventDefault(); card.classList.add('pressing'); requestAnimationFrame(() => openCard(card));
});
document.addEventListener('change', async (e) => {
  if (!store) return;
  const el = e.target; const a = el.dataset?.act;
  if (a === 'photo-icons') { if (!photos.canManagePhotos(photoViewer())) { el.checked = photos.photosEnabled(store.doc.family); toast('Parents manage photo icons.'); return; } store.setFamily({ photoIcons: el.checked }); toast(el.checked ? 'Photo icons on' : 'Photo icons off'); rerender(); }
  if (a === 'todo-due') { const key = el.dataset.list || 'main'; todoDraft(key === 'main' ? '' : key).due = el.value; rerender(); }
  if (a === 'morning-toggle') { setMorningPrefs({ on: el.checked, last: el.checked && x15.morningDue(new Date(), morningPrefs().time || '07:30', '') ? today() : morningPrefs().last }); toast(el.checked ? 'Morning summary on' : 'Morning summary off'); if (el.checked) enablePush(true); }
  if (el.id === 'morning-time') { setMorningPrefs({ time: el.value }); toast('Saved'); }
  if (a === 'kosher-toggle') { ui.recipeKind = ''; store.setFamily({ kosher: el.checked }); ui.jewish.clear(); toast(el.checked ? 'Kosher / Jewish features on' : 'Kosher / Jewish features off'); rerender(); }
  if (a === 'set-simple') { setSimple(el.value); toast(el.value ? 'Simple view is on for Home' : 'Simple view is off'); rerender(); }
  if (a === 'set-me') { session.parentId = el.value; setSession(session); rerender(); }
  if (a === 'ynab-demo') { ynab.setMode(el.checked ? 'demo' : 'live'); loadMoney(); }
  if (a === 'meal-guests-set') { const p = planFor(el.dataset.day, el.dataset.slot); const count = hol.parseGuests(el.value); el.value = String(count ?? 0); if (p) store.upsert('mealPlan', hol.withCount(p, el.dataset.k === 'kids' ? 'kids' : 'adults', count)); return; }
  if (a === 'nav-toggle') {
    const k = el.value; const res = toggleNav(navBar(), k, el.checked);
    if (res.refused) { el.checked = true; toast(NAV_HINT); return; }
    if (res.moved) toast(`${routeInfo(res.moved)[2]} moved to More`);
    localStorage.setItem(NAV_KEY, JSON.stringify(res.bar));
    rerender();
  }
  if (a === 'import') {
    const file = el.files[0]; if (!file) return;
    try { const doc = JSON.parse(await file.text()); if (!doc.members) throw new Error(); if (!confirm('Restore this backup? It merges into what is here now.')) return; const { mergeDocs } = await import('./store.js'); store.doc = mergeDocs(store.doc, doc); store.changed(); toast('Backup restored'); }
    catch { toast('That file isn’t a Home Base backup'); }
  }
});
document.addEventListener('input', (e) => { const el = e.target; if (el.classList?.contains('t-new')) todoDraft(el.dataset.list || '').text = el.value; });
document.addEventListener('submit', async (e) => {
  if (!store) return;
  const form = e.target; const kind = form.dataset?.form; if (!kind) return;
  e.preventDefault();
  if (kind === 'new-list') {
    const fd = new FormData(form); const r = clists.makeList(fd.get('name'), store.list('lists'), uid());
    if (r.error) { toast(r.error); return; }
    ui.newList = false; ui.newListStore = ''; ui.newListPicker = false; ui.listTab = r.list.id; ui.listOpen = true; localStorage.setItem('homebase.listTab', r.list.id);
    store.upsert('lists', shopstores.withStore(r.list, fd.get('store')));
    rerender(); window.scrollTo(0, 0); toast(`Made “${r.list.name}”`);
    setTimeout(() => document.getElementById(`g-new-${r.list.id}`)?.focus(), 80);
    return;
  }
  if (kind === 'grocery') { const l = form.dataset.list || 'grocery'; const sel = l === 'grocery' ? '#g-new' : `#g-new-${CSS.escape(l)}`; const i = $(sel); const v = i.value; i.value = ''; const n = addGrocery(v.split(/,(?![^(]*\))/), '', l); if (!n && v.trim()) toast('Already on the list'); $(sel)?.focus(); }
  if (kind === 'todo') {
    const list = form.dataset.list || ''; const key = list || 'main';
    const v = form.querySelector('.t-new').value.trim(); if (!v) return;
    const d = todoDraft(list);
    const item = { title: v, who: d.who, done: false }; if (list) item.listId = list;
    ui.todoDraft[key] = { who: '', due: '', text: '' };
    // Only a date picked with the calendar icon schedules; the typed words are kept exactly as written.
    if (d.due) { store.upsert('chores', backlog.choreFrom({ title: v, who: d.who }, { date: d.due }, today(), isKid(d.who))); toast(`Added to Chores · ${fmtTodoDate(d.due)}`); }
    else store.upsert('todos', item);
    document.getElementById('t-new-' + key)?.focus();
  }
  if (kind === 'meal-slots') {
    const f = new FormData(form); let n = 0;
    for (const id of CUSTOM_IDS) {
      const name = String(f.get(id) || '').trim().slice(0, 30); const cur = store.get('mealSlots', id);
      if ((cur?.name || '') === name) continue;
      store.upsert('mealSlots', { id, name, lastName: name || cur?.name || cur?.lastName || '' }); n++;
    }
    toast(n ? 'Meals saved' : 'No changes');
  }
  if (kind === 'family') { const f = new FormData(form); const zip = String(f.get('zip') ?? store.doc.family.zip ?? '44118').trim() || '44118'; const zipChanged = zip !== store.doc.family.zip; store.setFamily({ name: String(f.get('name')).trim() || 'Our Family', zip, hideJewish: false }); ui.jewish.clear(); if (zipChanged) loadShabbos(); toast('Saved'); }
  if (kind === 'ynab') {
    const t = String(new FormData(form).get('token') || '').trim();
    if (!t) { toast('Paste your token first'); return; }
    const btn = form.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Checking…';
    try {
      const bs = await ynab.listBudgets(t);
      ynab.setToken(t); ynab.setMode('live'); ba.setProvider('ynab');
      const pick = bs.sort((a, b) => (a.last < b.last ? 1 : -1))[0];
      if (pick) { ynab.setBudgetId(pick.id); localStorage.setItem('homebase.ynab.budget.name', pick.name); }
      toast(`Connected to YNAB${pick ? ' · ' + pick.name : ''}`);
      await loadMoney(); location.hash = '#/money';
    } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = 'Save & connect'; }
  }
});

if (sit.parseLink(location.hash) || location.hash.startsWith('#/s/')) renderSitterView(); else boot();
