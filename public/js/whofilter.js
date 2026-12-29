import { _t } from './i18n.js';
// Calendar people filter (Esti, Nov 8: one stacked-faces button, pick B).
// Plain functions over a Set of member ids; an empty Set means Everyone. Portable: no DOM here.

// Her rules: multi-select; Everyone clears the people; a person clears Everyone;
// tapping a selected person deselects them; the last one off returns to Everyone.
// Esti, 11:32 AM: picking the last remaining person (so EVERY member is selected) collapses to Everyone.
// allIds: every member's id (optional; without it there is no collapse).
export function toggleWho(sel, id, allIds) {
  if (id === 'family') sel.clear();
  else if (sel.has(id)) sel.delete(id);
  else {
    sel.add(id);
    if (allIds && allIds.length && allIds.every((x) => sel.has(x))) sel.clear();
  }
  return sel;
}

// Whole-family events (or ones with nobody set) always show.
export function eventShown(ev, sel) {
  if (!sel.size) return true;
  const ids = ev.who && ev.who.length ? ev.who : ['family'];
  return ids.includes('family') || ids.some((i) => sel.has(i));
}

// Button label: "Everyone" or the chosen names in family order, full names, never shortened.
export function whoLabel(sel, members) {
  if (!sel.size) return _t('Everyone');
  const names = members.filter((m) => sel.has(m.id)).map((m) => m.name);
  return names.length ? names.join(', ') : _t('Everyone');
}

export const initialOf = (name) => (String(name || '').trim()[0] || '?').toUpperCase();
