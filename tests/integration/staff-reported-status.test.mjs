import {test} from 'node:test';
import assert from 'node:assert/strict';
import {staffState} from '../../js/village-ceo.src.js';
import {createVillageIntegration} from '../../js/village-integration.js';

const now=Date.parse('2026-12-06T12:00:00Z');
const fresh=new Date(now-60000).toISOString();
function resolve(status, reportedAt=fresh, extra={}) {
  return staffState({agent:{id:'fixture',status,reportedAt},now,...extra});
}
test('fresh Korean reports match supported English reports',()=>{
  for(const [value,code] of [['업무 중','working'],['작업 중','working'],['진행 중','working'],['업무 진행 중','working'],['검토 중','reviewing'],
    ['협업 중','meeting'],['회의 중','meeting'],['휴식 중','resting'],['업무 대기','idle']]){
    assert.deepEqual(resolve(value),resolve(code),value);
  }
});
test('ambiguous, missing, future and expired Korean reports never supply a current state',()=>{
  for(const value of ['대기','정상','완료','토큰 소진','승인 대기','업무 중단','미정'])
    assert.equal(resolve(value).state,'unknown');
  for(const at of [null,'invalid',new Date(now+1000).toISOString(),new Date(now-21600001).toISOString()])
    assert.equal(resolve('검토 중',at).state,'unknown');
  assert.equal(resolve('검토 중',new Date(now-86400000).toISOString()).evidence,'stale');
  assert.equal(resolve('working',new Date(now-86400000).toISOString()).evidence,'stale');
});
test('measured priorities survive a Korean report',()=>{
  const approvals=[{status:'pending',staffId:'fixture'}];
  assert.equal(resolve('휴식 중',fresh,{approvals}).state,'waiting_approval');
  assert.equal(resolve('휴식 중',fresh,{approvals,blockers:[{owner:'fixture',type:'runtime'}]}).state,'tech_error');
});
test('production integration staffBoard reads synthetic officeData with no real I/O',async()=>{
  const raw={generated_at:fresh,office:{agents:[{id:'fixture',name:'fixture',status:'업무 진행 중'}]}};
  globalThis.window={VillageAccess:{onAuthChange:()=>()=>{}},firebase:{auth:()=>({currentUser:{getIdToken:async()=>'fixture'}})},
    fetch:async(url,opts)=>{assert.equal(new URL(url).pathname,'/officeData.json');assert.equal(opts.method??'GET','GET');return Response.json(raw);}};
  let api;
  try {
    api=createVillageIntegration({clock:()=>now});
    await api.refreshOfficeData();
    await new Promise(resolve=>setImmediate(resolve));
    const [row]=api.staffBoard();
    assert.equal(row.state,'working');assert.equal(row.evidence,'report');
  } finally {api?.dispose();delete globalThis.window;}
});
