import test from 'node:test';
import assert from 'node:assert/strict';
import { ZMANIM, HAVDALAH, buildZmanim, grouped, nextIndex, isUpcoming, clock, shiftDay, addMin } from '../public/js/zmanim.js';

test('zmanim highlighting: only times still ahead are upcoming, including special times', () => {
  const now = Date.parse('2026-12-20T12:00:00-05:00');
  assert.equal(isUpcoming({ at: '2026-12-20T11:59:00-05:00', special: true }, now), false);
  assert.equal(isUpcoming({ at: '2026-12-20T12:00:00-05:00' }, now), false);
  assert.equal(isUpcoming({ at: '2026-12-20T12:01:00-05:00' }, now), true);
  assert.equal(isUpcoming({ at: '2026-12-19T20:00:00-05:00', special: true }, now), false);
  assert.equal(isUpcoming({ at: '2026-12-21T06:00:00-05:00' }, now), true);
});

// Hebcal's answer for Cleveland 44118 on Friday 2026-11-06 / Shabbos 2026-11-07 (trimmed)
const T = { alotHaShachar: '2026-11-07T05:41:00-05:00', misheyakir: '2026-11-07T06:06:00-05:00', sunrise: '2026-11-07T07:05:00-05:00',
  sofZmanShmaMGA: '2026-11-07T09:01:00-05:00', sofZmanShma: '2026-11-07T09:37:00-05:00', sofZmanTfillaMGA: '2026-11-07T10:04:00-05:00',
  sofZmanTfilla: '2026-11-07T10:28:00-05:00', chatzot: '2026-11-07T12:10:00-05:00', minchaGedola: '2026-11-07T12:35:00-05:00',
  minchaKetana: '2026-11-07T15:07:00-05:00', plagHaMincha: '2026-11-07T16:11:00-05:00', sunset: '2026-11-07T17:14:00-05:00',
  tzeit85deg: '2026-11-07T17:57:00-05:00', chatzotNight: '2026-11-07T00:10:00-05:00', dusk: '2026-11-07T17:43:00-05:00' };
const ITEMS = [{ date: '2026-11-06T16:57:00-05:00', category: 'candles', title: 'Candle lighting: 4:57pm' }, { date: '2026-11-07T17:57:00-05:00', category: 'havdalah', title: 'Havdalah: 5:57pm' }, { date: '2026-11-07', category: 'parashat', title: 'Parashat Chayei Sara' }];

const T2 = { ...T, sofZmanShmaMGA16Point1: '2026-11-07T08:55:00-05:00', sofZmanTfillaMGA16Point1: '2026-11-07T10:00:00-05:00', misheyakirMachmir: '2026-11-07T06:13:00-05:00', tzeit42min: '2026-11-07T17:56:00-05:00', tzeit50min: '2026-11-07T18:04:00-05:00', tzeit72min: '2026-11-07T18:26:00-05:00' };
test('zmanim v2: every requested zman, grouped Morning / Afternoon / Evening, in time order', () => {
  const rows = buildZmanim(T2, [], '2026-11-04');
  const keys = rows.map((r) => r.key);
  for (const k of ['alos72', 'alotHaShachar', 'misheyakirMachmir', 'misheyakir', 'sunrise', 'sofZmanShmaMGA16Point1', 'sofZmanShmaMGA', 'sofZmanShma', 'sofZmanTfillaMGA16Point1', 'sofZmanTfillaMGA', 'sofZmanTfilla', 'chatzot', 'minchaGedola', 'minchaKetana', 'plagHaMincha', 'sunset', 'tzeit85deg', 'tzeit42min', 'tzeit50min', 'tzeit72min', 'chatzotNight']) assert.ok(keys.includes(k), k);
  const gs = grouped(rows); assert.deepEqual(gs.map((g) => g.title), ['Morning', 'Afternoon', 'Evening']);
  for (const g of gs) for (let i = 1; i < g.rows.length; i++) assert.ok(Date.parse(g.rows[i - 1].at) <= Date.parse(g.rows[i].at), g.rows[i].key);
  assert.equal(rows.find((r) => r.key === 'alos72').time, '5:53am'); // sunrise 7:05 − 72
  assert.equal(rows.find((r) => r.key === 'chatzotNight').time, '12:10am'); // chatzos + 12 h
  assert.ok(gs[0].rows.every((r) => r.group === 'morning') && gs[2].rows.at(-1).key === 'chatzotNight');
  assert.ok(!keys.includes('havdalah60'), 'no Havdalah rows on a weekday');
});
test('zmanim v2: Motzei Shabbos shows Havdalah 50, 60 and Rabbeinu Tam (72 min) together', () => {
  const rows = buildZmanim(T2, ITEMS, '2026-11-07');
  const h = rows.filter((r) => r.group === 'evening').map((r) => `${r.label} ${r.sub} ${r.time}`);
  assert.ok(h.includes('Havdalah 50 min 6:04pm') && h.includes('Havdalah 60 min 6:14pm') && h.includes('Rabbeinu Tam (72 min) Havdalah 6:26pm'), h.join(' | '));
  assert.ok(!rows.some((r) => r.key === 'tzeit50min' || r.key === 'tzeit72min'), 'replaced by the Havdalah rows');
  assert.equal(rows.find((r) => r.key === 'tzeit85deg').sub, '8.5° · Havdalah'); // Hebcal's Havdalah = Tzeis 8.5°
  assert.ok(!rows.some((r) => r.key === 'candles'));
  const fri = buildZmanim({ ...T2, sunset: '2026-11-06T17:15:00-05:00' }, ITEMS, '2026-11-06');
  assert.ok(fri.some((r) => r.key === 'candles' && r.time === '4:57pm' && r.group === 'afternoon')); assert.ok(!fri.some((r) => r.key.startsWith('havdalah')));
});
test('zmanim v2: missing values are skipped; minutes keep the location offset', () => {
  assert.deepEqual(buildZmanim({ sunrise: T.sunrise, sunset: T.sunset }, [], '2026-11-07').map((r) => r.key), ['alos72', 'sunrise', 'sunset']);
  assert.deepEqual(buildZmanim(undefined, undefined), []);
  assert.equal(addMin('2026-11-07T23:30:00-05:00', 60), '2026-11-08T00:30:00-05:00');
  assert.equal(addMin('2026-11-07T17:14:00-05:00', -72), '2026-11-07T16:02:00-05:00');
  assert.equal(addMin('bad', 5), '');
  assert.ok(HAVDALAH.some((h) => h[1] === 'Rabbeinu Tam (72 min)'));
});
test('zmanim: the next upcoming zman (absolute time, so the device timezone does not matter)', () => {
  const rows = buildZmanim(T2, ITEMS, '2026-11-07');
  assert.equal(rows[nextIndex(rows, Date.parse('2026-11-07T04:00:00-05:00'))].key, 'alotHaShachar'); // 16.1° is before 72 min in November
  assert.equal(rows[nextIndex(rows, Date.parse('2026-11-07T12:20:00-05:00'))].key, 'minchaGedola');
  assert.equal(rows[nextIndex(rows, Date.parse('2026-11-07T19:00:00-05:00'))].key, 'chatzotNight');
  assert.equal(nextIndex(rows, Date.parse('2026-11-08T01:00:00-05:00')), -1);
});
test('zmanim: clock and day stepping', () => {
  assert.equal(clock('2026-11-07T00:10:00-05:00'), '12:10am'); assert.equal(clock('2026-11-07T12:10:00-05:00'), '12:10pm'); assert.equal(clock(''), '');
  assert.equal(shiftDay('2026-11-30', 1), '2026-12-01'); assert.equal(shiftDay('2026-03-01', -1), '2026-02-28'); assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
});
