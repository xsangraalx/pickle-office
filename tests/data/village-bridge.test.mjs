import assert from 'node:assert/strict';
import {
  SCHEMA_VERSION,
  TASK_ID,
  BUILDING,
  BUILDING_IDS,
  AUDIENCE,
  FRESHNESS,
  OFFICE_EVENT,
  PENDING_EVENT_TYPES,
  createVillageDataBridge
} from '../../modules/data/village-bridge.mjs';
import { createSyntheticDataset } from '../../modules/data/validation.mjs';

const NOW = Date.UTC(2027, 5, 15);
const HOUR = 3600000;

let count = 0;
const queued = [];
function test(name, fn) {
  queued.push([name, fn]);
}

function bridge(overrides = {}) {
  return createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    ...overrides
  });
}

/* 1. Public snapshot */
test('public snapshot exposes no private content', () => {
  const data = bridge();
  const snapshot = data.snapshot();
  const text = JSON.stringify(snapshot);
  assert.equal(snapshot.task, TASK_ID);
  assert.equal(snapshot.schemaVersion, SCHEMA_VERSION);
  assert.equal(snapshot.audience, AUDIENCE.PUBLIC);
  assert.equal(snapshot.buildings.length, BUILDING_IDS.length);
  assert.ok(!text.includes('synthetic goal'));
  assert.ok(!text.includes('synthetic vision'));
  assert.ok(!text.includes('synthetic area'));
});

test('public learning and mandalart stay hidden', () => {
  const data = bridge();
  const snapshot = data.snapshot({ audience: AUDIENCE.PUBLIC });
  const learning = snapshot.buildings.find(item => item.buildingId === BUILDING.LEARNING);
  const lifehouse = snapshot.buildings.find(item => item.buildingId === BUILDING.LIFEHOUSE);
  assert.equal(learning.payload.learning.totals.minutes, null);
  assert.equal(lifehouse.payload.mandalart.progressExposed, false);
  assert.equal(lifehouse.payload.mandalart.overall.score, null);
});

/* 2. Private access */

test('private snapshot requires authentication', () => {
  const data = bridge();
  const denied = data.snapshot({ audience: AUDIENCE.PRIVATE });
  assert.equal(denied.status, 'AUTH_REQUIRED');
  assert.deepEqual(denied.buildings, []);
  const building = data.buildingData(BUILDING.HQ, { audience: AUDIENCE.PRIVATE });
  assert.equal(building.status, 'AUTH_REQUIRED');
  assert.equal(building.payload, null);
});

test('authenticated private snapshot carries goal data', () => {
  const data = bridge({ authenticated: true });
  const snapshot = data.snapshot({ audience: AUDIENCE.PRIVATE });
  assert.equal(snapshot.status, undefined);
  const lifehouse = snapshot.buildings.find(item => item.buildingId === BUILDING.LIFEHOUSE);
  assert.equal(lifehouse.payload.mandalart.vision, 'synthetic vision');
  assert.equal(lifehouse.payload.mandalart.goals.length, 64);
  const hq = snapshot.buildings.find(item => item.buildingId === BUILDING.HQ);
  assert.equal(hq.payload.personalMetrics.goals, 64);
});

/* 3. Building map */

test('every building is mapped', () => {
  const data = bridge({ authenticated: true });
  for (const id of BUILDING_IDS) {
    const result = data.buildingData(id, { audience: AUDIENCE.PRIVATE });
    assert.equal(result.buildingId, id);
    assert.ok(['connected', 'partial', 'not_connected', 'error'].includes(result.status));
  }
});

test('investment is read only and cafe has no performance link', () => {
  const data = bridge({ authenticated: true });
  const investment = data.buildingData(BUILDING.INVESTMENT, { audience: AUDIENCE.PRIVATE });
  assert.equal(investment.status, 'not_connected');
  assert.equal(investment.payload.readOnly, true);
  assert.equal(investment.payload.trading, false);
  const cafe = data.buildingData(BUILDING.CAFE, { audience: AUDIENCE.PRIVATE });
  assert.equal(cafe.status, 'not_connected');
  assert.equal(cafe.payload.note, 'NO_PERFORMANCE_LINK');
  const unknown = data.buildingData('hq2', { audience: AUDIENCE.PRIVATE });
  assert.equal(unknown.status, 'UNKNOWN_BUILDING');
});

/* 4. Sources and freshness */

test('sources report connection state and investment stays unconnected', () => {
  const data = bridge();
  const sources = data.sourceStatus();
  const byId = new Map(sources.map(source => [source.id, source]));
  assert.equal(byId.get('mandalart').status, 'connected');
  assert.equal(byId.get('investment').status, 'not_connected');
  assert.equal(byId.get('revenue').status, 'not_connected');
  assert.equal(byId.get('investment').freshness, FRESHNESS.NOT_CONNECTED);
});

test('stale source is marked and emits an event', () => {
  const data = bridge({
    blogReport: { published: 3, public: { published: 3 } },
    blogCollectedAt: NOW - 48 * HOUR,
    blogSourceObservedAt: NOW - 72 * HOUR
  });
  const blog = data.sourceStatus().find(source => source.id === 'blog');
  assert.equal(blog.freshness, FRESHNESS.STALE);
  assert.notEqual(blog.collectedAt, blog.sourceObservedAt);
  const events = data.events();
  assert.ok(events.some(event => event.type === OFFICE_EVENT.FRESHNESS_EXPIRED &&
    event.sourceId === 'blog'));
});

test('collected time and source time are separate', () => {
  const data = bridge({
    blogReport: { published: 1 },
    blogCollectedAt: NOW,
    blogSourceObservedAt: NOW - 6 * HOUR
  });
  const blog = data.sourceStatus().find(source => source.id === 'blog');
  assert.equal(blog.freshness, FRESHNESS.FRESH);
  assert.equal(blog.collectedAt, new Date(NOW).toISOString());
  assert.equal(blog.sourceObservedAt, new Date(NOW - 6 * HOUR).toISOString());
});

test('dataStatus degrades instead of dropping good data', () => {
  const data = bridge();
  assert.equal(data.dataStatus(), 'PARTIAL');
  const full = bridge({
    blogReport: { published: 1 },
    crmReport: { channelCount: 3 },
    revenueInput: { ledgerRows: null }
  });
  assert.ok(['PARTIAL', 'CONNECTED', 'DEGRADED'].includes(full.dataStatus()));
});

/* 5. Events */

test('source check events exist for every source', () => {
  const data = bridge();
  const checked = data.events().filter(event => event.type === OFFICE_EVENT.SOURCE_CHECKED);
  assert.equal(checked.length, data.sourceStatus().length);
});

test('pushed events deduplicate by type, source, goal and code', () => {
  const data = bridge();
  const event = { type: OFFICE_EVENT.GOAL_REFERENCE, sourceId: 'kpi', goalId: 'M27-01-01' };
  assert.equal(data.pushEvent(event), true);
  assert.equal(data.pushEvent(event), false);
  assert.equal(data.events().filter(item => item.type === OFFICE_EVENT.GOAL_REFERENCE).length, 1);
});

test('subscribe receives events and unsubscribe stops them', () => {
  const data = bridge();
  const seen = [];
  const off = data.subscribe(event => seen.push(event));
  assert.equal(data.listenerCount(), 1);
  data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'crm', code: 'X' });
  assert.equal(seen.length, 1);
  off();
  assert.equal(data.listenerCount(), 0);
  data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'blog', code: 'Y' });
  assert.equal(seen.length, 1);
  assert.throws(() => data.subscribe('nope'), /INVALID_LISTENER/);
});

test('a broken listener does not stop other listeners', () => {
  const data = bridge();
  const seen = [];
  data.subscribe(() => {
    throw new Error('boom');
  });
  data.subscribe(event => seen.push(event));
  data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'x', code: 'Y' });
  assert.equal(seen.length, 1);
});

test('dispose clears listeners and pushed events', () => {
  const data = bridge();
  data.subscribe(() => {});
  data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'x', code: 'Y' });
  assert.ok(data.events().some(event => event.type === OFFICE_EVENT.DATA_ERROR));
  data.dispose();
  assert.equal(data.listenerCount(), 0);
  assert.ok(!data.events().some(event => event.type === OFFICE_EVENT.DATA_ERROR &&
    event.sourceId === 'x'));
});

test('pending office event types are declared', () => {
  const data = bridge();
  assert.deepEqual(data.pendingEventTypes(), [...PENDING_EVENT_TYPES]);
  assert.ok(PENDING_EVENT_TYPES.includes('briefing.ready'));
});

/* 6. Metrics */

test('CEO briefing metrics never invent a figure', () => {
  const data = bridge({ authenticated: true });
  const business = data.businessMetrics();
  assert.equal(business.netIncome, null);
  assert.equal(business.crmIncludedInTotals, false);
  assert.equal(business.tasksDone, 0);
  const personal = data.personalMetrics();
  assert.equal(personal.goals, 64);
  assert.equal(personal.overallProgress, null);
  assert.equal(personal.userStudyMinutes, 0);
});

test('zero and not connected stay different', () => {
  const data = bridge();
  const hq = data.buildingData(BUILDING.HQ, { audience: AUDIENCE.PUBLIC });
  assert.equal(hq.payload.kpi.counts.plans, 0);
  const revenue = data.buildingData(BUILDING.REVENUE, { audience: AUDIENCE.PUBLIC });
  assert.equal(revenue.status, 'not_connected');
});

/* 7. Failure isolation */

test('a broken revenue input does not break the bridge', () => {
  const data = bridge({
    revenueInput: { ledgerRows: [['bad']] }
  });
  const revenue = data.sourceStatus().find(source => source.id === 'revenue');
  assert.equal(revenue.status, 'error');
  assert.equal(data.dataStatus(), 'DEGRADED');
  const snapshot = data.snapshot();
  const mandalart = snapshot.buildings.find(item => item.buildingId === BUILDING.LIFEHOUSE);
  assert.equal(mandalart.payload.mandalart.goalCount, 64);
});

test('without a dataset the village is not connected', () => {
  const data = createVillageDataBridge({ now: NOW });
  const snapshot = data.snapshot();
  assert.equal(snapshot.dataStatus, 'NOT_CONNECTED');
  for (const building of snapshot.buildings) {
    assert.ok(['not_connected', 'partial'].includes(building.status));
  }
});

test('bridge does not mutate the dataset', () => {
  const dataset = createSyntheticDataset(2027);
  const before = JSON.stringify(dataset);
  const data = createVillageDataBridge({ dataset, now: NOW, authenticated: true });
  data.snapshot({ audience: AUDIENCE.PRIVATE });
  assert.equal(JSON.stringify(dataset), before);
});

for (const [name, fn] of queued) {
  await fn();
  count++;
  console.log('PASS', name);
}

console.log(`DATA-10: ALL ${count} TEST GROUPS PASSED`);
