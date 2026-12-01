import assert from 'node:assert/strict';
import {
  SCHEMA_VERSION,
  TASK_ID,
  BUILDING,
  BUILDING_IDS,
  AUDIENCE,
  FRESHNESS,
  CONFIDENCE,
  OFFICE_EVENT,
  SOURCE_IDS,
  PENDING_EVENT_TYPES,
  PUBLIC_DEMO_SCHEMA,
  PUBLIC_DEMO_FIXTURE,
  projectPublicDemo,
  SHARED_CONTRACT,
  contractEventFor,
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

/* 1. Public interface carries no data (DATA-F10) */
test('public snapshot returns state only, never values', () => {
  const data = bridge({
    connections: { blog: 'connected', crm: 'connected' },
    blogReport: { published: 12345 },
    crmReport: { channelCount: 9 },
    revenueInput: { ledgerRows: null }
  });
  const snapshot = data.snapshot();
  const text = JSON.stringify(snapshot);
  assert.ok(!text.includes('12345'));
  assert.ok(!text.includes('synthetic goal'));
  for (const building of snapshot.buildings) {
    assert.equal(building.data, null);
    assert.ok(building.connection);
    assert.equal(building.demo, null);
  }
  const automation = snapshot.buildings.find(item => item.buildingId === BUILDING.AUTOMATION);
  assert.equal(automation.connection.state, 'connected');
  assert.equal(automation.data, null);
});

test('authorization does not open private data on the public path', () => {
  const data = bridge({ authenticateAll: true });
  const snapshot = data.snapshot({ audience: AUDIENCE.PUBLIC });
  const lifehouse = snapshot.buildings.find(item => item.buildingId === BUILDING.LIFEHOUSE);
  assert.equal(lifehouse.data, null);
  assert.ok(!JSON.stringify(snapshot).includes('synthetic vision'));
});

test('demo values come only from the fixed public fixture', () => {
  const snapshot = bridge({ demoData: PUBLIC_DEMO_FIXTURE }).snapshot();
  const pick = id => snapshot.buildings.find(item => item.buildingId === id).demo;
  assert.deepEqual(pick(BUILDING.AUTOMATION), { synthetic: true, values: { published: 12, queued: 3 } });
  assert.deepEqual(pick(BUILDING.INVESTMENT), { synthetic: true, values: { readOnly: true } });
  assert.equal(pick(BUILDING.CAFE), null);
  assert.equal(pick(BUILDING.RESIDENCE), null);
  assert.ok(bridge().snapshot().buildings.every(item => item.demo === null));
});

test('public source list exposes no error text', () => {
  const data = bridge({ revenueInput: { ledgerRows: [['bad']] } });
  const snapshot = data.snapshot();
  assert.ok(snapshot.sources.every(source => !('errorCode' in source)));
  assert.ok(snapshot.buildings.every(building => !('payload' in building)));
});

/* 2. Private access */
test('private paths stay closed without an authorize callback', () => {
  const data = createVillageDataBridge({ dataset: createSyntheticDataset(2027), now: NOW });
  assert.deepEqual(data.goalReferences(), []);
  assert.equal(data.businessMetrics().status, 'AUTH_REQUIRED');
  assert.equal(data.personalMetrics().status, 'AUTH_REQUIRED');
  assert.throws(() => data.subscribe(() => {}), /AUTH_REQUIRED/);
  assert.equal(data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'crm' }), false);
  assert.equal(data.snapshot({ audience: AUDIENCE.PRIVATE }).status, 'AUTH_REQUIRED');
});

test('a boolean authenticated flag is not enough', () => {
  const data = createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    authenticated: true
  });
  assert.equal(data.snapshot({ audience: AUDIENCE.PRIVATE }).status, 'AUTH_REQUIRED');
});

test('authorize opens private data', () => {
  const data = bridge();
  const snapshot = data.snapshot({ audience: AUDIENCE.PRIVATE });
  assert.equal(snapshot.status, undefined);
  const lifehouse = snapshot.buildings.find(item => item.buildingId === BUILDING.LIFEHOUSE);
  assert.equal(lifehouse.payload.mandalart.goals.length, 64);
  assert.equal(data.goalReferences().length, 64);
  assert.equal(data.schemaVersion, '0.5.0');
  assert.equal(data.task, TASK_ID);
});

/* 3. Events (DATA-F11) */
test('private events disappear when authorization ends', () => {
  let allowed = true;
  const data = createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    authorize: () => allowed
  });
  assert.equal(
    data.pushEvent({ type: OFFICE_EVENT.GOAL_REFERENCE, sourceId: 'kpi', code: 'UNKNOWN_ERROR' }),
    true
  );
  assert.ok(data.events({ includePrivate: true })
    .some(event => event.type === OFFICE_EVENT.GOAL_REFERENCE));
  assert.ok(!data.events().some(event => event.type === OFFICE_EVENT.GOAL_REFERENCE));
  allowed = false;
  assert.ok(!data.events().some(event => event.type === OFFICE_EVENT.GOAL_REFERENCE));
  assert.ok(data.snapshot().events.every(event => event.goalId === null));
});

test('subscribers stop receiving private events after authorization ends', () => {
  let allowed = true;
  const data = createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    authorize: () => allowed
  });
  const seen = [];
  data.subscribe(event => seen.push(event));
  data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'crm', code: 'INVALID_AMOUNT' });
  assert.equal(seen.length, 1);
  allowed = false;
  data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'blog', code: 'INVALID_AMOUNT' });
  assert.equal(seen.length, 1);
});

test('an authorized public snapshot still hides private events', () => {
  const data = bridge();
  data.pushEvent({ type: OFFICE_EVENT.GOAL_REFERENCE, sourceId: 'kpi', goalId: 'M27-01-01' });
  const publicSnapshot = data.snapshot({ audience: AUDIENCE.PUBLIC });
  assert.ok(!publicSnapshot.events.some(event => event.type === OFFICE_EVENT.GOAL_REFERENCE));
  assert.ok(!JSON.stringify(publicSnapshot).includes('M27-01-01'));
  const privateSnapshot = data.snapshot({ audience: AUDIENCE.PRIVATE });
  assert.ok(privateSnapshot.events.some(event => event.type === OFFICE_EVENT.GOAL_REFERENCE));
  const explicit = data.events({ includePrivate: true });
  assert.ok(explicit.some(event => event.type === OFFICE_EVENT.GOAL_REFERENCE));
  assert.ok(!data.events().some(event => event.type === OFFICE_EVENT.GOAL_REFERENCE));
});

test('unknown source ids and codes are refused', () => {
  const data = bridge();
  assert.equal(
    data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'PRIVATE_SENTINEL' }),
    false
  );
  assert.equal(
    data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'crm', code: 'PRIVATE_CODE' }),
    true
  );
  const event = data.events({ includePrivate: true }).find(item => item.sourceId === 'crm' &&
    item.type === OFFICE_EVENT.DATA_ERROR);
  assert.equal(event.code, null);
  assert.ok(SOURCE_IDS.includes('crm'));
});

test('unknown event types are refused and duplicates collapse', () => {
  const data = bridge();
  assert.equal(data.pushEvent({ type: 'system.exec', sourceId: 'crm' }), false);
  const event = { type: OFFICE_EVENT.GOAL_REFERENCE, sourceId: 'kpi', goalId: 'M27-01-01' };
  assert.equal(data.pushEvent(event), true);
  assert.equal(data.pushEvent(event), false);
});

test('event storage is bounded', () => {
  const data = bridge();
  for (let index = 0; index < 520; index++) {
    data.pushEvent({
      type: OFFICE_EVENT.GOAL_REFERENCE,
      sourceId: 'kpi',
      goalId: `G${index}`
    });
  }
  assert.ok(data.events().filter(event => event.type === OFFICE_EVENT.GOAL_REFERENCE).length <= 500);
});

/* 4. Freshness and confidence (DATA-F12) */
test('an old source is stale even when collected now', () => {
  const data = bridge({
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogSourceObservedAt: NOW - 30 * 24 * HOUR
  });
  const blog = data.sourceStatus().find(source => source.id === 'blog');
  assert.equal(blog.freshness, FRESHNESS.STALE);
  assert.equal(blog.confidence, CONFIDENCE.STALE);
  const automation = data.buildingData(BUILDING.AUTOMATION);
  assert.equal(automation.connection.freshness, FRESHNESS.STALE);
  assert.notEqual(automation.connection.confidence, CONFIDENCE.CONFIRMED);
});

test('unknown source time never becomes fresh', () => {
  const data = bridge({ connections: { blog: 'connected' }, blogReport: { published: 1 } });
  const blog = data.sourceStatus().find(source => source.id === 'blog');
  assert.equal(blog.freshness, FRESHNESS.UNKNOWN);
  assert.equal(blog.confidence, CONFIDENCE.UNKNOWN);
});

test('invalid and future source times are unknown', () => {
  const bad = bridge({
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogSourceObservedAt: 'not-a-date'
  });
  assert.equal(bad.sourceStatus().find(item => item.id === 'blog').freshness, FRESHNESS.UNKNOWN);
  const future = bridge({
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogSourceObservedAt: NOW + 48 * HOUR
  });
  assert.equal(future.sourceStatus().find(item => item.id === 'blog').freshness, FRESHNESS.UNKNOWN);
});

test('refresh re-evaluates over time with an explicit clock', () => {
  const data = bridge({
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogSourceObservedAt: NOW - 2 * HOUR
  });
  assert.equal(data.sourceStatus().find(item => item.id === 'blog').freshness, FRESHNESS.FRESH);
  const after = data.refresh(NOW + 30 * HOUR);
  assert.equal(after.find(item => item.id === 'blog').freshness, FRESHNESS.STALE);
});

/* 5. Connection state (DATA-F12) */
test('an external object alone is not a connection', () => {
  const data = bridge({ blogReport: { published: 1 } });
  assert.equal(data.sourceStatus().find(item => item.id === 'blog').status, 'manual');
  const automation = data.buildingData(BUILDING.AUTOMATION);
  assert.equal(automation.connection.state, 'partial');
});

test('revenue is only connected with an explicit connection', () => {
  const data = bridge({ revenueInput: { ledgerRows: null } });
  assert.equal(data.businessMetrics().revenueConnected, false);
  const connected = bridge({
    connections: { revenue: 'connected' },
    revenueInput: { ledgerRows: null }
  });
  assert.equal(connected.businessMetrics().revenueConnected, false); // no rows, so no value
});

test('no observed balance is invented from an empty ledger', () => {
  const data = bridge({ connections: { revenue: 'connected' } });
  assert.equal(data.businessMetrics().observedBalance, null);
  assert.equal(data.businessMetrics().netIncome, null);
  assert.equal(data.businessMetrics().netIncomeStatus, 'UNVERIFIED');
});

/* 6. Disposal lifecycle (DATA-F13) */
test('dispose ends the instance permanently', () => {
  const data = bridge();
  assert.equal(data.isDisposed(), false);
  data.dispose();
  assert.equal(data.isDisposed(), true);
  assert.throws(() => data.subscribe(() => {}), /DISPOSED/);
  assert.equal(data.pushEvent({ type: OFFICE_EVENT.DATA_ERROR, sourceId: 'crm' }), false);
  assert.deepEqual(data.refresh(), { status: 'DISPOSED' });
  assert.equal(data.snapshot().status, 'DISPOSED');
  assert.equal(data.buildingData(BUILDING.HQ).status, 'DISPOSED');
  data.dispose();
  assert.equal(data.isDisposed(), true);
});

test('a restart is a new instance', () => {
  const first = bridge();
  first.dispose();
  const second = bridge();
  assert.equal(second.isDisposed(), false);
  assert.equal(second.snapshot({ audience: AUDIENCE.PRIVATE }).buildings.length, BUILDING_IDS.length);
});

/* 7. Failure isolation and shape */
test('a broken revenue input degrades only that source', () => {
  const data = bridge({ revenueInput: { ledgerRows: [['bad']] } });
  const revenue = data.sourceStatus().find(source => source.id === 'revenue');
  assert.equal(revenue.status, 'error');
  assert.equal(revenue.errorCode, 'HEADER_MISMATCH');
  assert.equal(data.dataStatus(), 'DEGRADED');
  const lifehouse = data.buildingData(BUILDING.LIFEHOUSE, { audience: AUDIENCE.PRIVATE });
  assert.equal(lifehouse.payload.mandalart.goals.length, 64);
});

test('without a dataset the village is not connected', () => {
  const data = createVillageDataBridge({ now: NOW });
  assert.equal(data.snapshot().dataStatus, 'NOT_CONNECTED');
  for (const building of data.snapshot().buildings) {
    assert.ok(['not_connected', 'partial'].includes(building.connection.state));
  }
});

test('investment is read only and cafe has no performance link', () => {
  const data = bridge();
  const investment = data.buildingData(BUILDING.INVESTMENT, { audience: AUDIENCE.PRIVATE });
  assert.equal(investment.payload.readOnly, true);
  assert.equal(investment.payload.trading, false);
  const cafe = data.buildingData(BUILDING.CAFE, { audience: AUDIENCE.PRIVATE });
  assert.equal(cafe.payload.note, 'NO_PERFORMANCE_LINK');
  const unknown = data.buildingData('hq2', { audience: AUDIENCE.PRIVATE });
  assert.equal(unknown.status, 'UNKNOWN_BUILDING');
});

test('a building is only as fresh as its least fresh source (F15)', () => {
  const data = bridge({
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogSourceObservedAt: NOW - 30 * 24 * HOUR
  });
  const automation = data.buildingData(BUILDING.AUTOMATION, { audience: AUDIENCE.PRIVATE });
  assert.equal(automation.connection.freshness, FRESHNESS.STALE);
  assert.notEqual(automation.connection.confidence, CONFIDENCE.CONFIRMED);
  assert.ok(automation.connection.sources.some(source => source.id === 'blog' &&
    source.freshness === FRESHNESS.STALE));

  const fresh = bridge({ connections: { blog: 'connected' }, blogReport: { published: 1 },
    blogSourceObservedAt: NOW - 1 * HOUR });
  assert.equal(
    fresh.buildingData(BUILDING.AUTOMATION, { audience: AUDIENCE.PRIVATE }).connection.freshness,
    FRESHNESS.FRESH
  );

  const mixed = bridge({
    connections: { crm: 'connected', revenue: 'connected' },
    revenueInput: { ledgerRows: null },
    revenueSourceObservedAt: NOW - 1 * HOUR,
    crmReport: { channelCount: 2 },
    crmSourceObservedAt: NOW - 40 * 24 * HOUR
  });
  const revenueBuilding = mixed.buildingData(BUILDING.REVENUE, { audience: AUDIENCE.PRIVATE });
  assert.equal(revenueBuilding.connection.freshness, FRESHNESS.STALE);
  assert.equal(revenueBuilding.connection.confidence, CONFIDENCE.STALE);
});

test('unauthenticated source status is fixed public metadata (F16)', () => {
  const data = createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    connections: { blog: 'connected' },
    blogReport: { published: 1 },
    blogSourceObservedAt: NOW - 3 * HOUR
  });
  const status = data.sourceStatus();
  assert.ok(status.length > 0);
  for (const source of status) {
    assert.deepEqual(Object.keys(source).sort(), ['freshness', 'id', 'status']);
  }
  const refreshed = data.refresh();
  assert.deepEqual(Object.keys(refreshed[0]).sort(), ['freshness', 'id', 'status']);
});

test('dispose closes every data interface (F17)', () => {
  const data = bridge();
  data.dispose();
  assert.deepEqual(data.events(), []);
  assert.deepEqual(data.sourceStatus(), []);
  assert.equal(data.dataStatus(), 'DISPOSED');
  assert.equal(data.businessMetrics().status, 'DISPOSED');
  assert.equal(data.personalMetrics().status, 'DISPOSED');
  assert.deepEqual(data.goalReferences(), []);
  assert.equal(data.isDisposed(), true);
});

test('external demoData objects are refused (F18 integration condition)', () => {
  const candidates = [
    { automation: { published: 3 } },
    { hq: { privateAmount: 12345678, privateNote: 'PRIVATE_SENTINEL' } },
    { automation: { published: 3 }, hq: { tasksDone: 999 } }
  ];
  for (const candidate of candidates) {
    const snapshot = bridge({ demoData: candidate }).snapshot();
    assert.ok(snapshot.buildings.every(item => item.demo === null));
    const text = JSON.stringify(snapshot);
    assert.ok(!text.includes('PRIVATE_SENTINEL'));
    assert.ok(!text.includes('12345678'));
  }
  const viaString = bridge({ demoData: 'fixture' }).snapshot();
  const automation = viaString.buildings.find(item => item.buildingId === BUILDING.AUTOMATION);
  assert.deepEqual(automation.demo, { synthetic: true, values: { published: 12, queued: 3 } });
});

test('public schema projection rejects sensitive numbers, strings and nesting (F18)', () => {
  const hostile = {
    privateAmount: 12345678,
    privateNote: 'PRIVATE_SENTINEL',
    account: '110-123-456789',
    ratio: 0.5,
    huge: Number.MAX_SAFE_INTEGER,
    negative: -1,
    nested: { secret: 'PRIVATE_SENTINEL' },
    list: ['PRIVATE_SENTINEL']
  };
  Object.defineProperty(hostile, '__proto__', {
    value: { injected: true },
    enumerable: true,
    configurable: true,
    writable: true
  });
  assert.ok(Object.prototype.hasOwnProperty.call(hostile, '__proto__'));
  for (const buildingId of BUILDING_IDS) {
    assert.equal(projectPublicDemo(buildingId, hostile), null);
  }
});

test('public schema projection drops out-of-range and wrong-typed fields (F18)', () => {
  assert.equal(projectPublicDemo(BUILDING.AUTOMATION, { published: 5000, queued: 'many' }), null);
  assert.deepEqual(
    projectPublicDemo(BUILDING.HQ, { tasksDone: 12.5, tasksOpen: true, dataSourcesConnected: 6 }),
    { dataSourcesConnected: 6 }
  );
  assert.equal(projectPublicDemo(BUILDING.INVESTMENT, { readOnly: 'yes' }), null);
  assert.deepEqual(projectPublicDemo(BUILDING.INVESTMENT, { readOnly: true }), { readOnly: true });
  assert.equal(projectPublicDemo(BUILDING.HQ, null), null);
  assert.equal(projectPublicDemo('unknown-building', { published: 1 }), null);
});

test('fixed public demo fixture is stable and schema-shaped (F18)', () => {
  const first = bridge({ demoData: PUBLIC_DEMO_FIXTURE });
  const second = bridge({ demoData: PUBLIC_DEMO_FIXTURE });
  const a = first.snapshot();
  const b = second.snapshot();
  for (const buildingId of BUILDING_IDS) {
    const demoA = a.buildings.find(item => item.buildingId === buildingId).demo;
    const demoB = b.buildings.find(item => item.buildingId === buildingId).demo;
    assert.deepEqual(demoA, demoB);
    const schema = PUBLIC_DEMO_SCHEMA[buildingId];
    if (!Object.keys(schema).length) {
      assert.equal(demoA, null);
      continue;
    }
    assert.equal(demoA.synthetic, true);
    assert.deepEqual(Object.keys(demoA.values).sort(), Object.keys(schema).sort());
    for (const [key, value] of Object.entries(demoA.values)) {
      const spec = schema[key];
      if (spec.type === 'flag') {
        assert.equal(typeof value, 'boolean');
      } else {
        assert.ok(Number.isInteger(value));
        assert.ok(value >= spec.min && value <= spec.max);
      }
    }
  }
});

test('a hostile demoData object is refused without breaking the snapshot (F18)', () => {
  const demoData = {};
  Object.defineProperty(demoData, 'hq', {
    get() {
      throw new Error('boom');
    },
    enumerable: true
  });
  demoData.automation = { published: 3 };
  const snapshot = bridge({ demoData }).snapshot();
  assert.ok(snapshot.buildings.every(item => item.demo === null));
  const throwing = { published: 3 };
  Object.defineProperty(throwing, 'queued', {
    get() {
      throw new Error('boom');
    },
    enumerable: true
  });
  assert.deepEqual(projectPublicDemo(BUILDING.AUTOMATION, throwing), { published: 3 });
});

test('fixture demo values cannot be mutated through the snapshot (F18)', () => {
  const data = bridge({ demoData: PUBLIC_DEMO_FIXTURE });
  const first = data.buildingData(BUILDING.AUTOMATION).demo.values;
  assert.equal(Object.isFrozen(first), true);
  const second = data.buildingData(BUILDING.AUTOMATION).demo.values;
  assert.deepEqual(second, { published: 12, queued: 3 });
});

test('building ids and enums follow SHARED-CONTRACT V1.0', () => {
  assert.equal(SHARED_CONTRACT.contractVersion, '1.0.0');
  assert.deepEqual(SHARED_CONTRACT.buildingIds, [...BUILDING_IDS]);
  assert.equal(SHARED_CONTRACT.buildingMappingStatus, 'pending');
  assert.equal(SHARED_CONTRACT.privateTransport, 'pending');
  const data = bridge();
  const view = data.contractView();
  assert.equal(view.contractVersion, '1.0.0');
  assert.equal(view.mode, 'local_prototype');
  assert.equal(view.privateTransport, 'pending');
  assert.ok(SHARED_CONTRACT.connectionStatuses.includes(view.dataStatus));
  assert.deepEqual(view.buildings.map(item => item.buildingId), SHARED_CONTRACT.buildingIds);
  for (const item of view.buildings) {
    assert.ok(SHARED_CONTRACT.connectionStatuses.includes(item.connectionStatus));
    assert.ok(SHARED_CONTRACT.freshnessStatuses.includes(item.freshness));
  }
  assert.deepEqual(data.snapshot().contract, view);
  assert.deepEqual(data.snapshot({ audience: AUDIENCE.PRIVATE }).contract, view);
  const text = JSON.stringify(data.snapshot());
  assert.ok(!text.includes('synthetic goal'));
});

test('contract event mapping covers office and data event types', () => {
  const data = bridge();
  const map = new Map(data.contractEventTypes().map(item => [item.localType, item]));
  for (const type of Object.values(OFFICE_EVENT)) {
    assert.ok(map.has(type));
  }
  for (const type of PENDING_EVENT_TYPES) {
    assert.ok(map.has(type));
  }
  assert.deepEqual(contractEventFor('source.checked'), {
    contractSource: 'data_integration',
    contractType: 'source.checked',
    activation: 'reserved'
  });
  assert.equal(map.get('data.error').contractType, 'system.error');
  assert.equal(map.get('data.error').contractSource, 'system_monitor');
  assert.equal(map.get('briefing.ready').contractType, 'briefing.generated');
  assert.equal(map.get('briefing.ready').activation, 'reserved');
  assert.equal(map.get('approval.requested').contractSource, 'office_03');
  assert.equal(map.get('approval.requested').activation, 'direct');
  assert.equal(map.get('goal.reference').contractType, null);
  assert.equal(contractEventFor('not.an.event'), null);
});

test('contract-bound events keep dedup and private protection', () => {
  const data = createVillageDataBridge({ authorize: () => true });
  assert.equal(data.pushEvent({ type: 'goal.reference', sourceId: 'kpi', goalId: 'G', code: 'MODULE_ERROR' }), true);
  assert.equal(data.pushEvent({ type: 'goal.reference', sourceId: 'kpi', goalId: 'G', code: 'MODULE_ERROR' }), false);
  const publicEvents = JSON.stringify(data.snapshot());
  assert.ok(!publicEvents.includes('goal.reference'));
});

test('a disposed bridge still answers the contract view', () => {
  const data = bridge();
  data.dispose();
  const view = data.contractView();
  assert.equal(view.status, 'DISPOSED');
  assert.deepEqual(view.buildings, []);
});

test('pending office event types are declared', () => {
  assert.deepEqual(bridge().pendingEventTypes(), [...PENDING_EVENT_TYPES]);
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
