import {test} from 'node:test';
import a from 'node:assert/strict';
import {retryStudioRead,studioReadFailure} from '../modules/studio/studio-read-state.mjs';
const err=code=>Object.assign(Error('private source-id / secret'),{code});
test('classifies consent, permission, quota, schema and request errors without leaking raw messages',()=>{
 const statuses=['consent_required','access_denied','rate_limited','source_shape_or_bound','timeout'].map(code=>studioReadFailure(err(code)));
 a.equal(new Set(statuses.map(x=>x.message)).size,statuses.length);
 a.equal(statuses[1].revoked,true);
 a.equal(statuses[0].revoked,false);
 a.equal(studioReadFailure(err('unrecognized')).code,'read_failed');
 a.ok(statuses.every(x=>!x.message.includes('private')));
 a.equal(studioReadFailure(Error('source_identity')).code,'source_identity');
 a.match(studioReadFailure(err('rate_limited'),{sheet:false}).message,/저장본/);
});
test('shared CTA shown: click does not launch a competing OAuth request',async()=>{
 let auth=0,read=0;
 const x=await retryStudioRead({sheet:true,bridge:{isAuthorized:()=>false,authorizeFromClick:()=>auth++},shared:{show:()=>true},canContinue:()=>true,reload:()=>read++});
 a.equal(x,false);a.equal(auth,0);a.equal(read,0);
});
test('hidden shared CTA: use the existing authorization immediately, then retry once',async()=>{
 let auth=0,read=0;const pending=retryStudioRead({sheet:true,bridge:{isAuthorized:()=>false,authorizeFromClick(){auth++;return Promise.resolve();}},shared:{show:()=>false},canContinue:()=>true,reload:()=>read++});
 a.equal(auth,1);a.equal(read,0);a.equal(await pending,true);a.equal(read,1);
});
test('expired/replaced owner is not refreshed after authorization, and errors surface',async()=>{
 let read=0,active=true,finish;
 const p=retryStudioRead({sheet:true,bridge:{isAuthorized:()=>false,authorizeFromClick:()=>new Promise(r=>{finish=r})},canContinue:()=>active,reload:()=>read++});
 active=false;finish();a.equal(await p,false);a.equal(read,0);
 await a.rejects(retryStudioRead({sheet:true,bridge:{isAuthorized:()=>false,authorizeFromClick:()=>Promise.reject(err('consent_unavailable'))},canContinue:()=>true,reload:()=>read++}),{code:'consent_unavailable'});
 a.equal(read,0);
});
test('existing setup instead of misleading reload; authorized and legacy paths just reread',async()=>{
 let read=0,setup=0,auth=0;
 const base={canContinue:()=>true,reload:()=>read++,showSetup:()=>{setup++;return true}};
 a.equal(await retryStudioRead({...base,sheet:false}),false);a.equal(setup,1);a.equal(read,0);
 a.equal(await retryStudioRead({...base,sheet:true,bridge:{isAuthorized:()=>true,authorizeFromClick:()=>auth++}}),true);
 a.equal(await retryStudioRead({...base,sheet:false,bridge:{isAuthorized:()=>false,authorizeFromClick:()=>auth++}}),true);
 a.equal(read,2);a.equal(auth,0);
});
