import { _t } from './i18n.js';
// Meal slots + the one-time move of the old Shabbos slots. Pure functions (no DOM), so they are tested in node.
//
// Every day has Breakfast, Lunch, Dinner, Snack. Settings → Meals adds up to 3 custom meal names
// (collection `mealSlots`, ids custom-1..custom-3); each is an extra slot shown every day.
// Holiday meals are mealPlan items whose slot starts with "hol:" (see holidays.js).

export const STD_SLOTS = [['breakfast', _t('Breakfast')], ['lunch', _t('Lunch')], ['dinner', _t('Dinner')], ['snack', _t('Snack')]];
export const CUSTOM_IDS = ['custom-1', 'custom-2', 'custom-3'];
export const MAX_CUSTOM = 3;
// Old v1.2 slots → where their plans now live (same date).
export const LEGACY_SLOTS = { 'shabbos-dinner': 'dinner', 'shabbos-lunch': 'lunch', 'seudah-shlishit': 'snack', motzei: 'snack' };
export const LEGACY_LABELS = { 'shabbos-dinner': _t('Shabbos dinner'), 'shabbos-lunch': _t('Shabbos lunch'), 'seudah-shlishit': _t('Seudah shlishit'), motzei: _t('Motzei Shabbos') };
export const STD_ORDER = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };

// [{ key, name }] for the custom slots that have a name, in order.
export function customSlots(mealSlotItems) {
  return CUSTOM_IDS.map((id) => (mealSlotItems || []).find((x) => x.id === id && !x.deleted))
    .filter((x) => x && String(x.name || '').trim())
    .map((x) => ({ key: x.id, name: String(x.name).trim() }));
}
// The slots every day shows: [[key, label], ...].
export function daySlots(mealSlotItems) {
  return [...STD_SLOTS, ...customSlots(mealSlotItems).map((c) => [c.key, c.name])];
}
export const isHolidaySlot = (slot) => String(slot || '').startsWith('hol:');
export const planIdsOf = (p) => (p ? (Array.isArray(p.mealIds) ? p.mealIds : p.mealId ? [p.mealId] : []) : []);
// The collapsed day summary names every planned meal, not only dinner.
export function plannedMealLines(planned, nameOf) {
  return (planned || []).map(({ label, p }) => ({ label: String(label || ''), name: String(nameOf ? nameOf(p) : p?.name || '').trim() })).filter((x) => x.label && x.name);
}
// Free-text foods on a plan (holiday meals, and the oldest plans that had only text).
export const foodsOf = (p) => String(p?.foods ?? p?.text ?? '').split(/\n|,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);

// Undated ideas share the existing synced mealPlan collection, each with its own id.
export const isUnscheduledMeal = (p) => !!p && !p.deleted && !p.date;
// Scheduling an idea keeps every dish already planned for the destination meal.
export function combineMealPlans(current, incoming, date, slot) {
  const ids = [...new Set([...planIdsOf(current), ...planIdsOf(incoming)])];
  const foods = [...new Set([...foodsOf(current), ...foodsOf(incoming)])];
  return { ...(current || {}), ...(incoming?.prep ? {prep:incoming.prep} : {}), id: `${date}|${slot}`, date, slot, mealIds: ids, mealId: ids[0] || '', foods: foods.join('\n') };
}

// Moves plans in the old Shabbos slots to the standard slots on the same date:
//   Shabbos dinner → Dinner · Shabbos lunch → Lunch · Seudah shlishit / Motzei Shabbos → Snack.
// Nothing is dropped: when the target slot already has a plan, the recipes and foods are combined.
// Returns { upserts: [plan], removes: [id] } for the caller to apply. Running it twice is a no-op.
export function migrateLegacyPlans(plans) {
  const live = (plans || []).filter((p) => p && !p.deleted);
  const byId = new Map(live.map((p) => [p.id, p]));
  const out = new Map();
  const removes = [];
  for (const p of live) {
    const target = LEGACY_SLOTS[p.slot];
    if (!target || !p.date) continue;
    const id = `${p.date}|${target}`;
    const cur = out.get(id) || byId.get(id) || null;
    const ids = [...new Set([...planIdsOf(cur), ...planIdsOf(p)])];
    const foods = [...new Set([...foodsOf(cur), ...foodsOf(p)])];
    const next = { ...(cur || {}), id, date: p.date, slot: target, mealIds: ids, mealId: ids[0] || '', migratedFrom: [...new Set([...(cur?.migratedFrom || []), p.slot])] };
    if (foods.length) next.foods = foods.join('\n'); 
    delete next.text; delete next.deleted;
    if (!ids.length && !foods.length) { removes.push(p.id); continue; }
    out.set(id, next);
    removes.push(p.id);
  }
  return { upserts: [...out.values()], removes };
}

// Add to list: each recipe exactly as written (guest counts are display-only; nothing here reads them).
export const mealIngredients = (ms) => { const seen = new Set(); const out = []; for (const m of ms || []) for (const i of m.ingredients || []) { const k = i.trim().toLowerCase(); if (k && !seen.has(k)) { seen.add(k); out.push(i.trim()); } } return out; };
export const mealListGroups = (ms) => (ms.length === 1 ? [{ title: ms[0].name, items: mealIngredients(ms) }] : ms.map((m) => ({ title: m.name, items: mealIngredients([m]) })).filter((g) => g.items.length));

// Missing items (Esti, Dec 19: "Meals option 1 with missing items feature and ingredients listed with each food per meal").
// dishes: [{ name, ingredients }]; has(ingredient) → true when it is already on a list.
// Returns [{ item, for: [dish names] }], one per ingredient (case-insensitive), in first-seen order.
export function missingFor(dishes, has) {
  const out = new Map();
  for (const d of dishes || []) for (const raw of (d && d.ingredients) || []) {
    const item = String(raw || '').trim(); if (!item || (has && has(item))) continue;
    const k = item.toLowerCase(); const cur = out.get(k) || { item, for: [] };
    if (d.name && !cur.for.includes(d.name)) cur.for.push(d.name);
    out.set(k, cur);
  }
  return [...out.values()];
}
