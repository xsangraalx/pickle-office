import test from 'node:test';
import assert from 'node:assert/strict';
import {createLedgerClient,ledgerIntent,ledgerProgress,LEDGER_REPO} from '../../modules/studio/ledger.mjs';
const row={workId:'fixture-group',revision:'r1',text:'excluded',entry:'manual'};
const intent=ledgerIntent(row);
test('identical manual and scheduled intent; raw data excluded',()=>{
 assert.deepEqual(intent,ledgerIntent({...row,entry:'cron',keyword:'excluded'}));
 assert.deepEqual(Object.keys(intent),['action','workId','revision','key']);
 assert.notEqual(intent.key,ledgerIntent({...row,revision:'r2'}).key);
 assert.equal(ledgerIntent({...row,workId:'a:b'}),null);
});
test('independent producers share the atomic bridge reservation; uncertain calls resolve by lookup',async()=>{
 const map=new Map();let recorded=0;
 const bridge={repository:LEDGER_REPO, async reserveOrRead(i){
   if(!map.has(i.key)){map.set(i.key,{key:i.key,repository:LEDGER_REPO,recordId:'record'});recorded++;}
   return map.get(i.key);},lookup:i=>map.get(i.key)};
 const manual=createLedgerClient(()=>true,bridge),cron=createLedgerClient(()=>true,bridge);
 await Promise.all([manual.perform(row),manual.perform(row),cron.perform(row)]);
 assert.equal(recorded,1);
 bridge.reserveOrRead=()=>{throw Error('timeout')};
 assert.match(await manual.perform(row),/미확인/);
 assert.match(await manual.perform(row,true),/기록됨/);
});
test('missing or stale credentials block display and further calls; quota suppresses retries',async()=>{
 let active=true,calls=0;
 const bridge={repository:LEDGER_REPO,reserveOrRead(){calls++;active=false;return {};},lookup(){calls++;return {retryAfterSeconds:30}}};
 const client=createLedgerClient(()=>active,bridge);
 assert.equal(await client.perform(row),'세션 변경');
 await client.perform(row);assert.equal(calls,1);
 active=true;await client.perform(row,true);await client.perform(row);assert.equal(calls,2);
 assert.equal(createLedgerClient(()=>true,null).available(),false);
});
test('progress requires matching ledger entry, worker receipt, execution and result',()=>{
 const r={repository:LEDGER_REPO,key:intent.key,recordId:'rec'};
 assert.match(ledgerProgress(r,'wrong'),/기록 미확인/);
 assert.match(ledgerProgress(r,intent.key),/수신 미확인/);
 assert.match(ledgerProgress({...r,receiptId:'ack',outcome:'completed'},intent.key),/완료 미확인/);
 assert.match(ledgerProgress({...r,receiptId:'ack',runId:'run'},intent.key),/실행 기록 확인/);
 assert.match(ledgerProgress({...r,receiptId:'ack',runId:'run',resultId:'result',outcome:'completed'},intent.key),/실행 완료/);
});
