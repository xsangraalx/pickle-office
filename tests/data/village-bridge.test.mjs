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
    authorize: () => true,
    ...overrides
  });
}

/* 1. Access control (DATA-F01) */
test('private paths stay closed without an authorize callback', () => {
  const data = createVillageDataBridge({ dataset: createSyntheticDataset(2027), now: NOW });
  assert.deepEqual(data.goalReferences(), []);
  assert.equal(data.businessMetrics().status, 'AUTH_REQUIRED');
  assert.equal(data.personalMetrics().status, 'AUTH_REQUIRED');
  assert.throws(() => data.subscribe(() => {}), /AUTH_REQUIRED/);
  assert.equal(data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'x' }), false);
  const snapshot = data.snapshot({ audience: AUDIENCE.PRIVATE });
  assert.equal(snapshot.status, 'AUTH_REQUIRED');
});

test('a boolean authenticated flag is not enough', () => {
  const data = createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    authenticated: true
  });
  assert.equal(data.snapshot({ audience: AUDIENCE.PRIVATE }).status, 'AUTH_REQUIRED');
  assert.equal(data.personalMetrics().status, 'AUTH_REQUIRED');
});

test('authorize grants private data', () => {
  const data = bridge();
  const snapshot = data.snapshot({ audience: AUDIENCE.PRIVATE });
  assert.equal(snapshot.status, undefined);
  assert.equal(snapshot.buildings.length, BUILDING_IDS.length);
  const lifehouse = snapshot.buildings.find(item => item.buildingId === BUILDING.LIFEHOUSE);
  assert.equal(lifehouse.payload.mandalart.goals.length, 64);
  assert.equal(data.goalReferences().length, 64);
});

test('goal references are stripped from events without access', () => {
  const data = createVillageDataBridge({ dataset: createSyntheticDataset(2027), now: NOW });
  for (const event of data.events()) {
    assert.equal(event.goalId, null);
  }
});

/* 2. Public leak prevention (DATA-F02) */
test('public snapshot forwards no external object', () => {
  const data = bridge({
    connections: { blog: 'connected', crm: 'connected' },
    blogReport: {
      published: 3,
      secret: 'PRIVATE-BLOG',
      public: { published: 3, secret: 'PRIVATE-NESTED' }
    },
    crmReport: {
      channelCount: 4,
      secret: 'PRIVATE-CRM',
      public: { channelCount: 4, secret: 'PRIVATE-NESTED-CRM' }
    }
  });
  const snapshot = data.snapshot();
  const text = JSON.stringify(snapshot);
  assert.ok(!text.includes('PRIVATE-'));
  assert.ok(!text.includes('secret'));
  const automation = snapshot.buildings.find(item => item.buildingId === BUILDING.AUTOMATION);
  assert.deepEqual(automation.payload.blog, { published: 3 });
  const revenue = snapshot.buildings.find(item => item.buildingId === BUILDING.REVENUE);
  assert.deepEqual(revenue.payload.crm, { channels: 4 });
});

test('public snapshot hides personal content from the dataset', () => {
  const data = bridge();
  const text = JSON.stringify(data.snapshot());
  assert.ok(!text.includes('synthetic goal'));
  assert.ok(!text.includes('synthetic vision'));
  assert.ok(!text.includes('synthetic area'));
});

/* 3. Freshness (DATA-F03) */
test('an old source timestamp is stale even when collected now', () => {
  const data = bridge({
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogCollectedAt: NOW,
    blogSourceObservedAt: NOW - 30 * 24 * HOUR
  });
  const blog = data.sourceStatus().find(source => source.id === 'blog');
  assert.equal(blog.freshness, FRESHNESS.STALE);
  assert.ok(data.events().some(event => event.type === OFFICE_EVENT.FRESHNESS_EXPIRED &&
    event.sourceId === 'blog'));
});

test('unknown source time never becomes fresh', () => {
  const data = bridge({ connections: { blog: 'connected' }, blogReport: { published: 1 } });
  const blog = data.sourceStatus().find(source => source.id === 'blog');
  assert.equal(blog.freshness, FRESHNESS.UNKNOWN);
});

test('invalid and future source times are unknown', () => {
  const bad = bridge({
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogSourceObservedAt: 'not-a-date'
  });
  assert.equal(
    bad.sourceStatus().find(source => source.id === 'blog').freshness,
    FRESHNESS.UNKNOWN
  );
  const future = bridge({
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogSourceObservedAt: NOW + 48 * HOUR
  });
  assert.equal(
    future.sourceStatus().find(source => source.id === 'blog').freshness,
    FRESHNESS.UNKNOWN
  );
});

test('refresh re-evaluates source state over time', () => {
  const data = bridge({
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogSourceObservedAt: NOW - 2 * HOUR
  });
  assert.equal(
    data.sourceStatus().find(source => source.id === 'blog').freshness,
    FRESHNESS.FRESH
  );
  const after = data.refresh(NOW + 30 * HOUR);
  assert.equal(after.find(source => source.id === 'blog').freshness, FRESHNESS.STALE);
  assert.equal(data.sourceStatus().find(source => source.id === 'blog').freshness,
    FRESHNESS.STALE);
});

/* 4. Connection state (DATA-F04) */
test('an external object alone is not a connection', () => {
  const data = bridge({ blogReport: { published: 1 }, crmReport: { channelCount: 2 } });
  const byId = new Map(data.sourceStatus().map(source => [source.id, source]));
  assert.equal(byId.get('blog').status, 'manual');
  assert.equal(byId.get('crm').status, 'manual');
  assert.equal(data.buildingData(BUILDING.AUTOMATION, { audience: AUDIENCE.PUBLIC }).status,
    'partial'); // module exists, data is only manually provided
  const snapshot = data.snapshot();
  const automation = snapshot.buildings.find(item => item.buildingId === BUILDING.AUTOMATION);
  assert.equal(automation.payload.blog, null);
});

test('explicit connection state is respected', () => {
  const off = bridge({ connections: { blog: 'not_connected' }, blogReport: { published: 1 } });
  assert.equal(off.sourceStatus().find(source => source.id === 'blog').status, 'not_connected');
  const on = bridge({ connections: { blog: 'connected' }, blogReport: { published: 1 } });
  assert.equal(on.sourceStatus().find(source => source.id === 'blog').status, 'connected');
});

/* 5. Buildings */
test('every building is mapped', () => {
  const data = bridge();
  for (const id of BUILDING_IDS) {
    const result = data.buildingData(id, { audience: AUDIENCE.PRIVATE });
    assert.equal(result.buildingId, id);
    assert.ok(['connected', 'partial', 'not_connected', 'error'].includes(result.status));
  }
  assert.equal(data.schemaVersion, '0.2.0');
  assert.equal(data.task, TASK_ID);
});

test('investment is read only and cafe has no performance link', () => {
  const data = bridge();
  const investment = data.buildingData(BUILDING.INVESTMENT, { audience: AUDIENCE.PRIVATE });
  assert.equal(investment.status, 'not_connected');
  assert.equal(investment.payload.readOnly, true);
  assert.equal(investment.payload.trading, false);
  const cafe = data.buildingData(BUILDING.CAFE, { audience: AUDIENCE.PRIVATE });
  assert.equal(cafe.payload.note, 'NO_PERFORMANCE_LINK');
  const unknown = data.buildingData('hq2', { audience: AUDIENCE.PRIVATE });
  assert.equal(unknown.status, 'UNKNOWN_BUILDING');
});

/* 6. Events (DATA-F06, F07) */
test('unknown event types are refused', () => {
  const data = bridge();
  assert.equal(data.pushEvent({ type: 'system.exec', sourceId: 'x' }), false);
  assert.equal(data.pushEvent({ type: OFFICE_EVENT.GOAL_REFERENCE, sourceId: 'kpi' }), true);
  assert.equal(data.pushEvent({ type: OFFICE_EVENT.GOAL_REFERENCE, sourceId: 'kpi' }), false);
});

test('events deduplicate by type, source, goal and code', () => {
  const data = bridge();
  const event = { type: OFFICE_EVENT.GOAL_REFERENCE, sourceId: 'kpi', goalId: 'M27-01-01' };
  assert.equal(data.pushEvent(event), true);
  assert.equal(data.pushEvent(event), false);
  assert.equal(data.events().filter(item => item.type === OFFICE_EVENT.GOAL_REFERENCE).length, 1);
});

test('pushed event storage is bounded', () => {
  const data = bridge();
  for (let index = 0; index < 520; index++) {
    data.pushEvent({
      type: OFFICE_EVENT.GOAL_REFERENCE,
      sourceId: `s${index}`,
      code: 'CAP_TEST'
    });
  }
  const stored = data.events().filter(event => event.code === 'CAP_TEST');
  assert.ok(stored.length <= 500, `stored ${stored.length}`);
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
  const denied = createVillageDataBridge({ dataset: createSyntheticDataset(2027), now: NOW });
  assert.throws(() => denied.subscribe('nope'), /INVALID_LISTENER|AUTH_REQUIRED/);
});

test('subscription can be repeated after dispose without leaking', () => {
  const data = bridge();
  for (let round = 0; round < 5; round++) {
    const off = data.subscribe(() => {});
    assert.equal(data.listenerCount(), 1);
    off();
    assert.equal(data.listenerCount(), 0);
  }
  data.dispose();
  data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'after-dispose', code: 'OK' });
  assert.equal(
    data.events().filter(event => event.sourceId === 'after-dispose').length,
    1
  );
  const off = data.subscribe(() => {});
  assert.equal(data.listenerCount(), 1);
  off();
});

test('a broken listener does not stop other listeners and dispose clears', () => {
  const data = bridge();
  const seen = [];
  data.subscribe(() => {
    throw new Error('boom');
  });
  data.subscribe(event => seen.push(event));
  data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'x', code: 'Y' });
  assert.equal(seen.length, 1);
  data.dispose();
  assert.equal(data.listenerCount(), 0);
  assert.ok(!data.events().some(event => event.type === OFFICE_EVENT.DATA_ERROR &&
    event.sourceId === 'x'));
});

test('pending office event types are declared', () => {
  const data = bridge();
  assert.deepEqual(data.pendingEventTypes(), [...PENDING_EVENT_TYPES]);
});

/* 7. Metrics (DATA-F09) */
test('CEO briefing shows observed balance and keeps net income unverified', () => {
  const data = bridge();
  const business = data.businessMetrics();
  assert.equal(business.netIncome, null);
  assert.equal(business.netIncomeStatus, 'UNVERIFIED');
  assert.equal(business.crmIncludedInTotals, false);
  assert.equal(business.tasksDone, 0);
  const personal = data.personalMetrics();
  assert.equal(personal.goals, 64);
  assert.equal(personal.overallProgress, null);
  assert.equal(personal.userStudyMinutes, 0);
});

/* 8. Failure isolation */
test('a broken revenue input does not break the bridge', () => {
  const data = bridge({ revenueInput: { ledgerRows: [['bad']] } });
  const revenue = data.sourceStatus().find(source => source.id === 'revenue');
  assert.equal(revenue.status, 'error');
  assert.equal(revenue.errorCode, 'HEADER_MISMATCH');
  assert.equal(data.dataStatus(), 'DEGRADED');
  const snapshot = data.snapshot();
  const lifehouse = snapshot.buildings.find(item => item.buildingId === BUILDING.LIFEHOUSE);
  assert.equal(lifehouse.payload.mandalart.goalCount, 64);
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
  const data = bridge({ dataset });
  data.snapshot({ audience: AUDIENCE.PRIVATE });
  assert.equal(JSON.stringify(dataset), before);
});

for (const [name, fn] of queued) {
  await fn();
  count++;
  console.log('PASS', name);
}

console.log(`DATA-10: ALL ${count} TEST GROUPS PASSED`);
