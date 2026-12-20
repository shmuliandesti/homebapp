// Home Base — tiny sync API + static assets.
// The server only ever stores an encrypted blob. The family passcode never
// leaves the browser: the client derives (a) an opaque vault id and (b) an
// AES-GCM key from it, and sends only the id + ciphertext here.
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const MAX_BYTES = 4_000_000;

// Storage: a D1 database bound as DB (preferred) or a KV namespace bound as DATA.
function storage(env) {
  if (env.DB) {
    let ready = null;
    const init = () => (ready ||= env.DB.prepare('CREATE TABLE IF NOT EXISTS vaults (id TEXT PRIMARY KEY, body TEXT NOT NULL, updated_at TEXT NOT NULL)').run());
    return {
      async get(k) { await init(); const r = await env.DB.prepare('SELECT body FROM vaults WHERE id = ?').bind(k).first(); return r ? r.body : null; },
      async put(k, v) { await init(); await env.DB.prepare('INSERT INTO vaults (id, body, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET body = ?2, updated_at = ?3').bind(k, v, new Date().toISOString()).run(); },
      async delete(k) { await init(); await env.DB.prepare('DELETE FROM vaults WHERE id = ?').bind(k).run(); },
    };
  }
  return env.DATA || null;
}

// Pull products out of a walmart.com search page (its __NEXT_DATA__ JSON).
export function parseWalmartSearch(html) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html || '');
  if (!m) return [];
  let d; try { d = JSON.parse(m[1]); } catch { return []; }
  const stacks = d?.props?.pageProps?.initialData?.searchResult?.itemStacks || [];
  const out = []; const seen = new Set();
  for (const st of stacks) for (const it of st.items || []) {
    const id = String(it.usItemId || '');
    if (!/^\d{5,13}$/.test(id) || seen.has(id) || !it.name) continue;
    seen.add(id);
    out.push({ id, name: String(it.name).slice(0, 140), image: it.imageInfo?.thumbnailUrl || it.image || '', price: it.priceInfo?.linePrice || it.priceInfo?.itemPrice || '', sponsored: !!it.isSponsoredFlag, available: it.availabilityStatusV2?.value ? it.availabilityStatusV2.value === 'IN_STOCK' : true });
  }
  // organic, in-stock first; keep Walmart's order inside each group
  return out.map((x, i) => [x, i]).sort((a, b) => (a[0].sponsored - b[0].sponsored) || (b[0].available - a[0].available) || (a[1] - b[1])).map(([x]) => x);
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

// ---------------------------------------------------------------- Fun: places near the family
// /api/fun/geo?zip=44118                  → { lat, lon, label }   (zippopotam.us, then Nominatim)
// /api/fun/places?lat&lon&r=<miles>&cats=parks,indoor   → { places:[…], source, sources }
// Places come from OpenStreetMap (no key): Overpass first (tags: fee, access, kosher, hours), Photon
// and Nominatim as fallbacks when Overpass is busy. OSM has no prices; the app estimates by type.
// Results are cached per category + ~1 km grid + radius: 7 days from Overpass, 1 day from a fallback.
// Categories (ids match FUN_CATS in js/fun.js). sel: Overpass selectors (also used to classify any
// result's tags); q: Photon name searches; tags: Photon type filter; nq: Nominatim type phrases.
export const FUN_SERVER_CATS = {
  parks: {"sel": ["leisure=playground", "leisure=park", "leisure=dog_park"], "q": ["playground", "park"], "tags": ["leisure:playground", "leisure:park"], "nq": ["park", "playground"]},
  nature: {"sel": ["leisure=nature_reserve", "leisure=garden][\"garden:type\"=botanical", "leisure=garden][name", "tourism=picnic_site][name", "boundary=protected_area][name"], "q": ["nature center", "reservation", "garden", "trail"], "tags": ["leisure:nature_reserve", "leisure:garden", "tourism:picnic_site", "leisure:park"], "nq": ["nature reserve", "garden"]},
  water: {"sel": ["natural=beach][name", "leisure=beach_resort", "leisure=marina", "amenity=boat_rental", "leisure=fishing][name", "leisure=water_park"], "q": ["beach", "marina", "boat"], "tags": ["natural:beach", "leisure:marina", "amenity:boat_rental", "leisure:beach_resort"], "nq": ["beach", "marina"]},
  animals: {"sel": ["tourism=zoo", "tourism=aquarium", "zoo=petting_zoo", "attraction=animal"], "q": ["zoo", "aquarium", "petting"], "tags": ["tourism:zoo", "tourism:aquarium", "attraction:animal"], "nq": ["zoo", "aquarium"]},
  museums: {"sel": ["tourism=museum", "amenity=planetarium", "tourism=gallery"], "q": ["museum", "science"], "tags": ["tourism:museum", "amenity:planetarium", "tourism:gallery"], "nq": ["museum"]},
  libraries: {"sel": ["amenity=library"], "q": ["library"], "tags": ["amenity:library"], "nq": ["library"]},
  indoor: {"sel": ["leisure=indoor_play", "leisure=trampoline_park", "leisure=sports_centre][sport=trampoline", "leisure=sports_centre][name~\"trampoline|jump|bounce|ninja|play|kid\",i", "amenity=childcare][name~\"play\",i"], "q": ["play", "trampoline", "kids", "jump", "fun"], "tags": ["leisure:indoor_play", "leisure:trampoline_park", "leisure:amusement_arcade", "leisure:sports_centre"], "nq": ["indoor play", "Chuck E. Cheese", "Sky Zone", "Kids Empire", "Urban Air", "playland"]},
  arcade: {"sel": ["leisure=bowling_alley", "leisure=amusement_arcade", "leisure=miniature_golf", "leisure=escape_game", "sport=karting", "sport=laser_tag", "leisure=adult_gaming_centre"], "q": ["bowling", "arcade", "mini golf", "laser tag", "go kart", "escape"], "tags": ["leisure:bowling_alley", "leisure:amusement_arcade", "leisure:miniature_golf", "leisure:escape_game", "leisure:sports_centre", "leisure:track"], "nq": ["bowling alley", "miniature golf"]},
  shows: {"sel": ["amenity=cinema", "amenity=theatre", "amenity=music_venue", "amenity=concert_hall", "amenity=planetarium"], "q": ["cinema", "theater", "theatre", "concert"], "tags": ["amenity:cinema", "amenity:theatre", "amenity:music_venue", "amenity:concert_hall"], "nq": ["cinema", "theatre"]},
  sports: {"sel": ["leisure=ice_rink", "leisure=swimming_pool][name", "leisure=sports_centre", "sport=roller_skating", "sport=skateboard", "leisure=golf_course", "leisure=stadium", "sport=climbing", "leisure=pitch][name", "leisure=fitness_centre", "leisure=track][name"], "q": ["ice rink", "pool", "skate", "golf", "climbing"], "tags": ["leisure:ice_rink", "leisure:swimming_pool", "leisure:sports_centre", "leisure:golf_course", "leisure:pitch", "leisure:stadium", "leisure:fitness_centre"], "nq": ["sports centre", "swimming pool"]},
  classes: {"sel": ["amenity=music_school", "amenity=dancing_school", "leisure=dance", "amenity=language_school", "sport=yoga", "sport=martial_arts", "sport=karate", "sport=gymnastics", "amenity=prep_school"], "q": ["dance", "yoga", "karate", "gymnastics", "music lessons"], "tags": ["amenity:music_school", "amenity:dancing_school", "leisure:dance", "leisure:sports_centre", "leisure:fitness_centre"], "nq": ["dance school", "yoga"]},
  arts: {"sel": ["amenity=arts_centre", "craft=pottery", "shop=craft", "shop=art", "craft=painter][name"], "q": ["pottery", "paint", "art studio", "ceramics"], "tags": ["amenity:arts_centre", "shop:craft", "craft:pottery", "shop:art"], "nq": ["arts centre", "pottery"]},
  amusement: {"sel": ["tourism=theme_park", "leisure=water_park", "attraction=amusement_ride", "attraction=roller_coaster", "leisure=amusement_arcade][name~\"park\",i"], "q": ["amusement park", "water park", "fun park"], "tags": ["tourism:theme_park", "leisure:water_park"], "nq": ["theme park", "water park"]},
  seasonal: {"sel": ["shop=farm", "landuse=orchard][name", "attraction=maze", "landuse=farmyard][name", "amenity=marketplace", "leisure=fairground", "tourism=attraction][name~\"farm|orchard|pumpkin|christmas|lights|maze\",i"], "q": ["farm", "orchard", "pumpkin", "christmas lights"], "tags": ["shop:farm", "landuse:orchard", "attraction:maze", "amenity:marketplace", "tourism:attraction"], "nq": ["farm", "orchard"]},
  sights: {"sel": ["tourism=attraction", "tourism=viewpoint][name", "historic=castle", "man_made=lighthouse", "historic=monument", "historic=memorial][name"], "q": ["attraction", "lighthouse", "monument"], "tags": ["tourism:attraction", "tourism:viewpoint", "historic:castle", "man_made:lighthouse", "historic:monument"], "nq": ["attraction", "viewpoint"]},
  riding: {"sel": ["leisure=horse_riding", "sport=equestrian"], "q": ["stables", "riding", "equestrian"], "tags": ["leisure:horse_riding", "leisure:sports_centre"], "nq": ["horse riding"]},
  treats: {"sel": ["amenity=ice_cream", "shop=ice_cream", "shop=confectionery", "shop=chocolate", "amenity=cafe", "shop=pastry", "shop=bakery"], "q": ["ice cream", "frozen yogurt", "dessert"], "tags": ["amenity:ice_cream", "shop:ice_cream", "shop:confectionery", "shop:chocolate", "amenity:cafe"], "nq": ["ice cream", "cafe"]},
  date: {"sel": ["amenity=bar", "amenity=pub", "amenity=restaurant", "amenity=nightclub", "amenity=biergarten"], "q": ["restaurant", "wine bar", "cocktail bar"], "tags": ["amenity:bar", "amenity:pub", "amenity:restaurant", "amenity:nightclub"], "nq": ["restaurant", "bar"], "maxMi": 15},
  wineries: {"sel": ["craft=winery", "craft=brewery", "craft=distillery", "shop=wine][name~\"winery|vineyard|cellars\",i", "landuse=vineyard][name"], "q": ["winery", "vineyard", "brewery", "brewing"], "tags": ["craft:winery", "craft:brewery", "craft:distillery", "landuse:vineyard", "amenity:pub"], "nq": ["winery", "brewery"]},
  spa: {"sel": ["leisure=spa", "amenity=spa", "shop=beauty][beauty=spa", "shop=massage", "leisure=sauna"], "q": ["spa", "day spa", "massage"], "tags": ["leisure:spa", "amenity:spa", "shop:beauty", "shop:massage"], "nq": ["spa"]},
  kosher: {"sel": ["\"diet:kosher\"~\"^(yes|only)$\"][amenity", "\"diet:kosher\"~\"^(yes|only)$\"][shop", "name~\"kosher\",i"], "q": ["kosher"], "tags": [], "nq": ["kosher"], "maxMi": 25},
};
export const FUN_NQ = Object.fromEntries(Object.entries(FUN_SERVER_CATS).map(([k, v]) => [k, v.nq]));
// Well-known chains OSM often tags loosely (or as a restaurant): asked by name, kept when the name matches.
export const FUN_BRANDS = { indoor: ['Sky Zone', 'Urban Air', 'Chuck E. Cheese', 'Pump It Up', "Monkey Joe's", 'Altitude Trampoline', 'Get Air', 'Kids Empire', 'Main Event', 'Round1', 'Kidtastic', 'Playland', 'Jump Zone'] };
const FUN_UA = 'HomeBase/1.3 (family activities; https://hb-7x4k9m.sites.tab.bot)';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
export function milesBetween(a, b, c, d) {
  const R = 3958.8, rad = Math.PI / 180;
  const x = Math.sin(((c - a) * rad) / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(((d - b) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}
const KEEP_TAGS = ['leisure', 'tourism', 'amenity', 'shop', 'craft', 'sport', 'zoo', 'natural', 'attraction', 'garden:type', 'fee', 'charge', 'access', 'opening_hours', 'website', 'contact:website', 'phone', 'diet:kosher', 'cuisine', 'min_age', 'indoor', 'building', 'kosher:certification', 'brand'];
// One OSM element (Overpass) → a place. Null when it has no name or is private.
// Playgrounds at daycares, schools and houses of worship are usually not open to the public.
const PRIVATE_NAME = /kindercare|daycare|day care|preschool|pre-school|child development|learning cent|montessori|\bschool\b|academy|church|synagogue|temple|apartments?\b|condo/i;
const looksPrivate = (name, cat) => cat === 'parks' && PRIVATE_NAME.test(name);
export function placeFromOsm(e, cat) {
  const t = e.tags || {};
  if (!t.name || /^(private|no|customers|permit)$/.test(t.access || '') || looksPrivate(t.name, cat)) return null;
  const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number') return null;
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  const town = t['addr:city'] || t['addr:town'] || t['addr:village'] || t['addr:suburb'] || '';
  const tags = {}; for (const k of KEEP_TAGS) if (t[k]) tags[k] = String(t[k]).slice(0, 120);
  return { id: `${e.type[0]}${e.id}`, name: String(t.name).slice(0, 120), lat, lon, address: [street, town, t['addr:state']].filter(Boolean).join(', '), cat, tags };
}
// Photon / Nominatim result → a place (they carry the address, few tags).
export function placeFromPhoton(f, cat) {
  const p = f.properties || {}; const [lon, lat] = f.geometry?.coordinates || [];
  if (!p.name || typeof lat !== 'number' || looksPrivate(p.name, cat)) return null;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const tags = {}; if (p.osm_key && p.osm_value) tags[p.osm_key] = p.osm_value;
  return { id: `${(p.osm_type || 'x').toLowerCase()[0]}${p.osm_id}`, name: String(p.name).slice(0, 120), lat, lon, address: [street, p.city || p.district || p.locality, p.state].filter(Boolean).join(', '), cat, tags };
}
export function placeFromNominatim(x, cat) {
  if (!x.name || looksPrivate(x.name, cat)) return null;
  const a = x.address || {}; const lat = Number(x.lat), lon = Number(x.lon);
  const street = [a.house_number, a.road].filter(Boolean).join(' ');
  const tags = { [x.category || x.class]: x.type, ...(x.extratags || {}) };
  if (/^(private|no|customers)$/.test(tags.access || '')) return null;
  const keep = {}; for (const k of KEEP_TAGS) if (tags[k]) keep[k] = String(tags[k]).slice(0, 120);
  return { id: `${(x.osm_type || 'x')[0]}${x.osm_id}`, name: String(x.name).slice(0, 120), lat, lon, address: [street, a.city || a.town || a.village || a.suburb, a.state].filter(Boolean).join(', '), cat, tags: keep };
}
export function overpassQuery(cat, lat, lon, meters) {
  const c = FUN_SERVER_CATS[cat];
  const parts = c.sel.map((s) => `nwr[${s}](around:${Math.round(meters)},${lat},${lon});`).join('');
  return `[out:json][timeout:20];(${parts});out center tags 250;`;
}
// Workers allow ~50 outside requests per visit; every fetch here counts against FUN_BUDGET.n.
const FUN_BUDGET = { n: 40 }; const FUN_TRACE = [];
async function fetchT(url, opts = {}, ms = 9000) {
  if (FUN_BUDGET.n-- <= 0) throw new Error('request budget used');
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ac.signal, headers: { 'user-agent': FUN_UA, ...(opts.headers || {}) } }); } finally { clearTimeout(t); }
}
// A selector like 'leisure=sports_centre][sport=trampoline' or '"diet:kosher"~"^(yes|only)$"][amenity'
// or 'name~"kosher",i' — the same strings Overpass reads, checked against a place's tags here.
export function selMatches(sel, tags) {
  return sel.split('][').every((cond) => {
    const m = /^"?([^"=~!]+)"?(?:(=|~)"?(.*?)"?(,i)?)?$/.exec(cond.trim());
    if (!m) return false;
    const v = tags[m[1]]; if (v == null) return false;
    if (!m[2]) return true;
    if (m[2] === '=') return v === m[3];
    try { return new RegExp(m[3], m[4] ? 'i' : '').test(v); } catch { return false; }
  });
}
export const catsOf = (tags, cats) => cats.filter((c) => FUN_SERVER_CATS[c].sel.some((s) => selMatches(s, tags)));
export function overpassMulti(cats, lat, lon, miOf) {
  const blocks = cats.map((c, i) => `(${FUN_SERVER_CATS[c].sel.map((s) => `nwr[${s}](around:${Math.round(miOf(c) * 1609.34)},${lat},${lon});`).join('')})->.c${i};.c${i} out center tags 150;`);
  return `[out:json][timeout:25];${blocks.join('')}`;
}
async function viaOverpass(cats, lat, lon, miOf) {
  const body = 'data=' + encodeURIComponent(overpassMulti(cats, lat, lon, miOf));
  const errs = [];
  for (const [i, u] of OVERPASS.entries()) {
    try {
      const r = await fetchT(u, { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' } }, 8000);
      if (!r.ok) { errs.push(`${new URL(u).host} ${r.status}`); continue; }
      const d = await r.json();
      const by = Object.fromEntries(cats.map((c) => [c, []]));
      for (const e of d.elements || []) for (const c of catsOf(e.tags || {}, cats)) { const pl = placeFromOsm(e, c); if (pl) by[c].push(pl); }
      return { by, source: 'overpass' };
    } catch (e) { errs.push(`${new URL(u).host} ${e.name === 'AbortError' ? 'timeout' : (e.message || e)}`); }
  }
  throw new Error('overpass: ' + errs.join('; '));
}
async function viaPhoton(cat, lat, lon, mi) {
  const c = FUN_SERVER_CATS[cat]; const out = [];
  const n = cat === 'indoor' ? 5 : 2;
  for (const q of c.q.slice(0, n)) {
    const dLat = mi / 69, dLon = mi / (69 * Math.cos((lat * Math.PI) / 180));
    const p = new URLSearchParams({ q, lat, lon, limit: '40', location_bias_scale: '0.1', zoom: '12', bbox: [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((x) => x.toFixed(4)).join(',') });
    for (const t of c.tags) p.append('osm_tag', t);
    let r = await fetchT('https://photon.komoot.io/api/?' + p, {}, 6000);
    if (r.status === 503 || r.status === 429) { await new Promise((ok) => setTimeout(ok, 1200)); r = await fetchT('https://photon.komoot.io/api/?' + p, {}, 6000); }
    if (!r.ok) throw new Error('photon ' + r.status);
    const feats = (await r.json()).features || [];
    FUN_TRACE.push({ q, raw: feats.length, sample: feats.slice(0, 12).map((f) => `${f.properties?.name}|${f.properties?.osm_key}=${f.properties?.osm_value}`) });
    for (const f of feats) {
      const pl = placeFromPhoton(f, cat); if (!pl) continue;
      // Photon matches names; keep only what this category's selectors accept (name included)
      if (catsOf({ ...pl.tags, name: pl.name }, [cat]).length) out.push(pl);
    }
  }
  for (const b of FUN_BRANDS[cat] || []) {
    if (FUN_BUDGET.n < 12) break;
    const dLat = mi / 69, dLon = mi / (69 * Math.cos((lat * Math.PI) / 180));
    const p = new URLSearchParams({ q: b, lat, lon, limit: '10', bbox: [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((x) => x.toFixed(4)).join(',') });
    try {
      const r = await fetchT('https://photon.komoot.io/api/?' + p, {}, 5000); if (!r.ok) continue;
      const feats = (await r.json()).features || [];
      FUN_TRACE.push({ brand: b, raw: feats.length, sample: feats.slice(0, 5).map((f) => `${f.properties?.name}|${f.properties?.osm_key}=${f.properties?.osm_value}`) });
      const key = b.toLowerCase().replace(/[^a-z0-9]/g, '');
      for (const f of feats) {
        const pl = placeFromPhoton(f, cat);
        if (pl && pl.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(key) && !/^(highway|place|boundary|landuse|building)$/.test(f.properties?.osm_key || '')) { pl.tags = { leisure: 'indoor_play', ...pl.tags, brand_hit: '1' }; out.push(pl); }
      }
    } catch {}
  }
  return { places: out, source: 'photon' };
}
// The queue lives on this visit's own env object: the server handles many visits at once, and a
// queue shared between them would make one visit wait on another's.
const nominatimTurn = (env) => (env.__nom = (env.__nom || Promise.resolve()).then(() => new Promise((r) => setTimeout(r, 1100))));
async function viaNominatim(cat, lat, lon, mi, env = {}) {
  const out = [];
  const asks = (FUN_NQ[cat] || []).slice(0, cat === 'indoor' ? 6 : cat === 'parks' ? 2 : 1).map((q) => [q, mi]);
  // Nominatim ranks by importance, not distance: ask once more close in, so the nearest places show.
  if (mi > 4 && asks.length && ['parks', 'date', 'treats', 'sports'].includes(cat)) asks.splice(1, 0, [asks[0][0], 3]);
  for (const [q, m] of asks) {
    const dLat = m / 69, dLon = m / (69 * Math.cos((lat * Math.PI) / 180));
    await nominatimTurn(env);   // Nominatim allows 1 request a second: calls queue up, one per 1.1 s
    const p = new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', extratags: '1', limit: '40', bounded: '1', viewbox: [lon - dLon, lat + dLat, lon + dLon, lat - dLat].map((x) => x.toFixed(4)).join(',') });
    const r = await fetchT('https://nominatim.openstreetmap.org/search?' + p, {}, 7000);
    if (!r.ok) throw new Error('nominatim ' + r.status);
    const rows = await r.json();
    FUN_TRACE.push({ nq: q, raw: rows.length, named: rows.filter((x) => x.name).length, sample: rows.filter((x) => x.name).slice(0, 10).map((x) => `${x.name}|${x.category}=${x.type}`) });
    for (const x of rows) {
      const pl = placeFromNominatim(x, cat); if (!pl) continue;
      const brand = (FUN_BRANDS[cat] || []).find((b) => pl.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(b.toLowerCase().replace(/[^a-z0-9]/g, '')));
      if (brand && x.category !== 'highway' && x.category !== 'place' && x.category !== 'boundary') pl.tags = { leisure: 'indoor_play', ...pl.tags, brand_hit: '1' };
      const t = { ...pl.tags, name: pl.name, [x.category || x.class]: x.type };
      if (catsOf(t, [cat]).length) out.push(pl);
    }
  }
  return { places: out, source: 'nominatim' };
}
// Best-effort street addresses for places OSM lists without one (parks, playgrounds): Photon reverse.
async function fillAddresses(places, limit) {
  const need = places.filter((p) => !p.address || !/\d|\b(road|rd|street|st|avenue|ave|boulevard|blvd|drive|dr|lane|ln|way|parkway|pkwy|place|court|ct)\b/i.test(p.address.split(',')[0])).slice(0, limit);
  await Promise.all(need.map(async (p) => {
    try {
      const r = await fetchT(`https://photon.komoot.io/reverse?lat=${p.lat}&lon=${p.lon}&limit=1`, {}, 4000);
      if (!r.ok) return; const f = (await r.json()).features?.[0]?.properties; if (!f) return;
      const street = [f.housenumber, f.street].filter(Boolean).join(' ');
      const a = [street, f.city || f.district || f.locality, f.state].filter(Boolean).join(', ');
      if (a && street) { p.address = a; p.approx = !f.housenumber; } else if (a && !p.address) p.address = a;
    } catch {}
  }));
  return need.length;
}
export function dedupePlaces(list, lat, lon, mi) {
  const seen = new Map();
  for (const p of list) {
    p.mi = Math.round(milesBetween(lat, lon, p.lat, p.lon) * 10) / 10;
    if (p.mi > mi) continue;
    const k = p.name.toLowerCase().replace(/[^a-z0-9]/g, '') + '|' + p.lat.toFixed(2) + p.lon.toFixed(2);
    const cur = seen.get(k);
    if (!cur) { seen.set(k, { ...p, cats: [...new Set([...(p.cats || []), p.cat])] }); continue; }
    cur.cats = [...new Set([...cur.cats, ...(p.cats || []), p.cat])];
    if (Object.keys(p.tags).length > Object.keys(cur.tags).length) cur.tags = p.tags;
    if (!cur.address && p.address) cur.address = p.address;
  }
  return [...seen.values()].sort((a, b) => a.mi - b.mi);
}
async function funSearch(env, cats, lat, lon, r) {
  const DATA = storage(env);
  const miOf = (c) => Math.min(r, FUN_SERVER_CATS[c].maxMi || 50);
  const key = (c) => `funcache:v6:${c}:${lat.toFixed(2)}:${lon.toFixed(2)}:${miOf(c)}`;
  const got = {}; const sources = {};
  const stale = {};
  if (DATA) await Promise.all(cats.map(async (c) => { try { const raw = await DATA.get(key(c)); if (!raw) return; const v = JSON.parse(raw); if (!funSearch.nocache && Date.now() - v.at < (v.source === 'overpass' ? 7 : 1) * 864e5) { got[c] = v.places; sources[c] = { source: v.source, n: v.places.length, cached: true }; } else stale[c] = v; } catch {} }));
  const need = cats.filter((c) => !got[c]);
  let errs = []; const pending = [];
  if (need.length) {
    let fresh = {};
    let down = null; if (DATA) { try { down = JSON.parse(await DATA.get('funcache:overpass-down') || 'null'); } catch {} }
    try {
      if (down && Date.now() - down.at < 15 * 60e3) throw new Error('overpass busy (skipped for 15 min): ' + down.why);
      const o = await viaOverpass(need, lat, lon, miOf); for (const c of need) fresh[c] = { places: o.by[c], source: 'overpass' };
    } catch (e) {
      errs.push(String(e.message || e).slice(0, 300));
      if (DATA && !(down && Date.now() - down.at < 15 * 60e3)) { try { await DATA.put('funcache:overpass-down', JSON.stringify({ at: Date.now(), why: String(e.message || e).slice(0, 200) })); } catch {} }
      // Overpass busy: both OpenStreetMap search services, together (Photon matches names, Nominatim
      // types), three categories at a time while this visit's outside-request budget lasts; the rest
      // come back as `pending` and the app asks for them next.
      const cost = (c) => (c === 'indoor' ? 12 : 5);
      for (let i = 0; i < need.length; i += 3) {
        const batch = need.slice(i, i + 3).filter((c) => { if (FUN_BUDGET.n >= cost(c)) { FUN_BUDGET.n -= cost(c); return true; } pending.push(c); return false; });
        for (const c of batch) FUN_BUDGET.n += cost(c);
        await Promise.all(batch.map(async (c) => {
          const got = []; const srcs = [];
          const [a, b] = await Promise.allSettled([viaPhoton(c, lat, lon, miOf(c)), viaNominatim(c, lat, lon, miOf(c), env)]);
          for (const [res, nm] of [[a, 'photon'], [b, 'nominatim']]) {
            if (res.status === 'fulfilled') { got.push(...res.value.places); if (res.value.places.length) srcs.push(nm); }
            else errs.push(`${c} ${nm}: ${String(res.reason?.message || res.reason).slice(0, 120)}`);
          }
          fresh[c] = { places: got, source: srcs.join('+') || 'none', partial: a.status !== 'fulfilled' || b.status !== 'fulfilled' };
        }));
      }
    }
    let budget = 10;
    for (const c of need) {
      if (!fresh[c]) continue;   // pending
      let places = dedupePlaces(fresh[c].places, lat, lon, miOf(c)).slice(0, 60);
      // every service down or empty: an older saved answer beats nothing
      if (!places.length && stale[c] && stale[c].places.length) { got[c] = stale[c].places; sources[c] = { source: stale[c].source, n: stale[c].places.length, cached: true, stale: true }; continue; }
      if (budget > 0 && FUN_BUDGET.n > 4) budget -= await fillAddresses(places.slice(0, 25), Math.min(budget, 4, FUN_BUDGET.n - 2));
      got[c] = places; sources[c] = { source: fresh[c].source, n: places.length, cached: false };
      // a search where one service failed is kept for an hour only, so a full answer replaces it soon
      if (DATA && places.length) { try { await DATA.put(key(c), JSON.stringify({ places, source: fresh[c].source, at: fresh[c].partial ? Date.now() - 23 * 3600e3 : Date.now() })); } catch {} }
    }
  }
  return { places: dedupePlaces(cats.flatMap((c) => got[c] || []), lat, lon, r), sources, errors: errs.length ? errs : undefined, pending };
}
export async function handleFun(url, env) {
  if (url.pathname === '/api/fun/stores') {
    const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
    if (!url.searchParams.has('lat') || !url.searchParams.has('lon') || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json({ ok: false, error: 'Valid location required' }, 400);
    const query = `[out:json][timeout:7];(nwr[shop=supermarket](around:24140,${lat},${lon});nwr[shop=department_store](around:24140,${lat},${lon}););out center tags 150;`;
    for (const endpoint of OVERPASS) try {
      const response = await fetch(endpoint, { method: 'POST', body: 'data=' + encodeURIComponent(query), headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) continue;
      const data = await response.json();
      const stores = (data.elements || []).slice(0, 150).map((p) => ({ name: String(p.tags?.brand || p.tags?.name || '').slice(0, 120), mi: milesBetween(lat, lon, p.lat ?? p.center?.lat, p.lon ?? p.center?.lon) })).filter((p) => p.name && Number.isFinite(p.mi) && p.mi <= 15).sort((a, b) => a.mi - b.mi);
      return new Response(JSON.stringify({ ok: true, stores }), { headers: { ...JSON_HEADERS, 'cache-control': 'private, max-age=600' } });
    } catch {}
    return json({ ok: false, error: 'Nearby store lookup is unavailable' }, 502);
  }
  if (url.pathname === '/api/fun/geo') {
    const zip = String(url.searchParams.get('zip') || '').replace(/[^0-9]/g, '').slice(0, 5);
    if (zip.length !== 5) return json({ ok: false, error: 'zip required' }, 400);
    try {
      const r = await fetchT('https://api.zippopotam.us/us/' + zip, {}, 6000);
      if (r.ok) { const d = await r.json(); const p = d.places?.[0]; if (p) return json({ ok: true, lat: Number(p.latitude), lon: Number(p.longitude), label: `${p['place name']}, ${p['state abbreviation']} ${zip}`, source: 'zippopotam' }); }
    } catch {}
    try {
      const r = await fetchT(`https://nominatim.openstreetmap.org/search?postalcode=${zip}&country=us&format=jsonv2&limit=1`, {}, 6000);
      const d = r.ok ? await r.json() : []; if (d[0]) return json({ ok: true, lat: Number(d[0].lat), lon: Number(d[0].lon), label: zip, source: 'nominatim' });
    } catch {}
    return json({ ok: false, error: 'zip not found' }, 404);
  }
  FUN_BUDGET.n = 40; FUN_TRACE.length = 0;
  if (url.pathname === '/api/fun/places') {
    const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json({ ok: false, error: 'lat/lon required' }, 400);
    const r = Math.max(1, Math.min(50, Math.round(Number(url.searchParams.get('r')) || 10)));
    const cats = String(url.searchParams.get('cats') || '').split(',').filter((c, i, a) => FUN_SERVER_CATS[c] && a.indexOf(c) === i).slice(0, 30);
    if (!cats.length) return json({ ok: false, error: 'cats required' }, 400);
    // a ~1 km grid, so nearby searches share the cache and an exact location never lands in a key
    const glat = Math.round(lat * 100) / 100, glon = Math.round(lon * 100) / 100;
    funSearch.nocache = false;
    const { places, sources, errors, pending } = await funSearch(env, cats, glat, glon, r);
    return new Response(JSON.stringify({ ok: true, lat: glat, lon: glon, r, places, sources, errors, pending, trace: url.searchParams.get('debug') ? FUN_TRACE : undefined }), { headers: { ...JSON_HEADERS, 'cache-control': 'private, max-age=600' } });
  }
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // /api/walmart/resolve?u=<short link> — follows a walmrt.us / goto.walmart.com share link's
    // redirects (which a browser page can't read) and returns the walmart.com product link.
    if (url.pathname === '/api/walmart/resolve') {
      let u = String(url.searchParams.get('u') || '').trim();
      if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
      const okHost = (h) => /^(walmrt\.us|wmt\.co|goto\.walmart\.com|(www\.|affil\.)?walmart\.com)$/i.test(h);
      try {
        for (let hop = 0; hop < 6; hop++) {
          const h = new URL(u);
          if (!okHost(h.hostname)) return json({ ok: false, error: 'not a walmart link' }, 400);
          if (/\/ip\/(?:[^/?#]+\/)?\d{5,13}/.test(h.pathname)) return json({ ok: true, url: u });
          const r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) HomeBase/1.2' } });
          const loc = r.headers.get('location');
          if (!loc) return json({ ok: false, error: 'no product link found', status: r.status }, 404);
          u = new URL(loc, u).toString();
        }
      } catch (e) { return json({ ok: false, error: 'could not open that link' }, 502); }
      return json({ ok: false, error: 'too many redirects' }, 508);
    }
    // /api/walmart/search?q=<item name> — reads Walmart's public search page and returns the top
    // products (item id, name, image, price), so a list item can be matched with no manual lookup.
    // Sponsored results are listed after organic ones. Cached at the edge for 6 hours.
    if (url.pathname === '/api/walmart/search') {
      const q = String(url.searchParams.get('q') || '').trim().slice(0, 80);
      if (!q) return json({ ok: false, error: 'q required' }, 400);
      const cache = typeof caches !== 'undefined' ? caches.default : null;
      const ck = new Request('https://home-base.cache/wm-search?q=' + encodeURIComponent(q.toLowerCase()));
      if (cache) { try { const hit = await cache.match(ck); if (hit) return hit; } catch {} }
      let r, html;
      try {
        r = await fetch('https://www.walmart.com/search?q=' + encodeURIComponent(q), { headers: {
          'user-agent': 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
          'accept': 'text/html,application/xhtml+xml', 'accept-language': 'en-US,en;q=0.9' } });
        html = await r.text();
      } catch (e) { return json({ ok: false, error: 'walmart unreachable' }, 502); }
      const items = parseWalmartSearch(html);
      if (!items.length) return json({ ok: false, error: 'no results read', status: r.status, blocked: r.status >= 400 || /captcha|Access Denied|Robot or human/i.test(html.slice(0, 20000)) }, 502);
      const res = new Response(JSON.stringify({ ok: true, q, items: items.slice(0, 8) }), { headers: { ...JSON_HEADERS, 'cache-control': 'public, max-age=21600' } });
      if (cache) { try { await cache.put(ck, res.clone()); } catch {} }
      return new Response(res.body, { headers: JSON_HEADERS });
    }
    if (url.pathname.startsWith('/api/fun/')) { const r = await handleFun(url, env); if (r) return r; }
    if (url.pathname === '/api/health') {
      return json({ ok: true, sync: !!storage(env) });
    }
    // /api/vault/<id>          GET read · PUT write (baseRev = optimistic lock, create = must not exist) · DELETE (baseRev required)
    // /api/vault/<id>/retire   POST {baseRev} — the passcode was changed: the encrypted data is removed and a
    //                          tombstone stays, so devices still on the old passcode are told (410 / retired:true)
    //                          instead of silently re-creating an old copy.
    const m = url.pathname.match(/^\/api\/vault\/([a-f0-9]{64})(\/retire)?$/);
    if (m) {
      const DATA = storage(env);
      if (!DATA) return json({ ok: false, error: 'sync storage not bound' }, 503);
      const key = 'vault:' + m[1];
      const readPrev = async () => { const raw = await DATA.get(key); return raw ? JSON.parse(raw) : null; };
      const readBody = async () => {
        const text = await request.text();
        if (text.length > MAX_BYTES) return { error: json({ ok: false, error: 'too large' }, 413) };
        try { return { body: text ? JSON.parse(text) : {} }; } catch { return { error: json({ ok: false, error: 'bad json' }, 400) }; }
      };
      const gone = (prev) => json({ ok: false, retired: true, retiredAt: prev.retiredAt, error: 'passcode changed' }, 410);
      if (m[2]) {
        if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
        const { body, error } = await readBody(); if (error) return error;
        const prev = await readPrev();
        if (!prev) return json({ ok: false, error: 'no such vault' }, 404);
        if (prev.retired) return json({ ok: true, retired: true, retiredAt: prev.retiredAt, already: true });
        if (typeof body.baseRev !== 'number') return json({ ok: false, error: 'baseRev required' }, 400);
        if (prev.rev !== body.baseRev) return json({ ok: false, conflict: true, current: prev }, 409);
        const tomb = { ok: true, exists: false, retired: true, retiredAt: new Date().toISOString(), rev: prev.rev + 1 };
        await DATA.put(key, JSON.stringify(tomb));
        return json({ ok: true, retired: true, retiredAt: tomb.retiredAt });
      }
      if (request.method === 'GET') {
        const raw = await DATA.get(key);
        if (!raw) return json({ ok: true, exists: false });
        return new Response(raw, { headers: JSON_HEADERS });
      }
      if (request.method === 'PUT') {
        const { body, error } = await readBody(); if (error) return error;
        if (typeof body.iv !== 'string' || typeof body.data !== 'string' || typeof body.rev !== 'number') {
          return json({ ok: false, error: 'bad shape' }, 400);
        }
        const prev = await readPrev();
        if (prev && prev.retired) return gone(prev);
        if (prev && body.create === true) return json({ ok: false, conflict: true, exists: true, current: prev }, 409);
        if (prev && typeof body.baseRev === 'number' && prev.rev !== body.baseRev) {
          return json({ ok: false, conflict: true, current: prev }, 409);
        }
        const stored = { ok: true, exists: true, rev: (prev ? prev.rev : 0) + 1, iv: body.iv, data: body.data, savedAt: new Date().toISOString() };
        await DATA.put(key, JSON.stringify(stored));
        return json({ ok: true, rev: stored.rev, savedAt: stored.savedAt });
      }
      if (request.method === 'DELETE') {
        // Only used to roll back a half-finished passcode change (the new vault), so it needs the exact rev.
        const { body, error } = await readBody(); if (error) return error;
        const prev = await readPrev();
        if (!prev) return json({ ok: true, deleted: false });
        if (prev.retired) return gone(prev);
        if (typeof body.baseRev !== 'number' || prev.rev !== body.baseRev) return json({ ok: false, conflict: true, current: prev }, 409);
        await DATA.delete(key);
        return json({ ok: true, deleted: true });
      }
      return json({ ok: false, error: 'method' }, 405);
    }
    if (url.pathname.startsWith('/api/')) return json({ ok: false, error: 'not found' }, 404);
    return env.ASSETS.fetch(request);
  },
};
