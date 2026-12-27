// Backlog and household chores rules (Dec 27). Plain functions, no page code, so a native app can mirror them.
// A to-do with no date or time waits in the backlog. It becomes a chore only when a date or time is
// chosen in the calendar picker: words typed into the task ("call the dentist at 3") never schedule it.
const REPEATS = ['daily', 'weekly', 'monthly', 'yearly'];

/** May this list's items be scheduled? Never Groceries, and never a list synced to a food store. */
export const canSchedule = (listId, list) => !!listId && listId !== 'grocery' && !!list && !list.deleted && !list.store;

/**
 * The chore a backlog item turns into. sched holds only what the picker returned: { date, time, repeat, reminderTime }.
 * A time alone means today. Returns null when neither was picked, so the item stays in the backlog.
 */
export function choreFrom(src, sched, today, forChild = false) {
  const pick = sched || {};
  const time = /^\d{2}:\d{2}$/.test(pick.time || '') ? pick.time : '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(pick.date || '') ? pick.date : time ? today : '';
  if (!date) return null;
  const freq = REPEATS.includes(pick.repeat) ? pick.repeat : 'once';
  const d = new Date(date + 'T12:00:00');
  const chore = {
    title: String(src.title || '').trim(), emoji: '', kidId: src.who || '', stars: forChild ? 1 : 0,
    freq, date, days: freq === 'weekly' ? [d.getDay()] : [], monthDay: freq === 'monthly' ? d.getDate() : null,
    time, steps: [], notes: src.notes || '', reminderTime: pick.reminderTime || '', createdOn: today,
  };
  if (src.id) chore.id = `from-${src.id}`;   // the same id on every device, so a sync never makes two
  return chore;
}

/**
 * Is this chore on that day? One-time chores sit on their date and, while still open, stay on today
 * once the date has passed. Returns null for the everyday repeat rules (extras.choreOn decides those).
 */
export function choreShows(c, day, today, doneDates = []) {
  if (c.freq === 'once') {
    if (!c.date) return false;
    if (c.date === day) return true;
    return c.date < day && day === today && !doneDates.some((d) => d !== day);
  }
  if (c.date && day < c.date) return false;   // a repeating chore starts on the day that was picked
  if (c.freq === 'yearly') return !!c.date && c.date.slice(5) === day.slice(5);
  return null;
}

/** Dated to-dos saved before the backlog existed: these move to Chores. */
export const datedTodos = (todos) => (todos || []).filter((t) => t && !t.deleted && !t.done && t.due);
export const schedOfTodo = (t) => ({ date: t.due, time: '', repeat: t.recur && t.recur.freq, reminderTime: t.reminderTime || '' });
