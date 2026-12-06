import test from 'node:test';
import assert from 'node:assert/strict';
import {channelView,ownerTransport,agencyRows} from '../../modules/studio/source.mjs';
const at='2026-01-01 08:00:00';
const make=(keyword,extra={})=>({keyword,rank:5,from:2,exitAt:at,...extra});
const batch={account:'mirca1004',source:'registered-rank-history-v1',measuredAt:at,
 total:4,observed:4,counts:{new:2,pending:1,recovered:1},groups:{
 new:[make('a'),make('b',{channel:'생건'})],
 pending:[make('c',{exitAt:'2025-12-28 12:00:00',draftState:'원고 없음',requestState:'미요청'})],
 recovered:[make('d',{rank:2,exitAt:'2025-12-27 12:00:00'})]}};
test('channel classification, actual exits, priority, historical dates and previous rank',()=>{
 const raw={keyword_top3:[batch]};
 const living=channelView(raw,'리빙'),health=channelView(raw,'생건');
 assert.deepEqual(living.rows.map(r=>r.keyword),['c','a']);
 assert.equal(living.rows[0].previous,null);
 assert.equal(living.rows[0].exitAt,'2025-12-28 12:00:00');
 assert.equal(living.recovered[0].keyword,'d');
 assert.deepEqual(health.rows.map(r=>r.keyword),['b']);
 assert.equal(health.account,'tatu1545');
 assert.equal(health.ranking.account,'mirca1004');
 assert.equal(channelView({keyword_top3:[{...batch,groups:{...batch.groups,new:[make('a'),make('b')]}}]},'생건').ranking,null);
});
test('five complete KST dates span year boundary; zero, absent and duplicate values',()=>{
 const raw={publicationDays:{tatu1545:[{date:'2025-12-31',count:0},{date:'2026-01-01',count:9}]},
 visitorDays:{tatu1545:[{date:'2025-12-30',visitors:1},{date:'2025-12-30',visitors:2}]}};
 const days=channelView(raw,'생건',Date.parse('2025-12-31T15:00:00Z')).days;
 assert.deepEqual(days.map(d=>d.date),['2025-12-27','2025-12-28','2025-12-29','2025-12-30','2025-12-31']);
 assert.equal(days[4].published,0);assert.equal(days[0].published,null);assert.equal(days[3].visitors,null);
});
test('publication requires evidence; source state retained',()=>{
 const raw={daangnStudio:{version:1,rows:[{id:'fixture',title:'fixture',stage:'발행 완료'}]}};
 assert.equal(agencyRows(raw)[0].stage,'발행 준비 완료');assert.equal(agencyRows(raw)[0].originalStage,'발행 완료');
});
test('owner transport is read-only even with authenticated route',async()=>{
 let reads=0;
 const win={VillageAccess:{authState:()=>({signedIn:true,uid:'fixture'}),authorize:()=>true,status:()=>({owner:{configured:true}}),canAccess:()=>({allowed:true})},
 firebase:{auth:()=>({currentUser:{uid:'fixture',getIdToken:async()=>'fixture'}})},
 fetch:async(url,options)=>{assert.equal(options.method,'GET');assert.equal(url.pathname,'/private/snsDashboard.json');reads++;return Response.json({version:1,observedAt:1});}};
 const t=ownerTransport(win);assert.deepEqual(Object.keys(t).sort(),['active','read']);await t.read();assert.equal(reads,1);
});

import {draftLink,imageLink,sheetLink,folderLink,folderName} from '../../modules/studio/studio-daangn.mjs';
import {blogItems,draftBody,draftFolder} from '../../modules/studio/source.mjs';
test('shared links stay on the exact document, image or sheet row',()=>{
 const doc='https://docs.google.com/document/d/sample/edit';
 assert.equal(draftLink(doc+'?usp=sharing#heading=h.one'),doc+'#heading=h.one');
 assert.equal(draftLink(doc.replace('.com','.com.invalid')),null);
 assert.equal(draftLink(doc+'?next=elsewhere'),null);
 const drive='https://drive.google.com/open?id=file';
 assert.equal(imageLink(drive,'file'),drive);
 assert.equal(imageLink(drive,'other'),null);
 assert.equal(imageLink(drive+'&id=file','file'),null);
 const sheet='https://docs.google.com/spreadsheets/d/sample/edit';
 assert.ok(sheetLink(sheet+'?gid=0#gid=0&range=B4:D4'));
 for(const suffix of ['#gid=0','#gid=0&range=B4:D5','?gid=1#gid=0&range=B4'])assert.equal(sheetLink(sheet+suffix),null);
});
test('beauty excludes health, item lists require identifiable records and evidence',()=>{
 const view=channelView({keyword_top3:[{...batch,account:'xsangraalx'}]},'뷰티');
 assert.ok(view.rows.some(r=>r.keyword==='a'));
 assert.ok(!view.rows.some(r=>r.keyword==='b'));
 assert.deepEqual(blogItems({},'뷰티',view),[]);
 const row={workId:'sample',title:'synthetic',draftState:'발행 예정',publishedOn:'2025-01-01'};
 const items=rows=>blogItems({blogItems:{xsangraalx:rows}},'뷰티',view);
 assert.equal(items([{...row,publishedUrl:'https://blog.naver.com/other/123'}])[0].post,null);
 assert.equal(items([{...row,publishedUrl:'https://blog.naver.com/xsangraalx/123'}])[0].state,'발행 완료');
 assert.deepEqual(items([row,{...row,title:'conflict'}]),[]);
 assert.deepEqual(items([{...row,channel:'생건'}]),[]);
});

test('manuscript folder links stay on the exact Drive folder, not a file or a redirect',()=>{
 const folder='https://drive.google.com/drive/folders/fold1';
 assert.equal(folderLink(folder),folder);
 assert.equal(folderLink(folder+'?usp=sharing'),folder);
 assert.equal(folderLink(folder+'?next=elsewhere'),null);
 assert.equal(folderLink('https://drive.google.com/file/d/fold1/view'),null);
 assert.equal(folderLink('https://drive.google.com/drive/folders/fold1#x'),null);
 assert.equal(folderLink('https://evil.example/drive/folders/fold1'),null);
 assert.equal(folderName('  원고ID_키워드  '),'원고ID_키워드');
 assert.equal(folderName('a\u0000b'),'a b');
 assert.equal(folderName('x'.repeat(121)),null);
 assert.equal(folderName(''),null);
});

test('publication cards keep the manuscript body and folder only when both are valid',()=>{
 const view=channelView({keyword_top3:[]},'뷰티');
 const base={workId:'sample',title:'synthetic',draftState:'검수 대기'};
 const items=extra=>blogItems({blogItems:{xsangraalx:[{...base,...extra}]}},'뷰티',view);
 const body='첫 줄\r\n둘째 줄';
 const ok=items({body,folderName:'원고ID',folderUrl:'https://drive.google.com/drive/folders/fold1'})[0];
 assert.equal(ok.body,'첫 줄\n둘째 줄');
 assert.deepEqual(ok.folder,{name:'원고ID',url:'https://drive.google.com/drive/folders/fold1'});
 assert.equal(items({body:'x'.repeat(20001)})[0].body,null);
 assert.equal(items({body:''})[0].body,null);
 assert.deepEqual(items({folderUrl:'https://example.com/drive/folders/fold1'})[0].folder,null);
 assert.deepEqual(items({folderName:'이름만'})[0].folder,{name:'이름만',url:null});
 assert.equal(draftBody('  a\n\n'),'a');
 assert.equal(draftBody(42),null);
 assert.equal(draftFolder({folderName:'x',folderUrl:'https://drive.google.com/drive/folders/f1'}).url,'https://drive.google.com/drive/folders/f1');
});

test('Drive share flags from the Sheets copy-link button are still the same file',()=>{
 const file='https://drive.google.com/file/d/img1/view?usp=drivesdk';
 assert.equal(imageLink(file,'img1'),'https://drive.google.com/file/d/img1/view');
 assert.equal(imageLink(file,'other'),null);
 assert.equal(imageLink(file+'&x=1','img1'),null);
 assert.equal(sheetLink('https://docs.google.com/spreadsheets/d/s/edit?usp=drivesdk&gid=0#gid=0&range=B2:H2'),
   'https://docs.google.com/spreadsheets/d/s/edit?gid=0#gid=0&range=B2:H2');
});

test('agency rows carry the manuscript body and folder the same way published cards do',()=>{
 const rows=[{id:'d1',title:'당근 소식글',stage:'검수 대기',
   imageUrl:'https://drive.google.com/file/d/img1/view?usp=drivesdk',imageId:'img1',
   sheetRowUrl:'https://docs.google.com/spreadsheets/d/s/edit?gid=1900#gid=1900&range=B2:J2',
   body:'첫 줄\n둘째 줄',folderName:'원고ID_키워드',revision:'r1'}];
 const out=agencyRows({daangnStudio:{version:1,partial:true,rows}});
 assert.equal(out.length,1);
 assert.equal(out[0].body,'첫 줄\n둘째 줄');
 assert.deepEqual(out[0].folder,{name:'원고ID_키워드',url:null});
 assert.equal(out[0].imageUrl,'https://drive.google.com/file/d/img1/view');
 assert.equal(out[0].stage,'검수 대기');
});
