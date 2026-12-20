import test from 'node:test';
import assert from 'node:assert/strict';
import {indexData,directory,fixedWeekVisitors,verifiedUrl,visitorStats,postingView} from '../../modules/sns/center-view.mjs';

test('fixed slots require source confirmation, preserve zero and reject shifted weekly alignment',()=>{
  const raw={visitors_7d:[null,10,0,20,30,40,null],visitor_window:'12.08~12.12'};
  const days=fixedWeekVisitors(raw,{start:'2026-12-07'});
  assert.equal(days.length,5);assert.deepEqual(days[1],{date:'2026-12-09',visitors:0});
  assert.deepEqual(fixedWeekVisitors(raw,{start:'2026-12-14'}),[]);
  assert.deepEqual(fixedWeekVisitors({...raw,visitors_7d:raw.visitors_7d.slice(0,6)},{start:'2026-12-07'}),days);
});
test('do not use the ongoing day, substitute zero or inflate comparison with an incomplete or provisional window',()=>{
  const now=Date.parse('2026-12-12T15:30:00Z');
  const row={id:'nb-living'};
  const prior={'2026-12-03':10,'2026-12-04':10,'2026-12-05':0,'2026-12-06':10,'2026-12-07':10,'2026-12-13':990};
  const live={id:'living-main',visitors_7d:[null,10,0,20,30,40,null],visitor_window:'12.08~12.12',visitor_daily:prior};
  const sns={channels:[live],week:{start:'2026-12-07'},channel_board:{as_of:{feed:'2026-12-12T23:42:51+09:00'}}};
  const a=visitorStats(row,sns,now);
  assert.equal(a.points.length,10);assert.equal(a.average,20);assert.equal(a.delta,150);
  assert.equal(visitorStats(row,{...sns,channels:[{...live,visitor_through_today:true}]},now).partial,true);
  assert.equal(visitorStats(row,{...sns,channels:[{...live,visitor_through_today:true}]},now).delta,null);
  delete prior['2026-12-05'];assert.equal(visitorStats(row,sns,now).delta,null);
});
test('all platforms remain, missing links are not invented, and unsafe URL is not clickable',()=>{
 const d=directory([{channels:[{id:'other',platform:'기타',name:'다른 계정'},
   {id:'blog',platform:'네이버 블로그',name:'채널',url:'https://blog.naver.com/known'},
   {id:'thread',platform:'스레드',name:'URL 미확인'}]}]);
 assert.deepEqual(d.map(x=>x[0]),['네이버 블로그','스레드','기타']);
 assert.equal(d[0][1][0].accountId,'known');assert.equal(d[1][1][0].accountId,null);
 assert.equal(verifiedUrl('javascript:alert(1)'),null);
});

test('publication bars use Studio evidence and only total five known dates',()=>{
  const now=Date.parse('2026-12-12T15:30:00Z');
  const rows=[0,4,1,0,3,99].map((count,i)=>({date:'2026-12-'+String(i+8).padStart(2,'0'),count}));
  const roster={mirca1004:{rows}};
  const v=postingView({},'리빙',roster,now);
  assert.deepEqual(v.days.map(day=>day.published),[0,4,1,0,3]);assert.equal(v.total,8);
  rows[3].count=null;assert.equal(postingView({},'리빙',roster,now).total,null);
});

test('latest source index fills its KST day without inventing a date for undated grades',()=>{
 const now=Date.parse('2026-12-14T15:30:00Z');
 const idx=indexData({index_history:[{date:'2026-12-15',label:'준최5'}],index:{as_of:'2026-12-14T15:05:00Z',label:'준최6',score:57}},now);
 assert.deepEqual(idx.points,[{date:'2026-12-15',label:'준최6',value:57}]);
 assert.deepEqual(indexData({index:{label:'준최6'}},now).points,[]);
});

test('creator shop is a single row directly below naver clip, without an invented link',()=>{
 const d=directory([{channels:[
   {id:'nb-beauty',platform:'네이버 블로그',name:'매력녀곰뎅',url:'https://blog.naver.com/xsangraalx'},
   {id:'ne-clip-gomdeng',platform:'네이버 클립',name:'곰뎅 클립'},
   {id:'yt-revkt',platform:'유튜브',name:'RevKT'},
   {id:'th-leeboot',platform:'스레드',name:'leeboot'},
   {id:'th-beauty',platform:'스레드',name:'xsangraalx'},
 ]}]);
 assert.deepEqual(d.map(x=>x[0]),['네이버 블로그','네이버 클립','네이버 크리에이터샵','유튜브','스레드']);
 const shop=d[2][1];
 assert.equal(shop.length,1);assert.equal(shop[0].url,null);
 // 확인된 계정 주소는 원장 URL이 비어 있어도 표시된다.
 assert.equal(d[1][1][0].url,'https://clip.naver.com/@2737haha');
 assert.equal(d[1][1][0].accountId,'@2737haha');
 assert.equal(d[3][1][0].url,'https://www.youtube.com/@RevKT');
 assert.deepEqual(d[4][1].map(r=>r.url),['https://www.threads.com/@leeboot_417','https://www.threads.com/@xsangraalx']);
 const linked=directory([{channels:[{id:'ne-clip-gomdeng',platform:'네이버 클립',name:'클립'}]}],
   {creatorshopEntryUrl:'https://brandconnect.naver.com/'});
 assert.equal(linked[1][1][0].url,'https://brandconnect.naver.com/');
});
