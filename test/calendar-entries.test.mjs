import test from 'node:test';
import assert from 'node:assert/strict';
import { monthEntries } from '../public/js/calview.js';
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
