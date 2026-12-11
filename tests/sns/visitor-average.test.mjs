import test from 'node:test';
import assert from 'node:assert/strict';
import {visitorAverage} from '../../modules/sns/visitor-average.mjs';
const now=Date.parse('2026-12-11T01:00:00+09:00');
const card={id:'nb-beauty'};
const src=(values,window='12.06~12.10')=>({id:'beauty-main',visitors_7d:values,visitor_window:window});
const read=(...channels)=>visitorAverage(card,{channels},{now});
test('exact five KST days including measured zero; today is not included',()=>{
  assert.deepEqual(read(src([0,5,10,0,10,999],'12.06~12.11')),{average:5,from:'2026-12-06',through:'2026-12-10',delayed:false});
  assert.equal(read(src([0,0,0,0,0])).average,0);
});
test('rejects pooled, short, missing and conflicting data; retains known historical five-day window',()=>{
  assert.equal(visitorAverage({...card,metrics:[{k:'방문자',v:'100',sub:'12.06~12.10'}]},null,{now}).average,null);
  assert.equal(read(src([1,2,3,4])).average,null);
  assert.equal(read(src([1,2,3,null,5])).average,null);
  assert.equal(read(src([1,2,3,4,5]),src([1,2,3,9,5])).average,null);
  assert.deepEqual(read(src([5,10,20,20,20],'11.30~12.04')),{average:15,from:'2026-11-30',through:'2026-12-04',delayed:true});
});
