/**
 * DATA-TO-OFFICE | 연결 계층 단위 테스트 (꼬미 담당)
 *
 * 검증 대상: modules/data/office-link.mjs
 * 합성 데이터만 사용합니다. 실제 인증·전송·저장은 없습니다.
 */
import assert from 'node:assert/strict';
import {
  createVillageDataBridge,
  AUDIENCE,
  PENDING_EVENT_TYPES
} from '../../modules/data/village-bridge.mjs';
import { createSyntheticDataset } from '../../modules/data/validation.mjs';
import { HEADERS } from '../../modules/data/revenue.mjs';
import {
  OFFICE_INTERFACE_VERSION,
  OFFICE_CONNECTION_STATUSES,
  CONTRACT_CONNECTION_STATUSES,
  OFFICE_METRIC_MAP,
  CONNECTION_STATUS_MAP,
  LINK_NOTE,
  UNKNOWN_PERIOD,
  seoulDate,
  toOfficeSnapshot,
  pushToOffice,
  compatibilityReport
} from '../../modules/data/office-link.mjs';

const NOW = Date.UTC(2027, 5, 15, 3, 0, 0); // 2027-06-15 12:00 KST
const HOUR = 3600000;
const DAY = 24 * HOUR;
const at = offset => new Date(NOW - offset).toISOString();

let count = 0;
const queued = [];
function test(name, fn) {
  queued.push([name, fn]);
}

function bridgeWith(overrides = {}) {
  return createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    authorize: () => true,
    ...overrides
  });
}

/** 모든 출처가 최신인 브리지(수익 원장 제외 → partial). */
function linkedBridge(overrides = {}) {
  return bridgeWith({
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

/** 수익 모듈이 받는 원장 시트 형태(합성). 130행 헤더 규칙을 그대로 따릅니다. */
function ledgerRows(records) {
  const rows = new Array(130).fill(null).map(() => []);
  rows[129] = [...HEADERS];
  for (const record of records) rows.push(record);
  return rows;
}

const IDENTITY_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;
const METRIC_KEYS = [
  'scope', 'sourceId', 'sourceRecordId', 'metric', 'period',
  'value', 'unit', 'sourceObservedAt', 'collectedAt', 'evidenceRef'
];

/* 1. 스냅샷 형식 ------------------------------------------------------- */

test('LINK-01 snapshot uses the Office interface shape', () => {
  const snapshot = toOfficeSnapshot(linkedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(snapshot.interfaceVersion, OFFICE_INTERFACE_VERSION);
  assert.match(snapshot.interfaceVersion, /^1\./);
  assert.ok(OFFICE_CONNECTION_STATUSES.includes(snapshot.connection.status));
  assert.ok(CONTRACT_CONNECTION_STATUSES.includes(snapshot.connection.contractStatus));
  assert.equal(snapshot.connection.checkedAt, '2027-06-15T03:00:00.000Z');
  assert.ok(Array.isArray(snapshot.metrics));
  assert.ok(snapshot.metrics.length > 0);
  for (const metric of snapshot.metrics) {
    assert.deepEqual(Object.keys(metric).sort(), [...METRIC_KEYS].sort());
  }
});

test('LINK-02 every metric matches the fixed map and a valid identity', () => {
  const snapshot = toOfficeSnapshot(linkedBridge(), { clock: () => NOW, audience: 'private' });
  const seen = new Set();
  for (const metric of snapshot.metrics) {
    const mapped = OFFICE_METRIC_MAP.find(entry =>
      entry.scope === metric.scope &&
      entry.sourceId === metric.sourceId &&
      entry.metric === metric.metric);
    assert.ok(mapped, `unmapped metric ${metric.sourceId}/${metric.metric}`);
    assert.equal(metric.unit, mapped.unit);
    for (const field of ['sourceId', 'sourceRecordId', 'metric', 'period']) {
      assert.match(metric[field], IDENTITY_PATTERN, `${field} must be a valid identity`);
    }
    assert.equal(metric.period, '2027-06-15');
    const key = [metric.sourceId, metric.sourceRecordId, metric.metric, metric.period].join('|');
    assert.ok(!seen.has(key), `duplicate identity in one snapshot: ${key}`);
    seen.add(key);
  }
});

test('LINK-03 values come from the bridge without recalculation', () => {
  const bridge = linkedBridge();
  const metrics = bridge.businessMetrics();
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  const value = (sourceId, metric) =>
    snapshot.metrics.find(item => item.sourceId === sourceId && item.metric === metric)?.value;

  assert.equal(value('blog', 'published'), metrics.blogPublished);
  assert.equal(value('blog', 'published'), 12);
  assert.equal(value('crm', 'channel_count'), metrics.crmChannels);
  assert.equal(value('crm', 'channel_count'), 3);
  assert.equal(value('kpi', 'tasks_done'), metrics.tasksDone);
});

test('LINK-04 a real zero stays zero, never null', () => {
  const bridge = linkedBridge({ blogReport: { published: 0 } });
  assert.equal(bridge.businessMetrics().blogPublished, 0);
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  const published = snapshot.metrics.find(item => item.sourceId === 'blog');
  assert.equal(published.value, 0);
  assert.notEqual(published.value, null);
});

test('LINK-05 an unknown value stays null, never zero', () => {
  const bridge = linkedBridge({ blogReport: { published: null } });
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  const published = snapshot.metrics.find(item => item.sourceId === 'blog');
  assert.equal(published.value, null);
  assert.equal(snapshot.linkNotes.length, 0);
});

/* 2. 연결 상태와 미연결 전달 ------------------------------------------- */

test('LINK-06 an unconnected source produces no metric row', () => {
  const bridge = linkedBridge();
  assert.equal(bridge.sourceStatus().find(source => source.id === 'revenue').status, 'not_connected');
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  assert.equal(snapshot.metrics.find(item => item.sourceId === 'revenue'), undefined);
  assert.equal(snapshot.connection.status, 'partial');
});

test('LINK-07 nothing connected is delivered as not_connected with no rows', () => {
  const bridge = createVillageDataBridge({ now: NOW, authorize: () => true });
  assert.equal(bridge.dataStatus(), 'NOT_CONNECTED');
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  assert.equal(snapshot.connection.status, 'not_connected');
  assert.deepEqual(snapshot.metrics, []);
});

test('LINK-08 bridge DEGRADED becomes partial because the adapter rejects error', () => {
  const bridge = bridgeWith({ dataset: {} }); // kpi·learning 모듈 오류 → DEGRADED
  assert.equal(bridge.dataStatus(), 'DEGRADED');
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  assert.equal(snapshot.connection.status, 'partial');
  // 어댑터용 값은 partial 이어도 계약 정본 상태는 error 로 남습니다(GAP1).
  assert.equal(snapshot.connection.contractStatus, 'error');
  assert.equal(snapshot.connection.compatibility, 'adapter');
  assert.ok(OFFICE_CONNECTION_STATUSES.includes(snapshot.connection.status));
  assert.ok(!OFFICE_CONNECTION_STATUSES.includes('error'));
  assert.equal(CONNECTION_STATUS_MAP.DEGRADED, 'partial');
});

/* 3. 인증·공개 경계 ---------------------------------------------------- */

test('LINK-09 without authorization values stay null and the reason is recorded', () => {
  const bridge = createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    connections: { blog: 'connected' },
    blogReport: { published: 999 },
    blogSourceObservedAt: at(HOUR)
  });
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  for (const metric of snapshot.metrics) assert.equal(metric.value, null);
  assert.ok(snapshot.linkNotes.some(note => note.code === LINK_NOTE.AUTH_REQUIRED));
  assert.ok(!JSON.stringify(snapshot).includes('999'));
});

test('LINK-10 the public audience never carries values or personal metrics', () => {
  const bridge = linkedBridge();
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW });
  const text = JSON.stringify(snapshot);
  assert.ok(!text.includes('"personal"'));
  assert.ok(!text.includes('12'), 'blog published value must not reach the public snapshot');
  assert.ok(!text.includes('"count": 3'));
  for (const metric of snapshot.metrics) {
    assert.equal(metric.scope, 'business');
    assert.equal(metric.value, null);
    assert.equal(metric.sourceObservedAt, null, 'no observation timestamp on the public path');
  }
  assert.ok(snapshot.metrics.length > 0, 'connection metadata may be public, values may not');
});

test('LINK-11 personal metrics appear only on the private audience', () => {
  const bridge = linkedBridge();
  const priv = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  const personal = priv.metrics.filter(metric => metric.scope === 'personal');
  assert.ok(personal.length > 0);
  for (const metric of personal) {
    assert.equal(metric.sourceObservedAt, at(HOUR));
  }
  const pub = toOfficeSnapshot(bridge, { clock: () => NOW });
  assert.equal(pub.metrics.filter(metric => metric.scope === 'personal').length, 0);
});

/* 4. 값 변환 한계 ------------------------------------------------------ */

test('LINK-12 negative money is not invented into 0 or dropped silently', () => {
  const bridge = bridgeWith({
    connections: { revenue: 'connected' },
    revenueInput: {
      ledgerRows: ledgerRows([
        ['2027-06-01', '콘텐츠', '매출', 100000, '확정', '합성', ''],
        ['2027-06-02', '콘텐츠', '직접비', 300000, '확정', '합성', '']
      ])
    },
    revenueSourceObservedAt: at(HOUR)
  });
  assert.equal(bridge.sourceStatus().find(source => source.id === 'revenue').status, 'connected');
  assert.equal(bridge.businessMetrics().observedBalance, -200000);

  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  const balance = snapshot.metrics.find(item => item.metric === 'observed_balance');
  assert.ok(balance, 'the revenue source is connected so the row exists');
  assert.equal(balance.value, null, 'the Office adapter has no negative value');
  assert.ok(snapshot.linkNotes.some(note =>
    note.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE && note.metric === 'observed_balance'));
  assert.ok(!JSON.stringify(snapshot).includes('-200000'));

  // 계약 모드에서는 실제 음수를 그대로 보냅니다(GAP2).
  const faithful = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(faithful.metrics.find(item => item.metric === 'observed_balance').value, -200000);
});

/* 5. 수명주기와 계약 --------------------------------------------------- */

test('LINK-13 a disposed bridge is refused, not reported as connected', () => {
  const bridge = linkedBridge();
  bridge.dispose();
  assert.throws(() => toOfficeSnapshot(bridge, { clock: () => NOW }), /DATA_BRIDGE_DISPOSED/);
  const pushed = pushToOffice({ applySnapshot: () => ({ accepted: true }) }, bridge, { clock: () => NOW });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.BRIDGE_DISPOSED);
  assert.equal(pushed.snapshot, null);
});

test('LINK-14 a non-bridge input is refused with a fixed code', () => {
  assert.throws(() => toOfficeSnapshot({}, { clock: () => NOW }), /DATA_BRIDGE_INVALID/);
  assert.throws(() => toOfficeSnapshot(null), /DATA_BRIDGE_INVALID/);
  const pushed = pushToOffice({ applySnapshot: () => ({ accepted: true }) }, {}, { clock: () => NOW });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.BRIDGE_INVALID);
});

test('LINK-15 an adapter is required before pushing', () => {
  const pushed = pushToOffice(null, linkedBridge(), { clock: () => NOW });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.ADAPTER_REQUIRED);
});

test('LINK-16 the compatibility report states only settled facts', () => {
  const report = compatibilityReport();
  assert.equal(report.interfaceVersion, OFFICE_INTERFACE_VERSION);
  assert.equal(report.contractVersion, '1.0.0');
  assert.equal(report.timeZone, 'Asia/Seoul');
  assert.equal(report.buildingMapping, 'pending');
  assert.equal(report.privateTransport, 'pending');
  assert.deepEqual(report.connection.officeAccepts, [...OFFICE_CONNECTION_STATUSES]);
  assert.match(report.connection.gap, /error/);
  assert.equal(report.events['source.checked'], 'reserved (inactive)');
  assert.equal(report.events.adapterRegistersEvents, false);
  assert.equal(report.metrics.length, OFFICE_METRIC_MAP.length);
});

test('LINK-17 reserved office events stay declared as pending, none activated', () => {
  const bridge = linkedBridge();
  const map = bridge.contractEventTypes();
  const sourceChecked = map.find(item => item.localType === 'source.checked');
  assert.equal(sourceChecked.contractType, 'source.checked');
  assert.equal(sourceChecked.activation, 'reserved');
  assert.ok(PENDING_EVENT_TYPES.includes('briefing.ready'));
  assert.deepEqual(bridge.pendingEventTypes(), [...PENDING_EVENT_TYPES]);
  assert.equal(bridge.listenerCount(), 0, 'the link layer registers no listener');
});

test('LINK-18 building ids are not invented anywhere in the snapshot', () => {
  const bridge = linkedBridge();
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  for (const metric of snapshot.metrics) {
    assert.equal(metric.buildingId, undefined);
  }
  const text = JSON.stringify(snapshot);
  for (const buildingId of ['"hq"', '"meeting"', '"lifehouse"']) {
    assert.ok(!text.includes(buildingId));
  }
  assert.equal(bridge.contractView().buildingMappingStatus, 'pending');
});

test('LINK-19 the link neither mutates the bridge nor leaks diagnostics into the payload', () => {
  const bridge = linkedBridge();
  const before = JSON.stringify(bridge.snapshot({ audience: AUDIENCE.PRIVATE }));
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  const after = JSON.stringify(bridge.snapshot({ audience: AUDIENCE.PRIVATE }));
  assert.equal(after, before);
  assert.ok(!('linkNotes' in JSON.parse(JSON.stringify(snapshot))));
});

test('LINK-20 the period is the Seoul date of the observation, not of the check', () => {
  assert.equal(seoulDate(Date.UTC(2027, 5, 15, 3, 0, 0)), '2027-06-15');
  assert.equal(seoulDate(Date.UTC(2027, 5, 15, 14, 59, 0)), '2027-06-15');
  assert.equal(seoulDate(Date.UTC(2027, 5, 15, 15, 1, 0)), '2027-06-16');
  assert.equal(seoulDate('not-a-date'), null);

  // 검사 시각이 이틀 뒤여도 기간은 관측 시점(6/15)에 머뭅니다(GAP3).
  const checkedLater = Date.UTC(2027, 5, 17, 3, 0, 0);
  const snapshot = toOfficeSnapshot(linkedBridge(), {
    clock: () => checkedLater,
    audience: 'private'
  });
  assert.equal(snapshot.connection.checkedAt, '2027-06-17T03:00:00.000Z');
  for (const metric of snapshot.metrics) {
    assert.equal(metric.period, '2027-06-15');
    assert.equal(metric.sourceObservedAt, at(HOUR));
    assert.equal(metric.collectedAt, '2027-06-17T03:00:00.000Z');
  }

  // 관측 시각이 없으면 기간을 만들지 않습니다. 어댑터 모드에서는 고정 표식만 씁니다.
  const noObservation = bridgeWith({
    connections: { blog: 'connected' },
    blogReport: { published: 4 }
  });
  const unconfirmed = toOfficeSnapshot(noObservation, { clock: () => NOW, audience: 'private' });
  const blog = unconfirmed.metrics.find(item => item.sourceId === 'blog');
  assert.equal(blog.period, UNKNOWN_PERIOD);
  assert.notEqual(blog.period, seoulDate(NOW));
  assert.ok(unconfirmed.linkNotes.some(note =>
    note.code === LINK_NOTE.PERIOD_UNKNOWN && note.sourceId === 'blog'));
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`OFFICE-LINK: ALL ${count} TEST GROUPS PASSED`);
