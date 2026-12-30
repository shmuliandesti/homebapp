import { _t } from './i18n.js';
// Brain Dump family assistant (Dec 24): the pure rules. No DOM, no store, no network.
//   buildContext  what the device sends for one request (never a token, passcode or share link)
//   cleanPlan     turns the AI's answer into review rows Home Base can really save
//   review rules  one checkbox per row, "Save N selected", own confirmation for risky changes
// Tested in test/assistant.test.mjs.
import { iso, pad } from './util.js';
import { cleanRecipe, cleanInventoryItem, cleanSuggestions } from './food-dump.js';

const fromIso = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const ISO_RX = /^\d{4}-\d{2}-\d{2}$/;
const HM_RX = /^([01]\d|2[0-3]):[0-5]\d$/;
const tidy = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const validDate = (s) => ISO_RX.test(String(s)) && iso(fromIso(String(s))) === String(s);
export const validTime = (s) => HM_RX.test(String(s));
export const norm = (s) => String(s || '').toLowerCase().replace(/^\d+\s*(x|lbs?|oz|pack(s)?|boxes|box|bags?|cans?)?\s+/i, '').replace(/[^a-z0-9\u0590-\u05ff ]/g, '').replace(/\s+/g, ' ').trim().replace(/(es|s)$/, '');

export const MAX_RECORD_SEC = 300;
/** "1:22 of 5:00" */
export function counter(sec, max = MAX_RECORD_SEC) {
  const f = (n) => `${Math.floor(n / 60)}:${pad(Math.floor(n % 60))}`;
  return `${f(Math.min(Math.max(0, sec), max))} of ${f(max)}`;
}
export const saveLabel = (n) => (n ? _t('Save {0} selected', n) : _t('Nothing selected'));
export const KIND_LABEL = { recipe: _t('Recipes'), coupon: _t('Coupons'), template: _t('Template copy'), shopping: _t('Shopping'), event: _t('Calendar'), todo: _t('To-do'), meal: _t('Meal plan'), chore: _t('Chore'), routine: _t('Routine'), reward: _t('Reward'), stars: _t('Stars'), leftover: _t('Leftover'), inventory: _t('Inventory'), place: _t('Saved place'), person: _t('Person'), sitter_step: _t('Babysitter guide'), sitter_guide: _t('Babysitter guide') };
export const KIND_COLLECTION = { recipe: 'meals', coupon: 'coupons', shopping: 'grocery', event: 'events', todo: 'todos', meal: 'mealPlan', chore: 'chores', routine: 'routines', reward: 'rewards', leftover: 'leftovers', inventory: 'inventory', place: 'funSaved', person: 'members', sitter_step: 'sitter' };
/** Changes that each need their own "are you sure", naming the item. */
export const needsConfirm = (a) => a.op === 'delete' || a.op === 'redeem' || a.op === 'share';
/** What a child's device may do: tick their own chores and routines, spend their own stars. */
export function childMay(a, kidId) {
  if (a.op === 'update' && (a.kind === 'chore' || a.kind === 'routine')) return a.done === true && (a.kid === kidId || (Array.isArray(a.children) && a.children.includes(kidId)));
  if (a.op === 'redeem' && a.kind === 'reward') return a.kid === kidId;
  return false;
}

const live = (doc, c) => (Array.isArray(doc && doc[c]) ? doc[c].filter((x) => x && !x.deleted) : []);
const assignees = (c) => [...new Set([...(Array.isArray(c?.kidIds) ? c.kidIds : []), c?.kidId].filter(Boolean))];
const pick = (o, keys) => { const out = {}; for (const k of keys) if (o[k] !== undefined && o[k] !== '' && o[k] !== null && !(Array.isArray(o[k]) && !o[k].length)) out[k] = o[k]; return out; };

/**
 * The family information for one request. Only the fields listed here ever leave the device:
 * no budget connection token, no passcode, no keys, no sitter share links.
 * opts: { today, now ('HH:MM'), weekday, viewer: {id, name, role: 'parent'|'child'}, lists: [{id,name,store}],
 *         slots: [[key,label]], planName: (plan) => text, stars: (kidId) => n, choreDone: (id) => bool,
 *         history: [{role,text}], pending: '' }
 */
export function buildContext(doc, opts) {
  const today = opts.today; const viewer = opts.viewer || { id: '', name: '', role: 'parent' };
  const child = viewer.role === 'child';
  const members = live(doc, 'members').filter((m) => m.name);
  const kidIds = new Set(members.filter((m) => m.role === 'kid').map((m) => m.id));
  const chore = (c) => ({ ...pick(c, ['id', 'title', 'stars', 'time']), child: c.kidId, children: assignees(c), completion: c.completionMode === 'any' ? 'anyone' : 'each', days: c.freq === 'weekly' ? c.days : c.freq || 'daily', done_today: opts.choreDone ? !!opts.choreDone(c.id) : undefined });
  const chores = live(doc, 'chores'); const routineIds = new Set(live(doc, 'routines').map((r) => r.id)); const alone = chores.filter((c) => !routineIds.has(c.routineId));
  const routines = live(doc, 'routines').map((r) => ({ r, list: chores.filter((c) => c.routineId === r.id && (!child || assignees(c).includes(viewer.id))).sort((a, b) => (a.routineOrder || 0) - (b.routineOrder || 0)) }))
    .filter((x) => x.list.length).map(({ r, list }) => { const all = list.map(chore); return { ...chore(r), done_today: opts.choreDone ? all.every((c) => c.done_today) : undefined, chores: all.map((c) => pick(c, ['id', 'title', 'stars', 'done_today'])) }; });
  const rewards = live(doc, 'rewards');
  let data;
  if (child) {
    data = {
      my_chores: alone.filter((c) => assignees(c).includes(viewer.id)).map(chore),
      my_routines: routines,
      my_stars: opts.stars ? opts.stars(viewer.id) : 0,
      rewards: rewards.filter((r) => !Array.isArray(r.kids) || !r.kids.length || r.kids.includes(viewer.id)).map((r) => pick(r, ['id', 'title', 'cost'])),
    };
  } else {
    const soon = (d) => typeof d === 'string' && d >= today;
    const month = today.slice(0, 7);
    data = {
      people: members.map((m) => ({ ...pick(m, ['id', 'name', 'birthdate', 'age']), role: m.role === 'kid' ? 'child' : 'parent' })),
      lists: opts.lists || [],
      templates: live(doc,'templates').map(t=>pick(t,['id','name','items'])).concat((opts.templates||[]).filter(t=>!live(doc,'templates').some(x=>x.id===t.id))),
      meal_slots: (opts.slots || []).map(([k, l]) => ({ key: k, label: l })),
      events: live(doc, 'events').filter((e) => soon(e.date) || (e.recur && e.recur.freq && e.recur.freq !== 'none' && !(e.recur.until && e.recur.until < today))).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 150)
        .map((e) => ({ ...pick(e, ['id', 'title', 'date', 'start', 'end', 'who', 'notes', 'location']), repeats: e.recur && e.recur.freq !== 'none' ? e.recur.freq : undefined, reminder_minutes: Number(e.remind) || undefined })),
      shopping: live(doc, 'grocery').filter((g) => !g.done).slice(0, 250).map((g) => ({ id: g.id, name: g.name, list: g.list || 'grocery' })),
      todos: live(doc, 'todos').filter((t) => !t.done).slice(0, 200).map((t) => pick(t, ['id', 'title', 'due', 'who', 'notes', 'recur', 'reminderTime'])),
      chores: alone.slice(0, 80).map(chore),
      routines: routines.slice(0, 40),
      stars: [...kidIds].map((id) => ({ child: id, stars: opts.stars ? opts.stars(id) : 0 })),
      rewards: rewards.slice(0, 40).map((r) => pick(r, ['id', 'title', 'cost'])),
      meal_plan: live(doc, 'mealPlan').filter((p) => !p.date || soon(p.date)).sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).slice(0, 80).map((p) => ({ id: p.id, date: p.date || '', slot: p.slot, food: opts.planName ? opts.planName(p) : '', unscheduled: !p.date, prep:p.prep })).filter((p) => p.food),
      recipes: live(doc, 'meals').slice(0, 120).map((m) => ({ ...pick(m, ['id', 'name', 'kind', 'category', 'serves']), ingredients: Array.isArray(m.ingredients) ? m.ingredients.slice(0, 80) : [] })),
      inventory: live(doc, 'inventory').slice(0, 200).map((i) => pick(i, ['id', 'name', 'quantity', 'note'])),
      leftovers: live(doc, 'leftovers').filter((l) => !l.done).map((l) => pick(l, ['id', 'name', 'made', 'useBy'])),
      holidays: live(doc, 'holidays').slice(0, 30).map((h) => pick(h, ['id', 'name', 'date', 'start', 'end', 'adults', 'kids'])),
      important_dates: live(doc, 'dates').slice(0, 60).map((d) => pick(d, ['label', 'date', 'kind'])),
      saved_places: live(doc, 'funSaved').filter((x) => x.place && (x.fav || x.been)).slice(0, 60).map((x) => ({ id: x.id, name: x.place.name, address: x.place.addr || x.place.address || undefined, been: !!x.been, rating: x.rating || undefined, note: x.note || undefined })),
      babysitter_guide: live(doc, 'sitter').filter((s) => s.kind === 'step').map((s) => pick(s, ['id', 'text', 'time'])),
      budget: { read_only: true, budgets: live(doc, 'budgets').map((b) => pick(b, ['category', 'amount'])), spending_this_month: live(doc, 'spend').filter((e) => String(e.date || '').startsWith(month)).slice(0, 150).map((e) => pick(e, ['amount', 'category', 'date', 'note'])) },
    };
  }
  let text = JSON.stringify(data);
  // Too much for one request: drop the bulkiest reference lists first, never the day-to-day ones.
  for (const k of ['important_dates', 'recipes', 'saved_places', 'holidays']) { if (text.length <= 110000) break; delete data[k]; text = JSON.stringify(data); }
  if (text.length > 110000) text = JSON.stringify({ people: data.people, lists: data.lists, meal_slots: data.meal_slots, note: _t('The rest was too large to send.') });
  return {
    today, now: opts.now, weekday: opts.weekday, family: tidy(doc && doc.family && doc.family.name, 60),
    viewer: { id: tidy(viewer.id, 60), name: tidy(viewer.name, 40), role: child ? 'child' : 'parent' },
    data: text,
    history: (opts.history || []).slice(-12).map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', text: tidy(h.text, 3000) })).filter((h) => h.text),
    pending: tidy(opts.pending, 30000),
  };
}

/**
 * The AI's answer → rows for the review sheet. Nothing here is trusted as is: every row is checked
 * against what Home Base really has. What cannot be added is named in `skipped`, never dropped.
 * ctx: { today, memberIds, kidIds, listIds, slotKeys, find: (kind, id) => record|null,
 *        openNames: (listId) => Set of norm() names, stars: (kidId) => n, viewer: {id, role} }
 */
export function cleanPlan(raw, ctx) {
  const actions = []; const skipped = [];
  const suggestions = ctx.viewer?.role === 'child' ? [] : cleanSuggestions(raw && raw.suggestions);
  const skip = (name, reason) => { const n = tidy(name, 80); if (n) skipped.push({ name: cap(n), reason: tidy(reason, 160) || _t('I couldn’t add this.') }); };
  for (const s of raw && Array.isArray(raw.skipped) ? raw.skipped.slice(0, 20) : []) skip(s && s.name, s && s.reason);
  const members = new Set(ctx.memberIds || []); const kids = new Set(ctx.kidIds || []);
  const seenShop = new Set();
  for (const r of raw && Array.isArray(raw.actions) ? raw.actions.slice(0, 60) : []) {
    if (!r || typeof r !== 'object') continue;
    const op = ['add', 'update', 'delete', 'redeem', 'share'].includes(r.op) ? r.op : 'add';
    const kind = r.kind === 'grocery' ? 'shopping' : r.kind;
    if (!KIND_LABEL[kind]) { skip(r.title || _t('Something'), _t('Home Base can’t add that kind of thing yet.')); continue; }
    const title = cap(tidy(r.title, 120));
    const who = [...new Set((Array.isArray(r.who) ? r.who : []).filter((id) => members.has(id)))];
    const kid = who.find((id) => kids.has(id)) || '';
    const date = validDate(r.date) ? r.date : '';
    const start = validTime(r.start) ? r.start : '';
    const end = start && validTime(r.end) && r.end > start ? r.end : '';
    const stars = Math.max(0, Math.min(999, Math.round(Number(r.stars) || 0)));
    const remind = Math.max(0, Math.min(20160, Math.round(Number(r.reminder_minutes) || 0)));
    const out = [];
    if (op === 'add') {
      if (kind === 'template') { const t=(ctx.templates||[]).find(t=>t.id===r.target_id);if(!t)skip(title || _t('Template'),_t('I couldn’t find that template.'));else out.push({op,kind,id:t.id,title:title || t.name}); } else if (kind === 'shopping') {
        const list = (ctx.listIds || []).includes(r.list_id) ? r.list_id : 'grocery';
        const open = ctx.openNames ? ctx.openNames(list) : new Set();
        for (const x of Array.isArray(r.items) ? r.items.slice(0, 40) : []) {
          const item = cap(tidy(x, 60)); const k = `${list}|${norm(item)}`;
          if (!item || seenShop.has(k)) continue; seenShop.add(k);
          out.push({ op, kind, item, list, already: open.has(norm(item)) });
        }
      } else if (!title) { continue; }
      else if (kind === 'event') { if (!date) skip(title, _t('I couldn’t tell which day, so I didn’t guess.')); else out.push({ op, kind, title, date, start, end, allDay: !start, who: who.length ? who : ['family'], location:tidy(r.location,300), notes:tidy(r.notes,1000), remind: start || remind >= 1440 ? remind : 0 }); }
      else if (kind === 'todo') out.push({ op, kind, title, due: date, who: who[0] || '', notes:tidy(r.notes,1000), recur:{freq:['daily','weekly','monthly','yearly'].includes(r.repeat) && date?r.repeat:'none'}, reminderTime:date && start && remind?start:'' });
      else if (kind === 'meal') { if (r.date && !date) skip(title, _t('I couldn’t tell which day, so I didn’t guess.')); else out.push({ op, kind, title, date, prep: validDate(r.prep_date) && validTime(r.prep_time) && r.notes ? {text:tidy(r.notes,300),date:r.prep_date,time:r.prep_time}:null, slot: (ctx.slotKeys || []).includes(r.slot) ? r.slot : ((ctx.slotKeys || []).includes('dinner') ? 'dinner' : (ctx.slotKeys || [])[0] || 'dinner') }); }
      else if (kind === 'chore' || kind === 'routine') {
        const steps = (Array.isArray(r.steps) ? r.steps : []).map((s) => tidy(s, 80)).filter(Boolean).slice(0, 20);
        const days = [...new Set((Array.isArray(r.days) ? r.days : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
        if (!kid) skip(title, kids.size ? _t('I couldn’t tell which child this is for.') : _t('Add a child in Settings first; chores belong to a child.'));
        else out.push({ op, kind: steps.length ? 'routine' : 'chore', title, kid, stars: stars || 1, days, steps });
      } else if (kind === 'inventory') {
        const item = cleanInventoryItem({ name: title, quantity: r.quantity, note: r.notes });
        if (item) out.push({ op, kind, title: item.name, quantity: item.quantity, note: item.note });
      } else if (kind === 'recipe') {
        // Pictures, recordings and recipe pages all use the same review shape; unreadable details stay empty.
        const recipe = cleanRecipe({ name: title, ingredients: r.items, directions: r.notes, kind: r.slot, serves: r.serves, category: r.category, source: r.source });
        if (!recipe) skip(title, _t('I couldn’t read a recipe there.'));
        else out.push({ op, kind, title: recipe.name, ingredients: recipe.ingredients, directions: recipe.directions, meal: recipe.kind, serves: recipe.serves, category: recipe.category, source: recipe.source });
      } else if (kind === 'coupon') out.push({ op, kind, title, store: tidy(r.location, 60), expires: date, code: tidy((Array.isArray(r.items) ? r.items : [])[0], 60), notes: tidy(r.notes, 200) });
      else if (kind === 'reward') out.push({ op, kind, title, stars: stars || 1 });
      else if (kind === 'stars') { if (!kid || !stars) skip(title, _t('I need a child and a number of stars.')); else out.push({ op, kind, title, kid, stars: Math.min(stars, 50) }); }
      else if (kind === 'leftover') out.push({ op, kind, title, date: date || ctx.today });
      else if (kind === 'person') out.push({ op, kind, title: tidy(title, 40), role: /child|kid/i.test(String(r.slot)) ? 'kid' : 'parent' });
      else if (kind === 'sitter_step') out.push({ op, kind, title, start });
      else skip(title, _t('Home Base can’t add that from here.'));
    } else if (op === 'share') {
      if (kind === 'sitter_guide') out.push({ op, kind, title: _t('Share the babysitter guide') }); else skip(title || _t('Sharing'), _t('Only the babysitter guide can be shared.'));
    } else {
      const rec = ctx.find ? ctx.find(kind, String(r.target_id || '')) : null;
      if (!rec) { skip(title || KIND_LABEL[kind], _t('I couldn’t find that in Home Base.')); continue; }
      const name = tidy(rec.title || rec.name || rec.text || (rec.place && rec.place.name) || title, 120);
      if (op === 'redeem') {
        if (kind !== 'reward' || !kid) skip(name, _t('I need to know which child is spending stars.'));
        else if (ctx.stars && ctx.stars(kid) < (rec.cost || 0)) skip(name, _t('There aren’t enough stars for that yet.'));
        else out.push({ op, kind, id: rec.id, title: name, kid, stars: rec.cost || 0 });
      } else if (op === 'delete') {
        if (!KIND_COLLECTION[kind]) skip(name, _t('That can’t be removed from here.'));
        else out.push({ op, kind, id: rec.id, title: name });
      } else {
        const patch = {};
        if(r.location && kind==='event')patch.location=tidy(r.location,300);
        if(kind==='inventory'){if(r.quantity)patch.quantity=tidy(r.quantity,60);if(r.notes)patch.notes=tidy(r.notes,160);}
        if(r.notes && (kind==='event'||kind==='todo'))patch.notes=tidy(r.notes,1000);
        if(kind==='meal' && validDate(r.prep_date) && validTime(r.prep_time) && r.notes)patch.prep={text:tidy(r.notes,300),date:r.prep_date,time:r.prep_time};
        if(kind==='todo'){if(['daily','weekly','monthly','yearly'].includes(r.repeat))patch.recur={freq:r.repeat};if(start && remind)patch.reminderTime=start;}
        if (title && title !== name && kind !== 'meal') patch.title = title;
        if (kind === 'meal' && title) patch.title = title;
        if (date) patch.date = date;
        if (start) { patch.start = start; if (end) patch.end = end; }
        if (r.done === true) patch.done = true;
        if (kind === 'event' && Number(r.reminder_minutes) > 0) patch.remind = remind;
        if ((kind === 'chore' || kind === 'routine' || kind === 'reward') && stars) patch.stars = stars;
        if (kind === 'todo' && who[0]) patch.who = who[0];
        if (kind === 'event' && who.length) patch.who = who;
        if ((kind === 'chore' || kind === 'routine') && kid) patch.kidTo = kid;
        if (kind === 'meal' && (ctx.slotKeys || []).includes(r.slot) && r.slot !== rec.slot) patch.slot = r.slot;
        if (!Object.keys(patch).length) { skip(name, _t('I wasn’t sure what to change.')); continue; }
        out.push({ op, kind, id: rec.id, title: name, patch, done: patch.done === true, kid: rec.kidId || '', ...((kind === 'chore' || kind === 'routine') ? { children: assignees(rec) } : {}) });
      }
    }
    for (const a of out) {
      if (ctx.viewer && ctx.viewer.role === 'child' && !childMay(a, ctx.viewer.id)) { skip(a.title || a.item, _t('Ask a parent to do this.')); continue; }
      if (ctx.viewer && ctx.viewer.role === 'child' && a.op === 'update') a.patch = { done: true };   // a child ticks a chore; never renames, re-stars or reassigns it
      actions.push({ ...a, on: !a.already });
    }
  }
  return {
    reply: tidy(raw && raw.reply, 600) || (actions.length ? _t('Got it! Here’s what I put together.') : skipped.length ? _t('I couldn’t add that.') : _t('I’m not sure what to do with that.')),
    closing: tidy(raw && raw.closing, 160),
    question: tidy(raw && raw.question, 300),
    actions, skipped, suggestions,
  };
}
/** Rows that will really be saved: ticked, and not already on the list. */
export const selected = (actions) => actions.filter((a) => a.on && !a.already);
/** The review rows as plain JSON for a follow-up ("move that to Friday"). */
export function pendingText(actions) {
  return actions.length ? JSON.stringify(actions.map(({ on, already, ...a }) => a)).slice(0, 30000) : '';
}
/** Upcoming reminders for the scheduler: [{ key, at, title, body }] from extras.dueReminders rows. */
export function reminderRows(due, fmt) {
  return due.slice(0, 300).map((r) => ({ key: r.key, at: r.fire, title: tidy(r.title, 120) || _t('Reminder'), body: fmt(r) }));
}
