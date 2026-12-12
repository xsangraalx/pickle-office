import test from 'node:test';
import assert from 'node:assert/strict';
import {createPoniqOwnerHost} from '../../modules/poniq/owner-sheets-host.mjs';
const scope='https://www.googleapis.com/auth/spreadsheets.readonly';
test('소유자 동작 전 동의 창과 네트워크 조회가 발생하지 않는다',async()=>{
 let prompts=0, requests=0, principal='owner';
 const host=createPoniqOwnerHost({
  launchWorkbookId:'fixture_launch',sourcingWorkbookId:'fixture_sourcing',
  getPrincipal:()=>principal,initTokenClient:o=>({requestAccessToken(){prompts++;
    assert.equal(o.scope,scope);o.callback({scope,access_token:'test-token',expires_in:3600});}}),
  fetchImpl:async()=>{requests++;return new Response(null,{status:403});}
 });
 await assert.rejects(host.readPoniq(),{code:'consent_required'});
 assert.deepEqual([prompts,requests],[0,0]);
 await host.authorizePoniq();
 assert.equal(host.isPoniqAuthorized(),true);
 await assert.rejects(host.readPoniq(),{code:'access_denied'});
 assert.deepEqual([prompts,requests],[1,2]);
 principal=null; host.clearPoniq();
 assert.equal(host.isPoniqAuthorized(),false);
 assert.throws(()=>host.authorizePoniq(),{code:'owner_required'});
});
