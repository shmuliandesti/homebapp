// Finds a time typed into an event title ("Dentist 3pm", "pickup at 4:30",
// "lunch 12-1", "meeting 10am to 2pm", "at noon") the way Samsung Calendar does.
// Returns { start:'HH:MM', end:'HH:MM'|'' , index, length, text } or null.
// `index`/`length` cover the text to highlight and later remove (including a
// leading "at"/"from"/"@" connector).

import { LANG } from './i18n.js';
// The same typing in the family's language: words before a time, between two times, for noon, and for morning/evening.
const WORDS = {
  es: { lead: 'a las|a la|desde las|de|desde', sep: 'a las|a|hasta las|hasta', noon: 'mediod[ií]a', midnight: 'medianoche', am: 'de la ma[nñ]ana|a\\.? ?m\\.?', pm: 'de la tarde|de la noche|p\\.? ?m\\.?' },
  he: { lead: 'בשעה|משעה|מ-|ב-', sep: 'עד', noon: 'בצהריים|צהריים', midnight: 'בחצות|חצות', am: 'בבוקר', pm: 'בצהריים|אחה״צ|אחה"צ|אחר הצהריים|בערב|בלילה' },
  yi: { lead: 'אום|פון|ביי', sep: 'ביז|צו', noon: 'האלבער טאג', midnight: 'האלבע נאכט', am: 'אינדערפרי|צופרי', pm: 'נאכמיטאג|ביינאכט|אוונט' },
  ru: { lead: 'в|с|к', sep: 'до|по', noon: 'полдень|в полдень', midnight: 'полночь|в полночь', am: 'утра|часов утра|часа утра|час утра', pm: '(?:час |часа |часов )?(?:дня|вечера)' },
}[LANG];
const or = (w) => (w ? `|${w}` : '');
const NOON = `noon${or(WORDS?.noon)}`; const MIDNIGHT = `midnight${or(WORDS?.midnight)}`;
const H = '(1[0-2]|0?[1-9]|1[3-9]|2[0-3])';
const MIN = '(?:[:.]([0-5]\\d))?';
const AP = '\\s*(a\\.?m\\.?|p\\.?m\\.?' + (LANG === 'es' ? '' : '|a|p') + or(WORDS?.am) + or(WORDS?.pm) + ')?';
const ONE = `${H}${MIN}${AP}`;
const RANGE_SEP = '(?:\\s*(?:-|–|—|to|until|till)\\s*' + (WORDS ? `|\\s+(?:${WORDS.sep})\\s+` : '') + ')';
const LEAD = `(?:(?:at|from|@${or(WORDS?.lead)})\\s${WORDS ? '*' : '+'})?`;
const RX = new RegExp(`(^|[\\s,(])(${LEAD}(?:${NOON}|${MIDNIGHT}|${ONE})(?:${RANGE_SEP}(?:${NOON}|${MIDNIGHT}|${ONE}))?)(?=$|[\\s,.!?)])`, 'gi');
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

function piece(s) {
  s = s.trim().toLowerCase();
  if (new RegExp(`^(?:${NOON})$`, 'i').test(s)) return { min: 720, ap: 'p', fixed: true };
  if (new RegExp(`^(?:${MIDNIGHT})$`, 'i').test(s)) return { min: 0, ap: 'a', fixed: true };
  const m = s.match(new RegExp(`^${ONE}$`, 'i'));
  if (!m) return null;
  const h = Number(m[1]); const mi = Number(m[2] || 0);
  const said = m[3] || ''; const is = (w) => !!w && new RegExp(`^(?:${w})$`, 'i').test(said);
  const ap = is(WORDS?.am) ? 'a' : is(WORDS?.pm) ? 'p' : said ? said[0] : '';
  if (h > 12 && ap) return null;                 // "15pm" is not a time
  return { h, mi, ap, h24: h > 12 };
}
function to24(p, ap) {
  if (p.fixed) return p.min;
  if (p.h24) return p.h * 60 + p.mi;
  let h = p.h % 12;
  if (ap === 'p') h += 12;
  return h * 60 + p.mi;
}
// No am/pm typed: 8–11 read as morning, 12–7 as afternoon/evening (family-life hours).
const guessAp = (p) => (p.h >= 8 && p.h <= 11 ? 'a' : 'p');

export function detectTime(title) {
  if (!title) return null;
  RX.lastIndex = 0;
  let m; let best = null;
  while ((m = RX.exec(title))) {
    const full = m[2];
    const lead = new RegExp(`^(?:at|from|@${or(WORDS?.lead)})\\s${WORDS ? '*' : '+'}(?=\\S)`, 'i').exec(full);
    const core = lead ? full.slice(lead[0].length) : full;
    const parts = core.split(new RegExp(RANGE_SEP, 'i'));
    const a = piece(parts[0]); const b = parts[1] ? piece(parts[1]) : null;
    if (!a || (parts[1] && !b)) continue;
    // A bare number needs a cue: am/pm, minutes, a range, or "at"/"from" before it.
    const cue = a.fixed || a.ap || a.mi || (parts[0].includes(':') || parts[0].includes('.')) || b || lead || a.h24;
    if (!cue) continue;
    // "3 kids" / "2 cups" style false positives: a bare digit followed by a word is skipped unless cued above.
    let apA = a.ap || ''; let apB = b ? b.ap || '' : '';
    if (b) {
      if (!apA && apB && !a.h24 && !a.fixed) {
        // "10-2pm" → 10am–2pm; "3-5pm" → 3pm–5pm
        const endMin = to24(b, apB);
        const asSame = to24(a, apB);
        apA = asSame < endMin ? apB : (apB === 'p' ? 'a' : 'p');
      }
      if (!apA && !a.h24 && !a.fixed) apA = guessAp(a);
    } else if (!apA && !a.h24 && !a.fixed) apA = guessAp(a);
    const start = to24(a, apA);
    let end = '';
    if (b) {
      if (!apB && !b.h24 && !b.fixed) {
        // end without am/pm: first time after the start
        const asAm = to24(b, 'a'); const asPm = to24(b, 'p');
        apB = asAm > start ? 'a' : asPm > start ? 'p' : 'a';
      }
      let e = to24(b, apB);
      if (e <= start) e += 24 * 60;              // past midnight: keep it simple, clamp
      end = hhmm(Math.min(e, 23 * 60 + 59));
    }
    const index = m.index + m[1].length;
    best = { start: hhmm(start), end, index, length: full.length, text: full };
  }
  return best;
}

// The title with the detected text removed and spacing tidied.
export function stripTime(title, hit) {
  if (!hit) return title;
  const out = (title.slice(0, hit.index) + title.slice(hit.index + hit.length))
    .replace(/\s{2,}/g, ' ').replace(/\s+([,.!?)])/g, '$1').replace(/(^|\s)(at|from|@)\s*$/i, '').replace(new RegExp(`(^|\\s)(?:${WORDS?.lead || '@'})\\s*$`, 'i'), '').trim()
    .replace(/[\s,–—-]+$/, '').trim();
  return out || title.trim();
}
