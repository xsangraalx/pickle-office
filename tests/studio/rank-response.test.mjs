import test from 'node:test';
import assert from 'node:assert/strict';
import {responseRows,responseSheetUrl,filterResponseRows,eligibleResponse,buildResponsePrompts,selectionFingerprint} from '../../modules/studio/rank-response.mjs';

export function rankFixture(channel='뷰티',n=620){
  const account=channel==='뷰티'?'xsangraalx':'mirca1004';
  const measuredAt='2026-12-19 03:00:00';
  const rows=Array.from({length:n},(_,i)=>({keyword:'검토키워드'+String(i).padStart(4,'0'),group:i<10?'new':'pending',rank:4+i%90,from:2,exitAt:i<10?measuredAt:'2026-12-01 03:00:00',draftState:null,requestState:null,url:i<2?`https://blog.naver.com/${account}/123`:null}));
  const recovered=[{keyword:'회복키워드',group:'recovered',rank:2,from:1,exitAt:'2026-11-01 03:00:00'}];
  const view={account,ranking:{account,measuredAt,total:n+1,observed:n+1,counts:{new:10,pending:n-10,recovered:1}},rows,recovered};
  return {channel,view,rows:responseRows(channel,view,{sourceUrl:'https://docs.google.com/spreadsheets/d/synthetic_ledger/edit'})};
}
test('hundreds of confirmed exits remain available, with separate recovered rows and scoped IDs',()=>{
  const b=rankFixture(),l=rankFixture('리빙');
  assert.equal(b.rows.filter(eligibleResponse).length,620);
  assert.equal(filterResponseRows(b.rows).length,620);
  assert.equal(filterResponseRows(b.rows,{filter:'recovered'}).length,1);
  assert.notEqual(b.rows[0].id,l.rows[0].id);
  assert.deepEqual(responseRows('생건',b.view),[]);
  assert.deepEqual(responseRows('뷰티',null),[]);
  assert.deepEqual(responseRows('뷰티',{...b.view,ranking:{...b.view.ranking,account:'mirca1004'}}),[]);
});
test('source links are exact allowlisted pages and manuscript title matches stay candidates',()=>{
  const {view}=rankFixture();
  const row=responseRows('뷰티',view,{items:[{workId:'draft-1',title:'검토키워드0000 설명',state:'검수 대기'}],sourceUrl:'https://evil.test/edit'})[0];
  assert.equal(row.draftState,null);assert.equal(row.candidates[0].workId,'draft-1');assert.equal(row.sourceUrl,null);
  assert.equal(responseSheetUrl('https://docs.google.com/spreadsheets/d/synthetic/edit#gid=3'),'https://docs.google.com/spreadsheets/d/synthetic/edit#gid=3');
  assert.equal(responseSheetUrl('https://docs.google.com/spreadsheets/d/synthetic/edit?next=evil'),null);
});
test('prompts split by account, group shared content, preserve pause and never export recovered items',()=>{
  const b=rankFixture(),l=rankFixture('리빙');
  const prompts=buildResponsePrompts([b.rows[0],b.rows[1],b.rows.at(-1),l.rows[0]]);
  assert.deepEqual(Object.keys(prompts),['뷰티','리빙']);
  assert.match(prompts.뷰티,/선택 키워드 2개 \/ 콘텐츠 그룹 후보 1개/);
  assert.match(prompts.뷰티,/임의로 신규 생성하지 말고/);
  assert.match(prompts.뷰티,/정기 신규 원고 생성 중단은 유지/);
  assert.match(prompts.뷰티,/원고 상태: 미확인/);
  assert.doesNotMatch(prompts.뷰티,/회복키워드|mirca1004/);
  assert.match(buildResponsePrompts([b.rows[0]],{mode:'new'}).뷰티,/한해서 신규 원고 작성을 1회/);
  assert.match(buildResponsePrompts([{...b.rows[0],stale:true,sample:true}]).뷰티,/합성 데모.*\n[\s\S]*직전 정상 조회/);
});
test('selection fingerprint changes for new measurements, request mode or rank changes',()=>{
  const r=rankFixture().rows[0],stamp=selectionFingerprint([r],'revise');
  for(const changed of [{...r,rank:10},{...r,measuredAt:'2026-12-19 04:00:00'},{...r,stale:true}])assert.notEqual(selectionFingerprint([changed],'revise'),stamp);
  assert.notEqual(selectionFingerprint([r],'new'),stamp);
  assert.notEqual(selectionFingerprint([],'revise'),stamp);
  assert.equal(filterResponseRows([r],{filter:'unrequested'}).length,0);
  assert.equal(filterResponseRows([{...r,requestState:'미요청'}],{filter:'unrequested'}).length,1);
});
