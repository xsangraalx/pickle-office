import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountConfigStore} from './account-config.mjs';
const id='fixture_revenue_A', ownerId='abc', sourceConfig={clientId:'111-abcd.apps.googleusercontent.com',workbookId:'fixture_original_A',launchWorkbookId:'fixture_launch_A',sourcingWorkbookId:'fixture_sourcing_A',studioWorkbookIds:{},otherFutureKey:{ok:true}};
function fixture({value=structuredClone(sourceConfig),race,onPut}={}){
 let uid=ownerId, writes=0; const user={uid,getIdToken:async()=> 'test-owner-token'};
 const store=createAccountConfigStore({databaseURL:'https://fixture.example',getUser:()=>uid===ownerId?user:null,getPrincipal:()=>uid,fetchImpl:async (url,opts)=>{
  assert.equal(url.origin,'https://fixture.example'); assert.equal(url.pathname.startsWith('/insightsPrivate/abc/settings/officeSheets'),true);
  if(opts.method==='GET')return Response.json(value,{headers:{etag:'"root"'}});
  writes++;assert.equal(opts.method,'PUT');
  assert.equal(url.pathname,'/insightsPrivate/abc/settings/officeSheets/revenueWorkbookId.json');
  assert.equal(opts.headers['If-Match'],'null_etag');assert.equal(JSON.parse(opts.body),id);
  if(race){value.revenueWorkbookId=race;return new Response('',{status:412});}
  value.revenueWorkbookId=id;onPut?.(()=>{uid=null});return Response.json(id);
 }});
 return {store,state:()=>value,writes:()=>writes};
}
test('saves only the missing leaf while preserving all previous siblings',async()=>{
 const f=fixture(); assert.equal((await f.store.addRevenueWorkbook(ownerId,id)).revenueWorkbookId,id);
 assert.deepEqual(f.state(),{...sourceConfig,revenueWorkbookId:id});
 await f.store.addRevenueWorkbook(ownerId,id);assert.equal(f.writes(),1);
});
test('never overwrites another existing mapping',async()=>{
 const f=fixture({value:{...sourceConfig,revenueWorkbookId:'fixture_revenue_other'}});
 await assert.rejects(f.store.addRevenueWorkbook(ownerId,id),/already_set/);assert.equal(f.writes(),0);
});
test('rejects a duplicate ledger before a write',async()=>{
 const f=fixture(); await assert.rejects(f.store.addRevenueWorkbook(ownerId,sourceConfig.workbookId),/중복/);assert.equal(f.writes(),0);
});
test('412 succeeds only for an identical concurrent mapping',async()=>{
 const same=fixture({race:id}), other=fixture({race:'fixture_revenue_other'});
 assert.equal((await same.store.addRevenueWorkbook(ownerId,id)).revenueWorkbookId,id);
 await assert.rejects(other.store.addRevenueWorkbook(ownerId,id),/not_saved/);
});
test('requires an existing owner configuration',async()=>{
 const f=fixture({value:null});
 await assert.rejects(f.store.addRevenueWorkbook(ownerId,id),/missing_existing/);assert.equal(f.writes(),0);
 await assert.rejects(f.store.addRevenueWorkbook('another',id),/owner_required/);assert.equal(f.writes(),0);
});
test('session change during authorized write cannot return the setting',async()=>{
 const f=fixture({onPut:stop=>stop()}); await assert.rejects(f.store.addRevenueWorkbook(ownerId,id),/session_changed/);
});

test('warm cached SNS normalizer cannot shadow revenue config readback',async()=>{
 const {readFile}=await import('node:fs/promises');
 const config=new URL('./account-config.mjs',import.meta.url);
 const bootstrap=await readFile(new URL('../../js/office-sheets-bootstrap.js',import.meta.url),'utf8');
 const village=await readFile(new URL('../../village.html',import.meta.url),'utf8');
 const checkout=await readFile(config,'utf8');
 const cache=new Map([['?v=20261213-sns-roster',x=>{const copy={...x};delete copy.revenueWorkbookId;return copy;}]]);
 const key=checkout.match(/device-config\.mjs(\?v=[^']+)/)?.[1];
 const hostKey=bootstrap.match(/office-host\.mjs(\?v=[^']+)/)?.[1];
 assert.ok(key&&hostKey);
 assert.ok(bootstrap.includes('device-config.mjs'+key));
 assert.ok(village.includes('office-host.mjs'+hostKey+'"'));
 assert.equal(village.includes('office-host.mjs?v=20261212-poniq-sku'),false);
 const normalize=cache.get(key)??(await import(new URL('./device-config.mjs'+key,config))).normalizeDeviceConfig;
 assert.equal(normalize({...sourceConfig,revenueWorkbookId:id}).revenueWorkbookId,id);
});
