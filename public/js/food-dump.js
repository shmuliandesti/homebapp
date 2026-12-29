import { _t } from './i18n.js';
// Food Dump: pure names, review and cleanup rules shared by Meals and Brain Dump.
// AI proposes these records; the app saves only what the parent reviews and approves.
import { normName, parseIng } from './lists.js';

export const FOOD_MODES = [
  { key: 'inventory', name: _t('Fridge Peek'), icon: 'fridge', hint: _t('Add what is in your fridge, freezer or pantry') },
  { key: 'suggest', name: _t('What’s Cooking?'), icon: 'sparkles', hint: _t('Ideas from your recipes and the web') },
  { key: 'url', name: _t('From the Web'), icon: 'link', hint: _t('Turn a recipe page into a recipe') },
  { key: 'photo', name: _t('Recipe Card'), icon: 'camera', hint: _t('Read a recipe you can see') },
  { key: 'voice', name: _t('Tell the Cook'), icon: 'mic', hint: _t('Speak a recipe and review it') },
];
export const foodMode = (key) => FOOD_MODES.find((m) => m.key === key) || null;

const tidy = (s, max = 120) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const longText = (s, max = 5000) => String(s ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const httpUrl = (s) => { try { const u = new URL(String(s || '')); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.toString().slice(0, 2048) : ''; } catch { return ''; } };
export const foodKey = (name) => normName(parseIng(String(name || '')).name) || tidy(name, 80).toLowerCase();

export function cleanInventoryItem(raw) {
  const r = raw && typeof raw === 'object' ? raw : { name: raw };
  const name = tidy(r.name || r.title, 80);
  if (!name) return null;
  return { name, quantity: tidy(r.quantity, 60), note: tidy(r.note || r.notes, 160) };
}

/** AI items → checkbox rows. Exact existing items are not selected again; new details become an update. */
export function inventoryReview(raw, existing = []) {
  const byKey = new Map(existing.filter((x) => x && !x.deleted).map((x) => [foodKey(x.name), x]));
  const seen = new Set(); const rows = [];
  for (const rawItem of Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : []) {
    const item = cleanInventoryItem(rawItem); if (!item) continue;
    const key = foodKey(item.name); if (!key || seen.has(key)) continue; seen.add(key);
    const old = byKey.get(key);
    const changed = !!old && ((item.quantity && item.quantity !== old.quantity) || (item.note && item.note !== old.note));
    rows.push({ ...item, id: old?.id || '', existingId: old?.id || '', on: !old || !!changed, already: !!old && !changed, update: !!changed });
  }
  return rows.slice(0, 60);
}

/** One recipe in the shape used by recipe editors and Brain Dump review. */
export function cleanRecipe(raw, source = '') {
  const r = raw && typeof raw === 'object' ? (raw.recipe && typeof raw.recipe === 'object' ? raw.recipe : raw) : {};
  const name = tidy(r.name || r.title, 120);
  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : Array.isArray(r.items) ? r.items : []).map((x) => tidy(x, 120)).filter(Boolean).slice(0, 80);
  const directions = Array.isArray(r.directions) ? r.directions.map((x) => tidy(x, 500)).filter(Boolean).join('\n') : longText(r.directions || r.notes, 5000);
  const kind = ['meat', 'dairy', 'pareve'].includes(r.kind || r.slot) ? (r.kind || r.slot) : '';
  const recipe = {
    name,
    ingredients,
    directions,
    serves: tidy(r.serves || r.servings, 40),
    category: tidy(r.category, 40),
    kind,
    source: httpUrl(r.source || source),
  };
  return name && (ingredients.length || directions) ? recipe : null;
}

export function cleanSuggestions(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.suggestions) ? raw.suggestions : [];
  const seen = new Set(); const out = [];
  for (const s of list) {
    const name = tidy(s?.name || s?.title, 120); const url = httpUrl(s?.url);
    if (!name || !url || seen.has(url)) continue;
    seen.add(url); out.push({ name, url, reason: tidy(s?.reason || s?.description, 240) });
    if (out.length >= 6) break;
  }
  return out;
}
