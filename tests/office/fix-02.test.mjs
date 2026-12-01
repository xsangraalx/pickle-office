import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createTaskStore } from '../../modules/office/tasks.mjs';
import { createStaffStatusStore } from '../../modules/office/staff-status.mjs';
import { createNotificationStore } from '../../modules/office/notifications.mjs';
import { createActivityLog } from '../../modules/office/activity-log.mjs';
import { createVillageBridge } from '../../modules/office/village-bridge.mjs';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
// Isolated bridge tests: approval/handoff/briefing are inert fixtures.
function fixture({failActivity=false, failNotification=false, ...limits}={}) {
  let time=Date.now()+1000;
  const clock=()=>time;
  const taskStore=createTaskStore();
  const staffStore=createStaffStatusStore({clock,staleAfterMs:60000});
  const notifications=createNotificationStore({clock});
  const log=createActivityLog({clock});
  const activityLog={...log,record(input){if(failActivity){failActivity=false;throw Error('synthetic');}return log.record(input);}};
  const notificationStore={...notifications,create(input){if(failNotification){failNotification=false;throw Error('synthetic');}return notifications.create(input);}};
  const inert={list:()=>[],subscribe:()=>()=>{}};
  const options={taskStore,staffStore,notificationStore,activityLog,approvalStore:inert,handoffStore:inert,briefingService:{generate:()=>({})},clock,...limits};
  const bridge=createVillageBridge(options);
  assert.equal(bridge.start(),true);
  const task=(extra={})=>taskStore.create({title:'Synthetic',assigneeId:'gomdeng',...extra});
  return {bridge,options,taskStore,staffStore,notifications,log,task,advance:ms=>time+=ms,clock};
}
{
 const f=fixture(); const t=f.task();
 f.taskStore.transition(t.id,'ready'); f.taskStore.transition(t.id,'blocked');
 const alerts=()=>f.notifications.list({type:'task_blocked'});
 assert.equal(alerts().length,1);
 f.taskStore.transition(t.id,'ready'); assert.ok(alerts()[0].resolvedAt);
 f.taskStore.transition(t.id,'blocked'); assert.equal(alerts().length,2);
 assert.equal(alerts().filter(a=>!a.resolvedAt).length,1);
 f.bridge.stop();
}
{
 const f=fixture({failActivity:true}); const t=f.task();
 assert.equal(f.log.list({taskId:t.id}).length,0);
 assert.equal(f.bridge.getDiagnostics().pendingCount,1);
 assert.equal(f.bridge.retry().pendingCount,0);
 assert.equal(f.log.list({taskId:t.id}).length,1);
 f.bridge.retry(); assert.equal(f.log.list({taskId:t.id}).length,1); f.bridge.stop();
}
{
 const f=fixture({failNotification:true}); const t=f.task();
 f.taskStore.transition(t.id,'ready'); f.taskStore.transition(t.id,'blocked');
 assert.equal(f.notifications.list({type:'task_blocked'}).length,0);
 assert.equal(f.bridge.retry().pendingCount,0);
 assert.equal(f.notifications.list({type:'task_blocked'}).length,1);
 assert.equal(f.log.list({taskId:t.id,type:'task.status_changed'}).length,2); f.bridge.stop();
}
{
 const f=fixture({cacheLimit:8}); const second=createVillageBridge(f.options);
 assert.equal(second.start(),false);
 for(let i=0;i<20;i++){const t=f.task();f.taskStore.transition(t.id,'ready');}
 const d=f.bridge.getDiagnostics(); assert.ok(d.processedEventCount>=40);
 for(const key of ['retainedCompletedCount','retainedActivityCount','retainedNotificationCount']) assert.ok(d[key]<=8,key);
 f.staffStore.reportStatus('gomdeng',{status:'working',source:'agent_report',evidenceRef:'synthetic',buildingId:'hq'});
 f.bridge.tick(); let updates=0; const unsub=f.bridge.subscribe(()=>updates++);
 f.advance(60001); f.bridge.tick(); assert.ok(updates>0);
 assert.equal(f.bridge.getCharacters().find(c=>c.staffId==='gomdeng').effectiveStatus,'unknown');
 unsub(); f.bridge.stop(); assert.equal(second.start(),true); second.stop();
}
console.log('OFFICE-FIX-02 isolated tests PASS');
