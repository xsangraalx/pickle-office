import assert from 'node:assert/strict';
import {test} from 'node:test';
import {projectRevenue,revenueRanges} from './revenue-source.mjs';
import {selectRevenue} from '../../js/revenue-dashboard.mjs';
function sheet(year){
 const r=Array.from({length:35},()=>Array(14).fill(''));
 const set=(n,label)=>r[n-4][0]=label;
 r[0]=['종합',year+'년 합계',...Array.from({length:12},(_,i)=>(i+1)+'월')];
 const group=['쇼핑커넥트 수익','브랜드커넥트 수익','공동구매  수익','애드포스트 수익','원고료 수익'];
 for(const start of [10,18])group.forEach((v,i)=>set(start+i,v));
 for(const [i,v] of [[5,'목표 금액'],[7,'달성 금액'],[9,'뷰티'],[17,'리빙'],[25,'육아'],[26,group[0]],[27,group[3]],[28,group[4]],[32,'기타 수익'],[33,'쿠팡파트너스+당근'],[34,'금융소득'],[35,'근로 소득'],[36,'판매 소득'],[37,'대행사 소득']])set(i,v);
 const val=(n,yearTotal,jan)=>{r[n-4][1]=yearTotal;r[n-4][2]=jan;};
 val(5,1200,100);val(7,55,41);val(10,12,8);val(18,3,2);val(26,0,0);val(34,-2,0);val(35,10,10);
 return {values:r};
}
const data=()=>({valueRanges:[sheet(2026),sheet(2027)]});
test('bounded exact read; ledger totals and channel values are separate',()=>{
 const a=projectRevenue(data(),{now:Date.parse('2026-12-14T02:00:00Z')});
 assert.equal(revenueRanges.length,2);assert.equal(a.length,26);
 const yr=selectRevenue(a,2026),jan=selectRevenue(a,2026,1);
 assert.deepEqual([yr.total,yr.goal,yr.earned,yr.categoryValues[0],yr.categoryValues[6]],[55,1200,10,15,-2]);
 assert.deepEqual([jan.total,jan.goal,jan.categoryValues[0],jan.categoryValues[6]],[41,100,10,0]);
 assert.equal(jan.categoryValues[1],null);
 assert.equal(selectRevenue(a,2027,1).total,null);assert.equal(selectRevenue(a,2027,1).goal,100);
});
test('an absent required value and numeric strings are not interpreted as zero',()=>{
 const f=data();f.valueRanges[0].values[26-4][2]='';f.valueRanges[0].values[34-4][2]='0';
 const a=selectRevenue(projectRevenue(f),2026,1);
 assert.equal(a.categoryValues[0],null);assert.equal(a.categoryValues[6],null);
});
test('schema changes fail closed for missing or shifted detail',()=>{
 const f=data();f.valueRanges[0].values[34-4][0]='평가손익';
 assert.throws(()=>projectRevenue(f),{code:'revenue_shape_changed'});
 assert.throws(()=>projectRevenue({valueRanges:[sheet(2026)]}),{code:'revenue_shape_changed'});
});
test('KST rollover permits January without showing future February',()=>{
 const a=projectRevenue(data(),{now:Date.parse('2026-12-31T15:00:00Z')});
 assert.equal(selectRevenue(a,2027,1).total,41);
 assert.equal(selectRevenue(a,2027,2).total,null);
});
