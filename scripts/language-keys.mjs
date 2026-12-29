// Every English wording the app can show, read from the source. Used by test/languages.test.mjs, and
// `bun scripts/language-keys.mjs es` lists what a language file is still missing.
import fs from 'node:fs';
import { parse } from 'acorn';
import { AISLE_KEYS, JEWISH_KEYS, KIND_KEYS, ACCOUNT_KEYS } from '../public/js/lang/extra-keys.js';
const dir = new URL('../public/js/', import.meta.url);
export function languageKeys() {
  const keys = new Set();
  const visit = (n) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'CallExpression' && n.callee.name === '_t' && n.arguments[0]?.type === 'Literal') keys.add(n.arguments[0].value);
    for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v.type === 'string') visit(v); }
  };
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js') && x !== 'household-vendor.js')) visit(parse(fs.readFileSync(new URL(f, dir), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' }));
  for (const k of [...AISLE_KEYS, ...JEWISH_KEYS, ...KIND_KEYS, ...ACCOUNT_KEYS]) keys.add(k);
  return [...keys];
}
if (process.argv[2]) {
  const have = (await import(`../public/js/lang/${process.argv[2]}.js`)).default;
  console.log(languageKeys().filter((k) => !(k in have)).join('\n'));
}
