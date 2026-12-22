import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
const section=html.slice(html.indexOf('  let groupbuyState='),html.indexOf('  function scheduleDaysWithGroupbuy'));

function harness(){
 let clock=0, authorized=true, next='old', fail=false, calls=0, timer;
 const handlers={}, ctx={
  Date:{now:()=>clock}, location:{hash:'#groupbuy'},
  document:{visibilityState:'visible',addEventListener:(e,f)=>{handlers[e]=f;}},
  window:{OfficeSheets:{getPrincipal:()=>'owner',isAuthorized:()=>authorized,hasGroupbuy:()=>true,
   readGroupbuy:async()=>{calls++;if(fail)throw Error('temporary');return {values:[next],observedAt:clock};}},
   addEventListener:(e,f)=>{handlers[e]=f;}, dispatchEvent(){}},
  $:()=>({replaceChildren(){}}), Event:class {}, officeGateUid:'owner',officeGateGeneration:0,
  setInterval:f=>{timer=f;},renderWeeklySchedule(){}, updateScheduleHeader(){}
 };
 const api=runInNewContext(section
  .replace(/const groupbuyParser=.*?;\n/,'const groupbuyParser=async()=>({parseGroupbuySheet:values=>({rows:values}), groupbuyScheduleEvents:()=>[]});\n')
  +'\n;({readGroupbuy,state:()=>groupbuyState,pending:()=>groupbuyRequest});',ctx);
 return {ctx,api,handlers,calls:()=>calls,set:(v,s)=>{clock=v;next=s;},
  auth:v=>{authorized=v;}, fail:()=>{fail=true;}, tick:async()=>{timer();await api.pending();}};
}
test('visible groupbuy refreshes its direct source after 2 minutes without reload',async()=>{
 const h=harness();await h.api.readGroupbuy();assert.equal(h.api.state().rows[0],'old');
 h.set(119999,'latest');await h.tick();assert.equal(h.calls(),1);
 h.set(120000,'latest');await h.tick();assert.equal(h.calls(),2);assert.equal(h.api.state().rows[0],'latest');
 h.set(240000,'unused');h.fail();await h.tick();assert.equal(h.api.state().rows[0],'latest');assert.equal(h.api.state().status,'stale');
});
test('hidden, different route and expired authorization do not trigger reads; returning visible does',async()=>{
 const h=harness();await h.api.readGroupbuy();h.set(120000,'latest');
 h.ctx.document.visibilityState='hidden';await h.tick();
 h.ctx.document.visibilityState='visible';h.ctx.location.hash='#sns';await h.tick();
 h.ctx.location.hash='#groupbuy';h.auth(false);await h.tick();assert.equal(h.calls(),1);
 h.auth(true);h.handlers.visibilitychange();await h.api.pending();assert.equal(h.calls(),2);
});
test('logout discards an in-flight result and lets matching authorized session read again',async()=>{
 const h=harness();const pending=h.api.readGroupbuy();h.handlers['pickle:auth-cleared']();await pending;
 assert.equal(h.api.state(),null);await h.api.readGroupbuy();assert.equal(h.api.state().rows[0],'old');
});
