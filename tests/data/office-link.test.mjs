/**
 * DATA-TO-OFFICE | 연결 계층 단위 테스트 (꼬미 담당)
 *
 * 검증 대상: modules/data/office-link.mjs
 * 합성 데이터만 사용합니다. 실제 인증·전송·저장은 없습니다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
  MONEY_UNITS,
  BUILDING_ID_MAP,
  SCENE_BUILDING_IDS,
  CONTRACT_BUILDING_IDS,
  NO_PERFORMANCE_LINK,
  toContractBuildingId,
  toSceneBuildingId,
  buildingPerformanceLink,
  classifyAmount,
  isMoneyUnit,
  periodCoverage,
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

/** 2027년 5월 한 달 원장(관측은 6/15). */
function oneMonthRevenue() {
  return bridgeWith({
    connections: { revenue: 'connected' },
    revenueInput: {
      ledgerRows: ledgerRows([
        ['2027-05-10', '콘텐츠', '매출', 120000, '확정', '합성', ''],
        ['2027-05-12', '콘텐츠', '직접비', 20000, '확정', '합성', '']
      ])
    },
    revenueSourceObservedAt: at(HOUR),
    mandalartSourceObservedAt: at(HOUR),
    kpiSourceObservedAt: at(HOUR),
    learningSourceObservedAt: at(HOUR)
  });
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
  // 최신성은 Office 가 sourceObservedAt 으로 계산합니다. 연결 계층은 만들지 않습니다.
  assert.equal(snapshot.connection.freshness, undefined);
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
    // 기본(adapter) 형태에서 기간을 모르면 고정 표식만 씁니다. 날짜를 만들지 않습니다.
    assert.equal(metric.period, UNKNOWN_PERIOD);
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
  assert.ok(!snapshot.linkNotes.some(note =>
    note.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE && note.metric === 'published'));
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

test('LINK-08 bridge DEGRADED stays error in the contract and is described in the legacy form', () => {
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

  const faithful = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(faithful.connection.status, 'error');
  assert.equal(faithful.connection.compatibility, 'contract');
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

test('LINK-12 negative money is kept as the amount, never invented into 0', () => {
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
  assert.equal(balance.value, null, 'the legacy form has no negative value');
  assert.ok(snapshot.linkNotes.some(note =>
    note.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE &&
    note.metric === 'observed_balance' &&
    note.reason === 'ADAPTER_VALUE_RANGE'));
  assert.ok(!JSON.stringify(snapshot).includes('-200000'));

  // 계약 모드에서는 실제 음수를 그대로 보냅니다(GAP2).
  const faithful = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(faithful.metrics.find(item => item.metric === 'observed_balance').value, -200000);
});

test('LINK-13 a negative outside a money unit is never set as a value', () => {
  const stub = {
    dataStatus: () => 'PARTIAL',
    sourceStatus: () => [{ id: 'blog', status: 'connected', sourceObservedAt: at(HOUR) }],
    businessMetrics: () => ({ blogPublished: -3 })
  };
  const snapshot = toOfficeSnapshot(stub, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const blog = snapshot.metrics.find(item => item.metric === 'published');
  assert.equal(blog.value, null, 'count unit never carries a negative value');
  const note = snapshot.linkNotes.find(item =>
    item.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE && item.metric === 'published');
  assert.equal(note.reason, 'NEGATIVE_NOT_MONEY_UNIT');
  assert.equal(note.observedValue, -3);
  assert.equal(note.observedKind, 'negative');
  assert.ok(!JSON.stringify(snapshot).includes('-3'));
});

test('LINK-14 the money unit allowlist is unit-based, never name-based', () => {
  assert.deepEqual([...MONEY_UNITS], ['krw', '원', 'usd']);
  for (const unit of ['krw', 'KRW', ' 원 ', 'Usd']) {
    assert.equal(isMoneyUnit(unit), true, `${unit} is a money unit`);
    assert.equal(classifyAmount(-500, unit).accepted, true);
    assert.equal(classifyAmount(-500, unit).value, -500);
  }
  for (const unit of ['count', 'min', 'hour', 'sec', 'percent', '%', 'score', 'minute', 'unknown', undefined, null, '']) {
    assert.equal(isMoneyUnit(unit), false, `${unit} is not a money unit`);
    const result = classifyAmount(-500, unit);
    assert.equal(result.accepted, false, `${unit} must reject a negative`);
    assert.equal(result.reason, 'NEGATIVE_NOT_MONEY_UNIT');
    assert.equal(result.value, -500, 'the observed amount stays available to the diagnostic');
  }
  // null(모름)·0(실측 0)·양수는 단위와 상관없이 그대로입니다.
  for (const unit of ['count', 'krw']) {
    assert.deepEqual(
      { kind: classifyAmount(null, unit).kind, value: classifyAmount(null, unit).value },
      { kind: 'unknown', value: null });
    assert.deepEqual(
      { kind: classifyAmount(0, unit).kind, value: classifyAmount(0, unit).value },
      { kind: 'zero', value: 0 });
    assert.deepEqual(
      { kind: classifyAmount(7, unit).kind, value: classifyAmount(7, unit).value },
      { kind: 'positive', value: 7 });
  }
});

/* 5. 수명주기와 계약 --------------------------------------------------- */

test('LINK-15 a disposed bridge is refused, not reported as connected', () => {
  const bridge = linkedBridge();
  bridge.dispose();
  assert.throws(() => toOfficeSnapshot(bridge, { clock: () => NOW }), /DATA_BRIDGE_DISPOSED/);
  const pushed = pushToOffice({ applySnapshot: () => ({ accepted: true }) }, bridge, { clock: () => NOW });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.BRIDGE_DISPOSED);
  assert.equal(pushed.snapshot, null);
});

test('LINK-16 a non-bridge input is refused with a fixed code', () => {
  assert.throws(() => toOfficeSnapshot({}, { clock: () => NOW }), /DATA_BRIDGE_INVALID/);
  assert.throws(() => toOfficeSnapshot(null), /DATA_BRIDGE_INVALID/);
  const pushed = pushToOffice({ applySnapshot: () => ({ accepted: true }) }, {}, { clock: () => NOW });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.BRIDGE_INVALID);
});

test('LINK-17 an adapter is required before pushing', () => {
  const pushed = pushToOffice(null, linkedBridge(), { clock: () => NOW });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.ADAPTER_REQUIRED);
});

test('LINK-18 the compatibility report states only settled facts', () => {
  const report = compatibilityReport();
  assert.equal(report.interfaceVersion, OFFICE_INTERFACE_VERSION);
  assert.equal(report.contractVersion, '1.0.0');
  assert.equal(report.timeZone, 'Asia/Seoul');
  assert.equal(report.buildingMapping, 'pending', 'the shared contract field is still pending (not ours to edit)');
  assert.equal(report.privateTransport, 'pending');
  assert.deepEqual(report.connection.officeAccepts, [...OFFICE_CONNECTION_STATUSES]);
  assert.deepEqual(report.connection.currentOfficeAccepts, [...CONTRACT_CONNECTION_STATUSES]);
  assert.match(report.connection.gap, /error/);
  assert.equal(report.events['source.checked'], 'reserved (inactive)');
  assert.equal(report.events.adapterRegistersEvents, false);
  assert.equal(report.metrics.length, OFFICE_METRIC_MAP.length);
  assert.deepEqual(report.moneyUnits, [...MONEY_UNITS]);
  assert.equal(report.adapterProfiles.current.commit, '8dc3ce1');
  assert.equal(report.adapterProfiles.reference.commit, '3db726a');
  assert.equal(report.adapterLimits.acceptsErrorStatus, true);
});

test('LINK-19 reserved office events stay declared as pending, none activated', () => {
  const bridge = linkedBridge();
  const map = bridge.contractEventTypes();
  const sourceChecked = map.find(item => item.localType === 'source.checked');
  assert.equal(sourceChecked.contractType, 'source.checked');
  assert.equal(sourceChecked.activation, 'reserved');
  assert.ok(PENDING_EVENT_TYPES.includes('briefing.ready'));
  assert.deepEqual(bridge.pendingEventTypes(), [...PENDING_EVENT_TYPES]);
  assert.equal(bridge.listenerCount(), 0, 'the link layer registers no listener');
});

test('LINK-20 building ids are not invented anywhere in the snapshot', () => {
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

test('LINK-21 the link neither mutates the bridge nor leaks diagnostics into the payload', () => {
  const bridge = linkedBridge();
  const before = JSON.stringify(bridge.snapshot({ audience: AUDIENCE.PRIVATE }));
  const snapshot = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  const after = JSON.stringify(bridge.snapshot({ audience: AUDIENCE.PRIVATE }));
  assert.equal(after, before);
  assert.ok(!('linkNotes' in JSON.parse(JSON.stringify(snapshot))));
});

/* 6. 집계 기간 (DATA-RC-FINAL GAP3) ------------------------------------ */

test('LINK-22 the period is the source aggregation month, not the observation or the check time', () => {
  const bridge = oneMonthRevenue();
  const snapshot = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const balance = snapshot.metrics.find(item => item.metric === 'observed_balance');

  assert.equal(balance.period, '2027-05', 'the ledger month the balance sums');
  assert.equal(balance.sourceObservedAt, at(HOUR), 'observed on 2027-06-15');
  assert.equal(balance.collectedAt, new Date(NOW).toISOString(), 'fetched at the check time');
  assert.notEqual(balance.period, seoulDate(balance.sourceObservedAt));
  assert.notEqual(balance.period, seoulDate(NOW));

  // 조회 시각이 사흘 뒤여도 기간은 원본 집계 기간에 머뭅니다.
  const later = toOfficeSnapshot(bridge, {
    clock: () => NOW + 3 * DAY,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(later.metrics.find(item => item.metric === 'observed_balance').period, '2027-05');
});

test('LINK-23 an unconfirmed period stays null and the adapter marker never counts as a period', () => {
  const bridge = linkedBridge();
  const contract = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  for (const metric of contract.metrics) {
    assert.equal(metric.period, null, 'a count has no aggregation period in the source');
  }
  assert.ok(contract.linkNotes.some(note =>
    note.code === LINK_NOTE.PERIOD_UNKNOWN && note.reason === 'SOURCE_PERIOD_NOT_REPORTED'));

  const delivered = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  for (const metric of delivered.metrics) {
    assert.equal(metric.period, UNKNOWN_PERIOD);
  }
  const coverage = periodCoverage(delivered);
  assert.equal(coverage.confirmed, 0);
  assert.equal(coverage.unknown, delivered.metrics.length);
  assert.deepEqual(coverage.periods, [], 'the "unknown" marker is not an aggregation period');

  const confirmed = periodCoverage(contract);
  assert.deepEqual(confirmed.periods, []);
});

test('LINK-24 a source that reports its own period is used as it is', () => {
  const stub = {
    dataStatus: () => 'PARTIAL',
    sourceStatus: () => [{
      id: 'blog',
      status: 'connected',
      sourceObservedAt: at(HOUR),
      aggregationPeriod: '2026-11'
    }],
    businessMetrics: () => ({ blogPublished: 4 })
  };
  const snapshot = toOfficeSnapshot(stub, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(snapshot.metrics.find(item => item.metric === 'published').period, '2026-11');
  assert.deepEqual(periodCoverage(snapshot).periods, ['2026-11']);
});

test('LINK-25 several months summed into one value never become a single period', () => {
  const bridge = bridgeWith({
    connections: { revenue: 'connected' },
    revenueInput: {
      ledgerRows: ledgerRows([
        ['2027-04-10', '콘텐츠', '매출', 100000, '확정', '합성', ''],
        ['2027-05-10', '콘텐츠', '매출', 50000, '확정', '합성', '']
      ])
    },
    revenueSourceObservedAt: at(HOUR)
  });
  assert.equal(bridge.businessMetrics().observedBalance, 150000);
  const snapshot = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const balance = snapshot.metrics.find(item => item.metric === 'observed_balance');
  assert.equal(balance.period, null, 'two months cannot be one period identity');
  assert.ok(snapshot.linkNotes.some(note =>
    note.code === LINK_NOTE.PERIOD_UNKNOWN &&
    note.metric === 'observed_balance' &&
    note.reason === 'MULTIPLE_SOURCE_PERIODS'));
});

/* 7. 건물 ID 매핑 (DATA-RC-FINAL) -------------------------------------- */

test('LINK-26 the fixed building ids are the shared contract ids', () => {
  assert.deepEqual([...CONTRACT_BUILDING_IDS], [
    'hq', 'meeting', 'poniq', 'automation', 'revenue',
    'learning', 'investment', 'cafe', 'residence', 'lifehouse'
  ]);
  for (const contractId of CONTRACT_BUILDING_IDS) {
    const sceneId = toSceneBuildingId(contractId);
    assert.ok(sceneId, `${contractId} must have a 3D id`);
    assert.equal(toContractBuildingId(sceneId), contractId);
  }
  assert.equal(toContractBuildingId('life'), 'lifehouse');
  assert.equal(toSceneBuildingId('lifehouse'), 'life');
  assert.equal(toContractBuildingId('lifehouse'), 'lifehouse', 'a contract id passes through unchanged');
  assert.equal(toContractBuildingId('attic'), null, 'unknown ids are never invented');
  assert.equal(buildingPerformanceLink('cafe'), 'NO_PERFORMANCE_LINK');
  assert.equal(buildingPerformanceLink('residence'), 'NO_PERFORMANCE_LINK');
  assert.equal(buildingPerformanceLink('revenue'), 'linked');
  assert.equal(buildingPerformanceLink('attic'), null);
  assert.deepEqual([...NO_PERFORMANCE_LINK], ['cafe', 'residence']);
});

test('LINK-27 the untouched 3D file maps onto the contract ids (life → lifehouse)', () => {
  const html = fs.readFileSync(new URL('../../village.html', import.meta.url), 'utf8');
  const start = html.indexOf('const BUILDINGS = [');
  const end = html.indexOf('const buildingById');
  assert.ok(start > 0 && end > start, 'village.html keeps its BUILDINGS list');
  const block = html.slice(start, end);
  const ids = [...block.matchAll(/\n\s+id: '([a-z]+)', name:/g)].map(match => match[1]);

  assert.deepEqual(ids, ['hq', 'meeting', 'poniq', 'automation', 'revenue',
    'learning', 'investment', 'cafe', 'residence', 'life'], 'the 3D ids are unchanged');
  assert.deepEqual([...SCENE_BUILDING_IDS], ids);
  assert.deepEqual(ids.map(toContractBuildingId), [...CONTRACT_BUILDING_IDS]);
  assert.equal(BUILDING_ID_MAP.life, 'lifehouse');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`OFFICE-LINK: ALL ${count} TEST GROUPS PASSED`);
