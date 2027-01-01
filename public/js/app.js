import { _t, GO, LANG, LANGS, RTL, cleanLang, savedLang, saveLang, viewLang, keepTab, takeTab, shown, dateText, hebDate, hebMonth, jewishName, learnHebrew } from './i18n.js';
import { Store, LocalAdapter, CloudAdapter, deriveVault, getSession, setSession, uid, emptyDoc, changePasscode, PasscodeChangedError, sameFamily, mergeDocs, BACKUP_KEY } from './store.js';
import { $, $$, esc, iso, parse, today, addDays, addMonths, daysBetween, setJewishNames, dow, startOfWeek, startOfMonth, DOW, DOW_LONG, MONTHS, fmtDate, fmtTodoDate, fmtTime, toMin, occurrences, occursOn, toast, money, monthlyOptions, recurLabel, nthOfMonth } from './util.js';
import { detectTime, stripTime } from './timeparse.js';
import * as walmart from './walmart.js';
import * as hebcal from './hebcal.js';
import * as ynab from './ynab.js';
import * as ba from './budgetapps.js';
import { seedDoc, guessAisle, AISLES, COLORS, LEGACY_COLORS } from './seed.js';
import { STD_SLOTS, CUSTOM_IDS, LEGACY_LABELS, daySlots, customSlots, isHolidaySlot, planIdsOf, foodsOf, migrateLegacyPlans, mealListGroups, mealIngredients, missingFor, isUnscheduledMeal, combineMealPlans, plannedMealLines } from './meals.js';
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
import * as rout from './routines.js';
import * as bd from './braindump.js';
import * as asst from './assistant.js';
import * as push from './push.js';
import * as access from './access.js';
import * as badges from './badges.js';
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
const FAMILY = { id: 'family', name: _t('Everyone'), color: 'var(--family)', emoji: '🏡' };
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
  if (!ids.length || ids.includes('family')) return _t('Everyone');
  return ids.map((i) => member(i)?.name).filter(Boolean).join(', ');
}
// Calendar filter: Everyone (show all) or one or more people (their events + whole-family ones).
const visibleEvents = () => store.list('events').filter((e) => eventShown(e, ui.calWho));
// Settings → Meals → "Kosher / Jewish features". Missing = on (every family set up before v1.3 had it);
// new families start with it off. Off hides meat/dairy/pareve, Shabbos times, Jewish holidays, Hebrew dates.
const kosher = () => store?.doc?.family?.kosher !== false;
const me = () => member(session?.parentId) || members().find((m) => m.role === 'parent');
// The family's language lives with the family (synced). This device keeps a copy so the page opens in it; when the
// family's choice differs, the page reloads once in the right language (never while something is being edited).
function followLang() {
  if (!store?.doc?.family || ui.langSaving) return false; const want = cleanLang(store.doc.family.lang); if (want === savedLang()) return false;
  if (document.querySelector('dialog[open]') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return false;
  saveLang(want); if (savedLang() !== want) return false;
  location.reload(); return true;
}
// Settings → Language: the choice is saved here and sent to the family before the page reloads.
async function changeLang(v) {
  ui.langSaving = true; store.setFamily({ lang: cleanLang(v) });
  try {
    await (store.adapter.local || store.adapter).save(store.doc, {});
    for (let i = 0; i < 25 && (store._dirty || store._flushing); i++) { await store.flush(); if (store._flushing) await new Promise((r) => setTimeout(r, 200)); }
  } catch { /* offline: it is kept on this device and syncs later */ }
  ui.langSaving = false; followLang();
}
const parshaName = (p) => (LANG === 'en' ? p.replace(/^Parashat\s+/, '') : jewishName(p).replace(_t('Parashat') + ' ', '').replace(/^פרשת\s+/, ''));
const langPicker = () => `<div class="lang-pick" role="group" aria-label="${_t('Language')}">${LANGS.map(([k, name]) => `<button type="button" class="pill ${k === LANG ? 'sel' : ''}" data-auth="lang" data-v="${k}" lang="${k}" aria-pressed="${k === LANG}">${name}</button>`).join('')}</div>`;
function greeting() { const h = new Date().getHours(); return h < 12 ? _t('Good morning') : h < 17 ? _t('Good afternoon') : _t('Good evening'); }
// The Home greeting names the person signed in on this device; a device with no one picked says "Family".
const greetingWho = () => esc(me()?.name || _t('Family'));
const initials = (n) => (n || '?').trim().slice(0, 1).toUpperCase();
function starsOf(kidId) { return store.list('starLog').filter((s) => s.kidId === kidId).reduce((a, s) => a + (s.stars || 0), 0); }
// Chores are for anyone in the family (Dec 27): a child, a parent, or Everyone (no owner). Stars stay for children.
const isKid = (id) => member(id)?.role === 'kid';
const EVERYONE = { id: '', name: _t('Everyone'), color: 'var(--family)' };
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
    const stars = isKid(who) ? rout.choreStars(c) : 0;
    const id = shared && choreview.completionMode(c) !== 'any' ? `${c.id}|${day}|${who}` : `${c.id}|${day}`;
    store.upsert('starLog', { id, kidId: who, choreId: c.id, ...(c.routineId ? { routineId: c.routineId } : {}), date: day, stars, completedAt: Date.now(), badgeKinds: ['helping', ...['kitchen', 'challah', 'guest'].filter((k) => badges.matchesWord(k, c))] }); total += stars;
    if (c.routineId && routineFinished(c.routineId, day, who)) { const s = store.get('starLog', id); store.upsert('starLog', { ...s, badgeKinds: [...s.badgeKinds, 'routine'] }); }
  }
  return total;
}
// A routine is finished for a person when every chore in it that falls on that day is.
const routineFinished = (routineId, day, who) => allChoreRows(day).filter((r) => r.c.routineId === routineId && (r.personId ? r.personId === who : who ? choreview.hasAssignee(r.c, who) : !choreview.assigneesOf(r.c).length)).every((r) => r.done);
// Unticking one chore also takes back that its routine was finished.
function unmarkChore(s) {
  store.remove('starLog', s.id); if (!s.routineId) return;
  for (const x of store.list('starLog')) if (x.routineId === s.routineId && x.date === s.date && x.kidId === s.kidId && x.badgeKinds?.includes('routine')) store.upsert('starLog', { ...x, badgeKinds: x.badgeKinds.filter((k) => k !== 'routine') });
}
const choreBlocks = (rows) => rout.blocks(rows, store.list('routines'));
const routineOf = (c) => (c?.routineId && store.get('routines', c.routineId)) || null;
function saveRoutine(before, after) {
  const saved = store.upsert('routines', after);
  if (before) for (const c of rout.choresOf(store.list('chores'), saved.id)) store.upsert('chores', rout.followRoutine(c, before, saved));
  return saved;
}
// A routine nothing is left in goes away with its last chore.
function dropEmptyRoutine(id) { if (id && store.get('routines', id) && !rout.choresOf(store.list('chores'), id).length) store.remove('routines', id); }
function removeRoutine(id, keepChores) {
  for (const c of rout.choresOf(store.list('chores'), id)) if (keepChores) store.upsert('chores', { ...c, routineId: '', routineOrder: 0 }); else store.remove('chores', c.id);
  store.remove('routines', id);
}
function assignTo(id, kidId) {
  const who = { kidId, kidIds: [kidId], completionMode: 'each' }; const r = store.get('routines', id);
  if (r) { for (const c of rout.choresOf(store.list('chores'), id)) store.upsert('chores', { ...c, ...who }); store.upsert('routines', { ...r, ...who }); return; }
  const c = store.get('chores', id); if (c) store.upsert('chores', { ...c, ...who });
}
// 🔥 streak: scheduled days done in a row (v1.5)
const choreStreakOf = (c) => x15.choreStreak(c, today(), (d) => choreFullyDone(c, d));
const streakHtml = (c) => { const n = choreStreakOf(c); return n >= 2 ? `<span class="streak" title="${_t('{0} in a row', n)}">🔥 ${n}</span>` : ''; };
const choreWhen = (c) => {
  const f = x15.choreFreq(c); const n = x15.choreInterval(c);
  if (f === 'once') return fmtTodoDate(c.date);
  if (f === 'yearly') return _t('Yearly · {0}', fmtDate(c.date, { month: 'short', day: 'numeric' }));
  if (f === 'daily') return n === 1 ? _t('Every day') : _t('Every {0} days', n);
  if (f === 'weekly') { const days = (c.days || []).slice().sort().map((x) => DOW[x]).join(', ') || _t('Every week'); return `${n === 1 ? '' : _t('Every {0} weeks ·', n) + ' '}${days}`; }
  if (f === 'monthly') {
    let label;
    if (c.monthBy === 'weekday' || c.monthBy === 'last') label = recurLabel({ freq: 'monthly', monthBy: c.monthBy, nth: c.nth, wd: c.wd }, c.date || today()).replace(/^Monthly on (the )?/, '');
    if (label && LANG !== 'en') return n === 1 ? label : `${_t('Every {0} months', n)} · ${label}`;
    else label = _t('day {0}', Number(c.monthDay) || Number((c.date || today()).slice(8, 10)) || 1);
    return `${n === 1 ? _t('Monthly') : _t('Every {0} months', n)} · ${label}`;
  }
  return _t('Every day');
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
  if (isHolidaySlot(slot)) return (p && p.label) || _t('Holiday meal');
  const d = slotDefs().find(([k]) => k === slot);
  if (d) return d[1];
  const c = store.get('mealSlots', slot);
  return (c && (c.name || c.lastName)) || LEGACY_LABELS[slot] || _t('Meal');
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
  badgeTick('kitchen', `${day}|${slot}`);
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
  rerender(); badgeSoon();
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
  if (i.category === 'candles') return _t('🕯️ Candles{0}', withTime ? ' ' + i.time : '');
  if (i.category === 'havdalah') return _t('✨ Havdalah{0}', withTime ? ' ' + i.time : '');
  if (i.category === 'parashat') return `📖 ${jewishName(i.title)}`;
  return (i.yomtov ? '🌟 ' : '') + jewishName(i.title);
}

// ---------------------------------------------------------------- boot
async function boot() {
  ui.locked = false;
  if (!session) return renderAuth(takeTab() || 'welcome');
  const adapter = session.mode === 'cloud' ? new CloudAdapter(session.vaultId, session.rawKey) : new LocalAdapter();
  store = new Store(adapter);
  await store.init();
  if (store.adapter.retired) return renderRejoin();
  if (!store.list('members').length) { push.disable(session, swReg); setSession(null); session = null; return renderAuth(); }
  if (followLang()) return;
  if (takeTab() === 'who') return renderWho(store.doc);
  migrateMeals();
  migratePalette();
  pruneStepTicks();
  migrateRoutines();
  migrateDatedTodos();
  store.on((doc, kind) => { if (kind === 'status') { if (store.status === 'retired') renderRejoin(); else updateSync(); } else { migrateMeals(); migrateWalmartList(); migrateRoutines(); migrateDatedTodos(); if (followLang()) return; rerender(); pushSyncSoon(); badgeSoon(); } });
  badgeSoon();
  window.addEventListener('hashchange', () => { if (followLang()) return; ui.hcPinned = null; rerender(); store.pull(); });
  loadShabbos();
  loadMoney();
  // A device that already allowed notifications keeps getting them (also after a passcode change).
  if (session.mode === 'cloud') { push.isOn(swReg).then((on) => { if (on) {ui.pushOn=true;push.enable(session, swReg);} }); pushSyncSoon(); }
  setInterval(() => { if (document.visibilityState === 'visible') store.pull(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { store.pull(); loadMoney(); } });
  setInterval(() => { if (route() === 'home' && !document.querySelector('dialog[open]')) rerender(); }, 5 * 60000);
  if (location.hostname === 'localhost') window.__hbStore = store; // local dev/E2E hook only
  push.rememberLang(LANG);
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
  if (typeof Notification === 'undefined') { toast(_t('This browser can’t show notifications — reminders show in the app')); return; }
  const p = await Notification.requestPermission();
  toast(p === 'granted' ? _t('Notifications on for this device') : _t('Notifications are off — reminders will show in the app'));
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
    notify(r.title, `${fmtDate(r.on, { weekday: 'short', month: 'short', day: 'numeric' })}${r.start ? ` ${_t('at')} ${fmtTime(r.start)}` : ''} · ${x15.remindLabel(r.minutes)}`, r.key);
  }
  // Chores use the same occurrence and completion rules as closed-app push scheduling.
  const choreRows = hh.choreReminderRows(store.doc, today(), 1, { choreOccurs: (c, day) => choreOnDay(c, day), choreDone: (c, day) => choreFullyDone(c, day) });
  for (const r of choreRows) {
    if (r.at < now - 20 * 60e3 || r.at > now || shown[r.key]) continue;
    shown[r.key] = now; notify(r.title, r.body, r.key);
  }
  const mp = morningPrefs();
  if (mp.on && x15.morningDue(new Date(), mp.time || '07:30', mp.last)) { setMorningPrefs({ last: today() }); if(!ui.pushOn)notify(_t('Good morning ☀️'), morningText(), 'morning-' + today()); }
  localStorage.setItem(REMINDED_KEY, JSON.stringify(shown));
}
function morningText(t = today()) {
  const evs = occurrences(store.list('events'), t, t);
  const meals = plannedOn(t);
  const choresLeft = allChoreRows(t).filter((r) => !r.done).length;
  const lo = store.list('leftovers').filter((l) => !l.done && x15.leftoverStatus(l, t).level !== 'ok');
  const parts = [evs.length ? _t('{0} event{1}{2}', evs.length, evs.length > 1 ? 's' : '', evs[0] ? ' ' + _t('(first: {0}{1})', evs[0].allDay ? '' : fmtTime(evs[0].start) + ' ', evs[0].title) : '') : _t('no events')];
  if (meals.length) parts.push(meals.map(({ label, p }) => `${label}: ${planName(p)}`).join(' · '));
  if (choresLeft) parts.push(_t('{0} chore{1} to do', choresLeft, choresLeft > 1 ? 's' : ''));
  if (lo.length) parts.push(_t('use soon: {0}', lo.map((l) => l.name).join(', ')));
  if(kosher() && dow(t)===5 && ui.shabbos?.candlesDate===t && ui.shabbos?.candles)parts.push(_t('Candle lighting') + ' '+ui.shabbos.candles);
  return parts.join(' — ');
}
function bannersHtml() {
  return (ui.banners || []).map((b) => `<div class="banner reminder-banner" role="status"><span class="h-ic">${icon('bell', 20)}</span><span style="flex:1"><b>${esc(b.title)}</b><br><span class="small">${esc(b.body)}</span></span><button class="x" data-act="banner-close" data-tag="${esc(b.tag)}" aria-label="${_t('Dismiss')}">${icon('x', 18)}</button></div>`).join('');
}

// ---------------------------------------------------------------- auth / setup
function renderAuth(tab = 'welcome', msg = '') {
  const kidRow = (name = '', age = '') => `<div class="row"><input type="text" name="kid" placeholder="${_t('Child\'s name')}" value="${esc(name)}" aria-label="${_t('Child\'s name')}"><input type="text" name="kidage" placeholder="${_t('Age')}" value="${esc(age)}" style="max-width:84px" aria-label="${_t('Age')}"><button type="button" class="x" data-auth="rmkid" aria-label="${_t('Remove child')}">${icon('x', 18)}</button></div>`;
  const brand = `<span class="auth-brand">${iconFilled('home', 24)}<span>${_t('Home Base')}</span></span>`;
  const art = `<svg class="welcome-art" viewBox="0 0 280 170" aria-hidden="true"><path class="wa-bg" d="M0 170a140 140 0 0 1 280 0z"/><g class="wa-leaf"><path d="M52 150c-10-18-12-38-4-56 12 14 16 36 4 56zM52 150c-16-6-26-18-30-34 16 4 28 16 30 34z"/><path d="M228 150c10-18 12-38 4-56-12 14-16 36-4 56zM228 150c16-6 26-18 30-34-16 4-28 16-30 34z"/></g><g class="wa-house"><path d="M96 92v62h88V92"/><path d="M84 98l56-54 56 54"/></g><path class="wa-heart" d="M140 134c-14-9-21-17-21-25 0-7 5-12 11-12 4 0 8 2 10 6 2-4 6-6 10-6 6 0 11 5 11 12 0 8-7 16-21 25z"/></svg>`;
  const banner = msg ? `<div class="banner" role="alert">${esc(msg)}</div>` : '';
  const top = `<header class="auth-top"><button type="button" class="auth-back" data-auth="tab" data-v="welcome">${icon('chevron', 20)}<span>${_t('Back')}</span></button>${brand}</header>`;
  app.innerHTML = tab === 'welcome' ? `
  <main class="auth auth-welcome" id="main">
    <header class="auth-top">${brand}</header>
    ${langPicker()}
    ${art}
    <h1>${_t('Welcome to<br>Home Base')}</h1>
    <p class="lead">${_t('One calm place for family life.')}</p>
    ${banner}
    <button type="button" class="btn primary welcome-btn" data-auth="tab" data-v="start"><span>${_t('Set up our family')}</span>${icon('chevron', 20)}</button>
    <button type="button" class="btn welcome-btn outline" data-auth="tab" data-v="join"><span>${_t('Join on this device')}</span>${icon('chevron', 20)}</button>
    <p class="welcome-foot">${_t('Keep everyday family life organized and in sync.')}</p>
  </main>` : `
  <main class="auth auth-form" id="main">
    ${top}
    <h1>${tab === 'start' ? _t('Set up our family') : _t('Join on this device')}</h1>
    <p class="lead">${tab === 'start' ? _t('A few quick details to get started.') : _t('Enter your family passcode to open Home Base here.')}</p>
    ${banner}
      ${langPicker()}
      ${tab === 'start' ? `
      <form id="setup" class="grid">
        <div class="setup-step grid" data-step="1">
          <label class="field">${_t('Family name')} <input type="text" name="family" value="${_t('The Family')}" required></label>
          <label class="field">${_t('Family passcode')} <input type="password" name="pass" minlength="6" autocomplete="new-password" required placeholder="${_t('At least 6 characters')}"></label>
          <label class="field">${_t('ZIP code')} <input type="text" name="zip" inputmode="numeric" autocomplete="postal-code" maxlength="10" placeholder="${_t('Enter ZIP code')}"></label>
          <div class="auth-switches">
            <label class="auth-switch"><span>${_t('<b>Kosher / Jewish features</b>')}<small>${_t('Optional')}</small></span><input type="checkbox" class="switch" name="kosher"></label>
          </div>
          <button class="btn primary welcome-btn" type="button" data-auth="step2"><span>${_t('Create family')}</span>${icon('chevron', 20)}</button>
        </div>
        <div class="setup-step grid" data-step="2" hidden>
          <div class="grid two">
            <label class="field">${_t('Parent 1')} <input type="text" name="p1" value="Esti" required></label>
            <label class="field">${_t('Parent 2')} <input type="text" name="p2" placeholder="${_t('Name')}" value=""></label>
          </div>
          <div class="field"><span>${_t('Kids')}</span><div class="kids-edit" id="kids">${kidRow('', '3½')}${kidRow('', '1½')}</div>
            <button type="button" class="btn small" data-auth="addkid">${_t('+ Add a child')}</button></div>
          <div class="auth-switches">
            <label class="auth-switch"><span>${_t('<b>Sync between our devices</b>')}<small>${_t('Encrypted with your passcode')}</small></span><input type="checkbox" class="switch" name="cloud" checked></label>
            <label class="auth-switch"><span>${_t('<b>Starter meals, chores &amp; rewards</b>')}<small>${_t('A few examples to begin with')}</small></span><input type="checkbox" class="switch" name="sample" checked></label>
          </div>
          <button class="btn primary welcome-btn" type="submit">${_t('Create Home Base')}</button>
          <p class="note">${_t('You both use the passcode to sign in on your phones and tablets. Sync stores your family\'s data <b>encrypted with your passcode</b> — the server only ever sees scrambled data, and nobody (including us) can read it without the passcode. Lose the passcode and the synced copy can\'t be recovered, so keep it somewhere safe.')}</p>
        </div>
      </form>` : `
      <form id="join" class="grid">
        <label class="field">${_t('Family passcode')} <input type="password" name="pass" autocomplete="current-password" required></label>
        <button class="btn primary welcome-btn" type="submit">${_t('Open our Home Base')}</button>
        <p class="small muted">${_t('Use the passcode you chose when you set up Home Base on the first device.')}</p>
      </form>`}
    <button type="button" class="auth-back-link" data-auth="back">${_t('Back')}</button>
  </main>`;
  app.onclick = (e) => {
    const b = e.target.closest('[data-auth]'); if (!b) return;
    const a = b.dataset.auth;
    if (a === 'tab') renderAuth(b.dataset.v);
    if (a === 'lang' && b.dataset.v !== LANG) { saveLang(b.dataset.v); keepTab(tab); location.reload(); return; }
    // Setup is two short screens: the family first (board 21), then who is in it.
    const step = (n) => { app.querySelectorAll('.setup-step').forEach((x) => { x.hidden = x.dataset.step !== String(n); }); app.querySelector('.auth-form h1').textContent = n === 2 ? _t('Who’s in the family') : _t('Set up our family'); app.querySelector('.auth-form .lead').textContent = n === 2 ? _t('Add the grown-ups and children.') : _t('A few quick details to get started.'); window.scrollTo(0, 0); };
    if (a === 'step2') { const f = $('#setup'); const bad = [f.family, f.pass].find((i) => !i.checkValidity()); if (bad) { bad.reportValidity(); return; } step(2); }
    if (a === 'back') { const s2 = app.querySelector('.setup-step[data-step="2"]'); if (s2 && !s2.hidden) step(1); else renderAuth('welcome'); }
    if (a === 'addkid') $('#kids').insertAdjacentHTML('beforeend', kidRow());
    if (a === 'rmkid') b.closest('.row').remove();
  };
  const setup = $('#setup');
  if (setup) setup.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(setup);
    const btn = setup.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = _t('Setting up…');
    try {
      const pass = String(f.get('pass'));
      const names = f.getAll('kid').map(String); const ages = f.getAll('kidage').map(String);
      const kidList = names.map((n, i) => ({ name: n.trim() || _t('Kid {0}', i + 1), age: ages[i] || '' }));
      const doc = seedDoc({ family: String(f.get('family')), parents: [String(f.get('p1')), String(f.get('p2'))].filter((x) => x.trim()), kids: kidList, sample: !!f.get('sample'), kosher: !!f.get('kosher') });
      const zip = String(f.get('zip') || '').trim(); if (zip) doc.family.zip = zip;
      doc.family.lang = LANG;
      doc.familyId = uid();
      let s;
      if (f.get('cloud')) {
        const v = await deriveVault(pass);
        const probe = new CloudAdapter(v.id, v.rawKey);
        let exists = false;
        try { exists = (await probe.fetchRemote()).exists; } catch (err) {
          if (err instanceof PasscodeChangedError) throw new Error(_t('That passcode was used before. Please choose a different one.'));
          throw new Error(_t('Couldn’t reach sync just now. Untick “Sync” to start on this device only, or try again.'));
        }
        if (exists) { btn.disabled = false; btn.textContent = _t('Create Home Base'); return renderAuth('join', _t('A Home Base already uses that passcode — sign in here, or go back and choose a different passcode.')); }
        const res = await probe.save(doc, { create: true });
        if (!res.ok) throw new Error(_t('Couldn’t save to sync. Try again in a moment.'));
        s = { mode: 'cloud', vaultId: v.id, rawKey: v.rawKey };
      } else {
        await new LocalAdapter().save(doc);
        s = { mode: 'local' };
      }
      s.parentId = doc.members.find((m) => m.role === 'parent').id;
      setSession(s); session = s;
      location.hash = '#/home';
      boot();
    } catch (err) { btn.disabled = false; btn.textContent = _t('Create Home Base'); toast(err.message); }
  };
  const join = $('#join');
  if (join) join.onsubmit = async (e) => {
    e.preventDefault();
    const pass = String(new FormData(join).get('pass'));
    const btn = join.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = _t('Opening…');
    try {
      const v = await deriveVault(pass);
      const ad = new CloudAdapter(v.id, v.rawKey);
      let r;
      try { r = await ad.fetchRemote(); } catch (err) {
        if (err instanceof PasscodeChangedError) return renderAuth('join', ui.locked ? _t('That’s the old passcode. It was changed — enter the new one.') : _t('That passcode was changed. Ask whoever changed it for the new one.'));
        throw err;
      }
      if (!r.exists) { return renderAuth('join', _t('No Home Base found with that passcode. Check it and try again.')); }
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
      const lang = cleanLang(doc.family?.lang); if (lang !== savedLang()) { saveLang(lang); if (savedLang() === lang) { keepTab('who'); location.reload(); return; } }
      return renderWho(doc);
    } catch (err) { btn.disabled = false; btn.textContent = _t('Open our Home Base'); toast(err.message.includes('decrypt') || err.name === 'OperationError' ? _t('That passcode didn’t unlock it.') : err.message); }
  };
}
// Another device changed the family passcode: this device's copy stays here (nothing is lost) and is
// merged into the family's data as soon as the new passcode is entered.
function renderRejoin() {
  if (ui.locked) return;
  ui.locked = true;
  if (store) { store.paused = true; clearTimeout(store.saveTimer); }
  if (session) { session.rejoin = true; setSession(session); }
  renderAuth('join', _t('Passcode was changed — enter the new one. Everything on this device is kept and will sync once you’re back in.'));
}
function renderWho(doc) {
  const parents = doc.members.filter((m) => m.role === 'parent' && !m.deleted);
  app.innerHTML = `<main class="auth" id="main"><div class="card"><h1>${_t('Who\'s this?')}</h1><p class="lead">${_t('So Home Base can say hi to the right person.')}</p>
  <div class="grid">${parents.map((p) => `<button class="btn" data-who="${p.id}"><span class="avatar" style="background:${p.color}">${esc(initials(p.name))}</span> ${esc(p.name)}</button>`).join('')}
  <button class="btn" data-who="family">${_t('🏡 Family')}</button></div></div></main>`;
  app.onclick = (e) => { const b = e.target.closest('[data-who]'); if (!b) return; session.parentId = b.dataset.who; setSession(session); location.hash = '#/home'; boot(); };
}

// ---------------------------------------------------------------- shell
const ROUTES = [['home', icon('home'), _t('Home')], ['calendar', icon('calendar'), _t('Calendar')], ['lists', icon('clipboard'), _t('Lists')], ['meals', icon('utensils'), _t('Meals')], ['chores', icon('star'), _t('Chores')], ['money', icon('wallet'), _t('Money')], ['holidays', icon('party'), _t('Holidays')], ['fun', icon('ticket'), _t('Fun')], ['sitter', icon('heart'), _t('Babysitter')], ['brain', icon('mic'), _t('Brain Dump')]];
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
  const link = (k) => { const [, ic, l] = routeInfo(k); const on = r === k; return `<a href="#/${k}" ${on ? `aria-current="page"${pop}` : ''}><span class="ic" aria-hidden="true">${on ? iconFilled(ROUTE_ICON[k]) : k === 'brain' ? icon('thought') : ic}</span>${k === 'brain' ? _t('Brain Dump##menu') : l}</a>`; };
  const moreActive = more.includes(r) || r === 'more';
  return `<nav class="tabbar" aria-label="${_t('Main')}" style="--tabs:${bar.length + 1}">${bar.map(link).join('')}
    <button type="button" class="more-btn${more.includes(r) && pop ? ' pop' : ''}" data-act="more" aria-haspopup="true" aria-expanded="${r === 'more'}" ${moreActive ? 'aria-current="page"' : ''}><span class="ic">${MORE_ICON}</span>${_t('More')}</button>
    <div class="more-side" aria-label="${_t('More sections')}">${more.map(link).join('')}</div>
  </nav>
  ${ui.moreOpen ? `<div class="more-scrim" data-act="more-close"></div><div class="more-menu" role="menu" aria-label="${_t('More')}"><p class="more-title">${_t('Everything')}</p>${hearth.groupedMore(ROUTES.map(([k]) => k)).map(([g, ks]) => `<div class="more-group" role="group" aria-label="${g}"><h3 aria-hidden="true">${g}</h3>${ks.map((k) => { const [, ic, l] = routeInfo(k); return `<a role="menuitem" href="#/${k}" data-act="more-close" ${r === k ? 'aria-current="page"' : ''}><span class="ic" aria-hidden="true">${ic}</span><span class="more-l">${l}</span><span class="more-chev" aria-hidden="true">${icon('chevron', 16)}</span></a>`; }).join('')}</div>`).join('')}</div>` : ''}`;
}
function viewMore() {
  const k0 = kosher();
  const label = { chores: _t('Chores & rewards'), holidays: k0 ? _t('Holidays & zmanim') : _t('Holidays') };
  const description = { calendar: _t('Events and reminders'), meals: _t('Plans, recipes and leftovers'), lists: _t('Groceries, to-dos and custom lists'), chores: _t('Routines, stars and rewards'), money: _t('Your connected budget'), holidays: k0 ? _t('Dates, preparations and times') : _t('Dates and preparations'), fun: _t('Family activities'), sitter: _t('Tonight’s guide and sharing'), brain: _t('Talk or type, and Home Base sorts it out') };
  const ic = { ...ROUTE_ICON, lists: 'list', chores: 'broom', sitter: 'users', brain: 'mic' };
  return `<div class="more-page">${hearth.groupedMore(ROUTES.map(([k]) => k)).map(([group, keys]) => `<section class="more-section"><h2>${esc(group)}</h2><div class="more-links">${keys.map((k) => `<a class="more-entry" href="#/${k}"><span class="more-icon">${icon(ic[k], 24)}</span><span><b>${esc(label[k] || routeInfo(k)[2])}</b><small>${esc(description[k] || '')}</small></span>${icon('chevron', 18)}</a>`).join('')}</div></section>`).join('')}<a class="more-entry more-settings" href="#/settings"><span class="more-icon">${icon('settings', 24)}</span><span>${_t('<b>Settings</b>')}<small>${_t('Family, location, connections and backups')}</small></span>${icon('chevron', 18)}</a><button type="button" class="more-entry more-settings" data-act="quick-add"><span class="more-icon">${icon('plus', 24)}</span><span>${_t('<b>Add to Home Base</b>')}<small>${_t('An event, task, grocery item, to-do and more')}</small></span>${icon('chevron', 18)}</button></div>`;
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
const TAGLINES = { more: _t('All your family tools, neatly organized.'), calendar: _t('Plan the week, together.'), lists: _t('Keep everything in one place.'), chores: _t('Small steps, a calmer home.'), meals: _t('Simple meals for your week.'), money: _t('A clearer picture for your home.'), holidays: _t('Prepare with ease, celebrate with calm.'), fun: _t('Find your next day out.'), sitter: _t('Everything the sitter needs tonight.'), settings: _t('Make Home Base work for your family.'), brain: _t('Say it all. Home Base sorts it out.') };
const LIST_TAGS = { grocery: _t('Plan your next trip with ease.'), todos: _t('A calmer home, one step at a time.') };
const listName = (l) => (l === _t('Grocery') ? _t('Groceries') : l);
function pageIntro(r, titles, sub) {
  let title = titles[r] || _t('Home Base'); let tag = TAGLINES[r] || ''; let more = '';
  const meta = ['money', 'holidays', 'fun'].includes(r) || (r === 'calendar' && kosher() && ui.hdate) ? sub : '';
  if (r === 'lists' && ui.listOpen) { const lrows = store.list('lists'); const k = clists.resolveTab(ui.listTab, lrows); const cur = clists.listTabs(lrows).find((x) => x.k === k); title = listName(cur ? cur.label : _t('List')); const n = store.list('grocery').filter((g) => !g.done && onList(g, k)).length; const items = `${n} ${n === 1 ? _t('item') : _t('items')}`;
    tag = cur && cur.custom ? (shopstores.storeOf(store.get('lists', k)?.store) ? _t('{0} to buy', items) : items) : LIST_TAGS[k] || _t('Your list, ready when you are.');
    more = `<span class="intro-list-actions"><button type="button" class="icon-btn" data-act="share-list" data-id="${esc(k)}" aria-label="${_t('Share/Export {0}', esc(title))}" title="${_t('Share/Export')}">${icon('share',22)}</button>${cur && cur.custom ? `<button type="button" class="intro-more" data-act="list-more" data-id="${esc(k)}" aria-label="${_t('Edit {0}', esc(title))}">${MORE_ICON}</button>` : ''}</span>`; }
  if (r === 'lists' && !ui.listOpen) more = `<span class="intro-list-actions"><button type="button" class="icon-btn" data-act="export-mode" aria-label="${ui.exportMode ? _t('Done selecting') : _t('Share/Export lists')}" title="${ui.exportMode ? _t('Done selecting') : _t('Share/Export lists')}" aria-pressed="${!!ui.exportMode}">${icon(ui.exportMode ? 'x' : 'share',22)}</button></span>`;
  if (r === 'meals' && ui.mealTab === 'leftovers') { title = _t('Leftovers'); tag = _t('Good food goes further.'); }
  if (r === 'chores') tag = ({ rewards: _t('Positive choices, real progress.'), badges: _t('Every bit of help counts.') })[ui.taskSection] || tag;
  const listHub = r === 'lists' && !ui.listOpen;
  const selected = listHub && ui.exportMode ? ui.listMulti?.size || 0 : 0;
  const shareBox = selected ? `<div class="list-share-popover"><span role="status" aria-label="${_t('{0} list{1} selected', selected, selected === 1 ? '' : 's')}">${_t('{0} selected', selected)}</span><button type="button" class="icon-btn" data-act="lists-pdf" aria-label="${_t('Share/Export selected lists')}" title="${_t('Share/Export selected lists')}">${icon('share',20)}</button></div>` : '';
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
  const titles = { more: _t('More'), home: _t('Home Base'), calendar: _t('Calendar'), lists: _t('Lists'), chores: ({ rewards: _t('Rewards'), badges: _t('Badges') })[ui.taskSection] || _t('Chores'), meals: _t('Meals'), money: _t('Money overview'), holidays: _t('Holidays'), fun: _t('Fun'), sitter: _t('Babysitter'), settings: _t('Settings'), brain: _t('Brain Dump') };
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
        ${r === 'home' ? '' : r === 'lists' && ui.listOpen ? `<a class="back" href="#/lists" data-act="lists-hub" aria-label="${_t('Back to Lists')}">${icon('chevron', 22)}</a>` : `<a class="back" href="#/home" aria-label="${_t('Back to Home')}">${icon('chevron', 22)}</a>`}
        <a class="hb-brand" href="#/home">${iconFilled('home', 22)}<span>${_t('Home Base')}</span></a>
        <span class="sync" id="sync"></span>
        ${r === 'settings' ? '' : `<a class="icon-btn set-link" href="#/settings" title="${_t('Settings')}" aria-label="${_t('Settings')}" data-act="settings-home">${icon('settings', 22)}<span>${_t('Settings')}</span></a>`}
      </header>
      <main id="main">${r === 'home' ? '' : pageIntro(r, titles, sub)}${bannersHtml()}${body}</main>
    </div>
  </div>

  ${fab && !['calendar', 'chores'].includes(r) ? `<button class="fab" data-act="new-${fab}" aria-label="${fab === 'event' ? _t('Add event') : _t('Add chore')}">${icon('plus', 28)}</button>` : ''}${(r === 'home' || r === 'more') && !simple ? quickAddHtml() : ''}`;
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
  lt.classList.toggle('fade-l', max > 1 && Math.abs(lt.scrollLeft) > 2); lt.classList.toggle('fade-r', max > 1 && Math.abs(lt.scrollLeft) < max - 2);
}
document.addEventListener('scroll', (e) => { if (e.target?.classList?.contains('list-tabs')) listTabsFade(e.target); }, true);
// "My budgets" stays open while the screen re-draws (for example after a budget is saved).
document.addEventListener('toggle', (e) => { if (e.target?.classList?.contains('money-budgets')) ui.budgetsOpen = e.target.open; }, true);
function updateSync() {
  const el = $('#sync'); if (!el || !store) return;
  const cloud = store.adapter.kind === 'cloud';
  const st = store.status;
  el.textContent = !cloud ? '' : st === 'retired' ? _t('⚠︎ Passcode changed') : st === 'saving' ? _t('⟳ Saving') : st === 'offline' || store.adapter.offline ? _t('⚠︎ Offline — saved here') : st === 'error' ? _t('⚠︎ Sync issue') : _t('✓ Synced');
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
const kindBadge = (k) => (k && kosher() ? xBadge(_t(k), k) : '');
const daysLeftInMonth = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate(); };
// The page subtitle under the title in the top bar.
function pageSub(r) {
  const t = today(); const d = parse(t); const heb = ui.hdate && kosher() ? hebDate(ui.hdate.en) : '';
  if (r === 'home') return `${fmtDate(t, { weekday: 'long', month: 'long', day: 'numeric' })}${heb ? ' · ' + heb.replace(/\s+\d{4}$/, '') : ''}`;
  if (r === 'calendar') { const c = parse(ui.calDate); return `${MONTHS[c.getMonth()]} ${c.getFullYear()}${heb ? ' · ' + heb.replace(LANG === 'en' ? /^\d+\s+/ : /^\S+\s+/, '') : ''}`; }
  if (r === 'lists') { const n = store.list('grocery').filter((g) => !g.done).length; const k = clists.listTabs(store.list('lists')).filter((x) => !x.add).length; return _t('{0} lists · {1} item{2} open', k, n, n === 1 ? '' : 's'); }
  if (r === 'meals') return _t('Week of {0}{1}', fmtDate(ui.mealWeek, { month: 'short', day: 'numeric' }), kosher() ? ' ' + _t('· Kosher mode on') : '');
  if (r === 'chores') { let open = 0, done = 0; for (const x of allChoreRows(t)) (x.done ? done++ : open++); return _t('{0} chore{1} open · {2} done today', open, open === 1 ? '' : 's', done); }
  if (r === 'money') return _t('{0} {1} · {2} days left', MONTHS[d.getMonth()], d.getFullYear(), daysLeftInMonth());
  if (r === 'holidays') return `${kosher() && ui.hdate ? (hebDate(ui.hdate.en).match(/\S+$/) || [''])[0] + ' · ' : ''}${store.doc.family.zip === '44118' || !store.doc.family.zip ? 'University Heights' : _t('Zip') + ' ' + store.doc.family.zip}${kosher() ? ' ' + _t('zmanim') : ''}`;
  if (r === 'fun') return _t('Near {0}', store.doc.family.zip === '44118' || !store.doc.family.zip ? 'University Heights, OH 44118' : 'zip ' + store.doc.family.zip);
  if (r === 'sitter') return _t('Ready to text to any babysitter');
  if (r === 'settings') return _t('All controls reachable in one tap');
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
  const time = o.allDay ? _t('All day') : fmtTime(o.start) + (o.end ? ' – ' + fmtTime(o.end) : '');
  const when = (showDate ? fmtDate(o.on, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' : '') + time;
  return `<button class="ev" data-act="edit-event" data-id="${o.id}" data-on="${o.on}" aria-label="${esc(when)}: ${esc(o.title)} (${esc(whoNames(o))})">${evStrip(o)}
    <span class="ev-body"><span class="ev-time">${esc(when)}${o.recur && o.recur.freq !== 'none' ? ` <span class="rep" title="${_t('Repeats')}">↻</span>` : ''}</span><span class="ev-title">${esc(o.title)}</span></span></button>`;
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
  const label = `${title}. ${lines.length ? lines.map((x) => (x && x.label != null ? x.label : String(x).replace(/<[^>]+>/g, ''))).join('; ') : soft}${more > 0 ? _t('; {0} more', more) : ''}`;
  return `<section class="card hc-tile ${lines.length ? '' : 'soft'}" ${cardAttrs(key, label)}>
    <h3><span class="h-ic">${icon(ic, 18)}</span><span class="hc-t">${esc(title)}</span></h3>
    ${lines.length ? lines.map((x) => (x && x.raw != null ? x.raw : `<p class="hc-li ${String(x).startsWith('<span class="hc-cat">') ? 'flex' : ''}">${x}</p>`)).join('') : `<p class="hc-li hc-soft">${esc(soft)}</p>`}${more > 0 ? `<span class="hc-more">${_t('+{0} more', more)}</span>` : ''}</section>`;
}
// Compact Home chore row (Esti picked "A", 2026-11-07; 2026-11-08 9:53 AM she picked "3. Initial badge"):
// a stripe + an empty check circle in the member's deeper color (filled with a white ✓ once done), a small solid
// initial badge on the circle's bottom-right corner in both states, then the title (wraps, never cut).
// The first name is never shown. Unassigned: a muted circle and no badge.
function hcChoreRow({ c, k, done, personId = '' }, day) {
  const col = hc.safeColor(k && k.color); const ini = hc.firstInitial(k && k.name);
  const pop = ui.hcPop && ui.hcPop.id === c.id && Date.now() - ui.hcPop.at < 900 ? ' pop' : '';
  const aria = k && k.name ? (done ? _t('Mark {0} not done for {1}', c.title, k.name) : _t('Mark {0} done for {1}', c.title, k.name)) : done ? _t('Mark {0} not done', c.title) : _t('Mark {0} done', c.title);
  return { label: `${c.title}${done ? _t(', done') : ''}`, raw: `<div class="hc-chore${done ? ' done' : ''}${col ? '' : ' nobody'}"${col ? ` style="--who:${col}"` : ''}>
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
  const evLine = ({ e, d }) => `<b>${d === t ? '' : _t('Tomorrow') + ' '}${e.allDay ? _t('all day') : esc(fmtTime(e.start))}</b> ${esc(e.title)}`;
  const mealOn = (d) => { const ms = plannedOn(d); return ms.find((m) => (m.slot === 'dinner' || /dinner|supper/i.test(m.label))) || ms[ms.length - 1]; };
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
    const nm = r ? (LANG === 'en' ? r.label.replace('(72 min)', '(72 minutes)') : r.label) + (/^(GRA|MGA)/.test(r.sub) || /^sofZman/.test(r.key) ? ' ' + r.sub.split(' · ')[0] : r.key === 'havdalah50' || r.key === 'havdalah60' ? ' ' + r.sub.replace('min', 'minutes') : '') : '';
    zman = `<button type="button" class="hc-zman" data-act="zmanim-open" aria-haspopup="dialog" aria-label="${_t('All zmanim{0}', r ? (tm ? _t('. Next: {0} {1} tomorrow', esc(nm), esc(r.time)) : _t('. Next: {0} {1}', esc(nm), esc(r.time))) : '')}">${icon('clock', 16)}<span class="hc-znext">${r ? `${tm ? _t('Tomorrow ·') + ' ' : _t('Next ·') + ' '}${esc(nm)} <b>${esc(r.time)}</b>` : _t('Zmanim')}</span><span class="hc-zall">${_t('All zmanim {0}', icon('chevron', 14))}</span></button>`;
  }
  const temp = wx && wx.temperature_2m != null ? `<span class="hc-wx" title="${_t('Weather now')}">${hc.wxEmoji(wx.weather_code, wx.is_day !== 0)} ${Math.round(wx.temperature_2m)}°</span>` : '';
  const alert = hc.alertsLine({ soon: ne.next && ne.startsIn != null ? { title: ne.next.title, in: ne.startsIn } : null, over: share?.over || [], leftovers: lo.filter((x) => x.st.level === 'bad').map((x) => x.l.name) });
  const hdate = ui.hdate && kosher() ? ` · <span class="nw">${esc(hebDate(ui.hdate.en.replace(/\s+\d{4}$/, '')))}</span>` : '';
  const pctCls = (n) => (n >= 100 ? 'over' : n >= 80 ? 'low' : '');
  const tiles = [
    hcTile('today', 'calendar', _t('Calendar'), ahead.slice(0, HC_MAX).map(evLine), ahead.length - HC_MAX, _t('Nothing coming up. Add an event…')),
    hcTile('meals', 'utensils', _t('Meals'), [dinner ? `${_t('<b>Tonight</b> {0}', esc(planName(dinner.p)))}` : '', dTom ? `${_t('<b>Tomorrow</b> {0}', esc(planName(dTom.p)))}` : '', ...lo.slice(0, 2).map((x) => `🥡 ${esc(x.l.name)} <span class="muted">· ${esc(x.st.label)}</span>`)], 0, _t('Not planned yet')),
    hcTile('list', 'cart', _t('List'), groceries.slice(0, HC_MAX).map((g) => esc(g.name)), groceries.length - HC_MAX, _t('List is clear ✓')),
    ks.length ? hcTile('chores', 'star', _t('Chores'), choreRows.slice(0, HC_MAX).map((r) => hcChoreRow(r, t)), choreRows.length - HC_MAX, _t('No chores today'))
      : hcTile('chores', 'star', _t('Chores'), [], 0, _t('Add your kids…')),
    hcTile('money', 'wallet', _t('Money'), cats.slice(0, HC_MAX).map((c) => `<span class="hc-cat">${esc(c.name)}</span><b class="hc-pct ${pctCls(c.pct)}">${c.pct}%</b>`), 0, ui.money ? _t('Set a budget…') : _t('Loading…')),
    dates.length ? hcTile('dates', 'gift', _t('Birthdays'), dates.slice(0, HC_MAX).map((x) => `${x.emoji} ${esc(x.label.replace(/’s (birthday|anniversary)$/i, ''))} <span class="muted nw">· ${esc(hc.daysAway(x.days))}</span>`), dates.length - HC_MAX) : '',
    hcTile('holiday', 'party', _t('Holidays'), hols.slice(0, HC_MAX).map((h) => { const n = daysBetween(t, h.start); return `${esc(h.name)} <span class="muted nw">· ${esc(n > 0 ? hc.daysAway(n) : _t('now'))}</span>`; }), hols.length - HC_MAX, _t('Plan a holiday…')),
    hcTile('fun', 'ticket', _t('Fun'), picks.slice(0, HC_MAX).map((x) => `${sv.length ? '❤️ ' : ''}${esc(x.name || _t('Place'))}`), picks.length - HC_MAX, _t('Find a day out…')),
  ].filter(Boolean);
  return `<section class="hc-strip" aria-label="${_t('Today')}">
      <div class="hc-top"><div class="hc-hi"><h2>${greeting()}, ${greetingWho()} 👋</h2><p><span class="nw">${esc(fmtDate(t, { weekday: 'long', month: 'long', day: 'numeric' }))}</span>${hdate}</p></div>${temp}</div>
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
    const when = n == null ? '' : n <= 0 ? _t('Tonight') : n === 1 ? _t('Tomorrow') : _t('In {0} days', n);
    const body = !sh ? `<p class="x-empty">${_t('Loading Shabbos times…')}</p>` : sh.error ? `<p class="x-empty">${_t('Couldn’t load Shabbos times right now.')}</p>`
      : `<div class="x-cols"><div><span class="x-s">${_t('Candle Lighting')}</span><b>${esc(sh.candles || '—')}</b></div>${sh.havdalah ? `<div><span class="x-s">${_t('Havdalah')}</span><b>${esc(sh.havdalah)}</b></div>` : ''}<div class="x-right"><span class="x-s">${esc((sh.location || 'University Heights').split(',')[0])}</span><button type="button" class="x-link" data-act="zmanim-open">${_t('Full Zmanim →')}</button></div></div>`;
    cards.push(xCard(`${_t('Shabbos')}${sh && sh.parsha ? ' · ' + parshaName(sh.parsha) : ''}`, body, { right: xBadge(when, 'lav'), attrs: cardAttrs('shabbos', _t('Shabbos times. Open all zmanim')), cls: 'tap' }));
  }
  // Up Next Today
  const evRow = (e, d) => tRow(d === t1 ? _t('Tomorrow') : e.allDay ? _t('All day') : fmtTime(e.start), evColor(e), esc(e.title) + (d === t1 && !e.allDay ? ` <span class="x-muted">· ${esc(fmtTime(e.start))}</span>` : ''), `data-act="edit-event" data-id="${esc(e.id)}" data-on="${esc(e.on)}" title="${esc(whoNames(e))}"`);
  const upRows = ahead.length ? ahead.slice(0, 4).map((e) => evRow(e, t)).join('') + (ahead.length > 4 ? `<a class="x-link x-more" href="#/calendar">${_t('+{0} more →', ahead.length - 4)}</a>` : '')
    : evTom.length ? `<p class="x-empty">${_t('Nothing else today.')}</p>${evTom.slice(0, 2).map((e) => evRow(e, t1)).join('')}` : `<p class="x-empty">${_t('A quiet day. Tap + to add something.')}</p>`;
  cards.push(xCard(_t('Up Next Today'), upRows, { right: ahead.length ? xBadge(_t('{0} event{1}', ahead.length, ahead.length === 1 ? '' : 's')) : '', attrs: cardAttrs('today', _t('Up next today. Open the calendar')) }));
  const nTop = cards.length;   // Warm Hearth: these stay on top; the rest folds under "today's details"
  // Tasks
  const ks = kids(); const rows = [];
  rows.push(...allChoreRows(t).filter((r) => person === 'family' || r.personId === person || (!r.personId && choreview.hasAssignee(r.c, person))));
  const ordered = hc.choreOrder(choreBlocks(rows), ui.hcPinned || new Set());
  const nDone = rows.filter((r) => r.done).length;
  const taskRow = ({ c, k, done, personId = '', routine, rows: its = [], key }) => { const emo = choreview.choreEmoji(c); const tm = choreview.fmtTime(c.time);
    return `<div class="x-row ${done ? 'done' : ''}">${xCheck(routine ? `data-act="routine-all" data-from="home" data-id="${esc(c.id)}" data-key="${esc(key)}" data-day="${t}"` : `data-act="toggle-chore" data-from="home" data-id="${esc(c.id)}" data-person="${esc(personId)}" data-day="${t}"`, done, `${c.title}${done ? _t(', done') : ''}`)}${emo ? `<span class="x-emo" aria-hidden="true">${esc(emo)}</span>` : ''}<span class="x-main"><span class="x-t">${esc(c.title)}</span></span><span class="x-end x-muted">${routine && !done ? `${_t('{0} of {1}', its.filter((r) => r.done).length, its.length)} · ` : ''}${done ? _t('Done') : tm ? `${esc(tm.t)} ${tm.ap}` : esc(k.name)}</span></div>`; };
  cards.push(xCard(_t('Chores'), !ks.length ? `<p class="x-empty">${_t('Add your kids in Settings to start their chores.')}</p>` : rows.length ? ordered.slice(0, 5).map(taskRow).join('') + (ordered.length > 5 ? `<a class="x-link x-more" href="#/chores">${_t('+{0} more →', ordered.length - 5)}</a>` : '') : `<p class="x-empty">${_t('No chores today.')}</p>`,
    { right: rows.length ? xBadge(_t('{0} of {1} done', nDone, rows.length), 'rose') : '', attrs: cardAttrs('chores', _t('Chores. Open Chores')) }));
  // Dinner & Walmart
  const mealOn = (d) => { const ms = plannedOn(d); return ms.find((m) => (m.slot === 'dinner' || /dinner|supper/i.test(m.label))) || ms[ms.length - 1]; };
  const dinner = mealOn(t); const dk = dinner ? mealKind(mealsOf(dinner.p)) : '';
  const shopK = shopList(); const wmN = shopK === 'grocery' ? 0 : store.list('grocery').filter((g) => !g.done && onList(g, shopK)).length;
  const groceryLeft = store.list('grocery').filter((g) => !g.done && onList(g, 'grocery')).length;
  const listLine = [wmN ? _t('{0}: {1} item{2} ready', clists.listPhrase(shopK, store.list('lists')), wmN, wmN === 1 ? '' : 's') : '', groceryLeft ? _t('Grocery: {0} item{1}', groceryLeft, groceryLeft === 1 ? '' : 's') : ''].filter(Boolean).join(' · ') || _t('Lists are clear');
  cards.push(xCard(_t('Dinner & Lists'), `<div class="x-row"><span class="x-main"><span class="x-t">${dinner ? esc(planName(dinner.p)) : _t('Nothing planned for dinner yet')}</span><span class="x-s">${esc(listLine)}</span></span><a class="x-link" href="#/lists" data-act="home-open-list">${_t('Open →')}</a></div>`,
    { right: kindBadge(dk), attrs: cardAttrs('meals', _t('Dinner and lists. Open Meals')) }));
  // Monthly Budget
  const pct = share ? share.pct : null;
  cards.push(xCard(_t('Monthly Budget'), pct == null ? `<p class="x-empty">${ui.money ? _t('Set a budget to see how the month is going.') : _t('Loading your budget…')}</p>`
    : `<div class="x-body pad" style="padding:8px 0 6px">${xBar(pct, pct >= 100 ? 'over' : pct >= 85 ? 'low' : '')}<span class="x-s">${pct >= 100 ? _t('Over budget this month') : _t('{0}% left · {1} days to go', 100 - pct, daysLeftInMonth())}</span></div>`,
    { right: pct == null ? '' : xBadge(_t('{0}% used', pct), pct >= 100 ? 'rose' : 'good'), attrs: cardAttrs('money', _t('Monthly budget. Open Money')) }));
  // Coming up: next holiday + birthdays (only when there is one)
  const hols = upcomingHolidays().slice(0, 2);
  const dates = (() => { try { return x15.upcomingDates(dateItems().filter((x) => !x.heb), t, 2); } catch { return []; } })();
  if (hols.length || dates.length) cards.push(xCard(_t('Coming Up'), hols.map((h) => { const n = daysBetween(t, h.start); return `<a class="x-row" href="#/holidays"><span class="x-main"><span class="x-t">${esc(h.name)}</span><span class="x-s">${esc(holidayWhen(h))}</span></span><span class="x-end x-muted">${esc(n > 0 ? hc.daysAway(n) : _t('now'))}</span></a>`; }).join('')
    + dates.map((x) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(x.emoji)} ${esc(x.label)}</span></span><span class="x-end x-muted">${esc(hc.daysAway(x.days))}</span></div>`).join(''), { attrs: cardAttrs('holiday', _t('Coming up. Open Holidays')) }));
  // Warm Hearth: a greeting, what's next, then one big tile per section (a picture, one word, one short line).
  const toBuy = groceryLeft + wmN;
  const tileSub = { calendar: ahead.length ? _t('{0} left today', ahead.length) : _t('Nothing left today'), lists: toBuy ? _t('{0} to buy', toBuy) : _t('All clear'), meals: dinner ? `${dinner.label}: ${planName(dinner.p)}` : _t('Not planned yet'),
    chores: rows.length ? _t('{0} of {1} done', nDone, rows.length) : _t('None today'), money: pct == null ? _t('Budget') : _t('{0}% used', pct), holidays: hols[0] ? hols[0].name : _t('Plan ahead'), fun: _t('Ideas nearby'), sitter: _t('Info to share') };
  const nLists = clists.listTabs(store.list('lists')).filter((x) => !x.add).length; const left = rows.length - nDone;
  const subs = { calendar: ahead.length ? _t('{0} event{1} today', ahead.length, ahead.length === 1 ? '' : 's') : _t('Nothing left today'), chores: !rows.length ? _t('None today') : left ? _t('{0} left today', left) : _t('All done today'), grocery: groceryLeft ? _t('{0} item{1} to buy', groceryLeft, groceryLeft === 1 ? '' : 's') : _t('All clear'), meals: dinner ? `${dinner.label}: ${planName(dinner.p)}` : _t('Not planned yet'), lists: _t('{0} active lists', nLists), rewards: _t('See your stars') };
  const tiles = hearth.HOME_SHORTCUTS.map(([key, label, ic, target]) => `<a class="wh-tile ${key === 'rewards' ? 'reward-tile' : ''}" href="#/${target}" data-act="home-shortcut" data-v="${key}"><span class="wh-ic" aria-hidden="true">${icon(ic, 38)}</span><b>${label}</b><span class="wh-sub">${esc(subs[key])}</span></a>`).join('');
  const people = `<div class="home-people" role="group" aria-label="${_t('Today for')}">${[FAMILY, ...members()].map((m) => `<button type="button" data-act="home-who" data-v="${esc(m.id)}" aria-pressed="${person === m.id}"><span class="person-initial" aria-hidden="true">${personSymbol(m)}</span><span>${esc(m.name)}</span></button>`).join('')}</div>`;
  const dueTasks = rows.filter((x) => !x.done && choreview.cleanTime(x.c.time)).map((x) => { return { min: toMinS(choreview.cleanTime(x.c.time)), html: tRow(fmtTime(choreview.cleanTime(x.c.time)), 'var(--terra)', esc(x.c.title), `href="#/chores" title="${esc(x.k.name)}"`, 'a') }; });
  const dayRows = [...ahead.map((e) => ({ min: e.allDay ? -1 : toMinS(e.start), html: evRow(e, t) })), ...dueTasks].sort((a, b) => a.min - b.min);
  const open = localStorage.getItem(HOME_MORE_KEY) === '1';
  const quotes = [
    _t('Small steps make calm homes.'),
    _t('One clear day at a time.'),
    _t('The little things add up.'),
    _t('Together is better.'),
    _t('A quiet plan, a peaceful home.'),
    _t('Start with what matters most.'),
    _t('Family first, always.'),
  ];
  const dayQuote = quotes[new Date().getDate() % quotes.length];
  const todayCard = `<section class="x-card hearth-today"><header class="x-head"><h2>${_t('{0} Today', icon('leaf', 22))}</h2></header><div class="x-body">${dayRows.length ? dayRows.map((x) => x.html).join('') : upRows}</div></section>`;
  return `<div class="x-wrap wh-home"><div class="home-welcome">${people}<section class="wh-hello"><h1>${greeting()}, ${greetingWho()}</h1><p>${esc(dayQuote)}</p><span class="home-date">${esc(fmtDate(t, { weekday: 'long', month: 'long', day: 'numeric' }))}</span></section></div>
    ${alert ? `<div class="x-alert" role="status">${esc(alert)}</div>` : ''}${todayCard}
    <nav class="wh-tiles" aria-label="${_t('Daily essentials')}">${tiles}</nav>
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
  const ms = plannedOn(t); const dinner = ms.find((m) => (m.slot === 'dinner' || /dinner|supper/i.test(m.label))) || ms[ms.length - 1];
  const toBuy = store.list('grocery').filter((g) => !g.done).length;
  return `<div class="sv">
    <section class="sv-hello"><h2>${_t('Hi{0}', who ? ' ' + esc(who.name) : _t(', everyone'))}</h2></section>
    <div class="sv-people" role="group" aria-label="${_t('Who is this?')}">${[FAMILY, ...members()].map(chip).join('')}</div>
    <a class="sv-card plain" href="#/calendar"><h3>${_t('Today')}</h3>${evs.length ? evs.slice(0, 4).map((e) => `<span class="sv-line"><b>${e.allDay ? _t('All day') : esc(fmtTime(e.start))}</b><span>${esc(e.title)}</span></span>`).join('') : `<span class="sv-line">${_t('Nothing else today.')}</span>`}</a>
    ${kid || (!who && kids().length) ? `<section class="sv-card"><h3>${kid ? _t('My chores') : _t('Today’s chores')}</h3>${rows.length ? rows.map(choreRow).join('') : `<span class="sv-line">${_t('No chores today.')}</span>`}</section>` : ''}
    ${kid ? `<a class="sv-card terra sv-row" href="#/chores" data-act="home-shortcut" data-v="chores"><span class="sv-emo" aria-hidden="true">⭐</span><span><h3>${_t('My stars')}</h3><span class="sv-big">${starsOf(who.id)}</span></span></a>
    <a class="sv-card plain sv-row" href="#/chores" data-act="home-shortcut" data-v="badges"><span class="sv-emo" aria-hidden="true">🏅</span><span><h3>${_t('My badges')}</h3><span class="sv-big">${badgeShelf(who.id).length}</span></span></a>` : ''}
    <a class="sv-card sv-row" href="#/meals"><span class="sv-emo" aria-hidden="true">🍽️</span><span><h3>${_t('What’s for dinner')}</h3><span class="sv-big">${dinner ? esc(planName(dinner.p)) : _t('Not planned yet')}</span></span></a>
    ${kid ? '' : `<a class="sv-card plain sv-row" href="#/lists"><span class="sv-emo" aria-hidden="true">🛒</span><span><h3>${_t('Shopping')}</h3><span class="sv-big">${toBuy ? _t('{0} to buy', toBuy) : _t('All clear')}</span></span></a>`}
    ${bdMayUse() ? `<a class="sv-card plain sv-row" href="#/brain"><span class="sv-emo" aria-hidden="true">🎤</span><span><h3>${_t('Brain Dump')}</h3><span class="sv-big">${kid ? _t('Ask about my chores') : _t('Talk or type')}</span></span></a>` : ''}
    <button type="button" class="wh-more" data-act="simple-off">${_t('Show everything')}</button></div>`;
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
  const morningCard = mp.on && new Date().getHours() < 14 ? `<section class="card morning-card" ${cardAttrs('morning')}><h2><span class="h-ic">${icon('sparkles', 20)}</span>${_t('Today at a glance')}</h2><p class="small" style="margin:0">${esc(morningText())}</p></section>` : '';
  return `${morningCard}
  <section class="hello"><h2>${greeting()}, ${greetingWho()} 👋</h2>
    <p>${evs.length ? _t('{0} thing{1} on today', evs.length, evs.length > 1 ? 's' : '') : _t('Nothing on the calendar today')}${groceryLeft ? ' ' + _t('· {0} on the grocery list', groceryLeft) : ''}</p></section>
  <div class="grid dash">
    <section class="card today-card" aria-labelledby="h-today" ${cardAttrs('today')}>
      <h2 id="h-today"><span class="h-ic">${icon('calendar', 20)}</span>${_t('Today')}</h2>
      <div class="ev-list">${jl.map(jRow).join('')}${evs.map((o) => eventRow(o)).join('') || (jl.length ? '' : `<p class="empty">${_t('A quiet day. Tap + to add something.')}</p>`)}</div>
      ${tomorrow.length ? `<p class="small muted ev-sub">${_t('Tomorrow')}</p><div class="ev-list">${tomorrow.slice(0, 3).map((o) => eventRow(o)).join('')}</div>` : ''}
    </section>
    ${leftoversCard(true)}
    ${datesCard()}
    ${kosher() ? `<section class="card shabbos-card" aria-labelledby="h-shab" ${cardAttrs('shabbos')}>
      <h2 id="h-shab"><span class="h-ic">${icon('sparkles', 20)}</span>${_t('Shabbos')}</h2>
      ${!sh ? `<p class="muted">${_t('Loading times…')}</p>` : sh.error ? `<p class="muted">${_t('Couldn’t load Shabbos times right now.')}</p>` : `
        <div class="muted small">${_t('Candle lighting{0}', sh.candlesDate ? ' · ' + esc(fmtDate(sh.candlesDate, { weekday: 'long', month: 'short', day: 'numeric' })) : '')}</div>
        <div class="big">${esc(sh.candles || '—')}</div>
        <div class="row wrap" style="margin-top:10px;gap:14px">
          ${sh.havdalah ? `<div><div class="muted small">${_t('Havdalah')}</div><b>${esc(sh.havdalah)}</b></div>` : ''}
          ${sh.parsha ? `<div><div class="muted small">${_t('Parsha')}</div><b>${esc(parshaName(sh.parsha))}</b></div>` : ''}
        </div>
        <p class="small muted" style="margin:10px 0 0">${esc(sh.location || 'University Heights 44118')}</p>`}
    </section>` : ''}
    ${upcoming.length ? upcoming.map((h) => `<section class="card hol-mini" ${cardAttrs('holiday', _t('{0}. Open Holidays', h.name))}><h2><span class="h-ic">${icon('party', 20)}</span>${esc(h.name)}</h2><p class="small muted" style="margin:0">${esc(holidayWhen(h))}${(() => { const n = store.list('mealPlan').filter((x) => x.holidayId === h.id && !x.deleted).length; return n ? ' ' + _t('· {0} meal{1} planned', n, n > 1 ? 's' : '') : ''; })()}</p></section>`).join('') : ''}
    <section class="card" aria-labelledby="h-money" ${cardAttrs('money')}>
      <h2 id="h-money"><span class="h-ic">${icon('wallet', 20)}</span>${_t('Money')}</h2>
      ${moneyMini(snap)}
    </section>
    <section class="card span2 chores-mini" aria-labelledby="h-chores" ${cardAttrs('chores')}>
      <h2 id="h-chores"><span class="h-ic">${icon('star', 20)}</span>${_t('Today\'s chores')}</h2>
      ${ks.length ? `<div class="kid-minis">${ks.map((k) => kidChoresMini(k, t)).join('')}</div>` : `<p class="empty">${_t('Add your kids in Settings to start a chore chart.')}</p>`}
    </section>
    <section class="card" aria-labelledby="h-meals" ${cardAttrs('meals')}>
      <h2 id="h-meals"><span class="h-ic">${icon('utensils', 20)}</span>${_t('This week\'s meals')}</h2>
      ${mealDays.length ? `<div class="meals-mini">${mealDays.map(([d, list]) => `<div class="mm-day ${d === t ? 'today' : ''}"><span class="d">${d === t ? _t('Today') : DOW[dow(d)]}</span><div class="mm-list">${list.map(({ label, p }) => `<div class="mm-row"><span class="mm-slot">${esc(label)}${p.time ? ' · ' + esc(fmtTime(p.time)) : ''}</span><span class="mm-names">${esc(planName(p))}</span></div>`).join('')}</div></div>`).join('')}</div>` : `<p class="empty">${_t('Nothing planned this week yet.')}</p>`}
    </section>
    ${todosLeft.length ? `<section class="card" aria-labelledby="h-todo" ${cardAttrs('todos')}><h2 id="h-todo"><span class="h-ic">${icon('list', 20)}</span>${_t('To-dos')}</h2><ul class="items todo-list">${todosLeft.slice(0, 5).map(todoRow).join('')}</ul></section>` : ''}
  </div>`;
}
// Home: a compact row per kid (progress + stars) with tap-to-toggle chore chips.
function kidChoresMini(k, day) {
  const cs = choresFor(k.id, day); const done = cs.filter((c) => choreDone(c.id, day, k.id)).length;
  const pct = cs.length ? Math.round((done / cs.length) * 100) : 0;
  return `<div class="kid-mini" style="--kid:${k.color}">
    <div class="km-head"><span class="avatar sm" style="background:${k.color}">${avatarSymbol(k)}</span>
      <div class="km-meta"><b>${esc(k.name)}</b><div class="km-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${cs.length}" aria-valuenow="${done}" aria-label="${_t('{0}: {1} of {2} done', esc(k.name), done, cs.length)}"><span style="width:${pct}%"></span></div></div>
      <span class="km-count">${done}/${cs.length}</span><span class="stars sm">⭐ ${starsOf(k.id)}</span></div>
    ${cs.length ? `<div class="km-chips">${cs.map((c) => { const d = choreDone(c.id, day, k.id); return `<button class="chore-chip ${d ? 'done' : ''}" data-act="toggle-chore" data-id="${c.id}" data-person="${esc(k.id)}" data-day="${day}" aria-pressed="${!!d}"><span class="emo" aria-hidden="true">${esc(c.emoji || '⭐')}</span><span class="t">${esc(c.title)}</span>${streakHtml(c)}<span class="v">${d ? '✓' : '+' + rout.choreStars(c)}</span></button>`; }).join('')}</div>` : `<p class="small muted" style="margin:6px 0 0">${_t('No chores today.')}</p>`}
  </div>`;
}
function moneyMini(snap) {
  if (!snap) return `<p class="empty">${ui.moneyErr ? esc(ui.moneyErr) : _t('Loading…')}</p>`;
  const low = ynab.lowCategories(snap).slice(0, 3);
  return `${snap.live ? '' : `<span class="pill" style="background:var(--gold-soft)">${_t('Demo data')}</span>`}
    <div class="grid two" style="margin-top:8px;gap:10px">
      <div class="stat"><span class="muted small">${_t('Ready to assign')}</span><span class="n">${money(snap.readyToAssign)}</span></div>
      <div class="stat"><span class="muted small">${_t('Spent this month')}</span><span class="n">${money(-snap.activity)}</span></div>
    </div>
    ${low.length ? `<div class="grid" style="gap:6px;margin-top:12px">${low.map((c) => `<div class="alert ${c.level}"><span>${c.level === 'over' ? '🔴' : '🟠'}</span><span style="flex:1"><b>${esc(c.name)}</b> <span class="small muted">${c.level === 'over' ? _t('overspent') : _t('running low')}</span></span><span class="amt ${c.available < 0 ? 'neg' : ''}">${money(c.available)}</span></div>`).join('')}</div>` : `<p class="small muted">${_t('All categories look healthy.')}</p>`}`;
}

// ---------------------------------------------------------------- chores
function kidChores(k, day, compact = false) {
  const cs = choresFor(k.id, day);
  return `<div class="card kid-card" style="--kid:${k.color};box-shadow:none;border:1px solid var(--line)">
    <div class="row" style="margin-bottom:10px"><span class="avatar" style="background:${k.color}">${avatarSymbol(k)}</span><b style="flex:1;font-size:1.1rem">${esc(k.name)}</b><span class="stars">⭐ ${starsOf(k.id)}</span></div>
    <div class="grid" style="gap:8px">${cs.map((c) => { const d = choreDone(c.id, day, k.id); return `<button class="chore-btn ${d ? 'done' : ''}" data-act="toggle-chore" data-id="${c.id}" data-person="${esc(k.id)}" data-day="${day}" aria-pressed="${!!d}"><span class="emo" aria-hidden="true">${esc(c.emoji || '⭐')}</span><span class="t">${esc(c.title)}</span><span class="v">${d ? '✓' : '+' + rout.choreStars(c) + '★'}</span></button>`; }).join('') || `<p class="empty">${_t('No chores today{0}.', compact ? '' : ' ' + _t('— tap + to add one'))}</p>`}</div>
  </div>`;
}
// Household tools stay inside the original screens and encrypted document.
const EXPORT_FONT = '/__l5e/assets-v1/f1b02a44-4961-4e96-926e-f54cf75a81b5/DejaVuSans.ttf';
const localDatetime = ms => { const d=new Date(ms); return `${iso(d)}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; };
const kindChips = (attr, selected='') => kosher() ? `<div class="chips">${[['',_t('All')],['meat',_t('Meat')],['dairy',_t('Dairy')],['pareve',_t('Pareve')]].map(([k,l])=>`<button type="button" class="pill ${selected===k?'sel':''}" ${attr}="${k}" ${(attr==='data-lib-kind' || attr==='data-recipe-shelf-kind')?`data-act="recipe-kind" data-kind="${k}"`:''}>${l}</button>`).join('')}</div>` : '';
function completeTodo(t) { if(!t)return; const next=!t.done && hh.nextTodo(t,today()); store.upsert('todos',{...t,done:!t.done}); if(next && !store.get('todos',next.id))store.upsert('todos',next); }
const listTools = id => `<span class="list-tools">${route() === 'lists' && ui.listOpen ? '' : `<button type="button" class="icon-btn" data-act="share-list" data-id="${esc(id)}" aria-label="${_t('Share/Export {0}', esc(exportName(id)))}" title="${_t('Share/Export')}">${icon('share',22)}</button>`}<button type="button" class="btn small ghost" data-act="save-template" data-id="${esc(id)}">${_t('Save as template')}</button></span>`;
function listRows(id) { return id==='todos' ? store.list('todos').filter(mainTodo) : id.startsWith('hol:') ? store.list('todos').filter(t=>t.listId===id) : store.list('grocery').filter(g=>onList(g,id)); }
function exportName(id) { return id==='todos'?_t('To-dos'):id==='grocery'?_t('Groceries'):id.startsWith('hol:')?(store.list('holidays').find(h=>hol.holListId(h.id)===id)?.name || _t('Holiday preparation')):clists.listName(id,store.list('lists')) || _t('List'); }
function shareExport(ids, template=null) {
  let blob=null, preparing=0; const getLists=include => template ? [exports.snapshot(template.name,template.items,true)] : ids.map(id=>exports.snapshot(exportName(id),listRows(id).map(r=>({...r,assignee:member(r.who)?.name || ''})),include));
  const d=sheet(`<h2>${_t('Share/Export')}</h2><p class="small muted">${_t('Send a snapshot, not a live link.')}</p>${template?'':`<label class="check"><input type="checkbox" name="include">${_t('Include completed items')}</label>`}<button type="button" class="btn" data-share-text>${_t('Share as text')}</button><button type="button" class="btn" data-copy-text>${_t('Copy text')}</button><button type="button" class="btn primary" data-pdf>${_t('Share or save PDF')}</button><p role="status" data-export-status></p><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>${_t('Close')}</button></div>`,()=>{});
  const lists=()=>getLists(!!d.querySelector('[name=include]')?.checked);
  d.querySelector('[data-share-text]').onclick=()=>{ const text=exports.textExport(lists()); if(navigator.share) navigator.share({text,title:_t('Home Base lists')}).catch(e=>{if(e.name!=='AbortError')toast(_t('Use Copy text instead'));}); else navigator.clipboard.writeText(text).then(()=>toast(_t('Copied'))).catch(()=>toast(_t('Use Copy text'))); };
  d.querySelector('[data-copy-text]').onclick=()=>navigator.clipboard.writeText(exports.textExport(lists())).then(()=>toast(_t('Copied'))).catch(()=>{ const ta=document.createElement('textarea');ta.value=exports.textExport(lists());d.querySelector('form').append(ta);ta.select();toast(_t('Select and copy the text')); });
  const pdfButton=d.querySelector('[data-pdf]'), status=d.querySelector('[data-export-status]');
  const prepare=async()=>{ const own=++preparing; blob=null; pdfButton.disabled=true; pdfButton.textContent=_t('Share or save PDF'); status.textContent=_t('Preparing PDF…'); try { const next=await exports.pdfExport(lists(),EXPORT_FONT); if(own!==preparing)return; blob=next; pdfButton.disabled=false; status.textContent=''; }catch(e){ if(own!==preparing)return; pdfButton.disabled=false; pdfButton.textContent=_t('Try PDF again'); status.textContent=e.message; } };
  pdfButton.onclick=()=>{ if(blob)exports.deliver(blob,_t('Home Base lists.pdf')); else prepare(); };
  d.querySelector('[name=include]')?.addEventListener('change',prepare);
  prepare();
}
function templatesCard() { const ts=tpl.allTemplates(store.doc.templates);return `<section class="templates-section" aria-label="${_t('Templates')}"><h2>${_t('Templates')}</h2>${ts.map(t=>`<div class="list-row template-row"><button type="button" class="template-open" data-act="edit-template" data-id="${esc(t.id)}" aria-label="${_t('Open {0} template', esc(t.name))}"><span class="lr-ic" aria-hidden="true">${icon(t.pantry?'basket':'clipboard',30)}</span><span class="lr-t"><b>${esc(t.name)}</b></span></button><button type="button" class="btn small" data-act="use-template" data-id="${esc(t.id)}">${_t('Use template {0}##button', icon('chevron',18))}</button></div>`).join('')}<button type="button" class="btn primary" data-act="new-template">${_t('New template')}</button></section>`; }
function templateSheet(t) { const isNew=!t; const d=sheet(`<h2>${isNew?_t('New template'):_t('Edit template')}</h2><label class="field">${_t('Template name')} <input name="name" value="${esc(t?.name||'')}" required maxlength="24"></label><label class="field">${_t('Items (one per line)')} <textarea name="items" rows="9">${esc(t?.items.map(i=>i.name).join('\n')||'')}</textarea></label>${t?`<div class="template-actions"><button type="button" class="btn primary" data-template-use>${_t('Use template')}</button>${t.pantry?`<button type="button" class="btn" data-template-check>${_t('Run check')}</button>`:''}<button type="button" class="icon-btn" data-template-export aria-label="${_t('Share/Export template')}">${icon('share',22)}</button></div>`:''}<div class="sheet-actions">${t?`<button class="btn danger" value="delete" formnovalidate>${_t('Delete template')}</button>`:''}<button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save template')}</button></div>`,(f,act)=>{if(act==='delete'){if(!confirm(_t('Delete “{0}” template? Existing copies stay.', t.name)))return false;deleteWithUndo('templates',t.id);return;} const names=String(f.get('items')||'').split('\n').map(name=>name.trim()).filter(Boolean);const items=names.map(name=>({...t?.items.find(i=>i.name===name),name})); const result=isNew?tpl.makeTemplate(f.get('name'),store.doc.templates,items,uid()):{template:{...t,name:String(f.get('name')).trim(),items,starter:false}}; if(result.error){toast(result.error);return false;}store.upsert('templates',result.template);});d.querySelector('[data-template-use]')?.addEventListener('click',()=>{d.close();useTemplateSheet(t.id);});d.querySelector('[data-template-check]')?.addEventListener('click',()=>{d.close();pantrySheet(t.id);});d.querySelector('[data-template-export]')?.addEventListener('click',()=>{d.close();shareExport([],t);}); }
function saveTemplateSheet(id) { sheet(`<h2>${_t('Save as template')}</h2><label class="field">${_t('Template name')} <input name="name" value="${esc(exportName(id))}" required maxlength="24"></label><p class="small muted">${_t('Saves the items, not their ticks or dates.')}</p><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save template')}</button></div>`,f=>{const result=tpl.makeTemplate(f.get('name'),store.doc.templates,listRows(id),uid());if(result.error){toast(result.error);return false;}store.upsert('templates',result.template);}); }
function copyTemplate(t,name) { const r=clists.makeList(name,store.list('lists'),uid());if(r.error){toast(r.error);return null;}store.upsert('lists',{...r.list,fromTemplate:t.id});for(const i of tpl.copyItems(t,r.list.id,uid))store.upsert('grocery',i);return r.list; }
function useTemplateSheet(id) { const t=tpl.allTemplates(store.doc.templates).find(t=>t.id===id);if(!t)return;sheet(`<h2>${_t('Use {0}', esc(t.name))}</h2><label class="field">${_t('New list name')} <input name="name" value="${esc(t.name)}" maxlength="24" required></label><p class="small muted">${_t('Your original template stays unchanged.')}</p><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Create copy')}</button></div>`,f=>{const l=copyTemplate(t,f.get('name'));if(!l)return false;openListPage(l.id);}); }
function pantryPref() { return store.get('notificationPrefs','pantry:'+push.deviceId()) || {}; }
function pantrySheet(id='tpl-pantry') {const t=tpl.allTemplates(store.doc.templates).find(t=>t.id===id);if(!t)return;const pref=pantryPref();const d=sheet(`<h2>${_t('{0} check', esc(t.name))}</h2><p class="small muted">${_t('Tick what you need. Your template stays unchanged.')}</p>${t.items.map((i,n)=>`<label class="check item"><input type="checkbox" name="needed" value="${n}">${esc(i.name)}</label>`).join('')}<details><summary>${_t('Weekly nudge')}</summary><label class="check"><input type="checkbox" name="nudge" ${pref.on?'checked':''}>${_t('Remind me weekly on this device')}</label><label class="field">${_t('Day')} <select name="nudgeDay">${DOW_LONG.map((day,n)=>`<option value="${n}" ${Number(pref.day??4)===n?'selected':''}>${day}</option>`).join('')}</select></label><label class="field">${_t('Time')} <input type="time" name="nudgeTime" value="${esc(pref.time||'10:00')}"></label></details><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save" data-needed-label>${_t('Add 0 to Groceries')}</button></div>`,f=>{addGrocery(f.getAll('needed').map(n=>t.items[Number(n)].name),'','grocery');store.upsert('notificationPrefs',{id:'pantry:'+push.deviceId(),on:!!f.get('nudge'),day:Number(f.get('nudgeDay')),time:String(f.get('nudgeTime')||'10:00')});if(f.get('nudge'))enablePush(true);toast(_t('Pantry check saved'));});d.addEventListener('change',()=>d.querySelector('[data-needed-label]').textContent=_t('Add {0} to Groceries', d.querySelectorAll('[name=needed]:checked').length)); }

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
      if (t.k === 'todos') { const td = store.list('todos').filter((x) => !x.done && (!x.listId || !x.listId.startsWith('hol:'))); const due = td.filter((x) => x.due && x.due <= today()).length; sub = due ? _t('{0} due', due) : _t('{0} open', td.length); ic = 'check-circle'; }
      else { const open = all.filter((g) => !g.done && onList(g, t.k)); const fr = open.filter((g) => glist.sourcesOf(g).length).length; sub = _t('{0} open{1}', open.length, fr ? ' ' + _t('· {0} from recipes', fr) : ''); if (!t.custom || shopstores.storeOf((lrows.find((l) => l.id === t.k) || {}).store)) ic = 'basket'; }
      const selected = !!ui.listMulti?.has(t.k);
      return `<button type="button" class="list-row${ui.exportMode ? ' selecting' : ''}" data-act="${ui.exportMode ? 'export-select' : 'list-tab'}" data-id="${esc(t.k)}" data-v="${esc(t.k)}" ${ui.exportMode ? `role="checkbox" aria-checked="${selected}" aria-label="${_t('Select {0} for sharing', esc(listName(t.label)))}"` : t.custom ? 'data-custom="1"' : ''}><span class="lr-ic" aria-hidden="true">${ui.exportMode ? `<span class="list-select-circle${selected ? ' selected' : ''}">${selected ? icon('check',20) : ''}</span>` : icon(ic, 30)}</span><span class="lr-t"><b>${esc(listName(t.label))}</b><small>${esc(sub)}</small></span>${ui.exportMode ? '' : icon('chevron', 18)}</button>`;
    };
    const ordered = [...tabs.filter((t) => t.k === 'todos'), ...tabs.filter((t) => t.k !== 'todos')];
    const create = ui.newList ? `<form class="new-list-card" data-form="new-list"><h2>${_t('Create a new list')}</h2>
      <label class="nl-name" for="nl-name">${_t('Name')}</label><input type="text" id="nl-name" name="name" maxlength="${clists.NAME_MAX}" placeholder="${_t('e.g. Weekend supplies')}" autocomplete="off" enterkeyhint="done" required>
      ${storePicker(ui.newListStore || '')}<button class="btn primary page-action" type="submit">${_t('Save list')}</button></form>` : '';
    return `<div class="x-wrap lists-hub" role="group" aria-label="${_t('Lists')}">${ordered.map(rowOf).join('')}<button type="button" class="btn primary page-action" data-act="new-list" aria-expanded="${!!ui.newList}">${_t('{0} New list', icon('plus', 20))}</button>${create}${templatesCard()}</div>`;
  }
  return `<div class="x-wrap list-detail">${custom ? viewGrocery(custom.id) : tab === 'grocery' ? viewGrocery() : viewTodos()}</div>`;
}
// Tasks (was Chores). Esti, Nov 9: each kid's day as one timeline (routines + chores, a small AM/PM by each time),
// "Anytime today" for tasks with no time, reward rings at the bottom; Everyone = the family timeline with kid badges;
// a Kid mode button = one big step at a time. Emoji before the name only when one was chosen (Nov 8 rule).
// Routines (Dec 30): a chore stands on its own or belongs to a routine (routines.js). Old routines, which were one chore
// with typed-in steps, are split once; a device that has not updated yet can still send one, so this runs after a sync too.
function pruneStepTicks() { const kept = choreview.pruneTicks(store.doc.stepTicks || [], today()); if (kept.length !== (store.doc.stepTicks || []).length) store.doc.stepTicks = kept; }
function migrateRoutines() {
  const next = rout.splitOldRoutines(store.doc, { today: today(), isKid, kinds: (c) => ['kitchen', 'challah', 'guest'].filter((k) => badges.matchesWord(k, c)) });
  if (next) { Object.assign(store.doc, next); store.changed(); }
}
function timeHtml(v) { const f = choreview.fmtTime(v); return f ? `<span class="tl-time">${esc(f.t)}<small>${f.ap}</small></span>` : ''; }
// Tasks, Option 1 top + Option 3 body (Esti, Dec 19): people pills, a dark progress box, then By Person | By Schedule |
// Done with clean person-grouped cards. Emoji only when one was chosen (choreview.choreEmoji): no default star, no gap.
// Keep the owner visible without repeating names in every subtitle.
function chorePersonIcons(c, k) {
  const shared = choreview.completionMode(c) === 'any' && choreview.assigneesOf(c).length > 1;
  const people = shared ? choreview.assigneesOf(c).map((id) => member(id)).filter(Boolean) : [k];
  const label = people.map((m) => m.name).join(', ') || _t('Everyone');
  return `<span class="chore-people${shared ? ' shared' : ''}" role="group" aria-label="${esc(shared ? _t('Up for grabs:') + ' ' : _t('Assigned to:') + ' ')}${esc(label)}" title="${esc(label)}">${people.slice(0, 3).map((m) => `<span class="avatar chore-person" role="img" aria-label="${esc(m.name)}" style="background:${esc(m.color || 'var(--family)')}">${m.id ? avatarSymbol(m) : icon('everyone', 22)}</span>`).join('')}${people.length > 3 ? `<span class="avatar chore-person chore-person-more" aria-hidden="true">+${people.length - 3}</span>` : ''}</span>`;
}
// `inside` = shown in its routine's card, which already names the person and the time.
function xTaskRow({ c, k, done, personId = '' }, t, showWho, inside = null) {
  const emo = choreview.choreEmoji(c); const tm = choreview.fmtTime(c.time);
  const late = c.freq === 'once' && c.date < t && !done; const grabs = choreview.completionMode(c) === 'any' && choreview.assigneesOf(c).length > 1;
  const when = done ? (inside ? '' : _t('Done')) : late ? _t('Overdue · {0}', esc(fmtTodoDate(c.date))) : inside && choreview.cleanTime(c.time) === inside.time ? '' : tm ? `${esc(tm.t)} ${tm.ap}` : _t('Anytime');
  const sub = [when, c.freq === 'once' && !late ? _t('One-time') : '', showWho && grabs && !inside ? _t('Up for grabs') : ''].filter(Boolean).join(' · ') + streakHtml(c);
  const n = inside && choreview.assigneesOf(c).some(isKid) ? rout.choreStars(c) : 0;
  return `<div class="x-row task-row ${inside ? 'sub-chore ' : ''}${done ? 'done' : ''}" style="--who:${k.color}">${xCheck(`data-act="toggle-chore" data-id="${esc(c.id)}" data-person="${esc(personId)}" data-day="${t}"`, done, `${c.title}${done ? _t(', done') : ''}`)}${emo ? `<span class="x-emo" aria-hidden="true">${esc(emo)}</span>` : ''}<span class="x-main"><span class="x-t">${esc(c.title)}</span>${sub ? `<span class="x-s">${sub}</span>` : ''}</span>${n ? `<span class="sub-stars">${icon('star', 14)} ${n}</span>` : ''}${inside ? '' : chorePersonIcons(c, k)}<button type="button" class="ch-edit" data-act="edit-chore" data-id="${esc(c.id)}" aria-label="${_t('Edit {0}', esc(c.title))}">${icon('chevron', 18)}</button></div>`;
}
function chorePeriodBar(t) {
  const period = ui.chorePeriod === 'week' ? 'week' : 'day';
  const day = ui.choreDay || t;
  const week = ui.choreWeek || startOfWeek(t);
  const label = period === 'day'
    ? fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric' })
    : `${fmtDate(week, { month: 'short', day: 'numeric' })} – ${fmtDate(addDays(week, 6), { month: 'short', day: 'numeric' })}`;
  return `<div class="chore-period"><div class="chore-period-tabs">${xSeg('chore-period', period, [['day', _t('Day')], ['week', _t('Week')]], _t('View chores by'))}</div><div class="chore-period-nav"><button type="button" data-act="chore-move" data-v="-1" aria-label="${period === 'day' ? _t('Previous day') : _t('Previous week')}">${icon('chevron-left', 18)}</button><button type="button" class="chore-period-current" data-act="chore-today" aria-label="${period === 'day' ? _t('Go to today') : _t('Go to this week')}">${esc(label)}</button><button type="button" data-act="chore-move" data-v="1" aria-label="${period === 'day' ? _t('Next day') : _t('Next week')}">${icon('chevron', 18)}</button></div></div>`;
}

function routineCard(b, t) {
  const { routine: r, rows, done, k } = b; const emo = choreview.choreEmoji(r); const tm = choreview.fmtTime(b.c.time); const n = rows.filter((x) => x.done).length; const open = !ui.routineShut?.has(b.key); const first = rows[0].c;
  const grabs = choreview.completionMode(first) === 'any' && choreview.assigneesOf(first).length > 1;
  const sub = [tm ? `${esc(tm.t)} ${tm.ap}` : '', _t('{0} of {1} done', n, rows.length), grabs ? _t('Up for grabs') : ''].filter(Boolean).join(' · ');
  return `<section class="x-card routine-card" aria-label="${esc(r.title)}"><div class="routine-head"><button type="button" class="routine-fold${open ? ' open' : ''}" data-act="chore-open" data-id="${esc(b.key)}" aria-expanded="${open}"><span class="routine-ic" aria-hidden="true">${emo ? esc(emo) : icon('list', 26)}</span><span class="x-main"><span class="x-t">${esc(r.title)}</span><span class="x-s">${sub}</span></span>${icon('chevron', 18)}</button>${chorePersonIcons(first, k)}<button type="button" class="ch-edit" data-act="edit-routine" data-id="${esc(r.id)}" aria-label="${_t('Edit {0}', esc(r.title))}">${icon('edit', 18)}</button></div>
    ${open ? `<div class="sub-chores" role="group" aria-label="${_t('Chores in {0}', esc(r.title))}">${rows.map((x) => xTaskRow(x, t, false, b.c)).join('')}</div>
    <button type="button" class="routine-all" data-act="routine-all" data-id="${esc(r.id)}" data-key="${esc(b.key)}" data-day="${t}">${done ? _t('Undo routine') : _t('Mark whole routine done')}</button>` : ''}</section>`;
}
// One list: chores on their own share a card, each routine has its own.
function choreListHtml(list, t, many) {
  let html = ''; let run = [];
  const flush = () => { if (run.length) html += `<section class="x-card task-list">${run.join('')}</section>`; run = []; };
  for (const b of list) if (b.routine) { flush(); html += routineCard(b, t); } else run.push(xTaskRow(b.rows[0], t, many));
  flush(); return html;
}
function choreSorter(shown, many) {
  const view = ui.taskView === 'schedule' ? 'schedule' : 'person';
  return { view, order: (rows) => { const list = choreBlocks(rows); return rout.visibleBlocks(many && view === 'person' ? shown.flatMap((k) => rout.byTime(list.filter((b) => b.k.id === k.id))) : rout.byTime(list), ui.choreShowCompleted); } };
}
// Grouping is one small choice above the list, next to the filter.
const choreToolbar = (many, view) => `<div class="chore-view-toolbar"><div class="task-sort">${many ? `<button type="button" data-act="task-view" data-v="${view === 'person' ? 'schedule' : 'person'}" aria-label="${_t('Sorted {0}. Change', view === 'person' ? _t('by person') : _t('by time'))}">${view === 'person' ? _t('By person') : _t('By time')} ${icon('chevron', 14)}</button>` : ''}</div>${choreCompletedControl()}</div>`;

function choreCompletedControl() {
  return `<div class="chore-filter-wrap"><button type="button" class="icon-btn chore-filter-button${ui.choreShowCompleted ? ' active' : ''}" data-act="chore-filter-open" aria-label="${_t('Chore filters')}" aria-expanded="${ui.choreFiltersOpen}" aria-controls="chore-filter-options">${icon('filter', 20)}</button>${ui.choreFiltersOpen ? `<div id="chore-filter-options" class="chore-filter-options" role="group" aria-label="${_t('Chore filter options')}"><label><input type="checkbox" data-act="chore-show-completed" ${ui.choreShowCompleted ? 'checked' : ''}> ${_t('Show completed')}</label></div>` : ''}</div>`;
}
function tasksBento(ks, shown, all, sel, t) {
  const nDone = all.filter((r) => r.done).length; const pct = all.length ? Math.round((nDone / all.length) * 100) : 0;
  const pills = whoRow(_t('Whose chores'), 'chore-kid', 'v', [{ id: '', name: _t('Everyone') }, ...ks], (m) => sel === m.id);
  const dayLabel = t === today() ? _t('Today') : fmtDate(t, { weekday: 'long', month: 'short', day: 'numeric' });
  const hero = `<section class="today-progress"><span class="tp-ic" aria-hidden="true">${icon('leaf', 28)}</span><div><h2>${esc(dayLabel)}</h2><p>${_t('{0} of {1} done', nDone, all.length)}</p>${xBar(pct)}</div></section>`;
  const many = !sel && shown.length > 1; const { view, order } = choreSorter(shown, many);
  const list = choreListHtml(order(all), t, many)
    || `<section class="x-card task-list"><p class="x-empty">${nDone ? (t === today() ? _t('All done for today 🎉') : _t('All done for this day 🎉')) : (t === today() ? _t('No chores today.') : _t('No chores on this day.'))}</p></section>`;
  return `${pills}${chorePeriodBar(t)}${hero}${choreToolbar(many, view)}${list}`;
}
function choreWeekBento(ks, shown, sel, t) {
  const week = ui.choreWeek || startOfWeek(t);
  const days = wplan.weekDays(week);
  const many = !sel && shown.length > 1; const { view, order } = choreSorter(shown, many);
  const allDays = days.map((day) => ({ day, rows: allChoreRows(day).filter((r) => !sel || r.personId === sel || (!r.personId && choreview.hasAssignee(r.c, sel))) }));
  const flat = allDays.flatMap((x) => x.rows);
  const nDone = flat.filter((r) => r.done).length; const pct = flat.length ? Math.round((nDone / flat.length) * 100) : 0;
  const pills = whoRow(_t('Whose chores'), 'chore-kid', 'v', [{ id: '', name: _t('Everyone') }, ...ks], (m) => sel === m.id);
  const hero = `<section class="today-progress"><span class="tp-ic" aria-hidden="true">${icon('leaf', 28)}</span><div><h2>${_t('This week')}</h2><p>${_t('{0} of {1} done', nDone, flat.length)}</p>${xBar(pct)}</div></section>`;
  const body = allDays.map(({ day, rows }) => {
    const title = day === t ? _t('Today') : fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric' });
    return `<section class="chore-week-day"><h3>${esc(title)}</h3>${choreListHtml(order(rows), day, many) || `<section class="x-card task-list"><p class="x-empty">${_t('No chores.')}</p></section>`}</section>`;
  }).join('');
  return `${pills}${chorePeriodBar(t)}${hero}${choreToolbar(many, view)}<div class="chore-week-list">${body}</div>`;
}

function viewChores() {
  const t = today();
  const ks = members(); const kk = kids();
  if (!ks.length) return `<div class="card"><p class="empty">${_t('Add your family in Settings to start their chores.')}</p></div>`;
  const rewards = store.list('rewards').sort((a, b) => a.cost - b.cost);
  const sel = choreview.pickKid(ui.choreKid, ks.map((k) => k.id));
  const profileKid = choreview.kidModeProfile(simpleWho(), ks);
  if (ui.taskSection === 'badges') return viewBadges(profileKid);
  if (profileKid) return viewKidMode(profileKid, t);
  const shown = sel ? ks.filter((k) => k.id === sel) : [...ks, EVERYONE];
  const day = ui.choreDay || t;
  const all = allChoreRows(day).filter((r) => !sel || r.personId === sel || (!r.personId && choreview.hasAssignee(r.c, sel)));
  const others = ui.chorePeriod === 'week' ? '' : choresNotToday(sel, day);
  const isRw = ui.taskSection === 'rewards';
  const kidShown = sel && isKid(sel) ? kk.filter((k) => k.id === sel) : kk;
  if (isRw) {
    // Board 12: a star tile per child (tap one to see only theirs), then one card per reward.
    const starTiles = `<div class="star-tiles" role="group" aria-label="${_t('Whose rewards')}">${kk.map((k) => `<button type="button" class="star-tile" data-act="chore-kid" data-v="${sel === k.id ? '' : esc(k.id)}" aria-pressed="${sel === k.id}"><span class="person-initial" aria-hidden="true">${personSymbol(k)}</span><b>${esc(k.name)}</b><span>${_t('{0} {1} star{2}', icon('star', 20), starsOf(k.id), starsOf(k.id) === 1 ? '' : 's')}</span></button>`).join('')}</div>`;
    return `<div class="x-wrap pg-rewards">${rewardTabs('rewards')}${starTiles}${rewardsCard(kidShown, rewards)}<a class="section-link" href="#/chores" data-act="task-section" data-v="tasks">${_t('{0} Chores and routines {1}', icon('broom', 20), icon('chevron', 18))}</a></div>`;
  }
  const body = ui.chorePeriod === 'week' ? choreWeekBento(ks, shown, sel, t) : tasksBento(ks, shown, all, sel, day);
  return `<div class="x-wrap pg-chores">${rewardTabs('tasks')}${body}
    <div class="chore-add"><button type="button" class="btn primary page-action" data-act="new-chore">${icon('plus', 20)} ${_t('Add chore')}</button><button type="button" class="btn page-action" data-act="new-routine">${icon('list', 20)} ${_t('Add routine')}</button></div>
    ${others ? `<section class="card ch-list"><div class="ch-other" style="margin:0">${others}</div></section>` : ''}
    <a class="section-link" href="#/chores" data-act="task-section" data-v="rewards">${_t('{0} See rewards and stars {1}', icon('star', 20), icon('chevron', 18))}</a>
    <a class="section-link" href="#/chores" data-act="task-section" data-v="badges">${_t('{0} See badges {1}', icon('award', 20), icon('chevron', 18))}</a></div>`;
}
// Kid mode: full screen, one step at a time, big picture, "I did it!".
function viewKidMode(k, t) {
  const rows = choresFor(k.id, t).map((c) => ({ c, k, personId: k.id, done: !!choreDone(c.id, t, k.id) }));
  const skip = ui.kidSkip || new Set();
  const q0 = rout.kidQueue(rows, store.list('routines'));
  const q = q0.filter((s) => !skip.has(s.key)).concat(q0.filter((s) => skip.has(s.key)));
  const s = q[0];
  const total = rows.length;
  const left = q0.length;
  const dots = Array.from({ length: Math.min(total, 12) }, (_, i) => `<span class="${i < total - left ? 'on' : ''}"></span>`).join('');
  return `<section class="kid-mode" style="--who:${k.color}">
    <div class="km-top"><button type="button" class="km-exit" data-act="kid-exit" aria-label="${_t('Exit kid mode')}">${icon('x', 22)}</button><b>${esc(k.name)}</b><button type="button" class="km-badges" data-act="task-section" data-v="badges" aria-label="${_t('My badges')}">🏅 ${badgeShelf(k.id).length}</button><span class="km-stars">⭐ ${starsOf(k.id)}</span></div>
    <div class="km-dots" aria-hidden="true">${dots}</div>
    ${s ? `<div class="km-card">
        <div class="km-emo" aria-hidden="true">${esc(s.emoji || '⭐')}</div>
        <div class="km-title">${esc(s.title)}</div>
        <div class="km-sub">${s.of ? _t('{0} · chore {1} of {2}', esc(s.routine), s.n, s.of) : _t('{0} left today', left)}</div>
      </div>
      <button type="button" class="km-did" data-act="kid-did" data-id="${esc(s.choreId)}" data-person="${esc(s.personId || '')}">${_t('I did it!')}</button>
      ${q.length > 1 ? `<button type="button" class="km-skip" data-act="kid-skip" data-id="${esc(s.choreId)}" data-person="${esc(s.personId || '')}">${_t('Skip for now')}</button>` : ''}`
    : `<div class="km-card"><div class="km-emo" aria-hidden="true">🎉</div><div class="km-title">${_t('All done!')}</div><div class="km-sub">${_t('Great job, {0}!', esc(k.name))}</div></div>
      <button type="button" class="km-did" data-act="kid-exit">${_t('Done')}</button>`}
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
      <button type="button" class="reward-main" data-act="edit-reward" data-id="${r.id}" aria-label="${_t('Edit {0}', esc(r.title))}"><span class="reward-ic" aria-hidden="true">${r.emoji ? esc(r.emoji) : icon('star', 26)}</span><span class="x-main"><span class="x-t">${esc(r.title)}</span><span class="x-s">${_t('{0} star{1}', r.cost, r.cost === 1 ? '' : 's')}</span></span></button>
      <div class="reward-kids">${forKids.map((k) => { const have = starsOf(k.id); const pct = choreview.ringPct(have, r.cost); const ok = pct >= 100;
        return ok ? `<button type="button" class="reward-redeem" data-act="redeem" data-id="${r.id}" data-kid="${k.id}" aria-label="${_t('{0} can get {1}', esc(k.name), esc(r.title))}">${one ? _t('Redeem') : _t('Redeem · {0}', esc(k.name))}</button>`
          : `<button type="button" class="reward-progress" data-act="redeem" data-id="${r.id}" data-kid="${k.id}" aria-label="${_t('{0} needs {1} more stars', esc(k.name), r.cost - have)}"><span>${_t('{0}{1} more star{2} to go', one ? '' : esc(k.name) + ' · ', r.cost - have, r.cost - have === 1 ? '' : 's')}</span>${xBar(pct)}</button>`; }).join('')}</div>
    </section>`;
  };
  const red = (s) => { const k = member(s.kidId); return `<li class="ch-row done" style="--who:${k?.color || 'var(--muted)'}"><span class="rw-tt" style="flex:1;min-width:0"><span class="ch-name">${esc(s.note || _t('Reward'))}</span><span class="rw-cost">${_t('{0} · {1} stars · {2}', esc(k?.name || ''), -s.stars, esc(fmtDate(s.date, { month: 'short', day: 'numeric' })))}</span></span><button type="button" class="rw-undo" data-act="undo-redeem" data-id="${s.id}" title="${_t('Give the stars back')}">${_t('Undo')}</button></li>`; };
  return `${rewards.length ? rewards.map(row).join('') : `<section class="x-card task-list"><p class="x-empty">${_t('Add a reward the kids can save stars for.')}</p></section>`}
    <button type="button" class="btn primary page-action" data-act="new-reward">${_t('{0} Add reward', icon('plus', 20))}</button>
    ${log.length ? `<section class="x-card redeemed-card"><button type="button" class="g-done-toggle" data-act="redeemed-open" aria-expanded="${open}">${icon('clock', 20)}<span>${_t('Redeemed history ({0})', log.length)}</span><span class="g-chev ${open ? 'up' : ''}" aria-hidden="true">${icon('chevron', 18)}</span></button>
      ${open ? `<ul class="g-items">${log.map(red).join('')}</ul>` : ''}</section>` : ''}`;
}
// ---------------------------------------------------------------- badges (Dec 29)
// Rules live in badges.js. After every change the page checks, a moment later, whether something was earned.
const BADGE_POP_KEY = 'homebase.badges.celebrate'; const BADGE_SEEN_KEY = 'homebase.badges.seenAt';
const badgePopOn = () => { try { return localStorage.getItem(BADGE_POP_KEY) !== 'off'; } catch { return true; } };
const badgeParent = () => photos.canManagePhotos(photoViewer());
const badgeList = () => badges.allBadges(store.list('badges'), kosher());
const badgeShelf = (who) => badges.shelf(store.list('badgeAwards'), who, store.list('badges'), kosher());
const badgeWho = (id) => (id === badges.FAMILY_ID ? FAMILY : member(id));
const timesText = (n) => _t('{0} time{1}', n, n === 1 ? '' : 's');
// Who is using this device, for the things that carry no name: the person in Simple view, else whoever is signed in here.
function badgeActor() { const sv = simpleWho(); return sv ? member(sv) || null : member(session?.parentId) || null; }
function badgeTick(kind, what, on = true) {
  const m = badgeActor(); if (!m) return; const id = badges.tickId(kind, m.id, what);
  if (!on) { if (store.get('badgeTicks', id)) store.remove('badgeTicks', id); return; }
  if (!store.get('badgeTicks', id) && badges.mayTick(store.list('badgeTicks'), kind, m.id)) store.upsert('badgeTicks', { id, on: today() });
}
let badgeTimer = 0; let badgeCelebrateTimer = 0;
function badgeSoon() { clearTimeout(badgeTimer); badgeTimer = setTimeout(checkBadges, 250); }
function checkBadges() {
  if (!store || ui.locked || store.status === 'retired') return;
  const first = !store.get('badges', 'started');   // what the family already did counts, without a parade of pop-ups
  const sh = ui.shabbos;
  const r = badges.evaluate({
    today: today(), jewish: kosher(), people: members().map((m) => m.id), badges: store.list('badges'),
    log: store.list('starLog'), chores: store.list('chores'), routines: store.list('routines'), grocery: store.list('grocery'), lists: store.list('lists'), todos: store.list('todos'), leftovers: store.list('leftovers'),
    holidays: store.list('holidays').map((h) => ({ id: h.id, start: hol.holidayDays(h)[0] || '' })),
    candles: sh?.candlesDate ? { date: sh.candlesDate, time: sh.candlesAt } : null,
    rowsOn: allChoreRows, choreOn: choreOnDay, fullyDone: choreFullyDone,
    dinnerOn: (day) => { const p = planFor(day, 'dinner'); return !!p && (mealsOf(p).length > 0 || foodsOf(p).length > 0); },
    ticksAll: store.doc.badgeTicks || [], awardsAll: store.doc.badgeAwards || [],
  });
  const at = Date.now();
  if (first) { store.upsert('badges', { id: 'started' }); try { localStorage.setItem(BADGE_SEEN_KEY, String(at)); } catch { /* private mode */ } }
  for (const id of r.dropTicks) store.remove('badgeTicks', id);
  for (const id of r.dropAwards) store.remove('badgeAwards', id);
  for (const x of r.ticks) store.upsert('badgeTicks', x);
  for (const a of r.awards) { store.upsert('badgeAwards', { ...a, at }); (ui.badgeMine ||= new Set()).add(a.id); }
  celebrateBadges();
}
// The pop-up shows on the device where the badge was earned or given, and on the device of the person who got it.
function celebrateBadges() {
  let seen = 0; try { seen = Number(localStorage.getItem(BADGE_SEEN_KEY)) || 0; } catch { return; }
  const who = badgeActor()?.id; const news = store.list('badgeAwards').filter((a) => (a.at || 0) > seen && (ui.badgeMine?.has(a.id) || a.who === who || a.who === badges.FAMILY_ID));
  if (!news.length) return;
  if (document.querySelector('dialog[open]')) { clearTimeout(badgeCelebrateTimer); badgeCelebrateTimer = setTimeout(celebrateBadges, 1500); return; }
  try { localStorage.setItem(BADGE_SEEN_KEY, String(Math.max(...news.map((a) => a.at)))); } catch { return; }
  if (!badgePopOn()) return;
  const a = news.sort((x, y) => y.at - x.at || (y.tier || 0) - (x.tier || 0))[0]; const b = badges.badgeOf(a, store.list('badges')); const m = badgeWho(a.who); if (!m) return;
  $('#badge-pop')?.remove();
  const el = document.createElement('div'); el.id = 'badge-pop'; el.setAttribute('role', 'status');
  el.innerHTML = `<div class="bp-bits" aria-hidden="true">${'<i></i>'.repeat(10)}</div><button type="button" class="bp-x" data-act="badge-pop-close" aria-label="${_t('Close')}">${icon('x', 20)}</button>
    ${medal(b, a.tier ? b.tiers?.indexOf(a.tier) + 1 : 0)}<div class="bp-t"><b>${a.who === badges.FAMILY_ID ? _t('The whole family earned a badge!') : _t('{0} earned a badge!', esc(m.name))}</b><span>${esc(b.name)}${a.tier > 1 ? ` · ${timesText(a.tier)}` : ''}</span>${a.note ? `<q>${esc(a.note)}</q>` : ''}${news.length > 1 ? `<small>${_t('And {0} more', news.length - 1)}</small>` : ''}</div>
    <button type="button" class="btn small" data-act="badge-pop-open" data-who="${esc(a.who)}">${_t('See badges')}</button>`;
  document.body.append(el); setTimeout(() => el.remove(), 8000);
}
const medal = (b, level = 0, off = false) => `<span class="medal m${b.tiers ? Math.min(level, 3) : 'g'}${off ? ' off' : ''}" aria-hidden="true">${esc(b.emoji)}</span>`;
const rewardTabs = (cur) => xSeg('task-section', cur, [['tasks', _t('Chores')], ['rewards', _t('Rewards')], ['badges', _t('Badges')]], _t('Rewards and badges'));
const badgeData = () => ({ log: store.list('starLog'), chores: store.list('chores'), routines: store.list('routines'), ticks: store.list('badgeTicks') });
function badgeShelfCard(who, title, empty) {
  const items = badgeShelf(who);
  return `<section class="badge-shelf"><h2>${title}</h2>${items.length ? `<div class="badge-grid">${items.map((e) => `<button type="button" class="badge-tile" data-act="badge-open" data-id="${esc(e.badge.id)}" data-who="${esc(who)}">${medal(e.badge, e.level)}<b>${esc(e.badge.name)}</b><span>${timesText(e.level ? Math.max(...e.awards.map((a) => a.tier || 0)) : e.awards.length)}</span></button>`).join('')}</div>` : `<div class="x-card task-list"><p class="x-empty">${empty}</p></div>`}</section>`;
}
function badgeNextCard(who, group) {
  const data = badgeData();
  const rows = badgeList().filter((b) => b.group === group).map((b) => ({ b, p: badges.progress(b, badges.countFor(b.id, who, data)) })).filter(({ p }) => p.next).sort((a, b) => b.p.count / b.p.next - a.p.count / a.p.next);
  return rows.length ? `<section class="badge-next"><h2>${_t('Coming up next')}</h2><div class="x-card task-list">${rows.map(({ b, p }) => `<button type="button" class="badge-row" data-act="badge-open" data-id="${esc(b.id)}" data-who="${esc(who)}">${medal(b, p.level, !p.level)}<span class="x-main"><span class="x-t">${esc(b.name)}</span><span class="x-s">${esc(b.about)}</span>${xBar((p.count / p.next) * 100)}</span><span class="badge-of">${_t('{0} of {1}', p.count, p.next)}</span></button>`).join('')}</div></section>` : '';
}
function viewBadges(kid) {
  const parent = !kid && badgeParent(); const ms = members();
  const sel = kid ? kid.id : choreview.pickKid(ui.choreKid, ms.map((m) => m.id)); const m = sel && member(sel);
  const familyShelf = badgeShelfCard(badges.FAMILY_ID, _t('Family shelf'), _t('Badges you earn together will show here.'));
  const given = parent && !m ? badgeList().filter((b) => b.group === 'given') : [];
  return `<div class="x-wrap pg-badges">${kid ? '' : rewardTabs('badges') + whoRow(_t('Whose badges'), 'chore-kid', 'v', [{ id: '', name: _t('Family') }, ...ms], (x) => (sel || '') === x.id)}
    ${m ? badgeShelfCard(m.id, _t('{0}’s badges', esc(m.name)), _t('No badges yet. The first one is close!')) : familyShelf}
    ${parent ? `<div class="badge-actions"><button type="button" class="btn primary page-action" data-act="badge-give" data-who="${esc(sel || '')}">${icon('award', 20)} ${_t('Award a badge')}</button><button type="button" class="btn page-action" data-act="badge-new">${icon('plus', 20)} ${_t('Create a badge')}</button></div>` : ''}
    ${badgeNextCard(m ? m.id : badges.FAMILY_ID, m ? 'own' : 'family')}
    ${kid ? familyShelf : ''}
    ${given.length ? `<section class="badge-next"><h2>${_t('Badges parents give')}</h2><div class="x-card task-list">${given.map((b) => `<button type="button" class="badge-row" data-act="badge-open" data-id="${esc(b.id)}" data-who="">${medal(b)}<span class="x-main"><span class="x-t">${esc(b.name)}</span><span class="x-s">${esc(b.about)}</span></span>${icon('chevron', 18)}</button>`).join('')}</div></section>` : ''}
    <a class="section-link" href="#/chores" data-act="task-section" data-v="tasks">${kid ? `${icon('broom', 20)} ${_t('My chores')} ${icon('chevron', 18)}` : _t('{0} Chores and routines {1}', icon('broom', 20), icon('chevron', 18))}</a></div>`;
}
// One badge: what it is for, each time it was earned with a parent's note, and its small reward.
function badgeSheet(id, who) {
  const all = badgeList(); const got = (who ? store.list('badgeAwards').filter((a) => a.badge === id && a.who === who) : []).sort((a, b) => (b.at || 0) - (a.at || 0) || (b.tier || 0) - (a.tier || 0));
  const b = all.find((x) => x.id === id) || (got[0] && badges.badgeOf(got[0], store.list('badges'))); if (!b) return;
  const parent = badgeParent(); const m = who && badgeWho(who); const p = b.tiers && who ? badges.progress(b, badges.countFor(id, who, badgeData())) : null;
  const row = (a) => `<li class="badge-got"><span class="x-main"><span class="x-t">${esc(fmtDate(a.date, { month: 'short', day: 'numeric', year: 'numeric' }))}${a.tier ? ` · ${timesText(a.tier)}` : ''}</span>${a.note ? `<span class="x-s">“${esc(a.note)}”</span>` : ''}${a.perk ? `<span class="x-s">🎁 ${esc(a.perk)}${a.perkGiven ? ` · ${_t('Given')}` : ''}</span>` : ''}</span>${parent && a.perk ? `<button type="button" class="btn small" data-perk="${esc(a.id)}">${a.perkGiven ? _t('Undo') : _t('Mark given')}</button>` : ''}${parent ? `<button type="button" class="x" data-off="${esc(a.id)}" aria-label="${_t('Remove this badge')}">${icon('trash', 18)}</button>` : ''}</li>`;
  const d = sheet(`<div class="badge-hero">${medal(b, p ? p.level : 0, p && !p.level)}<h2>${esc(b.name)}</h2>${m ? `<p class="muted">${esc(m.name)}</p>` : ''}<p>${esc(b.about)}</p>${p?.next ? `<div class="badge-prog">${xBar((p.count / p.next) * 100)}<span class="small muted">${_t('{0} of {1}', p.count, p.next)}</span></div>` : ''}</div>
    ${got.length ? `<ul class="badge-gots">${got.map(row).join('')}</ul>` : ''}
    ${parent && !b.gone && !b.custom ? `<label class="field">${_t('Small reward (optional)')} <input type="text" name="perk" maxlength="80" value="${esc(b.perk || '')}" placeholder="${_t('e.g. Pick Sunday breakfast')}"></label>` : b.perk ? `<p>🎁 ${esc(b.perk)}</p>` : ''}
    <div class="sheet-actions">${parent && b.custom && !b.gone ? `<button class="btn" value="edit" formnovalidate>${_t('Edit badge')}</button>` : ''}<span class="spacer"></span>${parent && !b.custom ? `<button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button>` : `<button class="btn primary" value="cancel" formnovalidate>${_t('Close')}</button>`}</div>`,
    (f, action) => {
      if (!badgeParent()) return;
      if (action === 'edit') { setTimeout(() => customBadgeSheet(store.get('badges', id)), 50); return; }
      if (action === 'give') { setTimeout(() => giveBadgeSheet(who, id), 50); return; }
      const perk = String(f.get('perk') || '').trim(); if (perk !== (b.perk || '')) { store.upsert('badges', { id, perk }); toast(_t('Saved')); }
    });
  d.addEventListener('click', (e) => {
    const give = e.target.closest('[data-perk]'); const off = e.target.closest('[data-off]'); if (!badgeParent() || (!give && !off)) return;
    const a = store.get('badgeAwards', (give || off).dataset.perk || (give || off).dataset.off); if (!a) return;
    if (give) store.upsert('badgeAwards', { ...a, perkGiven: !a.perkGiven });
    else { if (!confirm(_t('Remove this badge?'))) return; undoable(sw.undoLabel(b.name), () => store.upsert('badgeAwards', { ...a, deleted: true, off: true })); }
    d.close(); badgeSheet(id, who);
  });
}
function giveBadgeSheet(who, id) {
  const list = badgeList().filter((b) => b.group === 'given'); const cur = list.some((b) => b.id === id) ? id : list[0].id;
  sheet(`<h2>${_t('Award a badge')}</h2>
    <div class="field"><span>${_t('Who earned it?')}</span><div class="rw-pick">${[...members(), FAMILY].map((m) => `<label class="rw-pk" style="--c:${esc(m.color)}"><input type="radio" name="who" value="${esc(m.id)}" ${m.id === (who || badges.FAMILY_ID) ? 'checked' : ''} required><span class="rw-pk-b">${m.id === 'family' ? icon('everyone', 22) : avatarSymbol(m)}</span><span class="rw-pk-n">${esc(m.name)}</span></label>`).join('')}</div></div>
    <div class="field"><span>${_t('Which badge?')}</span><div class="badge-pick">${list.map((b) => `<label><input type="radio" name="badge" value="${esc(b.id)}" ${b.id === cur ? 'checked' : ''}><span>${medal(b)}<b>${esc(b.name)}</b></span></label>`).join('')}</div></div>
    <label class="field">${_t('A short note (optional)')} <input type="text" name="note" maxlength="140" placeholder="${_t('e.g. You shared your new book')}"></label>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Award badge')}</button></div>`,
    (f) => {
      if (!badgeParent()) return; const b = badgeList().filter((x) => x.group === 'given').find((x) => x.id === f.get('badge')); const m = badgeWho(String(f.get('who') || '')); if (!b || !m) return false;
      const a = store.upsert('badgeAwards', { badge: b.id, who: m.id, date: today(), at: Date.now(), note: String(f.get('note') || '').trim(), by: badgeActor()?.id || '', ...(b.custom ? { name: b.name, emoji: b.emoji } : {}), ...(b.perk ? { perk: b.perk } : {}) });
      (ui.badgeMine ||= new Set()).add(a.id); if (!badgePopOn()) toast(_t('Badge awarded'));
    });
}
function customBadgeSheet(b) {
  sheet(`<h2>${b ? _t('Edit badge') : _t('Create a badge')}</h2>
    <label class="field">${_t('Badge name')} <input type="text" name="name" maxlength="30" value="${esc(b?.name || '')}" required placeholder="${_t('e.g. Bedtime Champ')}"></label>
    <label class="field">${_t('Emoji')} <input type="text" name="emoji" maxlength="8" value="${esc(b?.emoji || '🏅')}"></label>
    <label class="field">${_t('What is it for?')} <input type="text" name="about" maxlength="120" value="${esc(b?.about || '')}"></label>
    <label class="field">${_t('Small reward (optional)')} <input type="text" name="perk" maxlength="80" value="${esc(b?.perk || '')}" placeholder="${_t('e.g. Pick Sunday breakfast')}"></label>
    <div class="sheet-actions">${b ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (!badgeParent()) return;
      if (action === 'delete') { if (!confirm(_t('Delete “{0}”? Badges already earned stay.', b.name))) return false; deleteWithUndo('badges', b.id); return; }
      const r = badges.cleanCustom({ name: f.get('name'), emoji: f.get('emoji'), about: f.get('about'), perk: f.get('perk') }); if (r.error) { toast(r.error); return false; }
      store.upsert('badges', { ...(b || {}), ...r.badge }); toast(_t('Badge saved'));
    });
}
function choresNotToday(sel, t) {
  // Everything not on today: repeating chores for other days and one-time chores still ahead. A finished one-time chore is gone.
  const others = store.list('chores').filter((c) => (!sel || choreview.hasAssignee(c, sel)) && !routineOf(c) && !choreOnDay(c, t) && !(c.freq === 'once' && c.date < t));
  const groups = store.list('routines').filter((r) => { const list = rout.choresOf(store.list('chores'), r.id); return (!sel || list.some((c) => choreview.hasAssignee(c, sel))) && !list.some((c) => choreOnDay(c, t)); });
  if (!others.length && !groups.length) return '';
  return `<p class="small muted" style="margin:12px 0 6px">${_t('Coming up and other days')}</p><div class="row wrap" style="gap:6px">${[...groups.map((c) => ['edit-routine', c]), ...others.map((c) => ['edit-chore', c])].map(([act, c]) => `<button class="pill" style="border:0;cursor:pointer;background:var(--surface-3)" data-act="${act}" data-id="${c.id}">${choreview.choreEmoji(c) ? esc(choreview.choreEmoji(c)) + ' ' : ''}${esc(c.title)} · ${esc(choreWhen(c))}</button>`).join('')}</div>`;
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
  const usualChips = usuals.length ? `<div class="chips scroll g-usuals" aria-label="${_t('Usuals')}">${usuals.map((u) => `<button type="button" class="pill" data-act="usual-add" data-id="${esc(u.id)}">${icon('plus', 14)} ${esc(u.name)}</button>`).join('')}</div>` : '';
  const openHtml = byAisle.map(([a, l]) => `<div class="g-aisle">${a ? `<h3>${esc(shown(a))}</h3>` : ''}<ul class="g-items">${l.map(row).join('')}</ul></div>`).join('') || (done.length ? `<p class="empty">${_t('All done.')}</p>` : `<p class="empty">${_t('The list is empty. Add items here, or tap “Add to list” on a meal.')}</p>`);
  const doneHtml = done.length ? `<div class="g-done"><button type="button" class="g-done-toggle" data-act="grocery-done" data-list="${esc(list)}" aria-expanded="${doneOpen}"><span>${_t('Done ({0})', done.length)}</span><span class="g-chev ${doneOpen ? 'up' : ''}" aria-hidden="true">${icon('chevron', 18)}</span></button>
      ${doneOpen ? `<ul class="g-items g-done-list">${done.map(row).join('')}</ul><button type="button" class="g-clear" data-act="clear-grocery" data-list="${esc(list)}">${_t('Clear done items')}</button>` : ''}</div>` : '';
  if (!own) return `<div class="g-list lst gro-page">
    <form class="g-add add-pill" data-form="grocery" data-list="grocery"><label class="sr" for="g-new">${_t('Add grocery item')}</label><span class="add-plus" aria-hidden="true">${icon('plus', 20)}</span><input id="g-new" class="list-add-in" type="text" placeholder="${_t('Add an item')}" autocomplete="off" enterkeyhint="done"><button class="add-go" type="submit" aria-label="${_t('Add')}">${icon('plus', 20)}</button></form>
    <div class="sec-head"><h2>${usuals.length ? _t('Usuals') : ''}</h2>${optBtn}</div>${usualChips}
    <div class="g-open">${openHtml}</div>${doneHtml}
    <button type="button" class="shop-info" data-act="new-store-list">${icon('cart', 28)}<span>${_t('<b>Shopping at a store?</b>')}<small>${_t('Make a list with a store. It uses the ZIP code in Settings and opens each item in a separate shopping tab.')}</small></span></button>
  </div>`;
  const sv = integration ? storeShoppingState(list, integration).view : { show: false };
  return `<div class="g-list lst shop-page custom-food-list">
    ${shopProgress(sv)}
    <form class="shop-add" data-form="grocery" data-list="${esc(list)}"><label class="sr" for="${esc(inId)}">${_t('Add {0} item', esc(clists.listName(list, store.list('lists'))))}</label><input id="${esc(inId)}" class="list-add-in" type="text" placeholder="${_t('Add an item')}" autocomplete="off" enterkeyhint="done"><button class="btn shop-add-btn" type="submit">${_t('Add')}</button></form>
    <div class="sec-head"><span></span>${optBtn}</div>${usualChips}
    <div class="shop-card g-open">${openHtml}</div>${doneHtml}
    <div class="custom-store-card"><span class="custom-store-caption">${_t('Store for this list')}</span><button type="button" class="custom-store-choice" data-act="list-more" data-id="${esc(list)}" aria-label="${_t('Change store integration')}">${integration ? `<span class="store-logo store-logo-${esc(integration.id)}" aria-hidden="true">${shopstores.storeIcon(integration.id)}</span><span>${esc(integration.name)}</span>` : `${icon('basket', 26)}<span>${_t('Choose a store')}</span>`}${icon('chevron', 18)}</button></div>
    ${integration ? shopActions(sv, { name: integration.name, start: 'store-next', next: 'store-next', restart: 'store-restart', stop: 'store-stop', attrs: `data-list="${esc(list)}"`, tone: 'terra', startHelp: integration.manualSearch ? _t('Opens Shipt in a separate tab. Search for the current item there.') : _t('Opens each item in a separate tab.') }) : ''}
  </div>`;
}
function aisleSheet(g) {
  const cur = g.aisle || guessAisle(g.name);
  sheet(`<h2>${_t('Aisle for “{0}”', esc(g.name))}</h2><div class="grid" style="gap:6px">${AISLES.map((a) => `<button class="item aisle-pick ${a === cur ? 'sel' : ''}" value="${esc(a)}">${esc(shown(a))}${a === cur ? ` <span class="spacer"></span>${icon('check', 18)}` : ''}</button>`).join('')}</div>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button></div>`,
    (f, action) => { if (action && action !== 'save' && AISLES.includes(action)) { store.upsert('grocery', { ...g, aisle: action }); toast(_t('Moved to {0}', shown(action))); } });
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
  sheet(`<label class="field" for="g-edit-name">${_t('Item name')} <input id="g-edit-name" name="name" type="text" value="${esc(g.name)}" autocomplete="off"></label>
    <label class="field">${_t('Aisle (optional)')} <select name="aisle">${AISLES.map((a) => `<option value="${esc(a)}" ${a === aisle ? 'selected' : ''}>${esc(shown(a))}</option>`).join('')}</select></label>
    <label class="field">${_t('Move to list')} <select name="list">${lists.map(([k, n]) => `<option value="${esc(k)}" ${k === here ? 'selected' : ''}>${esc(listName(n))}</option>`).join('')}</select></label>
    ${recipes.length ? `<div class="field-block"><span>${_t('Recipe source')}</span><div class="g-sheet-list">${recipes.map((m) => `<button class="item g-sheet-row" value="recipe:${esc(m.id)}" formnovalidate><span class="t"><b>${esc(m.name)}</b><span>${_t('Open recipe')}</span></span>${icon('chevron', 18)}</button>`).join('')}</div></div>` : ''}
    <div class="sheet-stack"><button class="btn primary" value="save">${_t('Save changes')}</button><button class="btn remove" value="del" formnovalidate>${_t('Remove item')}</button></div>`,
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
      if (moved) toast(_t('Moved to {0}', listName(clists.listName(k, lrows))));
    }, _t('Edit item'));
}
// ---- 🪄 Organize (js/organize.js). One tap sends the open items' names to the assistant, saves the category it
// returns on each item (`group`, synced like any field) and shows Undo. Dates, people and done never change.
const ORG_ERR = {
  sync: _t('Organize works once family sync is on. Turn it on in Settings, then try again.'),
  credits: _t('Organize is out of AI credits right now. Nothing was changed.'),
  busy: _t('Organize is busy. Give it a moment and try again.'),
  offline: _t('I couldn’t reach Organize. Check the internet and try again.'),
};
const organizeBtn = (scope) => { const busy = ui.organizing === scope; return `<button type="button" class="list-opt org-btn" data-act="organize" data-scope="${esc(scope)}" ${busy ? 'disabled aria-busy="true"' : ''}><span aria-hidden="true">🪄</span><span>${busy ? _t('Organizing…') : _t('Organize')}</span></button>`; };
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
  if (bdViewer().role === 'child') { toast(_t('Ask a parent to turn on Organize on this device.')); return; }
  sheet(`<h2>${_t('Before you organize')}</h2>
    <p>${_t('Organize uses AI to group this list. Home Base sends only <b>the names of the items on this list</b> to <b>OpenAI’s AI models</b>, through Lovable’s AI service. Nothing is kept on the server.')}</p>
    <p class="small muted">${_t('This is the same permission Brain Dump uses. You can withdraw it any time in Settings.')} <a href="/privacy" target="_blank" rel="noopener">${_t('Read the privacy policy')}</a></p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Not now')}</button><button class="btn bd-agree" value="save">${_t('Agree and organize')}</button></div>`,
    () => { try { localStorage.setItem(BD_CONSENT_KEY, String(Date.now())); } catch {} organizeList(scope); });
}
async function organizeList(scope) {
  if (ui.organizing) return;
  const first = orgScope(scope);
  if (!org.canOrganize(first.items)) { toast(_t('Nothing to organize yet. Add a few items first.')); return; }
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
  if (!res.ok || !data || !data.ok) { rerender(); toast(ORG_ERR[data && data.error] || _t('Organize couldn’t sort this list just now. Nothing was changed.')); return; }
  // The list may have changed while waiting: categorize what is open now (anything new goes to Other).
  const now = orgScope(scope).items;
  const prev = org.snapshot(now);
  if (!setGroups(first.coll, org.cleanGroups(data, now))) { rerender(); toast(_t('Already organized.')); return; }
  undoStack.push({ kind: 'organize', coll: first.coll, prev, label: _t('List organized') });
  showUndoBar();
}
function groceryRow(i) {
  const amt = i.amounts && i.amounts.length ? glist.amountText(i.amounts) : '';
  const src = glist.sourcesOf(i);
  // Swipe left to delete (js/swipe.js): the rose Delete sits behind the row and shows as it slides.
  return `<li class="g-swipe" data-id="${esc(i.id)}"><button type="button" class="swipe-back" tabindex="-1" aria-label="${_t('Delete {0}', esc(i.name))}">${_t('Delete')}</button><div class="g-row swipe-front ${i.done ? 'done' : ''}"><button type="button" class="g-tick" data-act="toggle-grocery" data-id="${i.id}" role="checkbox" aria-checked="${!!i.done}" aria-label="${esc(i.name)}">${icon('check', 16)}</button><button type="button" class="g-main" data-act="grocery-item" data-id="${i.id}" aria-label="${_t('Edit {0}', esc(i.name))}"><span class="g-name">${esc(i.name)}</span>${src.length ? `<span class="g-for">${_t('for: {0}', esc(glist.sourcesText(src)))}</span>` : ''}</button>${amt ? `<span class="g-qty">${esc(amt)}</span>` : ''}${src.length ? `<span class="g-badge">${_t('Recipe')}</span>` : ''}${!i.done && backlog.canSchedule(i.list, store.get('lists', i.list)) ? `<button type="button" class="g-sched" data-act="item-schedule" data-id="${i.id}" aria-label="${_t('Schedule {0}', esc(i.name))}" title="${_t('Schedule')}">${icon('calendar', 18)}</button>` : ''}<span class="g-go" aria-hidden="true">${icon('chevron', 16)}</span></div></li>`;
}
// ---- Delete with Undo (swipe, or Remove in the item sheet). The item is deleted from the store at once
// (a normal tombstone, so every device sees it), and Undo puts the exact copy back with a newer time, so
// the restore wins over the delete on every device, also after a sync in between.
const undoStack = new sw.UndoStack(5);
let undoTimer = null;
// Every delete in the app runs through undoable(): it does the change, notes each record that change touched
// (an item and whatever went with it), and offers Undo for a few seconds. Returns what fn returns.
function undoable(label, fn, onUndo = null) {
  const before = sw.copyLists(store.doc);
  const res = fn();
  const changes = sw.changesSince(before, store.doc);
  if (changes.length) { undoStack.push({ kind: 'batch', changes, label, onUndo }); showUndoBar(); }
  return res;
}
const deleteWithUndo = (coll, id, label = '') => { const x = store.get(coll, id); if (x) undoable(label || sw.undoLabel(x.name || x.title || x.label || x.text || _t('item')), () => store.remove(coll, id)); };
const deleteGrocery = (id) => deleteWithUndo('grocery', id);
function undoGrocery() {
  const snap = undoStack.pop();
  hideUndoBar();
  if (!snap) return;
  if (undoStack.latest()) showUndoBar();   // two quick deletes: the earlier one can be undone next
  if (snap.kind === 'batch') {
    sw.restoreChanges(store.doc, snap.changes);
    snap.onUndo?.(); store.changed();
    if (snap.changes.some((c) => c.coll === 'sitter')) sitChanged();
    return;
  }
  if (snap.kind === 'organize') { setGroups(snap.coll, Object.fromEntries(snap.prev.map((x) => [x.id, x.group]))); return; }
  if (snap.kind === 'moved') store.remove('chores', snap.choreId);   // Undo a move to Chores: the chore goes, the item comes back
  const coll = snap.coll || 'grocery';
  sw.restoreInto(store.doc[coll] || (store.doc[coll] = []), snap);
  store.changed();
}
let undoBar = null;
// The bar sits in the corner of the page, or inside the dialog that is open, where it can still be tapped.
function hostUndoBar() {
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  if (undoBar.parentNode !== host) host.appendChild(undoBar);
  const fab = document.querySelector('.fab');
  undoBar.classList.toggle('above-fab', host === document.body && !!fab?.getClientRects().length);
  try { if (!undoBar.matches(':popover-open')) undoBar.showPopover(); } catch {}
}
function showUndoBar() {
  const snap = undoStack.latest(); if (!snap) return;
  if (!undoBar) {
    undoBar = document.createElement('div'); undoBar.id = 'undo-bar'; undoBar.setAttribute('role', 'status'); undoBar.setAttribute('popover', 'manual');
    undoBar.innerHTML = `<span class="undo-t"></span><button type="button" class="undo-btn">${_t('Undo')}</button>`;
    undoBar.querySelector('.undo-btn').addEventListener('click', (e) => { e.stopPropagation(); undoGrocery(); });
    document.addEventListener('close', () => { if (undoBar.classList.contains('show')) hostUndoBar(); }, true);
  }
  hostUndoBar();
  undoBar.querySelector('.undo-t').textContent = snap.label || sw.undoLabel(snap.item.name || _t('item'));
  document.getElementById('toast')?.classList.remove('show');
  undoBar.classList.add('show');
  clearTimeout(undoTimer); undoTimer = setTimeout(() => { undoStack.clear(); hideUndoBar(); }, sw.UNDO_MS);
}
function hideUndoBar() { clearTimeout(undoTimer); undoBar?.classList.remove('show'); try { undoBar?.hidePopover(); } catch {} }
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
      <div class="todo-input add-pill"><span class="add-plus" aria-hidden="true">${icon('plus', 20)}</span><label class="sr" for="t-new-${esc(key)}">${_t('New to-do')}</label><input id="t-new-${esc(key)}" class="t-new" type="text" placeholder="${_t('Add to the backlog')}" autocomplete="off" enterkeyhint="done" data-list="${esc(list || '')}" value="${esc(d.text || '')}">
        <button type="button" class="ic-btn ${d.who ? 'on' : ''}" data-act="todo-who" data-list="${esc(key)}" aria-label="${_t('Assign to someone')}" title="${_t('Assign')}">${whoAvatar(d.who)}</button>
        <span class="ic-btn date-pick ${d.due ? 'on' : ''}" title="${_t('Schedule on a date')}">${CAL_ICON}<input type="date" class="date-overlay" data-act="todo-due" data-list="${esc(key)}" value="${esc(d.due)}" aria-label="${_t('Schedule on a date')}"></span>
        <button class="add-go" type="submit" aria-label="${_t('Add')}">${icon('plus', 20)}</button></div>
      ${d.who || d.due ? `<div class="chips-row">${d.who ? `${whoChip(d.who, 'todo-who', `data-list="${esc(key)}"`)}` : ''}${d.due ? `<button type="button" class="chip-sm" data-act="todo-due-clear" data-list="${esc(key)}">${icon('calendar', 14)} ${esc(dueLabel(d.due))} <span aria-hidden="true">${icon('x', 12)}</span><span class="sr">${_t('Clear date')}</span></button>` : ''}</div>` : ''}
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
  const mainHtml = org.isOrganized(main) ? org.sections(main).map(([g, l]) => sec(g, l)).join('') : sec(_t('Backlog ({0})', main.length), main);
  const holBody = (items) => (!items.length ? `<ul class="todo-list"><p class="empty">${_t('No to-dos for this holiday yet.')}</p></ul>` : org.isOrganized(items) ? org.sections(items).map(([g, l]) => `<h3 class="todo-group">${esc(g)}</h3><ul class="todo-list">${l.map(todoRow).join('')}</ul>`).join('') : `<ul class="todo-list">${items.map(todoRow).join('')}</ul>`);
  return `<div class="lst todo-page">${todoForm('')}
    <div class="sec-head"><span></span>${organizeBtn('todos:')}${listTools('todos')}</div>
    ${mainHtml}${main.length ? '' : `<p class="empty">${_t('Your backlog is clear.')}</p>`}
    ${hols.length ? '<hr class="lst-rule">' : ''}${hols.map((h) => `<section class="todo-sec hol-todos" data-hol="${h.id}"><div class="sec-head"><h2>${esc(h.name)} <small>${esc(holidayWhen(h))}</small></h2>${organizeBtn(`todos:${hol.holListId(h.id)}`)}${listTools(hol.holListId(h.id))}</div>${todoForm(hol.holListId(h.id))}${holBody(sortTodos(all.filter((x) => !x.done && x.listId === hol.holListId(h.id))))}</section>`).join('')}
    ${done.length ? `<div class="g-done"><button type="button" class="g-done-toggle" data-act="todo-done" aria-expanded="${doneOpen}"><span>${_t('Done ({0})', done.length)}</span><span class="g-chev ${doneOpen ? 'up' : ''}" aria-hidden="true">${icon('chevron', 18)}</span></button>${doneOpen ? `<ul class="todo-list g-done-list">${done.map(todoRow).join('')}</ul>` : ''}</div>` : ''}
  </div>`;
}
function holidayTodoCard(h, inHoliday = false) {
  const items = sortTodos(store.list('todos').filter((t) => t.listId === hol.holListId(h.id)));
  return `<section class="card hol-todos" data-hol="${h.id}">${inHoliday ? '' : `<h2><span class="h-ic">${icon('party', 20)}</span>${esc(h.name)} <span class="small muted" style="font-weight:600">${esc(holidayWhen(h))}</span></h2>`}
    ${listTools(hol.holListId(h.id))}${todoForm(hol.holListId(h.id))}
    <ul class="items todo-list">${items.map(todoRow).join('') || `<p class="empty">${_t('No to-dos for this holiday yet.')}</p>`}</ul></section>`;
}
function todoRow(i) {
  // Square check, title, who it is for, a due badge, and an arrow: the row opens the to-do (rename, date, delete).
  const t = today(); const late = i.due && i.due < t && !i.done; const m = i.who ? member(i.who) : null;
  const due = i.due ? `<span class="due-badge ${late || (i.due === t && !i.done) ? 'now' : ''}">${esc(late ? _t('Overdue · {0}', dueLabel(i.due)) : dueLabel(i.due))}</span>` : '';
  return sw.swipeRow(i.id, i.title, `<div class="todo-row ${i.done ? 'done' : ''}"><input type="checkbox" class="tick sq" data-act="toggle-todo" data-id="${i.id}" ${i.done ? 'checked' : ''} aria-label="${esc(i.title)}"><button type="button" class="todo-main" data-act="todo-edit" data-id="${i.id}" aria-label="${_t('Edit {0}', esc(i.title))}"><span class="t"><span class="todo-title">${esc(i.title)}</span>${m ? `<span class="chips-row"><span class="todo-who" style="--c:${m.color}"><span class="dot"></span>${esc(m.name)}</span></span>` : ''}</span>${due}${i.done ? icon('chevron', 16) : ''}</button>${i.done ? '' : `<button type="button" class="todo-sched" data-act="todo-schedule" data-id="${i.id}" aria-label="${_t('Schedule {0}', esc(i.title))}">${icon('calendar', 16)}<span>${_t('Schedule')}</span></button>`}</div>`, 'li');
}
// Person picker: Anyone + everyone in the family.
function personPicker(current, onPick) {
  sheet(`<h2>${_t('{0} Who\'s it for?', PERSON_ICON)}</h2>
    <div class="grid person-pick">${[{ id: '', name: _t('Anyone'), color: 'var(--muted)' }, ...members()].map((m) => `<button type="button" class="item pick-person ${current === m.id ? 'sel' : ''}" data-pick="${m.id}"><span class="avatar sm" style="background:${m.color}">${m.id ? esc(m.emoji || initials(m.name)) : '∗'}</span><span class="t"><b>${esc(m.name)}</b></span>${current === m.id ? '<span aria-hidden="true">✓</span>' : ''}</button>`).join('')}</div>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button></div>`, () => {});
  const d = document.querySelector('dialog.sheet:last-of-type');
  d.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (!b) return; onPick(b.dataset.pick); d.close(); });
}
function todoSheet(t) {
  const who = t.who ? member(t.who) : null;
  sheet(`<h2>${_t('Edit to-do')}</h2>
    <label class="field">${_t('To-do')} <input type="text" name="title" value="${esc(t.title)}" required></label>
    <label class="field">${_t('For')} <div style="display:flex;align-items:center;gap:8px">${who ? `<span class="person-initial" style="background:${who.color};width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-weight:700;border:3px solid var(--brand)">${esc(initials(who.name))}</span>` : ''}<select name="who"><option value="">${_t('Anyone')}</option>${members().map((m) => `<option value="${m.id}" ${t.who === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div></label>
    <label class="field">${_t('Notes')} <textarea name="notes">${esc(t.notes || '')}</textarea></label>
    ${t.done ? '' : `<button class="btn sched-btn" value="schedule">${_t('{0} Schedule', icon('calendar', 18))}</button><p class="small muted" style="margin:0">${_t('It waits in the backlog until you pick a date or time. Then it moves to Chores.')}</p>`}
    <div class="sheet-actions"><button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { deleteWithUndo('todos', t.id); return; }
      const next = store.upsert('todos', { ...t, title: String(f.get('title')).trim() || t.title, who: String(f.get('who') || ''), notes: String(f.get('notes') || '') });
      if (action === 'schedule') setTimeout(() => scheduleSheet('todos', next), 0);
    });
}
// Schedule (Dec 27): the only way a backlog item becomes a chore. The date and time come from these pickers,
// never from words typed into the task. coll is 'todos', or 'grocery' for an item on a list that may be scheduled.
function scheduleSheet(coll, item) {
  if (!item) return;
  sheet(`<h2>${_t('Schedule')}</h2>
    <p class="sheet-sub">${esc(item.title || item.name)}</p>
    <div class="grid two" style="gap:10px"><label class="field">${_t('Date')} <input type="date" name="date"></label><label class="field">${_t('Time (optional)')} <input type="time" name="time"></label></div>
    <label class="field">${_t('Repeat')} <select name="repeat">${[['none', _t('Doesn’t repeat')], ['daily', _t('Every day')], ['weekly', _t('Every week')], ['monthly', _t('Every month')], ['yearly', _t('Every year')]].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
    <label class="check">${_t('Remind me')} <input type="checkbox" name="notify"></label>
    <p class="small muted" style="margin:0">${_t('Picking a date or time moves this to Chores.')}</p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Move to Chores')}</button></div>`,
    (f) => {
      const date = String(f.get('date') || ''); const time = String(f.get('time') || '');
      if (!date && !time) { toast(_t('Pick a date or time first')); return false; }
      moveToChores(coll, item, { date, time, repeat: String(f.get('repeat') || 'none'), reminderTime: f.get('notify') ? (time || '09:00') : '' });
    });
}
function moveToChores(coll, item, sched, quiet = false) {
  const chore = backlog.choreFrom({ id: item.id, title: item.title || item.name, who: item.who || '', notes: item.notes || '' }, sched, today(), isKid(item.who));
  if (!chore) return null;
  const arr = store.doc[coll] || []; const idx = arr.findIndex((x) => x.id === item.id && !x.deleted);
  if (idx >= 0 && !quiet) undoStack.push({ ...sw.snapshotItem(arr[idx], idx), coll, kind: 'moved', choreId: chore.id, label: _t('Moved to Chores · {0}', fmtTodoDate(chore.date)) });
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
  return whoRow(_t('Show events for'), 'cal-who', 'id', [FAMILY, ...members()], (m) => (m.id === 'family' ? !any : ui.calWho.has(m.id)));
}
function calDayItems(day, occ, jl) {
  const evs = cv.weekOrder(occ.filter((o) => o.on === day));
  const js = jewishOn(jl, day);
  return { evs, js };
}
function calDayCard(day, occ, jl, title) {
  const { evs, js } = calDayItems(day, occ, jl);
  const rows = [...js.map((j) => tRow(j.time || '', 'var(--shabbos)', esc(jLabel(j, false)), '', 'div')),
    ...evs.map((o) => sw.swipeRow(o.id, o.title, tRow(o.allDay ? _t('All day') : fmtTime(o.start), evColor(o), esc(o.title) + (o.recur && o.recur.freq !== 'none' ? ` <span class="rep" title="${_t('Repeats')}">↻</span>` : ''), `data-act="edit-event" data-id="${esc(o.id)}" data-on="${esc(o.on)}" title="${esc(whoNames(o))}"`), 'div', 'cal-swipe'))];
  return xCard(title, (rows.join('') || `<p class="x-empty">${_t('Free. Nothing planned.')}</p>`) + `<button type="button" class="x-link x-more" data-act="new-event" data-day="${day}">${_t('+ Add to {0}', esc(fmtDate(day, { weekday: 'long' })))}</button>`,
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
  const ids = meal ? [] : e.chore ? choreview.assigneesOf(store.get('chores', e.id)) : Array.isArray(e.who) ? e.who : e.who ? [e.who] : [];
  const assigned = ids.filter(id => id !== 'family' && member(id));
  const profileColors = assigned.length ? `;--profile-colors:${esc(evBg({ who: assigned }, 'v'))}` : '';
  const people = assigned.map(id => member(id).name).join(', ');
  const accessibleLabel = `${event ? _t('Event') : meal ? _t('Meal') : _t('Chore')}: ${entryLabel(e)}${people ? ' · ' + people : ''}`;
  return `<button type="button" class="cal-entry cal-${e.type} ${assigned.length ? 'has-profiles' : ''} ${e.done ? 'done' : ''}" ${entryAttrs(e)} style="--entry-color:${entryColor(e)}${profileColors}" aria-label="${esc(accessibleLabel)}" title="${esc(entryLabel(e))}${people ? ' · ' + esc(people) : ''}">${icon(event ? 'calendar' : meal ? 'utensils' : 'check-circle', 13)}<span>${esc(cv.softHyphenate(title))}</span></button>`;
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
  const dialog = sheet(`<h2>${esc(fmtDate(day))}</h2><div class="cal-day-detail">${js.map(jRow).join('')}${calendarEntries(day, occ).map(e => calendarEntryHtml(e)).join('') || `<p class="x-empty">${_t('Nothing planned.')}</p>`}</div><div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>${_t('Close')}</button><button type="button" class="btn primary" data-act="new-event" data-day="${day}">${_t('Add event')}</button></div>`, () => {});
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
  const nav = `<div class="x-cal-nav"><button class="icon-btn" data-act="cal-move" data-v="-1" aria-label="${_t('Previous')}">‹</button><span class="title">${esc(title)}</span><button class="btn small" data-act="cal-today">${_t('Today')}</button><button class="icon-btn" data-act="cal-move" data-v="1" aria-label="${_t('Next')}">›</button></div>`;
  const seg = xSeg('cal-view', ui.calView === 'day' ? 'agenda' : ui.calView, [['month', _t('Month')], ['week', _t('Week')], ['agenda', _t('Agenda')]], _t('Calendar view'));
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
      const moreBtn = more > 0 ? `<button type="button" class="cal-more" data-act="cal-day-open" data-day="${day}" aria-label="${_t('{0} on {1}', esc(cv.moreLabel(more)), esc(fmtDate(day)))}">${esc(cv.moreLabel(more))}</button>` : '';
      return `<section class="cal-month-day ${cls}" role="gridcell" aria-label="${esc(fmtDate(day))}" data-testid="calendar-day-${day}"><button type="button" class="cal-date" data-act="cal-day-open" data-day="${day}" aria-label="${_t('Open {0}', esc(fmtDate(day)))}">${parse(day).getDate()}</button><div class="cal-day-content"><div class="cal-day-entries">${shown.map(monthCellHtml).join('')}${moreBtn}</div></div></section>`;
    }).join('');
    const filters = `<div class="cal-filter-wrap"><button type="button" class="btn small cal-filter-button" data-act="cal-filter-open" aria-expanded="${ui.calFiltersOpen}" aria-label="${_t('Calendar filters')}">${_t('{0} Filters', icon('filter', 18))}</button>${ui.calFiltersOpen ? `<div class="cal-filter-options" role="group" aria-label="${_t('Show on calendar')}">${[['events','calendar',_t('Events')],['meals','utensils',_t('Meals')],['tasks','check-circle',_t('Dated chores')]].map(([k, ic, label]) => `<button type="button" role="checkbox" aria-checked="${ui.calTypes.has(k)}" data-act="cal-type" data-v="${k}">${icon(ic, 18)} ${label}<span aria-hidden="true">${ui.calTypes.has(k) ? '✓' : '○'}</span></button>`).join('')}</div>` : ''}</div>`;
    body = `<section class="x-card cal-month-card"><div class="cal-month-toolbar">${nav}${filters}</div><div class="cal-type-legend">${[['events','calendar',_t('Events')],['meals','utensils',_t('Meals')],['tasks','check-circle',_t('Dated chores')]].map(([k,ic,label]) => `<span class="cal-legend-${k} ${ui.calTypes.has(k) ? '' : 'off'}">${icon(ic,14)}${label}</span>`).join('')}</div><div class="cal-full-grid" role="grid" aria-label="${_t('{0} calendar', esc(title))}">${DOW.map(x => `<div class="dh" role="columnheader">${esc(x)}</div>`).join('')}${cells}</div></section>`;
  } else if (ui.calView === 'week') {
    body = viewCalendar({ bodyOnly: true });
  } else {
    const days = ui.calView === 'day' ? [sel] : [...Array(14)].map((_, i) => addDays(from, i));
    body = days.map((day) => { const { evs, js } = calDayItems(day, occ, jl); if (ui.calView === 'agenda' && !evs.length && !js.filter((j) => j.category === 'holiday' || j.category === 'candles').length && day !== sel) return '';
      return calDayCard(day, occ, jl, `${day === t ? _t('Today ·') + ' ' : ''}${fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric' })}`); }).join('') || `<p class="x-empty">${_t('Nothing in the next two weeks.')}</p>`;
  }
  const strip = `<div class="calendar-strip" role="group" aria-label="${_t('Choose day')}">${Array.from({length:7}, (_, i) => addDays(startOfWeek(sel), i)).map((day) => `<button type="button" data-act="cal-pick" data-day="${day}" aria-pressed="${day === sel}" aria-label="${esc(fmtDate(day))}"><small>${esc(fmtDate(day, {weekday:'short'}))}</small><b>${parse(day).getDate()}</b></button>`).join('')}</div>`;
  return `<div class="x-wrap pg-cal ${ui.calView === 'month' ? 'cal-full-month' : ''}">${calPeoplePills()}${seg}${ui.calView === 'month' ? '' : nav}${body}<button type="button" class="btn primary page-action" data-act="new-event" data-day="${sel}">${_t('{0} Add event', icon('plus', 20))}</button></div>`;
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
    body = `<div class="month" role="grid">${DOW.map((x) => `<div class="dh">${x === 'Shabbos' ? _t('Shab') : x}</div>`).join('')}${[...Array(42)].map((_, i) => {
      const day = addDays(from, i);
      const evs = occ.filter((o) => o.on === day);
      const js = jewishOn(jl, day).filter((j) => j.category !== 'havdalah' && j.category !== 'parashat');
      const items = [...js.map((j) => `<span class="m-ev j"><span class="m-stripe" style="background:var(--shabbos)"></span><span class="m-title">${esc(cv.softHyphenate(j.category === 'candles' ? '🕯️ ' + j.time : jLabel(j)))}</span></span>`),
        ...evs.map((o) => `<span class="m-ev" style="--c:${evColor(o)}"><span class="m-stripe" style="background:${evBg(o, 'v')}"></span><span class="m-title">${o.allDay ? '' : `<span class="tm">${esc(fmtTime(o.start))} </span>`}${esc(cv.softHyphenate(o.title))}</span></span>`)];
      const { shown, more } = cv.monthSlice(items);
      return `<button class="cell ${parse(day).getMonth() !== month ? 'other' : ''} ${day === today() ? 'today' : ''} ${dow(day) === 6 && kosher() ? 'shab' : ''}" data-act="goto-day" data-day="${day}" aria-label="${_t('{0}: {1} events', esc(fmtDate(day)), evs.length)}"><span class="num">${parse(day).getDate()}</span>${shown.join('')}${more ? `<span class="more">${cv.moreLabel(more)}</span>` : ''}</button>`;
    }).join('')}</div>`;
  } else if (ui.calView === 'week') {
    const days = [...Array(7)].map((_, i) => addDays(from, i));
    body = `<div class="wk">${days.map((day) => {
      const evs = cv.weekOrder(occ.filter((o) => o.on === day));
      const js = jewishOn(jl, day);
      const isToday = day === today();
      const lines = [...js.map((j) => `<div class="wk-ev j" data-act="wk-none"><span class="wk-stripe" style="background:var(--shabbos)"></span>${j.time ? `<span class="wk-time">${esc(j.time)}</span>` : ''}<span class="wk-title">${esc(jLabel(j, false))}</span></div>`),
        ...evs.map((o) => `<button type="button" class="wk-ev" data-act="edit-event" data-id="${o.id}" data-on="${o.on}" aria-label="${esc(o.allDay ? _t('All day') : fmtTime(o.start))}: ${esc(o.title)} (${esc(whoNames(o))})"><span class="wk-stripe" style="background:${evBg(o, 'v')}"></span>${o.allDay ? '' : `<span class="wk-time">${esc(fmtTime(o.start))}${o.recur && o.recur.freq !== 'none' ? ` <span class="rep" title="${_t('Repeats')}">↻</span>` : ''}</span>`}<span class="wk-title">${esc(o.title)}</span></button>`)];
      return `<section class="wk-day ${isToday ? 'today' : ''} ${dow(day) === 6 && kosher() ? 'shab' : ''}" data-act="new-event" data-day="${day}" aria-label="${esc(fmtDate(day))}${isToday ? _t(', today') : ''}"><button type="button" class="wk-label" data-act="goto-day" data-day="${day}">${esc(cv.weekLabel(DOW[dow(day)], parse(day).getDate()))}</button>
        <div class="wk-list">${lines.length ? lines.join('') : `<span class="wk-free">${_t('Free')}</span>`}</div></section>`;
    }).join('')}</div>`;
  } else {
    const days = ui.calView === 'day' ? [from] : [...Array(7)].map((_, i) => addDays(from, i));
    body = `<div class="week" ${ui.calView === 'day' ? 'style="grid-template-columns:1fr"' : ''}>${days.map((day) => {
      const evs = occ.filter((o) => o.on === day);
      const js = jewishOn(jl, day);
      return `<section class="day ${day === today() ? 'today' : ''} ${dow(day) === 6 && kosher() ? 'shab' : ''}" aria-label="${esc(fmtDate(day))}"><h3><button class="btn ghost small" style="padding:0;min-height:0" data-act="goto-day" data-day="${day}">${DOW[dow(day)]} ${parse(day).getDate()}</button><span>${day === today() ? _t('Today') : ''}</span></h3>
        ${js.map(jRow).join('')}${evs.map((o) => eventRow(o)).join('')}
        <button class="btn ghost small" data-act="new-event" data-day="${day}" style="justify-content:flex-start;color:var(--muted)">${_t('+ Add')}</button></section>`;
    }).join('')}</div>`;
  }
  if (o.bodyOnly) return body;
  return `<div class="cal-head">
      <span class="title">${esc(title)}</span>
      <div class="seg" role="group" aria-label="${_t('View')}">${['day', 'week', 'month'].map((v) => `<button data-act="cal-view" data-v="${v}" aria-pressed="${ui.calView === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div>
      <div class="row" style="gap:6px"><button class="icon-btn" data-act="cal-move" data-v="-1" aria-label="${_t('Previous')}">‹</button><button class="btn small" data-act="cal-today">${_t('Today')}</button><button class="icon-btn" data-act="cal-move" data-v="1" aria-label="${_t('Next')}">›</button></div>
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
  return `<div class="x-dish"><div class="x-dish-h"><button type="button" class="x-t" style="text-align:start;background:none;border:0;padding:0;font:inherit;font-weight:700;color:inherit;cursor:pointer" data-act="view-recipe" data-id="${esc(m.id)}">${esc(m.name)}</button>${kindBadge(m.kind)}${ings.length ? `<button type="button" class="add-ic" data-act="item-to-grocery" data-meal="${esc(m.id)}" data-day="${day}" data-slot="${esc(slot)}" aria-label="${_t('Add {0} ingredients to a list', esc(m.name))}" title="${_t('Add ingredients to a list')}">${PLUS_ICON}</button>` : ''}</div>
    ${ings.length ? `<details class="dish-ingredients"><summary>${_t('{0} ingredients', ings.length)}</summary>${xIngs(ings, has)}</details>` : `<span class="x-s">${_t('No ingredients saved for this recipe')}</span>`}</div>`;
}
function xSlot(day, k, l, has) {
  const p = planFor(day, k); const ms = mealsOf(p); const foods = foodsOf(p);
  const h = holidayOf(p); const holName = h ? h.name : p?.holidayName || '';
  if (!ms.length && !foods.length) return `<div class="x-slot x-slot-empty"><button type="button" class="x-slot-empty-btn" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}" aria-label="${_t('Plan {0} for {1}', esc(String(l).toLowerCase()), esc(DOW_LONG[dow(day)]))}"><span class="x-slot-empty-label">${esc(l)}</span><span class="x-slot-empty-state">${_t('Not planned yet')}</span>${icon('chevron', 18)}</button></div>`;
  return `<div class="x-slot"><button type="button" class="x-slot-l" style="background:none;border:0;text-align:start;cursor:pointer" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}" aria-label="${_t('Edit {0}', esc(l))}">${esc(l)}${p?.prep ? `<br><small>${_t('Prep Ahead')}</small>` : ''}${p?.time ? `<br><span style="font-weight:600">${esc(fmtTime(p.time))}</span>` : ''}${holName ? `<br>🎉 ${esc(holName)}` : ''}</button>
    <div class="x-slot-b">${ms.map((m) => xDish(day, k, m, has)).join('')}${foods.map((f) => `<div class="x-dish"><div class="x-dish-h"><button type="button" class="x-t" style="text-align:start;background:none;border:0;padding:0;font:inherit;font-weight:700;color:inherit;cursor:pointer" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}">${esc(f)}</button><button type="button" class="add-ic" data-act="food-to-grocery" data-food="${esc(f)}" data-day="${day}" data-slot="${esc(k)}" aria-label="${_t('Add {0} to a list', esc(f))}">${PLUS_ICON}</button></div>${xIngs([f], has)}</div>`).join('')}</div></div>`;
}
function xMealDay(day, has, label) {
  const hidden = hiddenSlots();
  const slots = [...mealSlots(), ...(hidden.has('holidays') ? [] : extraPlansOn(day).map((p) => [p.slot, slotLabel(p.slot, p)]))];
  const rows = slots.map(([k, l]) => xSlot(day, k, l, has));
  return `<div class="x-day-block"><div class="x-day-h ${day === today() ? 'today' : ''}"><span class="x-dl">${esc(label || `${DOW_LONG[dow(day)]} · ${fmtDate(day, { month: 'short', day: 'numeric' })}`)}</span></div>
    ${rows.join('') || `<p class="x-empty" style="padding:2px 0 6px">${_t('Nothing planned.')}</p>`}</div>`;
}
function foodDumpMenu() {
  return `<div class="food-dump-wrap"><button class="icon-btn food-dump-btn" data-act="food-dump" aria-label="${_t('Food Dump')}" aria-expanded="${!!ui.foodDumpOpen}" aria-controls="food-dump-menu">${icon('wand', 20)}</button>
    ${ui.foodDumpOpen ? `<div class="food-dump-menu" id="food-dump-menu" role="menu" aria-label="${_t('Food Dump options')}">${Object.values(food.FOOD_MODES).map((m) => `<button type="button" class="food-dump-option" data-act="food-mode" data-mode="${m.key}" role="menuitem">${icon(m.icon, 20)}<span>${esc(m.name)}</span></button>`).join('')}</div>` : ''}</div>`;
}
function mealFilterMenu() {
  const hidden = hiddenSlots(); const slots = [...allSlots(), ['holidays', _t('Holiday meals')]];
  return `<div class="meal-filter-wrap"><button class="icon-btn ${hidden.size ? 'is-active' : ''}" data-act="meal-filter-open" aria-label="${_t('Meal filters')}" aria-expanded="${!!ui.mealFiltersOpen}" aria-controls="meal-filter-menu">${icon('filter', 20)}</button>
    ${ui.mealFiltersOpen ? `<div class="meal-filter-menu" id="meal-filter-menu">${_t('<b>Show meals</b>{0}', slots.map(([k, label]) => `<label><input type="checkbox" data-meal-visible="${k}" ${hidden.has(k) ? '' : 'checked'}> ${esc(label)}</label>`).join(''))}<button class="btn small" type="button" data-act="meal-filter-all">${_t('Show all')}</button><button class="btn small ghost" type="button" data-act="meal-filter-close">${_t('Done')}</button></div>` : ''}</div>`;
}
function mealWeekNav(s) {
  return `<div class="meal-week-nav" role="group" aria-label="${_t('Week')}">
    <button class="btn small" data-act="meal-move" data-v="-7" aria-label="${_t('Previous week')}">${icon('chevron-left', 18)}</button>
    <button class="btn small week-label" data-act="meal-this">${s === today() ? _t('This week') : fmtDate(s)}</button>
    <button class="btn small" data-act="meal-move" data-v="7" aria-label="${_t('Next week')}">${icon('chevron', 18)}</button>
    <div class="meal-week-tools"><button class="btn small week-add" data-act="week-to-grocery" aria-label="${_t('Add week to list')}">${icon('plus', 15)}<span>${_t('Add week to list')}</span></button>${mealFilterMenu()}</div>
  </div>`;
}
function inventoryView() {
  const rows = store.list('inventory').slice().sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const child = bdViewer().role === 'child';
  return `<div class="inventory-shell"><div class="inventory-toolbar"><span class="small muted">${rows.length ? _t('{0} item{1} on hand', rows.length, rows.length === 1 ? '' : 's') : _t('Keep track of what is in the kitchen.')}</span>${child ? '' : `<button class="btn small" data-act="food-mode" data-mode="inventory">${_t('{0} Fridge Peek', icon('fridge', 16))}</button>`}</div>
    <div class="inventory-list">${rows.length ? rows.map((i) => `<button class="inventory-row" data-act="inventory-edit" data-id="${esc(i.id)}"><span class="inventory-icon">${icon('fridge', 18)}</span><span class="inventory-copy"><b>${esc(i.name)}</b>${i.quantity || i.note ? `<small>${esc([i.quantity, i.note].filter(Boolean).join(' · '))}</small>` : ''}</span>${child ? '' : icon('pencil', 16)}</button>`).join('') : `<div class="empty-state"><span class="empty-icon">${icon('fridge', 28)}</span><p>${_t('No inventory yet.')}</p><p class="small">${_t('Add an item yourself or let Fridge Peek look at a picture.')}</p></div>`}</div>
    ${child ? '' : `<button class="meal-primary" data-act="inventory-edit">${_t('{0} Add item', icon('plus', 16))}</button>`}</div>`;
}
function mealWeekBoard(s) {
  const t = today(), has = mealOnLists(), openDay = ui.mealDay || null;
  const legend = `<div class="x-legend"><span><span class="x-ing have">${_t('✓ on a list')}</span></span><span><span class="x-ing miss">${_t('missing')}</span></span></div>`;
  const days = [...Array(7)].map((_, i) => addDays(s, i));
  return `${mealShabbosCards(t)}<div class="meal-week">${days.map((d) => { const ms = plannedOn(d); const on = openDay === d;
    const summary = plannedMealLines(ms, planName).map(({ label, name }) => `<span class="meal-day-plan"><strong>${esc(label)}:</strong> ${esc(name)}</span>`).join('');
    return `<section class="meal-day ${d === t ? 'tonight' : ''}"><button type="button" class="meal-day-row" data-act="meal-day" data-day="${d}" aria-expanded="${on}"><b>${d === t ? _t('Tonight') : esc(fmtDate(d, { weekday: 'short' }))}</b><span class="meal-day-summary">${summary || `<i>${_t('Nothing planned')}</i>`}</span>${icon('chevron', 18)}</button>${on ? `<div class="meal-day-body">${legend}${xMealDay(d, has)}</div>` : ''}</section>`; }).join('')}</div>`;
}
function recipeLibrary() {
  const rs = filteredRecipes();
  return `${recipeFilterMenu()}<div class="recipe-shelf">${rs.map((m) => sw.swipeRow(m.id, m.name, `<button type="button" class="recipe-shelf-row" data-act="view-recipe" data-id="${esc(m.id)}"><span class="recipe-symbol">${icon('utensils', 26)}</span><span><b>${esc(m.name)}</b>${recipeMetadata(m)}</span>${icon('chevron', 18)}</button>`, 'div', 'rc-swipe')).join('') || recipeEmpty()}</div><button type="button" class="meal-primary" data-act="meal-library">${icon('book', 24)}<span>${_t('Recipe library')}<small>${_t('Add recipes and manage categories')}</small></span></button>`;
}
function viewMealsBento() {
  const tab = ['recipes', 'inventory'].includes(ui.mealTab) ? ui.mealTab : 'week';
  const t = today(), s = ui.mealWeek;
  const seg = `<div class="meal-topline">${xSeg('meal-tab', tab, [['week', _t('This Week')], ['recipes', _t('Recipes')], ['inventory', _t('Inventory')]], _t('Meals section'))}${bdViewer().role === 'child' ? '' : foodDumpMenu()}</div>`;
  if (tab === 'recipes') return { top: seg, body: recipeLibrary('meal'), details: '' };
  if (tab === 'inventory') return { top: seg, body: inventoryView(), details: '' };
  const extras = `${unscheduledMealsCard()}${weeklyLeftoversCard(s)}`;
  const body = `<div class="meal-week-wrap">${mealWeekNav(s)}${mealWeekBoard(s)}<div class="meal-week-extras">${extras}</div></div>`;
  return { top: seg, body, details: '' };
}

function mealShabbosCards(day) {
  const sh = ui.shabbos;
  if (!hh.showMealShabbosCards(day, kosher()) || !sh || sh.error) return '';
  return `<div class="x-tiles meal-shabbos-cards" role="group" aria-label="${_t('Shabbos times')}">${xTile({ label: _t('Candle Lighting'), value: esc(sh.candles || '—'), sub: sh.candlesDate ? esc(fmtDate(sh.candlesDate, { weekday: 'long', month: 'short', day: 'numeric' })) : '', tag: 'div', cls: 'lav' })}${xTile({ label: _t('Havdalah'), value: esc(sh.havdalah || '—'), sub: sh.parsha ? esc(LANG === 'en' ? sh.parsha.replace(/^Parashat\s+/, 'Parshas ') : jewishName(sh.parsha)) : '', tag: 'div' })}</div>`;
}
const recipeStatusLabel = k => ({ meat: _t('Meat'), dairy: _t('Dairy'), pareve: _t('Parve') }[k] || k);
const filteredRecipes = () => store.list('meals').filter(m => hh.recipeFilterMatches(m, ui.recipeCategories, ui.recipeStatuses, kosher())).sort((a,b) => a.name.localeCompare(b.name));
const recipeEmpty = () => `<p class="empty">${store.list('meals').length ? _t('No recipes match these filters. Clear filters to see all recipes.') : _t('No recipes yet. Open the recipe library to add your first.')}</p>`;
function recipeMetadata(m, library = false) {
  return `<span class="recipe-meta"><small>${esc(m.category || _t('No category'))}</small>${kosher() && ui.recipeShowStatus && m.kind ? `<span class="tag ${esc(m.kind)}">${esc(recipeStatusLabel(m.kind))}</span>` : ''}${m.serves ? `<small>${_t('Serves {0}', esc(m.serves))}</small>` : ''}${library ? `<small>${_t('{0} ingredients{1}', (m.ingredients || []).length, m.directions ? ' ' + _t('· has directions') : '')}</small>` : ''}</span>`;
}
function recipeFilterMenu() {
  const active = ui.recipeCategories.length || (kosher() && ui.recipeStatuses.length);
  const choices = (items, group, selected) => items.map(([v,label]) => `<label><input type="checkbox" data-recipe-toggle="${group}" value="${esc(v)}" ${selected.includes(v) ? 'checked' : ''}>${esc(label)}</label>`).join('');
  return `<div class="recipe-toolbar"><span class="small muted">${_t('{0} recipes', filteredRecipes().length)}</span><div class="recipe-filter-wrap"><button type="button" class="icon-btn chore-filter-button${active ? ' active' : ''}" data-recipe-control="open" aria-label="${_t('Recipe filters')}" aria-expanded="${ui.recipeFiltersOpen}" aria-controls="recipe-filter-options">${icon('filter',20)}</button>${ui.recipeFiltersOpen ? `<div class="recipe-filter-options" id="recipe-filter-options" role="group" aria-label="${_t('Recipe filter options')}"><fieldset><legend>${_t('Category')}</legend>${choices([...categories().map(c => [c,c]), ['__none',_t('No category')]], 'category', ui.recipeCategories)}</fieldset>${kosher() ? `<label class="recipe-status-switch"><input type="checkbox" data-recipe-toggle="show" ${ui.recipeShowStatus ? 'checked' : ''}>${_t('Show status')}</label><fieldset><legend>${_t('Status')}</legend>${choices([['meat',_t('Meat')],['dairy',_t('Dairy')],['pareve',_t('Parve')]], 'status', ui.recipeStatuses)}</fieldset>` : ''}<button type="button" class="btn ghost small" data-recipe-control="clear">${_t('Clear filters')}</button><button type="button" class="btn small" data-recipe-control="close">${_t('Close filters')}</button></div>` : ''}</div></div>`;
}
function weeklyLeftoversCard(week) {
  const rows = store.list('leftovers').filter(l => hh.leftoverInWeek(l,week)).sort((a,b) => a.useBy.localeCompare(b.useBy));
  return xCard(_t('Leftovers'), `<p class="small muted">${_t('Saved food to use through its expiration week.')}</p><div class="x-rows">${rows.map(l => { const st = x15.leftoverStatus(l,today()); return `<div class="x-row weekly-leftover ${st.level}"><button type="button" class="x-main weekly-leftover-open" data-act="edit-leftover" data-id="${esc(l.id)}" aria-label="${_t('Edit {0}', esc(l.name))}"><b>${esc(l.name)}</b><span class="x-s">${_t('Use by {0}', esc(fmtDate(l.useBy,{weekday:'short',month:'short',day:'numeric'})))}</span>${st.level === 'expired' ? `<span class="x-s leftover-warning">${esc(st.label)}</span>` : ''}</button><button type="button" class="x-btn" data-act="leftover-done" data-id="${esc(l.id)}" aria-label="${_t('Mark {0} used', esc(l.name))}">${_t('Mark used')}</button></div>`; }).join('') || `<p class="empty">${_t('No leftovers for this week.')}</p>`}</div><button type="button" class="btn" data-act="new-leftover">${_t('{0} Add leftover', icon('plus',18))}</button>`);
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
  return xCard(_t('Unscheduled meals'), `<p class="small muted">${_t('Meal ideas stay here until you choose a day.')}</p><div class="x-rows">${ideas.map((p) => `<div class="x-row"><span class="x-main"><b>${esc(planName(p))}</b><span class="x-s">${_t('{0} · No day chosen', esc(slotLabel(p.slot)))}</span></span><button type="button" class="x-btn" data-act="meal-idea" data-id="${esc(p.id)}" aria-label="${_t('Choose a day for {0}', esc(planName(p)))}">${_t('Choose day')}</button></div>`).join('') || `<p class="empty">${_t('No unscheduled meals yet. Add an idea here or tell Brain Dump.')}</p>`}</div><button type="button" class="btn" data-act="meal-idea">${_t('{0} Add meal idea', icon('plus', 18))}</button>`);
}
function mealIdeaSheet(id) {
  const current = id ? store.get('mealPlan', id) : null;
  if (id && !isUnscheduledMeal(current)) return;
  sheet(`<h2>${current ? _t('Choose a day') : _t('Add meal idea')}</h2><p class="sheet-sub">${_t('Leave the day empty to keep this in Unscheduled meals.')}</p>
    <label class="field">${_t('Dish')} <input type="text" name="dish" value="${esc(current ? planName(current) : '')}" required maxlength="120"></label>
    <label class="field">${_t('Day (optional)')} <input type="date" name="day"></label>
    <label class="field">${_t('Meal')} <select name="slot">${allSlots().map(([k, l]) => `<option value="${esc(k)}" ${k === (current?.slot || 'dinner') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <div class="sheet-actions">${current ? `<button class="btn danger" value="delete" formnovalidate>${_t('Remove meal idea')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { if (!confirm(_t('Remove “{0}” from Unscheduled meals?', planName(current)))) return false; deleteWithUndo('mealPlan', id, sw.undoLabel(planName(current))); return; }
      const title = String(f.get('dish') || '').trim(); const date = String(f.get('day') || ''); const slot = String(f.get('slot') || 'dinner');
      if (!title || (date && !asst.validDate(date)) || !allSlots().some(([k]) => k === slot)) return false;
      const incoming = current && title === planName(current) ? { ...current, slot } : { foods: title, mealIds: [], mealId: '', slot, ...(current?.prep?{prep:current.prep}:{}) };
      if (date) {
        store.upsert('mealPlan', combineMealPlans(planFor(date, slot), incoming, date, slot));
        if (current) store.remove('mealPlan', current.id);
        ui.mealWeek = startOfWeek(date); ui.mealDay = date;
        toast(_t('{0} planned', title));
      } else { store.upsert('mealPlan', { ...incoming, id: current?.id || uid(), date: '' }); toast(_t('Saved in Unscheduled meals')); }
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
      ${html || `<p class="small muted" style="margin:0">${_t('All meals hidden for this day.')}</p>`}
    </section>`; }).join('')}</div>`;
}
// One food row: ➕ (adds only this item's ingredients) · name · type · ingredients (small).
function mealItemRow(day, slot, m) {
  const ings = ingOf([m]);
  return `<div class="meal-item">${ings.length ? `<button class="add-ic" data-act="item-to-grocery" data-meal="${m.id}" data-day="${day}" data-slot="${esc(slot)}" aria-label="${_t('Add {0} ingredients to a list', esc(m.name))}" title="${_t('Add ingredients to a list')}">${PLUS_ICON}</button>` : '<span class="add-ic none" aria-hidden="true"></span>'}<button class="mi-name" data-act="view-recipe" data-id="${m.id}" title="${esc(m.name)}">${esc(m.name)}</button>${kosher() ? (m.kind ? `<span class="tag ${m.kind}">${m.kind}</span>` : '<span></span>') : ''}${ings.length ? `<span class="mi-ings" title="${esc(ings.join(', '))}">${ings.map(esc).join(', ')}</span>` : ''}</div>`;
}
function foodRow(day, slot, f) {
  return `<div class="meal-item"><button class="add-ic" data-act="food-to-grocery" data-food="${esc(f)}" data-day="${day}" data-slot="${esc(slot)}" aria-label="${_t('Add {0} to a list', esc(f))}" title="${_t('Add to a list')}">${PLUS_ICON}</button><button class="mi-name" data-act="pick-meal" data-day="${day}" data-slot="${esc(slot)}" title="${esc(f)}">${esc(f)}</button><span></span></div>`;
}
function mealSlotHtml(day, k, l) {
  const p = planFor(day, k); const ms = mealsOf(p); const foods = foodsOf(p);
  const h = holidayOf(p); const holName = h ? h.name : p?.holidayName || '';
  const filled = ms.length || foods.length;
  const ingCount = ingOf(ms).length;
  return `<div class="slot ${filled ? 'filled' : ''} ${isHolidaySlot(k) ? 'hol' : ''}" data-slot="${esc(k)}">
    <div class="slot-head"><button class="slot-lbl" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}"><span class="lbl">${esc(l)}</span>${p?.time ? `<span class="tm">${esc(fmtTime(p.time))}</span>` : ''}${holName ? `<span class="hol-tag">🎉 ${esc(holName)}</span>` : ''}</button>
      ${ms.length > 1 && ingCount ? `<button class="mini-btn" data-act="meal-to-grocery" data-day="${day}" data-slot="${esc(k)}" title="${_t('Add the whole meal\'s ingredients')}">${_t('+ all')}</button>` : ''}
      ${filled ? `<button class="mini-btn edit" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}" aria-label="${_t('Edit {0}', esc(l))}">${icon('edit', 18)}</button>` : ''}</div>
    ${filled ? `<div class="meal-items">${ms.map((m) => mealItemRow(day, k, m)).join('')}${foods.map((f) => foodRow(day, k, f)).join('')}</div>` : `<button class="slot-empty" data-act="pick-meal" data-day="${day}" data-slot="${esc(k)}">${_t('+ Plan {0}', esc(l.toLowerCase()))}</button>`}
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
  if (s.useLoc && ui.funLoc) return { lat: ui.funLoc.lat, lon: ui.funLoc.lon, label: _t('your location') };
  const zip = (store.doc.family.zip || '44118').trim();
  const g = ui.funGeo && ui.funGeo.zip === zip ? ui.funGeo : null;
  if (!g) { loadFunGeo(zip); return null; }
  return g.ok ? g : { error: g.error || _t('That zip code wasn’t found. Check it in Settings.') };
}
async function loadFunGeo(zip) {
  if (ui.funGeoLoading === zip) return; ui.funGeoLoading = zip;
  const key = 'homebase.fun.geo.' + zip;
  try { const c = JSON.parse(localStorage.getItem(key)); if (c && c.ok) { ui.funGeo = { ...c, zip }; ui.funGeoLoading = null; rerender(); return; } } catch {}
  try { const r = await fetch('/api/fun/geo?zip=' + encodeURIComponent(zip)); const d = await r.json(); ui.funGeo = { ...d, zip }; if (d.ok) localStorage.setItem(key, JSON.stringify(d)); }
  catch { ui.funGeo = { ok: false, zip, error: _t('Couldn’t look up the zip code (offline?).') }; }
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
    if (!d.ok) throw new Error(d.error || _t('search failed'));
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
  round(cats, 0).catch(() => { if (ui.funRes.key === key) { ui.funRes = merged.size ? { key, places: [...merged.values()].sort((a, b) => a.mi - b.mi), sources, at: 0 } : { key, places: [], error: _t('Couldn’t reach the places search. Try again in a minute.'), at: 0 }; rerender(); } });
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
    <a class="fun-main" href="${esc(fun.mapsUrl(p, APPLE))}" target="_blank" rel="noopener" aria-label="${_t('{0}, open in {1} Maps', esc(p.name), APPLE ? 'Apple' : 'Google')}">
      <span class="fun-ic" aria-hidden="true">${icon(cat && /libr|museum|learn/.test(cat[0]) ? 'book' : cat && /park|garden|outdoor/.test(cat[0]) ? 'leaf' : 'ticket', 28)}</span>
      <span class="t"><b>${esc(p.name)}</b><span class="fun-addr">${esc(p.address || _t('Address not listed'))}${p.approx ? ' ' + _t('(approx.)') : ''}</span>
      <span class="fun-meta">${p.mi != null ? `<span>${_t('{0} mi', p.mi)}</span>` : ''}${ages ? `<span title="${_t('Estimated from the type of place')}">${esc(ages)}</span>` : ''}${info.indoor ? `<span>${_t('Indoor')}</span>` : ''}${p.cat === 'kosher' || (p.cats || []).includes('kosher') ? `<span>${_t('Listed as kosher · check the hechsher')}</span>` : ''}${sv && sv.been ? `<span class="fun-been">${_t('✓ Been{0}', sv.rating ? ' · ' + '★'.repeat(sv.rating) : '')}</span>` : ''}</span></span>
      <span class="fun-price ${est ? 'est' : ''}" title="${est ? _t('Estimated from the type of place') : ''}">${esc(price)}${est ? `<small>${_t('est.')}</small>` : ''}</span>
    </a>
    <div class="fun-acts">
      <button class="x-pill fun-save ${sv && sv.fav ? 'on' : ''}" data-act="fun-fav" data-id="${esc(p.id)}" aria-pressed="${!!(sv && sv.fav)}" aria-label="${_t('Save {0}', esc(p.name))}">${icon('heart', 21)}<span class="sr">${sv && sv.fav ? _t('Saved') : _t('Save')}</span></button>
      <button class="icon-sm ${sv && sv.been ? 'on' : ''}" data-act="fun-been" data-id="${esc(p.id)}" aria-label="${_t('Been there')}">${icon('check', 20)}</button>
      <button class="x-link fun-plan" data-act="fun-cal" data-id="${esc(p.id)}" aria-label="${_t('Plan {0} on the calendar', esc(p.name))}">${_t('+ Plan')}</button>
      <a class="icon-sm map-alt" href="${esc(fun.mapsUrl(p, !APPLE))}" target="_blank" rel="noopener" aria-label="${_t('Open in {0} Maps', APPLE ? 'Google' : 'Apple')}">${icon('map', 20)}</a>
    </div></li>`;
};
function funCtx(s, w) {
  return { cats: funCats(), today: today(), days: [...Array(7)].map((_, i) => addDays(today(), i)), wet: !!(w && w.wet),
    dayLabel: (d) => (d === today() ? _t('Today') : d === addDays(today(), 1) ? _t('Tomorrow') : fmtDate(d, { weekday: 'long', month: 'short', day: 'numeric' })) };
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
  const from = o && !o.error ? (s.useLoc && ui.funLoc ? _t('your location') : (o.label || store.doc.family.zip)) : (store.doc.family.zip || '44118');
  const section = (key) => `<h3>${esc(fun.FUN_PANEL_NAMES[key])}${key === 'dist' ? ` <span style="text-transform:none;letter-spacing:0;font-weight:600">${_t('· from {0}', esc(from))}</span>` : ''}</h3>${key === 'io' && ctx.wet ? `<p class="small muted fun-panel-note">${_t('{0} likely, so indoor places come first unless you pick another.', w.snow ? _t('❄️ Snow') : _t('🌧️ Rain'))}</p>` : ''}
      <div class="fun-opts">${fun.funOptions(key, s, ctx).map((x) => `<button type="button" class="x-pill ${x.sel ? 'on' : ''}" data-act="fun-pick" data-f="${key}" data-v="${esc(x.v)}" aria-pressed="${x.sel}">${x.loc ? icon('locate', 16) + ' ' : x.icon ? x.icon + ' ' : ''}${esc(x.label)}</button>`).join('')}</div>`;
  const panel = ui.funPanel ? `<div class="x-filter" id="fun-panel" role="group" aria-label="${_t('Filters')}">
      ${['dist', 'cat', 'price', 'when', 'io'].map(section).join('')}
      <h3>${_t('Show')}</h3><div class="fun-opts"><button type="button" class="x-pill ${s.view === 'saved' ? 'on' : ''}" data-act="fun-saved" aria-pressed="${s.view === 'saved'}">${_t('{0} Saved only{1}', icon('heart', 14), savedN ? ` (${savedN})` : '')}</button></div>
      <div class="x-filter-acts"><button type="button" class="btn small ghost" data-act="fun-clear">${_t('Reset')}</button><button type="button" class="x-btn" data-act="fun-filter">${_t('Apply')}</button></div></div>` : '';
  const bar = `<div class="x-fun-bar"><button type="button" class="x-pill ${nSet ? 'on' : ''}" id="fun-filter-btn" data-act="fun-filter" aria-expanded="${!!ui.funPanel}" aria-controls="fun-panel">${icon('filter', 16)} ${esc(fun.funFilterLabel(nSet))}</button></div>`;
  const surprise = `<button type="button" class="btn primary page-action" data-act="fun-surprise" ${list.length ? '' : 'disabled'}>${_t('{0} Surprise us', icon('sparkles', 18))}</button>`;
  const pick = ui.funSurprise ? list.find((p) => p.id === ui.funSurprise) : null;
  const srcNote = res && res.sources ? Object.values(res.sources).map((x) => x.source).filter((x, i, a) => x && x !== 'none' && a.indexOf(x) === i) : [];
  return `<div class="fun${ui.funPanel ? ' filtering' : ''}">
  <section class="fun-top">
    ${bar}${xSeg('fun-view', s.view === 'saved' ? 'saved' : 'today', [['today', _t('Discover')], ['saved', _t('Saved')]], _t('Activities view'))}
    ${panel}
  </section>
  ${pick ? `<section class="x-card x-surprise"><header class="x-head"><h2>${_t('Surprise pick')}</h2><button type="button" class="x-link small" data-act="fun-surprise">${_t('Another →')}</button></header><ul class="fun-list x-body">${funRow(pick, s)}</ul></section>` : ''}
  ${w && w.wet && io === 'indoor' && !s.indoor && s.view !== 'saved' ? `<div class="banner fun-rain" role="status"><span>${_t('{0} likely {1}{2}. Showing indoor places.', w.snow ? _t('❄️ Snow') : _t('🌧️ Rain'), day === today() ? _t('today') : fmtDate(day, { weekday: 'long' }), w.chance != null ? ` (${w.chance}%)` : '')}</span></div>` : ''}
  <section class="card fun-results" aria-live="polite">
    ${o && o.error ? `<p class="empty">${esc(o.error)}</p>` : !o && s.view !== 'saved' ? `<p class="empty">${_t('Finding your area…')}</p>`
      : res && res.loading && !list.length ? `<p class="empty">${_t('Searching nearby places…{0}', res.total > 3 ? ' ' + _t('({0} of {1} kinds)', res.done || 0, res.total) : '')}</p>`
      : res && res.error ? `<p class="empty">${esc(res.error)} <button class="btn small" data-act="fun-retry">${_t('Retry')}</button></p>`
      : list.length ? `<p class="small muted fun-count">${_t('{0} place{1}{2}', list.length, list.length === 1 ? '' : 's', s.view === 'saved' ? ' ' + _t('saved') : ' ' + _t('· nearest first'))}</p>${res && res.loading ? `<p class="small muted fun-count">${_t('Still searching… {0} of {1} kinds of places so far', res.done, res.total)}</p>` : ''}<ul class="fun-list">${list.slice(0, s.shown || 30).map((p) => funRow(p, s)).join('')}</ul>${list.length > (s.shown || 30) ? `<button class="btn fun-more" data-act="fun-more">${_t('Load more ({0} more)', list.length - (s.shown || 30))}</button>` : ''}${list.length < 5 && s.r < 50 && s.view !== 'saved' ? `<p class="small muted fun-hint" style="margin-top:8px">${_t('Only a few places are listed this close.')} <button class="btn small" data-act="fun-r" data-v="${fun.DISTANCES.find((d) => d > s.r)}">${_t('Try {0} miles', fun.DISTANCES.find((d) => d > s.r))}</button></p>` : ''}`
      : `<p class="empty">${s.view === 'saved' ? _t('Nothing saved yet. Tap the heart on a place to save it, or the check when you’ve been.') : _t('No places match. Try a bigger distance, another category, or another price.')}</p>`}
    ${surprise}<p class="small muted fun-foot">${_t('Places from OpenStreetMap{0}. Prices marked “est.” are estimates by type of place, not the venue’s own. Tap a place to open it in {1} Maps; the map button opens {2} Maps.', srcNote.length ? ` (${esc(srcNote.join(', '))})` : '', APPLE ? 'Apple' : 'Google', APPLE ? 'Google' : 'Apple')}</p>
  </section></div>`;
}
const funPlaceById = (id) => (ui.funList || []).find((p) => p.id === id) || store.get('funSaved', 'fun:' + id)?.place;
const funPlain = (p) => ({ id: p.id, name: p.name, address: p.address || '', lat: p.lat, lon: p.lon, cat: p.cat, cats: p.cats, tags: p.tags || {} });
function funBeenSheet(p) {
  const sv = funSavedOf(p) || {};
  const d = sheet(`<h2><span class="h-ic">${icon('check', 20)}</span>${esc(p.name)}</h2><p class="small muted" style="margin:-6px 0 0">${esc(p.address || '')}</p>
    <div class="field"><span>${_t('How was it?')}</span><div class="stars-pick" role="radiogroup" aria-label="${_t('Rating')}">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}" ${sv.rating === n ? 'checked' : ''}><span aria-label="${_t('{0} star{1}', n, n > 1 ? 's' : '')}">★</span></label>`).join('')}</div></div>
    <label class="field">${_t('Note (optional)')} <textarea name="note" rows="2" placeholder="${_t('e.g. Great for toddlers, bring socks')}">${esc(sv.note || '')}</textarea></label>
    <div class="sheet-actions">${sv.been ? `<button class="btn danger" value="unbeen" formnovalidate>${_t('Not been')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      const base = { ...(sv.id ? sv : {}), id: 'fun:' + p.id, place: funPlain(p) };
      if (action === 'unbeen') { undoable(sw.undoLabel(p.name), () => store.upsert('funSaved', { ...base, been: false, rating: 0, note: '' })); return; }
      store.upsert('funSaved', { ...base, been: true, beenOn: sv.beenOn || today(), rating: Number(f.get('rating')) || 0, note: String(f.get('note') || '').trim().slice(0, 500) });
      toast(_t('Saved ✓'));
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
  if (!home) return `<div class="leftover-board">${list.map(({ l, st }) => sw.swipeRow(l.id, l.name, `<article class="leftover-tile ${st.level}"><button type="button" class="leftover-open" data-act="edit-leftover" data-id="${esc(l.id)}" aria-label="${_t('Edit {0}', esc(l.name))}"><span class="leftover-symbol">${icon('utensils', 38)}</span><span><b>${esc(l.name)}</b><small>${_t('Made {0}', esc(fmtDate(l.made, { weekday: 'long' })))}</small><small>${esc(st.label)}</small></span>${icon('chevron', 18)}</button><button type="button" class="leftover-used" data-act="leftover-done" data-id="${esc(l.id)}" aria-label="${_t('Mark {0} used', esc(l.name))}">${_t('Mark used')}</button></article>`, 'div', 'lo-swipe')).join('') || `<p class="empty">${_t('No leftovers in the fridge. Save one for a reminder before it goes bad.')}</p>`}</div><button type="button" class="meal-primary" data-act="new-leftover">${icon('plus', 28)}<span>${_t('Add leftover')}<small>${_t('Save for later')}</small></span></button>`;
  return `<section class="card leftovers-card" ${home ? cardAttrs('leftovers') : 'style="margin-bottom:12px"'}><h2><span class="h-ic">${icon('clock', 20)}</span>${_t('Leftovers{0} {1}', home ? ' ' + _t('to use soon') : '', home ? '' : `<button class="btn small" style="margin-inline-start:auto" data-act="new-leftover">${_t('+ Leftover')}</button>`)}</h2>
    ${list.length ? `<ul class="items">${list.map(({ l, st }) => `<li class="item lo ${st.level}"><span class="t"><b>${esc(l.name)}</b><span>${_t('{0} · made {1}', esc(st.label), esc(fmtDate(l.made, { weekday: 'short', month: 'short', day: 'numeric' })))}</span></span>${st.level !== 'ok' ? `<span class="lo-dot ${st.level}" aria-hidden="true"></span>` : ''}<button class="btn small ghost" data-act="leftover-done" data-id="${l.id}">${_t('Used')}</button><button class="x" data-act="edit-leftover" data-id="${l.id}" aria-label="${_t('Edit {0}', esc(l.name))}">${icon('edit', 16)}</button></li>`).join('')}</ul>` : `<p class="empty" style="padding:0">${_t('No leftovers in the fridge. Add one to get a reminder before it goes bad.')}</p>`}
  </section>`;
}
function leftoverSheet(l) {
  const isNew = !l; const t = today();
  l = l || { name: '', made: t, useBy: '' };
  const d = sheet(`<h2>${isNew ? _t('Add a leftover') : _t('Edit leftover')}</h2>
    <label class="field">${_t('What')} <input type="text" name="name" value="${esc(l.name)}" required placeholder="${_t('e.g. Chicken soup')}" list="lo-meals" autocomplete="off"><datalist id="lo-meals">${store.list('meals').map((m) => `<option value="${esc(m.name)}">`).join('')}</datalist></label>
    <div class="grid two"><label class="field">${_t('Made')} <input type="date" name="made" value="${esc(l.made)}" max="${t}"></label><label class="field">${_t('Use by')} <input type="date" name="useBy" value="${esc(l.useBy || x15.defaultUseBy(l.name, l.made))}"></label></div>
    <p class="small muted" style="margin:-4px 0 0">${_t('Use-by starts at 3 days for meat, fish, dairy, rice and soups, 4 for everything else. Change it if you like.')}</p>
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { deleteWithUndo('leftovers', l.id); return; }
      const name = String(f.get('name')).trim(); if (!name) return false;
      const made = String(f.get('made') || t);
      store.upsert('leftovers', { ...(isNew ? {} : l), name, made, useBy: String(f.get('useBy') || x15.defaultUseBy(name, made)), done: false });
      toast(isNew ? _t('Leftover added') : _t('Saved'));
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
  const d = sheet(`<h2>${_t('{0} What can I make?', icon('search', 20))}</h2>
    <label class="field">${_t('What do you have?')} <span class="small muted">${_t('type, comma between items, or tick below')}</span><input type="text" id="have-in" value="${esc(have.join(', '))}" placeholder="${_t('e.g. eggs, tomatoes, feta')}" autocomplete="off"></label>
    <div class="chips have-chips">${all.slice(0, 80).map((i) => `<button type="button" class="pill ${have.some((h) => glist.normName(h) === glist.normName(i)) ? 'sel' : ''}" data-have="${esc(i)}">${esc(i)}</button>`).join('')}</div>
    <div id="can-list" class="grid" style="gap:6px;margin-top:6px"></div>
    <div class="sheet-actions"><button class="btn ghost" value="clear" formnovalidate>${_t('Clear')}</button><span class="spacer"></span><button class="btn primary" value="cancel" formnovalidate>${_t('Done')}</button></div>`,
    (f, action) => { if (action === 'clear') { localStorage.removeItem(HAVE_KEY); return; } });
  const inp = d.querySelector('#have-in');
  const cur = () => inp.value.split(',').map((x) => x.trim()).filter(Boolean);
  const draw = () => {
    const h = cur(); localStorage.setItem(HAVE_KEY, JSON.stringify(h));
    d.querySelectorAll('[data-have]').forEach((b) => b.classList.toggle('sel', h.some((x) => glist.normName(x) === glist.normName(b.dataset.have))));
    const ranked = h.length ? x15.rankRecipes(store.list('meals'), h) : [];
    d.querySelector('#can-list').innerHTML = !h.length ? `<p class="empty">${_t('Add what you have and recipes show here, best match first.')}</p>`
      : ranked.length ? ranked.slice(0, 25).map((x) => `<button type="button" class="item can-row" data-can="${x.recipe.id}"><span class="t"><b>${esc(x.recipe.name)}</b><span>${x.missing.length ? _t('missing: {0} · {1}', x.missing.length, esc(x.missing.map((i) => glist.parseIng(i).name).join(', '))) : _t('you have everything')}</span></span><span class="pill ${x.missing.length ? '' : 'sel'}">${x.have}/${x.total}</span></button>`).join('')
      : `<p class="empty">${_t('No recipe uses those. Try another ingredient.')}</p>`;
  };
  inp.addEventListener('input', draw);
  d.querySelector('.have-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-have]'); if (!b) return; const h = cur(); const k = glist.normName(b.dataset.have); const i = h.findIndex((x) => glist.normName(x) === k); if (i >= 0) h.splice(i, 1); else h.push(b.dataset.have); inp.value = h.join(', '); draw(); });
  d.querySelector('#can-list').addEventListener('click', (e) => { const b = e.target.closest('[data-can]'); if (!b) return; const m = store.get('meals', b.dataset.can); if (m) recipeViewSheet(m); });
  draw();
}

function inventorySheet(id) {
  const current = id ? store.get('inventory', id) : null;
  if (id && !current) return;
  sheet(`<h2>${current ? _t('Edit inventory item') : _t('Add inventory item')}</h2>
    <label class="field">${_t('Name')} <input name="name" required maxlength="80" value="${esc(current?.name || '')}" placeholder="${_t('e.g. eggs')}"></label>
    <label class="field">${_t('Quantity')} <input name="quantity" maxlength="60" value="${esc(current?.quantity || '')}" placeholder="${_t('e.g. 1 dozen')}"></label>
    <label class="field">${_t('Note')} <input name="note" maxlength="160" value="${esc(current?.note || '')}" placeholder="${_t('e.g. in the freezer')}"></label>
    <div class="sheet-actions">${current ? `<button class="btn ghost" value="delete" formnovalidate>${_t('Remove')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${current ? _t('Save') : _t('Add item')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { deleteWithUndo('inventory', id); return; }
      if (action === 'cancel') return;
      const item = food.cleanInventoryItem({ name: String(f.get('name') || ''), quantity: String(f.get('quantity') || ''), note: String(f.get('note') || '') });
      if (!item) return false;
      store.upsert('inventory', { ...(current || {}), ...item }); toast(current ? _t('Inventory updated') : _t('Added to Inventory'));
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
  const messages = { sync: _t('Turn on family sync before using Food Dump.'), credits: _t('The kitchen helper is out of credits. Please try again later.'), busy: _t('The kitchen helper is busy. Please try again in a moment.'), unclear: _t('I could not understand that. Try a clearer picture, recording or recipe.'), 'too long': _t('That recording is too long. Please choose a shorter one.'), ai: _t('The kitchen helper could not answer. Please try again.'), server: _t('Something went wrong. Please try again.'), 'bad request': _t('That Food Dump request could not be used.') };
  return messages[error] || (typeof error === 'string' && !['bad request', 'server'].includes(error) ? error : _t('Food Dump could not finish. Please try again.'));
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
    <p class="small muted">${inventory ? _t('Take a picture or short video of the fridge, freezer or pantry. You will review every item before it is saved.') : voice ? _t('Record or choose a recipe spoken aloud. You will review the recipe before it is saved.') : mode === 'url' ? _t('Paste a recipe page address. You will review the recipe before it is saved.') : _t('Take or choose a picture of a recipe. You will review it before it is saved.')}</p>
    ${inventory ? `<div class="food-media-choices" role="group" aria-label="${_t('Fridge, freezer or pantry')}">${foodMedia.FOOD_MEDIA_SOURCES.map((source) => `<button type="button" class="btn food-media-choice" data-food-media-source="${source.key}">${icon(source.icon, 22)}<span>${esc(source.label)}</span></button>`).join('')}</div><input type="file" name="media" accept="image/*,video/*" hidden><p class="small muted food-media-name" data-food-media-name aria-live="polite"></p>` : mode === 'photo' ? `<label class="field">${_t('Recipe picture')} <input type="file" name="image" accept="image/*" required></label>` : voice ? `<label class="field">${_t('Recording')} <input type="file" name="audio" accept="audio/*"></label><div class="food-record"><button class="btn small" type="button" data-food-record>${_t('Start recording')}</button><span class="small muted" data-food-record-status></span></div>` : `<label class="field">${_t('Recipe web address')} <input type="url" name="url" required placeholder="https://…" value="` + esc(preset) + '"></label>'}
    <p class="small food-status" data-food-status aria-live="polite"></p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${inventory ? _t('Look for food') : voice ? _t('Create recipe') : _t('Read recipe')}</button></div>`,
    (f, action, form) => { if (action === 'cancel') return; foodSubmit(d, form, mode); return false; });
  if (inventory) {
    const input = d.querySelector('[name="media"]');
    const name = d.querySelector('[data-food-media-name]');
    d.addEventListener('click', (e) => {
      const button = e.target.closest('[data-food-media-source]');
      const source = button && foodMedia.FOOD_MEDIA_SOURCES.find((x) => x.key === button.dataset.foodMediaSource);
      if (!source || !input) return;
      input.accept = source.accept;
      if (source.capture) input.setAttribute('capture', source.capture); else input.removeAttribute('capture');
      input.value = '';
      if (name) name.textContent = '';
      input.click();
    });
    input?.addEventListener('change', () => { if (name) name.textContent = input.files?.[0]?.name || ''; });
  }
  if (voice) {
    d.addEventListener('click', (e) => { if (e.target.closest('[data-food-record]')) foodRecordToggle(d); });
    d.addEventListener('close', () => foodRecordStop(), { once: true });
  }
  return d;
}
async function foodSubmit(d, form, mode) {
  const save = form.querySelector('button[value="save"]'); const status = d.querySelector('[data-food-status]');
  if (save) save.disabled = true; if (status) status.textContent = mode === 'suggest' ? _t('Finding ideas…') : _t('Reading…');
  try {
    const result = await foodCall(mode, async (body) => {
      if (mode === 'inventory') {
        const file = form.querySelector('[name="media"]')?.files?.[0];
        if (!file) throw new Error(_t('Choose a picture or video first.'));
        const frames = await foodMedia.prepareFoodMedia(file);
        frames.forEach((frame, i) => body.append('images', frame, `kitchen-${i + 1}.jpg`));
      } else if (mode === 'photo') {
        const file = form.querySelector('[name="image"]')?.files?.[0];
        if (!file) throw new Error(_t('Choose a recipe picture first.'));
        body.append('image', await foodMedia.prepareFoodMedia(file).then((x) => x[0]), 'recipe.jpg');
      } else if (mode === 'voice') {
        const file = form.querySelector('[name="audio"]')?.files?.[0];
        const audio = FOOD_REC.blob || file;
        if (!audio) throw new Error(_t('Choose a recording or record one first.'));
        if (audio.size < 1024) throw new Error(_t('That recording is too short. Try again.'));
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
  if (!rows.length) { toast(_t('I could not recognize any food. Try a clearer picture.')); return; }
  const d = sheet(`<h2>${_t('Review Inventory')}</h2><p class="small muted">${_t('Only checked items are saved. Matching items already on hand are marked.')}</p>
    <div class="food-review-list">${rows.map((r, i) => `<label class="food-review-row ${r.already ? 'is-duplicate' : ''}"><input type="checkbox" data-food-item="${i}" ${r.on ? 'checked' : ''} ${r.already ? 'disabled' : ''}><span><b>${esc(r.name)}</b><small>${esc([r.quantity, r.note, r.already ? _t('Already in Inventory') : r.update ? _t('Updates the matching item') : ''].filter(Boolean).join(' · '))}</small></span></label>`).join('')}</div>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save" data-food-save>${_t('Approve & save')}</button></div>`,
    (f, action, form) => {
      if (action === 'cancel') return;
      const picked = rows.filter((r, i) => form.querySelector(`[data-food-item="${i}"]`)?.checked);
      picked.forEach((r) => { const old = r.existingId ? store.get('inventory', r.existingId) || {} : {}; store.upsert('inventory', { ...old, id: r.existingId || undefined, name: r.name, quantity: r.quantity || old.quantity || '', note: r.note || old.note || '' }); });
      toast(picked.length ? _t('Saved {0} inventory item{1}', picked.length, picked.length === 1 ? '' : 's') : _t('Nothing saved'));
    });
  const update = () => { const n = d.querySelectorAll('[data-food-item]:checked:not(:disabled)').length; const b = d.querySelector('[data-food-save]'); if (b) { b.disabled = !n; b.textContent = n ? _t('Approve & save ({0})', n) : _t('Nothing selected'); } };
  d.addEventListener('change', update); update();
}
function foodRecipeReview(result) {
  const original = food.cleanRecipe(result, result?.source || '');
  if (!original) { toast(_t('I could not read a recipe. Try a clearer picture, recording or page.')); return; }
  sheet(`<h2>${_t('Review recipe')}</h2><p class="small muted">${_t('Nothing is saved until you approve this recipe.')}</p>
    <label class="field">${_t('Recipe name')} <input name="name" required maxlength="120" value="${esc(original.name)}"></label>
    <label class="field">${_t('Ingredients')} <textarea name="ingredients" rows="7">${esc(original.ingredients.join('\n'))}</textarea></label>
    <label class="field">${_t('Directions')} <textarea name="directions" rows="7">${esc(original.directions)}</textarea></label>
    <div class="form-row"><label class="field">${_t('Servings')} <input name="serves" maxlength="40" value="${esc(original.serves)}"></label><label class="field">${_t('Category')} <input name="category" maxlength="40" value="${esc(original.category)}" list="food-categories"></label></div>
    <datalist id="food-categories">${categories().map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>
    <label class="field">${_t('Type')} <select name="kind"><option value="">${_t('Not specified')}</option>${['meat', 'dairy', 'pareve'].map((k) => `<option value="${k}" ${original.kind === k ? 'selected' : ''}>${k === 'pareve' ? _t('Parve') : k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></label>
    ${original.source ? `<p class="small"><a href="${esc(original.source)}" target="_blank" rel="noopener">${_t('Open recipe source')}</a></p>` : ''}
    ${result?.heard ? `<details class="small"><summary>${_t('What I heard')}</summary><p>${esc(result.heard)}</p></details>` : ''}
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Approve & save')}</button></div>`,
    (f, action) => {
      if (action === 'cancel') return;
      const recipe = food.cleanRecipe({ name: String(f.get('name') || ''), ingredients: String(f.get('ingredients') || '').split('\n'), directions: String(f.get('directions') || ''), serves: String(f.get('serves') || ''), category: String(f.get('category') || ''), kind: String(f.get('kind') || ''), source: original.source });
      if (!recipe) return false;
      ui.mealTab = 'recipes';
      store.upsert('meals', { name: recipe.name, ingredients: recipe.ingredients, directions: recipe.directions, serves: recipe.serves, category: recipe.category, kind: recipe.kind, source: recipe.source }); badgeTick('kitchen', recipe.name);
      rerender(); toast(_t('Recipe saved'));
    });
}
function foodSuggestSheet() {
  const have = store.list('inventory').map((i) => i.name).filter(Boolean);
  const ranked = have.length ? x15.rankRecipes(store.list('meals'), have) : [];
  const d = sheet(`<h2>${_t('{0} What’s Cooking?', icon('sparkles', 21))}</h2><p class="small muted">${_t('Your recipes are ranked against Inventory first. Online ideas are optional and always show their source.')}</p>
    <div class="food-suggest-section"><h3>${_t('From your recipes')}</h3>${!have.length ? `<p class="empty">${_t('Add a few items to Inventory first.')}</p>` : ranked.length ? ranked.slice(0, 12).map((x) => `<button class="food-suggest-row" type="button" data-food-local="${esc(x.recipe.id)}"><span><b>${esc(x.recipe.name)}</b><small>${x.missing.length ? _t('{0} missing', x.missing.length) : _t('You have everything')}</small></span><strong>${x.have}/${x.total}</strong></button>`).join('') : `<p class="empty">${_t('No close recipe matches yet.')}</p>`}</div>
    <div class="food-suggest-section"><h3>${_t('Online ideas')}</h3><button class="btn small" type="button" data-food-online ${have.length ? '' : 'disabled'}>${_t('{0} Find online ideas', icon('search', 15))}</button><div id="food-online-results" aria-live="polite"></div></div>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Done')}</button></div>`, () => {});
  d.addEventListener('click', async (e) => {
    const local = e.target.closest('[data-food-local]');
    if (local) { const m = store.get('meals', local.dataset.foodLocal); d.close(); if (m) recipeViewSheet(m); return; }
    const imported = e.target.closest('[data-food-import]');
    if (imported) { const url = imported.dataset.foodImport; d.close(); foodDumpSheet('url', url); return; }
    const button = e.target.closest('[data-food-online]');
    if (!button) return;
    button.disabled = true; button.textContent = _t('Finding ideas…');
    try {
      const result = await foodCall('suggest');
      const ideas = food.cleanSuggestions(result?.suggestions);
      d.querySelector('#food-online-results').innerHTML = ideas.length ? ideas.map((x) => `<div class="food-online-row"><a href="${esc(x.url)}" target="_blank" rel="noopener"><b>${esc(x.name)}</b>${x.reason ? `<small>${esc(x.reason)}</small>` : ''}</a><button class="btn small" type="button" data-food-import="${esc(x.url)}">${_t('Review for Recipes')}</button></div>`).join('') : `<p class="empty">${_t('No online ideas found.')}</p>`;
      button.textContent = _t('Find more ideas'); button.disabled = false;
    } catch (error) { d.querySelector('#food-online-results').innerHTML = `<p class="food-status">${esc(error.message)}</p>`; button.textContent = _t('Try again'); button.disabled = false; }
  });
}
const FOOD_REC = { rec: null, stream: null, chunks: [], blob: null, timer: null };
async function foodRecordToggle(d) {
  const button = d.querySelector('[data-food-record]'); const status = d.querySelector('[data-food-record-status]');
  if (FOOD_REC.rec?.state === 'recording') { FOOD_REC.rec.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { if (status) status.textContent = _t('Recording is not available here. Choose a recording instead.'); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream); FOOD_REC.rec = rec; FOOD_REC.stream = stream; FOOD_REC.chunks = []; FOOD_REC.blob = null;
    rec.ondataavailable = (e) => { if (e.data.size) FOOD_REC.chunks.push(e.data); };
    rec.onstop = () => {
      FOOD_REC.blob = new Blob(FOOD_REC.chunks, { type: rec.mimeType || 'audio/webm' });
      stream.getTracks().forEach((t) => t.stop()); FOOD_REC.stream = null; FOOD_REC.rec = null;
      if (FOOD_REC.timer) clearTimeout(FOOD_REC.timer);
      if (button) button.textContent = _t('Record again'); if (status) status.textContent = _t('Recording ready to review.');
    };
    rec.start(); if (button) button.textContent = _t('Stop recording'); if (status) status.textContent = _t('Recording…');
    FOOD_REC.timer = setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, 300000);
  } catch { if (status) status.textContent = _t('Microphone access was not available. Choose a recording instead.'); }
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
  sheet(`<h2>${_t('Copy “{0}”', esc(h.name))}</h2><p class="small muted" style="margin:-6px 0 0">${_t('Copies {0} meal{1}, {2} to-do{3} (unticked) and the guest counts. Pick the new first day; the meals keep their day number.', nPlans, nPlans === 1 ? '' : 's', nTodos, nTodos === 1 ? '' : 's')}</p>
    <label class="field">${_t('Name')} <input type="text" name="name" value="${esc(h.name.replace(/\b(19|20)\d{2}\b/, (y) => String(Number(y) + 1)))}" required></label>
    <label class="field">${_t('First day')} <input type="date" name="start" value="${next}" required></label>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Copy')}</button></div>`,
    (f) => {
      const start = String(f.get('start') || ''); if (!start) return false;
      const { holiday, plans, todos } = x15.copyHoliday(h, store.list('mealPlan'), store.list('todos'), { id: uid(), name: String(f.get('name')).trim() || h.name, start });
      const carry=plans.some(p=>p.prep) && confirm(_t('Keep Prep Ahead reminders on the copied meals? Their times move with the new dates.'));if(!carry)plans.forEach(p=>delete p.prep);
      store.upsert('holidays', holiday); for (const p of plans) store.upsert('mealPlan', p); for (const t of todos) store.upsert('todos', t);
      toast(_t('Copied to {0}', fmtDate(start, { month: 'short', day: 'numeric', year: 'numeric' })));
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
    out.push({ key: 'm:' + m.id, label: _t('{0}’s birthday', m.name), date: m.birthdate, emoji: '🎂', color: m.color });
    if (kosher() && m.hebBday) out.push({ key: 'mh:' + m.id, label: _t('{0}’s Hebrew birthday', m.name), date: m.birthdate, emoji: '🎂', color: m.color, heb: true });
  }
  for (const d of store.list('dates')) if (d.date || d.hebrewYear) {
    if (d.kind === 'yahrtzeit') { if (kosher()) out.push({ key:'d:'+d.id, label:_t('Yahrtzeit ·') + ' '+d.label, date:d.date || '2000-01-01', emoji:'🕯', id:d.id, heb:true, yahrtzeit:true }); continue; }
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
  return `<section class="card dates-card" aria-labelledby="h-dates" ${cardAttrs('dates')}><h2 id="h-dates"><span class="h-ic">${icon('gift', 20)}</span>${_t('Birthdays & dates')}</h2>
    <ul class="items">${up.map((x) => `<li class="item date-row"><span class="emo" aria-hidden="true">${x.emoji}</span><span class="t"><b>${esc(x.label)}</b><span>${esc(fmtDate(x.date === x.nextHeb ? x.date : (x.nextHeb || x.date), { weekday: 'short', month: 'short', day: 'numeric' }))}${x.heb ? ` · ${esc(hebDate(x.hebLabel))}${x.hebYears ? ` · ${x.emoji === '💍' ? _t('{0} years', x.hebYears) : _t('turns {0}', x.hebYears)}` : ''}` : x.turning ? ` · ${x.label.includes('anniversary') || x.emoji === '💍' ? x.turning + ' years' : 'turns ' + x.turning}` : ''}</span></span><span class="count ${x.days <= 7 ? 'soon' : ''}">${x.days === 0 ? _t('Today!') : x.days === 1 ? _t('Tomorrow') : _t('{0} days', x.days)}</span></li>`).join('')}</ul>
  </section>`;
}
function dateSheet(dt) {
  const isNew = !dt; dt = dt || { label: '', date: '', kind: 'anniversary', heb: false };
  sheet(`<h2>${isNew ? _t('Add a date') : _t('Edit date')}</h2>
    <label class="field">${_t('Name')} <input type="text" name="label" value="${esc(dt.label)}" required placeholder="${_t('e.g. Our anniversary, Bubby’s birthday')}"></label>
    <div class="grid two"><label class="field">${_t('Date')} <input type="date" name="date" value="${esc(dt.date || '')}"></label>
    <label class="field">${_t('Kind')} <select name="kind">${[['anniversary', _t('Anniversary')], ['birthday', _t('Birthday')], ['other', _t('Other')], ...(kosher() ? [['yahrtzeit',_t('Yahrtzeit')]] : [])].map(([v, l]) => `<option value="${v}" ${dt.kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    ${kosher() ? `<label class="item switch-row"><span class="t">${_t('<b>Hebrew date</b>')}<span>${_t('Count down to it on the Hebrew calendar')}</span></span><input type="checkbox" class="switch" name="heb" ${dt.heb ? 'checked' : ''}></label>` : ''}
    ${kosher() ? `<details ${dt.kind === 'yahrtzeit' ? 'open' : ''}><summary>${_t('Yahrtzeit details')}</summary><p class="small muted">${_t('Enter the Hebrew date of passing, or a civil date above. Confirm the Hebrew date before saving. Uses Hebcal’s yahrtzeit calculation; confirm your family’s observance if needed.')}</p><label class="check"><input type="checkbox" name="afterSunset" ${dt.afterSunset?'checked':''}>${_t('Civil date was after sunset')}</label><div class="grid two"><label class="field">${_t('Hebrew year')} <input type="number" name="hebrewYear" min="5000" max="6500" value="${dt.hebrewYear||''}"></label><label class="field">${_t('Hebrew day')} <input type="number" name="hebrewDay" min="1" max="30" value="${dt.hebrewDay||''}"></label></div><label class="field">${_t('Hebrew month')} <select name="hebrewMonth">${[[1,'Nisan'],[2,'Iyyar'],[3,'Sivan'],[4,'Tamuz'],[5,'Av'],[6,'Elul'],[7,'Tishrei'],[8,'Cheshvan'],[9,'Kislev'],[10,'Tevet'],[11,'Shvat'],[12,'Adar / Adar I'],[13,'Adar II']].map(([n,l])=>`<option value="${n}" ${Number(dt.hebrewMonth||7)===n?'selected':''}>${hebMonth(l)}</option>`).join('')}</select></label><label class="check"><input type="checkbox" name="dateNotify" ${dt.reminderTime?'checked':''}>${_t('Remind me')}</label><label class="check"><input type="checkbox" name="previous" ${dt.reminderPrevious?'checked':''}>${_t('The preceding evening')}</label><label class="field">${_t('Reminder time')} <input type="time" name="dateReminderTime" value="${esc(dt.reminderTime||'19:00')}"></label></details>` : ''}
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { deleteWithUndo('dates', dt.id); return; }
      const label = String(f.get('label')).trim(); const date = String(f.get('date') || ''); if (!label) return false;
      let yr={};if(f.get('kind')==='yahrtzeit'){try{const input={date,afterSunset:!!f.get('afterSunset'),hebrewYear:Number(f.get('hebrewYear')),hebrewMonth:Number(f.get('hebrewMonth')),hebrewDay:Number(f.get('hebrewDay'))};const h=yahr.confirmedHebrew(input);if(!h || !confirm(_t('Confirm Hebrew date of passing: {0}?', hebDate(h.hebLabel))))return false;yr={...h,date:iso(yahr.deathDate(input).greg()),reminderTime:f.get('dateNotify')?String(f.get('dateReminderTime')||'19:00'):'',reminderPrevious:!!f.get('previous'),heb:true};const next=yahr.nextYahrtzeit(yr,today());if(next)yr.nextDate=next.date;}catch{toast(_t('Check the Hebrew date'));return false;}}else if(!date){toast(_t('Choose a date'));return false;}
      store.upsert('dates', { ...(isNew ? {} : dt), label, date, kind: String(f.get('kind') || 'other'), heb: kosher() ? !!f.get('heb') : !!dt.heb, ...yr });
      if(yr.reminderTime)enablePush(true);
      toast(isNew ? _t('Date added') : _t('Saved'));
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
  return `<section class="card budgets-card" id="budgets" style="margin-bottom:14px"><h2><span class="h-ic">${icon('chart', 20)}</span>${_t('Budgets · {0}', esc(MONTHS[Number(month.slice(5)) - 1]))}<span class="spacer"></span><button class="btn small" data-act="new-budget">${_t('+ Budget')}</button>${live ? '' : `<button class="btn small primary" data-act="new-spend">${_t('+ Spending')}</button>`}</h2>
    <p class="small muted" style="margin:-6px 0 8px">${live ? _t('Spending comes from {0} (this month, by category name).', esc(ba.providerOf(activeBudget())?.name || _t('your budget app'))) : _t('Spending you enter here. Connect a budget app and it fills in by itself.')}</p>
    ${rows.length ? rows.map(({ b, spent, pct, level }) => `<button class="budget ${level}" data-act="edit-budget" data-id="${b.id}"><div class="top"><b>${esc(b.category)}</b><span class="amt">${usd(spent)} <span class="muted small">${_t('of {0}', usd(Number(b.amount) || 0))}</span></span></div><div class="bar-track"><div class="bar-fill ${level}" style="width:${Math.min(100, pct).toFixed(0)}%"></div></div>${level ? `<div class="small budget-alert ${level}">${level === 'over' ? _t('Over by {0}', usd(spent - b.amount)) : _t('{0}% used · {1} left', pct.toFixed(0), usd(b.amount - spent))}</div>` : ''}</button>`).join('') : `<p class="empty" style="padding:0">${_t('Set a monthly budget for a category (Groceries, Eating out, Kids…).')}</p>`}
    ${!live && recent.length ? `<h3 class="sub-h" style="margin-top:12px">${_t('This month')}</h3><ul class="items">${recent.map((e) => `<li class="item"><span class="t"><b>${esc(e.note || e.category)}</b><span>${esc(e.category)} · ${esc(fmtDate(e.date, { month: 'short', day: 'numeric' }))}</span></span><span class="amt">${usd(e.amount)}</span><button class="x" data-act="edit-spend" data-id="${e.id}" aria-label="${_t('Edit')}">${icon('edit', 16)}</button></li>`).join('')}</ul>` : ''}
  </section>`;
}
function budgetCats() {
  const s = new Set(store.list('budgets').map((b) => b.category));
  if (ynabLive() && ui.money) for (const g of ui.money.groups) for (const c of g.categories) s.add(c.name);
  for (const c of [_t('Groceries'), _t('Eating out'), _t('Kids'), _t('Household'), _t('Gas'), _t('Gifts'), _t('Fun')]) s.add(c);
  return [...s];
}
function budgetSheet(b) {
  const isNew = !b; b = b || { category: '', amount: '' };
  sheet(`<h2>${isNew ? _t('New budget') : _t('Edit budget')}</h2>
    <label class="field">${_t('Category')} <input type="text" name="category" value="${esc(b.category)}" required list="bud-cats" autocomplete="off" placeholder="${_t('e.g. Groceries')}"><datalist id="bud-cats">${budgetCats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <label class="field">${_t('Monthly amount')} <input type="number" name="amount" min="1" step="1" inputmode="decimal" value="${esc(b.amount)}" required></label>
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { deleteWithUndo('budgets', b.id, sw.undoLabel(b.category)); return; }
      const category = String(f.get('category')).trim(); const amount = Math.round(Number(f.get('amount')) * 100) / 100; if (!category || !(amount > 0)) return false;
      store.upsert('budgets', { ...(isNew ? {} : b), category, amount }); toast(_t('Budget saved'));
    });
}
function spendSheet(e) {
  const isNew = !e; e = e || { date: today(), category: store.list('budgets')[0]?.category || '', amount: '', note: '' };
  sheet(`<h2>${isNew ? _t('Add spending') : _t('Edit spending')}</h2>
    <div class="grid two"><label class="field">${_t('Amount')} <input type="number" name="amount" min="0.01" step="0.01" inputmode="decimal" value="${esc(e.amount)}" required></label><label class="field">${_t('Date')} <input type="date" name="date" value="${esc(e.date)}" required></label></div>
    <label class="field">${_t('Category')} <input type="text" name="category" value="${esc(e.category)}" required list="sp-cats" autocomplete="off"><datalist id="sp-cats">${budgetCats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <label class="field">${_t('Note')} <input type="text" name="note" value="${esc(e.note || '')}" placeholder="${_t('optional, e.g. Costco')}"></label>
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { deleteWithUndo('spend', e.id, sw.undoLabel(e.note || e.category)); return; }
      const amount = Math.round(Number(f.get('amount')) * 100) / 100; const category = String(f.get('category')).trim(); if (!(amount > 0) || !category) return false;
      store.upsert('spend', { ...(isNew ? {} : e), amount, category, date: String(f.get('date')), note: String(f.get('note') || '').trim() }); toast(_t('Saved'));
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
  if (hol.isContiguous(ds)) return _t('{0} – {1} · {2} days', f(ds[0]), f(ds[n - 1]), n);
  return n <= 3 ? _t('{0} · {1} days', ds.map(f).join(', '), n) : _t('{0} – {1} · {2} days picked', f(ds[0]), f(ds[n - 1]), n);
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
    if (i.hebrew) learnHebrew(i.title, i.hebrew);
    out.push({ name: jewishName(b), date: i.date, hebrew: i.hebrew, yomtov: i.yomtov });
  }
  return out;
}
const inDays = (n) => (n <= 0 ? _t('Today') : n === 1 ? _t('Tomorrow') : _t('in {0} days', n));
function holidaysTop() {
  const t = today(); const items = loadHolYear(); const yr = items ? yearHolidays(items, t) : [];
  const planned = upcomingHolidays();
  let hero = '';
  if (kosher() && yr.length) {
    const h = yr[0]; const n = daysBetween(t, h.date); const nx = yr[1];
    const fb = (items || []).find((i) => i.date === h.date && /^Fast begins/i.test(i.title)); const fe = (items || []).find((i) => i.date === h.date && /^Fast ends/i.test(i.title));
    hero = xHero({ eyebrow: _t('Next Up · {0}', fmtDate(h.date, { weekday: 'short', month: 'short', day: 'numeric' })), tag: n <= 0 ? _t('Today') : n === 1 ? _t('Tomorrow') : _t('In {0} days', n),
      title: `${esc(h.name)}${fb && fb.time ? ' ' + _t('· Fast Begins {0}', esc(fb.time)) : ''}`,
      foot: `${fe && fe.time ? `<span>${_t('Fast ends <b>{0}</b>', esc(fe.time))}</span>` : `<span>${esc(fmtDate(h.date, { weekday: 'long', month: 'long', day: 'numeric' }))}</span>`}${nx ? `<span>${_t('Next: <b>{0}</b> ({1} days)', esc(nx.name), daysBetween(t, nx.date))}</span>` : ''}` });
  } else if (planned.length) {
    const h = planned[0]; const n = daysBetween(t, h.start);
    hero = xHero({ eyebrow: _t('Next Up'), tag: n <= 0 ? _t('Now') : n === 1 ? _t('Tomorrow') : _t('In {0} days', n), title: esc(h.name), foot: `<span>${esc(holidayWhen(h))}</span>${planned[1] ? `<span>${_t('Next: <b>{0}</b>', esc(planned[1].name))}</span>` : ''}` });
  } else if (kosher() && !items) hero = xHero({ eyebrow: _t('Next Up'), title: _t('Loading the Jewish calendar…') });
  // Active prep checklist: the next planned holiday's to-dos (the count is display-only)
  const act = planned[0];
  let prep = '';
  if (act) {
    const todos = sortTodos(store.list('todos').filter((x) => x.listId === hol.holListId(act.id)));
    const done = todos.filter((x) => x.done).length;
    prep = xCard(_t('{0} Prep · {1}', act.name, fmtDate(act.start, { month: 'short', day: 'numeric' })), (todos.map((x) => `<div class="x-row ${x.done ? 'done' : ''}">${xCheck(`data-act="toggle-todo" data-id="${esc(x.id)}"`, x.done, x.title)}<span class="x-main"><span class="x-t">${esc(x.title)}</span></span>${x.due ? `<span class="x-end x-muted">${esc(dueLabel(x.due))}</span>` : x.done ? `<span class="x-end x-muted">${_t('Done')}</span>` : ''}</div>`).join('') || `<p class="x-empty">${_t('No prep to-dos yet. Add them in the plan below.')}</p>`),
      { right: `<span class="x-badge lav" aria-label="${_t('{0} of {1} done', done, todos.length)}">${_t('{0} of {1} done', done, todos.length)}</span>` });
  }
  const yearRows = kosher() ? yr.slice(0, 12).map((h) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(h.name)} <span class="x-muted">· ${esc(fmtDate(h.date, { month: 'short', day: 'numeric' }))}</span></span>${h.hebrew ? `<span class="x-s" dir="rtl" lang="he" style="text-align:start">${esc(h.hebrew)}</span>` : ''}</span><span class="x-end x-muted">${esc(inDays(daysBetween(t, h.date)))}</span></div>`)
    : planned.map((h) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(h.name)}</span><span class="x-s">${esc(holidayWhen(h))}</span></span><span class="x-end x-muted">${esc(inDays(daysBetween(t, h.start)))}</span></div>`);
  const year = xCard(_t('Upcoming Year'), yearRows.join('') || `<p class="x-empty">${kosher() && !items ? _t('Loading…') : _t('Nothing coming up.')}</p>`);
  return `${hero}${prep}${year}`;
}
function viewHolidays() {
  const t = today();
  const all = store.list('holidays').sort((a, b) => ((a.start || '') < (b.start || '') ? -1 : 1));
  const up = all.filter((h) => !h.start || holidayEnd(h) >= t); const past = all.filter((h) => h.start && holidayEnd(h) < t).reverse();
  return `${kosher() ? `<button type="button" class="section-link" data-act="zmanim-open">${_t('{0} Zmanim · today’s times {1}', icon('clock', 20), icon('chevron', 18))}</button>` : ''}${up[0] ? `<section class="holiday-next">${icon('leaf', 32)}<div><small>${_t('Next planned holiday')}</small><h2>${esc(up[0].name)}</h2><span>${esc(inDays(daysBetween(t, up[0].start)))}</span></div></section>` : ''}<h2 class="x-legacy-h">${_t('Your holiday plans')}</h2><div class="row wrap" style="margin-bottom:12px"><p class="small muted" style="margin:0;flex:1">${_t('Plan a holiday\'s meals, guests and to-dos. Its meals show in the meal planner, and its to-do list shows under Lists.')}</p><button class="btn primary small" data-act="new-holiday">${_t('+ New holiday')}</button></div>
    ${up.map(holidayCard).join('') || `<div class="card"><p class="empty">${_t('No holidays planned yet. Tap “+ New holiday”.')}</p></div>`}
    ${past.length ? `<details class="card past-hols"><summary>${_t('Past holidays ({0})', past.length)}</summary>${past.map(holidayCard).join('')}</details>` : ''}<details class="holiday-calendar"><summary>${_t('Dates & upcoming holidays')}</summary><div class="x-wrap">${holidaysTop()}</div></details>`;
}
function holidayCard(h) {
  const plans = store.list('mealPlan');
  const section = ui.holidaySections?.[h.id] || 'overview';
  return `<section class="card hol-card" data-hol="${h.id}">
    <div class="hol-head"><div style="flex:1;min-width:0"><h2 style="margin:0"><span class="h-ic">${icon('party', 20)}</span>${esc(h.name)}</h2><p class="small muted" style="margin:2px 0 0">${esc(holidayWhen(h))}</p></div>
      <button class="btn small" data-act="copy-holiday" data-id="${h.id}" title="${_t('Copy meals, foods, to-dos and guests to new dates')}">${_t('Copy')}</button><button class="btn small" data-act="edit-holiday" data-id="${h.id}">${_t('Edit')}</button></div>
    ${xSeg('holiday-section', section, [['overview', _t('Overview')], ['meals', _t('Meals')], ['todos', _t('To-dos')]], _t('Holiday plan')).replaceAll('data-act="holiday-section"', `data-act="holiday-section" data-id="${esc(h.id)}"`)}
    ${section === 'overview' ? `<p class="holiday-overview">${_t('{0} planned days · {1} meals · {2} to-dos left', hol.holidayDays(h).length, plans.filter((p) => p.holidayId === h.id).length, store.list('todos').filter((t) => t.listId === hol.holListId(h.id) && !t.done).length)}</p>` : ''}
    <div ${section === 'meals' ? '' : 'hidden'}>${hol.holidayDays(h).map((day) => { const ms = hol.holidayMealsOn(plans, h.id, day); return `<div class="hol-day"><h3>${esc(fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric' }))}</h3>
      ${ms.map((p) => holidayMealRow(day, p, h)).join('')}
      ${ms.length < hol.MAX_HOLIDAY_MEALS ? `<button class="btn ghost small add-hol-meal" data-act="hol-add-meal" data-id="${h.id}" data-day="${day}">${_t('+ Add a meal')} <span class="muted">(${ms.length}/${hol.MAX_HOLIDAY_MEALS})</span></button>` : ''}</div>`; }).join('')}</div>
    <div ${section === 'todos' ? '' : 'hidden'}><h3 class="sub-h" style="margin-top:14px"><span class="h-ic">${icon('list', 18)}</span>${_t('To-do list')}</h3>
    ${holidayTodoInner(h)}</div>
  </section>`;
}
function holidayTodoInner(h) {
  const items = sortTodos(store.list('todos').filter((t) => t.listId === hol.holListId(h.id)));
  return `${todoForm(hol.holListId(h.id))}<ul class="items todo-list">${items.map(todoRow).join('') || `<p class="small muted" style="margin:6px 0 0">${_t('No to-dos yet. They also show on the Lists page.')}</p>`}</ul>`;
}
// Adults / Kids counts on each holiday meal (Esti, 2026-11-08: "Each meal for holidays should allow for adult guest
// and child guest count"). Empty counts display 0; the first + sets 1; typed counts work too.
function guestStepper(act, data, g, lbl, name, word) {
  const w = word.toLowerCase();
  return `<span class="stepper hm-guests" role="group" aria-label="${_t('{0} for {1}', word, esc(lbl))}"><span class="hm-cl" aria-hidden="true">${word}</span><button type="button" class="x" data-act="${act}" ${data} data-v="-1" aria-label="${_t('Fewer {0} for {1}', w, esc(lbl))}" ${g ? '' : 'disabled'}>−</button><input type="number" inputmode="numeric" min="0" max="${hol.MAX_MEAL_GUESTS}" class="hm-gin" name="${esc(name)}" data-act="${act}-set" ${data} value="${g ?? 0}" placeholder="0" aria-label="${_t('{0} for {1}', word, esc(lbl))}"><button type="button" class="x" data-act="${act}" ${data} data-v="1" aria-label="${_t('More {0} for {1}', w, esc(lbl))}">+</button></span>`;
}
function holidayMealRow(day, p, h) {
  // Layout (Esti, 2026-11-08: "Put the food underneath the meal name and the guest count to the right of the meal name"):
  // row 1 = meal name + time on the left, Adults / Kids steppers right-aligned; row 2 = the food, full width.
  // The whole card opens the meal sheet; taps inside the steppers never do (guarded in the click handler).
  const ms = mealsOf(p); const foods = foodsOf(p); const c = hol.mealCounts(p); const lbl = p.label || _t('Meal'); void h;
  const at = `data-day="${day}" data-slot="${esc(p.slot)}"`;
  const data = (k) => `${at} data-k="${k}"`;
  const food = [...ms.map((m) => m.name), ...foods].map(esc).join(', ');
  return `<div class="hol-meal-row hol-meal" data-act="pick-meal" ${at}>
    <div class="hm-top"><button type="button" class="hm-l" data-act="pick-meal" ${at} aria-label="${_t('Edit {0}{1}', esc(lbl), p.time ? ' ' + _t('at {0}', esc(fmtTime(p.time))) : '')}"><b>${esc(lbl)}</b>${p.time ? `<span>${esc(fmtTime(p.time))}</span>` : ''}</button>
    <div class="hm-counts">${guestStepper('meal-guests', data('adults'), c.adults, lbl, `adults-${day}-${p.slot}`, _t('Adults'))}${guestStepper('meal-guests', data('kids'), c.kids, lbl, `kids-${day}-${p.slot}`, _t('Kids'))}</div></div>
    <button type="button" class="hm-f" data-act="pick-meal" ${at} aria-label="${_t('Food for {0}', esc(lbl))}">${food || `<span class="muted">${_t('Add the food…')}</span>`}</button></div>`;
}
function holidaySheet(h) {
  const isNew = !h;
  h = h || { name: '', start: '', days: 1 };
  let picked = isNew ? [] : hol.migrateHoliday(h).dates; let touched = !isNew;
  let month = (picked[0] || today()).slice(0, 7); let anchor = picked[picked.length - 1] || null; let suggest = null;
  const d = sheet(`<h2>${isNew ? _t('New holiday') : _t('Edit holiday')}</h2>
    <label class="field">${_t('Holiday name')} <input type="text" name="name" value="${esc(h.name)}" required placeholder="${_t('e.g. Pesach, Thanksgiving, Sukkos')}"></label>
    <div class="field"><span>${_t('Dates')} <span class="small muted">${_t('tap days to add or remove · long-press or shift-click for a range')}</span></span>
      <div class="dp" role="group" aria-label="${_t('Pick the holiday\'s dates')}"><div class="dp-head"><button type="button" class="x" data-dpm="-1" aria-label="${_t('Previous month')}">${icon('chevron-left', 20)}</button><b class="dp-month" aria-live="polite"></b><button type="button" class="x" data-dpm="1" aria-label="${_t('Next month')}">${icon('chevron', 20)}</button></div>
        <div class="dp-grid" role="grid"></div></div>
      <div class="dp-suggest" hidden></div>
      <div class="dp-chips" aria-live="polite"></div></div>
    <p class="small muted" style="margin:-4px 0 0">${_t('Each meal gets its own 👥 guest count on the holiday’s page.')}</p>
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { setTimeout(() => deleteHolidaySheet(h), 50); return; }
      const dates = hol.normalizeDates(picked);
      if (!dates.length) { toast(_t('Pick at least one date')); return false; }
      if (!isNew) {
        const gone = hol.removedWithMeals(store.list('mealPlan'), h, dates);
        if (gone.length && !confirm(_t('Remove {0} from {1}? {2} meal{3} planned on {4} will stay in the meal planner.', gone.map((x) => fmtDate(x.date, { weekday: 'short', month: 'short', day: 'numeric' })).join(', '), h.name || _t('this holiday'), gone.reduce((a, x) => a + x.meals, 0), gone.reduce((a, x) => a + x.meals, 0) > 1 ? 's' : '', gone.length > 1 ? _t('those days') : _t('that day')))) return false;
      }
      // old holiday-level adults/children stay in storage as they were (hidden, unused)
      const next = { ...(isNew ? {} : h), name: String(f.get('name')).trim() || _t('Holiday'), ...hol.datesFields(dates) };
      if (suggest && suggest.dates.join() === dates.join()) next.hebcal = suggest.key;
      const saved = store.upsert('holidays', next);
      if (!isNew) moveHolidayMeals(h, saved);
      toast(isNew ? _t('🎉 {0} added', saved.name) : _t('Holiday saved'));
      if (isNew && route() !== 'holidays') location.hash = '#/holidays';
    });
  const fmtS = (x) => fmtDate(x, { weekday: 'short', month: 'short', day: 'numeric' });
  const draw = () => {
    const [y, m] = month.split('-').map(Number); const first = `${month}-01`; const lead = dow(first);
    const dim = new Date(y, m, 0).getDate(); const set = new Set(picked); const t = today();
    d.querySelector('.dp-month').textContent = dateText(new Date(y, m - 1, 1), { month: 'long', year: 'numeric' });
    const cells = DOW.map((x) => [...x][0]).map((c) => `<span class="dp-dow" aria-hidden="true">${c}</span>`);
    for (let i = 0; i < lead; i++) cells.push('<span></span>');
    for (let n = 1; n <= dim; n++) { const iso = `${month}-${String(n).padStart(2, '0')}`; const on = set.has(iso);
      cells.push(`<button type="button" class="dp-day ${on ? 'on' : ''} ${iso === t ? 'today' : ''}" data-d="${iso}" aria-pressed="${on}" aria-label="${esc(fmtDate(iso, { weekday: 'long', month: 'long', day: 'numeric' }))}">${n}</button>`); }
    d.querySelector('.dp-grid').innerHTML = cells.join('');
    d.querySelector('.dp-chips').innerHTML = picked.length ? picked.map((x, i) => `<span class="dp-chip">${i < 9 ? '' : ''}${esc(fmtS(x))}<button type="button" class="dp-rm" data-rm="${x}" aria-label="${_t('Remove {0}', esc(fmtS(x)))}">${icon('x', 14)}</button></span>`).join('') + `<span class="small muted dp-count">${_t('{0} day{1}', picked.length, picked.length > 1 ? 's' : '')}</span>`
      : `<span class="small muted">${_t('No dates picked yet.')}</span>`;
    const sg = d.querySelector('.dp-suggest');
    if (suggest && suggest.dates.length && suggest.dates.join() !== picked.join()) { sg.hidden = false; sg.innerHTML = `<button type="button" class="btn small dp-use">${_t('{0} Use Hebcal dates: {1}', icon('calendar', 16), esc(holidayWhen({ dates: suggest.dates })))}</button>`; }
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
  if (kept) toast(_t('{0} meal{1} from the removed days stay in the meal planner', kept, kept > 1 ? 's' : ''));
}
function deleteHolidaySheet(h) {
  const meals = store.list('mealPlan').filter((p) => p.holidayId === h.id);
  const todos = store.list('todos').filter((t) => t.listId === hol.holListId(h.id));
  sheet(`<h2>${_t('Delete “{0}”?', esc(h.name))}</h2>
    ${meals.length ? `<div class="field"><span>${_t('Its {0} meal{1} in the meal planner', meals.length, meals.length > 1 ? 's' : '')}</span>
      <label class="check"><input type="radio" name="meals" value="keep" checked> ${_t('Keep them in the meal planner')}</label>
      <label class="check"><input type="radio" name="meals" value="delete"> ${_t('Delete them')}</label></div>` : ''}
    ${todos.length ? `<div class="field"><span>${_t('Its to-do list ({0})', todos.length)}</span>
      <label class="check"><input type="radio" name="todos" value="keep" checked> ${_t('Move them to the main to-do list')}</label>
      <label class="check"><input type="radio" name="todos" value="delete"> ${_t('Delete them')}</label></div>` : ''}
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn danger" value="save">${_t('Delete holiday')}</button></div>`,
    (f) => {
      undoable(sw.undoLabel(h.name), () => {
        for (const p of meals) { if (f.get('meals') === 'delete') store.remove('mealPlan', p.id); else store.upsert('mealPlan', { ...p, holidayId: '', holidayName: h.name }); }
        for (const t of todos) { if (f.get('todos') === 'delete') store.remove('todos', t.id); else { const { listId, ...rest } = t; store.upsert('todos', { ...rest, listId: '' }); } }
        store.remove('holidays', h.id);
      });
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
  const details = `<div class="x-tiles">${xTile({ label: _t('Spent'), value: money(spent), sub: pct == null ? _t('This month') : _t('{0}% of budget', pct), tag: 'div' })}
    ${xTile({ label: _t('Remaining'), value: money(rem), vcls: rem < 0 ? 'bad' : 'good', sub: _t('{0} days left', daysLeftInMonth()), tag: 'div' })}
    ${gro ? xTile({ label: gro.name, value: _t('{0} left', money(gro.available)), vcls: gro.available < 0 ? 'bad' : '', sub: gro.budgeted ? `${money(-gro.activity)} / ${money(gro.budgeted)}` : _t('{0} spent', money(-gro.activity)), tag: 'div' }) : xTile({ label: _t('Top category'), value: '—', sub: _t('No categories yet'), tag: 'div' })}
    ${nb ? xTile({ label: _t('Next Bill'), value: esc(fmtDate(nb.date, { month: 'short', day: 'numeric' })), sub: `${esc(nb.payee || nb.name || _t('Bill'))} · ${money(Math.abs(nb.amount || 0))}`, tag: 'div' })
      : xTile({ label: _t('Budget Health'), value: over ? _t('{0} over', over) : _t('On track'), vcls: over ? 'bad' : 'good', sub: `${esc((snap.labels && snap.labels.ready) || _t('Ready to assign'))}: ${money(snap.readyToAssign)}`, tag: 'div' })}</div>`;
  return `<section class="card month-summary"><header><h2>${_t('{0} summary', esc(MONTHS[Number(snap.month.slice(5, 7)) - 1]))}</h2><span>${_t('This month')}</span></header><div class="summary-values"><div><b>${money(spent)}</b><span>${_t('Spent')}</span></div><div><b class="${rem < 0 ? 'neg' : ''}">${money(rem)}</b><span>${_t('Remaining of {0}', money(bud))}</span></div></div>${xBar(pct == null ? 0 : Math.min(100, Math.max(0, pct)), rem < 0 ? 'over' : '')}<p class="summary-percent">${pct == null ? _t('No assigned budget') : _t('{0}% used', pct)}</p><details class="summary-details"><summary>${_t('Budget details')}</summary>${details}</details></section>`;

}
// Saved coupons (added from a Brain Dump picture): soonest expiry first; ticking one as used removes it, with Undo.
function couponRows() {
  const t = today(); const rows = bphoto.sortCoupons(store.list('coupons'));
  if (!rows.length) return `<p class="x-empty">${_t('No coupons saved yet.')}</p>`;
  return rows.map((c) => { const ok = bphoto.couponActive(c, t); const sub = [c.store, c.expires ? `${ok ? _t('Expires') : _t('Expired')} ${fmtTodoDate(c.expires)}` : '', c.code ? _t('Code {0}', c.code) : '', c.notes].filter(Boolean).map(esc).join(' · ');
    return `<div class="x-row coupon-row ${ok ? '' : 'expired'}">${xCheck(`data-act="coupon-used" data-id="${esc(c.id)}"`, false, _t('Mark {0} as used', c.title))}<span class="x-main"><span class="x-t">${esc(c.title)}</span>${sub ? `<span class="x-s">${sub}</span>` : ''}</span></div>`; }).join('');
}
function moneyActivity(snap, prov, csv) {
  const imp = csv ? `<button type="button" class="x-link small" data-act="budget-app" data-k="${esc(prov)}">${_t('+ Import')}</button>` : `<a class="x-link small" href="#/settings" data-act="go-budget-apps">${_t('+ Import')}</a>`;
  const tx = snap.transactions.slice(0, ui.txAll ? 30 : 6);
  return xCard(_t('Recent Activity'), (tx.map((t) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(t.payee)}</span><span class="x-s">${esc(t.category || _t('Uncategorized'))} · ${esc(fmtDate(t.date, { weekday: 'short', month: 'short', day: 'numeric' }))}</span></span><span class="x-end amt ${t.amount < 0 ? '' : 'pos'}">${money(t.amount)}</span></div>`).join('') || `<p class="x-empty">${_t('No transactions in the last 30 days.')}</p>`) + (snap.transactions.length > 6 ? `<button type="button" class="x-link x-more" data-act="tx-all">${ui.txAll ? _t('Show fewer ▴') : _t('Show all ({0}) ▾', Math.min(30, snap.transactions.length))}</button>` : ''), { right: imp });
}
function viewMoney() {
  const snap = ui.money;
  const mt = ui.moneyTab || 'categories';
  const moneyTabs = xSeg('money-tab', mt === 'budgets' ? 'categories' : mt, [['categories', _t('Categories')], ['activity', _t('Activity')], ['accounts', _t('Accounts')]], _t('Money view'));
  const prov = activeBudget(); const demo = prov === 'demo';
  const pInfo = ba.providerOf(prov); const csv = pInfo?.how === 'csv';
  const wait = prov === 'ynab' ? ynab.nextRefreshIn() : ba.nextRefreshIn(prov);
  const when = (t) => dateText(new Date(t), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const head = demo
    ? `<div class="budget-connection"><span>${icon('bank', 25)} <span>${_t('<b>Demo budget</b>')}<small>${_t('Example numbers, not your family’s spending.')}</small></span></span><a class="btn small primary" href="#/settings" data-act="go-budget-apps" style="margin-inline-start:auto">${_t('Connect a budget app')}</a></div>`
    : `<div class="budget-connection"><span class="muted small"><b>${esc(pInfo?.name || _t('Budget'))}</b> · ${snap ? (csv ? _t('Imported') + ' ' + when(snap.importedAt || snap.fetchedAt) : _t('Updated') + ' ' + new Date(snap.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) : ''}${ui.moneyLoading ? ' ' + _t('· refreshing') : ''}</span><span class="spacer"></span>
       ${csv ? `<button class="btn small" data-act="budget-app" data-k="${prov}">${_t('Import a new file')}</button>` : `<button class="btn small" data-act="money-refresh" ${wait > 0 || ui.moneyLoading ? 'disabled' : ''}>${wait > 0 ? _t('Refresh in {0} min', Math.ceil(wait / 60000)) : _t('⟳ Refresh')}</button>`}</div>`;
  const L = snap?.labels || { ready: _t('Ready to assign'), assigned: _t('Assigned this month'), spent: _t('Spent this month') };
  if (!snap) return head + budgetsCard() + `<div class="card"><p class="empty">${ui.moneyErr ? '⚠︎ ' + esc(ui.moneyErr) : _t('Loading your budget…')}</p></div>`;
  const low = ynab.lowCategories(snap);
  const monthName = (() => { const d = parse(snap.month.slice(0, 10)); return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); })();
  return `${head}${ui.moneyErr ? `<div class="banner" role="alert">${_t('⚠︎ {0} Showing the last saved numbers.', esc(ui.moneyErr))}</div>` : ''}
  ${moneyKpis(snap)}
  ${moneyTabs}<div ${mt === 'activity' ? '' : 'hidden'}>${moneyActivity(snap, prov, csv)}</div>
  <div class="money-sections" style="margin-top:2px;align-items:start">
    <section class="x-card money-cats" ${mt === 'categories' || mt === 'budgets' ? '' : 'hidden'} aria-label="${_t('Categories')}">
      ${snap.groups.map((g) => `<h3 class="money-group">${esc(g.name)}</h3>${g.categories.map((c) => {
        const lvl = c.available < 0 ? 'over' : (c.budgeted > 0 && c.available > 0 && c.available < c.budgeted * 0.15 ? 'low' : '');
        if (!c.budgeted) return `<div class="x-row cat-row"><span class="x-main"><span class="x-t">${esc(c.name)}</span><span class="x-s">${_t('Spent this month')}</span></span><span class="x-end avail" title="${_t('Spent')}">${money(-c.activity)}</span></div>`;
        return `<div class="x-row cat-row"><span class="x-main"><span class="x-t">${esc(c.name)}</span><span class="x-s">${_t('{0} budget · {1} spent', money(c.budgeted), money(-c.activity))}</span></span><span class="x-end avail ${lvl}" title="${_t('Available')}">${c.available < 0 ? _t('{0} over', money(-c.available)) : _t('{0} left', money(c.available))}</span></div>`;
      }).join('')}`).join('')}
    </section>
    <div class="grid" ${mt === 'accounts' ? '' : 'hidden'}>
      <section class="card"><h2><span class="h-ic">${icon('bank', 20)}</span>${_t('Accounts')}<a class="see-all money-manage" href="#/settings" data-act="go-budget-apps">${_t('Manage connections')}</a></h2>${snap.accounts.map((a) => `<div class="txn"><span class="t"><b>${esc(a.name)}</b><span>${esc(shown(a.type))}</span></span><span class="amt ${a.balance < 0 ? 'neg' : ''}">${money(a.balance)}</span></div>`).join('') || `<p class="empty">${_t('No accounts.')}</p>`}</section>
    </div>
  </div>
  ${demo ? `<button type="button" class="btn primary page-action money-add" data-act="new-spend">${_t('{0} Add spending', icon('plus', 20))}</button>` : ''}
  <details class="money-alerts"><summary>${_t('Assigned funds & alerts{0}', low.length ? ` · ${low.length}` : '')}</summary>
  <p class="x-s" style="margin:-4px 2px 12px">${esc(L.ready)} · ${esc(monthName)}: <b class="${snap.readyToAssign < 0 ? 'amt neg' : ''}">${money(snap.readyToAssign)}</b> · ${esc(L.assigned)}: <b>${money(snap.budgeted)}</b></p>
  ${low.length ? `<section class="card" style="margin-top:14px"><h2><span class="h-ic">${icon('bell', 20)}</span>${_t('Heads up')}</h2><div class="grid" style="gap:6px">${low.map((c) => `<div class="alert ${c.level}"><span>${c.level === 'over' ? '🔴' : '🟠'}</span><span style="flex:1"><b>${esc(c.name)}</b> <span class="small muted">${esc(c.group)} · ${c.level === 'over' ? _t('overspent') : _t('under 15% left')}</span></span><span class="amt ${c.available < 0 ? 'neg' : ''}">${money(c.available)}</span></div>`).join('')}</div></section>` : ''}
  </details>
  <details class="money-alerts money-budgets" ${mt === 'budgets' || ui.budgetsOpen ? 'open' : ''}><summary>${_t('My budgets')}</summary>${budgetsCard()}</details>
  <section class="x-card" style="margin-top:14px"><header class="x-head"><h2>${_t('Coupons')}</h2></header><div class="x-body">
    ${couponRows()}
    <a class="btn coupon-add" href="#/brain">${_t('{0} Add a coupon with a picture', icon('camera', 20))}</a>
    <p class="small muted" style="margin:8px 0 0">${_t('In Brain Dump, tap the camera and choose Coupon.')}</p>
  </div></section>
  <a class="section-link" href="#/settings" data-act="go-budget-apps">${_t('{0} Manage connections {1}', icon('wallet', 20), icon('chevron', 18))}</a>`;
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
  if (p === 'granted') return setRow({ tag: 'button', attrs: 'type="button" data-act="notify-ask"', ic: 'bell', label: _t('Notifications'), help: push.needsHomeScreen() ? _t('On iPhone, add Home Base to your Home Screen first') : _t('On for this device, even when Home Base is closed. Tap to refresh.'), end: `<span class="set-status">${_t('{0} On', icon('check', 14))}</span>` })
    + setRow({ tag: 'button', attrs: 'type="button" data-act="notify-test"', ic: 'sparkles', label: _t('Send a test notification'), end: `<span class="set-link">${_t('Test')}</span>` });
  if (p === 'denied') return setRow({ ic: 'bell', label: _t('Notifications'), help: _t('Blocked for this site in the browser settings; reminders show inside the app.'), end: `<span class="set-val">${_t('Blocked')}</span>` });
  if (p === 'none') return setRow({ ic: 'bell', label: _t('Notifications'), help: _t('This browser can’t show notifications; reminders show inside the app.'), end: `<span class="set-val">${_t('Not available')}</span>` });
  return setRow({ tag: 'button', attrs: 'type="button" data-act="notify-ask"', ic: 'bell', label: _t('Notifications'), help: _t('Get a heads-up before events'), end: `<span class="set-link">${_t('Turn on')}</span>` });
}

function settingsNavRows() {
  const bar = navBar();
  return ROUTES.map(([k, , l]) => {
    const on = bar.includes(k); const req = NAV_REQUIRED.includes(k); const locked = req || (on && !canTurnOff(bar, k));
    return `<label class="set-row${locked ? ' locked' : ''}" ${locked ? 'data-act="nav-locked"' : ''}><span class="set-ic">${icon(ROUTE_ICON[k], 22)}</span><span class="set-t"><b>${esc(l)}</b></span><span class="set-end">${req ? `<span class="set-req">${_t('{0} Required', icon('lock', 14))}</span>` : ''}<input type="checkbox" class="switch" data-act="nav-toggle" value="${k}" aria-label="${_t('{0} on the Menu Bar{1}', esc(l), req ? ' ' + _t('(required)') : '')}" ${on ? 'checked' : ''} ${locked ? 'disabled' : ''}></span></label>`;
  }).join('');
}

// Settings, Option 2 "Bento Settings Grid" (Esti, Dec 19): Kosher Mode + Sync Status tiles, the Menu Bar picker as pills
// (Home, Brain Dump and More locked, up to 6 icons, navrule.js), Account & Backup rows; every other setting follows below, unchanged.
function settingsBento() {
  const cloud = store.adapter.kind === 'cloud'; const st = store.status;
  const live = cloud && st !== 'error' && st !== 'offline' && st !== 'retired' && !store.adapter.offline;
  const bar = navBar();
  const tiles = `<div class="x-tiles">
    <button type="button" class="x-tile ${kosher() ? 'on' : ''}" data-act="kosher-tile" role="switch" aria-checked="${kosher()}" aria-label="${_t('Kosher mode: zmanim and holidays')}"><span class="x-tl">${_t('Kosher Mode')}</span><span class="x-tv">${kosher() ? _t('On') : _t('Off')}</span><span class="x-ts">${_t('Zmanim & Holidays')}</span></button>
    ${xTile({ label: _t('Sync Status'), value: cloud ? (live ? _t('Live') : st === 'saving' ? _t('Saving') : _t('Offline')) : _t('Local'), vcls: live ? 'good' : '', sub: cloud ? _t('Encrypted vault') : _t('This device only'), tag: 'div' })}</div>`;
  const pills = ROUTES.filter(([k]) => !NAV_REQUIRED.includes(k)).map(([k, , l]) => { const on = bar.includes(k); const locked = on && !canTurnOff(bar, k);
    return `<button type="button" class="x-pill ${on ? 'on' : ''}" data-act="nav-pill" data-v="${k}" aria-pressed="${on}" ${locked ? 'aria-describedby="nav-hint-x"' : ''}>${esc(l)}</button>`; }).join('');
  const menu = xCard(_t('Menu Bar (Up to 6 icons)'), `<div class="x-pills" style="padding-top:10px;margin-bottom:8px"><button type="button" class="x-pill dark" data-act="nav-locked" aria-label="${_t('Home is always on the Menu Bar')}">${_t('{0} Home (locked)', icon('lock', 14))}</button>${pills}<button type="button" class="x-pill dark" data-act="nav-locked" aria-label="${_t('Brain Dump is always on the Menu Bar')}">${_t('{0} Brain Dump (locked)', icon('lock', 14))}</button></div>
    <p class="x-s" id="nav-hint-x" style="margin:0 0 8px">${_t('{0} The rest go under ⋮ More. Saved on this device.', bar.length <= 3 ? esc(NAV_HINT) : _t('{0} of {1} icons on the Menu Bar.', bar.length + 1, NAV_MAX + 1))} <button type="button" class="x-link small" data-act="nav-reset">${_t('Reset to default')}</button></p>`, { right: xBadge(_t('Home & Brain Dump locked')) });
  const more = navMore();
  const acct = setGroup('',
    setRow({ tag: 'button', attrs: 'type="button" data-act="export"', ic: 'download', label: _t('Download a backup'), end: CHEV() })
    + `<label class="set-row" style="cursor:pointer"><span class="set-ic">${icon('upload', 22)}</span><span class="set-t"><b>${_t('Restore from backup')}</b></span><span class="set-end">${CHEV()}</span><input type="file" accept="application/json" data-act="import" class="sr"></label>`
    + (cloud ? setRow({ tag: 'button', attrs: 'type="button" data-act="change-pass"', ic: 'key', label: _t('Change family passcode'), end: CHEV() }) : '')
    + (more.length ? `<div class="set-row set-more-pages"><span class="set-t"><small>${_t('More pages (not on the Menu Bar)')}</small></span><div class="x-pills">${more.map((k) => `<a class="x-pill" href="#/${k}">${esc(routeInfo(k)[2])}</a>`).join('')}</div></div>` : ''));
  return `<div class="backup-panel">${acct}</div>`;
}
function viewSettings() {
  const cloud = store.adapter.kind === 'cloud';
  const token = ynab.getToken();
  const f = store.doc.family;
  const bar = navBar();
  const dates = store.list('dates').sort((a, b) => a.date.slice(5).localeCompare(b.date.slice(5)));
  const family = setGroup(_t('Family'),
    `<label class="set-row"><span class="set-ic">${icon('home', 22)}</span><span class="set-t">${_t('<b>Family name</b>')}</span><input type="text" name="name" value="${esc(f.name)}" aria-label="${_t('Family name')}"></label>`
    + `<label class="set-row"><span class="set-ic">${icon('pin', 22)}</span><span class="set-t">${_t('<b>Zip code</b>')}<small>${_t('For Fun{0}', kosher() ? ' ' + _t('and Shabbos times') : '')}</small></span><input type="text" name="zip" inputmode="numeric" value="${esc(f.zip || '44118')}" aria-label="${_t('Zip code')}" class="short"></label>`
    + `<label class="set-row"><span class="set-ic">${icon('book', 22)}</span><span class="set-t"><b>${_t('Language')}</b><small>${_t('For the whole family, on every device. What you type stays as you typed it.')}</small></span><select data-act="set-lang" aria-label="${_t('Language')}">${LANGS.map(([k, name]) => `<option value="${k}" lang="${k}" ${k === cleanLang(f.lang) ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`
    + setAction(_t('Save'), 'type="submit"'), { id: 'set-family', card: 'form', cardAttrs: 'data-form="family"' });
  const people = setGroup(_t('People'),
    `<label class="set-row"><span class="set-ic">${icon('users', 22)}</span><span class="set-t">${_t('<b>Photo icons</b>')}<small>${_t('Parents upload pictures. Off shows initials or emojis without deleting pictures.')}</small></span><span class="set-end"><input type="checkbox" class="switch" data-act="photo-icons" aria-label="${_t('Photo icons for the whole family')}" ${photos.photosEnabled(f) ? 'checked' : ''} ${photos.canManagePhotos(photoViewer()) ? '' : 'disabled'}></span></label>` + members().map((m) => setRow({ tag: 'button', attrs: `type="button" data-act="edit-member" data-id="${m.id}"`, lead: `<span class="avatar" aria-hidden="true" style="background:${m.color}">${avatarSymbol(m)}</span>`, cls: 'has-avatar', label: esc(m.name), help: (m.role === 'kid' ? _t('Child') : _t('Parent')) + (fun.ageYears(m) != null ? ' · ' + esc(fun.ageLabel(fun.ageYears(m))) + (m.birthdate ? ' ' + _t('· birthday') + ' ' + esc(fmtDate(m.birthdate, { month: 'short', day: 'numeric' })) : '') : ''), end: CHEV() })).join('')
    + setRow({ tag: 'button', attrs: 'type="button" data-act="new-member"', ic: 'plus', label: _t('Add a person'), cls: 'set-add' }), { id: 'set-people' });
  const datesG = setGroup(_t('Birthdays & dates'),
    dates.map((d) => setRow({ tag: 'button', attrs: `type="button" data-act="edit-date" data-id="${d.id}"`, ic: 'gift', label: esc(d.label), help: esc(fmtDate(d.date, { month: 'long', day: 'numeric', year: 'numeric' })) + (d.heb && kosher() ? ' ' + _t('· Hebrew date') : ''), end: CHEV() })).join('')
    + setRow({ tag: 'button', attrs: 'type="button" data-act="new-date"', ic: 'plus', label: _t('Add a date'), cls: 'set-add' }),
    { id: 'set-dates', foot: _t('Shown as a countdown on Home. People’s birthdays come from their profiles above.') });
  const remind = setGroup(_t('Reminders & morning summary'),
    settingsNotifyRows()
    + `<label class="set-row"><span class="set-ic">${icon('sun', 22)}</span><span class="set-t">${_t('<b>Morning summary</b>')}<small>${_t('A closed-app notification on this device · reflects the last synced plan')}</small></span><span class="set-end"><input type="checkbox" class="switch" data-act="morning-toggle" aria-label="${_t('Morning summary')}" ${morningPrefs().on ? 'checked' : ''}></span></label>`
    + `<label class="set-row"><span class="set-ic">${icon('clock', 22)}</span><span class="set-t">${_t('<b>Summary time</b>')}</span><input type="time" id="morning-time" value="${esc(morningPrefs().time || '07:30')}" aria-label="${_t('Morning summary time')}"></label>`,
    { id: 'set-remind', foot: _t('Open Home Base at least every 30 days to refresh scheduled summaries and nudges. Delivery is best-effort, not an exact-time alarm. Reminders are set on each event (Remind me). With notifications on and family sync, they arrive even when Home Base is closed. On iPhone and iPad this works only after you add Home Base to your Home Screen; on Android, adding it to the Home Screen makes them more reliable.') });
  const device = setGroup('',
    setRow({ ic: cloud ? 'cloud' : 'phone', label: cloud ? _t('Synced') : _t('This device only'), help: cloud ? _t('On every device with your family passcode, encrypted before it leaves this one') : _t('Saved in this browser. Set up sync from the start screen to share it.'), end: cloud ? `<span class="set-status">${_t('{0} On', icon('check', 14))}</span>` : `<span class="set-val">${_t('Local')}</span>` })
    + `<label class="set-row"><span class="set-ic">${icon('user', 22)}</span><span class="set-t">${_t('<b>Signed in as</b>')}</span><select data-act="set-me" aria-label="${_t('Signed in as')}">${[...members().filter((m) => m.role === 'parent'), FAMILY].map((m) => `<option value="${m.id}" ${session.parentId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>`
    + `<label class="set-row"><span class="set-ic">${icon('heart', 22)}</span><span class="set-t">${_t('<b>Simple view</b>')}<small>${_t('A calmer Home with a few big cards')}</small></span><select data-act="set-simple" aria-label="${_t('Simple view')}">${[{ id: '', name: _t('Off') }, FAMILY, ...members()].map((m) => `<option value="${m.id}" ${simpleWho() === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>`
    + `<label class="set-row"><span class="set-ic">${icon('award', 22)}</span><span class="set-t">${_t('<b>Badge celebrations</b>')}<small>${_t('A little pop-up when someone earns a badge')}</small></span><span class="set-end"><input type="checkbox" class="switch" data-act="badge-celebrate" aria-label="${_t('Badge celebrations')}" ${badgePopOn() ? 'checked' : ''}></span></label>`
    + setRow({ tag: 'button', attrs: 'type="button" data-act="export"', ic: 'download', label: _t('Download a backup'), end: CHEV() })
    + `<label class="set-row" style="cursor:pointer"><span class="set-ic">${icon('upload', 22)}</span><span class="set-t">${_t('<b>Restore a backup</b>')}</span><span class="set-end">${CHEV()}</span><input type="file" accept="application/json" data-act="import" class="sr"></label>`
    + (cloud ? setRow({ tag: 'button', attrs: 'type="button" data-act="change-pass"', ic: 'key', label: _t('Change passcode'), end: CHEV() }) : '')
    + setRow({ tag: 'button', attrs: 'type="button" data-act="rm-sample"', ic: 'trash', label: _t('Remove sample items'), help: _t('Your own items stay'), end: CHEV() }),
    { foot: cloud ? _t('To add a phone or tablet: open this same link there, tap “Join on this device”, and type the family passcode.') : '' });
  const signout = setGroup('', setAction(_t('Lock / sign out on this device'), 'type="button" data-act="signout"', 'set-danger'), { id: 'set-signout' });
  const act = activeBudget();
  const appsG = setGroup(_t('Budget app'),
    ba.PROVIDERS.map((pv) => { const on = act === pv.k; const has = pv.k === 'ynab' ? !!token : ba.isConnected(pv.k);
      return setRow({ tag: 'button', attrs: `type="button" data-act="budget-app" data-k="${pv.k}"`, lead: `<span class="ba-logo ba-${pv.k}" aria-hidden="true">${esc(pv.name[0])}</span>`, label: esc(pv.name), help: on ? _t('Showing on the Money tab') : (has ? _t('Saved on this device · tap to use it') : esc(pv.help)), end: on ? `<span class="ba-on">${_t('Connected')}</span>` : `<span class="ba-pill">${pv.how === 'csv' ? _t('Import') : _t('Connect')}</span>` }); }).join(''),
    { id: 'budget-apps', foot: `${_t('One budget app shows at a time. Keys and files stay only in this browser on this device, are never synced, and only <b>read</b> your budget. Monarch Money and Copilot Money don’t let other apps connect, so you import the CSV file they export.')}` });
  const ynabG = setGroup('YNAB',
    `<label class="set-row"><span class="set-ic">${icon('key', 22)}</span><span class="set-t">${_t('<b>Access token</b>')}</span><input type="password" name="token" autocomplete="off" aria-label="${_t('YNAB Personal Access Token')}" placeholder="${token ? _t('•••••••• saved') : _t('Paste token')}"></label>`
    + setAction(_t('Save &amp; connect'), 'type="submit"')
    + (token ? `<div id="ynab-budgets" class="set-budgets">${setRow({ tag: 'button', attrs: 'type="button" data-act="ynab-budgets"', ic: 'wallet', label: _t('Choose which budget…'), end: CHEV() })}</div>` : '')
    + `<label class="set-row"><span class="set-ic">${icon('chart', 22)}</span><span class="set-t">${_t('<b>Show demo data instead</b>{0}', token ? '' : `<small>${_t('Connect a token to switch to your real budget')}</small>`)}</span><span class="set-end"><input type="checkbox" class="switch" data-act="ynab-demo" aria-label="${_t('Show demo data instead')}" ${ynab.getMode() === 'demo' || !token ? 'checked' : ''} ${token ? '' : 'disabled'}></span></label>`
    + (token ? setAction(_t('Remove token'), 'type="button" data-act="ynab-forget"', 'set-danger') : ''),
    { id: 'ynab', card: 'form', cardAttrs: 'data-form="ynab"', foot: `${_t('🔒 Your token stays only in this browser on this device. Home Base sends it to <b>api.ynab.com</b> and nowhere else: it isn’t synced and never goes to the Home Base server. It only <b>reads</b> your budget. Make one in YNAB: Account Settings → Developer Settings → New Token. Refreshes at most every 15 minutes (YNAB allows 200 requests an hour; Home Base uses ~4 per refresh). Requests this hour: {0}.', ynab.requestsLastHour())}` });
  const meals = setGroup(_t('Meals'),
    `<label class="set-row kosher-row"><span class="set-ic">${icon('star-david', 22)}</span><span class="set-t">${_t('<b>Kosher / Jewish features</b>')}<small>${_t('Meat · dairy · pareve, Shabbos times, Jewish holidays and Hebrew dates')}</small></span><span class="set-end"><input type="checkbox" class="switch" data-act="kosher-toggle" aria-label="${_t('Kosher / Jewish features')}" ${kosher() ? 'checked' : ''}></span></label>`
    + `<form data-form="meal-slots">${CUSTOM_IDS.map((id, n) => { const c = store.get('mealSlots', id); return `<label class="set-row"><span class="set-ic">${icon('utensils', 22)}</span><span class="set-t">${_t('<b>Custom meal {0}</b>', n + 1)}</span><input type="text" name="${id}" value="${esc(c?.name || '')}" maxlength="30" placeholder="${[_t('Melave malka'), _t('Kids’ supper'), _t('Brunch')][n]}" autocomplete="off" aria-label="${_t('Custom meal {0}', n + 1)}"></label>`; }).join('')}${setAction(_t('Save meals'), 'type="submit"')}</form>`,
    { id: 'meal-settings', foot: _t('Every day has Breakfast, Lunch, Dinner and Snack. Add up to {0} more; each shows every day in the meal planner, and the 👁 filter in Meals can hide any of them. Shared with the family.', CUSTOM_IDS.length) });
  const nav = setGroup(_t('Menu Bar'),
    settingsNavRows() + setAction(_t('Reset to default'), 'type="button" data-act="nav-reset"'),
    { id: 'nav-settings', foot: `<span id="nav-hint" class="${bar.length <= 3 ? 'nav-hint' : ''}">${bar.length <= 3 ? `${icon('info', 14)} ${NAV_HINT}` : _t('{0} of {1} icons on the Menu Bar. Home, Brain Dump and More are always on.', bar.length + 1, NAV_MAX + 1)}</span> ${_t('The rest go under ⋮ More. Saved on this device.')}` });
  const about = setGroup(_t('About'),
    setRow({ ic: 'info', label: _t('Home Base'), end: '<span class="set-val">v1.5</span>' })
    + (bdConsent() ? setRow({ tag: 'button', attrs: 'type="button" data-bd="withdraw"', ic: 'mic', label: _t('Brain Dump permission'), help: _t('Given on this device. Tap to withdraw and delete the saved conversation.'), end: `<span class="set-link">${_t('Withdraw')}</span>` }) : setRow({ tag: 'a', attrs: 'href="#/brain"', ic: 'mic', label: _t('Brain Dump permission'), help: _t('Not given yet on this device'), end: CHEV() }))
    + setRow({ tag: 'a', attrs: 'href="/privacy" target="_blank" rel="noopener"', ic: 'lock', label: _t('Privacy policy'), end: CHEV() }),
    { foot: _t('{0}Budget data from your YNAB account.', kosher() ? `${_t('Shabbos times and holidays from')} <a href="https://www.hebcal.com" rel="noopener" target="_blank">${_t('Hebcal')}</a> ${_t('(CC BY 4.0).')} ` : '') });
  const groups = { family: [_t('Family name, location and language'), _t('Set your family name, ZIP code and language'), 'home', family], people: [_t('People and birthdays'), _t('Manage family members and important dates'), 'user', people + datesG], reminders: [_t('Reminders and morning summary'), _t('Choose what to be reminded about'), 'bell', remind], connections: [_t('Connections and budgets'), _t('Link accounts and choose your budget'), 'wallet', appsG + ynabG], device: [_t('This device'), _t('Display, menu bar, and sync preferences'), 'phone', device + nav], meals: [_t('Meals and Jewish features'), _t('Custom meals and relevant family traditions'), 'utensils', meals], backup: [_t('Backup and sync'), _t('Keep your family data safe'), 'cloud', settingsBento()], about: [_t('About Home Base'), _t('Details about your family organizer'), 'info', about] };
  const selected = groups[ui.settingsSection];
  if (selected) return `<div class="settings-detail"><button type="button" class="section-back" data-act="settings-section" data-v="">${_t('{0} All settings', icon('chevron', 18))}</button><h2>${selected[0]}</h2>${selected[3]}</div>`;
  return `<div class="settings-hub">${Object.entries(groups).map(([key, [label, help, ic]]) => `<button type="button" class="more-entry" data-act="settings-section" data-v="${key}"><span class="more-icon">${icon(ic, 24)}</span><span><b>${label}</b><small>${help}</small></span>${icon('chevron', 18)}</button>`).join('')}${signout}</div>`;
}

// ---------------------------------------------------------------- passcode + lock
function lockDevice() {
  const cloud = store.adapter.kind === 'cloud';
  const synced = cloud && store.status !== 'error' && store.status !== 'offline' && store.status !== 'saving' && store.status !== 'retired' && !store.adapter.offline;
  const msg = !cloud
    ? _t('Sign out on this device? This device-only data stays in this browser, so you can set up again later.')
    : synced
      ? _t('Lock Home Base on this device? Your data stays synced and is removed from this browser. To open it again, tap “Join on this device” and type the family passcode.')
      : _t('Lock Home Base on this device? Some changes here haven’t synced yet, so this device keeps its copy until you sign back in.');
  if (!confirm(msg)) return;
  clearTimeout(store.saveTimer); store.paused = true;
  if (synced) { localStorage.removeItem('homebase.doc.v1'); localStorage.removeItem(BACKUP_KEY); }
  const was = session; setSession(null);
  // The reminder helper must forget the family key too, and this device stops getting the family's reminders.
  push.disable(was, swReg).finally(() => { location.hash = ''; location.reload(); });
}
function changePassSheet() {
  const d = sheet(`
    <h2><span class="h-ic">${icon('key', 20)}</span>${_t('Change family passcode')}</h2>
    <p class="small muted">${_t('Everyone signs in with the new passcode afterwards. This device stays signed in; your other phones and tablets will ask for the new one.')}</p>
    <label class="field">${_t('Current passcode')} <input type="password" name="current" autocomplete="current-password" required></label>
    <label class="field">${_t('New passcode')} <input type="password" name="next" minlength="6" autocomplete="new-password" required placeholder="${_t('At least 6 characters')}"></label>
    <label class="field">${_t('New passcode again')} <input type="password" name="again" minlength="6" autocomplete="new-password" required></label>
    <label class="check"><input type="checkbox" name="download" checked> ${_t('Download a backup file first')}</label>
    <p class="small" data-pass-msg role="status" aria-live="polite"></p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Change passcode')}</button></div>`,
  (f, action, form) => {
    const msgEl = form.querySelector('[data-pass-msg]');
    const say = (t, bad) => { msgEl.textContent = t; msgEl.style.color = bad ? 'var(--bad-ink)' : ''; };
    const current = String(f.get('current')), next = String(f.get('next')).trim(), again = String(f.get('again')).trim();
    if (next.length < 6) { say(_t('The new passcode needs at least 6 characters.'), true); return false; }
    if (next !== again) { say(_t('The two new passcodes don’t match.'), true); return false; }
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
        toast(_t('Passcode changed ✓ Use the new one on your other devices'));
        rerender();
      } catch (err) {
        store.paused = false;
        console.warn(err);
        say(err.userFacing ? err.message : _t('Something went wrong. Nothing was changed; the old passcode still works.'), true);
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
    <section class="qa-sheet" aria-label="${_t('Add to Home Base')}"><span class="qa-grab" aria-hidden="true"></span><h2>${_t('Add to Home Base')}</h2><p>${_t('Capture it now, sort it later.')}</p>
    <div class="qa-stack" role="menu" aria-label="${_t('Add')}">${qaItems().map((x, i) => `<button class="qa-pill" role="menuitem" data-act="qa-go" data-k="${x.k}" style="--i:${i}"><span class="qa-lbl">${esc(x.label)}</span><span class="qa-ic">${icon(x.icon, 24)}</span></button>`).join('')}</div>
    <button type="button" class="qa-brain" data-act="qa-brain"><span class="qa-mic" aria-hidden="true">${icon('mic', 22)}</span><span>${_t('<b>Brain Dump</b>')}<small>${_t('Talk or type, and Home Base sorts it all out.')}</small></span>${icon('chevron', 18)}</button>
    <button type="button" class="qa-close" data-act="quick-add">${_t('Close')}</button></section>` : ''}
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
// The planner gives out a routine as one thing, next to the chores that stand on their own.
const wpUnits = () => [...store.list('routines').map((r) => { const f = rout.choresOf(store.list('chores'), r.id)[0]; return f && { ...r, kidId: f.kidId, kidIds: f.kidIds, completionMode: f.completionMode }; }).filter(Boolean), ...store.list('chores').filter((c) => !routineOf(c))];
const wpWeekChores = (wk) => { const days = wplan.weekDays(wk); return wpUnits().filter((c) => days.some((d) => x15.choreOn(c, d))); };
function wpMarkDone(wk, key) { const wp = wpGet(wk); if (wp.done && wp.done[key]) return; wpPut({ ...wp, done: { ...(wp.done || {}), [key]: true } }); }
function wpSnapChores(wk) { wpPut({ ...wpGet(wk), chores: wplan.assignmentOf(wpWeekChores(wk), wpKidIds()) }); }

// Home card (Esti picked "B. Progress ring", 2026-11-08 10:18 AM): ring with N/5, the next step, steps left, Continue →.
function hcPlanCard() {
  const pr = wpProgress(wpWeek()); const L = wplan.cardLines(pr); const C = 2 * Math.PI * 21;
  return `<section class="card hc-plan${pr.next ? '' : ' all'}" ${cardAttrs('plan', `${_t('Plan Your Week. {0} of {1} steps done.', pr.n, pr.total)} ${L.title}. ${L.sub}`)}>
    <div class="hp-ring" aria-hidden="true"><svg viewBox="0 0 50 50" width="50" height="50"><circle class="hp-track" cx="25" cy="25" r="21"/><circle class="hp-arc" cx="25" cy="25" r="21" stroke-dasharray="${wplan.ringDash(pr.n, pr.total, C)}" transform="rotate(-90 25 25)"/></svg><span class="hp-n">${pr.n}/${pr.total}</span></div>
    <div class="hp-body"><h3>${_t('Plan Your Week')}</h3><p class="hp-next">${esc(L.title)}</p><p class="hp-sub">${esc(L.sub)}</p></div>
    <span class="hp-go">${esc(L.pill)} ${GO}</span></section>`;
}

const WP_ICONS = { meals: 'utensils', shabbos: 'flame', activities: 'ticket', chores: 'star', review: 'check-circle' };
const WP_SUBS = { meals: _t('Every meal, Sunday to Shabbos. Pick a recipe or type one.'), shabbos: _t('Friday night, Shabbos lunch and shalosh seudos.'), activities: _t('Pick from Fun or type your own. Each one goes on the calendar.'), chores: _t('This week\'s chores for each kid.'), review: _t('Your week at a glance.') };
const wpDayLabel = (d) => `<b>${esc(DOW_LONG[dow(d)])}</b><span>${esc(fmtDate(d, { month: 'long', day: 'numeric' }))}</span>`;
// The Meals page (Esti, 2026-11-08 10:41 AM: "all meals should be on one page and each day should include all meals
// that the person chose for their setup"): one card per day, its meals stacked.
function wpSlotRow(c) {
  const { day, slot } = c; const p = planFor(day, slot); const ms = mealsOf(p); const fs = foodsOf(p);
  const chips = [...ms.map((m) => `<span class="wp-chip">${esc(m.name)}<button type="button" class="wp-x" data-wp="rm-meal" data-day="${day}" data-slot="${esc(slot)}" data-id="${esc(m.id)}" aria-label="${_t('Remove {0} from {1}', esc(m.name), esc(c.label))}">${icon('x', 14)}</button></span>`),
    ...fs.map((f, i) => `<span class="wp-chip typed">${esc(f)}<button type="button" class="wp-x" data-wp="rm-food" data-day="${day}" data-slot="${esc(slot)}" data-i="${i}" aria-label="${_t('Remove {0} from {1}', esc(f), esc(c.label))}">${icon('x', 14)}</button></span>`)];
  const used = new Set(planIds(p));
  const recipes = store.list('meals').slice().sort((a, b) => a.name.localeCompare(b.name)).filter((m) => !used.has(m.id));
  return `<div class="wp-slot${chips.length ? ' has' : ''}${c.shabbos ? ' sh' : ''}"><div class="wp-sl">${c.shabbos ? icon('flame', 14) : ''}${esc(c.label)}</div>
    ${chips.length ? `<div class="wp-chips">${chips.join('')}</div>` : ''}
    <div class="wp-add"><select data-wpsel="meal" data-day="${day}" data-slot="${esc(slot)}" aria-label="${_t('Pick a recipe for {0} {1}', esc(DOW_LONG[dow(day)]), esc(c.label))}"><option value="">${_t('Pick a recipe')}</option>${recipes.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select>
    <input type="text" data-wpin="food" data-day="${day}" data-slot="${esc(slot)}" placeholder="${_t('Or type it')}" aria-label="${_t('Type a dish for {0} {1}', esc(DOW_LONG[dow(day)]), esc(c.label))}" enterkeyhint="done" maxlength="80"><button type="button" class="wp-plus" data-wp="add-food" data-day="${day}" data-slot="${esc(slot)}" aria-label="${_t('Add to {0}', esc(c.label))}">${icon('plus', 18)}</button></div></div>`;
}
function wpMealDay(dd) {
  const n = dd.slots.filter((c) => wpHas(c.day, c.slot)).length;
  return `<section class="wp-day wp-mday${dd.slots.some((c) => c.shabbos) ? ' sh-day' : ''}${dd.day === today() ? ' today' : ''}" data-day="${dd.day}"><div class="wp-dl">${wpDayLabel(dd.day)}<span class="wp-dn">${_t('{0} of {1}', n, dd.slots.length)}</span></div>
    ${dd.slots.map(wpSlotRow).join('') || `<p class="small muted wp-none">${_t('All meals are hidden on this device.')}</p>`}</section>`;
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
      return `<button type="button" class="wp-mc${name ? ' on' : ''}${c.shabbos ? ' sh' : ''}" data-wp="pick" data-day="${c.day}" data-slot="${esc(c.slot)}" aria-label="${esc(DOW_LONG[dow(c.day)])} ${esc(c.label)}${name ? ': ' + esc(name) + _t('. Change') : _t('. Add')}">${c.shabbos ? icon('flame', 14) : ''}${name ? `<b>${esc(c.label)}:</b> ${esc(name)}` : `${esc(c.label)} <span class="wp-mplus" aria-hidden="true">+</span>`}</button>`; }).join('') || `<span class="small muted">${_t('All meals are hidden on this device.')}</span>`}</div></section>`).join('')}</div>`;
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
  toast(n ? _t('✨ Filled {0} {1} from your recipes{2}', n, n === 1 ? _t('meal') : _t('meals'), n < empty ? _t('. Add more recipes to fill the rest') : '') : empty ? _t('No unused recipes left. Add a recipe or type a meal') : _t('Every meal is already planned'));
}
function wpCopyShabbos(wk) {
  const cur = wpShabbos(wk); const last = wpShabbos(addDays(wk, -7)); let n = 0;
  cur.forEach((x, i) => {
    const lp = planFor(last[i].day, last[i].slot); if (!lp || !(planIds(lp).length || foodsOf(lp).length)) return;
    const p = planFor(x.day, x.slot);
    const ids = [...new Set([...planIds(p), ...planIds(lp)])]; const foods = [...new Set([...foodsOf(p), ...foodsOf(lp)])];
    savePlan(x.day, x.slot, ids, { foods: foods.join('\n') }); n++;
  });
  toast(n ? _t('Copied {0} {1} from last Shabbos', n, n === 1 ? _t('meal') : _t('meals')) : _t('Nothing was planned last Shabbos'));
}
function wpActivityPicks(q) {
  return wplan.activityChoices(store.list('funSaved'), ui.funRes?.places || [], q).slice(0, 12);
}
const wpPickHtml = (st) => { const list = wpActivityPicks(st.q); return list.length ? list.map((c) => `<button type="button" class="wp-pick" data-wp="add-act" data-place="${esc(c.id)}" data-name="${esc(c.name)}"><span class="wp-pn">${c.fav ? `<span class="wp-fav" aria-label="${_t('Saved')}">${icon('heart', 15)}</span>` : ''}${esc(c.name)}</span><span class="wp-padd">${_t('{0} Add', icon('plus', 16))}</span></button>`).join('')
  : `<p class="small muted wp-none">${st.q ? _t('No match in Fun. Type it below as your own.') : _t('Save places with ♡ on the Fun page and they show up here first. Or type your own below.')}</p>`; };
function wpAddActivity(wk, name, day, placeId = '') {
  const { wp, event } = wplan.addActivity(wpGet(wk), { id: uid(), name, day, placeId, week: wk }, uid());
  if (!event) return false;
  store.upsert('events', event); badgeTick('planner', event.id); wpPut(wp);
  toast(_t('📅 {0} added to {1} on the calendar', event.title, DOW_LONG[dow(day)])); return true;
}
function wpBody(key, wk, st) {
  if (key === 'meals') {
    const c = wpContent(wk);
    const tools = `<span class="wp-tb">${kosher() ? `<button type="button" class="btn small" data-wp="copy-shabbos">${_t('{0} Copy last Shabbos', icon('refresh', 16))}</button>` : ''}<button type="button" class="btn small wp-suggest" data-wp="suggest">${_t('{0} Suggest', icon('sparkles', 16))}</button></span>`;
    if (WP_MEALS_LAYOUT === 'cards') return `<div class="wp-tools"><span class="small muted">${_t('{0} of {1} planned', c.meals, c.total)}</span>${tools}</div>${wpCells(wk).map(wpMealDay).join('')}`;
    return `<p class="small muted wp-mcount">${_t('{0} of {1} planned', c.meals, c.total)}</p>${wpMealList(wk)}<div class="wp-tools wp-tools-end">${tools}</div>`;
  }
  if (key === 'activities') {
    const acts = (wpGet(wk).activities || []).slice().sort((a, b) => (a.day < b.day ? -1 : 1));
    const days = wplan.weekDays(wk);
    return `${acts.length ? `<div class="wp-acts">${acts.map((a) => `<div class="wp-act"><span class="wp-ad">${esc(DOW_LONG[dow(a.day)])}</span><span class="wp-an">${esc(a.name)}</span><button type="button" class="wp-x" data-wp="rm-act" data-id="${esc(a.id)}" aria-label="${_t('Remove {0}', esc(a.name))}">${icon('x', 16)}</button></div>`).join('')}</div>` : ''}
      <div class="field"><span class="small" style="font-weight:700">${_t('Which day?')}</span><div class="wp-days" role="group" aria-label="${_t('Which day')}">${days.map((d) => `<button type="button" class="wp-dp${st.day === d ? ' sel' : ''}" data-wp="act-day" data-day="${d}" aria-pressed="${st.day === d}">${esc(DOW_LONG[dow(d)])}</button>`).join('')}</div></div>
      <label class="wp-search">${icon('search', 18)}<input type="search" id="wp-q" placeholder="${_t('Search Fun')}" aria-label="${_t('Search Fun')}" value="${esc(st.q)}"></label>
      <div class="wp-picks" id="wp-picks">${wpPickHtml(st)}</div>
      <div class="wp-add wp-own"><input type="text" data-wpin="act" placeholder="${_t('Or type your own activity')}" aria-label="${_t('Your own activity')}" enterkeyhint="done" maxlength="80"><button type="button" class="btn small" data-wp="add-own">${_t('Add')}</button></div>`;
  }
  if (key === 'chores') {
    const ks = kids(); const ch = wpWeekChores(wk);
    if (!ks.length) return `<p class="empty">${_t('Add your kids in Settings to give them chores.')}</p>`;
    const kidOpts = (sel) => ks.map((k) => `<option value="${esc(k.id)}" ${k.id === sel ? 'selected' : ''}>${esc(k.name)}</option>`).join('');
    const freqText = (c) => choreWhen(c);
    const row = (c, k) => { const col = hc.safeColor(k && k.color); const ini = hc.firstInitial(k && k.name);
      return `<div class="hc-chore wp-chore${col ? '' : ' nobody'}"${col ? ` style="--who:${col}"` : ''}><span class="wp-cb" aria-hidden="true"><span class="hc-ring"></span>${col && ini ? `<b class="hc-badge">${esc(ini)}</b>` : ''}</span>
        <span class="wp-ct"><b>${esc(c.emoji || '')} ${esc(c.title)}</b><span>${esc(freqText(c))}</span></span>
        <select data-wpsel="reassign" data-id="${esc(c.id)}" aria-label="${_t('Who does {0}', esc(c.title))}">${k ? '' : `<option value="" selected>${_t('Nobody yet')}</option>`}${kidOpts(k && k.id)}</select></div>`; };
    const groups = ks.map((k) => ({ k, list: ch.filter((c) => choreview.hasAssignee(c, k.id)) }));
    const none = ch.filter((c) => !choreview.assigneesOf(c).length);
    return `<div class="wp-tools"><span class="small muted">${_t('{0} assigned', wplan.choresAssigned(ch, wpKidIds(), wplan.weekDays(wk), x15.choreOn))}</span><button type="button" class="btn small" data-wp="same-chores">${_t('{0} Same as last week', icon('refresh', 16))}</button></div>
      ${groups.map(({ k, list }) => `<div class="wp-kid" style="--who:${hc.safeColor(k.color) || 'var(--tick-line)'}"><h4><span class="wp-kdot">${esc(hc.firstInitial(k.name))}</span>${esc(k.name)} <span class="muted small">${_t('{0} chore{1}', list.length, list.length === 1 ? '' : 's')}</span></h4>${list.map((c) => row(c, k)).join('') || `<p class="small muted wp-none">${_t('No chores this week')}</p>`}</div>`).join('')}
      ${none.length ? `<div class="wp-kid"><h4>${_t('Not assigned')}</h4>${none.map((c) => row(c, null)).join('')}</div>` : ''}
      <div class="wp-add wp-newchore"><input type="text" data-wpin="chore" placeholder="${_t('Add a chore')}" aria-label="${_t('New chore')}" enterkeyhint="done" maxlength="60"><select data-wpsel="chore-kid" aria-label="${_t('For')}">${kidOpts(st.choreKid || ks[0].id)}</select><button type="button" class="btn small" data-wp="add-chore">${_t('Add')}</button></div>`;
  }
  // review
  const c = wpContent(wk); const wp = wpGet(wk); const ch = wpWeekChores(wk);
  const dn = wpCells(wk).map((dd) => { const xs = dd.slots.map((x) => { const p = planFor(x.day, x.slot); return p && planName(p) ? `${x.label} ${planName(p)}` : ''; }).filter(Boolean); return xs.length ? `${DOW_LONG[dow(dd.day)]}: ${xs.join(' · ')}` : ''; }).filter(Boolean);
  const acts = wplan.activitiesLine(wp.activities, (d) => DOW_LONG[dow(d)]);
  const nCh = wplan.choresAssigned(ch, wpKidIds(), wplan.weekDays(wk), x15.choreOn);
  const card = (step, ic, title, lines) => `<button type="button" class="wp-sum" data-wp="go" data-step="${step}"><span class="h-ic">${icon(ic, 20)}</span><span class="wp-st"><b>${esc(title)}</b>${lines.map((l) => `<span>${esc(l)}</span>`).join('')}</span>${icon('chevron', 16)}</button>`;
  return `<div class="wp-sums">
      ${card('meals', 'utensils', _t('Meals {0} of {1} planned', c.meals, c.total), dn)}
      ${card('activities', 'ticket', acts ? _t('Activities: {0}', acts) : _t('Activities: none yet'), [])}
      ${card('chores', 'star', _t('Chores {0} assigned', nCh), [])}
    </div>
    <button type="button" class="btn wp-shop" data-wp="shop">${_t('{0} Add all to shopping list', icon('cart', 18))}</button>`;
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
      <header class="wp-head"><div class="wp-top"><span class="wp-count">${_t('Step {0} of {1}', i + 1, ss.length)}</span><span class="wp-tr"><a class="icon-btn wp-gear" href="#/settings" data-wp="gear" title="${_t('Settings')}" aria-label="${_t('Settings')}" data-act="settings-home">${icon('settings', 22)}</a><button type="button" class="x wp-close" data-wp="close" aria-label="${_t('Close')}">${icon('x', 20)}</button></span></div>
        <div class="wp-dashes" aria-hidden="true">${ss.map((k, j) => `<span class="${j === i ? 'cur' : ''}${pr.done.includes(k) ? ' done' : ''}"></span>`).join('')}</div>
        <h2 id="wp-h" tabindex="-1"><span class="h-ic">${icon(WP_ICONS[key], 22)}</span>${esc(wplan.STEP_NAMES[key])}${pr.done.includes(key) ? `<span class="wp-ok" aria-label="${_t('Done')}">✓</span>` : ''}</h2>
        <p class="small muted wp-sub">${esc(WP_SUBS[key])}</p></header>
      <div class="wp-body">${wpBody(key, wk, st)}</div>
      <footer class="wp-foot"><button type="button" class="btn ghost" data-wp="back" ${i === 0 ? 'disabled' : ''}>${_t('{0} Back', icon('chevron-left', 18))}</button>
        ${key === 'review' ? '' : `<button type="button" class="btn ghost" data-wp="skip">${_t('Skip')}</button>`}
        <button type="button" class="btn primary" data-wp="next">${key === 'review' ? _t('Done ✓') : _t('Next')}</button></footer></div>`;
    const nb = d.querySelector('.wp-body'); if (nb) nb.scrollTop = y;
    if (undoStack.latest() && undoBar && !undoBar.isConnected) hostUndoBar();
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
    if (a === 'next') { wpMarkDone(wk, key); if (key === 'chores') wpSnapChores(wk); if (key === 'review') { d.close(); toast(_t('Week planned ✓')); return; } return move(1); }
    if (a === 'go') return go(b.dataset.step);
    if (a === 'suggest') return commit(() => wpSuggest(wk));
    if (a === 'pick') return mealPickSheet(day, slot);   // the Meals page's own sheet; the store change re-draws this step
    if (a === 'copy-shabbos') return commit(() => wpCopyShabbos(wk));
    if (a === 'rm-meal') { const p = planFor(day, slot); return undoable(sw.undoLabel(store.get('meals', b.dataset.id)?.name || _t('item')), () => commit(() => savePlan(day, slot, planIds(p).filter((x) => x !== b.dataset.id)))); }
    if (a === 'rm-food') { const p = planFor(day, slot); const fs = foodsOf(p); const [gone] = fs.splice(Number(b.dataset.i), 1); return undoable(sw.undoLabel(gone), () => commit(() => savePlan(day, slot, planIds(p), { foods: fs.join('\n') }))); }
    if (a === 'add-food') { const inp = b.parentElement.querySelector('input'); if (!wpAddFood(day, slot, inp.value)) { inp.focus(); return; } return draw(); }
    if (a === 'act-day') { st.day = b.dataset.day; return draw(); }
    if (a === 'add-act') return commit(() => wpAddActivity(wk, b.dataset.name, st.day, b.dataset.place));
    if (a === 'add-own') { const inp = d.querySelector('[data-wpin=act]'); if (!String(inp.value).trim()) { inp.focus(); return; } return commit(() => wpAddActivity(wk, inp.value, st.day)); }
    if (a === 'rm-act') { const was = wpGet(wk).activities?.find((x) => x.id === b.dataset.id); const r = wplan.removeActivity(wpGet(wk), b.dataset.id); return undoable(sw.undoLabel(was?.name || was?.title || _t('item')), () => commit(() => { if (r.eventId) store.remove('events', r.eventId); wpPut(r.wp); })); }
    if (a === 'same-chores') {
      return commit(() => {
        const last = store.get('weekPlans', addDays(wk, -7)); const moves = wplan.sameAsLastWeek(wpUnits(), last && last.chores, wpKidIds());
        for (const m of moves) assignTo(m.id, m.kidId);
        wpSnapChores(wk); wpMarkDone(wk, 'chores');
        toast(moves.length ? _t('Moved {0} {1} back to last week\'s kid', moves.length, moves.length === 1 ? _t('chore') : _t('chores')) : _t('Same chores as last week ✓'));
      });
    }
    if (a === 'add-chore') {
      const inp = d.querySelector('[data-wpin=chore]'); const title = String(inp.value).trim(); if (!title) { inp.focus(); return; }
      const kidId = d.querySelector('[data-wpsel=chore-kid]').value; st.choreKid = kidId;
      return commit(() => { store.upsert('chores', { createdOn: today(), title, emoji: '⭐', stars: 1, kidId, kidIds: [kidId], completionMode: 'each', freq: 'daily', days: [], monthDay: null }); wpSnapChores(wk); toast(_t('Chore added')); });
    }
    if (a === 'shop') { const g = wpShopGroups(wk); if (!g.length) { toast(_t('No planned recipes with ingredients this week')); return; } addToListSheet(_t('Week of {0}', fmtDate(wk, { month: 'long', day: 'numeric' })), g); }
  });
  d.addEventListener('change', (e) => {
    const el = e.target; const w = el.dataset.wpsel;
    if (w === 'meal' && el.value) return commit(() => wpAddRecipe(el.dataset.day, el.dataset.slot, el.value));
    if (w === 'reassign' && el.value) return commit(() => { assignTo(el.dataset.id, el.value); wpSnapChores(wk); });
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
      <button class="who-btn ${open || any ? 'on' : ''}" data-act="who-open" aria-haspopup="true" aria-expanded="${open}" aria-label="${_t('Show events for: {0}', esc(label))}"><span class="who-faces">${any ? faces : icon('everyone', 28)}</span><span class="who-label">${esc(label)} <span class="who-caret" aria-hidden="true">▾</span></span></button>
      ${open ? `<div class="who-pop" role="menu" aria-label="${_t('Show whose events')}">${[FAMILY, ...ms].map(row).join('')}<div class="who-foot"><button class="who-done" data-act="who-done">${_t('Done')}</button></div></div>` : ''}
    </div>`;
}
function sheet(html, onSubmit, bar = '') {
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.innerHTML = `<form class="sheet-inner${bar ? ' stack' : ''}" method="dialog">${bar ? `<header class="editor-top bar"><button type="button" class="ed-cancel" data-close>${_t('Cancel')}</button><h2>${esc(bar)}</h2><button type="submit" class="btn ed-save" value="save">${_t('Save')}</button></header>`
    : `<header class="editor-top"><button type="button" class="icon-btn ed-back" data-close aria-label="${_t('Close editor')}">${icon('chevron', 22)}</button><span class="hb-brand">${_t('{0} Home Base', iconFilled('home', 20))}</span></header>`}${html}</form>`;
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
const whoPick = (selected = []) => `<div class="who-pick" role="group" aria-label="${_t('Who')}">${[FAMILY, ...members()].map((m) => `<label style="--c:${m.color}"><input type="checkbox" name="who" value="${m.id}" ${selected.includes(m.id) ? 'checked' : ''}><span>${m.id === 'family' ? icon('everyone', 22) : `<span class="dot" style="background:${m.color}"></span>`}${esc(m.name)}</span></label>`).join('')}</div>`;
const daysPick = (selected = [], name = 'days') => `<div class="days-pick" role="group" aria-label="${_t('Days')}">${DOW.map((x, i) => `<label><input type="checkbox" name="${name}" value="${i}" ${selected.includes(i) ? 'checked' : ''}><span>${x === 'Shabbos' ? _t('Shab') : x}</span></label>`).join('')}</div>`;

// Repeat choices; "monthly" comes in Samsung's three flavours, labelled from the start date.
function repeatOptions(date, r, keepStale = true) {
  const mo = monthlyOptions(date);
  const cur = r.freq === 'monthly' ? 'monthly:' + (r.monthBy || 'date') : r.freq;
  const opts = [['none', _t('Doesn’t repeat')], ['daily', _t('Every day')], ['weekly', _t('Every week')], ...mo.map((o) => ['monthly:' + o.by, o.label]), ['yearly', _t('Every year')]];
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
    <h2>${isNew ? _t('Add event') : _t('Edit event')}</h2><p class="sheet-sub">${_t('A few details and you’re set.')}</p>
    <div class="field ev-title"><label for="ev-title">${_t('{0}Title', icon('list', 20))}</label>
      <div class="hl-wrap"><div class="hl-back" aria-hidden="true"></div><input type="text" id="ev-title" name="title" value="${esc(ev.title)}" required placeholder="${_t('e.g. Dentist 3pm')}" autocomplete="off"></div>
      <div class="time-hit" hidden role="status"></div></div>
    <label class="field has-ic">${_t('{0}Date', icon('calendar', 20))} <input type="date" name="date" value="${esc(ev.date)}" required></label>
    <div class="field ev-loc"><label for="ev-loc">${_t('{0}Location / address', icon('pin', 20))}</label>
      <div class="ev-loc-body">${ev.location ? `<div class="ev-loc-view"><a class="ev-loc-link" href="${esc(hh.mapsUrl(ev.location))}" target="_blank" rel="noopener">${esc(ev.location)}</a><button type="button" class="ev-loc-edit" data-loc-edit>${_t('Edit')}</button></div>` : ''}<input type="text" id="ev-loc" name="location" value="${esc(ev.location || '')}" placeholder="${_t('Type an address')}" ${ev.location ? 'hidden' : ''}></div></div>
    <label class="field has-ic ev-switch">${_t('{0}All day', icon('clock', 20))} <input type="checkbox" name="allDay" ${ev.allDay ? 'checked' : ''}></label>
    <div class="grid two" data-times><label class="field has-ic">${_t('{0}Starts', icon('clock', 20))} <input type="time" name="start" value="${esc(ev.start || '')}"></label><label class="field has-ic">${_t('{0}Ends', icon('clock', 20))} <input type="time" name="end" value="${esc(ev.end || '')}"></label></div>
    <div class="field ev-for"><span>${_t('{0}For', icon('users', 20))}</span>${whoPick(ev.who || [])}</div>
    <label class="field has-ic">${_t('{0}Repeat', icon('refresh', 20))} <select name="freq">${repeatOptions(ev.date, r)}</select></label>
    <div class="field" data-weekly ${r.freq === 'weekly' ? '' : 'hidden'}><span>${_t('On##days')}</span>${daysPick(r.days && r.days.length ? r.days : [dow(ev.date)])}</div>
    <label class="field has-ic ev-switch">${_t('{0}Remind me', icon('bell', 20))} <input type="checkbox" name="remindOn" ${selectedReminders.length ? 'checked' : ''}></label>
    <div class="ev-reminders" data-remind ${selectedReminders.length ? '' : 'hidden'}>
      <p class="small muted">${_t('Choose one or more times. All-day events use 9:00 AM.')}</p>
      <div class="ev-reminder-options" role="group" aria-label="${_t('Notification times')}">${reminderOptions.map(m => `<label class="check"><input type="checkbox" name="reminderMinutes" value="${m}" ${selectedReminders.includes(m) ? 'checked' : ''}>${esc(x15.reminderChoiceLabel(m))}</label>`).join('')}</div>
      <div class="ev-reminder-custom"><label>${_t('Custom amount')}<input type="number" name="reminderAmount" min="0.01" max="20160" step="any" inputmode="decimal" placeholder="e.g. 45"></label><label>${_t('Custom unit')}<select name="reminderUnit"><option value="minutes">${_t('Minutes')}</option><option value="hours">${_t('Hours')}</option><option value="days">${_t('Days')}</option></select></label><button type="button" class="btn small" data-reminder-add>${_t('Add time')}</button></div>
      <p class="small muted">${_t('Custom times can be up to 14 days before the event.')}</p>
    </div>
    <label class="field has-ic" data-until ${recurring ? '' : 'hidden'}>${_t('{0}Repeat ends', icon('calendar', 20))} <input type="date" name="until" value="${esc(r.until || '')}"></label>
    <label class="field">${_t('Notes')} <textarea name="notes">${esc(ev.notes || '')}</textarea></label>
    ${!isNew && recurring ? `<p class="small muted">${_t('Changes apply to every time this repeats.')}</p>` : ''}
    <div class="sheet-actions">
      ${!isNew ? (recurring ? `<button class="btn danger" value="delete-one" formnovalidate>${_t('Delete this day')}</button><button class="btn danger" value="delete" formnovalidate>${_t('Delete all')}</button>` : `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>`) : ''}
      <span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save event')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { deleteWithUndo('events', ev.id); return; }
      if (action === 'delete-one') { undoable(_t('Removed for that day'), () => store.upsert('events', { ...ev, exceptions: [...(ev.exceptions || []), on] })); return; }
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
      if (f.get('remindOn') && !reminders.length) { toast(_t('Choose at least one reminder time')); return false; }
      const item = {
        ...(isNew ? {} : ev), title, date, allDay: !!f.get('allDay'),
        start: f.get('allDay') ? '' : String(f.get('start') || ''), end: f.get('allDay') ? '' : String(f.get('end') || ''),
        who, location: String(f.get('location') || '').trim(), notes: String(f.get('notes') || ''), recur, reminders, remind: reminders.find(m => m > 0) || 0,
      };
      if (reminders.length) setTimeout(() => enablePush(true), 300);   // the event saves either way
      delete item.on;
      if (!item.title) return false;
      const savedEvent = store.upsert('events', item); if (isNew) badgeTick('planner', savedEvent.id);
      toast(isNew ? _t('Event added') : _t('Event saved'));
    });
  const form = d.querySelector('form');
  form.querySelector('[data-reminder-add]').addEventListener('click', () => {
    const amount = form.elements.namedItem('reminderAmount');
    const minutes = x15.customReminderMinutes(amount.value, form.elements.namedItem('reminderUnit').value);
    if (minutes === null) { toast(_t('Enter a time from 1 minute to 14 days before')); return; }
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
      chip.innerHTML = `<span>${_t('⏰ Time set to {0}–{1} · “{2}” comes out of the title when you save', esc(fmtTime(hit.start)), esc(fmtTime(hit.end || addHour(hit.start))), esc(hit.text))}</span><button type="button" class="linkish" data-undo>${_t('Undo')}</button>`;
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
  chip.addEventListener('click', (e) => { if (!e.target.closest('[data-undo]')) return; ignored = hit ? hit.text.toLowerCase() : ''; hitUndone = true; restore(); paint(); toast(_t('Kept as typed')); ti.focus(); });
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

// The fields a chore and a routine share: time, who, and how it repeats. planFields() draws them, wirePlan() keeps them
// in step, readPlan() turns them back into what is saved.
function planFields(c, whoLabelText) {
  const freq = x15.choreFreq(c); const start = c.date || c.repeatAnchor || today(); const interval = x15.choreInterval(c);
  const selectedPeople = choreview.assigneesOf(c);
  const monthChoice = c.monthBy === 'weekday' ? String(c.nth || 1) : c.monthBy === 'last' ? 'last' : 'date';
  return `<label class="field">${_t('Time')} <input type="time" name="time" value="${esc(choreview.cleanTime(c.time))}"></label>
    <p class="small muted" style="margin:-6px 0 0">${_t('No time = it goes under “Anytime today”.')}</p>
    <div class="field" data-cwho><span>${_t('For')}</span><div class="who-pick chore-who" role="group" aria-label="${whoLabelText}">
      <label style="--c:var(--family)"><input type="checkbox" name="kidIds" value="" ${selectedPeople.length ? '' : 'checked'}><span>${_t('{0}Everyone', icon('everyone', 22))}</span></label>
      ${members().map((k) => `<label style="--c:${k.color}"><input type="checkbox" name="kidIds" value="${esc(k.id)}" ${selectedPeople.includes(k.id) ? 'checked' : ''}><span><span class="dot" style="background:${k.color}"></span>${esc(k.name)}</span></label>`).join('')}
    </div><small class="small muted">${_t('Choose one or more people.')}</small></div>
    <div class="field" data-ccompletion hidden><span>${_t('Who completes it?')}</span><select name="completionMode" aria-label="${_t('Who completes it?')}"><option value="each" ${c.completionMode !== 'any' ? 'selected' : ''}>${_t('Each person must do it')}</option><option value="any" ${c.completionMode === 'any' ? 'selected' : ''}>${_t('Anyone can take it')}</option></select><small class="small muted" data-ccompletion-help>${_t('One completion finishes it for everyone.')}</small></div>
    <label class="field">${_t('Repeats')} <select name="freq">${[['once', _t('Once')], ['daily', _t('daily')], ['weekly', _t('weekly')], ['monthly', _t('monthly')], ['yearly', _t('annually')]].map(([v, l]) => `<option value="${v}" ${freq === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="field" data-cinterval>${_t('Repeat every')} <span class="chore-interval"><input type="number" name="interval" min="1" max="99" step="1" value="${interval}" aria-label="${_t('Repeat interval')}"><span data-interval-unit>${_t('days')}</span></span></label>
    <div class="field" data-cdays ${freq === 'weekly' ? '' : 'hidden'}><span>${_t('On##days')}</span>${daysPick(c.days || [])}</div>
    <div class="field" data-cmonth ${freq === 'monthly' ? '' : 'hidden'}><span>${_t('Monthly on')}</span><div class="chore-month"><select name="monthBy" aria-label="${_t('Monthly pattern')}">${[['date', _t('Day of the month')], ['1', _t('First weekday')], ['2', _t('Second weekday')], ['3', _t('Third weekday')], ['4', _t('Fourth weekday')], ['last', _t('Last weekday')]].map(([v, l]) => `<option value="${v}" ${monthChoice === v ? 'selected' : ''}>${l}</option>`).join('')}</select><input type="number" name="monthDay" aria-label="${_t('Day of the month')}" min="1" max="31" value="${Number(c.monthDay) || Number(start.slice(8, 10))}"><select name="monthWday" aria-label="${_t('Monthly weekday')}">${DOW_LONG.map((day, n) => `<option value="${n}" ${Number(c.wd ?? dow(start)) === n ? 'selected' : ''}>${day}</option>`).join('')}</select></div></div>
    <label class="field" data-cdate><span data-cdate-label>${_t('Date')}</span><input type="date" name="date" value="${esc(start)}"></label>`;
}
const reminderFields = (c) => `<label class="check">${_t('Remind me')} <input type="checkbox" name="notify" ${c.reminderTime ? 'checked' : ''}></label><label class="field">${_t('Reminder time')} <input type="time" name="reminderTime" value="${esc(c.reminderTime || c.time || '09:00')}"></label>
    <p class="small muted" style="margin:-6px 0 0">${_t('Reminders follow this repeat schedule.')}</p>`;
function readPlan(f, c) {
  const freq = String(f.get('freq') || 'daily'); const people = f.getAll('kidIds').map(String).filter(Boolean);
  const date = String(f.get('date') || today()); const repeating = ['daily', 'weekly', 'monthly'].includes(freq);
  // A repeat that never had a start date keeps none unless its days were changed, so its earlier days stay in place.
  const noStart = c.id && !c.repeatAnchor && !c.date && ['daily', 'weekly'].includes(freq) && freq === x15.choreFreq(c) && date === today() && (Number(f.get('interval')) || 1) === 1;
  let days = [...new Set(f.getAll('days').map(Number))].sort(); if (freq === 'weekly' && !days.length) days = [dow(date)];
  const monthChoice = String(f.get('monthBy') || 'date'); const monthBy = monthChoice === 'date' ? 'date' : monthChoice === 'last' ? 'last' : 'weekday';
  return { time: choreview.cleanTime(f.get('time')), kidId: people[0] || '', kidIds: people, completionMode: people.length > 1 && String(f.get('completionMode')) === 'any' ? 'any' : 'each', date: noStart ? '' : date, freq, days: freq === 'weekly' ? days : [], monthDay: freq === 'monthly' && monthBy === 'date' ? Math.max(1, Math.min(31, Number(f.get('monthDay')) || 1)) : null, interval: repeating ? Math.max(1, Math.min(99, Math.round(Number(f.get('interval')) || 1))) : 1, repeatAnchor: noStart ? '' : repeating ? date : (c.repeatAnchor || ''),
    monthBy: freq === 'monthly' ? monthBy : undefined, nth: freq === 'monthly' && monthBy === 'weekday' ? Number(monthChoice) : undefined, wd: freq === 'monthly' && monthBy !== 'date' ? Number(f.get('monthWday')) : undefined };
}
const readReminder = (f) => (f.get('notify') ? String(f.get('reminderTime') || '09:00') : '');
function wirePlan(cf, onChange = () => {}) {
  const syncC = () => {
    const freq = cf.freq.value; const people = [...cf.querySelectorAll('input[name=kidIds]:checked')].map((x) => x.value).filter(Boolean); const multiple = people.length > 1;
    cf.querySelector('[data-cdays]').hidden = freq !== 'weekly';
    cf.querySelector('[data-cmonth]').hidden = freq !== 'monthly';
    cf.querySelector('[data-cinterval]').hidden = !['daily', 'weekly', 'monthly'].includes(freq);
    cf.querySelector('[data-interval-unit]').textContent = freq === 'daily' ? _t('days') : freq === 'weekly' ? _t('weeks') : _t('months');
    cf.querySelector('[data-cdate-label]').textContent = ['once', 'yearly'].includes(freq) ? _t('Date') : _t('Start date');
    cf.querySelector('[data-ccompletion]').hidden = !multiple;
    cf.querySelector('[data-ccompletion-help]').hidden = !multiple || cf.completionMode.value !== 'any';
    cf.monthDay.hidden = cf.monthBy.value !== 'date'; cf.monthWday.hidden = cf.monthBy.value === 'date';
    cf.reminderTime.disabled = !cf.notify.checked;
    onChange(people);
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

function choreSheet(c) {
  const isNew = !c;
  c = c || { title: '', emoji: '', stars: 1, kidId: member(ui.choreKid)?.id || kids()[0]?.id || '', days: [] };
  const routines = store.list('routines'); const cur = routineOf(c);
  const d0 = sheet(`<h2>${isNew ? _t('New chore') : _t('Edit chore')}</h2>
    <label class="field">${_t('Chore')} <input type="text" name="title" value="${esc(c.title)}" required placeholder="${_t('e.g. Put toys away')}"></label>
    <div class="grid two"><label class="field">${_t('Emoji')} <input type="text" name="emoji" value="${esc(choreview.choreEmoji(c))}" maxlength="4" placeholder="e.g. 🧸"></label><label class="field">${_t('Stars')} <input type="number" name="stars" min="${cur ? 0 : 1}" max="20" value="${rout.choreStars(c)}"></label></div>
    ${routines.length ? `<label class="field">${_t('Part of a routine')} <select name="routineId"><option value="">${_t('No, it stands on its own')}</option>${routines.map((r) => `<option value="${esc(r.id)}" ${cur?.id === r.id ? 'selected' : ''}>${esc(r.title)}</option>`).join('')}</select></label>
    <label class="check" data-own>${_t('Give this chore its own time, people and days')} <input type="checkbox" name="own" ${cur && !rout.follows(c, cur) ? 'checked' : ''}></label>` : ''}
    <div class="plan-fields" data-plan>${planFields(c, _t('Who does this chore'))}</div>
    ${reminderFields(c)}
    <label class="field">${_t('Notes')} <textarea name="notes" rows="2">${esc(c.notes || '')}</textarea></label>
    ${!isNew && c.freq === 'once' ? `<button class="btn ghost to-backlog" value="backlog" formnovalidate>${_t('Move back to backlog')}</button>` : ''}
    ${!isNew && choreStreakOf(c) >= 2 ? `<p class="small muted" style="margin:0">${_t('🔥 {0} in a row', choreStreakOf(c))}</p>` : ''}
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { undoable(sw.undoLabel(c.title), () => { store.remove('chores', c.id); dropEmptyRoutine(cur?.id); }); return; }
      if (action === 'backlog') { store.remove('chores', c.id); dropEmptyRoutine(cur?.id); store.upsert('todos', { title: c.title, who: c.kidId || '', notes: c.notes || '', done: false }); toast(_t('Moved back to the backlog')); return; }
      const r = store.get('routines', String(f.get('routineId') || '')) || null; const plan = r && !f.get('own') ? rout.planOf(r) : readPlan(f, c);
      const people = choreview.assigneesOf(plan); const order = !r ? 0 : cur?.id === r.id ? c.routineOrder || 0 : Math.max(-1, ...rout.choresOf(store.list('chores'), r.id).map((x) => x.routineOrder || 0)) + 1;
      store.upsert('chores', { ...(isNew ? { createdOn: today() } : c), ...plan, title: String(f.get('title')).trim(), emoji: String(f.get('emoji') || '').trim(), stars: people.some((id) => isKid(id)) ? Math.max(r ? 0 : 1, Number(f.get('stars')) || 0) : 0, reminderTime: readReminder(f), notes: String(f.get('notes') || '').trim(), routineId: r ? r.id : '', routineOrder: order });
      if (cur && cur.id !== r?.id) dropEmptyRoutine(cur.id);
      if (f.get('notify')) enablePush(true); toast(isNew ? _t('Chore added') : _t('Chore saved'));
    });
  const cf = d0.querySelector('form'); wirePlan(cf);
  if (!cf.routineId) return;
  const syncR = () => { const inR = !!cf.routineId.value; cf.querySelector('[data-own]').hidden = !inR; cf.querySelector('[data-plan]').hidden = inR && !cf.own.checked; cf.stars.min = inR ? 0 : 1; };
  cf.routineId.addEventListener('change', syncR); cf.own.addEventListener('change', syncR); syncR();
}

// A routine: its name, the chores in it in order, and the people, days and time they share.
function routineSheet(r) {
  const isNew = !r;
  r = r || { title: '', emoji: '', kidId: member(ui.choreKid)?.id || kids()[0]?.id || '', days: [], freq: 'daily' };
  const its = isNew ? [] : rout.choresOf(store.list('chores'), r.id);
  const free = store.list('chores').filter((c) => !routineOf(c) && !(c.freq === 'once' && choreFullyDone(c, c.date)));
  const row = (c = {}) => `<li class="rt-row" data-id="${esc(c.id || '')}"><input type="hidden" name="rid" value="${esc(c.id || '')}">
      <input type="text" name="remoji" class="rt-emo" value="${esc(choreview.choreEmoji(c))}" maxlength="4" placeholder="🙂" aria-label="${_t('Emoji')}"><input type="text" name="rtitle" class="rt-title" value="${esc(c.title || '')}" maxlength="80" placeholder="${_t('e.g. Brush teeth')}" aria-label="${_t('Chore')}">
      <label class="rt-stars">${icon('star', 16)}<input type="number" name="rstars" min="0" max="20" value="${c.id || c.title ? rout.choreStars({ routineId: '-', stars: c.stars }) : 1}" aria-label="${_t('Stars')}"></label><span class="spacer"></span>
      <button type="button" class="icon-btn rt-up" data-rt="up" aria-label="${_t('Move up')}">${icon('chevron', 18)}</button><button type="button" class="icon-btn rt-down" data-rt="down" aria-label="${_t('Move down')}">${icon('chevron', 18)}</button><button type="button" class="icon-btn" data-rt="out" aria-label="${_t('Take out of the routine')}">${icon('x', 18)}</button>
      <label class="rt-out" hidden>${_t('Taken out')} <select name="rout" aria-label="${_t('What happens to this chore')}"><option value="">-</option><option value="keep">${_t('Keep it as its own chore')}</option><option value="delete">${_t('Delete this chore')}</option></select><button type="button" class="btn small ghost" data-rt="back">${_t('Undo')}</button></label></li>`;
  const d0 = sheet(`<h2>${isNew ? _t('New routine') : _t('Edit routine')}</h2>
    <div class="rt-name"><label class="field">${_t('Emoji')} <input type="text" name="emoji" value="${esc(choreview.choreEmoji(r))}" maxlength="4" placeholder="☀️"></label><label class="field">${_t('Routine')} <input type="text" name="title" value="${esc(r.title)}" required maxlength="80" placeholder="${_t('e.g. Morning routine')}"></label></div>
    <div class="field"><span id="rt-lbl">${_t('Chores in this routine')}</span><ol class="rt-list" aria-labelledby="rt-lbl">${(its.length ? its : [{}, {}]).map(row).join('')}</ol>
      <div class="rt-add"><button type="button" class="btn small" data-rt="add">${icon('plus', 18)} ${_t('Add a chore')}</button>${free.length ? `<select data-rt-free aria-label="${_t('Add a chore you already have')}"><option value="">${_t('Add a chore you already have')}</option>${free.map((c) => `<option value="${esc(c.id)}">${esc(c.title)} · ${esc(choreOwner(c).name)}</option>`).join('')}</select>` : ''}</div></div>
    <p class="small muted" style="margin:0">${_t('These chores share the time, people and days below. Open a chore to give it its own.')}</p>
    ${planFields(r, _t('Who does this routine'))}
    ${reminderFields(r)}
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button><button class="btn ghost" value="split" formnovalidate>${_t('Ungroup')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { if (!confirm(_t('Delete “{0}” and its {1} chore{2}? Stars already earned stay.', r.title, its.length, its.length === 1 ? '' : 's'))) return false; undoable(sw.undoLabel(r.title), () => removeRoutine(r.id, false)); return; }
      if (action === 'split') { removeRoutine(r.id, true); toast(_t('The chores now stand on their own')); return; }
      const [ids, names, emojis, stars, outs] = ['rid', 'rtitle', 'remoji', 'rstars', 'rout'].map((n) => f.getAll(n).map((v) => String(v).trim()));
      const list = names.map((title, i) => ({ id: ids[i], title, emoji: emojis[i], stars: Math.max(0, Math.min(20, Math.round(Number(stars[i])) || 0)), out: outs[i] }));
      const stay = list.filter((x) => !x.out && (x.title || x.id));
      if (!stay.length) { toast(_t('Add at least one chore')); return false; }
      if (stay.some((x) => !x.title)) { toast(_t('Type a name for every chore')); return false; }
      const before = isNew ? null : r;
      const saved = saveRoutine(before, { ...(isNew ? { createdOn: today() } : r), ...readPlan(f, r), title: String(f.get('title')).trim(), emoji: String(f.get('emoji') || '').trim(), reminderTime: readReminder(f) });
      const drop = list.filter((x) => x.out === 'delete' && x.id);
      if (drop.length) undoable(drop.length === 1 ? sw.undoLabel(drop[0].title) : _t('Deleted {0} items', drop.length), () => { for (const x of drop) store.remove('chores', x.id); });
      for (const x of list) if (x.out && x.out !== 'delete' && x.id) { store.upsert('chores', { ...store.get('chores', x.id), routineId: '', routineOrder: 0 }); }
      stay.forEach((x, i) => {
        const had = x.id && store.get('chores', x.id); const typed = !x.emoji && choreview.parseSteps(x.title)[0]; const inIt = had && had.routineId === saved.id;
        store.upsert('chores', { ...(had || { createdOn: today(), notes: '', reminderTime: '' }), ...(inIt ? {} : rout.planOf(saved)), title: typed ? typed.title : x.title, emoji: typed ? typed.emoji : x.emoji, stars: x.stars, routineId: saved.id, routineOrder: i });
      });
      if (f.get('notify')) enablePush(true); if (!drop.length) toast(isNew ? _t('Routine added') : _t('Routine saved'));
    });
  const cf = d0.querySelector('form'); const ol = cf.querySelector('.rt-list');
  wirePlan(cf, (people) => cf.classList.toggle('no-stars', !people.some(isKid)));
  const add = (c, focus) => { ol.insertAdjacentHTML('beforeend', row(c)); if (focus) ol.lastElementChild.querySelector('.rt-title').focus(); };
  const setOut = (li, on) => { li.classList.toggle('out', on); li.querySelector('.rt-out').hidden = !on; li.querySelector('[name=rout]').value = on ? 'keep' : ''; };
  cf.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rt]'); if (!b) return; const li = b.closest('.rt-row'); const a = b.dataset.rt;
    if (a === 'add') add({}, true);
    else if (a === 'up' && li.previousElementSibling) { li.previousElementSibling.before(li); b.focus(); }
    else if (a === 'down' && li.nextElementSibling) { li.nextElementSibling.after(li); b.focus(); }
    else if (a === 'back') setOut(li, false);
    else if (a === 'out') { if (its.some((c) => c.id === li.dataset.id)) setOut(li, true); else { const o = li.dataset.id && cf.querySelector(`[data-rt-free] option[value="${CSS.escape(li.dataset.id)}"]`); if (o) o.hidden = o.disabled = false; li.remove(); } }
  });
  // Enter in a chore's name starts the next one instead of saving.
  ol.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !e.target.matches('.rt-title')) return; e.preventDefault(); e.stopPropagation(); add({}, true); });
  cf.querySelector('[data-rt-free]')?.addEventListener('change', (e) => {
    const c = store.get('chores', e.target.value); const o = e.target.selectedOptions[0]; e.target.value = ''; if (!c) return;
    o.hidden = o.disabled = true; const blank = [...ol.children].find((li) => !li.dataset.id && !li.querySelector('.rt-title').value.trim()); if (blank) blank.remove(); add(c);
  });
}

function budgetAppSheet(k) {
  const pv = ba.providerOf(k); if (!pv) return;
  const has = ba.isConnected(k); const on = activeBudget() === k;
  const d0 = sheet(`<h2>${esc(pv.name)}</h2>
    <p class="small muted" style="margin-top:0">${esc(pv.where)}</p>
    ${pv.how === 'api'
      ? `<label class="field">${k === 'pocketsmith' ? _t('Developer key') : _t('Access token')} <input type="password" name="key" autocomplete="off" placeholder="${has ? _t('•••••••• saved') : _t('Paste it here')}"></label>
         <p class="small muted">${_t('🔒 It stays only on this device and is sent to <b>{0}</b> and nowhere else. Home Base only reads your budget.', esc(pv.host))}</p>`
      : `<label class="field">${_t('CSV file')} <input type="file" name="file" accept=".csv,text/csv"></label>
         <p class="small muted">${_t('🔒 The file is read on this device only. Import a new one any time to update the numbers.')}</p>`}
    <div class="sheet-actions">${has ? `<button class="btn danger" value="forget" formnovalidate>${_t('Remove')}</button>` : ''}<span class="spacer"></span>${has && !on ? `<button class="btn ghost" value="use" formnovalidate>${_t('Use this')}</button>` : `<button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button>`}<button class="btn primary" value="save">${pv.how === 'api' ? _t('Save &amp; connect') : _t('Import')}</button></div>`,
    (f, action) => {
      if (action === 'forget') { ba.forget(k); loadMoney(); toast(_t('{0} removed from this device', pv.name)); return; }
      if (action === 'use') { ba.setProvider(k); loadMoney(); toast(_t('Money now shows {0}', pv.name)); location.hash = '#/money'; return; }
      const form = d0.querySelector('form');
      if (pv.how === 'api') {
        const key = String(f.get('key') || '').trim();
        if (!key) { if (has) { ba.setProvider(k); loadMoney(); location.hash = '#/money'; return; } toast(_t('Paste your key first')); return false; }
        toast(_t('Checking with {0}…', pv.name));
        ba.connect(k, key).then(() => { toast(_t('Connected to {0}', pv.name)); loadMoney(); location.hash = '#/money'; }).catch((e) => { toast(e.message); });
        return;
      }
      const file = form.querySelector('input[type=file]').files[0];
      if (!file) { toast(_t('Pick the CSV file first')); return false; }
      file.text().then((txt) => { try { ba.importCSV(k, txt); toast(_t('Imported {0}', pv.name)); loadMoney(); location.hash = '#/money'; } catch (e) { toast(e.message); } });
    });
}
function rewardSheet(r) {
  const isNew = !r;
  r = r || { title: '', emoji: '🎁', cost: 10 };
  const d0 = sheet(`<h2>${isNew ? _t('New reward') : _t('Edit reward')}</h2><label class="field">${_t('Reward')} <input type="text" name="title" value="${esc(r.title)}" required placeholder="${_t('e.g. Trip to the park')}"></label>
    <div class="grid two"><label class="field">${_t('Emoji')} <input type="text" name="emoji" value="${esc(r.emoji || '🎁')}" maxlength="4"></label><label class="field">${_t('Costs (stars)')} <input type="number" name="cost" min="1" max="999" value="${Number(r.cost) || 1}" required></label></div>
    <div class="field rw-who"><span>${_t('Who can get it?')}</span><div class="rw-pick">${kids().map((k) => { const on = !(r.kids && r.kids.length) || r.kids.includes(k.id); return `<label class="rw-pk" style="--c:${k.color}"><input type="checkbox" name="kids" value="${k.id}" ${on ? 'checked' : ''}><span class="rw-pk-b">${esc(initials(k.name))}</span><span class="rw-pk-n">${esc(k.name)}</span></label>`; }).join('')}</div>
      <button type="button" class="btn small rw-all" data-rw-all>${_t('Everyone')}</button></div>
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${isNew ? _t('Add reward') : _t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { if (!confirm(_t('Delete “{0}”? Stars already spent stay in the history.', r.title))) return false; deleteWithUndo('rewards', r.id); return; }
      store.upsert('rewards', { ...(isNew ? {} : r), title: String(f.get('title')).trim() || _t('Reward'), emoji: String(f.get('emoji') || '🎁'), cost: Math.max(1, Math.min(999, Math.round(Number(f.get('cost')) || 1))), kids: choreview.saveKids(f.getAll('kids').map(String), kids().map((k) => k.id)) });
      toast(isNew ? _t('Reward added') : _t('Reward saved'));
    });
  d0?.querySelector('[data-rw-all]')?.addEventListener('click', () => d0.querySelectorAll('input[name=kids]').forEach((x) => { x.checked = true; }));
}
function redeemSheet(r, k) {
  const have = starsOf(k.id);
  sheet(`<h2>${esc(r.emoji || '🎁')} ${esc(r.title)}</h2>
    <p>${_t('Spend <b>{0}</b> of {1}\'s <b>{2}</b> stars? {3} will have <b>{4}</b> left.', r.cost, esc(k.name), have, esc(k.name), have - r.cost)}</p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Not now')}</button><button class="btn primary" value="save">${_t('Redeem 🎉')}</button></div>`,
    () => {
      if (starsOf(k.id) < r.cost) { toast(_t('{0} needs {1} more stars', k.name, r.cost - starsOf(k.id))); return; }
      store.upsert('starLog', { kidId: k.id, rewardId: r.id, date: today(), stars: -r.cost, note: r.title });
      toast(_t('🎉 {0} got {1}!', k.name, r.title));
    });
}
function memberSheet(m) {
  const isNew = !m;
  const mayPhoto = photos.canManagePhotos(photoViewer());
  let photo = photos.safePhoto(m?.photo), photoBusy = false;
  m = m || { name: '', role: 'kid', color: COLORS[members().length % COLORS.length], emoji: '' };
  const d = sheet(`<h2>${isNew ? _t('Add a person') : _t('Edit') + ' ' + esc(m.name)}</h2>
    <label class="field">${_t('Name')} <input type="text" name="name" value="${esc(m.name)}" required></label>
    ${mayPhoto && photos.photosEnabled(store.doc.family) ? `<div class="member-photo-edit"><span class="avatar" data-photo-preview style="background:${m.color}">${avatarSymbol(m)}</span><label class="field">${_t('Upload picture')}<input type="file" data-person-photo accept="image/jpeg,image/png,image/webp" aria-label="${_t('Upload person picture')}"></label><button type="button" class="btn small" data-photo-remove ${photo ? '' : 'hidden'}>${_t('Remove picture')}</button><p class="small muted">${_t('JPG, PNG or WebP, up to 8 MB. Centered and cropped to a circle. Saved with your family data.')}</p><p class="small" data-photo-status role="status"></p></div>` : `<p class="small muted">${mayPhoto ? _t('Turn on Photo icons in People settings to upload a picture.') : _t('Parents manage photo icons.')}</p>`}
    <div class="grid two"><label class="field">${_t('Role')} <select name="role"><option value="parent" ${m.role === 'parent' ? 'selected' : ''}>${_t('Parent')}</option><option value="kid" ${m.role === 'kid' ? 'selected' : ''}>${_t('Child')}</option></select></label>
    <label class="field">${_t('Emoji (optional)')} <input type="text" name="emoji" value="${esc(m.emoji || '')}" maxlength="4"></label></div>
    <div class="grid two"><label class="field">${_t('Birthday (optional)')} <input type="date" name="birthdate" value="${esc(m.birthdate || '')}" max="${today()}"></label>
    <label class="field">${_t('Or age')} <input type="text" name="age" value="${esc(m.age || '')}" placeholder="${_t('e.g. 3½ or 18 months')}"></label></div>
    <p class="small muted" style="margin:-4px 0 0">${_t('Used by Fun to find places that fit everyone’s ages, and for the birthday countdown on Home.')}</p>
    ${kosher() ? `<label class="item switch-row"><span class="t">${_t('<b>Also count the Hebrew birthday</b>')}</span><input type="checkbox" class="switch" name="hebBday" ${m.hebBday ? 'checked' : ''}></label>` : ''}
    ${m.role === 'kid' || isNew ? `<div class="field"><span>${_t('View style')}</span><div class="seg"><button type="button" data-view="simple" aria-pressed="${m.simpleView}">${_t('Simple')}</button><button type="button" data-view="full" aria-pressed="${!m.simpleView}">${_t('Full')}</button></div><input type="hidden" name="simpleView" value="${m.simpleView ? '1' : ''}"></div>
    <div class="field"><span>${_t('Features this child can use')}</span>
      <label class="check"><input type="checkbox" name="feat-calendar" ${m.features?.calendar !== false ? 'checked' : ''}> ${_t('Calendar')}</label>
      <label class="check"><input type="checkbox" name="feat-chores" ${m.features?.chores !== false ? 'checked' : ''}> ${_t('Chores & Rewards')}</label>
      <label class="check"><input type="checkbox" name="feat-lists" ${m.features?.lists !== false ? 'checked' : ''}> ${_t('Lists')}</label>
      <label class="check"><input type="checkbox" name="feat-meals" ${m.features?.meals !== false ? 'checked' : ''}> ${_t('Meals')}</label>
      <label class="check"><input type="checkbox" name="feat-money" ${m.features?.money ? 'checked' : ''}> ${_t('Money')}</label>
      <label class="check"><input type="checkbox" name="feat-brain" ${m.features?.brain ? 'checked' : ''}> ${_t('Brain Dump')}</label>
    </div>` : ''}
    <div class="field"><span>${_t('Color')}</span><div class="swatches">${COLORS.map((c) => `<button type="button" data-color="${c}" style="background:${c}" aria-label="${_t('Color {0}', c)}" aria-pressed="${c === m.color}"></button>`).join('')}</div><input type="hidden" name="color" value="${m.color}"></div>
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Remove')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action) => {
      if (photoBusy) { toast(_t('Wait for the picture to finish.')); return false; }
      if (action === 'delete') { if (members().filter((x) => x.role === 'parent').length <= 1 && m.role === 'parent') { toast(_t('Keep at least one parent')); return false; } deleteWithUndo('members', m.id); return; }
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
    const status = d.querySelector('[data-photo-status]'); photoBusy = true; status.textContent = _t('Preparing picture…');
    const save = d.querySelector('button[value="save"]'); save.disabled = true;
    try { photo = await photos.preparePhoto(file); paintPhoto(); status.textContent = _t('Picture ready. Tap Save to keep it.'); }
    catch (error) { status.textContent = error.message || _t('This picture could not be opened.'); }
    finally { photoBusy = false; save.disabled = false; e.target.value = ''; }
  });
  d.querySelector('.swatches').addEventListener('click', (e) => {
    const b = e.target.closest('[data-color]'); if (!b) return;
    d.querySelectorAll('[data-color]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    d.querySelector('[name=color]').value = b.dataset.color;
  });
}
const catChips = (cur, act, all = true) => { const cs = categories(); return cs.length ? `<div class="chips" role="group" aria-label="${_t('Category')}">${all ? `<button type="button" class="pill ${!cur ? 'sel' : ''}" data-cat="" ${act}>${_t('All')}</button>` : ''}${cs.map((c) => `<button type="button" class="pill ${cur === c ? 'sel' : ''}" data-cat="${esc(c)}" ${act}>${esc(c)}</button>`).join('')}${all ? `<button type="button" class="pill ${cur === '__none' ? 'sel' : ''}" data-cat="__none" ${act}>${_t('No category')}</button>` : ''}</div>` : ''; };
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
    ${holSlot ? `<div class="grid two" style="gap:10px"><label class="field">${_t('Meal name')} <input type="text" name="label" value="${esc(cur?.label || '')}" placeholder="${_t('e.g. Dinner')}" autocomplete="off"></label><label class="field">${_t('Time')} <input type="time" name="time" value="${esc(cur?.time || '')}"></label></div>` : ''}
    ${showFoods ? `<label class="field">${_t('Foods')} <span class="small muted">${_t('one per line (no recipe needed)')}</span><textarea name="foods" rows="3" placeholder="${_t('Brisket&#10;Potato kugel')}">${esc(foodsOf(cur).join('\n'))}</textarea></label>` : ''}
    <label class="field">${_t('Search recipes')} <input type="search" id="meal-q" placeholder="${_t('Type to filter, or a new meal name')}" autocomplete="off"></label>
    ${catChips('', 'data-pick-cat')}${kindChips('data-pick-kind')}
    <details><summary>${_t('Prep Ahead')}</summary><label class="field">${_t('Prep note')} <input type="text" name="prepText" value="${esc(cur?.prep?.text || '')}"></label><label class="field">${_t('Prep reminder')} <input type="datetime-local" name="prepWhen" value="${cur?.prep ? localDatetime(hh.prepAt(cur)) : ''}"></label></details>
    <div class="grid pick-list" id="meal-list">${ms.map((m) => `<label class="item pick" data-name="${esc(m.name.toLowerCase())}" data-kind="${esc(m.kind || '')}" data-cat="${esc(m.category || '')}"><input type="checkbox" class="tick" name="meal" value="${m.id}" ${chosen.includes(m.id) ? 'checked' : ''}><span class="t"><b>${esc(m.name)}</b><span>${recipeLine(m)}</span></span>${kosher() && m.kind ? `<span class="tag ${m.kind}">${m.kind}</span>` : ''}</label>`).join('') || `<p class="empty">${_t('No recipes yet. Tap “+ New recipe”.')}</p>`}</div>
    <div class="sheet-actions">${cur ? `<button class="btn danger" value="clear" formnovalidate>${holSlot ? _t('Remove meal') : _t('Clear')}</button>` : ''}<button class="btn" value="new" formnovalidate>${_t('+ New recipe')}</button><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
    (f, action, form) => {
      if (action === 'clear') { deleteWithUndo('mealPlan', `${day}|${slot}`, sw.undoLabel(planName(cur) || slotLabel(slot, cur))); return; }
      const ids = f.getAll('meal');
      const extra = { prep: hh.prepFromInput(day, String(f.get('prepText') || ''), String(f.get('prepWhen') || '')) };
      if (f.get('prepText') && !extra.prep) { toast(_t('Choose a date and time for Prep Ahead')); return false; }
      if (extra.prep) enablePush(true);
      if (showFoods) extra.foods = String(f.get('foods') || '').split('\n').map((x) => x.trim()).filter(Boolean).join('\n');
      if (holSlot) { extra.label = String(f.get('label') || '').trim() || cur?.label || _t('Meal'); extra.time = String(f.get('time') || ''); delete extra.text; }
      if (action === 'new') { if (ids.length >= MAX_RECIPES) { toast(_t('Up to {0} recipes per meal', MAX_RECIPES)); return false; } setTimeout(() => recipeSheet(null, { day, slot, name: form.querySelector('#meal-q').value, keep: ids }), 50); return; }
      savePlan(day, slot, ids, extra);
      toast(ids.length || extra.foods ? _t('{0} planned', extra.label || label) : _t('Slot cleared'));
    });
  const q = d.querySelector('#meal-q');
  let cat = ''; let kind = '';
  d.querySelectorAll('[data-pick-kind]').forEach(b => b.addEventListener('click', () => { kind=b.dataset.pickKind; d.querySelectorAll('[data-pick-kind]').forEach(x => x.classList.toggle('sel',x===b)); filter(); }));
  const count = () => {
    const boxes = [...d.querySelectorAll('input[name=meal]')]; const n = boxes.filter((b) => b.checked).length;
    d.querySelector('#pick-count').textContent = _t('{0} of {1} recipes chosen', n, MAX_RECIPES);
    boxes.forEach((b) => { b.disabled = !b.checked && n >= MAX_RECIPES; b.closest('label').classList.toggle('off', b.disabled); });
  };
  const filter = () => { const v = q.value.toLowerCase(); d.querySelectorAll('#meal-list [data-name]').forEach((b) => (b.hidden = (v && !b.dataset.name.includes(v)) || (cat === '__none' ? !!b.dataset.cat : cat && b.dataset.cat !== cat) || (kind && b.dataset.kind !== kind))); };
  d.addEventListener('change', (e) => { if (e.target.name === 'meal') { if (d.querySelectorAll('input[name=meal]:checked').length > MAX_RECIPES) { e.target.checked = false; toast(_t('Up to {0} recipes per meal', MAX_RECIPES)); } count(); } });
  d.querySelectorAll('[data-pick-cat]').forEach((b) => b.addEventListener('click', () => { cat = b.dataset.cat; d.querySelectorAll('[data-pick-cat]').forEach((x) => x.classList.toggle('sel', x === b)); filter(); }));
  q.addEventListener('input', filter);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const vis = [...d.querySelectorAll('#meal-list [data-name]')].filter((b) => !b.hidden); if (vis.length === 1) { const c = vis[0].querySelector('input'); c.checked = !c.checked; count(); } else if (!vis.length) d.querySelector('[value=new]').click(); } });
  count();
}
function recipeSheet(m, plan) {
  const isNew = !m;
  m = m || { name: plan?.name || '', kind: 'meat', ingredients: [], directions: '', category: ui.recipeCat && ui.recipeCat !== '__none' ? ui.recipeCat : '' };
  const cats = categories();
  const d = sheet(`<h2>${isNew ? _t('New recipe') : _t('Edit recipe')}</h2>
    <label class="field">${_t('Meal name')} <input type="text" name="name" value="${esc(m.name)}" required></label>
    <div class="grid ${kosher() ? 'two' : ''}" style="gap:10px"><label class="field" ${kosher() ? '' : 'hidden'}>${_t('Type')} <select name="kind">${['meat', 'dairy', 'pareve'].map((k) => `<option value="${k}" ${m.kind === k ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></label>
    <label class="field">${_t('Category')} <select name="category" data-cat-select><option value="">${_t('No category')}</option>${cats.map((c) => `<option ${m.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new">${_t('+ New category…')}</option></select></label></div>
    <label class="field" data-newcat hidden>${_t('New category name')} <input type="text" name="newcat" placeholder="${_t('e.g. Soups, Salads, Kugels')}" autocomplete="off"></label>
    <label class="field">${_t('Serves')} <span class="small muted">${_t('optional')}</span><input type="number" name="serves" min="1" max="200" inputmode="numeric" value="${esc(m.serves || '')}" placeholder="e.g. 6"></label>
    <label class="field">${_t('Ingredients')} <span class="small muted">${_t('one per line')}</span><textarea name="ing" rows="6">${esc((m.ingredients || []).join('\n'))}</textarea></label>
    <label class="field">${_t('Directions')} <span class="small muted">${_t('one step per line')}</span><textarea name="directions" rows="6" placeholder="${_t('1. Sauté the onions…')}">${esc(m.directions || '')}</textarea></label>
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${plan ? _t('Save & add to meal') : _t('Save')}</button></div>`,
    (f, action) => {
      if (action === 'delete') { if (!confirm(_t('Delete “{0}”?', m.name))) return false; deleteWithUndo('meals', m.id); return; }
      let category = String(f.get('category') || '');
      if (category === '__new') { category = addCategory(f.get('newcat')); if (!category) { toast(_t('Type the new category name')); return false; } }
      const saved = store.upsert('meals', { ...(isNew ? {} : m), name: String(f.get('name')).trim(), kind: kosher() ? String(f.get('kind')) : (m.kind || ''), category,
        serves: Math.max(0, Math.min(200, Math.round(Number(f.get('serves')) || 0))) || '',
        ingredients: String(f.get('ing') || '').split('\n').map((s) => s.trim()).filter(Boolean), directions: String(f.get('directions') || '').replace(/\s+$/, '') });
      if (plan) { const ids = [...(plan.keep || planIds(planFor(plan.day, plan.slot))), saved.id]; savePlan(plan.day, plan.slot, ids); }
      if (isNew) badgeTick('kitchen', saved.id);
      toast(_t('Recipe saved'));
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
    <div class="recipe-facts"><span class="recipe-symbol">${icon('utensils', 52)}</span><div>${m.serves ? `<span>${_t('{0} Serves {1}', icon('users', 20), esc(m.serves))}</span>` : ''}<span>${_t('{0} {1} ingredients', icon('list', 20), ingredients.length)}</span></div></div>
    <h3 class="sub-h">${_t('Ingredients')}</h3><div class="recipe-ingredients">${ingredients.map((raw, i) => { const item = glist.parseIng(raw); const on = has(raw); return `<button type="button" class="recipe-ingredient" data-recipe-ing="${i}" aria-label="${_t('Add {0} to a list', esc(raw))}"><span><b>${esc(item.name)}</b>${item.q != null ? `<small>${esc(glist.amountText([{ q: item.q, u: item.u }]))}</small>` : ''}</span><span class="ingredient-status ${on ? 'on-list' : 'missing'}"><i></i>${on ? _t('On a list') : _t('Missing')}</span>${icon('chevron', 18)}</button>`; }).join('') || `<p class="small muted">${_t('No ingredients saved yet.')}</p>`}</div>
    ${missing.length ? `<button type="button" class="meal-primary" data-recipe-missing>${icon('clipboard', 26)}<span>${_t('Add missing to list')}<small>${_t('Add {0} ingredient{1}', missing.length, missing.length === 1 ? '' : 's')}</small></span></button>` : ingredients.length ? `<p class="recipe-all-on">${_t('All ingredients are on your lists.')}</p>` : ''}
    <button type="submit" class="recipe-edit" value="edit" formnovalidate>${icon('edit', 22)}<span>${_t('Edit recipe')}</span>${icon('chevron', 18)}</button>
    <div class="recipe-directions"><h3 class="sub-h">${_t('Directions')}</h3>${steps.length ? `<ol class="steps">${steps.map((s) => `<li>${esc(s.replace(/^\d+[.)]\s*/, ''))}</li>`).join('')}</ol>` : `<p class="small muted">${_t('No directions yet.')}</p>`}</div>
    <button class="btn ghost" value="cancel" formnovalidate>${_t('Close')}</button></div>`,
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
    for (const m of ms) { const g = m.category || _t('No category'); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(m); }
    const keys = [...groups.keys()].sort((a, b) => (a === _t('No category')) - (b === _t('No category')) || a.localeCompare(b));
    return `${recipeFilterMenu()}<div class="lib-list">${keys.map((g) => `<div class="lib-group"><h4>${esc(g)} <span class="muted">${groups.get(g).length}</span></h4>${groups.get(g).map((m) => `<div class="item lib-item"><button type="button" class="t lib-open" data-open="${m.id}"><b>${esc(m.name)}</b>${recipeMetadata(m,true)}</button><button type="button" class="x" data-edit="${m.id}" aria-label="${_t('Edit {0}', esc(m.name))}">${icon('edit', 18)}</button></div>`).join('')}</div>`).join('') || recipeEmpty()}</div>`;
  };
  const d = sheet(`<h2><span class="h-ic">${icon('book', 20)}</span>${_t('Recipes')}</h2><div id="lib-body">${draw()}</div>
    <details class="cat-manage"><summary>${_t('Manage categories')}</summary>
      <div class="add-row" style="margin-top:8px"><input type="text" id="cat-new" placeholder="${_t('New category (e.g. Soups)')}" autocomplete="off"><button type="button" class="btn" id="cat-add">${_t('Add')}</button></div>
      <div id="cat-list" class="chips" style="margin-top:8px"></div></details>
    <div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>${_t('Close')}</button><button class="btn primary" value="new" formnovalidate>${_t('+ New recipe')}</button></div>`,
    (f, action) => { if (action === 'new') setTimeout(() => recipeSheet(null), 50); });
  const catList = () => { d.querySelector('#cat-list').innerHTML = categories().map((c) => `<span class="pill">${esc(c)} <button type="button" class="x tiny" data-rmcat="${esc(c)}" aria-label="${_t('Remove category {0}', esc(c))}">${icon('x', 14)}</button></span>`).join('') || `<span class="small muted">${_t('No categories yet.')}</span>`; };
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
      if (!confirm(used.length ? _t('Remove “{0}”? {1} recipe{2} will move to No category.', c, used.length, used.length > 1 ? 's' : '') : _t('Remove “{0}”?', c))) return;
      undoable(sw.undoLabel(c), () => {
        for (const m of used) store.upsert('meals', { ...m, category: '' });
        for (const x of store.list('categories').filter((x) => x.name.toLowerCase() === c.toLowerCase())) store.remove('categories', x.id);
      }, () => { if (d.isConnected) redraw(); });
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
  const keys = [...allSlots(), ['holidays', _t('Holiday meals')]];
  sheet(`<h2>${_t('{0} Show which meals?', EYE_ICON)}</h2><p class="small muted" style="margin:-6px 0 0">${_t('Saved on this device only. Hidden meals keep anything already planned.')}</p>
    <div class="grid" style="gap:6px">${keys.map(([k, l]) => `<label class="item switch-row"><span class="t"><b>${esc(l)}</b><span>${k === 'holidays' ? _t('On the holiday’s dates') : CUSTOM_IDS.includes(k) ? _t('Custom · every day') : _t('Every day')}</span></span><input type="checkbox" class="switch" name="show" value="${k}" ${h.has(k) ? '' : 'checked'}></label>`).join('')}</div>
    <p class="small muted">${_t('Add your own meal names in Settings → Meals.')}</p>
    <div class="sheet-actions"><button class="btn ghost" value="all" formnovalidate>${_t('Show all')}</button><span class="spacer"></span><button class="btn primary" value="save">${_t('Done')}</button></div>`,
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
  if (!all.length) { toast(_t('No ingredients to add')); return; }
  let n = 0;
  const d = sheet(`<h2><span class="h-ic">${icon('cart', 20)}</span>${_t('Add to list')}</h2><p class="small muted" style="margin:-6px 0 0">${esc(title)}</p>
    <div class="row wrap" style="gap:8px"><span class="small" style="font-weight:700">${_t('Add to:')}</span><div class="seg to-lists" role="group" aria-label="${_t('Which list')}">${lists.map(([k, l]) => `<button type="button" data-tolist="${k}" aria-pressed="${list === k}">${l}</button>`).join('')}</div></div>
    <label class="item add-all"><input type="checkbox" class="switch" id="add-all" checked><span class="t">${_t('<b>Add all</b>')}<span id="add-all-sub"></span></span></label>
    <div class="grid add-items" style="gap:4px">${groups.map((g) => `${groups.length > 1 || g.title !== title ? `<h4 class="grp">${esc(g.title)}</h4>` : ''}${g.items.map((it) => `<label class="item chk"><input type="checkbox" class="tick" name="ing" value="${esc(it)}" data-src="${esc(g.title)}" data-i="${n++}" checked><span class="t"><b>${esc(it)}</b><span class="on-list" hidden>${_t('already on this list')}</span></span></label>`).join('')}`).join('')}</div>
    <div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save" id="add-go">${_t('Add')}</button></div>`,
    (f) => {
      const pickedBoxes = [...d.querySelectorAll('input[name=ing]')].filter((b) => b.checked);
      const picked = pickedBoxes.map((b) => b.value);
      if (!picked.length) { toast(_t('Nothing selected')); return false; }
      localStorage.setItem('homebase.addTo', list);
      const k = addGrocery(pickedBoxes.map((b) => ({ name: b.value, src: groups.length === 1 && groups[0].title === groups[0].items[0] && groups[0].items.length === 1 ? '' : b.dataset.src })), '', list);
      const ln = clists.listPhrase(list, lrows);
      toast(k ? _t('🛒 Added {0} item{1} to the {2}', k, k > 1 ? 's' : '', ln) : _t('Already on the {0}', ln));
    });
  const master = d.querySelector('#add-all');
  const boxes = () => [...d.querySelectorAll('input[name=ing]')];
  const refresh = () => {
    const open = openOnList(list); const picked = boxes().filter((b) => b.checked).length;
    boxes().forEach((b) => { const el = b.closest('label').querySelector('.on-list'); el.hidden = !open.has(glist.normName(glist.parseIng(b.value).name)); el.textContent = _t('on the list · will be combined'); });
    d.querySelector('#add-all-sub').textContent = master.checked ? _t('All {0} items', boxes().length) : _t('{0} of {1} selected', picked, boxes().length);
    d.querySelector('#add-go').textContent = picked ? _t('Add {0} item{1}', picked, picked > 1 ? 's' : '') : _t('Add');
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
  return `<div class="shop-progress" role="status" aria-live="polite"><span class="shop-ring" style="--p:${pct}" aria-hidden="true"></span><span class="t"><b>${v.allOpened ? _t('All {0} searches opened', v.total) : _t('{0} of {1} searches opened', v.opened, v.total)}</b><small>${v.allOpened ? _t('Start over to open them again') : _t('Next up: {0}', esc(v.next.label))}</small><span class="shop-line" aria-hidden="true"><i style="width:${pct}%"></i></span></span></div>`;
}
function shopActions(v, { name, start, next, restart, stop, attrs = '', tone = '', startHelp = '' }) {
  if (!v.show) return '';
  if (v.shop) return `<div class="shop-actions"><button type="button" class="btn shop-go ${tone}" data-act="${start}" ${attrs}>${_t('Start shopping')}</button><p class="shop-help">${esc(startHelp)}</p></div>`;
  return `<div class="shop-actions">${v.allOpened ? '' : `<button type="button" class="btn shop-go ${tone}" data-act="${next}" ${attrs}>${_t('Open next')}</button>`}
    <div class="shop-two"><button type="button" class="btn" data-act="${restart}" ${attrs}>${_t('{0} Start over', icon('refresh', 18))}</button><button type="button" class="btn" data-act="${stop}" ${attrs}>${_t('{0} Stop', icon('x', 18))}</button></div>
    <p class="shop-help">${_t('Add products and check out on {0}.', esc(name))}</p></div>`;
}
// Walmart rows (Esti, 2026-11-08 11:01 AM): check circle, name, quantity; the only line under the name is a recipe's
// "for: …" (no "opened in Walmart" date, no matched product). sentAt is still stored.
function walmartRow(i) {
  // Check circle · name (+ amount) · quantity · the recipe "for:" line only. Tap the name to edit; swipe left to delete.
  const q = i.qty || 1;
  return `<li class="g-swipe wm-item ${i.done ? 'done' : ''}" data-id="${esc(i.id)}"><button type="button" class="swipe-back" tabindex="-1" aria-label="${_t('Delete {0}', esc(i.name))}">${_t('Delete')}</button><div class="g-row swipe-front ${i.done ? 'done' : ''}"><button type="button" class="g-tick" data-act="toggle-grocery" data-id="${i.id}" role="checkbox" aria-checked="${!!i.done}" aria-label="${esc(i.name)}">${icon('check', 16)}</button>
    <button type="button" class="g-main" data-act="grocery-item" data-id="${i.id}" aria-label="${_t('Edit {0}', esc(i.name))}"><span class="g-name">${esc(i.name)}${i.amounts && i.amounts.length ? ` <span class="amt">${esc(glist.amountText(i.amounts))}</span>` : ''}</span>${glist.sourcesOf(i).length ? `<span class="g-for wm-src">${_t('for: {0}', esc(glist.sourcesText(glist.sourcesOf(i))))}</span>` : ''}</button>
    ${!i.done && backlog.canSchedule(i.list, store.get('lists', i.list)) ? `<button type="button" class="g-sched" data-act="item-schedule" data-id="${i.id}" aria-label="${_t('Schedule {0}', esc(i.name))}" title="${_t('Schedule')}">${icon('calendar', 18)}</button>` : ''}
    ${i.done ? '' : `<span class="qty" role="group" aria-label="${_t('Quantity')}"><button class="x" data-act="wm-qty" data-id="${i.id}" data-v="-1" aria-label="${_t('Fewer')}">−</button><b>${q}</b><button class="x" data-act="wm-qty" data-id="${i.id}" data-v="1" aria-label="${_t('More')}">+</button></span>`}</div></li>`;
}

// ---------------------------------------------------------------- her own food lists (customlists.js)
function storeChoiceRows(rows, selected) {
  return rows.map((s) => `<label class="store-choice"><input type="radio" name="store" value="${esc(s.id)}" ${s.id === selected ? 'checked' : ''}><span class="store-logo store-logo-${esc(s.id)}" aria-hidden="true">${shopstores.storeIcon(s.id)}</span><span>${esc(s.name)}${s.manualSearch ? `<small>${_t('Opens the shop; search each item there')}</small>` : ''}</span></label>`).join('');
}
function storePicker(selected = '') {
  return `<section class="store-integrations"><button type="button" class="store-integrations-toggle" data-integrations aria-expanded="false">${icon('basket', 24)}<span>${_t('Store integrations')}</span>${icon('chevron', 18)}</button>
    <div data-store-options hidden><div class="store-location">${icon('pin', 24)}<div>${_t('<b>Using ZIP from Settings</b>')}<p class="small muted" data-store-location>${_t('We’ll use your saved ZIP code to suggest supported stores.')}</p></div></div>
    <div data-store-choices>${_t('<b>Supported stores</b>')}<p class="small muted">${_t('Choose a store to use with this list.')}</p><div class="store-choice-list" role="group" aria-label="${_t('Supported stores')}">${storeChoiceRows(shopstores.STORES, selected)}</div></div>
    <label class="store-choice store-none"><input type="radio" name="store" value="" ${!shopstores.storeOf(selected) ? 'checked' : ''}><span>${_t('No integration')}</span></label>
    <p class="small muted">${_t('Opens each item in a separate tab at the selected store. Store sites handle product selection and checkout.')}</p></div></section>`;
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
  note.textContent = zip ? _t('Finding stores within 15 miles of {0} from Settings…', zip) : _t('Add your ZIP code in Settings to find nearby stores. Supported stores are shown below.');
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
    dialog.querySelector('[data-store-choices]').innerHTML = `${nearby.length ? `${_t('<b>Nearby supported stores</b>')}<p class="small muted">${_t('Choose a store to use with this list.')}</p><div class="store-choice-list" role="group" aria-label="${_t('Nearby supported stores')}">${storeChoiceRows(nearby, selected)}</div>` : ''}${local.length ? `<b class="store-group-title">${_t('Other nearby stores')}</b><div class="store-choice-list" role="list" aria-label="${_t('Other nearby stores')}">${local.map((s) => `<div class="store-choice store-local" role="listitem"><span class="store-logo" aria-hidden="true">${icon('basket', 26)}</span><span>${esc(s.name)}<small>${_t('{0} miles · Shopping integration unavailable', s.mi.toFixed(1))}</small></span></div>`).join('')}</div>` : ''}<b class="store-group-title">${nearby.length ? _t('Other supported stores') : _t('Supported stores')}</b><div class="store-choice-list" role="group" aria-label="${_t('Other supported stores')}">${storeChoiceRows(other, selected)}</div>`;
    note.textContent = nearby.length || local.length ? _t('Near {0} · within 15 miles. Store locations from OpenStreetMap; check pickup or delivery on the store’s website.', geo.label || zip) : _t('No stores found within 15 miles of {0}. Supported stores are listed below.', zip);
  } catch { if (dialog.isConnected) note.textContent = _t('Couldn’t check stores near {0}. Supported stores are shown below; try reopening Integrations later.', zip); }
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
  if (!clists.canAddList(rows)) { toast(_t('You can have up to {0} of your own lists', clists.MAX_CUSTOM_LISTS)); return; }
  const dialog = sheet(`<h2><span class="h-ic">${icon('utensils', 20)}</span>${_t('New list')}</h2>
    <p class="small muted" style="margin:-6px 0 0">${_t('A food list that works like Grocery: add from meals and recipes, usuals, aisles. Everyone in the family sees it. You can have {0}.', clists.MAX_CUSTOM_LISTS)}</p>
    <label class="field">${_t('Name')} <input type="text" name="name" maxlength="${clists.NAME_MAX}" placeholder="${_t('e.g. Shabbos, Sushi orders')}" autocomplete="off" enterkeyhint="done" required></label>
    ${storePicker()}
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Make list')}</button></div>`,
    (f) => {
      const r = clists.makeList(f.get('name'), store.list('lists'), uid());
      if (r.error) { toast(r.error); return false; }
      store.upsert('lists', shopstores.withStore(r.list, f.get('store')));
      ui.listTab = r.list.id; ui.listOpen = true; localStorage.setItem('homebase.listTab', r.list.id);
      if (route() !== 'lists') location.hash = '#/lists'; else rerender();
      toast(_t('Made “{0}”', r.list.name));
      setTimeout(() => document.getElementById(`g-new-${r.list.id}`)?.focus(), 80);
    });
  wireStorePicker(dialog);
}
function listMenuSheet(id) {
  // Board 22 "Edit list": Cancel / Save on top, List name, Store integrations (open), and delete at the bottom.
  const l = store.get('lists', id); if (!l || l.deleted) return;
  const count = store.list('grocery').filter((g) => g.list === id).length;
  const dialog = sheet(`<label class="field">${_t('List name')} <input type="text" name="name" value="${esc(l.name)}" maxlength="${clists.NAME_MAX}" autocomplete="off" enterkeyhint="done" required></label>
    ${storePicker(l.store)}
    <button class="link-danger" value="delete" formnovalidate>${_t('Delete this list')}</button>`,
    (f, action) => {
      if (action === 'delete') {
        if (!confirm(_t('Delete “{0}”{1}?', l.name, count ? ' ' + _t('and its {0} item{1}', count, count > 1 ? 's' : '') : ''))) return false;
        const plan = clists.deletePlan(id, store.list('grocery'), store.list('usuals'));
        undoable(sw.undoLabel(l.name), () => {
          for (const g of plan.items) store.remove('grocery', g);
          for (const u of plan.usuals) store.remove('usuals', u);
          store.remove('lists', id);
        }, () => { ui.listTab = id; localStorage.setItem('homebase.listTab', id); });
        if (localStorage.getItem('homebase.addTo') === id) localStorage.setItem('homebase.addTo', 'grocery');
        ui.listTab = 'grocery'; ui.listOpen = false; localStorage.setItem('homebase.listTab', 'grocery'); rerender(); return;
      }
      const r = clists.renameList(l, f.get('name'), store.list('lists'));
      if (r.error) { toast(r.error); return false; }
      const next = shopstores.withStore(r.list, f.get('store'));
      if (next.name !== l.name || next.store !== l.store) { store.upsert('lists', next); toast(_t('List saved')); }
    }, _t('Edit list'));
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
  return sit.buildSnapshot({ lang: cleanLang(store.doc.family?.lang), familyName: store.doc.family?.name || '', kids: kids(), steps: sitSteps(), info: sitInfo(), expiresAt, nowMs: Date.now() });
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
  if (!r.ok) { toast(r.offline ? _t('No internet, try again in a moment') : _t('Couldn’t make the link, try again')); return null; }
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
    if (owner) return tRow(f ? `${f.t} ${f.ap}` : _t('Anytime'), 'var(--brand)', esc(s.text), `data-act="sit-step" data-id="${esc(s.id)}" aria-label="${_t('Edit {0}', esc(s.text))}"`);
    return `<div class="x-row">${owner ? '' : `<button type="button" class="x-check" data-sitck aria-pressed="false" aria-label="${esc(s.text)}">${icon('check', 14)}</button>`}<span class="x-main"><span class="x-t">${f ? `${esc(f.t)} ${f.ap} · ` : ''}${s.emoji ? esc(s.emoji) + ' ' : ''}${esc(s.text)}</span></span>${f ? '' : `<span class="x-end x-muted">${_t('Anytime')}</span>`}${owner ? `<button type="button" class="ch-edit" data-act="sit-step" data-id="${esc(s.id)}" aria-label="${_t('Edit')}">${icon('edit', 16)}</button>` : ''}</div>`; };
  return [...timed, ...anytime].map(row).join('') || `<p class="x-empty">${owner ? _t('Add what happens tonight: dinner, bath, bottle, bed.') : _t('Nothing planned.')}</p>`;
}
function sitContactsCard(info, owner) {
  const addr = String(info.address || '').trim();
  const rows = sit.emergencyList(info).map((c) => `<div class="x-row"><span class="x-main"><span class="x-t">${esc(c.label)}</span><span class="x-s">${esc(c.phone)}${c.sub ? ' · ' + esc(c.sub) : ''}</span></span><a class="x-tel ${c.kind === 'sos' ? 'sos' : ''}" href="${esc(sit.telHref(c.phone))}">${_t('Call')}</a>${c.kind === 'family' ? `<a class="x-tel" href="${esc(sit.smsHref(c.phone))}">${_t('Text')}</a>` : ''}</div>`).join('');
  const addrRow = `<div class="x-row"><span class="x-main"><span class="x-s">${_t('Home address')}</span>${addr ? `<span class="x-t x-addr">${esc(addr)}</span>` : `<span class="x-t" style="color:var(--muted)">${owner ? _t('Add your street address ({0})', esc(sit.ADDRESS_HINT)) : _t('Ask the family')}</span>`}</span>${addr ? `<a class="x-tel" href="${esc(fun.mapsUrl({ name: addr, address: addr }, APPLE))}" target="_blank" rel="noopener">${_t('Map')}</a>` : owner ? `<button type="button" class="x-link" data-act="sit-info">${_t('Add')}</button>` : ''}</div>`;
  return xCard(_t('Address & Emergency Contacts'), addrRow + rows + (owner && !(info.contacts || []).length ? `<p class="x-empty">${_t('Add Esti, Shmuli and a backup neighbor so the sitter can call or text.')}</p>` : ''), { right: owner ? `<button type="button" class="x-link small" data-act="sit-info">${_t('Edit')}</button>` : '' });
}
function sitHouseCard(info, owner) {
  const rows = sit.houseRows(info);
  if (!rows.length && !owner) return '';
  return xCard(_t('House Info'), rows.map(([k, v]) => `<div class="x-row"><span class="x-main"><span class="x-s">${esc(k)}</span><span class="x-t" style="font-weight:600;white-space:pre-wrap">${esc(v)}</span></span></div>`).join('') || `<p class="x-empty">${_t('Add Wi-Fi, the door code, allergies, kosher kitchen rules and notes about the kids.')}</p>`,
    { right: owner ? `<button type="button" class="x-link small" data-act="sit-info">${_t('Edit')}</button>` : '' });
}
function viewSitter() {
  for (const l of sitLinks()) if (l.expiresAt <= Date.now()) sitOff(l);
  const info = sitInfo(); const links = sitLinks().filter((l) => l.expiresAt > Date.now());
  const len = ui.sitLen || 'tonight'; const l = links[0];
  const steps = sitSteps(); const bed = sit.splitSteps(steps).timed.find((s) => /bed|lights|sleep/i.test(s.text));
  const hero = `<section class="card sitter-duration"><h2>${_t('{0} Sharing duration', icon('calendar', 22))}</h2><small class="muted">${_t('Babysitter Briefing · {0}', l ? _t('Ready') : _t('Not shared yet'))}</small>${l ? `<p>${_t('Turns off {0}', esc(sit.fmtUntil(l.expiresAt)))}</p><div class="sitter-link-actions"><button type="button" class="x-link" data-act="sit-send" data-id="${esc(l.id)}">${_t('Copy sitter link →')}</button><button type="button" class="x-link" data-act="sit-preview" data-id="${esc(l.id)}">${_t('Preview view')}</button><button type="button" class="x-link" data-act="sit-off" data-id="${esc(l.id)}">${_t('Turn off now')}</button></div>` : `<div class="sitter-lengths" role="group" aria-label="${_t('How long')}">${sit.LENGTHS.map(([k, n]) => `<button type="button" data-act="sit-len" data-v="${k}" aria-pressed="${len === k}"><span class="length-radio" aria-hidden="true"></span>${n}</button>`).join('')}</div>`}</section>`;
  const sched = xCard(_t('Tonight’s guide'), sitScheduleRows(steps, true) + `<div class="row" style="gap:14px;flex-wrap:wrap"><button type="button" class="x-link x-more" data-act="sit-step">${_t('+ Add a step')}</button><button type="button" class="x-link x-more" data-act="sit-fill">${_t('+ From bedtime routines')}</button></div>`,
    { right: bed ? xBadge(_t('Bedtime {0}', choreview.fmtTime(bed.time).t), 'rose') : '' });
  return `<div class="x-wrap sitter-layout">${hero}${sched}<div class="sitter-info-grid">${sitContactsCard(info, true)}${sitHouseCard(info, true)}</div>${l ? '' : `<button type="button" class="btn primary page-action" data-act="sit-make">${_t('Make sitter guide')}</button>`}
    <p class="small muted" style="margin:4px 2px 0">${_t('🔒 The babysitter sees only this page, nothing else in Home Base. Changes here update the link.')}</p></div>`;
}
function sitStepSheet(s) {
  const isNew = !s; s = s || { kind: 'step', time: '', emoji: '', text: '' };
  sheet(`<h2>${isNew ? _t('Add a step') : _t('Edit step')}</h2>
    <label class="field">${_t('What')} <input type="text" name="text" value="${esc(s.text)}" required placeholder="${_t('e.g. Yossi bottle, 6 oz')}"></label>
    <div class="grid two"><label class="field">${_t('Time (optional)')} <input type="time" name="time" value="${esc(sit.cleanTime(s.time))}"></label><label class="field">${_t('Emoji (optional)')} <input type="text" name="emoji" value="${esc(s.emoji)}" maxlength="4" placeholder="🍼"></label></div>
    <p class="small muted" style="margin:-6px 0 0">${_t('No time = it goes under “Anytime tonight”.')}</p>
    <div class="sheet-actions">${!isNew ? `<button class="btn danger" value="delete" formnovalidate>${_t('Delete')}</button>` : ''}<span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
  (f, action) => {
    if (action === 'delete') deleteWithUndo('sitter', s.id);
    else store.upsert('sitter', { ...s, text: String(f.get('text')).trim(), time: sit.cleanTime(f.get('time')), emoji: String(f.get('emoji') || '').trim() });
    sitChanged();
  });
}
function sitInfoSheet() {
  const i = sitInfo(); const cs = [...(i.contacts || []), { label: '', phone: '' }, { label: '', phone: '' }].slice(0, Math.max(4, (i.contacts || []).length + 1));
  const parents = store.list('members').filter((m) => m.role !== 'kid' && !m.kid);
  if (!i.contacts?.length) parents.slice(0, 2).forEach((m, n) => { cs[n] = { label: m.name, phone: '' }; });
  sheet(`<h2>${_t('For the babysitter')}</h2>
    <label class="field">${_t('Home address')} <input type="text" name="address" value="${esc(i.address)}" placeholder="${_t('Street, {0}', esc(sit.ADDRESS_HINT))}" autocomplete="street-address"></label>
    <div class="field"><span>${_t('Family and backups (Call / Text)')}</span>${cs.map((c, n) => `<div class="row" style="gap:6px;margin-top:6px"><input type="text" name="cl${n}" value="${esc(c.label)}" placeholder="${['Esti', 'Shmuli', _t('Neighbor'), _t('Grandma')][n] || _t('Who')}" style="max-width:130px" aria-label="${_t('Who')}"><input type="tel" name="cp${n}" value="${esc(c.phone)}" placeholder="${_t('Phone')}" aria-label="${_t('Phone')}"></div>`).join('')}</div>
    <div class="grid two"><label class="field">${_t('Hatzalah')} <input type="tel" name="hatzalah" value="${esc(i.hatzalah == null ? sit.HATZALAH_CLEVELAND : i.hatzalah)}"></label><label class="field">${_t('Emergency number')} <input type="tel" name="emergency" value="${esc(i.emergency || '911')}"></label></div>
    <div class="grid two"><label class="field">${_t('Poison Control')} <input type="tel" name="poison" value="${esc(i.poison == null ? sit.POISON_CONTROL : i.poison)}"></label><label class="field">${_t('Door / alarm code')} <input type="text" name="doorCode" value="${esc(i.doorCode || '')}" autocomplete="off"></label></div>
    <div class="grid two"><label class="field">${_t('Pediatrician')} <input type="text" name="pedi" value="${esc(i.pedi || '')}" placeholder="${_t('Dr. name')}"></label><label class="field">${_t('Pediatrician phone')} <input type="tel" name="pediPhone" value="${esc(i.pediPhone || '')}"></label></div>
    <label class="field">${_t('Wi-Fi')} <input type="text" name="wifi" value="${esc(i.wifi)}" placeholder="${_t('Network · password')}"></label>
    <label class="field">${_t('Allergies and health')} <textarea name="allergies" rows="2" placeholder="${_t('e.g. Yossi: peanuts, EpiPen in the diaper bag')}">${esc(i.allergies)}</textarea></label>
    <label class="field">${_t('Kosher kitchen')} <textarea name="kitchen" rows="2" placeholder="${_t('e.g. Dairy cups on the left, meat dishes on the right; snacks in the pareve drawer')}">${esc(i.kitchen || '')}</textarea></label>
    <label class="field">${_t('House rules')} <textarea name="rules" rows="2" placeholder="${_t('e.g. No screens after 6:30')}">${esc(i.rules)}</textarea></label>
    <label class="field">${_t('Kids notes')} <textarea name="notes" rows="2" placeholder="${_t('e.g. Miri calms down with her pink bunny')}">${esc(i.notes)}</textarea></label>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button><button class="btn primary" value="save">${_t('Save')}</button></div>`,
  (f) => {
    const g = (k) => String(f.get(k) || '').trim();
    const contacts = cs.map((_, n) => ({ label: g('cl' + n), phone: g('cp' + n) })).filter((c) => c.phone);
    store.upsert('sitter', { ...i, contacts, emergency: g('emergency') || '911', hatzalah: g('hatzalah'), poison: g('poison'), pedi: g('pedi'), pediPhone: g('pediPhone'), doorCode: g('doorCode'), kitchen: g('kitchen'), allergies: g('allergies'), rules: g('rules'), wifi: g('wifi'), address: g('address'), notes: g('notes') });
    sitChanged();
  });
}

async function sitShare(l) {
  const url = sitUrl(l);
  const text = _t('Here\'s tonight\'s page for the kids (bedtime, numbers, everything). It turns off {0}.', sit.fmtUntil(l.expiresAt));
  if (navigator.share) { try { await navigator.share({ title: _t('Babysitter page'), text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast(_t('Link copied. Paste it to the babysitter.')); } catch { prompt(_t('Copy this link for the babysitter:'), url); }
}
// The babysitter's view: opened from the link, no setup, no passcode.
async function renderSitterView() {
  const app = document.getElementById('app');
  const lk = sit.parseLink(location.hash);
  const ended = (msg) => { app.innerHTML = `<div class="sit-view"><div class="card" style="text-align:center;padding:40px 20px"><div style="font-size:56px">🌙</div><h2>${esc(msg)}</h2><p class="muted">${_t('Ask the family for a new link if you need one.')}</p></div></div>`; };
  if (!lk) return ended(_t('This link isn’t complete'));
  let snap = null;
  try { const a = new CloudAdapter(lk.id, sit.fromUrlKey(lk.key)); const r = await a.fetchRemote(); if (r.exists) snap = r.doc; } catch { return ended(_t('Couldn’t open the page. Check the internet and try again.')); }
  if (snap && cleanLang(snap.lang) !== LANG && viewLang(cleanLang(snap.lang))) { location.reload(); return; }
  if (!snap || sit.isExpired(snap, Date.now())) return ended(_t('This babysitter page has ended'));
  const kidsLine = snap.kids.map((k) => k.name).join(` ${_t('and')} `);
  app.innerHTML = `<div class="sit-view"><header class="topbar"><h1>${kidsLine ? _t('Babysitting {0}', esc(kidsLine)) : _t('Babysitter page')}<span class="sub">${_t('{0} · until {1}', esc(snap.familyName), esc(sit.fmtUntil(snap.expiresAt)))}</span></h1></header>
    <main id="main"><div class="x-wrap">${sitContactsCard(snap.info, false)}${xCard(_t('Tonight’s Schedule'), sitScheduleRows(snap.steps, false))}${sitHouseCard(snap.info, false)}</div></main></div>`;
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
  sync: _t('Brain Dump works once family sync is on. Turn it on in Settings, then come back.'),
  unclear: _t('I didn’t catch that. Hold the microphone and try again, or type it.'),
  'too long': _t('That was a lot at once. Try it in two shorter parts.'),
  credits: _t('Brain Dump is out of AI credits right now. Nothing was added.'),
  busy: _t('Brain Dump is busy. Give it a moment and try again.'),
  offline: _t('I couldn’t reach Brain Dump. Check the internet and try again.'),
  nomic: _t('I couldn’t find a microphone on this device. You can type instead.'),
};
const bdLoadTurns = () => { try { const v = JSON.parse(localStorage.getItem(BD_CHAT_KEY)); return Array.isArray(v) ? v.slice(-40) : []; } catch { return []; } };
const BD = { turns: bdLoadTurns(), draft: (() => { try { return localStorage.getItem(BD_DRAFT_KEY) || ''; } catch { return ''; } })(), phase: 'idle', err: '', micHelp: false, review: null, rec: null, stream: null, chunks: [], t0: 0, hold: null, armed: false, locked: false, drop: false, wake: null, timer: 0, reqNo: 0, wantStop: false };
const bdSaveTurns = () => { try { localStorage.setItem(BD_CHAT_KEY, JSON.stringify(BD.turns.slice(-40))); } catch {} };
const bdSetDraft = (v) => { BD.draft = v; try { localStorage.setItem(BD_DRAFT_KEY, v); } catch {} };
const bdConsent = () => { try { return !!localStorage.getItem(BD_CONSENT_KEY); } catch { return false; } };
const bdLists = () => clists.foodLists(store.list('lists'));
const bdListName = (id) => listName((bdLists().find(([k]) => k === id) || ['', _t('Grocery')])[1]);
const bdDay = (d) => fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' });
const bdTime = (a) => (a.start ? clock(fmtTime(a.start)) + (a.end ? ' – ' + clock(fmtTime(a.end)) : '') : _t('All day'));
const bdWho = (ids) => ids.map((id) => (id === 'family' ? _t('Everyone') : member(id)?.name)).filter(Boolean).join(', ');
const bdRemind = (m) => (!m ? '' : m % 1440 === 0 ? _t('{0} day{1} before', m / 1440, m === 1440 ? '' : 's') : m % 60 === 0 ? _t('{0} hour{1} before', m / 60, m === 60 ? '' : 's') : _t('{0} minutes before', m));
// Who is using this device: a child when Simple view is set to that child here; otherwise the signed-in parent.
function bdViewer() {
  const sv = simpleWho(); const m = sv && sv !== 'family' ? member(sv) : null;
  if (m && m.role === 'kid') return { id: m.id, name: m.name, role: 'child' };
  const p = me(); return { id: p?.id || '', name: p?.name || '', role: 'parent' };
}
const bdMayUse = () => { const v = bdViewer(); return v.role !== 'child' || access.canUse(member(v.id), 'brain'); };
const bdFind = (kind, id) => { if (id && (kind === 'chore' || kind === 'routine')) return store.get('chores', id) || store.get('routines', id) || null; const r = (asst.KIND_COLLECTION[kind] && id ? store.get(asst.KIND_COLLECTION[kind], id) : null) || null; return r && kind === 'meal' ? { ...r, title: planName(r) } : r; };
function bdContext() {
  const now = new Date(); const custom = clists.customLists(store.list('lists')); const t = today();
  return asst.buildContext(store.doc, {
    today: t, now: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, weekday: now.toLocaleDateString('en-US', { weekday: 'long' }),
    viewer: bdViewer(), templates:tpl.allTemplates(store.doc.templates), slots: allSlots().map(([k, l]) => [k, l]), planName, stars: starsOf, choreDone: (id) => { const c = store.get('chores', id); return c ? choreFullyDone(c, t) : false; },
    lists: bdLists().map(([id, name]) => ({ id, name: String(name).slice(0, 40), store: shopstores.storeOf(custom.find((l) => l.id === id)?.store)?.name || '' })),
    history: BD.turns.filter((x) => x.text).map((x) => ({ role: x.role, text: x.role === 'assistant' ? [x.text, x.question, x.saved && x.saved.length ? _t('(Saved: {0})', x.saved.map((s) => s.note).join('; ')) : ''].filter(Boolean).join(' ') : x.text })),
    pending: BD.review ? asst.pendingText(BD.review.actions) : '',
  });
}
const bdCleanCtx = () => ({ templates:tpl.allTemplates(store.doc.templates), today: today(), memberIds: members().map((m) => m.id), kidIds: kids().map((k) => k.id), listIds: bdLists().map(([k]) => k), slotKeys: allSlots().map(([k]) => k), find: bdFind, openNames: (list) => new Set(store.list('grocery').filter((g) => !g.done && onList(g, list)).map((g) => asst.norm(g.name))), stars: starsOf, viewer: bdViewer() });
// One review row in words: [what, details].
function bdLines(a) {
  const kidName = (id) => member(id)?.name || _t('a child');
  if (a.op === 'share') return [_t('Share the babysitter guide'), _t('Makes a link the sitter can open')];
  if (a.op === 'redeem') return [a.title, _t('{0} spends {1} star{2}', kidName(a.kid), a.stars, a.stars === 1 ? '' : 's')];
  if (a.op === 'delete') return [a.title, _t('Remove from {0}', asst.KIND_LABEL[a.kind])];
  if (a.op === 'update') {
    const p = a.patch; const bits = [];
    if (p.done) bits.push(a.kind === 'leftover' ? _t('Mark as used') : a.kind === 'place' ? _t('Mark as visited') : _t('Mark as done'));
    if (p.title) bits.push(_t('Rename to “{0}”', p.title));
    if (p.date) bits.push(_t('Move to {0}', bdDay(p.date)));
    if (p.start) bits.push(_t('at {0}', bdTime(p)));
    if (p.slot) bits.push(_t('to {0}', slotLabel(p.slot)));
    if(p.location)bits.push(p.location);if(p.notes)bits.push(p.notes);if(p.quantity)bits.push(p.quantity);if(p.prep)bits.push(_t('Prep Ahead') + ' '+p.prep.date+' '+p.prep.time);
    if (p.remind) bits.push(_t('Remind {0}', bdRemind(p.remind)));
    if (p.stars) bits.push(_t('{0} star{1}', p.stars, p.stars === 1 ? '' : 's'));
    if (p.who) bits.push(_t('For {0}', bdWho([].concat(p.who))));
    if (p.kidTo) bits.push(_t('For {0}', kidName(p.kidTo)));
    return [a.title, bits.join(' · ')];
  }
  if (a.kind === 'template') return [a.title,_t('Independent list copy · Original stays unchanged')];
  if (a.kind === 'shopping') return [a.item, a.already ? _t('Already on the list') : _t('{0} list', bdListName(a.list))];
  if (a.kind === 'event') return [a.title, `${bdDay(a.date)} · ${bdTime(a)}${a.who.length ? ' · ' + bdWho(a.who) : ''}${a.location ? ' · '+a.location:''}${a.remind ? ' ' + _t('· Reminder') + ' ' + bdRemind(a.remind) : ''}`];
  if (a.kind === 'todo') return [a.title, `${a.due ? _t('Chore ·') + ' ' + bdDay(a.due) : _t('Backlog · no date')}${a.who ? ' · ' + bdWho([a.who]) : ''}`];
  if (a.kind === 'meal') return [a.title, `${slotLabel(a.slot)} · ${a.date ? bdDay(a.date) : _t('Unscheduled meals · No day chosen')}${a.prep?' ' + _t('· Prep Ahead') + ' '+a.prep.date+' '+a.prep.time:''}`];
  if (a.kind === 'inventory') return [a.title, `Inventory${a.quantity ? ' · ' + a.quantity : ''}${a.note ? ' · ' + a.note : ''}`];
  if (a.kind === 'recipe') return [a.title, _t('New recipe · {0} ingredient{1}{2}', a.ingredients.length, a.ingredients.length === 1 ? '' : 's', a.directions ? ' ' + _t('· with directions') : '')];
  if (a.kind === 'coupon') return [a.title, `Coupon${a.store ? ' · ' + a.store : ''}${a.expires ? ' ' + _t('· expires') + ' ' + bdDay(a.expires) : ''}${a.code ? ' · ' + a.code : ''}`];
  if (a.kind === 'chore' || a.kind === 'routine') return [a.title, _t('{0} · {1} · {2} star{3}{4}', kidName(a.kid), a.days.length ? a.days.map((d) => DOW[d]).join(', ') : _t('Every day'), a.stars, a.stars === 1 ? '' : 's', a.steps.length ? ' ' + _t('for each chore: {0}', a.steps.join(', ')) : '')];
  if (a.kind === 'reward') return [a.title, _t('Costs {0} star{1}', a.stars, a.stars === 1 ? '' : 's')];
  if (a.kind === 'stars') return [a.title, _t('{0} bonus star{1} for {2}', a.stars, a.stars === 1 ? '' : 's', kidName(a.kid))];
  if (a.kind === 'leftover') return [a.title, _t('Made {0}', bdDay(a.date))];
  if (a.kind === 'person') return [a.title, a.role === 'kid' ? _t('New child') : _t('New parent')];
  return [a.title, a.start ? clock(fmtTime(a.start)) : _t('Anytime tonight')];
}
// The question each risky change asks on its own, naming the item.
function bdConfirmText(a) {
  if (a.op === 'share') return _t('Share the babysitter guide now? This makes a link that anyone who has it can open.');
  if (a.op === 'redeem') return _t('Spend {0} of {1}’s stars on “{2}”?', a.stars, member(a.kid)?.name || _t('this child'), a.title);
  if (a.kind === 'person') return _t('Remove {0} from the family? Their chores and stars stay in the history.', a.title);
  return _t('Delete “{0}” from {1}?', a.title, asst.KIND_LABEL[a.kind]);
}
// Saves one ticked row with the same store calls the rest of Home Base uses. Returns what Undo removes.
function bdApply(a) {
  const t = today();
  if (a.op === 'share') { (async () => { const l = sitLinks().find((x) => x.expiresAt > Date.now()) || (await sitCreate(ui.sitLen || 'tonight')); if (l) sitShare(l); else toast(_t('The guide couldn’t be shared. Try from the Babysitter page.')); })(); return []; }
  if (a.op === 'redeem') { const s = store.upsert('starLog', { kidId: a.kid, rewardId: a.id, date: t, stars: -a.stars, note: a.title }); return [['starLog', s.id]]; }
  const isRoutine = (a.kind === 'chore' || a.kind === 'routine') && !!store.get('routines', a.id);
  const coll = isRoutine ? 'routines' : a.kind === 'routine' ? 'chores' : asst.KIND_COLLECTION[a.kind];
  if (a.op === 'delete') {
    if (isRoutine) { removeRoutine(a.id, false); return []; }
    if (coll === 'chores') { const rid = store.get('chores', a.id)?.routineId; store.remove('chores', a.id); dropEmptyRoutine(rid); return []; }
    if (a.kind === 'person') { const m = member(a.id); if (m && m.role === 'parent' && members().filter((x) => x.role === 'parent').length <= 1) { toast(_t('Keep at least one parent')); return []; } }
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
    } else if (a.kind === 'shopping') { store.upsert('grocery', { ...r, ...(p.title ? { name: p.title } : {}), ...(p.done ? { done: true } : {}) }); if (p.done && !r.done) badgeTick('list', r.id); }
    else if (a.kind === 'inventory') store.upsert('inventory', { ...r, ...(p.title ? { name: p.title } : {}), ...(p.quantity ? { quantity: p.quantity } : {}), ...(p.notes ? { note: p.notes } : {}) });
    else if (a.kind === 'meal') {
      const day = p.date || r.date; const slot = p.slot || r.slot;
      const incoming = { ...r, slot, ...(p.prep ? {prep:hh.prepFromInput(day,p.prep.text,`${p.prep.date}T${p.prep.time}`)}:{}), ...(p.title ? { foods: p.title, text: '', mealIds: [], mealId: '' } : {}) };
      if (day && (day !== r.date || slot !== r.slot)) { store.upsert('mealPlan', combineMealPlans(planFor(day, slot), incoming, day, slot)); store.remove('mealPlan', r.id); }
      else store.upsert('mealPlan', incoming);
    } else if (a.kind === 'chore' || a.kind === 'routine') {
      const its = isRoutine ? rout.choresOf(store.list('chores'), r.id) : [r];
      if (p.title) store.upsert(coll, { ...r, title: p.title });
      if (p.stars) for (const c of its) store.upsert('chores', { ...store.get('chores', c.id), stars: p.stars });
      if (p.kidTo) assignTo(r.id, p.kidTo);
      const person = bdViewer().role === 'child' ? bdViewer().id : '';
      if (p.done) for (const { id } of its) {
        const c = store.get('chores', id); if (isRoutine && (!choreOnDay(c, t) || (person && !choreview.hasAssignee(c, person)))) continue;
        if (!(person ? choreDone(id, t, person) : choreFullyDone(c, t))) markChoreDone(c, t, person);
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
  if (a.kind === 'event') { const ev = store.upsert('events', { title: a.title, location:a.location || '', notes:a.notes || '', date: a.date, start: a.allDay ? '' : a.start, end: bphoto.eventEnd(a) ?? bd.endOf(a.start), allDay: !!a.allDay, who: a.who, recur: { freq: 'none', days: [] }, remind: a.remind || 0 }); badgeTick('planner', ev.id); return [['events', ev.id]]; }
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
  if (a.kind === 'recipe') { const m = store.upsert('meals', { name: a.title, kind: a.meal || '', ingredients: a.ingredients, directions: a.directions || '', category: a.category || '', serves: a.serves || '', source: a.source || '' }); badgeTick('kitchen', m.id); return [['meals', m.id]]; }
  if (a.kind === 'coupon') { const c = store.upsert('coupons', { title: a.title, store: a.store || '', expires: a.expires || '', code: a.code || '', notes: a.notes || '', addedOn: t }); return [['coupons', c.id]]; }
  if (a.kind === 'chore' || a.kind === 'routine') {
    const base = { createdOn: t, emoji: '', time: '', kidId: a.kid, kidIds: [a.kid], completionMode: 'each', freq: a.days.length ? 'weekly' : 'daily', days: a.days, monthDay: null };
    if (!a.steps.length) return [['chores', store.upsert('chores', { ...base, title: a.title, stars: a.stars }).id]];
    const r = store.upsert('routines', { ...base, title: a.title });
    return [['routines', r.id], ...a.steps.map((s, i) => ['chores', store.upsert('chores', { ...base, title: s, stars: a.stars, routineId: r.id, routineOrder: i }).id])];
  }
  if (a.kind === 'reward') { const r = store.upsert('rewards', { title: a.title, emoji: '🎁', cost: a.stars, kids: [] }); return [['rewards', r.id]]; }
  if (a.kind === 'stars') { const s = store.upsert('starLog', { kidId: a.kid, date: t, stars: a.stars, note: a.title }); return [['starLog', s.id]]; }
  if (a.kind === 'leftover') { const l = store.upsert('leftovers', { name: a.title, made: a.date, useBy: x15.defaultUseBy(a.title, a.date), done: false }); return [['leftovers', l.id]]; }
  if (a.kind === 'person') { const m = store.upsert('members', { name: a.title, role: a.role, emoji: '', age: '', birthdate: '', color: COLORS[members().length % COLORS.length] }); return [['members', m.id]]; }
  if (a.kind === 'sitter_step') { const s = store.upsert('sitter', { kind: 'step', text: a.title, time: sit.cleanTime(a.start), emoji: '' }); sitChanged(); return [['sitter', s.id]]; }
  return [];
}
function bdReviewHtml() {
  const acts = BD.review.actions; const n = asst.selected(acts).length;
  return `<section class="bd-review" aria-label="${_t('Review before saving')}"><h2>${_t('Review before saving')}</h2><p class="bd-review-sub">${_t('Untick anything you don’t want.')}</p>
    <ul class="bd-rows">${acts.map((a, i) => { const [main, sub] = bdLines(a); const risky = asst.needsConfirm(a);
      return `<li><label class="bd-row${a.already ? ' already' : ''}${risky ? ' risky' : ''}"><input type="checkbox" data-bd-tick="${i}" ${a.on && !a.already ? 'checked' : ''} ${a.already ? 'disabled' : ''} aria-label="${esc(`${asst.KIND_LABEL[a.kind]}: ${main}`)}"><span class="bd-row-ic" aria-hidden="true">${icon(a.op === 'delete' ? 'trash' : BD_IC[a.kind], 20)}</span><span class="bd-row-t"><small>${esc(a.op === 'delete' ? _t('Delete') : a.op === 'update' ? _t('Change') : asst.KIND_LABEL[a.kind])}</small><b>${esc(main)}</b><span>${esc(sub)}</span></span></label></li>`; }).join('')}</ul>
    <div class="bd-review-act"><button type="button" class="btn bd-save" data-bd="save" ${n ? '' : 'disabled'}>${icon('check', 20)} <span data-bd-savelabel>${esc(asst.saveLabel(n))}</span></button><button type="button" class="btn ghost" data-bd="review-close">${_t('Not now')}</button></div></section>`;
}
function bdMicHelpHtml() {
  const ua = navigator.userAgent; const ios = /iPhone|iPad|iPod/.test(ua); const android = /Android/.test(ua);
  const how = ios ? _t('On iPhone or iPad: open the Settings app, tap Safari (or your browser), tap Microphone, and choose Allow. Then come back and reload this page.')
    : android ? _t('On Android: tap the lock or settings icon next to the web address, tap Permissions, then Microphone, and choose Allow. Then reload this page.')
      : _t('On a computer: click the lock or settings icon next to the web address, find Microphone, and choose Allow. Then reload this page.');
  return `<div class="bd-help" role="alert">${_t('<b>Home Base can’t use the microphone yet</b>')}<p>${how}</p><p>${_t('You can always type instead.')}</p><button type="button" class="bd-link" data-bd="help-close">${_t('Got it')}</button></div>`;
}
function viewBrain() {
  if (!bdMayUse()) return `<div class="x-wrap bd-page"><section class="card bd-note"><h2>${_t('Brain Dump is off for you')}</h2><p>${_t('Ask a parent to turn it on in Settings.')}</p></section></div>`;
  if (session?.mode !== 'cloud' || !session.vaultId) return `<div class="x-wrap bd-page"><section class="card bd-note"><h2>${_t('Turn on family sync first')}</h2><p>${esc(BD_ERR.sync)}</p><a class="btn" href="#/settings">${_t('Open Settings')}</a></section></div>`;
  if (!bdConsent()) return `<div class="x-wrap bd-page"><section class="card bd-consent"><h2>${_t('Before you start')}</h2>
    <p>${_t('Brain Dump uses AI to understand you. When you talk or type, Home Base sends:')}</p>
    <ul><li>${_t('your recording, your typed words or a picture you choose to add, and')}</li><li>${_t('the family information needed to answer: your calendar, lists, to-dos, chores, stars, meals, leftovers, holidays, saved places, people, the babysitter guide and your budget amounts.')}</li></ul>
    <p>${_t('It goes to <b>OpenAI’s AI models</b>, through Lovable’s AI service, only to turn what you say into answers and suggestions. Home Base does not keep a copy on its server, and the conversation is saved only on this device.')}</p>
    <p>${_t('<b>Never sent:</b> your family passcode, your budget connection token, or any sharing links.')}</p>
    <p>${_t('You can withdraw this any time in Settings.')} <a href="/privacy" target="_blank" rel="noopener">${_t('Read the privacy policy')}</a></p>
    <div class="bd-consent-act"><button type="button" class="btn bd-agree" data-bd="agree">${_t('Agree and continue')}</button><a class="btn ghost" href="#/home">${_t('Not now')}</a></div></section></div>`;
  const child = bdViewer().role === 'child';
  const turns = BD.turns.map((x, i) => x.role === 'user'
    ? `<div class="bd-turn me"><p>${x.voice ? _t('{0} Voice message', icon('mic', 16)) : `${x.photo ? icon('camera', 16) + ' ' : ''}${esc(x.text)}`}</p></div>`
    : `<div class="bd-turn"><span class="bd-avatar" aria-hidden="true">${icon('home', 18)}</span><div class="bd-bubble"><p>${esc(x.text)}</p>${x.question ? `<p class="bd-q">${esc(x.question)}</p>` : ''}
        ${x.skipped && x.skipped.length ? `<div class="bd-skipped">${_t('<b>Not added</b>')}<ul>${x.skipped.map((s) => `<li><b>${esc(s.name)}</b> ${esc(s.reason)}</li>`).join('')}</ul></div>` : ''}
        ${x.suggestions && x.suggestions.length ? `<div class="bd-suggestions">${_t('<b>Online ideas</b>{0}', x.suggestions.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener"><b>${esc(s.name)}</b>${s.reason ? `<small>${esc(s.reason)}</small>` : ''}</a>`).join(''))}</div>` : ''}
        ${x.saved && x.saved.length ? `<ul class="bd-added${x.undone ? ' undone' : ''}">${x.saved.map((s) => `<li><span aria-hidden="true">${icon(BD_IC[s.kind] || 'check', 16)}</span>${esc(s.text)}</li>`).join('')}</ul>${x.undo && x.undo.length && !x.undone ? `<button type="button" class="bd-link" data-bd="undo" data-i="${i}">${_t('Undo what was added')}</button>` : x.undone ? `<small class="muted">${_t('Undone.')}</small>` : ''}` : ''}
        ${x.closing && BD.review && i === BD.turns.length - 1 ? `<p class="bd-closing">${esc(x.closing)}</p>` : ''}</div></div>`).join('');
  const empty = `<div class="bd-empty"><span class="bd-empty-ic" aria-hidden="true">${icon('mic', 30)}</span><h2>${child ? _t('Ask about your chores and stars') : _t('Tell me what’s on your mind')}</h2><p>${child ? _t('Hold the microphone and talk, or type below.') : _t('Groceries, appointments, dinners, chores, things to do. Say it all at once, or ask a question. Nothing is saved until you review it.')}</p></div>`;
  const rec = BD.phase === 'recording';
  const bar = rec
    ? `<div class="bd-recbar${BD.armed ? ' armed' : ''}" role="status"><span class="bd-dot" aria-hidden="true"></span><span class="bd-count">${esc(asst.counter((Date.now() - BD.t0) / 1000))}</span>
        ${BD.locked ? `<button type="button" class="bd-link" data-bd="rec-cancel">${_t('Cancel')}</button>` : `<span class="bd-slide">${_t('{0} Slide to Cancel', icon('chevron-left', 16))}</span>`}
        <button type="button" class="bd-mic live" data-bd-mic aria-label="${BD.locked ? _t('Send recording') : _t('Release to send')}">${icon(BD.locked ? 'send' : 'mic', 26)}</button></div>`
    : `<form class="bd-composer" data-bd-form><label class="sr" for="bd-text">${_t('Type to Brain Dump')}</label><textarea id="bd-text" name="dump" rows="1" placeholder="${_t('Type')}" enterkeyhint="send" ${BD.phase === 'thinking' ? 'disabled' : ''}>${esc(BD.draft)}</textarea>
        ${child ? '' : `<button type="button" class="bd-sendbtn bd-cam" data-bd="photo" aria-label="${_t('Add a picture')}" ${BD.phase === 'thinking' ? 'disabled' : ''}>${icon('camera', 22)}</button>`}
        <button type="submit" class="bd-sendbtn" aria-label="${_t('Send')}" ${BD.phase === 'thinking' ? 'disabled' : ''}>${icon('send', 22)}</button>
        <button type="button" class="bd-mic" data-bd-mic aria-label="${_t('Hold to talk')}" ${BD.phase === 'thinking' ? 'disabled' : ''}>${icon('mic', 26)}</button></form>`;
  return `<div class="x-wrap bd-page" data-phase="${BD.phase}"><div class="bd-thread" aria-live="polite">${turns || empty}
      ${BD.phase === 'thinking' ? '<div class="bd-turn"><span class="bd-avatar" aria-hidden="true">' + icon('home', 18) + `</span><div class="bd-bubble"><div class="bd-think" role="status" aria-label="${_t('Working on it')}"><span></span><span></span><span></span></div></div></div>` : ''}
      ${BD.review ? bdReviewHtml() : ''}
      ${BD.err ? `<p class="bd-err" role="alert">${esc(BD.err)}</p>` : ''}${BD.micHelp ? bdMicHelpHtml() : ''}</div>
    <div class="bd-dock">${bar}<div class="bd-dock-foot">${rec ? `<span>${_t('Up to 5 minutes. Release to send.')}</span>` : `<span>${_t('Hold the microphone to talk, up to 5 minutes.')}</span>${BD.turns.length ? `<button type="button" class="bd-link" data-bd="clear">${_t('Clear conversation')}</button>` : ''}`}</div></div></div>`;
}
const bdPaint = () => { if (route() === 'brain') { rerender(); const th = app.querySelector('.bd-thread'); if (th) window.scrollTo(0, document.body.scrollHeight); } };
const bdFail = (code) => { BD.phase = 'idle'; BD.err = BD_ERR[code] || _t('Something went wrong on my side. Nothing was added. Please try again.'); bdPaint(); };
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
    const [main, sub] = bdLines(a); const ids = a.op === 'delete' ? undoable(sw.undoLabel(a.title || _t('item')), () => bdApply(a)) : bdApply(a);
    undo.push(...ids); if (a.kind === 'event' && (a.remind || a.patch?.remind)) remind = true;
    saved.push({ kind: a.kind, text: `${main} · ${sub}`, note: `${a.op} ${a.kind} "${main}"${ids[0] ? ` id ${ids[0][1]}` : a.id ? ` id ${a.id}` : ''}${a.date ? ' ' + _t('on {0}', a.date) : ''}${a.start ? ' ' + _t('at {0}', a.start) : ''}` });
  }
  BD.review = null;
  BD.turns.push({ role: 'assistant', text: saved.length ? _t('Saved {0} {1}.', saved.length, saved.length === 1 ? _t('thing') : _t('things')) : _t('Okay, nothing was saved.'), saved, undo });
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
  const d = bdPhotoPopup(`<h2>${_t('Add a picture')}</h2>
    <div class="bd-photo-choices"><button type="button" class="btn bd-photo-choice" data-bd-photo-source="bd-camera">${_t('{0} Take picture', icon('camera', 22))}</button><button type="button" class="btn bd-photo-choice" data-bd-photo-source="bd-photo">${_t('Choose picture')}</button></div>
    <input type="file" id="bd-camera" accept="image/*" capture="environment" hidden><input type="file" id="bd-photo" accept="image/*" hidden>
    <div class="sheet-actions"><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button></div>`, () => {});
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
  const d = bdPhotoPopup(`<h2>${_t('What is this picture for?')}</h2>
    <img class="bd-photo-preview" src="${url}" alt="${_t('The picture you chose')}">
    <div class="bd-photo-choices">${bphoto.PURPOSES.map((p) => `<button class="btn bd-photo-choice" value="${p.key}"><b>${esc(p.label)}</b><small>${esc(p.hint)}</small></button>`).join('')}</div>
    <p class="small muted" style="margin:0">${_t('The picture is sent to OpenAI’s AI models, through Lovable’s AI service, only to read it. Home Base does not keep the picture. You review everything before it is saved.')}</p>
    <div class="sheet-actions"><span class="spacer"></span><button class="btn ghost" value="cancel" formnovalidate>${_t('Cancel')}</button></div>`,
    (f, action) => {
      if (!bphoto.purposeOf(action)) return;
      const typed = String(BD.draft || '').trim().slice(0, 8000);
      bphoto.prepareScan(file).then((image) => { if (typed) bdSetDraft(''); bdAsk({ image, purpose: action, text: bphoto.askText(action, typed) }); }).catch((e) => toast(e.message || _t('That picture could not be used.')));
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
  else if (k === 'review-close') { BD.review = null; BD.turns.push({ role: 'assistant', text: _t('Okay, nothing was saved.') }); bdSaveTurns(); bdPaint(); }
  else if (k === 'rec-cancel') bdRecStop(true);
  else if (k === 'help-close') { BD.micHelp = false; bdPaint(); }
  else if (k === 'clear') {
    const { turns, review } = BD; BD.turns = []; BD.review = null; BD.err = ''; bdSaveTurns(); bdPaint();
    if (turns.length) { undoStack.push({ kind: 'batch', changes: [], label: _t('Conversation cleared'), onUndo: () => { BD.turns = [...turns, ...BD.turns]; BD.review ||= review; bdSaveTurns(); bdPaint(); } }); showUndoBar(); }
  }
  else if (k === 'undo') { const x = BD.turns[Number(b.dataset.i)]; if (x && x.undo) { for (const [c, id] of x.undo) store.remove(c, id); x.undone = true; bdSaveTurns(); bdPaint(); } }
  else if (k === 'withdraw') { if (!confirm(_t('Withdraw your permission for Brain Dump? The conversation saved on this device is deleted, and nothing more is sent until you agree again.'))) return; try { localStorage.removeItem(BD_CONSENT_KEY); localStorage.removeItem(BD_CHAT_KEY); localStorage.removeItem(BD_DRAFT_KEY); } catch {} BD.turns = []; BD.review = null; bdSetDraft(''); toast(_t('Permission withdrawn')); rerender(); }
});
// Leaving the page never keeps the microphone on.
window.addEventListener('hashchange', () => { if (BD.phase === 'recording' && route() !== 'brain') bdRecStop(true); });

// ---------------------------------------------------------------- closed-app reminders (web push)
// Turns notifications on for this device; an event always saves whether or not this succeeds.
async function enablePush(quiet) {
  const r = await push.enable(session, swReg); ui.pushOn=r==='on';
  const msg = { on: _t('Reminders will arrive on this device, even when Home Base is closed'), denied: _t('Notifications are off for this site, so reminders show only inside Home Base'), homescreen: _t('On iPhone, add Home Base to your Home Screen to get reminders'), unsupported: _t('This browser can’t show notifications; reminders show inside Home Base'), failed: session?.mode === 'cloud' ? _t('Notifications couldn’t be turned on right now') : _t('Reminders with the app closed need family sync') }[r];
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
    const rows = asst.reminderRows(x15.dueReminders(occ, now - 20 * 60e3, now + 35 * 864e5), (r) => `${fmtDate(r.on, { weekday: 'short', month: 'short', day: 'numeric' })}${r.start ? ` ${_t('at')} ` + clock(fmtTime(r.start)) : ''}`);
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
  'new-routine': () => routineSheet(null),
  'edit-routine': (el) => { const r = store.get('routines', el.dataset.id); if (r) routineSheet(r); },
  'chore-open': (el) => { const o = (ui.routineShut ||= new Set()); o.has(el.dataset.id) ? o.delete(el.dataset.id) : o.add(el.dataset.id); rerender(); },
  'todo-schedule': (el) => scheduleSheet('todos', store.get('todos', el.dataset.id)),
  'item-schedule': (el) => scheduleSheet('grocery', store.get('grocery', el.dataset.id)),
  'edit-chore': (el) => choreSheet(store.get('chores', el.dataset.id)),
  'toggle-chore': (el) => {
    const { id, day } = el.dataset; const personId = el.dataset.person || '';
    if (el.dataset.from === 'home') { (ui.hcPinned ||= new Set()).add(id); ui.hcPop = choreDone(id, day, personId) ? null : { id, at: Date.now() }; }
    const c = store.get('chores', id); const done = choreDone(id, day, personId);
    if (done) unmarkChore(done);
    else { const n = markChoreDone(c, day, personId); if (n) toast(_t('⭐ +{0} for {1}!', n, member(personId || c.kidId)?.name || '')); }
  },
  // Ticks the whole routine for its person, or takes the ticks back when it was all done.
  'routine-all': (el) => {
    const { id, day, key } = el.dataset; const b = choreBlocks(allChoreRows(day)).find((x) => x.key === key); if (!b) return;
    if (el.dataset.from === 'home') (ui.hcPinned ||= new Set()).add(id);
    if (b.done) { for (const r of b.rows) { const s = choreDone(r.c.id, day, r.personId); if (s) unmarkChore(s); } return; }
    let n = 0; for (const r of b.rows) if (!r.done) n += markChoreDone(r.c, day, r.personId);
    if (n) toast(_t('⭐ +{0} for {1}!', n, b.k.name));
  },
  'banner-close': (el) => { ui.banners = (ui.banners || []).filter((b) => b.tag !== el.dataset.tag); rerender(); },
  'notify-ask': () => enablePush(false),
  'notify-test': () => notify(_t('Home Base'), _t('Reminders are working on this device.'), 'test-' + Date.now()),
  'can-make': () => canMakeSheet(),
  'new-leftover': () => leftoverSheet(null),
  'edit-leftover': (el) => { const l = store.get('leftovers', el.dataset.id); if (l) leftoverSheet(l); },
  'leftover-done': (el) => { const l = store.get('leftovers', el.dataset.id); if (l) { store.upsert('leftovers', { ...l, done: true, usedOn: today() }); toast(_t('Marked as used')); } },
  'usual-add': (el) => { const u = store.get('usuals', el.dataset.id); if (!u) return; const n = addGrocery([u.name], '', u.list || 'grocery'); toast(n ? _t('Added {0}', u.name) : _t('Already on the list')); },
  'grocery-aisle': (el) => { const g = store.get('grocery', el.dataset.id); if (g) aisleSheet(g); },
  'grocery-item': (el) => { const g = store.get('grocery', el.dataset.id); if (g) groceryItemSheet(g); },
  organize: (el) => { organizeList(el.dataset.scope || 'grocery:grocery'); },
  'kid-exit': () => { ui.kidMode = null; ui.kidSkip = new Set(); location.hash = '#/home'; },
  'kid-skip': (el) => { const c = store.get('chores', el.dataset.id); if (c) (ui.kidSkip ||= new Set()).add(`${c.id}|${el.dataset.person || ''}`); rerender(); },
  'kid-did': (el) => {
    const t = today(); const id = el.dataset.id; const personId = el.dataset.person || ui.kidMode || ''; const c = store.get('chores', id); if (!c) return;
    ui.kidSkip?.delete(`${id}|${personId}`);
    if (!choreDone(id, t, personId)) { const n = markChoreDone(c, t, personId); if (n) toast(`⭐ +${n}!`); } else rerender();
  },
  'sit-len': (el) => { ui.sitLen = el.dataset.v; rerender(); },
  'sit-make': async (el) => { el.disabled = true; const l = await sitCreate(ui.sitLen || 'tonight'); if (l) { toast(_t('Link made')); sitShare(l); } else el.disabled = false; },
  'sit-send': (el) => { const l = store.get('sitter', el.dataset.id); if (l) sitShare(l); },
  'sit-preview': (el) => { const l = store.get('sitter', el.dataset.id); if (l) window.open(sitUrl(l), '_blank'); },
  'sit-off': async (el) => { const l = store.get('sitter', el.dataset.id); if (!l) return; el.disabled = true; await sitOff(l); toast(_t('Link turned off')); },
  'sit-step': (el) => sitStepSheet(el.dataset.id ? store.get('sitter', el.dataset.id) : null),
  'sit-info': () => sitInfoSheet(),
  'sit-fill': () => {
    const have = new Set(sitSteps().map((s) => s.text)); let n = 0;
    const rows = kids().flatMap((k) => choreBlocks(choresFor(k.id, today()).map((c) => ({ c, k, personId: k.id, done: false }))).map((b) => ({ c: b.c, kidName: k.name })));
    for (const s of sit.fromRoutines(rows)) if (!have.has(s.text)) { store.upsert('sitter', { kind: 'step', ...s }); n++; }
    toast(n ? _t('Added {0} from tonight\'s routines', n) : _t('No evening routines with a time yet')); sitChanged();
  },
  'brain-dump': () => { location.hash = '#/brain'; },
  'chore-kid': (el) => { ui.choreKid = el.dataset.v || ''; rerender(); },
  'task-section': (el) => { ui.taskSection = el.dataset.v; rerender(); if (el.classList.contains('section-link')) window.scrollTo(0, 0); },
  'badge-open': (el) => badgeSheet(el.dataset.id, el.dataset.who),
  'badge-give': (el) => { if (badgeParent()) giveBadgeSheet(el.dataset.who || '', el.dataset.id || ''); },
  'badge-new': () => { if (badgeParent()) customBadgeSheet(null); },
  'badge-pop-close': () => { $('#badge-pop')?.remove(); },
  'badge-pop-open': (el) => { $('#badge-pop')?.remove(); ui.taskSection = 'badges'; ui.choreKid = el.dataset.who === badges.FAMILY_ID ? '' : el.dataset.who; if (location.hash === '#/chores') rerender(); else location.hash = '#/chores'; },
  'chore-filter-open': () => { ui.choreFiltersOpen = !ui.choreFiltersOpen; rerender(); },
  'chore-show-completed': (el) => { ui.choreShowCompleted = el.checked; rerender(); },
  'task-view': (el) => { ui.taskView = el.dataset.v; rerender(); },
  'chore-period': (el) => { ui.chorePeriod = el.dataset.v === 'week' ? 'week' : 'day'; rerender(); },
  'chore-move': (el) => { const n = Number(el.dataset.v) || 0; if (ui.chorePeriod === 'week') ui.choreWeek = addDays(ui.choreWeek || startOfWeek(today()), n * 7); else ui.choreDay = addDays(ui.choreDay || today(), n); rerender(); },
  'chore-today': () => { ui.choreDay = today(); ui.choreWeek = startOfWeek(today()); rerender(); },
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
  'fun-surprise': () => { const l = (ui.funList || []).filter((p) => p.id !== ui.funSurprise); if (!l.length) { toast(_t('No places to pick from yet')); return; } ui.funSurprise = l[Math.floor(Math.random() * l.length)].id; rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  'fun-saved': () => { const s = funState(); ui.funOpen = null; s.view = s.view === 'saved' ? 'all' : 'saved'; rerender(); },
  'fun-clear': () => { ui.funOpen = null; Object.assign(funState(), fun.funClear(funState())); saveFun(); rerender(); },
  'fun-r': (el) => { const s = funState(); s.r = Number(el.dataset.v); s.shown = 30; saveFun(); rerender(); },
  'fun-more': () => { const s = funState(); s.shown = (s.shown || 30) + 30; rerender(); },
  'fun-retry': () => { ui.funRes = null; rerender(); },
  'fun-loc': () => {
    const s = funState();
    if (s.useLoc) { s.useLoc = false; saveFun(); rerender(); return; }
    if (!navigator.geolocation) { toast(_t('Location isn’t available on this device')); return; }
    toast(_t('Finding you…'));
    navigator.geolocation.getCurrentPosition((pos) => { ui.funLoc = { lat: Math.round(pos.coords.latitude * 1000) / 1000, lon: Math.round(pos.coords.longitude * 1000) / 1000 }; s.useLoc = true; saveFun(); rerender(); },
      () => { toast(_t('Couldn’t get your location — using the zip code')); s.useLoc = false; saveFun(); rerender(); }, { maximumAge: 600000, timeout: 10000 });
  },
  'fun-fav': (el) => { const p = funPlaceById(el.dataset.id); if (!p) return; const sv = funSavedOf(p); store.upsert('funSaved', { ...(sv || {}), id: 'fun:' + p.id, place: funPlain(p), fav: !(sv && sv.fav) }); toast(sv && sv.fav ? _t('Removed from saved') : _t('♥ Saved')); },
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
  'hol-add-meal': (el) => { const { id, day } = el.dataset; const n = hol.nextMealNo(store.list('mealPlan'), id, day); if (n < 0) { toast(_t('Up to {0} meals a day', hol.MAX_HOLIDAY_MEALS)); return; } mealPickSheet(day, hol.holSlot(id, n)); },
  'new-reward': () => rewardSheet(null),
  'del-reward': (el) => { if (confirm(_t('Delete this reward?'))) deleteWithUndo('rewards', el.dataset.id); },
  'edit-reward': (el) => { const r = store.get('rewards', el.dataset.id); if (r) rewardSheet(r); },
  redeem: (el) => {
    const r = store.get('rewards', el.dataset.id); const k = member(el.dataset.kid);
    if (!r || !k) return;
    const have = starsOf(k.id);
    if (have < r.cost) { toast(_t('{0} has {1} star{2} — needs {3} more for {4}', k.name, have, have === 1 ? '' : 's', r.cost - have, r.title)); return; }
    redeemSheet(r, k);
  },
  'undo-redeem': (el) => { const e = store.get('starLog', el.dataset.id); if (!e) return; if (!confirm(_t('Undo “{0}”? The {1} stars go back.', e.note || _t('Reward'), -e.stars))) return; store.remove('starLog', e.id); toast(_t('Stars given back')); },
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
    if (!ui.newList && !clists.canAddList(store.list('lists'))) { toast(_t('You can have up to {0} of your own lists', clists.MAX_CUSTOM_LISTS)); return; }
    ui.newList = !ui.newList; ui.newListStore = ''; ui.newListPicker = false; rerender(); if (ui.newList) document.getElementById('nl-name')?.focus();
  },
  'new-store-list': () => {
    if (!clists.canAddList(store.list('lists'))) { toast(_t('You can have up to {0} of your own lists. Open one to choose its store.', clists.MAX_CUSTOM_LISTS)); ui.listOpen = false; rerender(); return; }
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
  'toggle-grocery': (el) => { const g = store.get('grocery', el.dataset.id); store.upsert('grocery', { ...g, done: !g.done }); badgeTick('list', g.id, !g.done); },
  'del-grocery': (el) => deleteWithUndo('grocery', el.dataset.id),
  'clear-grocery': (el) => { const l = el.dataset.list || 'grocery'; const gone = store.list('grocery').filter((x) => x.done && onList(x, l)); undoable(gone.length === 1 ? sw.undoLabel(gone[0].name) : _t('Deleted {0} items', gone.length), () => { for (const g of gone) store.remove('grocery', g.id); }); },
  'wm-qty': (el) => { const g = store.get('grocery', el.dataset.id); if (!g) return; store.upsert('grocery', { ...g, qty: Math.max(1, Math.min(99, (g.qty || 1) + Number(el.dataset.v))) }); },
  'todo-who': (el) => { const key = el.dataset.list || 'main'; const d = todoDraft(key === 'main' ? '' : key); personPicker(d.who, (id) => { d.who = id; rerender(); }); },
  'todo-due': (el) => { try { el.showPicker(); } catch {} },
  'todo-due-clear': (el) => { const key = el.dataset.list || 'main'; todoDraft(key === 'main' ? '' : key).due = ''; rerender(); },
  'todo-edit': (el) => { const t = store.get('todos', el.dataset.id); if (t) todoSheet(t); },
  'toggle-todo': (el) => completeTodo(store.get('todos', el.dataset.id)),
  'del-todo': (el) => deleteWithUndo('todos', el.dataset.id),
  'cal-filter-open': () => { ui.calFiltersOpen = !ui.calFiltersOpen; rerender(); },
  'cal-type': (el) => { const k = el.dataset.v; if (ui.calTypes.has(k)) ui.calTypes.delete(k); else ui.calTypes.add(k); rerender(); },
  'cal-day-open': (el) => calendarDaySheet(el.dataset.day),
  'cal-view': (el) => { ui.calView = el.dataset.v; rerender(); },
  'cal-pick': (el) => { ui.calDate = el.dataset.day; rerender(); },
  'home-who': (el) => { ui.homeWho = el.dataset.v; rerender(); },
  'home-shortcut': (el) => { const k = el.dataset.v; if (k === 'grocery') { openListPage('grocery'); return; } if (k === 'rewards' || k === 'badges') ui.taskSection = k; else if (k === 'chores') ui.taskSection = 'tasks'; location.hash = el.getAttribute('href'); },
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
    if (!groups.length) { toast(_t('No planned meals with ingredients this week')); return; }
    addToListSheet(_t('Week of {0}', fmtDate(ui.mealWeek, { month: 'short', day: 'numeric' })), groups);
  },
  'meal-view': () => mealViewSheet(),
  'meal-more': () => { ui.mealMore = !ui.mealMore; rerender(); },
  'quick-add': () => { ui.quickAdd = !ui.quickAdd; rerender(); },
  'qa-brain': () => { ui.quickAdd = false; location.hash = '#/brain'; },
  'qa-go': (el) => quickAddGo(el.dataset.k),
  'nav-pill': (el) => {
    const k = el.dataset.v; const on = navBar().includes(k); const res = toggleNav(navBar(), k, !on);
    if (res.refused) { toast(NAV_HINT); return; }
    if (res.moved) toast(_t('{0} moved to More', routeInfo(res.moved)[2]));
    localStorage.setItem(NAV_KEY, JSON.stringify(res.bar)); rerender();
  },
  'recipe-kind': el => { ui.recipeKind = el.dataset.kind; const body = el.closest('dialog')?.querySelector('#lib-body'); if (body) { el.closest('dialog').close(); librarySheet(); } else rerender(); },
  'kosher-tile': () => { ui.recipeKind = ''; const on = !kosher(); store.setFamily({ kosher: on }); ui.jewish.clear(); ui.holYear = null; toast(on ? _t('Kosher / Jewish features on') : _t('Kosher / Jewish features off')); rerender(); },
  'settings-home': () => { ui.settingsSection = ''; if (route() === 'settings') rerender(); else location.hash = '#/settings'; },
  'settings-section': (el) => { ui.settingsSection = el.dataset.v; rerender(); window.scrollTo(0, 0); },
  'set-scroll': (el) => { ui.settingsSection = el.dataset.v === 'set-people' ? 'people' : 'family'; rerender(); document.getElementById(el.dataset.v)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  'nav-locked': () => toast(NAV_HINT),
  'nav-reset': () => { localStorage.removeItem(NAV_KEY); rerender(); toast(_t('Menu Bar reset')); },
  more: () => { location.hash = route() === 'more' ? '#/home' : '#/more'; },
  'home-more': () => { const on = localStorage.getItem(HOME_MORE_KEY) === '1'; try { localStorage.setItem(HOME_MORE_KEY, on ? '0' : '1'); } catch {} rerender(); },
  'simple-on': () => { setSimple(session?.parentId && member(session.parentId) ? session.parentId : 'family'); rerender(); window.scrollTo(0, 0); },
  'simple-off': () => { setSimple(''); rerender(); window.scrollTo(0, 0); },
  'simple-who': (el) => { setSimple(el.dataset.v || 'family'); rerender(); },
  'more-close': (el) => { ui.moreOpen = false; if (el.tagName === 'A') { location.hash = el.getAttribute('href'); } rerender(); },
  'money-tab': (el) => { ui.moneyTab = el.dataset.v; rerender(); },
  'money-refresh': () => loadMoney(true),
  'budget-app': (el) => { const k = el.dataset.k; if (k === 'ynab') { ui.settingsSection = 'connections'; if (route() !== 'settings') location.hash = '#/settings'; else rerender(); ba.setProvider(ynab.getToken() ? 'ynab' : ''); if (ynab.getToken()) { ynab.setMode('live'); loadMoney(); toast(_t('Money now shows YNAB')); } document.getElementById('ynab')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; } budgetAppSheet(k); },
  'go-budget-apps': () => { ui.settingsSection = 'connections'; if (route() === 'settings') rerender(); else location.hash = '#/settings'; },
  'new-member': () => memberSheet(null),
  'edit-member': (el) => memberSheet(member(el.dataset.id)),
  'ynab-forget': () => { ynab.setToken(''); ynab.setMode('demo'); loadMoney(); rerender(); toast(_t('Token removed from this device')); },
  'ynab-budgets': async (el) => {
    el.disabled = true; el.textContent = _t('Loading budgets…');
    try {
      const bs = await ynab.listBudgets();
      const cur = ynab.getBudgetId();
      $('#ynab-budgets').innerHTML = bs.map((b) => `<button class="btn small ${cur === b.id ? 'primary' : ''}" data-act="ynab-pick" data-id="${b.id}" data-name="${esc(b.name)}">${esc(b.name)}</button>`).join('');
    } catch (e) { toast(e.message); el.disabled = false; el.textContent = _t('Choose which budget…'); }
  },
  'ynab-pick': (el) => { ynab.setBudgetId(el.dataset.id); localStorage.setItem('homebase.ynab.budget.name', el.dataset.name); ynab.setMode('live'); loadMoney(); toast(_t('Using') + ' ' + el.dataset.name); location.hash = '#/money'; },
  export: () => {
    const blob = new Blob([JSON.stringify(store.doc, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `home-base-backup-${today()}.json`; a.click();
  },
  'rm-sample': () => { if (!confirm(_t('Remove the sample events, chores and rewards? Your own items stay.'))) return; const gone = ['events', 'chores', 'routines', 'rewards', 'todos'].flatMap((c) => store.list(c).filter((x) => x.sample).map((x) => [c, x.id])); undoable(_t('Removed {0} sample items', gone.length), () => { for (const [c, id] of gone) store.remove(c, id); }); },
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
  const d = sheet(`<div class="zm-head"><button type="button" class="x zm-nav" data-zm="-1" aria-label="${_t('Previous day')}">${icon('chevron-left', 22)}</button>
      <div class="zm-title"><h2 id="zm-h" tabindex="-1">${_t('Zmanim')}</h2><span class="small muted" id="zm-sub"></span></div>
      <button type="button" class="x zm-nav" data-zm="1" aria-label="${_t('Next day')}">${icon('chevron', 22)}</button>
      <button class="x zm-close" value="cancel" formnovalidate aria-label="${_t('Close')}">${icon('x', 20)}</button></div>
    <div id="zm-body" aria-live="polite"><p class="muted">${_t('Loading zmanim…')}</p></div>
    <p class="small muted zm-foot" id="zm-loc"></p>`, () => false);
  d.classList.add('zm-sheet'); d.setAttribute('aria-labelledby', 'zm-h'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
  let cur = day; let seq = 0; let highlightTimer;
  d.addEventListener('close', () => clearTimeout(highlightTimer));
  const draw = async () => {
    clearTimeout(highlightTimer);
    const my = ++seq; const isToday = cur === today();
    d.querySelector('#zm-h').textContent = isToday ? _t('Today’s zmanim') : _t('Zmanim');
    d.querySelector('#zm-sub').textContent = fmtDate(cur, { weekday: 'long', month: 'short', day: 'numeric' });
    d.querySelector('#zm-body').innerHTML = `<p class="muted">${_t('Loading zmanim…')}</p>`;
    let z; try { z = await hebcal.zmanimDay(cur, zip); } catch { z = null; }
    if (my !== seq || !d.isConnected) return;
    if (!z) { d.querySelector('#zm-body').innerHTML = `<p class="muted">${_t('Couldn’t load zmanim right now.')}</p>`; return; }
    if (z.heb) d.querySelector('#zm-sub').textContent = `${fmtDate(cur, { weekday: 'long', month: 'short', day: 'numeric' })} · ${hebDate(z.heb.en)}`;
    const rows = zm.buildZmanim(z.times, z.items, cur);
    const renderRows = () => {
    if (my !== seq || !d.isConnected) return;
    const now = Date.now(); const nx = isToday ? zm.nextIndex(rows, now) : -1;
    const row = (r) => { const i = rows.indexOf(r); return `<li class="zm-row ${zm.isUpcoming(r, now) ? 'upcoming' : 'passed'} ${i === nx ? 'next' : ''} ${r.special ? 'special' : ''}" ${i === nx ? 'aria-current="time"' : ''}>
        <span class="t"><b>${esc(r.label)}</b>${r.sub || i === nx ? `<span>${i === nx ? `<span class="zm-next">${_t('Next')}</span> ` : ''}${esc(r.sub)}</span>` : ''}</span><span class="zm-time">${esc(r.time)}</span></li>`; };
    d.querySelector('#zm-body').innerHTML = rows.length ? zm.grouped(rows).map((gr) => `<h3 class="zm-group">${esc(gr.title)}</h3><ul class="zm-list">${gr.rows.map(row).join('')}</ul>`).join('')
      : `<p class="muted">${_t('No zmanim for this day.')}</p>`;
    const nextAt = Math.min(...rows.filter((r) => zm.isUpcoming(r, now)).map((r) => Date.parse(r.at)));
    if (Number.isFinite(nextAt)) highlightTimer = setTimeout(renderRows, Math.min(nextAt - now + 1, 2147483647));
    };
    renderRows();
    d.querySelector('#zm-loc').textContent = z.location || '';
  };
  d.querySelectorAll('[data-zm]').forEach((b) => b.addEventListener('click', () => { cur = zm.shiftDay(cur, Number(b.dataset.zm)); draw(); }));
  draw();
  d.querySelector('#zm-h').focus();
  return d;
}
// ---- New build check: an app left open picks up a newly published version the next time it comes to the foreground
// (or within 10 minutes), when nothing is being typed and no sheet is open. site/version.json is bumped per publish.
const APP_BUILD = '2027-01-01-fridge-peek-1';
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
  if (a === 'set-lang') { el.blur(); await changeLang(el.value); return; }
  if (a === 'photo-icons') { if (!photos.canManagePhotos(photoViewer())) { el.checked = photos.photosEnabled(store.doc.family); toast(_t('Parents manage photo icons.')); return; } store.setFamily({ photoIcons: el.checked }); toast(el.checked ? _t('Photo icons on') : _t('Photo icons off')); rerender(); }
  if (a === 'badge-celebrate') { try { localStorage.setItem(BADGE_POP_KEY, el.checked ? 'on' : 'off'); } catch { /* private mode */ } toast(el.checked ? _t('Badge celebrations on') : _t('Badge celebrations off')); }
  if (a === 'todo-due') { const key = el.dataset.list || 'main'; todoDraft(key === 'main' ? '' : key).due = el.value; rerender(); }
  if (a === 'morning-toggle') { setMorningPrefs({ on: el.checked, last: el.checked && x15.morningDue(new Date(), morningPrefs().time || '07:30', '') ? today() : morningPrefs().last }); toast(el.checked ? _t('Morning summary on') : _t('Morning summary off')); if (el.checked) enablePush(true); }
  if (el.id === 'morning-time') { setMorningPrefs({ time: el.value }); toast(_t('Saved')); }
  if (a === 'kosher-toggle') { ui.recipeKind = ''; store.setFamily({ kosher: el.checked }); ui.jewish.clear(); toast(el.checked ? _t('Kosher / Jewish features on') : _t('Kosher / Jewish features off')); rerender(); }
  if (a === 'set-simple') { setSimple(el.value); toast(el.value ? _t('Simple view is on for Home') : _t('Simple view is off')); rerender(); }
  if (a === 'set-me') { session.parentId = el.value; setSession(session); rerender(); }
  if (a === 'ynab-demo') { ynab.setMode(el.checked ? 'demo' : 'live'); loadMoney(); }
  if (a === 'meal-guests-set') { const p = planFor(el.dataset.day, el.dataset.slot); const count = hol.parseGuests(el.value); el.value = String(count ?? 0); if (p) store.upsert('mealPlan', hol.withCount(p, el.dataset.k === 'kids' ? 'kids' : 'adults', count)); return; }
  if (a === 'nav-toggle') {
    const k = el.value; const res = toggleNav(navBar(), k, el.checked);
    if (res.refused) { el.checked = true; toast(NAV_HINT); return; }
    if (res.moved) toast(_t('{0} moved to More', routeInfo(res.moved)[2]));
    localStorage.setItem(NAV_KEY, JSON.stringify(res.bar));
    rerender();
  }
  if (a === 'import') {
    const file = el.files[0]; if (!file) return;
    try { const doc = JSON.parse(await file.text()); if (!doc.members) throw new Error(); if (!confirm(_t('Restore this backup? It merges into what is here now.'))) return; const { mergeDocs } = await import('./store.js'); store.doc = mergeDocs(store.doc, doc); store.changed(); toast(_t('Backup restored')); }
    catch { toast(_t('That file isn’t a Home Base backup')); }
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
    rerender(); window.scrollTo(0, 0); toast(_t('Made “{0}”', r.list.name));
    setTimeout(() => document.getElementById(`g-new-${r.list.id}`)?.focus(), 80);
    return;
  }
  if (kind === 'grocery') { const l = form.dataset.list || 'grocery'; const sel = l === 'grocery' ? '#g-new' : `#g-new-${CSS.escape(l)}`; const i = $(sel); const v = i.value; i.value = ''; const n = addGrocery(v.split(/,(?![^(]*\))/), '', l); if (!n && v.trim()) toast(_t('Already on the list')); $(sel)?.focus(); }
  if (kind === 'todo') {
    const list = form.dataset.list || ''; const key = list || 'main';
    const v = form.querySelector('.t-new').value.trim(); if (!v) return;
    const d = todoDraft(list);
    const item = { title: v, who: d.who, done: false }; if (list) item.listId = list;
    ui.todoDraft[key] = { who: '', due: '', text: '' };
    // Only a date picked with the calendar icon schedules; the typed words are kept exactly as written.
    if (d.due) { store.upsert('chores', backlog.choreFrom({ title: v, who: d.who }, { date: d.due }, today(), isKid(d.who))); toast(_t('Added to Chores · {0}', fmtTodoDate(d.due))); }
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
    toast(n ? _t('Meals saved') : _t('No changes'));
  }
  if (kind === 'family') { const f = new FormData(form); const zip = String(f.get('zip') ?? store.doc.family.zip ?? '44118').trim() || '44118'; const zipChanged = zip !== store.doc.family.zip; store.setFamily({ name: String(f.get('name')).trim() || _t('Our Family'), zip, hideJewish: false }); ui.jewish.clear(); if (zipChanged) loadShabbos(); toast(_t('Saved')); }
  if (kind === 'ynab') {
    const t = String(new FormData(form).get('token') || '').trim();
    if (!t) { toast(_t('Paste your token first')); return; }
    const btn = form.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = _t('Checking…');
    try {
      const bs = await ynab.listBudgets(t);
      ynab.setToken(t); ynab.setMode('live'); ba.setProvider('ynab');
      const pick = bs.sort((a, b) => (a.last < b.last ? 1 : -1))[0];
      if (pick) { ynab.setBudgetId(pick.id); localStorage.setItem('homebase.ynab.budget.name', pick.name); }
      toast(_t('Connected to YNAB{0}', pick ? ' · ' + pick.name : ''));
      await loadMoney(); location.hash = '#/money';
    } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = _t('Save & connect'); }
  }
});

if (sit.parseLink(location.hash) || location.hash.startsWith('#/s/')) renderSitterView(); else boot();
