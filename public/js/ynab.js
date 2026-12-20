// YNAB (https://api.ynab.com/v1) — read-only, straight from this browser.
// The Personal Access Token lives in this device's localStorage only and is
// sent to api.ynab.com and nowhere else. Never synced, never sent to Home Base.
// Refresh is capped at once per 15 minutes (YNAB allows 200 requests/hour;
// one refresh is 4 requests).
import { addDays, today } from './util.js';

const API = 'https://api.ynab.com/v1';
const TOKEN_KEY = 'homebase.ynab.token';
const BUDGET_KEY = 'homebase.ynab.budget';
const CACHE_KEY = 'homebase.ynab.cache';
const MODE_KEY = 'homebase.ynab.mode'; // 'demo' | 'live'
const LOG_KEY = 'homebase.ynab.reqlog';
export const MIN_REFRESH_MS = 15 * 60 * 1000;

export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = (t) => { if (t) localStorage.setItem(TOKEN_KEY, t.trim()); else localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(CACHE_KEY); };
export const getBudgetId = () => localStorage.getItem(BUDGET_KEY) || 'last-used';
export const setBudgetId = (id) => { localStorage.setItem(BUDGET_KEY, id); localStorage.removeItem(CACHE_KEY); };
export const getMode = () => localStorage.getItem(MODE_KEY) || (getToken() ? 'live' : 'demo');
export const setMode = (m) => localStorage.setItem(MODE_KEY, m);
export const getCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; } };

function logRequest() {
  const hourAgo = Date.now() - 3600e3;
  let log = []; try { log = JSON.parse(localStorage.getItem(LOG_KEY)) || []; } catch {}
  log = log.filter((t) => t > hourAgo); log.push(Date.now());
  localStorage.setItem(LOG_KEY, JSON.stringify(log));
  return log.length;
}
export function requestsLastHour() { try { const h = Date.now() - 3600e3; return (JSON.parse(localStorage.getItem(LOG_KEY)) || []).filter((t) => t > h).length; } catch { return 0; } }

async function call(path, token = getToken()) {
  if (requestsLastHour() > 180) throw new Error('Paused to stay under YNAB’s 200 requests/hour limit. Try again later.');
  logRequest();
  const r = await fetch(API + path, { headers: { Authorization: 'Bearer ' + token } });
  if (r.status === 401) throw new Error('YNAB didn’t accept that token (401). Make a new one in YNAB → Account Settings → Developer Settings.');
  if (r.status === 429) throw new Error('YNAB says too many requests right now (429). It resets within the hour.');
  if (!r.ok) throw new Error('YNAB answered ' + r.status);
  return (await r.json()).data;
}

export async function listBudgets(token) {
  const d = await call('/budgets', token);
  return d.budgets.map((b) => ({ id: b.id, name: b.name, last: b.last_modified_on }));
}

export function nextRefreshIn() {
  const c = getCache(); if (!c) return 0;
  return Math.max(0, c.fetchedAt + MIN_REFRESH_MS - Date.now());
}

// Normalized snapshot shape (shared with demo mode)
// { fetchedAt, budgetName, currency, month, readyToAssign, budgeted, activity,
//   groups:[{name, categories:[{id,name,budgeted,activity,available,goal}]}],
//   accounts:[{name,type,balance}], transactions:[{date,payee,category,amount,memo,account}] }
export async function refresh({ force = false } = {}) {
  const c = getCache();
  if (c && !force && Date.now() - c.fetchedAt < MIN_REFRESH_MS) return c;
  if (c && force && Date.now() - c.fetchedAt < MIN_REFRESH_MS) return c; // hard cap, even when asked
  const id = getBudgetId();
  const [cats, month, txns, accts] = await Promise.all([
    call(`/budgets/${id}/categories`),
    call(`/budgets/${id}/months/current`),
    call(`/budgets/${id}/transactions?since_date=${addDays(today(), -30)}`),
    call(`/budgets/${id}/accounts`),
  ]);
  const catName = new Map();
  const groups = cats.category_groups
    .filter((g) => !g.hidden && !g.deleted && g.name !== 'Internal Master Category' && g.name !== 'Hidden Categories')
    .map((g) => ({
      name: g.name,
      categories: g.categories.filter((x) => !x.hidden && !x.deleted).map((x) => {
        catName.set(x.id, x.name);
        return { id: x.id, name: x.name, budgeted: x.budgeted, activity: x.activity, available: x.balance, goal: x.goal_target || 0 };
      }),
    }))
    .filter((g) => g.categories.length);
  const snap = {
    fetchedAt: Date.now(), live: true,
    budgetName: id === 'last-used' ? 'Your budget' : (localStorage.getItem(BUDGET_KEY + '.name') || 'Your budget'),
    currency: 'USD',
    month: month.month.month,
    readyToAssign: month.month.to_be_budgeted,
    budgeted: month.month.budgeted, activity: month.month.activity,
    groups,
    accounts: accts.accounts.filter((a) => !a.closed && !a.deleted && a.on_budget).map((a) => ({ name: a.name, type: a.type, balance: a.balance })),
    transactions: txns.transactions.filter((t) => !t.deleted).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 40)
      .map((t) => ({ date: t.date, payee: t.payee_name || '—', category: t.category_name || catName.get(t.category_id) || '', amount: t.amount, memo: t.memo || '', account: t.account_name })),
  };
  localStorage.setItem(CACHE_KEY, JSON.stringify(snap));
  return snap;
}

// Alerts: overspent, or money left but under 15% of what was assigned.
// (A bill category spent exactly to $0 is done, not low.)
export function lowCategories(snap) {
  const out = [];
  for (const g of snap.groups) for (const c of g.categories) {
    if (c.available < 0) out.push({ ...c, group: g.name, level: 'over' });
    else if (c.budgeted > 0 && c.available > 0 && c.available < c.budgeted * 0.15) out.push({ ...c, group: g.name, level: 'low' });
  }
  return out.sort((a, b) => a.available - b.available);
}

// ---------- demo data ----------
export function demoSnapshot() {
  const t = today();
  const m = (d) => Math.round(d * 1000);
  const cat = (name, budgeted, spent) => ({ id: name, name, budgeted: m(budgeted), activity: m(-spent), available: m(budgeted - spent), goal: 0 });
  const groups = [
    { name: 'Bills', categories: [cat('Rent / Mortgage', 2100, 2100), cat('Electric & Gas', 220, 164.12), cat('Phones & Internet', 140, 140), cat('Insurance', 310, 310)] },
    { name: 'Everyday', categories: [cat('Groceries', 1300, 1188.4), cat('Kosher butcher', 300, 212.5), cat('Gas & parking', 180, 96.3), cat('Household', 150, 161.85), cat('Takeout', 120, 104)] },
    { name: 'Kids', categories: [cat('Daycare / Playgroup', 950, 950), cat('Diapers & wipes', 90, 41.2), cat('Clothes', 100, 23.99), cat('Doctor & pharmacy', 80, 30)] },
    { name: 'Yom Tov & Shabbos', categories: [cat('Shabbos food', 400, 286.7), cat('Simchas & gifts', 150, 54)] },
    { name: 'Giving', categories: [cat('Tzedakah / Maaser', 500, 340)] },
    { name: 'Savings', categories: [cat('Emergency fund', 300, 0), cat('Pesach fund', 200, 0), cat('Tuition', 600, 0)] },
  ];
  const tx = [
    [0, 'Unger’s Kosher Market', 'Groceries', -86.42], [0, 'Heinen’s', 'Groceries', -54.18], [-1, 'Amazon', 'Diapers & wipes', -41.2],
    [-1, 'Gordon Food Service', 'Shabbos food', -63.75], [-2, 'Dorot Gardens', 'Takeout', -38], [-2, 'Paycheck', 'Ready to Assign', 3240],
    [-3, 'Dominion Energy', 'Electric & Gas', -88.12], [-4, 'Target', 'Household', -61.85], [-5, 'Tzedakah box', 'Tzedakah / Maaser', -36],
    [-5, 'Shell', 'Gas & parking', -48.3], [-6, 'Giant Eagle', 'Groceries', -112.7], [-7, 'Pediatrician copay', 'Doctor & pharmacy', -30],
  ].map(([d, payee, category, amt]) => ({ date: addDays(t, d), payee, category, amount: m(amt), memo: '', account: 'Joint checking' }));
  const all = groups.flatMap((g) => g.categories);
  return {
    fetchedAt: Date.now(), live: false, budgetName: 'Demo family budget', currency: 'USD', month: t.slice(0, 8) + '01',
    readyToAssign: m(184.5), budgeted: all.reduce((s, c) => s + c.budgeted, 0), activity: all.reduce((s, c) => s + c.activity, 0),
    groups,
    accounts: [{ name: 'Joint checking', type: 'checking', balance: m(4821.33) }, { name: 'Savings', type: 'savings', balance: m(12650) }, { name: 'Credit card', type: 'creditCard', balance: m(-1342.18) }],
    transactions: tx,
  };
}
