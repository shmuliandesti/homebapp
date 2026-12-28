import test from 'node:test';
import assert from 'node:assert/strict';
import { reminderMinutes, customReminderMinutes, dueReminders, remindLabel } from '../public/js/extras.js';
import { occurrences } from '../public/js/util.js';
import { reminderRows } from '../public/js/assistant.js';

test('multiple times include custom offsets and event time, without duplicates', () => {
  const ev = { id:'e', title:'School', date:'2026-12-28', start:'15:00', reminders:[0,30,45,1440,45], recur:{freq:'none'} };
  const due = dueReminders(occurrences([ev], ev.date, ev.date), new Date('2026-12-27T00:00').getTime(), new Date('2026-12-29T00:00').getTime());
  assert.deepEqual(due.map(r=>r.minutes), [1440,45,30,0]);
  assert.equal(new Set(due.map(r=>r.key)).size,4);
  assert.deepEqual(reminderRows(due, r=>r.on).map(r=>r.at), due.map(r=>r.fire));
});
test('legacy reminders preserved; turning off overrides legacy value', () => {
  assert.deepEqual(reminderMinutes({remind:60}),[60]);
  assert.deepEqual(reminderMinutes({remind:60,reminders:[]}),[]);
  assert.deepEqual(reminderMinutes({remind:0}),[]);
});
test('custom times accept minutes hours and days; reject invalid values', () => {
  assert.equal(customReminderMinutes('45','minutes'),45);
  assert.equal(customReminderMinutes('1.5','hours'),90);
  assert.equal(customReminderMinutes('14','days'),20160);
  for(const [v,u] of [['','hours'],['-2','days'],['15','days'],['0.1','minutes'],['2','unknown']]) assert.equal(customReminderMinutes(v,u),null);
  assert.equal(remindLabel(10080),'in 7 days');
});
test('moving repeating events moves all reminders, deleting cancels them', () => {
  const ev={id:'r',title:'School',date:'2026-12-28',start:'10:00',reminders:[30,90],recur:{freq:'daily'}};
  const from = new Date('2026-12-28T00:00').getTime(), to = from+2*864e5;
  const due = e=>dueReminders(occurrences([e],'2026-12-28','2026-12-29'),from,to);
  assert.equal(due(ev).length,4);
  assert.deepEqual(due({...ev,start:'11:00'}).map(r=>r.fire),due(ev).map(r=>r.fire+3600000));
  assert.deepEqual(due({...ev,deleted:true}),[]);
  assert.deepEqual(due({...ev,reminders:[]}),[]);
});
test('all-day and long custom reminders use 9 AM and the selected offset', () => {
  const o={id:'a',title:'Trip',on:'2027-01-11',allDay:true,reminders:[20160,60]};
  const fire=new Date('2026-12-28T09:00').getTime();
  assert.equal(dueReminders([o],fire,fire)[0].minutes,20160);
});