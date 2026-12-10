import test from 'node:test';
import assert from 'node:assert/strict';
import {agencyModel,dateKey,agencySettlementTasks,agencySettlementComplete} from '../modules/studio/agency-calendar.mjs';
import {parseAgencySheets} from '../modules/studio/agency-sheet.mjs';
test('invalid date and ledger year',()=>{assert.equal(dateKey('2/30',2026),null);assert.equal(dateKey('11/30',2026),'2026-11-30');});
test('monthly count separate from contract, reservations and carrot excluded',()=>{
 const publications=Array.from({length:10},(_,i)=>({id:String(i+1),date:i<7?'2026-10-01':'2026-11-01',status:i===9?'예약완료':'발행 완료'}));
 const m=agencyModel({publications,carrot:[{id:'1',date:'2026-11-01',status:'발행완료'}],drafts:[]},'2026-11','2026-12-11');
 assert.equal(m.blog,2);assert.equal(m.carrot,1);assert.equal(m.rounds[0].used,9);
});
test('missing original is not zero',()=>{assert.equal(agencyModel(null,'2026-11'),null);assert.throws(()=>parseAgencySheets([]));});
test('parse original columns and settlement',()=>{
 const note=Array(11).fill('');note[9]='2차 (11~20회)';note[10]='입금 500,000원';
 const data=parseAgencySheets([{values:[note,['No.','발행일','진행 현황','블로그 제목','URL'],['11','11/1','발행완료','제목','https://example.com']]},{values:[['원고 ID','발행일','원고 작성일','콘텐츠 유형','원본 블로그 제목','당근 소식 제목']]},{values:[['ID','발행일','원고 유형','상태']]}]);
 assert.equal(data.publications[0].id,'11');assert.equal(data.settlements[0].amount,500000);
});

test('settlement completion requires evidence',()=>{
 for(const note of ['입금 예정 500,000원','입금 500,000원','청구 완료','미입금',''])assert.equal(agencySettlementComplete(note),false,note);
 for(const note of ['정산 완료 (금액·입금일 시트 미기록)','2026-12-09 입금 500,000원 (부가세 포함)','입금 완료'])assert.equal(agencySettlementComplete(note),true,note);
});
test('settlement task threshold and stable identity',()=>{
 const make=(used,status)=>agencySettlementTasks({rounds:[{round:4,used,settlement:{status}}]});
 assert.equal(make(9,'').length,0);
 assert.equal(make(10,'')[0].id,'agency-dawon-2026-settlement-4');
 assert.match(make(10,'청구 완료')[0].title,/입금 확인/);
 assert.equal(make(10,'입금 예정 500,000원').length,1);
 assert.equal(make(10,'입금 완료').length,0);
});
