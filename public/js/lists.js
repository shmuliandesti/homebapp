// Grocery list merging: adding a recipe's ingredient that is already on the list merges into that
// item (its recipes are recorded, numeric amounts in the same unit are added) instead of a duplicate.
// Items keep { name, done, aisle, list, fromMeal }; merged ones add amounts: [{q, u}] and sources: [{name, n}].
// Older items (no amounts / sources) read fine; fromMeal is still written for older app versions.
const UNITS = {
  cup: 'cup', cups: 'cup', c: 'cup', tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tbs: 'tbsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb', oz: 'oz', ounce: 'oz', ounces: 'oz', g: 'g', gram: 'g', grams: 'g', kg: 'kg', ml: 'ml', l: 'l', liter: 'l', liters: 'l',
  can: 'can', cans: 'can', package: 'pkg', packages: 'pkg', pkg: 'pkg', pkgs: 'pkg', clove: 'clove', cloves: 'clove', bunch: 'bunch', bunches: 'bunch',
  stick: 'stick', sticks: 'stick', dozen: 'dozen', jar: 'jar', jars: 'jar', bag: 'bag', bags: 'bag', box: 'box', boxes: 'box', head: 'head', heads: 'head', slice: 'slice', slices: 'slice',
};
const FRAC = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
function num(s) {
  s = s.trim();
  let m;
  if ((m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s))) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  if ((m = /^(\d+)\/(\d+)$/.exec(s))) return Number(m[1]) / Number(m[2]);
  if ((m = /^(\d*)\s*([½¼¾⅓⅔])$/.exec(s))) return (Number(m[1]) || 0) + FRAC[m[2]];
  return Number(s.replace(',', '.'));
}
// "2 cups flour" → { q: 2, u: 'cup', name: 'flour' }; "eggs" → { q: null, u: '', name: 'eggs' }
export function parseIng(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, ' ');
  const m = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d*\s*[½¼¾⅓⅔]|\d+(?:[.,]\d+)?)\s*([a-zA-Z]+\.?)?\s+(?:of\s+)?(.+)$/.exec(s);
  if (!m) return { q: null, u: '', name: s };
  const q = num(m[1]);
  if (!isFinite(q) || q <= 0) return { q: null, u: '', name: s };
  const u0 = (m[2] || '').toLowerCase().replace(/\.$/, '');
  if (u0 && UNITS[u0]) return { q, u: UNITS[u0], name: m[3].trim() };
  return { q, u: '', name: ((m[2] ? m[2] + ' ' : '') + m[3]).trim() };   // "3 eggs" → 3 × eggs
}
// Light normalizing for matching: case, spaces, punctuation, plural "s"/"es"/"ies".
export function normName(name) {
  let s = String(name || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  s = s.split(' ').map((w) => (w.length > 3 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && /(oes|ches|shes|xes)$/.test(w) ? w.slice(0, -2) : w.length > 2 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).join(' ');
  return s;
}
const fmtQ = (q) => { const r = Math.round(q * 100) / 100; const w = Math.floor(r), f = r - w; const fr = Math.abs(f - 0.5) < 0.01 ? '½' : Math.abs(f - 0.25) < 0.01 ? '¼' : Math.abs(f - 0.75) < 0.01 ? '¾' : ''; return fr ? (w ? `${w}${fr}` : fr) : String(r); };
const plural = (u, q) => (!u || q <= 1 || ['oz', 'g', 'kg', 'ml', 'l', 'tbsp', 'tsp', 'lb'].includes(u) ? u : u === 'box' || u === 'bunch' ? u + 'es' : u + 's');
// [{q:2,u:'cup'},{q:1,u:'lb'}] → "2 cups + 1 lb"; a bare count → "×3"
export function amountText(amounts) {
  if (!amounts || !amounts.length) return '';
  return amounts.map((a) => (a.u ? `${fmtQ(a.q)} ${plural(a.u, a.q)}` : `×${fmtQ(a.q)}`)).join(' + ');
}
export function addAmount(amounts, q, u) {
  const out = (amounts || []).map((a) => ({ ...a }));
  if (q == null) return out;
  const cur = out.find((a) => a.u === u);
  if (cur) cur.q = Math.round((cur.q + q) * 1000) / 1000; else out.push({ q, u });
  return out;
}
export function addSource(sources, name) {
  const out = (sources || []).map((s) => ({ ...s }));
  if (!name) return out;
  const cur = out.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (cur) cur.n = (cur.n || 1) + 1; else out.push({ name, n: 1 });
  return out;
}
export const sourcesText = (sources) => (sources || []).map((s) => (s.n > 1 ? `${s.name} ×${s.n}` : s.name)).join(', ');
// The sources of an item, including an older item's single fromMeal.
export const sourcesOf = (item) => (item.sources && item.sources.length ? item.sources : item.fromMeal ? item.fromMeal.split(/,\s*/).filter(Boolean).map((name) => ({ name, n: 1 })) : []);
// Merge one ingredient (raw text, from recipe src) into the open items. Returns { item, merged }.
// `open` = the open items on the target list; a new item is returned with no id (the caller saves it).
export function mergeIngredient(open, raw, src) {
  const p = parseIng(raw);
  const key = normName(p.name);
  const hit = open.find((g) => normName(parseIng(g.name).name) === key || normName(g.name) === key);
  if (hit) {
    let amounts = hit.amounts;
    if (!amounts) { const hp = parseIng(hit.name); amounts = hp.q != null ? [{ q: hp.q, u: hp.u }] : []; }
    const already = sourcesOf(hit);
    const item = { ...hit, name: hit.amounts || parseIng(hit.name).q == null ? hit.name : parseIng(hit.name).name, amounts: addAmount(amounts, p.q, p.u), sources: addSource(already, src) };
    item.fromMeal = sourcesText(item.sources).slice(0, 200);
    return { item, merged: true };
  }
  const item = { name: p.q != null ? p.name : String(raw).trim(), amounts: p.q != null ? [{ q: p.q, u: p.u }] : [], sources: src ? [{ name: src, n: 1 }] : [], fromMeal: src || '' };
  return { item, merged: false };
}

/** "Add all" follows the item checkboxes (Esti, 2026-11-08: re-checking every item turns it back on).
 *  checks: [bool] → { checked: every item on, indeterminate: some but not all }. */
export function addAllState(checks) {
  const n = checks.length, on = checks.filter(Boolean).length;
  return { checked: n > 0 && on === n, indeterminate: on > 0 && on < n };
}
