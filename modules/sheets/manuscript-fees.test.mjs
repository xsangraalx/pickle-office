import test from 'node:test';
import assert from 'node:assert/strict';
import {projectManuscriptFees,applyManuscriptFees} from './manuscript-fees.mjs';
const now=Date.parse('2026-12-14T15:00:00Z');
const sheet=(rows=[],press=false)=>({values:[[press?'금액':'원고료','입금일'],...rows]});
test('combines existing fees by payment month, excludes unpaid and future, no separate press double sum',()=>{
  const valueRanges=[sheet([[20000,46371],[1000,'2026-12-16'],[9000,'12/16 또는 12/23']]),sheet([['30,000원','2026. 12. 01']]),sheet([[25000,'2026-01-02'],[9000,''],[1000,'2026-02-30']],true)];
  assert.deepEqual(Object.fromEntries(projectManuscriptFees({valueRanges},{now})),{'2026':75000,'2026-12':50000,'2026-01':25000});
  assert.equal(projectManuscriptFees({valueRanges},{now,includePress:false}).get('2026'),50000);
});
test('rejects misplaced headers, preserves unlinked and future, replaces old category',()=>{
  assert.throws(()=>projectManuscriptFees({valueRanges:[sheet(),sheet(),sheet()]}));
  const record={year:2026,month:null,actualAmount:100,byChannel:[{name:'원고료',amount:10}]};
  const records=[record,{...record,year:2027}];
  assert.equal(applyManuscriptFees(records,null,{now})[0].byChannel[0].amount,null);
  const out=applyManuscriptFees(records,new Map([['2026',60]]),{now});
  assert.equal(out[0].byChannel[0].amount,60);
  assert.equal(out[0].actualAmount,100);
  assert.equal(out[1].byChannel[0].amount,null);
});
