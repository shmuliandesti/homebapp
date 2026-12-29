import { _t } from './i18n.js';
// Budget apps for the Money tab (Esti, Nov 8, pick A: a list in Money settings).
// One app at a time. YNAB keeps its own module (ynab.js); this file adds PocketSmith and Lunch Money
// (read-only, straight from this browser with a key that stays on this device) and CSV import for
// Monarch Money and Copilot Money, which have no public connection for other apps.
// Everything becomes the same snapshot shape ynab.js makes (amounts in thousandths of a dollar), so the
// Money page draws them all the same way. Plain module: the parsing is pure and tested; a native app can reuse it.
import { addDays, today } from './util.js';

export const PROVIDERS = [
  { k: 'ynab', name: 'YNAB', how: 'api', help: _t('Connect with a token') },
  { k: 'pocketsmith', name: 'PocketSmith', how: 'api', help: _t('Connect with a developer key'),
    where: _t('In PocketSmith: your avatar → Manage Developer Keys → Create a key.'), host: 'api.pocketsmith.com' },
  { k: 'lunchmoney', name: 'Lunch Money', how: 'api', help: _t('Connect with a token'),
    where: _t('In Lunch Money: Settings → Developers → Request New Access Token.'), host: 'dev.lunchmoney.app' },
  { k: 'monarch', name: 'Monarch Money', how: 'csv', help: _t('Import a CSV file'),
    where: _t('In Monarch on a computer: Transactions → the menu at the top right → Export → Download CSV. Then pick that file here.') },
  { k: 'copilot', name: 'Copilot Money', how: 'csv', help: _t('Import a CSV file'),
    where: _t('In Copilot: Settings → General → Export transactions → it emails you a CSV. Save it, then pick that file here.') },
];
export const providerOf = (k) => PROVIDERS.find((p) => p.k === k) || null;
export const MIN_REFRESH_MS = 15 * 60 * 1000;
const PROV_KEY = 'homebase.budget.provider';
const keyName = (k) => `homebase.${k}.key`;
const cacheName = (k) => `homebase.${k}.cache`;

export const getProvider = () => localStorage.getItem(PROV_KEY) || '';
export function setProvider(k) { if (k) localStorage.setItem(PROV_KEY, k); else localStorage.removeItem(PROV_KEY); }
export const getKey = (k) => localStorage.getItem(keyName(k)) || '';
export const getCache = (k) => { try { return JSON.parse(localStorage.getItem(cacheName(k))); } catch { return null; } };
const putCache = (k, snap) => localStorage.setItem(cacheName(k), JSON.stringify(snap));
export function forget(k) { localStorage.removeItem(keyName(k)); localStorage.removeItem(cacheName(k)); if (getProvider() === k) setProvider(''); }
export const isConnected = (k) => k === 'ynab' ? null : !!(getCache(k) || getKey(k));
export function nextRefreshIn(k) { const c = getCache(k); if (!c || providerOf(k)?.how !== 'api') return 0; return Math.max(0, c.fetchedAt + MIN_REFRESH_MS - Date.now()); }

const M = (dollars) => Math.round(Number(dollars || 0) * 1000);
const monthStart = (t) => t.slice(0, 8) + '01';
function monthEnd(t) { const [y, m] = t.split('-').map(Number); const d = new Date(Date.UTC(y, m, 0)); return d.toISOString().slice(0, 10); }
export const LABELS_OTHER = { ready: _t('Income this month'), assigned: _t('Budgeted this month'), spent: _t('Spent this month') };

// Shared: build the snapshot from categories {name, group, budgeted, spent} and transactions.
export function buildSnapshot({ name, month, cats, accounts = [], transactions = [], income = 0, live = true }) {
  const byGroup = new Map();
  for (const c of cats) {
    const g = c.group || _t('Spending');
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g).push({ id: g + '/' + c.name, name: c.name, budgeted: M(c.budgeted), activity: -M(c.spent), available: c.budgeted ? M(c.budgeted - (c.spent || 0)) : 0, goal: 0 });
  }
  const groups = [...byGroup].map(([n, categories]) => ({ name: n, categories: categories.sort((a, b) => a.activity - b.activity) }));
  const all = groups.flatMap((g) => g.categories);
  return {
    fetchedAt: Date.now(), live, budgetName: name, currency: 'USD', month, labels: LABELS_OTHER,
    readyToAssign: M(income), budgeted: all.reduce((s, c) => s + c.budgeted, 0), activity: all.reduce((s, c) => s + c.activity, 0),
    groups, accounts,
    transactions: transactions.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 40),
  };
}

// ---------- CSV (Monarch, Copilot) ----------
export function parseCSV(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const clean = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (!clean.length) return [];
  const head = clean[0].map((h) => h.trim().toLowerCase());
  return clean.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}
const pick = (r, ...names) => { for (const n of names) if (r[n] != null && r[n] !== '') return r[n]; return ''; };
function isoDate(v) {
  const t = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; }
  return '';
}
const num = (v) => { const n = Number(String(v || '').replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1')); return Number.isFinite(n) ? n : 0; };
// Monarch's export: spending is negative. Copilot's export: spending is positive (type "regular"),
// income has type "income". Both are read as: spent > 0 means money out.
export function csvToSnapshot(text, k, t = today()) {
  const rows = parseCSV(text);
  if (!rows.length) throw new Error(_t('That file looks empty.'));
  if (!('date' in rows[0]) || !('amount' in rows[0])) throw new Error(_t('That doesn’t look like a transactions export (it needs Date and Amount columns).'));
  const ms = monthStart(t); const since = addDays(t, -30);
  const tx = []; const cats = new Map(); let income = 0;
  for (const r of rows) {
    const date = isoDate(r.date); if (!date) continue;
    const amt = num(r.amount);
    const type = (r.type || '').toLowerCase();
    if (k === 'copilot' && ['internal transfer', 'excluded'].includes(type)) continue;
    if (k === 'copilot' && /^true$/i.test(r.excluded || '')) continue;
    const out = k === 'copilot' ? (type === 'income' ? -Math.abs(amt) : amt) : -amt; // dollars out (+) / in (-)
    const category = pick(r, 'category', 'category name') || _t('Uncategorized');
    const group = pick(r, 'parent category', 'group') || _t('Spending');
    const payee = pick(r, 'merchant', 'name', 'payee', 'description', 'original statement') || '—';
    if (date >= since) tx.push({ date, payee, category, amount: M(-out), memo: pick(r, 'notes', 'note'), account: pick(r, 'account') });
    if (date >= ms && date <= t) {
      if (out < 0 || /income|paycheck|salary/i.test(category) && out < 0) { income += -out; continue; }
      const key = group + '|' + category;
      const c = cats.get(key) || { name: category, group, budgeted: 0, spent: 0 };
      c.spent += out; cats.set(key, c);
    }
  }
  const name = providerOf(k)?.name || _t('Budget');
  return buildSnapshot({ name: _t('{0} (imported)', name), month: ms, cats: [...cats.values()].filter((c) => Math.abs(c.spent) > 0.004), transactions: tx, income, live: true });
}
export function importCSV(k, text) { const snap = { ...csvToSnapshot(text, k), importedAt: Date.now(), labels: { ...LABELS_OTHER, assigned: _t('Left after spending') } }; snap.budgeted = snap.readyToAssign + snap.activity; putCache(k, snap); setProvider(k); return snap; }

// ---------- Lunch Money (https://dev.lunchmoney.app, v1) ----------
// Amounts are strings; a positive transaction amount is money out.
export function lmToSnapshot({ budgets = [], transactions = [], assets = [], plaid = [] }, t = today()) {
  const ms = monthStart(t); const cats = []; let income = 0;
  for (const b of budgets) {
    const d = (b.data && (b.data[ms] || Object.values(b.data)[0])) || {};
    const spent = num(d.spending_to_base ?? d.spending ?? 0);
    if (b.is_income) { income += Math.abs(spent); continue; }
    if (b.exclude_from_budget) continue;
    const budgeted = num(d.budget_to_base ?? d.budget_amount ?? 0);
    if (!budgeted && !spent) continue;
    cats.push({ name: b.category_name || _t('Uncategorized'), group: b.category_group_name || _t('Spending'), budgeted, spent });
  }
  const tx = transactions.filter((x) => !x.is_group && x.status !== 'delete').map((x) => ({ date: x.date, payee: x.payee || '—', category: x.category_name || '', amount: M(-num(x.to_base ?? x.amount)), memo: x.notes || '', account: x.account_display_name || x.plaid_account_name || x.asset_name || '' }));
  const accounts = [...assets.map((a) => ({ name: a.display_name || a.name, type: a.type_name || '', balance: M(a.to_base ?? a.balance) })),
    ...plaid.filter((p) => p.status !== 'inactive').map((p) => ({ name: p.display_name || p.name, type: p.type || '', balance: M((p.type === 'credit' || p.type === 'loan' ? -1 : 1) * num(p.to_base ?? p.balance)) }))];
  return buildSnapshot({ name: 'Lunch Money', month: ms, cats, accounts, transactions: tx, income });
}

// ---------- PocketSmith (https://api.pocketsmith.com/v2) ----------
// Budget: one entry per category with expense/income periods {actual_amount, forecast_amount}.
// Transactions: amount < 0 is money out.
export function psToSnapshot({ budget = [], transactions = [], accounts = [] }, t = today()) {
  const ms = monthStart(t); const cats = []; let income = 0;
  for (const b of budget) {
    const title = b.category?.title || _t('Uncategorized');
    const per = (side) => { const ps = b[side]?.periods || []; return ps.find((p) => p.start_date <= t && p.end_date >= t) || ps[ps.length - 1] || null; };
    const ex = per('expense'); const inc = per('income');
    if (inc) income += Math.abs(num(inc.actual_amount));
    if (ex) { const spent = Math.abs(num(ex.actual_amount)); const budgeted = Math.abs(num(ex.forecast_amount)); if (spent || budgeted) cats.push({ name: title, group: b.category?.parent_id ? _t('Spending') : _t('Spending'), budgeted, spent }); }
  }
  if (!cats.length) { // no budgets set up: spending by category from this month's transactions
    const m = new Map();
    for (const x of transactions) { const a = num(x.amount); if (x.date >= ms && a < 0) { const n = x.category?.title || _t('Uncategorized'); m.set(n, (m.get(n) || 0) - a); } else if (x.date >= ms && a > 0 && !x.is_transfer) income += a; }
    for (const [name, spent] of m) cats.push({ name, group: _t('Spending'), budgeted: 0, spent });
  }
  const tx = transactions.map((x) => ({ date: x.date, payee: x.payee || x.original_payee || '—', category: x.category?.title || '', amount: M(x.amount), memo: x.memo || x.note || '', account: x.transaction_account?.name || '' }));
  const acc = accounts.map((a) => ({ name: a.name || a.title, type: a.type || '', balance: M(a.current_balance ?? a.balance) }));
  return buildSnapshot({ name: 'PocketSmith', month: ms, cats, accounts: acc, transactions: tx, income });
}

async function get(url, headers, who) {
  const r = await fetch(url, { headers });
  if (r.status === 401 || r.status === 403) throw new Error(_t('{0} didn’t accept that key ({1}). Check it and try again.', who, r.status));
  if (r.status === 429) throw new Error(_t('{0} says too many requests right now. Try again in a bit.', who));
  if (!r.ok) throw new Error(_t('{0} answered {1}', who, r.status));
  return r.json();
}
export async function fetchSnapshot(k, key = getKey(k)) {
  const t = today(); const ms = monthStart(t); const me = monthEnd(t); const since = addDays(t, -30);
  if (k === 'lunchmoney') {
    const H = { Authorization: 'Bearer ' + key }; const B = 'https://dev.lunchmoney.app/v1';
    const [b, tx, as, pl] = await Promise.all([
      get(`${B}/budgets?start_date=${ms}&end_date=${me}`, H, 'Lunch Money'),
      get(`${B}/transactions?start_date=${since < ms ? since : ms}&end_date=${t}`, H, 'Lunch Money'),
      get(`${B}/assets`, H, 'Lunch Money').catch(() => ({ assets: [] })),
      get(`${B}/plaid_accounts`, H, 'Lunch Money').catch(() => ({ plaid_accounts: [] })),
    ]);
    return lmToSnapshot({ budgets: Array.isArray(b) ? b : (b.budgets || []), transactions: tx.transactions || [], assets: as.assets || [], plaid: pl.plaid_accounts || [] }, t);
  }
  if (k === 'pocketsmith') {
    const H = { 'X-Developer-Key': key, Accept: 'application/json' }; const B = 'https://api.pocketsmith.com/v2';
    const u = await get(`${B}/me`, H, 'PocketSmith');
    const [bud, tx, acc] = await Promise.all([
      get(`${B}/users/${u.id}/budget?roll_up=true`, H, 'PocketSmith').catch(() => []),
      get(`${B}/users/${u.id}/transactions?start_date=${since < ms ? since : ms}&end_date=${t}&per_page=100`, H, 'PocketSmith'),
      get(`${B}/users/${u.id}/transaction_accounts`, H, 'PocketSmith').catch(() => []),
    ]);
    return psToSnapshot({ budget: Array.isArray(bud) ? bud : [], transactions: Array.isArray(tx) ? tx : [], accounts: Array.isArray(acc) ? acc : [] }, t);
  }
  throw new Error(_t('That app connects by file import.'));
}
// Save a key only once it works.
export async function connect(k, key) {
  const snap = await fetchSnapshot(k, key.trim());
  localStorage.setItem(keyName(k), key.trim()); putCache(k, snap); setProvider(k); return snap;
}
export async function refresh(k, { force = false } = {}) {
  const c = getCache(k);
  if (providerOf(k)?.how === 'csv') { if (!c) throw new Error(_t('Import a file to see your budget.')); return c; }
  if (c && Date.now() - c.fetchedAt < MIN_REFRESH_MS) return c; // at most every 15 minutes, even when asked
  const snap = await fetchSnapshot(k); putCache(k, snap); return snap;
}
