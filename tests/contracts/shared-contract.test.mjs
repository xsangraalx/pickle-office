import assert from 'node:assert/strict';
import * as c from '../../contracts/shared-contract.mjs';
const x=c.catalog();assert.equal(x.direct.length,17);assert.equal(x.derived.length,1);assert.equal(x.reserved.length,4);assert.equal(new Set([...x.direct,...x.derived,...x.reserved].map(e=>e.type)).size,22);
for(const e of x.direct)assert.equal(c.validateEvent(e.source,e.type),null);
assert.equal(c.validateEvent('office_01','approval.requested'),'SOURCE_TYPE_MISMATCH');assert.equal(c.validateEvent('office_01','unknown'),'EVENT_TYPE_NOT_REGISTERED');assert.equal(c.validateEvent('data_integration','source.checked'),'EVENT_NOT_ACTIVE');
assert.equal(c.validateGoal('M27-01-01',new Set(['M27-01-01'])),null);assert.equal(c.validateGoal('M27-01-02',new Set()),'UNKNOWN_GOAL_ID');assert.equal(c.validateGoal('M01',new Set()),'INVALID_GOAL_ID');assert.equal(c.validateGoal('M28-01-01',new Set(['M28-01-01'])),null);
for(const status of ['approved','rejected','revision_requested','invalidated'])assert(c.approvalResolved({status}));assert(!c.approvalResolved({status:'pending'}));
const staff={source:'verified_connector',effectiveStatus:'working',isStale:false};assert(c.quotaResolved(staff));assert(!c.quotaResolved({...staff,isStale:true}));assert(!c.quotaResolved({...staff,effectiveStatus:'unknown'}));assert(!c.quotaResolved({...staff,source:'agent_report'}));
assert.equal(c.freshness('2020-01-01',Date.parse('2027-01-01')),'stale');assert.equal(c.freshness(null,Date.now()),'unknown');assert.equal(c.publicSnapshot({secret:123}).dataIntegration.status,'not_connected');assert(!JSON.stringify(c.publicSnapshot({secret:123})).includes('secret'));console.log('PASS contract unit assertions');
