import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountConfigStore,accountConfigPath} from './account-config.mjs';
const config={clientId:'123-fixture.apps.googleusercontent.com',workbookId:'agency_fixture',launchWorkbookId:'launch_fixture',sourcingWorkbookId:'source_fixture',studioWorkbookIds:{리빙:'living_fixture'}};
function fixture(){
 let uid='owner',user={uid,getIdToken:async()=> 'fixture-token'},remote=null,etag='initial',writes=0;
 const store=()=>createAccountConfigStore({databaseURL:'https://fixture.example',getPrincipal:()=>uid,getUser:()=>user,fetchImpl:async(url,opts)=>{
   assert.equal(url.pathname,'/insightsPrivate/owner/settings/officeSheets.json');
   if(opts.method==='PUT'){
    if(opts.headers['If-Match']!==etag)return new Response('null',{status:412});
    remote=JSON.parse(opts.body);writes++;etag='changed';
   }
   return Response.json(remote,{headers:{etag}});
 }});
 return {store,writes:()=>writes,switch:()=>{uid=null;user=null;}};
}
test('one account setting follows the owner to a fresh device; no duplicate writes',async()=>{
 const f=fixture();const a=f.store(),b=f.store();
 assert.equal((await a.load('owner')).config,null);
 assert.deepEqual(await a.saveIfMissing('owner',{...config,accessToken:'not persisted'}),config);
 assert.deepEqual((await b.load('owner')).config,config);
 assert.deepEqual(await b.saveIfMissing('owner',{...config,workbookId:'other_fixture'}),config);
 assert.equal(f.writes(),1);
 f.switch();await assert.rejects(b.load('owner'),/owner_required/);
 assert.throws(()=>accountConfigPath('x/y'));
});
test('a denied read never attempts a write',async()=>{
 const u={uid:'owner',getIdToken:async()=> 'test'};
 const s=createAccountConfigStore({databaseURL:'https://fixture.example',getUser:()=>u,getPrincipal:()=>u.uid,fetchImpl:async(_,opts)=>{
 assert.equal(opts.method,'GET');return new Response('null',{status:403});
 }});
 await assert.rejects(s.saveIfMissing('owner',config),/account_config_403/);
});
test('account switch during request discards result',async()=>{
 let u={uid:'owner',getIdToken:async()=> 'test'};
 const s=createAccountConfigStore({databaseURL:'https://fixture.example',getPrincipal:()=>u?.uid,getUser:()=>u,fetchImpl:async()=>{u=null;return Response.json(config)}});
 await assert.rejects(s.load('owner'),/session_changed/);
});
