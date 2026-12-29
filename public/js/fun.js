import { _t } from './i18n.js';
// Fun: places to go, for anyone. Pure helpers (no DOM), tested in test/fun.test.mjs.
// Places come from /api/fun/places (OpenStreetMap). OSM has no prices or age ratings, so both are
// estimates by the type of place, and the app says so.

// Category ids match FUN_SERVER_CATS in _worker.js.
export const FUN_CATS = [
  ['parks', '🛝', _t('Parks & playgrounds')],
  ['nature', '🌿', _t('Nature, trails & gardens')],
  ['water', '🏖️', _t('Beaches, lakes & boating')],
  ['animals', '🦒', _t('Zoos, aquariums & farms')],
  ['museums', '🏛️', _t('Museums & science centers')],
  ['libraries', '📚', _t('Libraries & story time')],
  ['indoor', '🧸', _t('Indoor play & trampolines')],
  ['arcade', '🎳', _t('Bowling, arcades & games')],
  ['shows', '🎭', _t('Movies, theater & live music')],
  ['sports', '⛸️', _t('Sports, pools & rinks')],
  ['classes', '💃', _t('Classes, dance & yoga')],
  ['arts', '🖌️', _t('Art studios & pottery')],
  ['amusement', '🎢', _t('Amusement & water parks')],
  ['seasonal', '🎃', _t('Farms, fairs & seasonal')],
  ['sights', '📸', _t('Sights & attractions')],
  ['riding', '🐴', _t('Horseback riding')],
  ['treats', '🍦', _t('Ice cream, desserts & cafés')],
  ['date', '🍷', _t('Restaurants & date night')],
  ['wineries', '🍇', _t('Wineries & breweries')],
  ['spa', '💆', _t('Spas')],
  ['kosher', '🍽️', _t('Kosher food')],
];
// Kosher food shows only with Kosher / Jewish features on.
export const DISTANCES = [5, 10, 25, 50];
export const PRICES = ['free', 1, 2, 3, 4, 5];
export const priceLabel = (p) => (p === 'free' ? _t('Free') : typeof p === 'number' ? '$'.repeat(p) : '–');

// The main OSM tag value of a place ("playground", "museum", "bar", …).
export function kindOf(tags = {}) {
  if (tags.brand_hit && tags.leisure) return tags.leisure;
  if (tags.sport && ['sports_centre', 'pitch', 'track', 'fitness_centre', 'stadium'].includes(tags.leisure)) return tags.sport.split(';')[0];
  if (tags.zoo === 'petting_zoo') return 'petting_zoo';
  if (tags['diet:kosher'] && tags.amenity) return tags.amenity;
  return tags.leisure || tags.tourism || tags.amenity || tags.craft || tags.shop || tags.natural || tags.attraction || tags.historic || tags.man_made || tags.landuse || tags.boundary || '';
}
// Estimated price ($ to $$$$$) and suitable ages [min, max] by type of place. max 99 = no upper limit.
// Adult-only kinds (bars, nightclubs) are 21+.
const KIND = {
  playground: { p: 'free', a: [1, 12], in: false }, park: { p: 'free', a: [0, 99], in: false },
  nature_reserve: { p: 'free', a: [0, 99], in: false }, garden: { p: 'free', a: [0, 99], in: false }, picnic_site: { p: 'free', a: [0, 99], in: false }, beach: { p: 'free', a: [0, 99], in: false },
  library: { p: 'free', a: [0, 99], in: true },
  indoor_play: { p: 2, a: [1, 8], in: true }, trampoline_park: { p: 2, a: [3, 17], in: true }, trampoline: { p: 2, a: [3, 17], in: true }, amusement_arcade: { p: 2, a: [5, 99], in: true },
  museum: { p: 2, a: [4, 99], in: true }, planetarium: { p: 2, a: [5, 99], in: true }, gallery: { p: 'free', a: [8, 99], in: true },
  zoo: { p: 2, a: [0, 99], in: false }, aquarium: { p: 2, a: [0, 99], in: true }, petting_zoo: { p: 1, a: [1, 12], in: false },
  music_school: { p: 3, a: [4, 99], in: true }, dancing_school: { p: 3, a: [3, 99], in: true }, dance: { p: 2, a: [3, 99], in: true }, language_school: { p: 3, a: [4, 99], in: true }, martial_arts: { p: 3, a: [4, 99], in: true }, gymnastics: { p: 3, a: [2, 17], in: true },
  ice_rink: { p: 1, a: [4, 99], in: true }, bowling_alley: { p: 2, a: [4, 99], in: true }, miniature_golf: { p: 1, a: [4, 99], in: false }, water_park: { p: 3, a: [2, 99], in: false }, climbing: { p: 2, a: [6, 99], in: true }, swimming: { p: 1, a: [0, 99], in: true }, golf_course: { p: 3, a: [10, 99], in: false },
  arts_centre: { p: 2, a: [4, 99], in: true }, pottery: { p: 2, a: [5, 99], in: true }, craft: { p: 2, a: [5, 99], in: true }, art: { p: 2, a: [8, 99], in: true },
  cinema: { p: 2, a: [3, 99], in: true }, theatre: { p: 3, a: [5, 99], in: true }, theme_park: { p: 4, a: [3, 99], in: false }, escape_game: { p: 3, a: [12, 99], in: true },
  farm: { p: 1, a: [0, 99], in: false }, maze: { p: 1, a: [3, 99], in: false },
  bar: { p: 2, a: [21, 99], in: true, adult: true }, pub: { p: 2, a: [21, 99], in: true, adult: true }, nightclub: { p: 3, a: [21, 99], in: true, adult: true }, wine: { p: 2, a: [21, 99], in: true, adult: true },
  restaurant: { p: 2, a: [0, 99], in: true }, biergarten: { p: 2, a: [21, 99], in: false, adult: true }, adult_gaming_centre: { p: 2, a: [21, 99], in: true, adult: true },
  dog_park: { p: 'free', a: [0, 99], in: false }, protected_area: { p: 'free', a: [0, 99], in: false }, beach_resort: { p: 2, a: [0, 99], in: false }, marina: { p: 'free', a: [0, 99], in: false }, boat_rental: { p: 3, a: [6, 99], in: false }, fishing: { p: 'free', a: [4, 99], in: false },
  animal: { p: 1, a: [0, 99], in: false }, karting: { p: 3, a: [8, 99], in: false }, laser_tag: { p: 2, a: [6, 99], in: true },
  music_venue: { p: 3, a: [12, 99], in: true }, concert_hall: { p: 3, a: [6, 99], in: true },
  swimming_pool: { p: 1, a: [0, 99], in: false }, roller_skating: { p: 1, a: [4, 99], in: true }, skateboard: { p: 'free', a: [6, 99], in: false }, sports_centre: { p: 2, a: [3, 99], in: true },
  stadium: { p: 3, a: [3, 99], in: false }, pitch: { p: 'free', a: [3, 99], in: false }, track: { p: 'free', a: [3, 99], in: false }, fitness_centre: { p: 2, a: [16, 99], in: true },
  yoga: { p: 2, a: [6, 99], in: true }, karate: { p: 3, a: [4, 99], in: true }, prep_school: { p: 3, a: [6, 17], in: true }, painter: { p: 2, a: [5, 99], in: true },
  amusement_ride: { p: 3, a: [3, 99], in: false }, roller_coaster: { p: 3, a: [8, 99], in: false }, orchard: { p: 1, a: [0, 99], in: false }, farmyard: { p: 1, a: [0, 99], in: false }, marketplace: { p: 'free', a: [0, 99], in: false }, fairground: { p: 2, a: [0, 99], in: false },
  attraction: { p: null, a: [0, 99], in: false }, viewpoint: { p: 'free', a: [0, 99], in: false }, castle: { p: 2, a: [4, 99], in: true }, lighthouse: { p: 1, a: [4, 99], in: false }, monument: { p: 'free', a: [0, 99], in: false }, memorial: { p: 'free', a: [6, 99], in: false },
  horse_riding: { p: 3, a: [6, 99], in: false }, equestrian: { p: 3, a: [6, 99], in: false },
  ice_cream: { p: 1, a: [0, 99], in: true }, confectionery: { p: 1, a: [0, 99], in: true }, chocolate: { p: 1, a: [0, 99], in: true }, pastry: { p: 1, a: [0, 99], in: true },
  winery: { p: 2, a: [21, 99], in: true, adult: true }, brewery: { p: 2, a: [21, 99], in: true, adult: true }, distillery: { p: 2, a: [21, 99], in: true, adult: true }, vineyard: { p: 2, a: [21, 99], in: false, adult: true },
  spa: { p: 4, a: [16, 99], in: true }, sauna: { p: 3, a: [16, 99], in: true }, massage: { p: 3, a: [16, 99], in: true }, beauty: { p: 4, a: [16, 99], in: true }, cafe: { p: 1, a: [0, 99], in: true }, fast_food: { p: 1, a: [0, 99], in: true }, bakery: { p: 1, a: [0, 99], in: true },
};
export function placeInfo(place) {
  const tags = place.tags || {};
  const kind = kindOf(tags);
  const k = KIND[kind] || null;
  let price = null, priceKnown = false;
  if (tags.fee === 'no') { price = 'free'; priceKnown = true; }
  else if (k) { price = k.p; priceKnown = price === 'free' && !tags.fee; }  // public parks/playgrounds/libraries: free
  if (tags.fee === 'yes' && price === 'free') { price = 1; priceKnown = false; }
  let ages = k ? [...k.a] : null;
  const name = place.name || '';
  if (/child|kid|tot|toddler/i.test(name) && ages && ages[1] === 99) ages = [Math.min(ages[0], 1), 10];
  const minAge = parseInt(tags.min_age, 10);
  if (minAge > 0) ages = [minAge, ages ? ages[1] : 99];
  return { kind, price, priceKnown, ages, indoor: k ? !!k.in : tags.indoor === 'yes' || tags.building != null, adult: !!(k && k.adult) || (ages && ages[0] >= 21) };
}
export function priceText(info) {
  if (info.price == null) return '–';
  return info.price === 'free' ? _t('Free') : priceLabel(info.price);
}
export function agesText(ages) {
  if (!ages) return '';
  const [a, b] = ages;
  if (a >= 21) return '21+';
  if (a <= 0 && b >= 99) return _t('All ages');
  if (b >= 99) return _t('Ages {0}+', a);
  return _t('Ages {0}–{1}', a, b);
}

// A person's age in years (decimal): birthdate (YYYY-MM-DD) wins, else the free-text age
// ("3", "3.5", "3 1/2", "18 months", "2y 6m"). Null when unknown.
export function ageYears(m, on = new Date()) {
  if (m && m.birthdate && /^\d{4}-\d{2}-\d{2}$/.test(m.birthdate)) {
    const [y, mo, d] = m.birthdate.split('-').map(Number);
    const ms = on - new Date(y, mo - 1, d);
    return ms >= 0 ? Math.floor((ms / (365.2425 * 864e5)) * 10) / 10 : null;
  }
  return parseAge(m && m.age);
}
export function parseAge(s) {
  s = String(s || '').trim().toLowerCase();
  if (!s) return null;
  let m;
  if ((m = /^(\d+(?:\.\d+)?)\s*(?:m|mo|mos|month|months)\b/.exec(s))) return Math.round((Number(m[1]) / 12) * 10) / 10;
  if ((m = /^(\d+)\s*(?:y|yr|yrs|years?)?\s*(?:,|and)?\s*(\d+)\s*(?:m|mo|mos|months?)\b/.exec(s))) return Math.round((Number(m[1]) + Number(m[2]) / 12) * 10) / 10;
  if ((m = /^(\d+)\s+(\d)\/(\d)/.exec(s))) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  if ((m = /^(\d+)\s*(?:½)/.exec(s))) return Number(m[1]) + 0.5;
  if ((m = /^(\d+(?:\.\d+)?)/.exec(s))) return Number(m[1]);
  return null;
}
export function ageLabel(y) {
  if (y == null) return '';
  if (y < 2) return _t('{0} mo', Math.round(y * 12));
  return Number.isInteger(y) ? `${y}` : `${Math.floor(y)}½`.replace(/½$/, (y % 1 >= 0.25 && y % 1 < 0.75) ? '½' : '') ;
}

// Does a place suit this group? ages = the ages coming (empty = no age filter); adults = date night.
// Filter + sort the server's places for the screen.
export function funFilter(places, f) {
  const prices = new Set(f.prices || []);
  const io = f.io || (f.indoorOnly ? 'indoor' : 'any');
  return places.map((p) => ({ ...p, info: placeInfo(p) }))
    .filter((p) => !f.cats || !f.cats.length || (p.cats || [p.cat]).some((c) => f.cats.includes(c)))
    .filter((p) => !prices.size || prices.has(p.info.price))
    .filter((p) => io === 'any' || (io === 'indoor' ? p.info.indoor : !p.info.indoor))
    .sort((a, b) => (a.mi ?? 1e9) - (b.mi ?? 1e9));
}
export function milesBetween(a, b, c, d) {
  const R = 3958.8, rad = Math.PI / 180;
  const x = Math.sin(((c - a) * rad) / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(((d - b) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}
export function mapsUrl(p, apple = false) {
  const q = [p.name, p.address].filter(Boolean).join(', ');
  return apple
    ? `https://maps.apple.com/?q=${encodeURIComponent(p.name)}&ll=${p.lat},${p.lon}${p.address ? '&address=' + encodeURIComponent(p.address) : ''}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q || `${p.lat},${p.lon}`)}`;
}

// Open-Meteo daily forecast → is rain or snow likely on a day? (WMO codes 51–67 drizzle/rain,
// 71–86 snow, 95–99 storms, or a 50%+ chance of precipitation.)
export function wetDay(daily, day) {
  if (!daily || !daily.time) return null;
  const i = daily.time.indexOf(day); if (i < 0) return null;
  const code = daily.weather_code?.[i] ?? daily.weathercode?.[i];
  const pp = daily.precipitation_probability_max?.[i];
  const wet = (code >= 51 && code <= 67) || (code >= 71 && code <= 86) || code >= 95 || (pp != null && pp >= 50);
  const snow = code >= 71 && code <= 86;
  return { wet, snow, code, chance: pp ?? null };
}
// "Free this weekend": the coming Saturday and Sunday (today included when it is the weekend).
// With Kosher on, Shabbos is out, so it is Sunday only.
export function weekendDays(todayIso, kosherOn) {
  const d = new Date(todayIso + 'T12:00:00');
  const dow = d.getDay();
  const add = (n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const sun = add(dow === 0 ? 0 : 7 - dow);
  if (kosherOn) return [sun];
  const sat = dow === 0 ? null : add(6 - dow);
  return sat ? [sat, sun] : [sun];
}

// ---- Filter bar (Fun tab): one row of chips, one per filter; tapping a chip opens only that filter's options.
// No audience step (kids / date night / ages): results are for anyone. Pure helpers, tested in test/fun.test.mjs.
export const FUN_BAR_KEYS = ['cat', 'price', 'dist', 'when', 'io'];
export const FUN_DEFAULT_R = 10;
const FUN_BAR_NAMES = { cat: _t('Category'), price: _t('Price'), dist: _t('Distance'), when: _t('When'), io: _t('Indoor or outdoor') };
export const IO_LABELS = { any: _t('Indoor and outdoor'), indoor: _t('Indoor only'), outdoor: _t('Outdoor only') };
export const priceName = (p) => (p === 'free' ? _t('Free') : priceLabel(p));
// Saved filters from older versions: drop the audience fields, keep the rest.
export function funMigrate(saved = {}) {
  const s = { ...(saved || {}) };
  for (const k of ['mode', 'who', 'ageMin', 'ageMax']) delete s[k];
  if (!Array.isArray(s.prices)) s.prices = [];
  if (s.cats != null && !Array.isArray(s.cats)) s.cats = null;
  if (s.view === 'free') s.view = 'all';
  if (s.indoor === true) s.indoor = 'indoor'; else if (s.indoor === false) s.indoor = 'any';
  if (!['any', 'indoor', 'outdoor'].includes(s.indoor)) s.indoor = null;
  if (!DISTANCES.includes(Number(s.r))) s.r = FUN_DEFAULT_R; else s.r = Number(s.r);
  return s;
}
// Opening a chip closes any other; tapping the open chip closes it.
export const funOpenNext = (cur, key) => (cur === key ? null : key);
// ctx: { cats: [[id, icon, label]] (kosher-gated), days: [iso…], dayLabel(iso), today: iso, wet: bool }
export function funIo(s, ctx = {}) { return s.indoor || (ctx.wet ? 'indoor' : 'any'); }
export function funBar(s, ctx = {}) {
  const catIds = (ctx.cats || []).map(([k]) => k);
  const cats = s.cats == null ? null : s.cats.filter((c) => catIds.includes(c));
  const catName = (id) => { const c = (ctx.cats || []).find(([k]) => k === id); return c ? c[2] : id; };
  const io = funIo(s, ctx);
  const day = s.day && s.day !== ctx.today ? s.day : '';
  const out = [];
  out.push(cats && cats.length ? { key: 'cat', active: true, label: _t('Category: {0}{1}', catName(cats[0]), cats.length > 1 ? ' ' + _t('+ {0} more', cats.length - 1) : '') } : { key: 'cat', active: false, label: _t('Category: All') });
  out.push((s.prices || []).length ? { key: 'price', active: true, label: _t('Price: {0}', s.prices.map(priceName).join(', ')) } : { key: 'price', active: false, label: FUN_BAR_NAMES.price });
  out.push(s.r !== FUN_DEFAULT_R || s.useLoc ? { key: 'dist', active: true, label: _t('Distance: {0} miles{1}', s.r, s.useLoc ? ' ' + _t('from you') : '') } : { key: 'dist', active: false, label: FUN_BAR_NAMES.dist });
  out.push(day ? { key: 'when', active: true, label: _t('When: {0}', ctx.dayLabel ? ctx.dayLabel(day) : day) } : { key: 'when', active: false, label: FUN_BAR_NAMES.when });
  out.push(io !== 'any' ? { key: 'io', active: true, label: IO_LABELS[io] } : { key: 'io', active: false, label: FUN_BAR_NAMES.io });
  return out;
}
export const funIsSet = (s) => !!((s.cats && s.cats.length) || (s.prices || []).length || s.r !== FUN_DEFAULT_R || s.useLoc || s.day || (s.indoor && s.indoor !== null) || s.view === 'saved');
export function funOptions(key, s, ctx = {}) {
  const io = funIo(s, ctx);
  const day = s.day || ctx.today;
  if (key === 'cat') return [{ v: 'all', label: _t('All'), sel: s.cats == null || !s.cats.length }, ...(ctx.cats || []).map(([k, ic, l]) => ({ v: k, icon: ic, label: l, sel: !!(s.cats && s.cats.length === 1 && s.cats[0] === k) }))];
  if (key === 'price') return [{ v: 'any', label: _t('Any price'), sel: !(s.prices || []).length }, ...PRICES.map((p) => ({ v: String(p), label: priceName(p), sel: (s.prices || []).length === 1 && s.prices[0] === p }))];
  if (key === 'dist') return [...DISTANCES.map((d) => ({ v: String(d), label: _t('{0} miles', d), sel: s.r === d })), { v: 'loc', label: s.useLoc ? _t('Use the zip code instead') : _t('From my location'), sel: false, loc: true }];
  if (key === 'when') return (ctx.days || []).map((d) => ({ v: d, label: ctx.dayLabel ? ctx.dayLabel(d) : d, sel: d === day }));
  if (key === 'io') return Object.entries(IO_LABELS).map(([v, label]) => ({ v, label, sel: io === v }));
  return [];
}
// Apply one picked option; returns the new state (the caller saves and re-renders).
export function funApply(s, key, v, ctx = {}) {
  const n = { ...s, shown: 30 };
  if (key === 'cat') n.cats = v === 'all' ? null : [v];
  else if (key === 'price') n.prices = v === 'any' ? [] : [v === 'free' ? 'free' : Number(v)];
  else if (key === 'dist') { if (v !== 'loc') n.r = Number(v); }
  else if (key === 'when') { n.day = v === ctx.today ? '' : v; }
  else if (key === 'io') n.indoor = v === 'any' && !ctx.wet ? null : v;
  if (key !== 'when' && n.view === 'saved') n.view = 'all';
  return n;
}
export const funClear = (s) => ({ ...s, cats: null, prices: [], r: FUN_DEFAULT_R, useLoc: false, day: '', indoor: null, view: 'all', shown: 30 });

// One Filter button (Esti, Dec 19: "Fun should be option 3 but be a single filter button that includes all filter
// options"): the number on the button = how many filters are set (Saved only counts as one).
export const funActiveCount = (s, ctx = {}) => funBar(s, ctx).filter((c) => c.active).length + (s && s.view === 'saved' ? 1 : 0);
export const funFilterLabel = (n) => (n > 0 ? _t('Filter ({0})', n) : _t('Filter'));
export const FUN_PANEL_NAMES = { dist: _t('Distance'), cat: _t('Categories'), price: _t('Price'), when: _t('When'), io: _t('Indoor or outdoor') };
