import { plainSource } from './plain-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fun from '../public/js/fun.js';
import { FUN_SERVER_CATS, selMatches, catsOf, placeFromOsm, placeFromNominatim, dedupePlaces, overpassMulti, handleFun } from '../src/lib/homebase-worker.server.js';
import { mergeDocs, COLLECTIONS } from '../public/js/store.js';

test('category ids match between the app and the server route', () => {
  assert.deepEqual(fun.FUN_CATS.map(([k]) => k).sort(), Object.keys(FUN_SERVER_CATS).sort());
});
test('price shows dollar signs only, Free, or a dash', () => {
  assert.equal(fun.priceLabel(1), '$'); assert.equal(fun.priceLabel(5), '$$$$$'); assert.equal(fun.priceLabel('free'), 'Free'); assert.equal(fun.priceLabel(null), '–');
  const play = fun.placeInfo({ name: 'Winslow Park Playground', tags: { leisure: 'playground' } });
  assert.equal(fun.priceText(play), 'Free'); assert.equal(play.priceKnown, true);
  const museum = fun.placeInfo({ name: 'Cleveland Museum of Art', tags: { tourism: 'museum', fee: 'no' } });
  assert.equal(fun.priceText(museum), 'Free'); assert.equal(museum.priceKnown, true);
  const paid = fun.placeInfo({ name: 'Natural History', tags: { tourism: 'museum', fee: 'yes' } });
  assert.equal(fun.priceText(paid), '$$'); assert.equal(paid.priceKnown, false);
  const unknown = fun.placeInfo({ name: 'Somewhere', tags: { amenity: 'townhall' } });
  assert.equal(fun.priceText(unknown), '–');
  for (const p of [play, museum, paid, unknown]) assert.match(fun.priceText(p), /^(Free|\$+|–)$/);
});
test('ages: birthdate, free text, months', () => {
  const on = new Date(2026, 10, 6);
  assert.equal(fun.ageYears({ birthdate: '2025-05-06' }, on), 1.5);
  assert.equal(fun.ageYears({ birthdate: '2023-05-06' }, on), 3.5);
  assert.equal(fun.parseAge('3'), 3); assert.equal(fun.parseAge('3.5'), 3.5); assert.equal(fun.parseAge('3 1/2'), 3.5); assert.equal(fun.parseAge('3½'), 3.5);
  assert.equal(fun.parseAge('18 months'), 1.5); assert.equal(fun.parseAge('2y 6m'), 2.5); assert.equal(fun.parseAge(''), null);
  assert.equal(fun.ageYears({ age: '7' }), 7); assert.equal(fun.ageYears({}), null);
});
test('filter by price, category, indoor or outdoor; everything for anyone (21+ places included); sorted by distance', () => {
  const places = [
    { id: 'a', name: 'Far park', mi: 9, cat: 'parks', tags: { leisure: 'park' } },
    { id: 'b', name: 'Near play', mi: 2, cat: 'indoor', tags: { leisure: 'indoor_play' } },
    { id: 'c', name: 'Bar', mi: 1, cat: 'date', tags: { amenity: 'bar' } },
    { id: 'd', name: 'Theatre', mi: 3, cat: 'date', tags: { amenity: 'theatre' } },
  ];
  assert.deepEqual(fun.funFilter(places, {}).map((p) => p.id), ['c', 'b', 'd', 'a']);
  assert.deepEqual(fun.funFilter(places, { cats: ['parks', 'indoor'] }).map((p) => p.id), ['b', 'a']);
  assert.deepEqual(fun.funFilter(places, { cats: ['parks', 'indoor'], prices: ['free'] }).map((p) => p.id), ['a']);
  assert.deepEqual(fun.funFilter(places, { cats: ['date'], prices: [2, 3] }).map((p) => p.id), ['c', 'd']);
  assert.deepEqual(fun.funFilter(places, { cats: ['parks', 'indoor'], io: 'indoor' }).map((p) => p.id), ['b']);
  assert.deepEqual(fun.funFilter(places, { cats: ['parks', 'indoor'], io: 'outdoor' }).map((p) => p.id), ['a']);
  assert.deepEqual(fun.funFilter(places, { cats: ['parks', 'indoor'], indoorOnly: true }).map((p) => p.id), ['b']);
});
test('Fun: the audience modes are gone (no With kids, Date night or ages); old saved choices still load', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../public/js/app.js', import.meta.url), 'utf8');
  const v = app.slice(app.indexOf('// ---------------------------------------------------------------- fun'), app.indexOf('function funRow') > 0 ? app.indexOf('\n}', app.indexOf('function viewFun')) : undefined);
  for (const gone of ['With kids', 'Date night', 'fun-mode', 'fun-who', 'fun-amin', 'fun-amax', 'Who’s coming', 'funAges', 's.mode']) assert.ok(!app.includes(gone), `${gone} should be gone`);
  assert.ok(!('suits' in fun) && !('DATE_CATS' in fun));
  assert.ok(v.includes('fun-bar'));
  const old = fun.funMigrate({ v: 2, mode: 'date', who: ['k1'], ageMin: '2', ageMax: '5', r: 25, cats: ['parks'], prices: ['free', 2], useLoc: false, view: 'free', indoor: true });
  for (const k of ['mode', 'who', 'ageMin', 'ageMax']) assert.ok(!(k in old), k);
  assert.equal(old.r, 25); assert.deepEqual(old.cats, ['parks']); assert.deepEqual(old.prices, ['free', 2]); assert.equal(old.view, 'all'); assert.equal(old.indoor, 'indoor');
  assert.equal(fun.funMigrate(null).r, 10); assert.equal(fun.funMigrate({ r: 7, prices: 'x' }).r, 10); assert.deepEqual(fun.funMigrate({ prices: 'x' }).prices, []);
});
test('Fun filter bar: one chip per filter, one filter open at a time, a pick applies and labels the chip, Clear resets', () => {
  const cats = fun.FUN_CATS.filter(([k]) => k !== 'kosher');
  const ctx = { cats, today: '2026-11-08', days: ['2026-11-08', '2026-11-09', '2026-11-10'], dayLabel: (d) => (d === '2026-11-08' ? 'Today' : d === '2026-11-09' ? 'Tomorrow' : 'Tuesday, Nov 10'), wet: false };
  let s = fun.funMigrate({});
  s = { ...s, cats: null, prices: [], useLoc: false, day: '', indoor: null, view: 'all' };
  const bar = fun.funBar(s, ctx);
  assert.deepEqual(bar.map((c) => c.key), fun.FUN_BAR_KEYS);
  assert.deepEqual(bar.map((c) => c.label), ['Category: All', 'Price', 'Distance', 'When', 'Indoor or outdoor']);
  assert.ok(bar.every((c) => !c.active)); assert.equal(fun.funIsSet(s), false);
  // only one open at a time; the same chip again closes it
  let open = null;
  open = fun.funOpenNext(open, 'price'); assert.equal(open, 'price');
  open = fun.funOpenNext(open, 'dist'); assert.equal(open, 'dist');
  open = fun.funOpenNext(open, 'dist'); assert.equal(open, null);
  // each chip's options are its own
  assert.deepEqual(fun.funOptions('price', s, ctx).map((o) => o.label), ['Any price', 'Free', '$', '$$', '$$$', '$$$$', '$$$$$']);
  assert.deepEqual(fun.funOptions('dist', s, ctx).map((o) => o.label), ['5 miles', '10 miles', '25 miles', '50 miles', 'From my location']);
  assert.deepEqual(fun.funOptions('io', s, ctx).map((o) => o.label), ['Indoor and outdoor', 'Indoor only', 'Outdoor only']);
  assert.deepEqual(fun.funOptions('when', s, ctx).map((o) => o.label), ['Today', 'Tomorrow', 'Tuesday, Nov 10']);
  assert.equal(fun.funOptions('cat', s, ctx)[0].label, 'All'); assert.ok(!fun.funOptions('cat', s, ctx).some((o) => o.v === 'kosher'));
  assert.ok(fun.funOptions('cat', s, { ...ctx, cats: fun.FUN_CATS }).some((o) => o.v === 'kosher'), 'kosher only when the kosher toggle is on');
  // picks
  s = fun.funApply(s, 'price', 'free', ctx); s = fun.funApply(s, 'cat', 'parks', ctx); s = fun.funApply(s, 'dist', '25', ctx); s = fun.funApply(s, 'when', '2026-11-09', ctx); s = fun.funApply(s, 'io', 'outdoor', ctx);
  assert.deepEqual(s.prices, ['free']); assert.deepEqual(s.cats, ['parks']); assert.equal(s.r, 25); assert.equal(s.day, '2026-11-09'); assert.equal(s.indoor, 'outdoor');
  assert.deepEqual(fun.funBar(s, ctx).map((c) => c.label), ['Category: Parks & playgrounds', 'Price: Free', 'Distance: 25 miles', 'When: Tomorrow', 'Outdoor only']);
  assert.ok(fun.funBar(s, ctx).every((c) => c.active)); assert.equal(fun.funIsSet(s), true);
  // single choice per filter
  s = fun.funApply(s, 'price', '2', ctx); assert.deepEqual(s.prices, [2]);
  s = fun.funApply(s, 'cat', 'all', ctx); assert.equal(s.cats, null);
  // rain picks indoor until someone chooses otherwise
  assert.equal(fun.funIo({ indoor: null }, { wet: true }), 'indoor');
  assert.equal(fun.funApply({ indoor: null }, 'io', 'any', { wet: true }).indoor, 'any');
  // Clear
  const c = fun.funClear(s);
  assert.equal(fun.funIsSet(c), false); assert.ok(fun.funBar(c, ctx).every((x) => !x.active));
});
test('weather: rain or snow likely', () => {
  const daily = { time: ['2026-11-06', '2026-11-07'], weather_code: [3, 63], precipitation_probability_max: [10, 80] };
  assert.equal(fun.wetDay(daily, '2026-11-06').wet, false);
  assert.equal(fun.wetDay(daily, '2026-11-07').wet, true);
  assert.equal(fun.wetDay({ time: ['2026-11-08'], weather_code: [73], precipitation_probability_max: [40] }, '2026-11-08').snow, true);
});
test('free this weekend: Sat+Sun, or Sunday only with Kosher on', () => {
  assert.deepEqual(fun.weekendDays('2026-11-06', false), ['2026-11-07', '2026-11-08']);   // a Friday
  assert.deepEqual(fun.weekendDays('2026-11-06', true), ['2026-11-08']);
  assert.deepEqual(fun.weekendDays('2026-11-08', false), ['2026-11-08']);
});
test('maps links carry the name and address', () => {
  const p = { name: 'Cleveland Museum of Art', address: '11150 East Boulevard, Cleveland, Ohio', lat: 41.5, lon: -81.6 };
  assert.match(fun.mapsUrl(p), /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=Cleveland%20Museum%20of%20Art/);
  assert.match(fun.mapsUrl(p, true), /^https:\/\/maps\.apple\.com\/\?q=Cleveland%20Museum%20of%20Art&ll=41\.5,-81\.6/);
});
test('server: selectors classify OSM tags; private places dropped', () => {
  assert.ok(selMatches('leisure=sports_centre][sport=trampoline', { leisure: 'sports_centre', sport: 'trampoline' }));
  assert.ok(selMatches('"diet:kosher"~"^(yes|only)$"][amenity', { 'diet:kosher': 'only', amenity: 'restaurant' }));
  assert.ok(!selMatches('"diet:kosher"~"^(yes|only)$"][amenity', { 'diet:kosher': 'no', amenity: 'restaurant' }));
  assert.ok(selMatches('name~"kosher",i', { name: 'Unger’s Kosher Bakery' }));
  assert.deepEqual(catsOf({ amenity: 'cinema' }, ['shows', 'date', 'parks']), ['shows']);
  assert.deepEqual(catsOf({ amenity: 'ice_cream' }, ['treats', 'date']), ['treats']);
  assert.deepEqual(catsOf({ leisure: 'pitch', sport: 'skateboard', name: 'Skate park' }, ['sports']), ['sports']);
  assert.deepEqual(catsOf({ craft: 'winery' }, ['wineries']), ['wineries']);
  assert.equal(placeFromOsm({ type: 'node', id: 1, lat: 41, lon: -81, tags: { name: 'Club pool', leisure: 'swimming_pool', access: 'private' } }, 'sports'), null);
  const pl = placeFromOsm({ type: 'way', id: 2, center: { lat: 41.5, lon: -81.55 }, tags: { name: 'Museum', tourism: 'museum', 'addr:housenumber': '1', 'addr:street': 'Wade Oval Dr', 'addr:city': 'Cleveland', 'addr:state': 'OH' } }, 'museums');
  assert.equal(pl.address, '1 Wade Oval Dr, Cleveland, OH'); assert.equal(pl.id, 'w2');
  const nm = placeFromNominatim({ name: 'Zoo', lat: '41.4', lon: '-81.7', osm_type: 'way', osm_id: 5, category: 'tourism', type: 'zoo', address: { house_number: '3900', road: 'Wildlife Way', city: 'Cleveland', state: 'Ohio' }, extratags: { fee: 'yes' } }, 'animals');
  assert.equal(nm.address, '3900 Wildlife Way, Cleveland, Ohio'); assert.equal(nm.tags.fee, 'yes');
  const q = overpassMulti(['parks', 'kosher'], 41.5, -81.55, () => 10);
  assert.match(q, /nwr\[leisure=playground\]\(around:16093,41\.5,-81\.55\);/); assert.match(q, /nwr\["diet:kosher"~"\^\(yes\|only\)\$"\]\[amenity\]/);
});
test('server: dedupe merges the same place and sorts by distance within radius', () => {
  const list = [
    { id: 'n1', name: 'Shaker Lakes', lat: 41.49, lon: -81.57, cat: 'nature', tags: {} },
    { id: 'w1', name: 'Shaker Lakes', lat: 41.4901, lon: -81.5702, cat: 'parks', tags: { leisure: 'park' }, address: 'x' },
    { id: 'n2', name: 'Far', lat: 42.5, lon: -81.55, cat: 'parks', tags: {} },
  ];
  const out = dedupePlaces(list, 41.5008, -81.5516, 10);
  assert.equal(out.length, 1); assert.deepEqual(out[0].cats.sort(), ['nature', 'parks']); assert.equal(out[0].address, 'x');
});
test('server: bad input is refused without any outside call', async () => {
  const r1 = await handleFun(new URL('http://x/api/fun/places?lat=abc&lon=1&cats=parks'), {}); assert.equal(r1.status, 400);
  const r2 = await handleFun(new URL('http://x/api/fun/places?lat=41&lon=-81&cats=nope'), {}); assert.equal(r2.status, 400);
  const r3 = await handleFun(new URL('http://x/api/fun/geo?zip=12'), {}); assert.equal(r3.status, 400);
});
test('sync: funSaved syncs; a collection unknown to this version survives a merge', () => {
  assert.ok(COLLECTIONS.includes('funSaved'));
  const a = { family: {}, members: [], funSaved: [{ id: 'fun:n1', fav: true, updatedAt: 1 }] };
  const b = { family: {}, members: [], futureThing: [{ id: 'z', updatedAt: 2 }] };
  const m = mergeDocs(a, b);
  assert.equal(m.funSaved.length, 1); assert.equal(m.futureThing.length, 1);
});

test('every category has an estimate for its main kinds; 21+ kinds are adult', () => {
  assert.equal(fun.FUN_CATS.length, 21);
  const info = (tags) => fun.placeInfo({ name: 'x', tags });
  for (const tags of [{ craft: 'winery' }, { craft: 'brewery' }, { amenity: 'nightclub' }]) assert.ok(info(tags).adult, JSON.stringify(tags));
  for (const tags of [{ amenity: 'ice_cream' }, { leisure: 'horse_riding' }, { natural: 'beach' }, { sport: 'karting', leisure: 'sports_centre' }, { leisure: 'pitch', sport: 'skateboard' }, { tourism: 'theme_park' }, { leisure: 'spa' }])
    assert.ok(info(tags).ages, JSON.stringify(tags));
  assert.equal(fun.priceText(info({ natural: 'beach' })), 'Free');
  assert.equal(fun.priceText(info({ leisure: 'spa' })), '$$$$');
});

test('UI icons: one line-icon set, no faded emoji in the Menu Bar', async () => {
  const { icon, ICON_NAMES } = await import('../public/js/icons.js');
  for (const n of ['home', 'calendar', 'cart', 'utensils', 'star', 'wallet', 'party', 'ticket', 'settings', 'plus', 'x', 'heart', 'map', 'calendar-plus']) assert.ok(ICON_NAMES.includes(n), n);
  assert.match(icon('home'), /^<svg class="lic" viewBox="0 0 24 24"[^>]*stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/);
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.ok(!/\.tabbar[^{]*\.ic[^{]*\{[^}]*(grayscale|opacity:\s*\.)/.test(css), 'menu bar icons must not be faded');
  const app = plainSource(fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'));
  assert.match(app, /const ROUTES = \[\['home', icon\('home'\)/);
});

test('UI icons: always-rose, and the selected Menu Bar tab is filled + pill + pop (one CSS block)', async () => {
  const { iconFilled, FILLED_NAMES } = await import('../public/js/icons.js');
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  for (const n of ['home', 'calendar', 'cart', 'utensils', 'star', 'wallet', 'party', 'ticket']) {
    assert.ok(FILLED_NAMES.includes(n), 'filled variant for ' + n);
    assert.match(iconFilled(n), /class="lic solid"/);
    assert.match(iconFilled(n), /fill="currentColor"/);
  }
  assert.match(css, /\.lic, \.svg-ic[^{]*\{ color: var\(--accent\); \}/, 'icons are always the accent');
  const block = css.slice(css.indexOf('==== selected Menu Bar tab'));
  assert.match(block, /--sel-pill: linear-gradient\(135deg, var\(--brand-soft\), var\(--shabbos-card-a\)\)/);
  assert.match(block, /@keyframes tab-pop/);
  assert.match(block, /prefers-reduced-motion: reduce\) \{ \.tabbar \.pop \.ic \{ animation: none; \}/);
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(block), 'no hex colors in the selected block');
  const before = css.slice(0, css.indexOf('==== selected Menu Bar tab'));
  assert.ok(!/\.tabbar[^{}]*\[aria-current="page"\][^{}]*\{/.test(before.slice(before.indexOf('}', before.indexOf(':root')))), 'selected-tab rules live only in the one block');
});
