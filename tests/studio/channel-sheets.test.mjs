import {studioChannelRanges,parseStudioChannelSheet,readStudioChannelSheet,applyStudioChannelSheet} from '../../modules/studio/channel-sheets.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const now=Date.parse('2026-12-10T15:01:00Z'),account='fixture-account';
const V=values=>({values});
const A=(rows=[])=>V([['원고ID','발행일','대분류','세부태그','메인키워드','최종제목','발행URL'],...rows]);
const URL=(id,host='blog.naver.com')=>'https://'+host+'/'+account+'/'+id;
const archive=(id,when,url,title='published excerpt')=>[id,when,'','','',title,url];
const legacy=(rows,posts=[],titles=[],channel='뷰티',coverage=[],ar=[])=>parseStudioChannelSheet({channel,account,now,completePublicationDates:coverage,valueRanges:[
  V([['ID','상태',channel==='뷰티'?'블로그':'주제','카테고리','발행일'],...rows]), V([['최종제목'],...titles]), V([['발행URL(선택)'],...posts]), A(ar)
]});
const health=(rows,post,archive,coverage=[])=>parseStudioChannelSheet({channel:'생건',account,now,completePublicationDates:coverage,valueRanges:[
 V([['번호','작성일','상태','카테고리','타겟 키워드','제목'],...rows]),V([['발행 URL'],...post]),A(archive)
]});
test('KST rolling 5 days across UTC midnight; future, today and reservations excluded',()=>{
 let s=legacy([['p','발행완료','','','2026-12-06'],['t','발행완료','','','2026-12-11'],['r','예약완료','','','2026-12-07'],['f','발행완료','','','2026-12-12']],[[URL(1)],[URL(2)],[],[URL(4)]]);
 assert.deepEqual(s.publicationDays,[{date:'2026-12-06',count:1},...['07','08','09','10'].map(d=>({date:'2026-12-'+d,count:null}))]);
 assert.equal(s.issues.unknownPublishDate,1);
});
test('unobserved not zero; truly covered days may show 0',()=>{
 let s=legacy([],[],[],'리빙',['2026-12-07']);assert.deepEqual(s.publicationDays.map(r=>r.count),[null,0,null,null,null]);
 assert.equal(s.manuscriptSeries.count,0);
 assert.equal(s.manuscriptSeries.readyNow,null);
});
test('health joins archive by ID and never treats 작성일 as 발행일',()=>{
 let s=health([[1,'2026-12-08','발행완료','','','Test'],[2,'2026-12-09','발행완료']],[['https://m.blog.naver.com/'+account+'/351']],[[1,'2026-12-10'],[3,'2026-12-09']]);
 assert.deepEqual(s.publicationDays.map(r=>r.count),[null,null,null,null,1]);
 assert.equal(s.items[0].publishedUrl,'https://blog.naver.com/'+account+'/351');
 assert.equal(s.issues.unknownPublishDate,1);assert.equal(s.issues.archiveUnmatched,1);
});
test('publication item does not fabricate URL or surface unsupported state',()=>{
 let s=legacy([['p','발행완료','','','2026-12-06'],['d','검수필요'],['u','new marker'],['b','보류']],[['https://blog.naver.com/someone-else/24']],[['pub'],['draft'],['unknown'],['held']]);
 assert.equal(s.publicationDays[0].count,null);assert.equal(s.issues.unverifiedPublication,1);assert.equal(s.items.length,1);assert.equal(s.items[0].draftState,'검수 대기');assert.equal(s.manuscriptSeries.ready,null);
});
test('unknown status and invalid Gregorian dates prevent false zero',()=>{
 let s=legacy([['p','발행완료','','','2026-02-30'],['unknown','not-mapped']],[],[],'뷰티',['2026-12-10']);
 assert.equal(s.publicationDays[4].count,null);assert.equal(s.issues.unknownState,1);assert.equal(s.issues.unknownPublishDate,1);
});
test('strict mismatch, duplicate ID hard fail, no fallback to unrelated channel',()=>{
 assert.throws(()=>legacy([['repeat','발행완료','','','2026-12-06'],['repeat','보류']]),/source_identity/);
 assert.throws(()=>parseStudioChannelSheet({channel:'뷰티',account,valueRanges:[V([['상태']]),V([['최종제목']]),V([['발행URL(선택)']])]}),/source_shape/);
 assert.throws(()=>studioChannelRanges('대행'),/unknown_channel/);
});
test('shared bounded transport keeps observation time and stale signal',async()=>{
 let r=await readStudioChannelSheet({readRanges:x=>{assert.deepEqual(x.ranges,studioChannelRanges('리빙'));assert.equal(x.refresh,true);return {spreadsheetId:'fixture-only-book',valueRanges:[V([['ID','상태','주제','카테고리','발행일']]),V([['최종제목']]),V([['발행URL(선택)']]),A()],observedAt:25,stale:true,error:'rate_limited'};},spreadsheetId:'fixture-only-book',principal:'owner',account,channel:'리빙',refresh:true,now});
 assert.equal(r.sourceUrl,'https://docs.google.com/spreadsheets/d/fixture-only-book/edit');assert.equal(r.observedAt,25);assert.equal(r.stale,true);assert.equal(r.error,'rate_limited');assert.equal(r.publicationDays[4].count,null);
});
test('merges only selected channel without overwriting visits, rank or agency',()=>{
 let s=legacy([['p','발행완료','','','2026-12-06']]);
 let a={agencyDirectSheets:{ok:true},visitorDays:{arbitrary:[]},keyword_top3:[1],blogItems:{other:[]},manuscripts:{series:[{channel:'리빙'}]}};
 let r=applyStudioChannelSheet(a,s);
 assert.equal(r.visitorDays,a.visitorDays);assert.equal(r.agencyDirectSheets,a.agencyDirectSheets);assert.equal(r.keyword_top3,a.keyword_top3);
 assert.deepEqual(r.manuscripts.series.map(x=>x.channel),['리빙','뷰티']);
 assert.equal(r.publicationEvidence[account].rows[4].count,null);assert.deepEqual(r.blogItems.other,[]);
});

test('archive and matching content count once; archive-only history is kept and URL variants de-duplicate',()=>{
 const r=legacy([['one','발행완료','','','2026-12-06']],[[URL(11)]],[['same title']],'뷰티',[],
   [archive('one','2026-12-06',URL(11,'m.blog.naver.com')+'/'),archive('dup','2026-12-06',URL(11)),archive('alone','2026-12-07',URL(12))]);
 assert.deepEqual(r.publicationDays.map(x=>x.count),[1,1,null,null,null]);
 assert.deepEqual(r.items.filter(x=>x.publishedUrl).map(x=>x.workId),['one','alone']);
});
test('ambiguous same URL on different dates is not fabricated as two posts',()=>{
 const r=legacy([],[],[],'리빙',[],[archive('one','2026-12-06',URL(11)),archive('dup','2026-12-07',URL(11))]);
 assert.deepEqual(r.publicationDays.map(x=>x.count),[null,null,null,null,null]);
 assert.equal(r.issues.archiveConflicts,1);
});

test('publication dates with time or dotted format still count',()=>{
 let s=legacy([['p','발행완료','','','2026-12-06 10:30'],['q','발행완료','','','2026. 12. 07.']],[[URL(21)],[URL(22)]],[['a'],['b']]);
 assert.deepEqual(s.publicationDays.map(x=>x.count),[1,1,null,null,null]);
});

test('원고 재고와 발행일, 보류를 분리하고 발행 집계는 바꾸지 않는다',()=>{
 const sheet=legacy([['x','원고완료','','키챌 CRM'],['y','발행예정','','체험단','2026-12-15'],['z','보류']],[],[['초안'],['발행 예정'],['보류']]);
 const rows=applyStudioChannelSheet({},sheet).blogItems[account];
 assert.equal(rows[0].stock,true);
 assert.equal(rows[0].kind,'키챌 · CRM');
 assert.equal(rows[1].publishOn,'2026-12-15');
 assert.equal(rows[2].draftState,'보류');
 assert.equal(sheet.manuscriptSeries.published,0);
});
