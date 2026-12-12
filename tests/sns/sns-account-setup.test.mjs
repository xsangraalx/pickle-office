import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountConfigStore} from '../../modules/sheets/account-config.mjs';

const target='sns-fake-workbook-001';
const original={clientId:'123-example.apps.googleusercontent.com',workbookId:'test-workbook-one',launchWorkbookId:'test-workbook-two',sourcingWorkbookId:'test-workbook-three',studioWorkbookIds:{}, unrelated:{ preserved:true }};
function fixture(mode){
 let live=structuredClone(original),version=0,actor={uid:'owner',getIdToken:async()=> 'fixture-auth'},puts=[];
 const store=createAccountConfigStore({databaseURL:'https://fixture.invalid',getPrincipal:()=>actor?.uid,getUser:()=>actor,fetchImpl:async(u,opts)=>{
  assert.equal(u.pathname,'/insightsPrivate/owner/settings/officeSheets.json');
  assert.equal(opts.method==='PUT'?opts.headers['If-Match']:opts.headers['X-Firebase-ETag'],'"'+version+'"'===opts.headers['If-Match']?'"'+version+'"':'true');
  if(opts.method==='PUT'){
   puts.push(JSON.parse(opts.body));
   if(mode==='conflict'){live.unrelated={changed:true};version++;return new Response('null',{status:412});}
   live=JSON.parse(opts.body);version++;
  }
  if(mode==='logout')actor=null;
  return Response.json(live,{headers:{ETag:'"'+version+'"'}});
 }});
 return {store,puts,live:()=>live};
}
test('adds only the authorized SNS source, verifies read-back and stays idempotent',async()=>{
 const f=fixture();
 assert.equal((await f.store.addSnsWorkbook('owner',target)).snsWorkbookId,target);
 assert.deepEqual(f.live(),{...original,snsWorkbookId:target});
 await f.store.addSnsWorkbook('owner',target);
 await assert.rejects(f.store.addSnsWorkbook('owner','other-sns-workbook'),/already_set/);
 assert.equal(f.puts.length,1);
});
test('leaves settings untouched on a concurrent edit or switched account',async()=>{
 const f=fixture('conflict');
 await assert.rejects(f.store.addSnsWorkbook('owner',target),/not_saved/);
 assert.equal(f.puts.length,1);
 assert.deepEqual(f.live(),{...original,unrelated:{changed:true}});
 const q=fixture('logout');
 await assert.rejects(q.store.addSnsWorkbook('owner',target),/session_changed/);
 assert.equal(q.puts.length,0);
});
