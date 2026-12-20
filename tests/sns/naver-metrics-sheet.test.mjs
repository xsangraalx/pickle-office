import test from 'node:test';
import assert from 'node:assert/strict';
import {projectNaverMetrics,projectBirdJson,topicRankOf,naverMetricsRanges} from '../../modules/sns/naver-metrics-sheet.mjs';

const influHeader=['기준일','계정','등급','팬 수','키챌 참여수','TOP3 유지','TOP3 이탈','대표 키워드','대표 키워드 순위','출처','비고'];
const keyHeader=['기준일','계정','키워드','현재 순위','참여 콘텐츠 수','노출 콘텐츠','출처','비고'];
const clipHeader=['기준일','계정','조회수','좋아요','댓글','팔로워','출처','비고'];

test('revenue tabs are never read',()=>{
  assert.equal(naverMetricsRanges.some(r=>/커넥트|애드포스트|수익/.test(r)),false);
});

test('latest row per kind wins, blanks stay null instead of zero',()=>{
  const out=projectNaverMetrics({valueRanges:[
    {values:[influHeader,
      ['2026-12-16','꼬미','','','','','','','',' 인플루언서','동일 주제 188위/1,804명; 등급·팬 수 미확인'],
      ['2026-12-18','mirca1004','A','1,234','10','7','3','#욕실곰팡이제거','1','버드','']]},
    {values:[keyHeader,
      ['2026-12-15','꼬미','#욕실곰팡이제거','1','','','',''],
      ['2026-12-15','꼬미','#콜레스테롤영양제','4','','','','']]},
    {values:[clipHeader,['2026-12-16','꼬미','148','','','','','']]},
  ]});
  const living=out.byKind['리빙'];
  assert.equal(living.asOf,'2026-12-18');
  assert.equal(living.grade,'A');assert.equal(living.fans,1234);
  assert.equal(living.top3Keep,7);assert.equal(living.top3Exit,3);
  assert.deepEqual(living.representative,{keyword:'#욕실곰팡이제거',rank:1});
  assert.deepEqual(living.keySnapshot,{asOf:'2026-12-15',participating:2,top3Keep:1,best:{keyword:'#욕실곰팡이제거',rank:1}});
  assert.equal(living.clip.views,148);assert.equal(living.clip.likes,null);
  assert.equal(out.byKind['뷰티'],undefined);
  assert.equal(out.creatorshopEntryUrl,null);
});

test('topic rank is parsed only from the recorded note shape',()=>{
  assert.deepEqual(topicRankOf('동일 주제 188위/1,804명'),{rank:188,total:1804});
  assert.equal(topicRankOf('등급·팬 수 미확인'),null);
  assert.equal(topicRankOf('9위/3명'),null);
});

test('header mismatch is rejected rather than guessed',()=>{
  assert.throws(()=>projectNaverMetrics({valueRanges:[{values:[['날짜']]},{values:[keyHeader]},{values:[clipHeader]}]}),/header_mismatch/);
});

test('bird JSON schema 1.0 projects per account and drops connect amounts',()=>{
  const out=projectBirdJson({schema_version:'1.0',account:'xsangraalx',source:'gomdeng_bird',
    collected_at:'2026-12-18T09:00:00+09:00',
    influencer:{grade:null,fans:null,keychallenge_participating:12},
    clip:{account:'@2737haha',views:100,likes:null,comments:null,followers:null},
    connect:{brand_clicks:3,brand_conversions:1,expected_revenue:99999},
    creatorshop_entry_url:null,notes:'등급 미확인'});
  assert.equal(out.kind,'뷰티');assert.equal(out.asOf,'2026-12-18');
  assert.equal(out.grade,null);assert.equal(out.fans,null);
  assert.equal(out.keychallengeParticipating,12);assert.equal(out.clip.views,100);
  assert.equal(JSON.stringify(out).includes('99999'),false);
  assert.throws(()=>projectBirdJson({schema_version:'2.0',account:'xsangraalx',source:'gomdeng_bird'}),/schema_version/);
  assert.throws(()=>projectBirdJson({schema_version:'1.0',account:'unknown',source:'gomdeng_bird'}),/account_unknown/);
});
