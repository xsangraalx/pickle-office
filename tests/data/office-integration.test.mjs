/**
 * DATA-TO-OFFICE / INTEGRATION-QA | End-to-End 통합 테스트
 *
 * 구간: Data 브리지(꼬미) → 연결 계층(modules/data/office-link.mjs)
 *      → Office 어댑터(tests/fixtures/office-ref, 곰뎅 OFFICE-INTEGRATION 원본 사본)
 *      → 3D 화면이 읽는 `data` 뷰(getViewModel)
 *
 * 합성 데이터만 사용합니다. 실제 인증·전송·저장·이벤트 등록은 없습니다.
 * 3D 건물 ID 매핑은 포로리 확정 전까지 PENDING 입니다.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createVillageDataBridge,
  AUDIENCE
} from '../../modules/data/village-bridge.mjs';
import { createSyntheticDataset } from '../../modules/data/validation.mjs';
import {
  toOfficeSnapshot,
  pushToOffice,
  compatibilityReport,
  LINK_NOTE
} from '../../modules/data/office-link.mjs';
// 곰뎅 담당 OFFICE-INTEGRATION 어댑터의 무수정 참조 사본(3db726a).
import { createDataBridgeAdapter, DATA_ERROR } from '../fixtures/office-ref/modules/office/data-bridge.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FIXTURE_DIR = `${HERE}../fixtures/office-ref`;
const NOW = Date.UTC(2027, 5, 15, 3, 0, 0); // 2027-06-15 12:00 KST
const HOUR = 3600000;
const at = offset => new Date(NOW - offset).toISOString();

let count = 0;
const queued = [];
function test(name, fn) {
  queued.push([name, fn]);
}

function linkedBridge(overrides = {}) {
  return createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    authorize: () => true,
    connections: { blog: 'connected', crm: 'connected' },
    blogReport: { published: 12 },
    crmReport: { channelCount: 3 },
    blogSourceObservedAt: at(HOUR),
    crmSourceObservedAt: at(HOUR),
    mandalartSourceObservedAt: at(HOUR),
    kpiSourceObservedAt: at(HOUR),
    learningSourceObservedAt: at(HOUR),
    ...overrides
  });
}

function chain(bridge, { audience = 'private', adapterClock = () => NOW } = {}) {
  const adapter = createDataBridgeAdapter({ clock: adapterClock });
  const pushed = pushToOffice(adapter, bridge, { clock: () => NOW, audience });
  return { adapter, pushed };
}

/* 1. 참조 사본 무결성 -------------------------------------------------- */

const FIXTURE_HASHES = {
  'contracts/shared-contract.mjs': '0e23d01b36ff151b62c684e93ba8e41e3674e830fc5e99ec2e1783e765048f12',
  'modules/office/data-bridge.mjs': '4078c8103a61ee64e32fc13c35dac722d4f54c58096adf7886f72088134173f5'
};

test('FIXTURE-01 the Office reference copies are unmodified (3db726a)', () => {
  for (const [relative, expected] of Object.entries(FIXTURE_HASHES)) {
    const actual = createHash('sha256')
      .update(readFileSync(`${FIXTURE_DIR}/${relative}`))
      .digest('hex');
    assert.equal(actual, expected, `${relative} changed; re-copy from feature/village-office-system`);
  }
});

/* 2. Data → Office → Village 한 흐름 ----------------------------------- */

test('E2E-01 the synthetic chain is accepted by the real Office adapter', () => {
  const bridge = linkedBridge();
  const { adapter, pushed } = chain(bridge);
  assert.equal(pushed.accepted, true, JSON.stringify(pushed.result));
  assert.equal(pushed.code, null);
  assert.equal(pushed.result.status, pushed.snapshot.connection.status);
  assert.equal(pushed.result.metricCount, pushed.snapshot.metrics.length);
  assert.equal(pushed.result.rejectedCount, 0);
  assert.equal(adapter.status, 'partial');
});

test('E2E-02 the 3D data block has the shape the village view reads', () => {
  const { adapter } = chain(linkedBridge());
  const view = adapter.getViewModel({ includePrivate: false });
  assert.equal(typeof view.status, 'string');
  assert.equal(view.status, 'partial');
  assert.equal(view.contractVersion, '1.0.0');
  assert.equal(view.freshness, 'fresh');
  assert.deepEqual(view.counts, {
    business: 4, personal: null, total: 4, duplicates: 0, rejected: 0
  });
  assert.deepEqual(view.metrics, [], 'no metric preview unless the caller asks');
  assert.deepEqual(view.flags, {
    transport: 'pending',
    productionAuthorization: false,
    persistentStorage: false,
    privateIncluded: false
  });
  assert.ok(JSON.parse(JSON.stringify(view)), 'the view must be serialisable');
});

test('E2E-03 values carried end to end equal the bridge values', () => {
  const bridge = linkedBridge();
  const metrics = bridge.businessMetrics();
  const { adapter } = chain(bridge);
  const view = adapter.getViewModel({ includePrivate: false, metricPreviewLimit: 20 });
  const value = (sourceId, metric) =>
    view.metrics.find(item => item.sourceId === sourceId && item.metric === metric)?.value;

  assert.equal(value('blog', 'published'), metrics.blogPublished);
  assert.equal(value('crm', 'channel_count'), metrics.crmChannels);
  assert.equal(value('kpi', 'tasks_done'), metrics.tasksDone);
  assert.equal(value('kpi', 'tasks_done'), 0, 'a real zero survives the chain as 0');
  for (const item of view.metrics) {
    assert.ok(item.value === null || (typeof item.value === 'number' && item.value >= 0));
    assert.ok(['fresh', 'stale', 'unknown'].includes(item.freshness));
  }
});

/* 3. 최신성 ------------------------------------------------------------ */

test('E2E-04 freshness follows the source observation, not the collection time', () => {
  const fresh = chain(linkedBridge()).adapter.getViewModel({ includePrivate: false });
  assert.equal(fresh.freshness, 'fresh');

  const staleBridge = linkedBridge({
    blogReport: { published: 12 },
    blogSourceObservedAt: at(30 * HOUR),
    crmSourceObservedAt: at(30 * HOUR),
    mandalartSourceObservedAt: at(30 * HOUR),
    kpiSourceObservedAt: at(30 * HOUR),
    learningSourceObservedAt: at(30 * HOUR)
  });
  assert.equal(staleBridge.dataStatus(), 'PARTIAL');
  const stale = chain(staleBridge).adapter.getViewModel({ includePrivate: false });
  assert.equal(stale.freshness, 'stale');

  const unknownBridge = createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    authorize: () => true,
    connections: { blog: 'connected' },
    blogReport: { published: 12 }
  });
  const unknown = chain(unknownBridge).adapter.getViewModel({ includePrivate: false });
  assert.equal(unknown.freshness, 'unknown');
});

/* 4. 중복 제거 --------------------------------------------------------- */

test('E2E-05 re-applying the same period does not grow the metric list', () => {
  const bridge = linkedBridge();
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const first = pushToOffice(adapter, bridge, { clock: () => NOW, audience: 'private' });
  const second = pushToOffice(adapter, bridge, { clock: () => NOW + HOUR, audience: 'private' });
  assert.equal(first.accepted, true);
  assert.equal(second.accepted, true);
  assert.equal(second.snapshot.metrics.length, first.snapshot.metrics.length);
  assert.equal(second.result.metricCount, first.result.metricCount);
  assert.equal(adapter.getDiagnostics().duplicateCount, 0);
});

test('E2E-06 a duplicate identity is collapsed and the newest observation wins', () => {
  const snapshot = toOfficeSnapshot(linkedBridge(), { clock: () => NOW, audience: 'private' });
  const duplicated = JSON.parse(JSON.stringify(snapshot));
  const original = duplicated.metrics.find(item => item.metric === 'published');
  duplicated.metrics.push({
    ...original,
    value: 50,
    sourceObservedAt: at(HOUR / 2) // 더 최근 관측
  });

  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const result = adapter.applySnapshot(duplicated);
  assert.equal(result.accepted, true);
  assert.equal(result.duplicateCount, 1);
  assert.equal(result.metricCount, snapshot.metrics.length);
  const published = adapter.getViewModel({ includePrivate: false, metricPreviewLimit: 20 })
    .metrics.find(item => item.metric === 'published');
  assert.equal(published.value, 50);
});

/* 5. 비공개 경계 ------------------------------------------------------- */

test('E2E-07 personal metrics never reach the village view by default', () => {
  const bridge = linkedBridge();
  const { adapter, pushed } = chain(bridge);
  assert.ok(pushed.snapshot.metrics.some(item => item.scope === 'personal'));

  const def = adapter.getViewModel({ includePrivate: false });
  assert.equal(def.counts.personal, null);
  assert.equal(def.flags.privateIncluded, false);
  assert.equal(def.metrics.filter(item => item.scope === 'personal').length, 0);

  const withPrivate = adapter.getViewModel({ includePrivate: true, metricPreviewLimit: 20 });
  assert.ok(withPrivate.counts.personal > 0);
  assert.equal(withPrivate.flags.privateIncluded, true);
  assert.ok(withPrivate.metrics.some(item => item.scope === 'personal'));
});

test('E2E-08 the public chain delivers connection state without values', () => {
  const bridge = linkedBridge();
  const { adapter, pushed } = chain(bridge, { audience: 'public' });
  assert.equal(pushed.accepted, true);
  assert.equal(pushed.result.metricCount, pushed.snapshot.metrics.length);
  assert.ok(pushed.snapshot.metrics.every(item => item.scope === 'business'), 'no personal rows on the public path');

  const view = adapter.getViewModel({ includePrivate: false, metricPreviewLimit: 20 });
  assert.equal(view.status, 'partial');
  assert.equal(view.freshness, 'unknown');
  assert.equal(view.counts.personal, null);
  for (const item of view.metrics) assert.equal(item.value, null);
  const text = JSON.stringify(pushed.snapshot);
  assert.ok(!text.includes('"personal"'));
  assert.ok(!text.includes('12'));
});

/* 6. 미연결 · 예약 이벤트 · 건물 ID ----------------------------------- */

test('E2E-09 nothing connected is accepted as not_connected', () => {
  const bridge = createVillageDataBridge({ now: NOW, authorize: () => true });
  const { adapter, pushed } = chain(bridge);
  assert.equal(pushed.accepted, true);
  assert.equal(pushed.result.status, 'not_connected');
  assert.equal(pushed.result.metricCount, 0);
  const view = adapter.getViewModel({ includePrivate: false });
  assert.equal(view.status, 'not_connected');
  assert.equal(view.freshness, 'unknown');
  assert.equal(view.counts.business, 0);
  assert.equal(view.counts.total, 0);
});

test('E2E-10 reserved events stay inactive and the link registers no listener', () => {
  const bridge = linkedBridge();
  const { adapter } = chain(bridge);
  const sourceChecked = bridge.contractEventTypes().find(item => item.localType === 'source.checked');
  assert.equal(sourceChecked.activation, 'reserved');
  assert.equal(typeof adapter.subscribe, 'undefined');
  assert.equal(bridge.listenerCount(), 0);
  assert.deepEqual(adapter.getDiagnostics().codes, []);
  assert.equal(compatibilityReport().events['source.checked'], 'reserved (inactive)');
});

test('E2E-11 the 3D building mapping stays PENDING (no invented ids)', () => {
  const bridge = linkedBridge();
  const { adapter, pushed } = chain(bridge);
  assert.equal(bridge.contractView().buildingMappingStatus, 'pending');
  assert.equal(compatibilityReport().buildingMapping, 'pending');
  const view = adapter.getViewModel({ includePrivate: false, metricPreviewLimit: 20 });
  const text = JSON.stringify({ pushed: pushed.snapshot, view });
  for (const buildingId of ['"hq"', '"meeting"', '"cafe"', '"lifehouse"']) {
    assert.ok(!text.includes(buildingId));
  }
});

/* 7. 어댑터 계약 강제 -------------------------------------------------- */

test('E2E-12 the reference adapter really enforces the contract it documents', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  assert.equal(adapter.applySnapshot({ interfaceVersion: '0.9.0', connection: { status: 'connected' } })
    .code, DATA_ERROR.INTERFACE_VERSION_MISMATCH);
  // 공통 계약의 `error` 는 Office 어댑터가 받지 않는다 → 연결 계층이 partial 로 옮기는 이유.
  assert.equal(adapter.applySnapshot({ interfaceVersion: '1.0.0', connection: { status: 'error' } })
    .code, DATA_ERROR.INVALID_CONNECTION_STATUS);
  assert.equal(adapter.applySnapshot({ interfaceVersion: '1.0.0', connection: { status: 'connected' },
    metrics: [{ scope: 'business', sourceId: 'blog', sourceRecordId: 'summary', metric: 'published',
      period: '2027-06-15', value: -1, sourceObservedAt: null, collectedAt: null }] })
    .code, DATA_ERROR.INVALID_METRIC_VALUE);
  assert.equal(adapter.status, 'not_connected', 'failed snapshots never overwrite a good state');
});

test('E2E-13 a disposed adapter is reported, not retried', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const bridge = linkedBridge();
  assert.equal(pushToOffice(adapter, bridge, { clock: () => NOW, audience: 'private' }).accepted, true);
  adapter.dispose();
  const pushed = pushToOffice(adapter, bridge, { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.ADAPTER_DISPOSED);
  assert.equal(pushed.result, null);
});

test('E2E-14 a disposed bridge is never delivered as connected data', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const bridge = linkedBridge();
  bridge.dispose();
  const pushed = pushToOffice(adapter, bridge, { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.BRIDGE_DISPOSED);
  assert.equal(adapter.status, 'not_connected');
});

/* 8. 보안 점검 -------------------------------------------------------- */

test('E2E-15 no private marker, sheet id or real amount appears in any payload', () => {
  const bridge = linkedBridge();
  const { adapter, pushed } = chain(bridge);
  const payload = JSON.stringify({
    snapshot: pushed.snapshot,
    view: adapter.getViewModel({ includePrivate: false, metricPreviewLimit: 20 }),
    diagnostics: adapter.getDiagnostics(),
    report: compatibilityReport()
  });
  for (const marker of [
    'PRIVATE_SENTINEL', 'privateAmount', 'sheetId', 'spreadsheetId',
    'MANDALART_PRIVATE', 'BOT_TOKEN', 'RTDB', 'apiKey', 'Bearer'
  ]) {
    assert.ok(!payload.includes(marker), `payload must not contain ${marker}`);
  }
  assert.equal(AUDIENCE.PUBLIC, 'public');
});

test('E2E-16 applying twice with fresher data replaces, never accumulates', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const first = pushToOffice(adapter, linkedBridge({ blogReport: { published: 1 } }),
    { clock: () => NOW, audience: 'private' });
  const second = pushToOffice(adapter, linkedBridge({ blogReport: { published: 7 } }),
    { clock: () => NOW + HOUR, audience: 'private' });
  assert.equal(first.accepted && second.accepted, true);
  const view = adapter.getViewModel({ includePrivate: false, metricPreviewLimit: 20 });
  assert.equal(view.metrics.find(item => item.metric === 'published').value, 7);
  assert.equal(view.counts.business, 4);
  assert.equal(view.counts.duplicates, 0);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`DATA-TO-OFFICE INTEGRATION: ALL ${count} TEST GROUPS PASSED`);
