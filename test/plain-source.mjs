// Many tests check that a feature is still wired in by reading the app's source. The wording there is wrapped for
// translation (`${_t('{0} left', n)}`); plainSource() puts the English back the way it reads on screen (`${n} left`).
import { parse } from 'acorn';
export function plainSource(src) {
  if (!src.includes('_t(')) return src;
  const calls = []; const inTpl = new Set();
  const visit = (n) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'TemplateLiteral') n.expressions.forEach((e) => inTpl.add(e));
    if (n.type === 'CallExpression' && n.callee.name === '_t' && n.arguments[0]?.type === 'Literal') calls.push(n);
    for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v.type === 'string') visit(v); }
  };
  visit(parse(src, { ecmaVersion: 'latest', sourceType: 'module' }));
  const render = (from, to) => {
    let out = ''; let at = from;
    for (const c of calls.filter((x) => x.start >= from && x.end <= to).sort((a, b) => a.start - b.start || b.end - a.end)) {
      if (c.start < at) continue;
      const key = c.arguments[0].value.replace(/##.*$/, ''); const args = c.arguments.slice(1).map((a) => render(a.start, a.end));
      const tpl = inTpl.has(c);
      const text = key.replace(/\{(\d+)\}/g, (_, i) => '${' + args[i] + '}');
      if (tpl) { out += src.slice(at, c.start).replace(/\$\{\s*$/, '') + text; at = c.end + 1; }
      else { out += src.slice(at, c.start) + (args.length ? '`' + text + '`' : "'" + text.replace(/'/g, "\\'") + "'"); at = c.end; }
    }
    return out + src.slice(at, to);
  };
  return render(0, src.length);
}
