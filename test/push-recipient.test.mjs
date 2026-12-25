import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
test('push: personal reminders carry only this device recipient, cancellation leaves family reminders',async()=>{
  const old={navigator:globalThis.navigator,localStorage:globalThis.localStorage,fetch:globalThis.fetch,crypto:globalThis.crypto};const sent=[];const map=new Map();
  Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
  Object.defineProperty(globalThis,'localStorage',{value:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)},configurable:true});
  Object.defineProperty(globalThis,'navigator',{value:{serviceWorker:{getRegistration:async()=>({pushManager:{getSubscription:async()=>({endpoint:'https://fcm.googleapis.com/device-a'})}})}},configurable:true});
  globalThis.fetch=async(url,input)=>{sent.push(JSON.parse(input.body));return {ok:true};};
  try {const push=await import('../public/js/push.js?recipient-test');const session={mode:'cloud',vaultId:'a'.repeat(64),rawKey:Buffer.alloc(32).toString('base64')};const row={key:'morning-2026-12-25',at:12345,title:'Good morning',body:'Dinner is chicken',url:'#/home'};
    assert.equal(await push.syncReminders(session,[{...row,key:'event-1'}],[row]),true);
    assert.equal(sent[0].reminders[0].recipient,null);assert.equal(sent[0].reminders[1].recipient,'https://fcm.googleapis.com/device-a');assert.match(sent[0].reminders[1].key,/^device:[a-f0-9-]{36}:morning/);assert.ok(!sent[0].reminders[1].payload.includes('chicken'));
    assert.equal(await push.syncReminders(session,[{...row,key:'event-1'}],[]),true);assert.equal(sent[1].reminders.length,1);assert.equal(sent[1].device,sent[0].device);
  } finally {for(const [k,v] of Object.entries(old))Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}
});
