import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountRevenue,selectRevenue,revenueYearKst} from '../../js/revenue-dashboard.mjs';
const names=(entries)=>entries.map(([name,amount])=>({name,amount}));
const row=(period,actualAmount,monthlyGoal,earned,byChannel=[])=>({status:'connected',year:Number(period.slice(0,4)),month:period,actualAmount,monthlyGoal,byIncomeType:{earned},byChannel});
const record=row('2027-01',1000,2000,700,names([['금융소득',50]]));
test('Korea midnight, leap day and year additions are independent of system timezone',()=>{
 assert.equal(revenueYearKst(Date.parse('2026-12-31T14:59:59.999Z')),2026);
 assert.equal(revenueYearKst(Date.parse('2026-12-31T15:00:00Z')),2027);
});
test('monthly genuine zero is distinct from missing; duplicates fail closed',()=>{
 const zero=row('2027-01',0,0,0);assert.equal(selectRevenue([null,zero],2027,1).total,0);
 assert.equal(selectRevenue([zero],2027,2).total,null);
 assert.equal(selectRevenue([zero,record],2027,1).total,null);
});
test('annual ledger aggregate wins; fallback requires all 12 months',()=>{
 const months=Array.from({length:12},(_,i)=>row('2027-'+String(i+1).padStart(2,'0'),1000,2000,700));
 assert.equal(selectRevenue(months.slice(0,11),2027).total,null);
 assert.equal(selectRevenue(months,2027).total,12000);
 assert.equal(selectRevenue(months,2027).goal,24000);
 const annual=row('2027',15700,25000,7500);
 assert.equal(selectRevenue([...months,annual],2027).total,15700);
 assert.equal(selectRevenue([...months,annual,annual],2027).total,null);
});
class El {
 constructor(tag='root'){this.tag=tag;this.children=[];this.attrs={};this.style={};this.isConnected=true;}
 append(...e){this.children.push(...e);}
 replaceChildren(...e){this.children=e;}
 setAttribute(k,v){this.attrs[k]=v;}
 get text(){return (this.textContent??'')+this.children.map(x=>x.text).join('|');}
 all(){return [this,...this.children.flatMap(x=>x.all())];}
}
class FakeDoc extends EventTarget {
 documentElement={dataset:{villageAccess:'allowed'}};
 createElement(tag){return new El(tag);}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('runtime switches 2027 month/annual, displays non-earned and realized records, preserves chart labels, and clears on repeated logout',async()=>{
 const old=globalThis.document;const doc=new FakeDoc();globalThis.document=doc;
 const root=new El();const go=(label)=>root.all().find(x=>x.tag==='button'&&x.text===label);
 let gen=1,finish;
 const annual=row('2027',15000,22000,8000,names([['금융소득',150]]));
 const zero=row('2027-02',0,0,0);
 const snapshot={revenueRecords:[record,annual,zero]};
 const api={ops:()=>({}),privateData:{load:async()=>{},reader:{generation:()=>gen,read:async()=>({status:'ok',data:snapshot})}}};
 try {
   const redraw=mountRevenue(root,api);await tick();go('2027년').onclick();
   assert.match(root.text,/2027년 연간 합계/);assert.match(root.text,/연간 목표 금액\|22,000원/);
   assert.match(root.text,/전체 수입\|15,000원/);assert.match(root.text,/근로 외 수입\|7,000원/);
   go('1월').onclick();assert.equal(go('1월').attrs['aria-pressed'],'true');
   assert.equal(go('2027년').attrs['aria-pressed'],'true');assert.match(root.text,/월 목표 금액\|2,000원/);
   assert.match(root.text,/금융소득\|50원/);go('2월').onclick();assert.match(root.text,/전체 수입\|0원/);
   assert.equal(root.all().filter(x=>x.className==='rev-bar-zero').length,1);
   assert.equal(root.all().filter(x=>x.className==='rev-bar-missing').length,10);
   go('3월').onclick();assert.match(root.text,/전체 수입\|미연동/);go('연간').onclick();
   api.privateData.reader.read=()=>new Promise(r=>{finish=r;});
   const p=go('저장본 새로고침').onclick();await tick();
   gen++;doc.dispatchEvent(new Event('pickle:auth-cleared'));assert.equal(root.children.length,0);
   finish({status:'ok',data:snapshot});await p;assert.equal(root.children.length,0);
   redraw();doc.dispatchEvent(new Event('pickle:auth-cleared'));assert.equal(root.children.length,0);
   redraw.destroy();redraw();assert.equal(root.children.length,0);
 } finally {if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});
test('configured direct source ignores legacy values, keeps last good on 429 and clears on access denial',async()=>{
 const old=globalThis.document;const doc=new FakeDoc();globalThis.document=doc;
 const win=new EventTarget(),root=new El();root.ownerDocument={defaultView:win};
 const go=()=>root.all().find(e=>e.tag==='button'&&e.text==='원본 새로고침');
 const yr=revenueYearKst();let owner='test',calls=0,legacy=0, authorized=false,mode='ok';
 const actual=row(String(yr),123,456,23,names([['금융소득',0]])),out={revenueRecords:[actual],observedAt:Date.now()};
 win.OfficeSheets={hasRevenue:()=>true,getPrincipal:()=>owner,isAuthorized:()=>authorized,readRevenue:async()=>{
  calls++;if(mode==='denied')throw Object.assign(Error(),{code:'access_denied'});
  return {...out,stale:mode==='limit'};
 }};
 try{
  const mounted=mountRevenue(root,{ops:()=>({revenueRecords:[row(String(yr),76543,1,0)]}),privateData:{reader:{read:async()=>{legacy++;}}}});
  assert.equal(go().disabled,true);assert.equal(calls,0);assert.equal(legacy,0);assert.doesNotMatch(root.text,/76,543/);
  authorized=true;win.dispatchEvent(new Event('pickle:sheets-authorized'));await tick();
  assert.match(root.text,/전체 수입\|123원/);assert.match(root.text,/금융소득\|0원/);
  mode='limit';await go().onclick();assert.match(root.text,/마지막 정상 조회/);assert.match(root.text,/전체 수입\|123원/);
  mode='denied';await go().onclick();assert.match(root.text,/현재 계정/);assert.doesNotMatch(root.text,/123원/);
  win.dispatchEvent(new Event('pickle:auth-cleared'));assert.equal(root.children.length,0);
  mounted.destroy();assert.equal(calls,3);
 }finally{if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});
