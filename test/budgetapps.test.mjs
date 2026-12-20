import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage ??= { _m: new Map(), getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } };
const ba = await import('../public/js/budgetapps.js');

test('budget apps: five providers, PocketSmith and YNAB included', () => {
  const ks = ba.PROVIDERS.map((p) => p.k);
  assert.equal(ks.length, 5);
  for (const k of ['ynab', 'pocketsmith', 'lunchmoney', 'monarch', 'copilot']) assert.ok(ks.includes(k));
});
test('budget apps: CSV parser handles quotes and commas', () => {
  const rows = ba.parseCSV('Date,Merchant,Amount\n2026-11-02,"Kosher Mart, Inc",-45.10\r\n2026-11-03,"Say ""hi""",12\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].merchant, 'Kosher Mart, Inc');
  assert.equal(rows[1].merchant, 'Say "hi"');
});
test('budget apps: Monarch export (spending negative)', () => {
  const csv = 'Date,Merchant,Category,Account,Original Statement,Notes,Amount,Tags\n2026-11-02,Kosher Mart,Groceries,Checking,,,-45.10,\n2026-11-03,Paycheck,Paychecks,Checking,,,2000,\n2026-11-05,Kosher Mart,Groceries,Checking,,,-4.90,\n';
  const s = ba.csvToSnapshot(csv, 'monarch', '2026-11-08');
  const g = s.groups.flatMap((x) => x.categories).find((c) => c.name === 'Groceries');
  assert.equal(g.activity, -50000);
  assert.equal(s.readyToAssign, 2000000);
  assert.equal(s.transactions.length, 3);
  assert.equal(g.available, 0);
});
test('budget apps: Copilot export (spending positive, income typed)', () => {
  const csv = 'date,name,amount,status,category,parent category,excluded,tags,type,account,account mask,note,recurring\n2026-11-02,Target,30.00,posted,Shopping,,false,,regular,Card,1234,,\n2026-11-03,Work,1500,posted,Income,,false,,income,Checking,99,,\n2026-11-04,Move,100,posted,,,false,,internal transfer,Checking,99,,\n';
  const s = ba.csvToSnapshot(csv, 'copilot', '2026-11-08');
  const c = s.groups.flatMap((x) => x.categories).find((x) => x.name === 'Shopping');
  assert.equal(c.activity, -30000);
  assert.equal(s.readyToAssign, 1500000);
  assert.equal(s.transactions.length, 2);
});
test('budget apps: CSV without Date/Amount is refused', () => {
  assert.throws(() => ba.csvToSnapshot('foo,bar\n1,2\n', 'monarch', '2026-11-08'));
});
test('budget apps: Lunch Money budgets and transactions', () => {
  const s = ba.lmToSnapshot({ budgets: [{ category_name: 'Groceries', category_group_name: 'Food', is_income: false, data: { '2026-11-01': { budget_to_base: 600, spending_to_base: 450 } } }, { category_name: 'Salary', is_income: true, data: { '2026-11-01': { spending_to_base: -3000 } } }],
    transactions: [{ date: '2026-11-03', payee: 'Kosher Mart', category_name: 'Groceries', amount: '45.10', to_base: 45.1 }], assets: [{ display_name: 'Cash', type_name: 'cash', to_base: 100 }] }, '2026-11-08');
  const g = s.groups[0].categories[0];
  assert.equal(g.budgeted, 600000); assert.equal(g.activity, -450000); assert.equal(g.available, 150000);
  assert.equal(s.readyToAssign, 3000000);
  assert.equal(s.transactions[0].amount, -45100);
  assert.equal(s.accounts[0].balance, 100000);
});
test('budget apps: PocketSmith budget periods', () => {
  const s = ba.psToSnapshot({ budget: [{ category: { title: 'Groceries' }, expense: { periods: [{ start_date: '2026-11-01', end_date: '2026-11-30', actual_amount: -320, forecast_amount: -500 }] } }],
    transactions: [{ date: '2026-11-02', payee: 'Kosher Mart', amount: -20, category: { title: 'Groceries' } }], accounts: [{ name: 'Checking', type: 'bank', current_balance: 900 }] }, '2026-11-08');
  const g = s.groups[0].categories[0];
  assert.equal(g.budgeted, 500000); assert.equal(g.activity, -320000); assert.equal(g.available, 180000);
  assert.equal(s.transactions[0].amount, -20000);
});
