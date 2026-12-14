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
test('자료 URL은 실제 헤더를 확인한 경우에만 화면으로 전달',()=>{
 const src=structuredClone(main);
 src.valueRanges[0].values[0].push('완료일','관련 자료 URL');
 src.valueRanges[0].values[1].push('','https://example.org/approved');
 assert.equal(projectPoniq(src,secondary).launch.tasks[0].link,'https://example.org/approved');
 src.valueRanges[0].values[0][7]='연결하지 않는 열';
 assert.equal(projectPoniq(src,secondary).launch.tasks[0].link,undefined);
});
test('SKU 발주 수량은 원장의 모델별 값만 사용하며 판매 가능 재고로 취급하지 않음',()=>{
 const src=structuredClone(main);
 src.valueRanges[3]={values:[['모델명','발주수량(개)'],['QA-2','12'],['QA-3','5'],['취소 품목','0'],['QA-4','']]};
 const view=projectPoniq(src,secondary);
 assert.deepEqual(view.products,[{model:'QA-2',orderedQty:12},{model:'QA-3',orderedQty:5}]);
 assert.equal(view.products[0].availableStock,undefined);
 assert.equal(view.orderTotal,1234);
 assert.deepEqual(projectPoniq(main,secondary).products,[]);
});
test('손익 표는 원장 헤더 기준으로만 매칭하고 미수집을 0으로 바꾸지 않음',()=>{
 const src=structuredClone(main);
 src.valueRanges[3]={values:[['모델명','발주수량(개)','판매가/개(원)','총 원가/개(원)','순이익/개(원)','순이익률'],['QA-1','12','1,000','','0','0%']]};
 assert.deepEqual(projectPoniq(src,secondary).products,[{model:'QA-1',orderedQty:12,plannedPrice:1000,estimatedUnitCost:null,estimatedProfit:0,estimatedProfitPct:0}]);
});

test('신규 소싱 원장 403 또는 잘못된 헤더에도 출시 업무는 정상 표시',async()=>{
 for(const denied of [true,false]){
  const provider=createPoniqSheetSource({launchWorkbookId:'a',sourcingWorkbookId:'b',getPrincipal:()=> 'owner',reader:{
   readRanges(o){if(o.spreadsheetId==='a')return main;
    if(denied)throw Object.assign(Error('denied'),{code:'access_denied'});
    return {observedAt:12000,valueRanges:[{values:[['잘못된 헤더']]}]};}
  }});
  // Transport consistently returns a promise even for a preflight error.
  const result=await provider({refresh:true});
  assert.equal(result.launch.progressPct,50);
  assert.deepEqual(result.sourcing2026,{status:'error',error:denied?'access_denied':'sheet_shape'});
  assert.equal(result.observedAt,new Date(main.observedAt).toISOString());
 }
});
test('출시 원장 접근 거부 및 계정 전환은 부분 결과도 전달하지 않음',async()=>{
 for(const launchFails of [true,false]){
  const provider=createPoniqSheetSource({launchWorkbookId:'a',sourcingWorkbookId:'b',getPrincipal:()=> 'owner',reader:{
   async readRanges(o){if(o.spreadsheetId==='a'){
    if(launchFails)throw Object.assign(Error('denied'),{code:'access_denied'});return main;}
    if(!launchFails)throw Object.assign(Error('session_changed'),{code:'session_changed'});return secondary;}
  }});
  await assert.rejects(provider({refresh:true}),{code:launchFails?'access_denied':'session_changed'});
 }
});
