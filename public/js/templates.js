import { _t } from './i18n.js';
export const MAX_TEMPLATES = 10;
export const STARTERS = [
  { id: 'tpl-friday', name: _t('Friday checklist'), starter: true, items: [_t('Plan Shabbos meals'), _t('Check groceries'), _t('Prepare food'), _t('Set the table'), _t('Check clothes for Shabbos'), _t('Tidy the main rooms')].map(name => ({ name, group: '' })) },
  { id: 'tpl-pantry', name: _t('Pantry staples'), starter: true, pantry: true, items: [_t('Milk'), _t('Eggs'), _t('Bread'), _t('Flour'), _t('Sugar'), _t('Oil'), _t('Rice'), _t('Pasta'), _t('Paper towels'), _t('Tissues')].map(name => ({ name, group: '' })) },
];
export function allTemplates(rows = []) { const ids = new Set(rows.map(r => r.id)); return [...STARTERS.filter(r => !ids.has(r.id)), ...rows.filter(r => !r.deleted)].sort((a,b) => a.id === 'tpl-friday' ? -1 : b.id === 'tpl-friday' ? 1 : a.id === 'tpl-pantry' ? -1 : b.id === 'tpl-pantry' ? 1 : a.name.localeCompare(b.name)); }
export function templateItems(rows) { return rows.filter(r => !r.deleted).map(r => ({ name: String(r.name || r.title || '').trim(), group: String(r.group || ''), ...(r.qty ? { qty: r.qty } : {}) })).filter(r => r.name); }
export function copyItems(template, listId, makeId) { return template.items.map(r => ({ ...r, id: makeId(), list: listId, done: false })); }
export function makeTemplate(name, rows, items, id) { const n = String(name || '').trim().slice(0,24); if (!n) return { error: _t('Type a template name') }; if (allTemplates(rows).length >= MAX_TEMPLATES) return { error: _t('You can have up to 10 templates') }; if (allTemplates(rows).some(r => r.name.toLowerCase() === n.toLowerCase())) return { error: _t('A template already has that name') }; return { template: { id, name: n, items: templateItems(items) } }; }
