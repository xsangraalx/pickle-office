import test from 'node:test';
import assert from 'node:assert/strict';
import {projectSnsRoster,snsRosterRanges} from '../../modules/sns/roster-sheet.mjs';
const h=['채널 ID','채널명','플랫폼','운영 분류','채널 유형'];
const input=()=>({valueRanges:[
 {values:[[...h,'채널 URL'],['b1','블로그 A','네이버 블로그','핵심 운영','블로그','https://example.com/shared'],['b2','B','네이버 크리에이터샵','','연계 채널','javascript:alert(1)']]},
 {values:[[...h,'확인된 채널 URL'],['s1','릴스 A','인스타그램','검토 중','숏폼 플랫폼','https://example.com/shared']]}
],observedAt:123,stale:true});
test('keeps identity and known classification only; no invented metrics',()=>{
 const a=projectSnsRoster(input());
 assert.deepEqual(a.groups.flatMap(g=>g.channels.map(c=>[c.id,c.kind,c.operating_tier,c.metrics])),[['b1','blog','핵심 운영',[]],['b2','linked',null,[]],['s1','shortform',null,[]]]);
 assert.equal(a.groups[0].channels[1].url,null);
 assert.equal(a.groups[1].channels[0].url,a.groups[0].channels[0].url);
 assert.equal(a.observedAt,123);assert.equal(a.stale,true);
 assert.ok(snsRosterRanges.every(s=>s.endsWith('A1:F200')));
});
test('rejects stale source shape and duplicate IDs rather than showing a false zero',()=>{
 let a=input();a.valueRanges[1].values[0][3]='변경한 헤더';assert.throws(()=>projectSnsRoster(a),/header_mismatch/);
 a=input();a.valueRanges[1].values[1][0]='B1';assert.throws(()=>projectSnsRoster(a),/id_duplicate/);
 a=input();a.valueRanges.pop();assert.throws(()=>projectSnsRoster(a),/ranges_missing/);
});
test('source tiers are explicit; existing metrics join only by unambiguous ID',async()=>{
 const {combineSnsRoster}=await import('../../modules/sns/roster-sheet.mjs');
 const x=input();x.valueRanges[1].values[1][3]='미분류';
 const out=combineSnsRoster(projectSnsRoster(x),{groups:[{id:'blog',channels:[
   {id:'B1',platform:'네이버 블로그',operating_tier:'육성 운영',metrics:[{k:'지표',v:0}]},
   {id:'different',platform:'네이버 블로그',name:'B',metrics:[{k:'지표',v:20}]}
 ]}]});
 const channels=out.groups.flatMap(g=>g.channels);
 assert.equal(channels[0].operating_tier,'핵심 운영');
 assert.deepEqual(channels[0].metrics,[{k:'지표',v:0}]);
 assert.deepEqual(channels[1].metrics,[]);
 assert.equal(channels[2].operating_tier,'미분류');
});
