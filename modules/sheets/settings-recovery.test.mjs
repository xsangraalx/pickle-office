import test from 'node:test';
import assert from 'node:assert/strict';
import {accountConfigFailure,createAccountConfigStore} from './account-config.mjs';

test('기존 설정을 읽을 수 없는 경우와 설정 서버 일시 장애를 구분',()=>{
 for(const status of [401,403])assert.equal(accountConfigFailure(Object.assign(Error(),{status})),'config_denied');
 for(const status of [429,503])assert.equal(accountConfigFailure(Object.assign(Error(),{status})),'config_unavailable');
 assert.equal(accountConfigFailure(Error('session_changed')),'session_changed');
 assert.equal(accountConfigFailure(Object.assign(Error(),{code:'auth/network-request-failed'})),'config_unavailable');
 assert.equal(accountConfigFailure(Error('기존 설정 값 오류')),'config_invalid');
});
test('일시적인 비JSON 응답과 유효하지 않은 설정값, 접근 거부가 서로 다름',async()=>{
 const user={uid:'test-user',getIdToken:async()=>'mock-only'};
 const cook=fetchImpl=>createAccountConfigStore({databaseURL:'https://example.invalid',getUser:()=>user,getPrincipal:()=>user.uid,fetchImpl});
 const read=async fetchImpl=>{try{await cook(fetchImpl).load(user.uid);}catch(e){return accountConfigFailure(e);}};
 assert.equal(await read(async()=>new Response('<html>서버 재시작</html>')),'config_unavailable');
 assert.equal(await read(async()=>new Response('{"clientId":"wrong"}')),'config_invalid');
 assert.equal(await read(async()=>new Response(null,{status:403})),'config_denied');
});
test('같은 인증 세션의 Firebase 사용자 래퍼 교체는 재연결로 오판하지 않는다',async()=>{
 let revision=1, release;
 const provider=createAccountConfigStore({databaseURL:'https://example.invalid',
   getUser:()=>({uid:'test-user',getIdToken:async()=>'mock-only'}),
   getPrincipal:()=> 'test-user',getSessionRevision:()=>revision,
   fetchImpl:()=>new Promise(resolve=>{release=()=>resolve(new Response('null'));})});
 const until=async()=>{for(let i=0;i<5&&!release;i++)await Promise.resolve();};
 const first=provider.load('test-user');await until();release();
 assert.equal((await first).config,null);
 release=null;
 const second=provider.load('test-user');await until();revision++;release();
 await assert.rejects(second,{message:'session_changed'});
});
