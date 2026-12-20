import test from 'node:test';
import assert from 'node:assert/strict';
import {installOfficeSheets} from './office-host.mjs';
test('owner host shares one read-only grant and clears both views on logout',async()=>{
 const w=new EventTarget();
 let requests=0;
 const config={getPrincipal:()=> 'owner',workbookId:'agency_sheet',launchWorkbookId:'launch_sheet',sourcingWorkbookId:'source_sheet',
 initTokenClient:o=>({requestAccessToken(){requests++;o.callback({access_token:'fixture',expires_in:3600,scope:o.scope});}})};
 const h=installOfficeSheets(w,config);
 assert.equal(requests,0);
 await h.authorizeFromClick();
 await h.authorizePoniq();
 assert.equal(requests,1);
 assert.ok(h.isPoniqAuthorized());
 w.dispatchEvent(new Event('pickle:auth-cleared'));
 assert.equal(h.isAuthorized(),false);
 assert.equal(h.isPoniqAuthorized(),false);
 assert.throws(()=>installOfficeSheets(w,config));
});
test('studio selects the configured workbook and does not infer missing days',async()=>{
 const w=new EventTarget();
 const bridge=installOfficeSheets(w,{getPrincipal:()=> 'owner',workbookId:'agency_sheet',launchWorkbookId:'launch_sheet',sourcingWorkbookId:'source_sheet',
 studioWorkbookIds:{리빙:'living_sheet'},
 initTokenClient:o=>({requestAccessToken(){o.callback({access_token:'fixture',expires_in:3600,scope:o.scope});}}),
 fetchImpl:async url=>{
   assert.match(String(url),/living_sheet/);
   return Response.json({spreadsheetId:'living_sheet',valueRanges:[['ID','상태','주제','카테고리','발행일'],['최종제목'],['발행URL(선택)'],['원고ID','발행일','대분류','세부태그','메인키워드','최종제목','발행URL']].map(header=>({values:[header]}))});
 }});
 await bridge.authorizeFromClick();
 const data=await bridge.readChannel('리빙');
 assert.deepEqual(data.publicationEvidence.mirca1004.rows.map(row=>row.count),[null,null,null,null,null]);
 await assert.rejects(bridge.readChannel('뷰티'),/unknown_channel/);
});
const EDUCATION_ID='test-education-sheet-id';
const BEAUTY_ID='test-beauty-sheet-id';
const REGISTRY_BASE={
 beauty:{label:'뷰티 블로그 자동화',id:BEAUTY_ID,tabs:[{name:'콘텐츠관리',gid:0},{name:'운영 검수',gid:1},{name:'오늘 발행 후보',gid:2}]},
 blog_ops:{label:'2026 블로그 운영 현황',id:'test-blog-ops-sheet-id',tabs:[{name:'1. 제품',gid:369489570}]},
};
const EDUCATION_REGISTRY={...REGISTRY_BASE,education:{label:'CRM 교육 블로그 자동화',id:EDUCATION_ID,tabs:[{name:'콘텐츠관리',gid:1781963392}]}};
function educationHost(registry){
 const w=new EventTarget();const calls=[];
 w.firebase={auth:()=>({currentUser:{uid:'owner',getIdToken:async()=>'token'}})};
 w.fetch=async url=>{calls.push({links:String(url)});return Response.json(registry);};
 const host=installOfficeSheets(w,{getPrincipal:()=> 'owner',workbookId:'agency_sheet',launchWorkbookId:'launch_sheet',sourcingWorkbookId:'source_sheet',
  initTokenClient:o=>({requestAccessToken(){o.callback({access_token:'fixture',expires_in:3600,scope:o.scope});}}),
  fetchImpl:async url=>{
   calls.push({sheets:String(url)});
   return Response.json({spreadsheetId:EDUCATION_ID,valueRanges:[
    {values:[['SP-20261201-ED01','스픽','mirca1004','직장인영어공부'],['SP-20261201-LI01','스픽','best-answer','육아맘영어공부']]},
    {values:[['제목 1'],['제목 2']]},
    {values:[['https://tolt.link/mirca1004'],['https://tolt.link/mirca1004']]},
    {values:[['원고작성',46361,46361,'https://blog.naver.com/mirca1004/224505451957'],['원고작성',46362,46362,'https://blog.naver.com/best-answer/224505500949 ']]}
   ]});
  }});
 return {host,calls};
}
test('education(스픽) ledger comes from the education registry entry, not the first 콘텐츠관리 workbook(beauty)',async()=>{
 const {host,calls}=educationHost(EDUCATION_REGISTRY);
 await host.authorizeFromClick();
 const {rows}=await host.readEducation();
 const links=calls.find(c=>c.links)?.links??'';
 assert.ok(links.includes('links/sheets.json'));
 const sheetCalls=calls.filter(c=>c.sheets).map(c=>c.sheets);
 assert.equal(sheetCalls.length,1);
 assert.ok(sheetCalls[0].includes(EDUCATION_ID),'스픽 원장을 읽어야 한다');
 assert.ok(!sheetCalls[0].includes(BEAUTY_ID),'뷰티 원장을 스픽으로 읽으면 안 된다');
 assert.equal(rows.length,2);
 assert.equal(rows[0].company,'스픽');assert.equal(rows[0].account,'mirca1004');
 assert.equal(rows[0].affiliate,'https://tolt.link/mirca1004');
 assert.equal(rows[0].planned,'12/5');assert.equal(rows[0].published,'12/5');   // 일련번호 46361 → 시트 표기 M/D
 assert.equal(rows[1].planned,'12/6');assert.equal(rows[1].published,'12/6');
 assert.equal(rows[1].url,'https://blog.naver.com/best-answer/224505500949');
});
test('education source stays unconfigured instead of inferring from a 콘텐츠관리 tab',async()=>{
 const {host,calls}=educationHost({...REGISTRY_BASE,crm:{label:'CRM 콘텐츠관리 원장',id:'test-content-tab-sheet-id',tabs:[{name:'콘텐츠관리',gid:0}]}});
 await host.authorizeFromClick();
 await assert.rejects(host.readEducation(),e=>e?.code==='education_source_unconfigured');
 assert.equal(calls.filter(c=>c.sheets).length,0);
});
