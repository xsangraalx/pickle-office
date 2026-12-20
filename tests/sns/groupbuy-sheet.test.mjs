import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GROUPBUY_STAGES, parseGroupbuySheet, groupbuyScheduleEvents, groupbuyDate, groupbuyRate} from '../../modules/sns/groupbuy-sheet.mjs';
const now=Date.parse('2026-12-12T12:00:00+09:00');
const headers=['','번호','채널','수락','제품수령','원고완료','배포완료','시작','종료','유형','제품명','가이드 링크','판매 링크','CRM링크(공구 후)','키워드','공구혜택','제공내역','제품가격','수수료율','광고비','판매가격','','','사진촬영'];
const r=(x={}, n=1)=>['',n,'채널-A','2026-12-01','2026-12-03','작성 완료','', '2026-12-05','2026-12-08','공동구매','제품 A','https://example.com/guide','https://example.com/sale','','키워드','혜택','3개',9900,.27,1000,11900,'','',''].map((v,i)=>Object.hasOwn(x,headers[i])&&headers[i]?x[headers[i]]:v);
const p=(...data)=>parseGroupbuySheet([headers,...data],{now,observedAt:2});
test('exact six stages, explicit dates, draft readiness never counts as actual delivery or close',()=>{
 const {rows,observedAt}=p(r());const x=rows[0];
 assert.deepEqual(GROUPBUY_STAGES,['공구 협의','확정','제품 수령','사진 촬영','원고 배포','공구 마감']);
 assert.deepEqual(x.stages,[true,true,true,false,false,true]);
 assert.equal(x.currentStage,'공구 마감');assert.equal(x.completed,4);
 assert.equal(x.draftReady,true);assert.equal(x.closed,true);
 assert.equal(x.start,'2026-12-05');assert.equal(x.end,'2026-12-08');
 assert.equal(x.rate,'27%');assert.equal(observedAt,2);
 assert.equal(x.sheetRow,4);
 assert.equal(x.type,'공동구매');
});
test('explicit closure and cancellation are separate; only qualifying rows emit start and end',()=>{
 const {rows}=p(r({종료:'공구 종료',배포완료:'2026-12-05'},1),r({시작:'취소'},2),r({},3),
    r({유형:'CRM'},4),r({시작:'12/5(토)',종료:'상시(2달 이내 판매 없으면 종료)'},5));
 assert.equal(rows.length,4);
 assert.deepEqual(rows.map(x=>[x.closed,x.cancelled]),[[true,false],[false,true],[true,false],[false,false]]);
 assert.equal(rows[0].currentStage,'공구 마감');
 const events=groupbuyScheduleEvents(rows);
 assert.deepEqual(events.map(e=>[e.kind,e.date,e.sheetRow]),[['start','2026-12-05',8]]);
});
test('physical source row updates when moved; unique source identity and distinct rounds do not collapse',()=>{
 const first=r({시작:'2026-12-20',종료:'2026-12-22'},10),second=r({시작:'2026-12-26',종료:'2026-12-29'},10);
 const independent=r({제품명:'같은 상품의 다른 채널',채널:'채널-B'},11);
 const a=p(first,second,independent).rows,b=p(independent,second,first).rows;
 assert.equal(new Set(a.map(x=>x.id)).size,3);assert.notEqual(a[0].id,a[1].id);
 assert.equal(a[0].id,b[2].id);assert.equal(a[1].id,b[1].id);
 assert.equal(a[2].id,b[0].id);assert.notEqual(a[2].sheetRow,b[0].sheetRow);
 assert.equal(new Set(p(first,first).rows.map(x=>x.id)).size,2);
});
test('header-driven rearrangement rejects wrong headers; money columns parsed; HTTPS links only',()=>{
 const permutation=headers.map((_,i)=>i).reverse(), transpose=row=>permutation.map(i=>row[i]);
 const data=r({'가이드 링크':'javascript:alert(1)','판매 링크':'https://trusted.example/buy?crm=1'});
 const x=parseGroupbuySheet([transpose(headers),transpose(data)],{now}).rows[0];
 assert.equal(x.product,'제품 A');assert.equal(x.guide,null);assert.equal(x.sale,'https://trusted.example/buy?crm=1');
 assert.equal(x.salePrice,11900);assert.equal(x.productPrice,9900);assert.equal(x.settlement,null);
 assert.throws(()=>parseGroupbuySheet([headers.filter(x=>x!=='배포완료'),data],{now}),/groupbuy_header/);
 assert.throws(()=>parseGroupbuySheet([headers.concat(['제품명']),data],{now}),/groupbuy_header/);
});
test('Gregorian/serial/partial and malformed intervals are not inferred; future flags not done',()=>{
 const serial=(Date.parse('2026-12-12T00:00:00Z')-Date.UTC(1899,11,30))/86400000;
 assert.equal(groupbuyDate(serial),'2026-12-12');assert.equal(groupbuyDate('2026-12-12 (토)'),'2026-12-12');
 assert.equal(groupbuyDate('2026-02-30'),null);assert.equal(groupbuyDate('12/12(토)'),null);
 const {rows}=p(r({수락:'2026-12-15',제품수령:'미제공',사진촬영:'2026-12-15',배포완료:'보류',시작:'2026-12-20',종료:'2026-12-15'}));
 assert.deepEqual(rows[0].stages,[false,false,false,false,false,false]);
 assert.equal(rows[0].currentStage,null);assert.equal(rows[0].currentStageIndex,-1);
 assert.equal(rows[0].intervalUnclear,true);assert.deepEqual(groupbuyScheduleEvents(rows),[]);
});
test('rate formatting integer/decimal/text and confirmed zero, missing distinctly',()=>{
 for(const [v,x] of [[.27,'27%'],['27.5%','27.5%'],[27,'27%'],[0,'0%'],['',null],['미확인',null],[101,null]])assert.equal(groupbuyRate(v),x);
});

test('four types, end-date closure, always-on, year-less dates, money fields',()=>{
 const {rows}=p(r({유형:'개별컨텍',종료:'상시(2달 이내 판매 없으면 종료)'},21),
   r({유형:'브랜드커넥트',시작:'12/20(일)',종료:'12/27(일)',판매가격:'29,900원'},22),
   r({유형:'체험단'},23));
 assert.equal(rows.length,2);
 assert.equal(rows[0].always,true);assert.equal(rows[0].closed,false);
 assert.equal(rows[1].start,'2026-12-20');assert.equal(rows[1].end,'2026-12-27');
 assert.equal(rows[1].closed,false);assert.equal(rows[1].salePrice,29900);
});
test('X photo column: blank is unconfirmed and never pulls a delivered row back to 사진 촬영',()=>{
 const {rows}=p(
  r({시작:'2026-12-15',종료:'2026-12-25',제품수령:'2026-12-08',원고완료:'2026-12-09',배포완료:'2026-12-10'},71),
  r({시작:'2026-12-15',종료:'2026-12-25',제품수령:'2026-12-08',원고완료:'',배포완료:''},72),
  r({시작:'2026-12-15',종료:'2026-12-25',제품수령:'2026-12-08',원고완료:'',배포완료:'',사진촬영:'2026-12-09'},73));
 assert.deepEqual(rows[0].stages,[true,true,true,false,true,false]);
 assert.equal(rows[0].currentStage,'공구 마감');assert.equal(rows[0].currentStageIndex,5);assert.equal(rows[0].photo,null);
 assert.equal(rows[1].currentStage,'사진 촬영');assert.equal(rows[1].currentStageIndex,3);assert.equal(rows[1].photo,null);
 assert.equal(rows[2].stages[3],true);assert.equal(rows[2].photo,'2026-12-09');
 assert.equal(rows[2].currentStage,'원고 배포');assert.equal(rows[2].currentStageIndex,4);
});
