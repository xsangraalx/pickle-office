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
