// The family language: every language has every wording, numbers read right, and changing the language never
// touches what the family typed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { languageKeys } from '../scripts/language-keys.mjs';
import { mergeDocs, emptyDoc } from '../public/js/store.js';

const LANGS = ['es', 'he', 'yi', 'ru'];
const keys = languageKeys();
// The modules read the language once, when they load, so each language is checked in its own process.
function inLang(lang, body) {
  const code = `globalThis.localStorage = { getItem: (k) => (k === 'homebase.lang' ? '${lang}' : null), setItem() {}, removeItem() {} };
    const i = await import('./public/js/i18n.js'); const u = await import('./public/js/util.js');
    const out = await (async () => { ${body} })(); console.log(JSON.stringify(out));`;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }));
}

test('languages: every wording exists in every language and keeps its values and tags', async () => {
  const tags = (s) => (s.match(/<[^>]*>/g) || []).sort().join();
  for (const l of LANGS) {
    const d = (await import(`../public/js/lang/${l}.js`)).default;
    assert.deepEqual(keys.filter((k) => !d[k]), [], `${l} is missing wording`);
    for (const k of keys) {
      const plural = new Set([...k.matchAll(/[A-Za-z]\{(\d+)\}/g)].map((m) => m[1]));
      const used = new Set([...d[k].matchAll(/\{(\d+)[|}]/g)].map((m) => m[1]));
      for (const [, n] of k.matchAll(/\{(\d+)\}/g)) assert.ok(plural.has(n) || used.has(n), `${l}: ${k} lost {${n}}`);
      for (const n of used) assert.ok(k.includes(`{${n}}`), `${l}: ${k} invents {${n}}`);
      assert.equal(tags(d[k]), tags(k), `${l}: ${k}`);
    }
  }
});

test('languages: an unknown language or wording reads in English', () => {
  assert.deepEqual(inLang('xx', "return [i.LANG, i._t('Save'), i._t('{0} left', 3)]"), ['en', 'Save', '3 left']);
  assert.equal(inLang('es', "return i._t('No such wording {0}', 5)"), 'No such wording 5');
});

test('languages: word forms follow the number', () => {
  assert.deepEqual(inLang('ru', "return [1, 2, 5, 11, 21, 22, 112].map((n) => i.fill('{0} {0|день|дня|дней}', [n]))"), ['1 день', '2 дня', '5 дней', '11 дней', '21 день', '22 дня', '112 дней']);
  assert.deepEqual(inLang('he', "return [1, 2].map((n) => i.fill('{0} {0|יום|ימים}', [n]))"), ['1 יום', '2 ימים']);
  assert.equal(inLang('es', "return i.fill('{0} {0|día|días}', ['<b>1</b>'])"), '<b>1</b> día');
});

test('languages: days, dates and times', () => {
  const body = "return [i.RTL, u.DOW_LONG[1], u.fmtDate('2026-12-28', { month: 'long', day: 'numeric' }), u.DOW_LONG[6], u.fmtTime('15:05')]";
  assert.deepEqual(inLang('es', body), [false, 'lunes', '28 de diciembre', 'Shabbos', '3:05 pm']);
  assert.deepEqual(inLang('ru', body), [false, 'понедельник', '28 декабря', 'Шаббос', '15:05']);
  assert.deepEqual(inLang('he', body), [true, 'יום שני', '28 בדצמבר', 'שבת', '15:05']);
  assert.deepEqual(inLang('yi', body), [true, 'מאנטאג', '28 דעצעמבער', 'שבת', '\u20663:05 pm\u2069']);
  assert.deepEqual(inLang('he', "return [i.hebDate('15 Tevet 5786'), i.hebDate('16 Adar II')]"), ['ט״ו טבת תשפ״ו', 'ט״ז אדר ב׳']);
});

test('languages: groceries and typed times are understood in each language, and aisles are saved in English', () => {
  const body = "const s = await import('./public/js/seed.js'); const t = await import('./public/js/timeparse.js'); return (a, b) => [s.guessAisle(a), t.detectTime(b)?.start]";
  const run = (l, a, b) => inLang(l, body.replace('return (a, b) =>', 'return ((a, b) =>') + `)(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
  assert.deepEqual(run('es', 'leche', 'Dentista a las 3'), ['Dairy & eggs', '15:00']);
  assert.deepEqual(run('he', 'עוף', 'רופא בשעה 9 בבוקר'), ['Meat & fish', '09:00']);
  assert.deepEqual(run('yi', 'מילך', 'דאקטער אום 3'), ['Dairy & eggs', '15:00']);
  assert.deepEqual(run('ru', 'хлеб', 'Врач в 9 утра'), ['Bakery', '09:00']);
});

test('languages: the family’s choice syncs and leaves everything they typed alone', () => {
  const mine = { ...emptyDoc(), family: { name: 'Levi', zip: '44118' }, familyUpdatedAt: 1, chores: [{ id: 'c', title: 'Dinner', updatedAt: 1 }] };
  const theirs = { ...structuredClone(mine), family: { ...mine.family, lang: 'yi' }, familyUpdatedAt: 2 };
  const merged = mergeDocs(mine, theirs);
  assert.deepEqual(merged.family, { name: 'Levi', zip: '44118', lang: 'yi' });
  assert.deepEqual(merged.chores, mine.chores);
});
