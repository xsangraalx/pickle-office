import test from 'node:test';
import assert from 'node:assert/strict';
import {renderRankWorkspace} from '../../modules/studio/rank-workspace.mjs';
import {createResponseState,responseRows} from '../../modules/studio/rank-response.mjs';
import {createDom,elements,pressByText} from './fake-dom.mjs';
import {mountStudio} from '../../modules/studio/panel.mjs';
import {tick} from './fake-dom.mjs';

function fixture(channel,n=620){
 const account=channel==='뷰티'?'xsangraalx':'mirca1004';
 const measuredAt='2026-12-19 03:00:00';
 const view={account,ranking:{account,measuredAt,counts:{new:10,pending:n-10,recovered:1}},
 rows:Array.from({length:n},(_,i)=>({keyword:'키워드'+String(i).padStart(4,'0'),rank:4+i%80,from:2,exitAt:measuredAt,group:i<10?'new':'pending'})),
 recovered:[{keyword:'회복항목',rank:2,from:1,exitAt:'2026-12-01 03:00:00',group:'recovered'}]};
 return {channel,view,rows:responseRows(channel,view)};
}
function harness(){
 const {doc,root}=createDom(),state=createResponseState(),copied=[];let live=true;
 const data=[fixture('뷰티'),fixture('리빙',70)];
 const win={isSecureContext:true,navigator:{clipboard:{writeText:async text=>copied.push(text)}}};
 const mount=(channel='뷰티')=>{root.replaceChildren();return renderRankWorkspace(root,{state,channel,getData:()=>data,canUse:()=>live,win});};
 const byLabel=label=>elements(root,e=>e.getAttribute('aria-label')===label)[0];
 const click=text=>pressByText(root,text);
 const check=label=>{const c=byLabel(label);assert(c&&!c.disabled);c.checked=true;c.onchange();};
 return {root,state,data,copied,mount,byLabel,click,check,revoke(){live=false}};
}
test('50-row pagination, page-only selection and cross-account selection retain only requested keywords',()=>{
 const h=harness();h.mount();
 assert.equal(elements(h.root,e=>e.tagName==='INPUT'&&e.type==='checkbox'&&!e.getAttribute('aria-label')?.startsWith('현재')).length,50);
 h.check('현재 페이지 키워드 선택');assert.equal(h.state.selected.size,50);
 h.click('다음');h.check('현재 페이지 키워드 선택');assert.equal(h.state.selected.size,100);
 h.state.page=0;h.mount('리빙');h.check('키워드0000 선택');assert.equal(h.state.selected.size,101);
 h.click('요청문 만들기');assert.match(h.state.prompts.뷰티,/선택 키워드 100개/);assert.match(h.state.prompts.리빙,/선택 키워드 1개/);
 h.mount('뷰티');assert.equal(h.state.selected.size,101);
 const search=h.byLabel('이탈 키워드 검색');search.value='없는검색결과';search.oninput();assert.match(h.root.textContent,/조건에 맞는 키워드가 없습니다/);assert.equal(h.state.selected.size,101);
});
test('copying never marks AI accepted; changed selection and mode cannot copy an old prompt',async()=>{
 const h=harness();h.mount();h.check('키워드0000 선택');h.click('요청문 만들기');
 assert.doesNotMatch(elements(h.root,e=>e.className==='rw-selection')[0].textContent,/현재 페이지 밖/);
 h.click('요청문 복사');await tick();assert.equal(h.copied.length,1);
 assert.equal(h.data[0].rows[0].requestState,undefined);assert.match(h.root.textContent,/복사는 AI 접수가 아닙니다/);
 h.check('키워드0001 선택');
 assert.equal(elements(h.root,e=>e.tagName==='BUTTON'&&e._text==='요청문 복사')[0].disabled,true);
 h.click('요청문 복사');await tick();assert.equal(h.copied.length,1);
 const mode=h.byLabel('요청 유형');mode.value='new';mode.onchange();h.click('요청문 만들기');
 assert.match(h.state.prompts.뷰티,/신규 원고 작성을 1회/);
 h.revoke();h.click('바로 복사');await tick();assert.equal(h.copied.length,1);
});
test('new batch removes recovered selections and missing sources do not fabricate zero or prompts',()=>{
 const h=harness();h.mount();h.check('키워드0000 선택');h.click('요청문 만들기');
 h.data[0].rows[0].group='recovered';h.data[0].rows[0].rank=2;h.mount();
 assert.equal(h.state.selected.size,0);assert.equal(elements(h.root,e=>e.tagName==='BUTTON'&&e._text==='요청문 복사')[0].disabled,true);
 h.data[0]={channel:'뷰티',rows:[],view:null};h.mount();
 assert.match(h.root.textContent,/현재 계정의 검증된 순위 자료가 없습니다/);
 assert.equal(elements(h.root,e=>e.tagName==='STRONG'&&e._text==='미연결').length,3);
 const filter=h.byLabel('이탈 상태');filter.value='recovered';filter.onchange();assert(h.byLabel('현재 페이지 키워드 선택').disabled);
});
test('Studio reuses one source read, adds rank navigation and clears selected private content on revocation',async()=>{
 const {root,doc}=createDom();let active=true,calls=0;const rank=fixture('뷰티',10);
 const snapshot={source:'registered-rank-history-v1',account:'xsangraalx',measuredAt:'2026-12-19 03:00:00',total:10,observed:10,
 counts:{new:10,pending:0,recovered:0},groups:{new:rank.view.rows,pending:[],recovered:[]}};
 const win={document:doc,addEventListener(){},removeEventListener(){}};
 const stop=mountStudio(root,{win,initialChannel:'뷰티',initialMenu:'순위 대응',transport:()=>({active:()=>active,read:async()=>{calls++;return {keyword_top3:[snapshot]}}})});
 try{
  await tick();const box=elements(root,e=>e.getAttribute('aria-label')==='키워드0000 선택')[0];box.checked=true;box.onchange();pressByText(root,'요청문 만들기');
  assert.match(elements(root,e=>e.tagName==='TEXTAREA')[0].value,/키워드0000/);
  pressByText(root,'자동화 메인');pressByText(root,'발행 관리');pressByText(root,'순위 대응');assert.equal(calls,1);
  assert.equal(elements(root,e=>e.tagName==='INPUT'&&e.getAttribute('aria-label')==='키워드0000 선택')[0].checked,true);
  active=false;pressByText(root,'한눈에 보기');assert.match(root.textContent,/소유자 확인 후/);assert.equal(elements(root,e=>e.tagName==='TEXTAREA').length,0);
 }finally{stop()}
});
