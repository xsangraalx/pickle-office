import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
if(!globalThis.crypto) globalThis.crypto=webcrypto;
const root=resolve(process.argv[2]||process.cwd());
const load=n=>import(pathToFileURL(resolve(root,'modules/office',n+'.mjs')).href);
const {createOfficeSystem,createPublicVillageView}=await load('office-system');
const {createStaffStatusStore}=await load('staff-status');
const {createNotificationStore}=await load('notifications');
const {createActivityLog}=await load('activity-log');
const {createBriefingService}=await load('briefing');
const {createVillageBridge}=await load('village-bridge');
const owner=Symbol(), sender=Symbol(), recipient=Symbol();
function fixture(options={}){
 let now=Date.now()+1000, fail=options.fail||0;
 const clock=()=>now;
 const {taskStore:t,approvalStore:a,handoffStore:h}=createOfficeSystem({clock,authorizeDecision:async({context})=>({allowed:context===owner,actorId:'owner'}),authorizeAction:async({context})=>({allowed:[sender,recipient].includes(context),actorId:context===sender?'gomdeng':'kkomi'})});
 const s=createStaffStatusStore({clock,staleAfterMs:60000}), n=createNotificationStore({clock}), base=createActivityLog({clock});
 const l={...base,record(input){if(fail-->0)throw Error('SYNTHETIC_FAILURE');return base.record(input);}};
 const b=createBriefingService({taskStore:t,staffStore:s,approvalStore:a,notificationStore:n,clock});
 const deps={taskStore:t,approvalStore:a,handoffStore:h,staffStore:s,notificationStore:n,activityLog:l,briefingService:b,clock,cacheLimit:16};
 const v=createVillageBridge(deps);v.start();
 return {t,a,h,s,n,l,b,v,deps,advance:ms=>now+=ms,clock};
}
const task=(f,extra={})=>f.t.create({title:'SYNTHETIC_PRIVATE',assigneeId:'gomdeng',goalIds:['M04'],...extra});
function pending(f){const t=task(f);for(const s of ['ready','in_progress'])f.t.transition(t.id,s);f.t.addEvidence(t.id,'SYNTHETIC_PRIVATE');for(const s of ['review','approval_pending'])f.t.transition(t.id,s);return f.a.request({taskId:t.id,requestedBy:'gomdeng'});}
const alerts=(f,id,type)=>f.n.list({}).filter(x=>x.taskId===id&&x.type===type);
const results=[];
async function run(id,fn,opts){const f=fixture(opts);try{await fn(f);results.push({id,status:'PASS'});}catch(e){results.push({id,status:'FAIL',detail:e.message});}finally{f.v.stop();}}
await run('FINAL-01',async f=>{const a=pending(f);await f.a.decide(a.id,{status:'approved'},owner);assert.equal(f.t.get(a.taskId).status,'completed');assert.equal(f.v.getSnapshot().summary.pendingApprovals,0);assert.equal(alerts(f,a.taskId,'task_completed').length,1);});
await run('FINAL-02',f=>{const t=task(f);for(const s of ['ready','blocked','ready','blocked'])f.t.transition(t.id,s);const a=alerts(f,t.id,'task_blocked');assert.equal(a.length,2);assert.equal(a.filter(x=>!x.resolvedAt).length,1);f.t.transition(t.id,'ready');assert.equal(alerts(f,t.id,'task_blocked').filter(x=>!x.resolvedAt).length,0);});
await run('FINAL-03',async f=>{const t=task(f);f.t.transition(t.id,'ready');const h=await f.h.request({taskId:t.id,toStaffId:'kkomi',reason:'workload',evidenceRef:'TEST',progressSummary:'TEST',nextAction:'TEST'},sender);await f.h.decide(h.id,{status:'accepted'},recipient);assert.equal(f.t.get(t.id).assigneeId,'kkomi');f.t.transition(t.id,'in_progress');assert.equal(f.v.getSnapshot().tasks.find(x=>x.id===t.id).assigneeId,'kkomi');assert.equal(f.l.list({type:'handoff.accepted',taskId:t.id}).length,1);});
await run('FINAL-04',async f=>{const a=pending(f);f.t.addEvidence(a.taskId,'NEW');assert.equal(f.a.get(a.id).status,'invalidated');await assert.rejects(f.a.decide(a.id,{status:'approved'},owner));assert.notEqual(f.t.get(a.taskId).status,'completed');assert.equal(f.l.list({type:'approval.invalidated',taskId:a.taskId}).length,1);assert.equal(f.v.getDiagnostics().pendingCount,0);assert.equal(f.v.getDiagnostics().degraded,false);f.v.retry();assert.equal(f.l.list({type:'approval.invalidated',taskId:a.taskId}).length,1);});
await run('FINAL-05',f=>{const t=task(f);assert.equal(f.v.getDiagnostics().pendingCount,1);f.v.retry();f.v.retry();assert.equal(f.v.getDiagnostics().pendingCount,0);assert.equal(f.l.list({taskId:t.id,type:'task.created'}).length,1);},{fail:1});
await run('FINAL-06',f=>{const report=()=>f.s.reportStatus('gomdeng',{status:'working',source:'agent_report',evidenceRef:'TEST',buildingId:'hq'});const char=()=>f.v.getSnapshot().characters.find(x=>x.staffId==='gomdeng');report();assert.equal(char().effectiveStatus,'working');f.advance(60001);f.v.tick();assert.equal(char().effectiveStatus,'unknown');assert.equal(char().buildingId,null);report();assert.equal(char().effectiveStatus,'working');});
await run('FINAL-07',f=>{const a=pending(f);const t=task(f,{dueAt:new Date(f.clock()-10000).toISOString()});f.t.transition(t.id,'ready');f.v.checkDeadlines();f.n.create({type:'system_error',title:'TEST',source:'test_monitor',evidenceRef:'TEST',dedupeKey:'TEST'});const b=f.v.getBriefing();assert.deepEqual(b.topPriorities.map(x=>x.type),['urgent_notification','approval_pending','task_overdue']);assert.equal(b.summary.pendingApprovals,1);assert.equal(b.topPriorities[1].taskId,a.taskId);});
await run('FINAL-08',f=>{pending(f);f.s.reportStatus('gomdeng',{status:'working',source:'agent_report',evidenceRef:'SYNTHETIC_PRIVATE',buildingId:'hq'});const view=createPublicVillageView(f.v), p=view.getSnapshot();assert.deepEqual(Object.keys(p).sort(),['characters','mode','schemaVersion']);assert.equal(view.getBriefing,undefined);for(const c of p.characters){assert.deepEqual(Object.keys(c).sort(),['animationHint','effectiveStatus','staffId']);assert.equal(c.effectiveStatus,'unknown');}assert.ok(!JSON.stringify(p).includes('SYNTHETIC_PRIVATE'));});
await run('FINAL-09',async f=>{assert.equal(f.t.applyApprovalDecision,undefined);assert.equal(f.t.applyHandoff,undefined);const a=pending(f);await assert.rejects(f.a.decide(a.id,{status:'approved'},Symbol()));assert.equal(f.t.get(a.taskId).status,'approval_pending');assert.throws(()=>f.t.transition(a.taskId,'completed'));});
await run('FINAL-10',f=>{const other=createVillageBridge(f.deps);assert.equal(other.start(),false);for(let i=0;i<100;i++){const t=task(f);f.t.transition(t.id,'ready');}const d=f.v.getDiagnostics();for(const k of ['retainedCompletedCount','retainedActivityCount','retainedNotificationCount'])assert.ok(Number.isInteger(d[k])&&d[k]<=16,k);for(let i=0;i<100;i++){f.v.stop();f.v.start();}f.v.stop();assert.equal(f.v.getDiagnostics().subscriptionCount,0);assert.equal(other.start(),true);other.stop();});
console.log(JSON.stringify(results,null,2));if(results.some(x=>x.status!=='PASS'))process.exitCode=1;
