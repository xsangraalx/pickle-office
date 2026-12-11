import test from 'node:test';
import assert from 'node:assert/strict';
import {uniqueChannels,uniqueMetrics,tierOf} from '../../modules/sns/asset-rows.mjs';

test('known alias and same handle collapse; confirmed core sorts ahead of unclassified',()=>{
  const rows=uniqueChannels([
    {id:'short',channels:[{id:'shortA',handle:'https://example.test/short/',name:'Shorts'},{id:'shortB',handle:'example.test/short',name:'Short copy'}]},
    {id:'blog',channels:[{id:'nb-beauty',name:'Blog',metrics:[{k:'TOP3',v:0}]},{id:'beauty-main',name:'Alias',operating_tier:'핵심 운영',metrics:[{k:'TOP3',v:0}]},{id:'fake',sample:true}]}
  ]);
  assert.equal(rows.length,2);assert.equal(tierOf(rows[0]),'핵심 운영');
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
