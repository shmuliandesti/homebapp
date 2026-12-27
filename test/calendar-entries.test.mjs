import test from 'node:test';
import assert from 'node:assert/strict';
import { monthEntries, monthTitle, monthSlice } from '../public/js/calview.js';
const day = '2026-12-25';
const events = [{id:'e',on:day,title:'Haircut',who:['mom']}, {id:'other',on:'2026-12-26'}];
const meals = [{id:'m',date:day,title:'Salmon'}, {id:'idea',date:'',title:'Soup'}];
const tasks = [{id:'t',due:day,title:'Clean fridge',who:'mom'}, {id:'undated',due:''}, {id:'done',due:day,done:true}, {id:'deleted',due:day,deleted:true}];
const all = new Set(['events','meals','tasks']);
test('month includes events, meals and explicitly dated tasks within their day',()=> {
 assert.deepEqual(monthEntries(day,events,meals,tasks,all).map(e=>[e.id,e.type]),[['e','event'],['m','meal'],['t','task'],['done','task']]);
});
for (const [type, ids] of [['events',['e']],['meals',['m']],['tasks',['t','done']]]) test(`month independently toggles ${type}`,()=> {
 assert.deepEqual(monthEntries(day,events,meals,tasks,new Set([type])).map(e=>e.id),ids);
});
test('month permits all filters off',()=>assert.deepEqual(monthEntries(day,events,meals,tasks,new Set()),[]));
test('person filter applies to events and assigned tasks; family meals and unassigned tasks stay visible',()=> {
 assert.deepEqual(monthEntries(day,events,meals,tasks,all,new Set(['kid'])).map(e=>e.id),['m','done']);
});
test('month meal label omits the slot without changing the full title', () => {
 const meal = {type:'meal', title:'Dinner: Salmon and roasted potatoes', gridTitle:'Salmon and roasted potatoes'};
 assert.equal(monthTitle(meal), 'Salmon and roasted potatoes');
 assert.equal(meal.title, 'Dinner: Salmon and roasted potatoes');
});
test('compact event times keep nonzero minutes and correctly label noon and midnight', () => {
 for (const [start, expected] of [['16:00','4p'],['16:30','4:30p'],['09:05','9:05a'],['12:00','12p'],['00:00','12a']]) {
  assert.equal(monthTitle({type:'event',title:'Haircut',start}), `${expected} Haircut`);
 }
 assert.equal(monthTitle({type:'event',title:'Trip',start:'09:00',allDay:true}), 'Trip');
 assert.equal(monthTitle({type:'task',title:'Clean fridge'}), 'Clean fridge');
});
test('month overflow count includes only the entries allowed by active filters', () => {
 const result = monthSlice(monthEntries(day,events,meals,tasks,all));
 assert.deepEqual(result.shown.map(e=>e.id), ['e','m','t']);
 assert.equal(result.more, 1);
 assert.equal(monthSlice(monthEntries(day,events,meals,tasks,new Set(['meals']))).more, 0);
});
