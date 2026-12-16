import test from 'node:test';
import assert from 'node:assert/strict';
import {createOwnerSheetReader} from './owner-sheet-reader.mjs';
const id='fixture_workbook_A',ranges=["'Fixture'!B5:C5"],scope='https://www.googleapis.com/auth/spreadsheets.readonly';
const fixture=()=>{let principal='owner',now=100000,status=200,count=0,grantCount=0,body={spreadsheetId:id,valueRanges:[{values:[['headerA','headerB']]}]},resolve=null;const leaseData=new Map();const leaseStore={getItem:k=>leaseData.get(k)??null,setItem:(k,v)=>leaseData.set(k,v),removeItem:k=>leaseData.delete(k)};const makeReader=()=>createOwnerSheetReader({leaseStore,getPrincipal:()=>principal,allowlist:{[id]:ranges},now:()=>now,initTokenClient:o=>({requestAccessToken(){++grantCount;o.callback({scope,access_token:'fixture-token',expires_in:3600})}}),fetchImpl:async(url,options)=>{++count;assert.equal(url.origin,'https://sheets.googleapis.com');assert.deepEqual(url.searchParams.getAll('ranges'),ranges);assert.equal(options.headers.Authorization,'Bearer fixture-token');if(resolve)await resolve;return new Response(JSON.stringify(body),{status})}});const reader=makeReader();return {reader,makeReader,leaseData,args:{spreadsheetId:id,ranges,principal:'owner'},count:()=>count,grants:()=>grantCount,setStatus:s=>status=s,advance:v=>now+=v,logout:()=>principal=null,setPrincipal:v=>principal=v,setBody:b=>body=b,delay:p=>resolve=p};};
test('never invokes Google just by reading or allows a different source',async()=>{let f=fixture();await assert.rejects(f.reader.readRanges(f.args),{code:'consent_required'});assert.throws(()=>f.reader.readRanges({...f.args,ranges:["'Fixture'!B5:D99"]}),{code:'range_not_allowed'});assert.equal(f.grants(),0);assert.equal(f.count(),0);});
test('same batch shares in-flight and cache; explicit refresh rereads',async()=>{let f=fixture();await f.reader.authorize('owner');let [a,b]=await Promise.all([f.reader.readRanges(f.args),f.reader.readRanges(f.args)]);assert.equal(f.count(),1);assert.deepEqual(a,b);a.valueRanges[0].values[0][0]='changed';assert.deepEqual(await f.reader.readRanges(f.args),b);await f.reader.readRanges({...f.args,refresh:true});assert.equal(f.count(),2);});
test('429 retains last good timestamp and cools down quota retries',async()=>{let f=fixture();await f.reader.authorize('owner');let a=await f.reader.readRanges(f.args);f.advance(2000);f.setStatus(429);for(let i=0;i<2;i++){let r=await f.reader.readRanges({...f.args,refresh:true});assert.deepEqual([r.stale,r.observedAt,r.error],[true,a.observedAt,'rate_limited']);}assert.equal(f.count(),2);});
test('401 does not ask again automatically and retains last good',async()=>{let f=fixture();await f.reader.authorize('owner');await f.reader.readRanges(f.args);f.setStatus(401);let r=await f.reader.readRanges({...f.args,refresh:true});assert.deepEqual([r.stale,r.error],[true,'consent_required']);await f.reader.readRanges({...f.args,refresh:true});assert.equal(f.count(),2);assert.equal(f.grants(),1);});
test('logged-out in-flight result is discarded with no cache leak',async()=>{let f=fixture();let finish;f.delay(new Promise(r=>finish=r));await f.reader.authorize('owner');let w=f.reader.readRanges(f.args);f.logout();finish();await assert.rejects(w,{code:'session_changed'});assert.throws(()=>f.reader.readRanges(f.args),{code:'owner_required'});});
test('rejects mismatched returned workbook without exposing values',async()=>{let f=fixture();await f.reader.authorize('owner');f.setBody({spreadsheetId:'another',valueRanges:[{values:[['do-not-return']]}]});await assert.rejects(f.reader.readRanges(f.args),{code:'unexpected_response'});});

test('revoked access does not retain last good business data',async()=>{let f=fixture();await f.reader.authorize('owner');await f.reader.readRanges(f.args);f.setStatus(403);await assert.rejects(f.reader.readRanges({...f.args,refresh:true}),{code:'access_denied'});await assert.rejects(f.reader.readRanges(f.args),{code:'access_denied'});});

test('tab-session lease restores on a new page without a new grant',async()=>{
  const f=fixture();
  await f.reader.authorize('owner');
  assert.equal(f.grants(),1);
  // Building move: old page unloads keeping the stored lease, new page
  // creates a fresh reader over the same tab-session store.
  f.reader.clear({keepStoredLease:true});
  const next=f.makeReader();
  assert.equal(next.isAuthorized('owner'),true);
  const r=await next.readRanges(f.args);
  assert.equal(r.stale,false);
  assert.equal(f.grants(),1);
});

test('stored lease is deleted on logout clear and not restored for another owner',async()=>{
  const f=fixture();
  await f.reader.authorize('owner');
  f.setPrincipal('other');
  const next=f.makeReader();
  assert.equal(next.isAuthorized('other'),false);
  assert.equal(f.leaseData.size,0);
  await assert.rejects(next.readRanges({...f.args,principal:'other'}),{code:'consent_required'});
});

test('expired stored lease is not restored',async()=>{
  const f=fixture();
  await f.reader.authorize('owner');
  f.reader.clear({keepStoredLease:true});
  f.advance(46*60e3);
  const next=f.makeReader();
  assert.equal(next.isAuthorized('owner'),false);
  assert.equal(f.leaseData.size,0);
});

test('401 deletes the stored lease',async()=>{
  const f=fixture();
  await f.reader.authorize('owner');
  assert.equal(f.leaseData.size,1);
  f.setStatus(401);
  await f.reader.readRanges({...f.args,refresh:true}).catch(()=>{});
  assert.equal(f.leaseData.size,0);
});
