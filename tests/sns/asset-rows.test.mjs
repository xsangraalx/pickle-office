import test from 'node:test';
import assert from 'node:assert/strict';
import {uniqueChannels,uniqueMetrics,tierOf} from '../../modules/sns/asset-rows.mjs';

test('known blog aliases collapse but distinct short-form IDs sharing a handle remain',()=>{
  const rows=uniqueChannels([
    {id:'short',channels:[{id:'shortA',handle:'https://example.test/short/',name:'Shorts'},{id:'shortB',handle:'example.test/short',name:'Short copy'}]},
    {id:'blog',channels:[{id:'nb-beauty',name:'Blog',metrics:[{k:'TOP3',v:0}]},{id:'beauty-main',name:'Alias',operating_tier:'핵심 운영',metrics:[{k:'TOP3',v:0}]},{id:'fake',sample:true}]}
  ]);
  assert.equal(rows.length,3);assert.equal(tierOf(rows[0]),'핵심 운영');
  assert.deepEqual(rows.slice(1).map(c=>c.id),['shortA','shortB']);
  assert.deepEqual(uniqueMetrics(rows[0].metrics),[{k:'TOP3',v:0}]);
});

test('tier conflicts stay unclassified and differing measured values are not added',()=>{
  const rows=uniqueChannels([{channels:[
    {id:'blog',operating_tier:'핵심 운영'},{id:'blog',operating_tier:'육성 운영'},{id:'blog',operating_tier:'보유 자산'}
  ]}]);
  assert.equal(rows.length,1);assert.equal(tierOf(rows[0]),'미분류');
  assert.equal(uniqueMetrics([{k:'TOP 3',v:0},{k:'TOP3',v:1},{k:'TOP3',v:7}])[0].v,'미확인');
  assert.equal(uniqueMetrics([{k:'TOP 3',v:'미연동'},{k:'TOP3',v:0}])[0].v,0);
});

test('same identifier or handle on different platforms is not a duplicate',()=>{
  const c={id:'same',handle:'@shared',name:'Test'};
  const rows=uniqueChannels([
    {id:'video',channels:[{...c,platform:'service-a'},{...c,platform:'service-b'}]},
    {id:'other',channels:[c]},
  ]);
  assert.equal(rows.length,3);
  assert.equal(rows.every(c=>tierOf(c)==='미분류'),true);
});

test('same platform and normalized ID merge despite handle changes',()=>{
  const rows=uniqueChannels([{id:'video',channels:[
    {id:' Test-ID ',handle:'@former',metrics:[{k:'One',v:3}]},
    {id:'test-id',handle:'@present',metrics:[{k:'Two',v:0}]},
  ]}]);
  assert.equal(rows.length,1);
  assert.deepEqual(uniqueMetrics(rows[0].metrics),[{k:'One',v:3},{k:'Two',v:0}]);
});

test('legacy identity remains scoped by platform and name',()=>{
  const a={name:'Channel A',handle:'https://example.test/shared/'};
  const rows=uniqueChannels([
    {id:'video',channels:[a,{...a,handle:'example.test/shared'},{...a,name:'Channel B'}]},
    {id:'other',channels:[a]},
  ]);
  assert.equal(rows.length,3);
});

test('blog-looking raw IDs elsewhere are not merged into a Naver blog alias',()=>{
  const rows=uniqueChannels([
    {id:'naver-blog',channels:[{id:'nb-living'},{id:'living-main'}]},
    {id:'instagram',channels:[{id:'living-main'}]},
  ]);
  assert.equal(rows.length,2);
});
