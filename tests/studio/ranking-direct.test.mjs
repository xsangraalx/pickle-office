import test from 'node:test';
import assert from 'node:assert/strict';
import {rankingRanges,projectRanking,projectRecommendations} from '../../modules/studio/ranking-sheets.mjs';
import {installOfficeSheets} from '../../modules/sheets/office-host.mjs';
import {channelView} from '../../modules/studio/source.mjs';
const a=[['키워드','현재 순위'],['표본 A','4'],['표본 B','1']];
const b=[['확인일시','주제','키워드','현재순위','이전순위'],['2026-12-14 03:06','리빙','표본 A','4','3'],['2026-12-14 03:06','리빙','표본 B','1','1']];
const c=[['키워드','현재순위','추천방식'],['표본 A','4','기존 원고 검토']];
const data=(rows)=>({valueRanges:rows.map(values=>({values}))});
test('current verified batch and exact recommendation join, reject inconsistent/incomplete',()=>{
 const good=projectRanking('리빙',data([a,b,c]));
 assert.equal(good.groups.new[0].recommendation,'기존 원고 검토');
 assert.equal(projectRanking('리빙',data([a,b.slice(0,2),c])),null);
 assert.equal(projectRanking('리빙',data([[a[0],['표본 A',5],a[2]],b,c])),null);
 assert.equal(projectRanking('리빙',data([a,b,[c[0],['표본 A','5','미사용']]])).groups.new[0].recommendation,null);
});
test('owner host readChannel drives Studio view, without ranking reads for SNS or on no consent',async()=>{
 let rankingCalls=0,fail=false; const win=new EventTarget();
 const h=installOfficeSheets(win,{getPrincipal:()=> 'owner',workbookId:'agency_sheet',launchWorkbookId:'launch_sheet',sourcingWorkbookId:'source_sheet',studioWorkbookIds:{리빙:'living_sheet'},
 initTokenClient:o=>({requestAccessToken(){o.callback({access_token:'fixture',expires_in:3600,scope:o.scope});}}),
 fetchImpl:async url=>{
   const ranks=url.searchParams.getAll('ranges').includes(rankingRanges('리빙')[0]);
   if(ranks){rankingCalls++;if(fail)return new Response('',{status:500});}
   return Response.json({spreadsheetId:'living_sheet',...(ranks?data([a,b,c]):data([['ID','상태','주제','카테고리','발행일'],['최종제목'],['발행URL(선택)'],['원고ID','발행일','대분류','세부태그','메인키워드','최종제목','발행URL']].map(x=>[x])))});
 }});
 await assert.rejects(h.readChannel('리빙'));
 await h.authorizeFromClick();
 const raw=await h.readChannel('리빙');
 assert.equal(channelView(raw,'리빙').rows[0].recommendation,'기존 원고 검토');
 await h.readChannel('리빙',{includeRanking:false,force:true});assert.equal(rankingCalls,1);
 fail=true;const stale=await h.readChannel('리빙',{force:true});
 assert.equal(stale.rankingStale,true);
 assert.ok(stale.publicationEvidence.mirca1004);
});
test('Beauty history uses its own compact header and identity, not the Living column order',()=>{
 const beautyHistory=[['확인일시','키워드','현재순위','이전순위','순위변동','등록콘텐츠수','마지막등록일','대표콘텐츠URL'],
 ['2026-12-14 03:06','표본 A','4','3','','','','https://blog.naver.com/xsangraalx/123456'],
 ['2026-12-14 03:06','표본 B','1','1']];
 const out=projectRanking('뷰티',data([a,beautyHistory,c]));
 assert.equal(out.account,'xsangraalx');
 assert.equal(out.groups.new[0].url,'https://blog.naver.com/xsangraalx/123456');
});
test('overall recommendation independently honors source priority and preserves actual zero',()=>{
 const recommendation=[['우선순위','추천점수','키워드','추천방식'],['2',90,'둘','보완'],['1',0,'하나','신규'],['3','','미수집']];
 assert.deepEqual(projectRecommendations('리빙',data([[],[],recommendation])),[
 {name:'하나',priority:1,score:0,action:'신규'},{name:'둘',priority:2,score:90,action:'보완'}
 ]);
 assert.ok(rankingRanges('리빙').every(r=>/![A-Z]+:[A-Z]+$/.test(r)));
});

import {groupExitKeywords,buildTop3Snapshot} from '../../modules/studio/keyword-top3.mjs';
test('exit keywords group by shared content and similar wording, singletons stay alone',()=>{
 const rows=[
  {keyword:'수원가구단지',rank:5,from:2,url:'https://blog.naver.com/mirca1004/1'},
  {keyword:'가구단지추천',rank:7,from:3,url:'https://blog.naver.com/mirca1004/1'},
  {keyword:'검은콩두유효능',rank:6,from:1,url:null},
  {keyword:'검은콩두유',rank:4,from:2,url:null},
  {keyword:'전혀다른키워드',rank:9,from:3,url:null}];
 const groups=groupExitKeywords(rows);
 assert.equal(groups.length,3);
 assert.deepEqual(groups.map(g=>g.members.length).sort(),[1,2,2]);
 assert.equal(groups.find(g=>g.members.length===1).representative.keyword,'전혀다른키워드');
});
test('exit list is not truncated at 30',()=>{
 const header=['확인일시','키워드','현재순위','이전순위','대표콘텐츠URL'];
 const rows=Array.from({length:40},(_,i)=>['2026-12-14 03:06','키워드'+i,'5','2','']);
 const snap=buildTop3Snapshot('mirca1004',[header,...rows],{checkedAt:'2026-12-14 03:06',total:40,sample:false});
 assert.equal(snap.counts.new,40);
 assert.equal(snap.groups.new.length,40);
});
