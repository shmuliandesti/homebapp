// The family's language. English text is the key: _t('Save') is 'Save' in English and the built-in translation in
// Spanish, Hebrew, Yiddish or Russian (public/js/lang/). Nothing is sent anywhere to be translated.
// The language is read before any other module runs (top-level await), so wording kept in constants is right too;
// changing it saves the choice and reloads the page.
export const LANG_KEY = 'homebase.lang';
export const LANGS = [['en', 'English'], ['es', 'Español'], ['he', 'עברית'], ['yi', 'ייִדיש'], ['ru', 'Русский']];
export const cleanLang = (v) => (LANGS.some(([k]) => k === v) ? v : 'en');
// A babysitter's link opens in the family's language without changing the language this device uses.
const TAB_KEY = 'homebase.auth.tab';
/** The setup or join screen reopens where it was after its language is changed. */
export const keepTab = (v) => { try { sessionStorage.setItem(TAB_KEY, v); } catch { /* private mode */ } };
export function takeTab() { try { const v = sessionStorage.getItem(TAB_KEY); sessionStorage.removeItem(TAB_KEY); return v || ''; } catch { return ''; } }
const VIEW_KEY = 'homebase.lang.view';
const viewing = () => typeof location !== 'undefined' && String(location.hash || '').startsWith('#/s/');
export function viewLang(v) { try { sessionStorage.setItem(VIEW_KEY, cleanLang(v)); return sessionStorage.getItem(VIEW_KEY) === v; } catch { return false; } }
export function savedLang() { try { const v = viewing() && sessionStorage.getItem(VIEW_KEY); if (v) return cleanLang(v); return cleanLang(localStorage.getItem(LANG_KEY)); } catch { return 'en'; } }
export const saveLang = (v) => { try { localStorage.setItem(LANG_KEY, cleanLang(v)); } catch { /* private mode */ } };

let lang = savedLang(); let dict = {};
if (lang !== 'en') { try { dict = (await import(`./lang/${lang}.js`)).default; } catch { lang = 'en'; } }
export const LANG = lang;
export const RTL = lang === 'he' || lang === 'yi';

if (typeof document !== 'undefined' && document.documentElement) {
  document.documentElement.lang = lang; document.documentElement.dir = RTL ? 'rtl' : 'ltr';
  if (RTL && document.head) {
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Assistant:wght@400..800&family=Frank+Ruhl+Libre:wght@500;600&display=swap'; document.head.append(l);
  }
}

// {0} is the first value. {0|день|дня|дней} picks the word form for that number (the number itself is not printed).
const pick = (n, forms) => {
  if (forms.length === 1) return forms[0];
  const abs = Math.abs(n);
  if (lang !== 'ru') return abs === 1 ? forms[0] : forms[forms.length - 1];
  if (!Number.isInteger(abs)) return forms[1];
  if (abs % 10 === 1 && abs % 100 !== 11) return forms[0];
  return abs % 10 >= 2 && abs % 10 <= 4 && (abs % 100 < 12 || abs % 100 > 14) ? forms[1] : forms[2] ?? forms[1];
};
const numberIn = (v) => Number((/-?\d+(?:[.,]\d+)?/.exec(String(v ?? '').replace(/<[^>]*>/g, ''))?.[0] || '0').replace(',', '.'));
export function fill(s, values) {
  return s.replace(/\{(\d+)(?:\|([^}]*))?\}/g, (_, i, forms) => (forms != null ? pick(numberIn(values[i]), forms.split('|')) : String(values[i] ?? '')));
}
// 'On##days' is 'On' with a note for translators: the same English word can need two translations.
export const _t = (key, ...values) => fill(dict[key] ?? key.replace(/##.*$/, ''), values);
export const GO = RTL ? '←' : '→';
/** Saved built-in values (aisles, "Other", categories) keep their English in the family's data; this is how they read. */
export const shown = (v) => dict[v] ?? v;

if (lang !== 'en' && typeof document !== 'undefined' && document.querySelector) {
  const skip = document.querySelector('a.skip'); if (skip) skip.textContent = _t('Skip to content');
  const boot = document.querySelector('.boot p'); if (boot) boot.textContent = _t('Loading Home Base…');
}

// ---------- dates and times ----------
const YI = {
  weekday: { long: ['זונטאג', 'מאנטאג', 'דינסטאג', 'מיטוואך', 'דאנערשטאג', 'פרייטאג', 'שבת'], short: ['זונ׳', 'מאנ׳', 'דינ׳', 'מיט׳', 'דאנ׳', 'פריי׳', 'שבת'] },
  month: {
    long: ['יאנואר', 'פעברואר', 'מערץ', 'אפריל', 'מיי', 'יוני', 'יולי', 'אויגוסט', 'סעפטעמבער', 'אקטאבער', 'נאוועמבער', 'דעצעמבער'],
    short: ['יאנ׳', 'פעב׳', 'מערץ', 'אפר׳', 'מיי', 'יוני', 'יולי', 'אויג׳', 'סעפט׳', 'אקט׳', 'נאוו׳', 'דעצ׳'],
  },
};
export const locale = () => (lang === 'en' ? undefined : lang === 'yi' ? 'he' : lang);
/** Like toLocaleDateString / toLocaleString, in the family's language. English follows the device, as before. */
export function dateText(d, opts = {}) {
  if (lang !== 'yi') return opts.hour ? d.toLocaleString(locale(), opts) : d.toLocaleDateString(locale(), opts);
  const wd = opts.weekday ? YI.weekday[opts.weekday === 'long' ? 'long' : 'short'][d.getDay()] : '';
  const mo = opts.month ? YI.month[opts.month === 'long' ? 'long' : 'short'][d.getMonth()] : '';
  const rest = [opts.day ? d.getDate() : '', mo, opts.year ? d.getFullYear() : ''].filter(Boolean).join(' ');
  const time = opts.hour ? clockText(d.getHours(), d.getMinutes()) : '';
  return [wd, rest, time].filter(Boolean).join(', ');
}
const dayDate = (i) => new Date(2023, 0, 1 + i); // Sunday, January 1 2023
export const dayNames = (style) => [...Array(7)].map((_, i) => dateText(dayDate(i), { weekday: style }).replace(style === 'short' ? /^יום / : '', ''));
export const monthNames = () => [...Array(12)].map((_, i) => dateText(new Date(2023, i, 1), { month: 'long' }));

/** A clock time apart from am/pm: English and Yiddish and Spanish use 12 hours, Hebrew and Russian use 24. */
export function clockParts(h, m) {
  const mm = String(m).padStart(2, '0');
  if (lang === 'he' || lang === 'ru') return { t: `${h}:${mm}`, ap: '' };
  const ap = h >= 12 ? 'pm' : 'am'; const t = `${h % 12 || 12}:${mm}`;
  return RTL ? { t: `\u2066${t} ${ap}\u2069`, ap: '' } : { t, ap }; // kept together so it reads 7:00 am, not am 7:00
}
export function clockText(h, m) { const c = clockParts(h, m); return c.ap ? `${c.t} ${c.ap}` : c.t; }

// ---------- the Hebrew calendar ----------
const HM = {
  he: { Nisan: 'ניסן', Iyyar: 'אייר', Sivan: 'סיון', Tamuz: 'תמוז', Av: 'אב', Elul: 'אלול', Tishrei: 'תשרי', Cheshvan: 'חשון', Kislev: 'כסלו', Tevet: 'טבת', Shvat: 'שבט', "Sh'vat": 'שבט', Adar: 'אדר', 'Adar I': 'אדר א׳', 'Adar II': 'אדר ב׳', 'Adar / Adar I': 'אדר / אדר א׳' },
  ru: { Nisan: 'нисан', Iyyar: 'ияр', Sivan: 'сиван', Tamuz: 'тамуз', Av: 'ав', Elul: 'элул', Tishrei: 'тишрей', Cheshvan: 'хешван', Kislev: 'кислев', Tevet: 'тевет', Shvat: 'шват', "Sh'vat": 'шват', Adar: 'адар', 'Adar I': 'адар I', 'Adar II': 'адар II', 'Adar / Adar I': 'адар / адар I' },
  es: { Nisan: 'Nisán', Iyyar: 'Iyar', Sivan: 'Siván', Tamuz: 'Tamuz', Tishrei: 'Tishrei', Cheshvan: 'Jeshván', "Sh'vat": 'Shvat' },
};
HM.yi = HM.he;
export const hebMonth = (m) => { const k = String(m).replace('’', "'"); return HM[lang]?.[k] ?? m; };
export function gematriya(n) {
  n = Number(n) % 1000; let out = ''; const V = [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק'], [90, 'צ'], [80, 'פ'], [70, 'ע'], [60, 'ס'], [50, 'נ'], [40, 'מ'], [30, 'ל'], [20, 'כ'], [10, 'י'], [9, 'ט'], [8, 'ח'], [7, 'ז'], [6, 'ו'], [5, 'ה'], [4, 'ד'], [3, 'ג'], [2, 'ב'], [1, 'א']];
  for (const [v, c] of V) while (n >= v) { if (n === 15) { out += 'טו'; n = 0; break; } if (n === 16) { out += 'טז'; n = 0; break; } out += c; n -= v; }
  return out.length > 1 ? `${out.slice(0, -1)}״${out.slice(-1)}` : `${out}׳`;
}
/** "10 Tevet 5786" (or without the year) in the family's language. */
export function hebDate(en) {
  const m = /^(\d{1,2}) (.+?)(?: (\d{4}))?$/.exec(String(en || '').trim()); if (!m || lang === 'en') return en || '';
  return RTL ? [gematriya(m[1]), hebMonth(m[2]), m[3] ? gematriya(m[3]) : ''].filter(Boolean).join(' ') : [m[1], hebMonth(m[2]), m[3] || ''].filter(Boolean).join(' ');
}

// Holiday and parsha names arrive in English with their Hebrew. The English stays what the code works with;
// this is only how a name is shown.
const hebrewOf = new Map();
const plain = (s) => String(s).normalize('NFC').replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '').replace(/־/g, ' ');
export function learnHebrew(title, hebrew) { if (RTL && title && hebrew) hebrewOf.set(String(title).replace(/’/g, "'"), plain(hebrew)); }
export function jewishName(name) {
  const s = String(name || '').replace(/’/g, "'"); if (lang === 'en' || !s) return String(name || '');
  if (dict[s] != null) return dict[s];
  if (hebrewOf.has(s)) return hebrewOf.get(s);
  let m;
  if ((m = /^Erev (.+)$/.exec(s))) return `${_t('Erev')} ${jewishName(m[1])}`;
  if ((m = /^Parashat (.+)$/.exec(s))) return `${_t('Parashat')} ${dict[m[1]] ?? m[1].split(/-(?!Lecha)/).map((x) => dict[x] ?? x).join('-')}`; // a double parsha is two names
  if ((m = /^Rosh Chodesh (.+)$/.exec(s))) return `${_t('Rosh Chodesh')} ${hebMonth(m[1])}`;
  if ((m = /^Rosh Hashana (\d{4})$/.exec(s))) return `${jewishName('Rosh Hashana')} ${RTL ? gematriya(m[1]) : m[1]}`;
  if ((m = /^Chanukah: (\d) Candles?$/.exec(s))) return `${jewishName('Chanukah')} · ${m[1]}`;
  if ((m = /^(.+?) \(CH.{1,3}M\)$/.exec(s))) return `${jewishName(m[1])} (${_t('Chol HaMoed')})`;
  if ((m = /^(.+?) ([IVX]+)$/.exec(s))) return `${jewishName(m[1])} ${m[2]}`;
  return s;
}
