import assert from 'node:assert/strict';
import test from 'node:test';
import {createReviewSyncController, firebaseReviewAuthorization, parseReviewWorkbookUrl}
  from '../../modules/reviews/review-controller.mjs';

const scope = 'https://www.googleapis.com/auth/spreadsheets.readonly';
function secrets() {
  const tabIds={product:1,visit:2};
  const value={
    session:{uid:'alice',owner:true,authGeneration:0},
    source:{ownerUid:'alice',workbookUrl:'https://docs.google.com/spreadsheets/d/fixture-only/edit#gid=42',tabIds},
    now:Date.UTC(2026,11,9),
    readCount:0, authCount:0, status:200, tokenUid:'alice',
    fetchImpl:null, authImpl:null
  };
  const controller=createReviewSyncController({
    getSession:()=>value.session, getSource:()=>value.source, now:()=>value.now,
    leaseMs:5000,minReadIntervalMs:2,
    authorizeSheets:args=>{value.authCount++; return value.authImpl?value.authImpl(args):{uid:value.tokenUid,accessToken:'ephemeral-fixture'};},
    fetchImpl:(url,init)=>{
      value.readCount++;
      if (value.fetchImpl) return value.fetchImpl(url,init);
      assert.equal(new URL(url).origin,'https://sheets.googleapis.com');
      assert.equal(init.redirect,'error');
      assert.equal(init.credentials,'omit');
      assert.equal(init.cache,'no-store');
      assert.equal(new URL(url).searchParams.has('access_token'),false);
      assert.equal(init.headers.Authorization,'Bearer ephemeral-fixture');
      if (value.status!==200) return new Response(null,{status:value.status});
      return new Response(JSON.stringify({
        spreadsheetId:'fixture-only',
        valueRanges:[
          [['채널'],['Instagram']],
          [['작성','마감','보고'],['원고 완료', '2026-12-13','']],
          [['체험단','제품명'],['Site','Example product']],
          [['채널'],['리빙']],
          [['방문','마감','작성','보고일','체험단','업체명'],['2026-12-11','2026-12-13','','','Site','Example visit']]
        ].map((values,index)=>({values,range:new URL(url).searchParams.getAll('ranges')[index],majorDimension:'ROWS'}))
      }));
    }
  });
  return {value,controller};
}

test('strict owner-bound link supports only Docs Sheets document URLs',()=>{
  assert.equal(parseReviewWorkbookUrl('https://docs.google.com/spreadsheets/d/fixture-only/edit#gid=42'),'fixture-only');
  for(const x of [
    'https://example.test/spreadsheets/d/fixture-only/edit',
    'https://docs.google.com.example.test/spreadsheets/d/fixture-only/edit',
    'https://user@docs.google.com/spreadsheets/d/fixture-only/edit',
    'https://docs.google.com/spreadsheets/d/fixture-only/pubhtml',
    'https://docs.google.com/spreadsheets/d/fixture-only/edit\\..'
  ]) assert.equal(parseReviewWorkbookUrl(x),null);
});

test('no popup or source read on navigation, non-owner, or other UID binding',async()=>{
  const {value,controller}=secrets();
  assert.equal(controller.view().status,'consent_required');
  assert.equal((await controller.collect()).status,'consent_required');
  value.session={uid:'not-alice',owner:false};
  assert.equal((await controller.collect({interactive:true})).status,'owner_required');
  value.session.owner=true;
  assert.equal((await controller.collect({interactive:true})).status,'source_required');
  assert.equal(value.authCount,0);
  assert.equal(value.readCount,0);
});

test('explicit same-UID consent makes one fixed read and serves memory snapshot on repeated reads',async()=>{
  const {value,controller}=secrets();
  const [a,b]=await Promise.all([controller.collect({interactive:true}),controller.collect({interactive:true})]);
  assert.equal(value.authCount,1);
  assert.equal(value.readCount,1);
  assert.deepEqual(a,b);
  assert.equal(a.status,'ready');
  assert.equal(a.rows[0].channel,'Instagram');
  assert.ok(Object.isFrozen(a.rows[0].due));
  assert.equal(controller.view().observedAt,value.now);
  assert.equal((await controller.collect()).status,'ready');
  assert.equal(value.readCount,1);
});

test('mismatched popup account denies without network',async()=>{
  const {value,controller}=secrets();
  value.tokenUid='unknown';
  const res=await controller.collect({interactive:true});
  assert.equal(res.status,'consent_required');
  assert.equal(res.code,'account_mismatch');
  assert.equal(value.readCount,0);
});

test('401 and local expiration never auto-renew and preserve authorized last-good',async()=>{
  const {value,controller}=secrets();
  const good=await controller.collect({interactive:true});
  value.now+=10;
  value.status=401;
  const dead=await controller.collect();
  assert.equal(dead.status,'consent_required');
  assert.equal(dead.observedAt,good.observedAt);
  await controller.collect();
  assert.equal(value.readCount,2);
  assert.equal(value.authCount,1);
  value.status=200;
  await controller.collect({interactive:true});
  assert.equal(value.authCount,2);
  value.now+=5001;
  assert.equal(controller.view().status,'consent_required');
  await controller.collect();
  assert.equal(value.authCount,2);
  assert.equal(value.readCount,3);
});

test('auth generation change aborts and discards an otherwise valid snapshot',async()=>{
  const {value,controller}=secrets();
  let resolve, signal;
  value.fetchImpl=(url,init)=>{signal=init.signal; return new Promise(r=>{resolve=r;});};
  const p=controller.collect({interactive:true});
  await new Promise(r=>setImmediate(r));
  assert.equal(signal.aborted,false);
  value.session.authGeneration++;
  assert.equal(controller.view().rows,null);
  assert.equal(signal.aborted,true);
  resolve(new Response('[]'));
  assert.equal((await p).rows,null);
});

test('blocked/oversized/redirected data never replaces existing snapshot',async()=>{
  const {value,controller}=secrets();
  const good=await controller.collect({interactive:true});
  for(const res of [new Response(null,{status:403}), new Response('x'.repeat(1024*1024+1)), {ok:true,redirected:true}]) {
    value.now+=10;
    value.fetchImpl=()=>res;
    const failed=await controller.collect();
    assert.equal(failed.status,'refresh_failed');
    assert.equal(failed.rows,good.rows);
    assert.equal(failed.observedAt,good.observedAt);
  }
});

test('Firebase existing auth reauth adapter requests only Sheets readonly on existing Google user',async()=>{
  let scopes=[], settings, reauth=0;
  const user={uid:'alice',email:'fixture@example.test',providerData:[{providerId:'google.com'}],
    reauthenticateWithPopup(provider){reauth++; return {user,credential:{providerId:'google.com',accessToken:'fixture'}};}};
  const auth=()=>({currentUser:user});
  auth.GoogleAuthProvider=class {
    addScope(x){scopes.push(x);}
    setCustomParameters(x){settings=x;}
  };
  const authorize=firebaseReviewAuthorization({auth});
  const output=await authorize({uid:'alice'});
  assert.deepEqual(scopes,[scope]);
  assert.equal(settings.login_hint,user.email);
  assert.equal(output.uid,'alice');
  assert.equal(reauth,1);
  await assert.rejects(authorize({uid:'someone-else'}),/authorization_unavailable/);
});

test('allowlists bounded structured 403 reason, never treats free-form message as an API diagnosis',async()=>{
  const {value,controller}=secrets();
  const good=await controller.collect({interactive:true});
  const responses=[
    [{error:{message:'sensitive',details:[{'@type':'type.googleapis.com/google.rpc.ErrorInfo',reason:'SERVICE_DISABLED'}]}},'sheets_api_disabled'],
    [{error:{errors:[{reason:'accessNotConfigured',message:'sensitive'}]}},'sheets_api_disabled'],
    [{error:{message:'SERVICE_DISABLED',details:[{reason:'SERVICE_DISABLED'}]}},'sheet_access_denied'],
    [{error:{errors:[{reason:'accessNotConfigured',message:'x'.repeat(1024*1024)}]}},'sheet_access_denied']
  ];
  for(const [payload,code] of responses){
    value.now+=10;
    value.fetchImpl=()=>new Response(JSON.stringify(payload),{status:403});
    const res=await controller.collect();
    assert.equal(res.code,code);
    assert.equal(res.status,'refresh_failed');
    assert.equal(res.rows,good.rows);
    assert.equal(JSON.stringify(res).includes('sensitive'),false);
  }
  assert.equal(value.authCount,1);
});

test('structured insufficient scope clears the token and requires another explicit same-user click',async()=>{
  for(const payload of [
    {error:{details:[{'@type':'type.googleapis.com/google.rpc.ErrorInfo',reason:'ACCESS_TOKEN_SCOPE_INSUFFICIENT'}]}},
    {error:{errors:[{reason:'insufficientPermissions'}]}}
  ]){
    const {value,controller}=secrets();
    const good=await controller.collect({interactive:true});
    value.now+=10;
    value.fetchImpl=()=>new Response(JSON.stringify(payload),{status:403});
    const res=await controller.collect();
    assert.equal(res.code,'sheets_scope_missing');
    assert.equal(res.status,'consent_required');
    assert.equal(res.rows,good.rows);
    await controller.collect();
    assert.equal(value.readCount,2);
    assert.equal(value.authCount,1);
    value.fetchImpl=null;
    assert.equal((await controller.collect({interactive:true})).status,'ready');
    assert.equal(value.authCount,2);
  }
});
