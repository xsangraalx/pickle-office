import test from 'node:test';
import assert from 'node:assert/strict';
import {createPoniqSheetSource,poniqRanges,projectPoniq} from '../../modules/poniq/sheet-source.mjs';
const main={observedAt:10000,valueRanges:[
 {values:[['업무 ID','출시 단계','업무명','담당자','마감일','진행 상태'],
 ['A','제조·샘플','검수 기록','','','완료'],['B','통관·물류','검수 기록','','','예정'],['C','통관·물류','검수 기록','','','취소']]},
 {values:[['착수일','완료일','내용'],['','','통관 검수 기록']]},
 {values:[['총 발주수량','1,234']]}
]};
const secondary={observedAt:9000,valueRanges:[
 {values:[['제품ID','','','제품명','','','진행단계','공급가(원)','MOQ','','','','예상이익률','','최종판정','다음조치일'],
 ['D','','','검수 후보','','','샘플 테스트','1000','5','','','','50%','','','']]},
 {values:[['제품 ID','제품명','현재 진행 단계','','샘플 구매 상태']]}
]};
test('완료 이력 포함, 취소 제외, 재고와 발주 분리',()=>{
 const view=projectPoniq(main,secondary);
 assert.deepEqual([view.launch.tasks.length,view.launch.active,view.launch.done,view.launch.progressPct],[3,2,1,50]);
 assert.equal(view.orderTotal,1234);
 assert.equal(view.sourcing2026.products[0].filter,'샘플 확인');
 assert.equal(view.logistics.recent.length,1);
 assert.equal(view.observedAt,new Date(9000).toISOString());
});
test('원장 열이 바뀌면 0으로 대체하지 않는다',()=>{
 const copy=structuredClone(main);
 copy.valueRanges[0].values[0][5]='변경된 열';
 assert.throws(()=>projectPoniq(copy,secondary),{code:'sheet_shape'});
});
test('기존 읽기 전용 브리지에 한 원장당 한 번씩만 요청',async()=>{
 const calls=[];
 const provider=createPoniqSheetSource({launchWorkbookId:'a',sourcingWorkbookId:'b',getPrincipal:()=> 'owner',reader:{
  readRanges(o){calls.push(o);return o.spreadsheetId==='a'?main:secondary}
 }});
 assert.equal((await provider({refresh:true})).launch.progressPct,50);
 assert.deepEqual(calls.map(o=>[o.spreadsheetId,o.ranges,o.principal,o.refresh]),
 [['a',poniqRanges.launch,'owner',true],['b',poniqRanges.sourcing,'owner',true]]);
});
test('계정이 바뀌면 진행 중 응답 폐기',async()=>{
 let uid='owner', finish;
 const provider=createPoniqSheetSource({getPrincipal:()=>uid,launchWorkbookId:'a',sourcingWorkbookId:'b',reader:{
  readRanges(o){return o.spreadsheetId==='a'?new Promise(r=>finish=r):secondary}
 }});
 const out=provider();
 uid='other';finish(main);
 await assert.rejects(out,{code:'session_changed'});
});
