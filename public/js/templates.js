export const MAX_TEMPLATES = 10;
export const STARTERS = [
  { id: 'tpl-friday', name: 'Friday checklist', starter: true, items: ['Plan Shabbos meals', 'Check groceries', 'Prepare food', 'Set the table', 'Check clothes for Shabbos', 'Tidy the main rooms'].map(name => ({ name, group: '' })) },
  { id: 'tpl-pantry', name: 'Pantry staples', starter: true, pantry: true, items: ['Milk', 'Eggs', 'Bread', 'Flour', 'Sugar', 'Oil', 'Rice', 'Pasta', 'Paper towels', 'Tissues'].map(name => ({ name, group: '' })) },
];
export function allTemplates(rows = []) { const ids = new Set(rows.map(r => r.id)); return [...STARTERS.filter(r => !ids.has(r.id)), ...rows.filter(r => !r.deleted)].sort((a,b) => a.id === 'tpl-friday' ? -1 : b.id === 'tpl-friday' ? 1 : a.id === 'tpl-pantry' ? -1 : b.id === 'tpl-pantry' ? 1 : a.name.localeCompare(b.name)); }
export function templateItems(rows) { return rows.filter(r => !r.deleted).map(r => ({ name: String(r.name || r.title || '').trim(), group: String(r.group || ''), ...(r.qty ? { qty: r.qty } : {}) })).filter(r => r.name); }
export function copyItems(template, listId, makeId) { return template.items.map(r => ({ ...r, id: makeId(), list: listId, done: false })); }
export function makeTemplate(name, rows, items, id) { const n = String(name || '').trim().slice(0,24); if (!n) return { error: 'Type a template name' }; if (allTemplates(rows).length >= MAX_TEMPLATES) return { error: 'You can have up to 10 templates' }; if (allTemplates(rows).some(r => r.name.toLowerCase() === n.toLowerCase())) return { error: 'A template already has that name' }; return { template: { id, name: n, items: templateItems(items) } }; }
