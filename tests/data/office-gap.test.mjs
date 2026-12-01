/**
 * DATA-TO-OFFICE | DATA-RC-FINAL 검증 테스트 (꼬미 담당)
 *
 * 채티 최종 지시(`TASK: DATA-RC-FINAL`, BASE 6e90d99)와 곰뎅 OFFICE-RC-FINAL(`8dc3ce1`)
 * 기준을 Data 쪽에서 고정합니다.
 *  GAP1 장애 보존: 어댑터가 받으면 원본 `error` 를 그대로 전달하고, 장애 중 마지막 정상
 *       지표의 `sourceObservedAt` 은 보존하되 전체 최신성은 최신 확정값으로 두지 않는다.
 *  GAP2 단위 기준 음수: 금액 단위(`krw`·`원`·`usd`)만 유한 음수를 받고, 건수·시간·달성률·
 *       미등록 단위의 음수는 값으로 세우지 않는다. `null`(모름)과 `0`(실측 0)은 구분한다.
 *  GAP3 집계 기간: 원본이 밝힌 집계 대상 기간만 쓰고, 관측일·조회일로 대체하지 않는다.
 *       확인 불가 시 `null`, 어댑터 호환용 `"unknown"` 표식은 집계에 넣지 않는다.
 *  BUILD 건물 ID: 공통 계약 ID 10개 확정, 3D `life` → `lifehouse`, 3D 원본 ID 는 그대로.
 *
 * 어댑터는 두 세대를 실제 사본으로 검증합니다.
 *  - `tests/fixtures/office-ref-rc/` : `8dc3ce1` (OFFICE-RC-FINAL, 현 Office)
 *  - `tests/fixtures/office-ref/`    : `3db726a` (OFFICE-INTEGRATION, 기존 호환 경로)
 * 사본은 고치지 않습니다. 합성 데이터만 사용하고, 실제 인증·전송·저장은 없습니다.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createVillageDataBridge } from '../../modules/data/village-bridge.mjs';
import { createSyntheticDataset } from '../../modules/data/validation.mjs';
import { HEADERS } from '../../modules/data/revenue.mjs';
import {
  CONTRACT_CONNECTION_STATUSES,
  OFFICE_CONNECTION_STATUSES,
  ADAPTER_LIMITS,
  REFERENCE_ADAPTER_LIMITS,
  LINK_NOTE,
  VALUE_REASON,
  PERIOD_REASON,
  UNKNOWN_PERIOD,
  classifyValue,
  classifyAmount,
  periodCoverage,
  seoulDate,
  toOfficeSnapshot,
  pushToOffice,
  officeAdapterBlockers,
  compatibilityReport,
  CONTRACT_BUILDING_IDS,
  NO_PERFORMANCE_LINK,
  toContractBuildingId
} from '../../modules/data/office-link.mjs';
import {
  createDataBridgeAdapter,
  DATA_ERROR
} from '../fixtures/office-ref-rc/modules/office/data-bridge.mjs';
import {
  createDataBridgeAdapter as createLegacyAdapter
} from '../fixtures/office-ref/modules/office/data-bridge.mjs';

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

/** kpi·learning 모듈이 오류 → 브리지 DEGRADED(계약: error). */
function degradedBridge() {
  return bridgeWith({ dataset: {} });
}

/** 모든 출처가 오류라 지표를 하나도 싣지 못하는 장애 보고(마지막 정상 지표 보존 확인용). */
function errorOnlyBridge() {
  return {
    dataStatus: () => 'DEGRADED',
    sourceStatus: () => ['blog', 'crm', 'kpi', 'revenue', 'mandalart', 'learning']
      .map(id => ({ id, status: 'error', sourceObservedAt: null })),
    businessMetrics: () => ({}),
    personalMetrics: () => ({})
  };
}

/** 수익 원장이 적자(관측 잔액 -200,000원)인 브리지. */
function deficitBridge() {
  return bridgeWith({
    connections: { revenue: 'connected' },
    revenueInput: {
      ledgerRows: ledgerRows([
        ['2027-06-01', '콘텐츠', '매출', 100000, '확정', '합성', ''],
        ['2027-06-02', '콘텐츠', '직접비', 300000, '확정', '합성', '']
      ])
    },
    revenueSourceObservedAt: at(HOUR),
    mandalartSourceObservedAt: at(HOUR),
    kpiSourceObservedAt: at(HOUR),
    learningSourceObservedAt: at(HOUR)
  });
}

/** 2027년 5월 한 달 원장(관측은 6/15). 집계 기간 확인용. */
function oneMonthRevenueBridge() {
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

/** 수익 모듈이 받는 원장 시트 형태(합성). 130행 헤더 규칙을 그대로 따릅니다. */
function ledgerRows(records) {
  const rows = new Array(130).fill(null).map(() => []);
  rows[129] = [...HEADERS];
  for (const record of records) rows.push(record);
  return rows;
}

const valueOf = (snapshot, metric) =>
  snapshot.metrics.find(item => item.metric === metric)?.value;

const FIXED_CODE = /^[A-Z][A-Z0-9_]{2,63}$/;

const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const fixture = path => new URL(path, import.meta.url);

/* RC-00. 참조 사본 고정 ------------------------------------------------ */

test('RC-00 the OFFICE-RC-FINAL reference copy is the unmodified 8dc3ce1 files', () => {
  assert.equal(
    sha256(fixture('../fixtures/office-ref-rc/contracts/shared-contract.mjs')),
    '0e23d01b36ff151b62c684e93ba8e41e3674e830fc5e99ec2e1783e765048f12');
  assert.equal(
    sha256(fixture('../fixtures/office-ref-rc/modules/office/data-bridge.mjs')),
    'bebfa09af842138846754c447184e3fc8095b2b734056f2e64cd81024492522d');
  // 기존 3db726a 사본은 손대지 않았습니다(통합 테스트가 계속 사용).
  assert.equal(
    sha256(fixture('../fixtures/office-ref/modules/office/data-bridge.mjs')),
    '4078c8103a61ee64e32fc13c35dac722d4f54c58096adf7886f72088134173f5');
});

/* RC-01. auto 전달 순서 ----------------------------------------------- */

test('RC-01 a snapshot with nothing to adapt is delivered as the faithful contract snapshot', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const pushed = pushToOffice(adapter, createVillageDataBridge({ now: NOW, authorize: () => true }), {
    clock: () => NOW,
    audience: 'private'
  });
  assert.equal(pushed.accepted, true);
  assert.equal(pushed.compatibility, 'contract');
  assert.equal(pushed.downgraded, false);
  assert.deepEqual(pushed.downgradeReasons, []);
  assert.equal(pushed.attempts, 1);
  assert.equal(pushed.snapshot.connection.status, 'not_connected');
});

test('RC-02 an unconfirmed period uses the fixed marker and is reported as a downgrade', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const pushed = pushToOffice(adapter, linkedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, true);
  assert.equal(pushed.compatibility, 'adapter');
  assert.equal(pushed.downgraded, true);
  assert.deepEqual(pushed.downgradeReasons, ['PERIOD_NOT_CONFIRMED']);
  assert.equal(pushed.attempts, 1, 'the faithful form is never tried with a null period');
  for (const metric of pushed.snapshot.metrics) assert.equal(metric.period, UNKNOWN_PERIOD);
  assert.deepEqual(periodCoverage(pushed.snapshot).periods, []);
});

/* GAP1. 연결 오류 상태 보존 ------------------------------------------- */

test('GAP1-01 a degraded bridge stays error in the contract snapshot', () => {
  const bridge = degradedBridge();
  assert.equal(bridge.dataStatus(), 'DEGRADED');

  const snapshot = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(snapshot.connection.status, 'error');
  assert.equal(snapshot.connection.contractStatus, 'error');
  assert.ok(CONTRACT_CONNECTION_STATUSES.includes('error'));
  assert.ok(!OFFICE_CONNECTION_STATUSES.includes('error'), 'the old adapter vocabulary has no error');
  assert.deepEqual(snapshot.connection.errorSources, ['kpi', 'learning']);
});

test('GAP1-02 the current adapter receives the original error state directly', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const pushed = pushToOffice(adapter, degradedBridge(), { clock: () => NOW, audience: 'private' });

  assert.equal(pushed.accepted, true);
  assert.equal(pushed.snapshot.connection.status, 'error', 'not lowered to partial');
  assert.equal(pushed.snapshot.connection.contractStatus, 'error');
  assert.ok(!pushed.downgradeReasons.includes('CONNECTION_STATUS_NOT_ACCEPTED'));
  assert.deepEqual(pushed.downgradeReasons, ['PERIOD_NOT_CONFIRMED']);
  assert.ok(!pushed.snapshot.linkNotes.some(note =>
    note.code === LINK_NOTE.CONNECTION_STATUS_TRANSLATED), 'nothing was translated');

  const view = adapter.getViewModel({ includePrivate: false });
  assert.equal(view.status, 'error');
  assert.equal(view.freshness, 'unknown', 'an error snapshot never looks fresh');
  assert.ok(view.notes.includes('CONNECTION_ERROR'));
});

test('GAP1-03 the older reference adapter still gets the compatible form', () => {
  const adapter = createLegacyAdapter({ clock: () => NOW });
  const pushed = pushToOffice(adapter, degradedBridge(), { clock: () => NOW, audience: 'private' });

  assert.equal(pushed.accepted, true);
  assert.equal(pushed.snapshot.connection.status, 'partial', 'the old adapter has no error status');
  assert.equal(pushed.snapshot.connection.contractStatus, 'error', 'the contract state is never collapsed');
  assert.ok(pushed.downgradeReasons.includes('CONNECTION_STATUS_NOT_ACCEPTED'));
  assert.ok(pushed.snapshot.linkNotes.some(note =>
    note.code === LINK_NOTE.CONNECTION_STATUS_TRANSLATED &&
    note.contractStatus === 'error' &&
    note.deliveredStatus === 'partial'));
  assert.equal(adapter.getViewModel({ includePrivate: false }).status, 'partial');
});

test('GAP1-04 during an error the last good metrics keep their observation time', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });

  const good = pushToOffice(adapter, linkedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(good.accepted, true);
  const goodView = adapter.getViewModel({ includePrivate: false, metricPreviewLimit: 20 });
  const published = goodView.metrics.find(item => item.metric === 'published');
  assert.equal(published.sourceObservedAt, at(HOUR));
  assert.equal(goodView.freshness, 'fresh');

  // 지표를 하나도 싣지 못한 장애 보고.
  const failed = pushToOffice(adapter, errorOnlyBridge(), { clock: () => NOW + HOUR, audience: 'private' });
  assert.equal(failed.accepted, true);
  assert.equal(failed.snapshot.connection.status, 'error');
  assert.deepEqual(failed.snapshot.metrics, []);

  const view = adapter.getViewModel({ includePrivate: false, metricPreviewLimit: 20 });
  assert.equal(view.status, 'error');
  assert.equal(view.counts.business, goodView.counts.business, 'the last good rows are kept');
  const kept = view.metrics.find(item => item.metric === 'published');
  assert.equal(kept.sourceObservedAt, at(HOUR), 'the observation time is not overwritten');
  assert.equal(view.freshness, 'unknown', 'kept rows are not presented as fresh');
});

test('GAP1-05 an errored source adds no row and hides none of the healthy data', () => {
  const snapshot = toOfficeSnapshot(degradedBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(snapshot.metrics.filter(item => item.sourceId === 'kpi').length, 0);
  assert.ok(snapshot.metrics.some(item => item.sourceId === 'mandalart'), 'healthy rows are kept');
  assert.ok(snapshot.linkNotes.some(note => note.code === LINK_NOTE.SOURCE_ERROR && note.sourceId === 'learning'));
});

/* GAP2. 단위 기준 음수 ------------------------------------------------ */

test('GAP2-01 a real deficit is preserved as the same negative amount', () => {
  const bridge = deficitBridge();
  assert.equal(bridge.businessMetrics().observedBalance, -200000);

  const snapshot = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const balance = valueOf(snapshot, 'observed_balance');
  assert.equal(balance, -200000);
  assert.notEqual(balance, 0);
  assert.notEqual(balance, null);
  assert.ok(!snapshot.linkNotes.some(note =>
    note.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE && note.metric === 'observed_balance'));
});

test('GAP2-02 the current adapter receives the negative money amount as it is', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const pushed = pushToOffice(adapter, deficitBridge(), { clock: () => NOW, audience: 'private' });

  assert.equal(pushed.accepted, true);
  assert.equal(valueOf(pushed.snapshot, 'observed_balance'), -200000);
  assert.ok(!pushed.downgradeReasons.includes('NEGATIVE_VALUE_NOT_ACCEPTED'));
  const view = adapter.getViewModel({ includePrivate: false, metricPreviewLimit: 20 });
  assert.equal(view.metrics.find(item => item.metric === 'observed_balance').value, -200000);
});

test('GAP2-03 the current adapter itself accepts money units and refuses the rest', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const metric = (unit, value) => ({
    interfaceVersion: '1.0.0',
    connection: { status: 'connected', checkedAt: new Date(NOW).toISOString() },
    metrics: [{
      scope: 'business',
      sourceId: 'revenue',
      sourceRecordId: 'summary',
      metric: 'observed_balance',
      period: '2027-05',
      value,
      unit,
      sourceObservedAt: new Date(NOW - HOUR).toISOString(),
      collectedAt: new Date(NOW).toISOString(),
      evidenceRef: null
    }]
  });

  for (const unit of ['krw', 'KRW', ' 원 ', 'usd']) {
    assert.equal(adapter.applySnapshot(metric(unit, -500)).accepted, true, `${unit} negative accepted`);
  }
  for (const unit of ['count', 'min', 'hour', 'sec', 'percent', '%', 'score', 'unknown', undefined]) {
    assert.equal(adapter.applySnapshot(metric(unit, -500)).code, DATA_ERROR.INVALID_METRIC_VALUE,
      `${unit} negative rejected`);
  }
  assert.equal(adapter.applySnapshot(metric('krw', null)).accepted, true, 'null is unknown, not a negative');
  assert.equal(adapter.applySnapshot(metric('count', 0)).accepted, true, 'zero is a measured value');
});

test('GAP2-04 the link never sets a non-money negative as a value', () => {
  const stub = {
    dataStatus: () => 'PARTIAL',
    sourceStatus: () => [{ id: 'blog', status: 'connected', sourceObservedAt: at(HOUR) }],
    businessMetrics: () => ({ blogPublished: -3 })
  };
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const pushed = pushToOffice(adapter, stub, { clock: () => NOW, audience: 'private' });

  assert.equal(pushed.accepted, true);
  assert.equal(valueOf(pushed.snapshot, 'published'), null);
  const note = pushed.snapshot.linkNotes.find(item =>
    item.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE && item.metric === 'published');
  assert.equal(note.reason, VALUE_REASON.NEGATIVE_NOT_MONEY_UNIT);
  assert.equal(note.observedValue, -3);
  assert.equal(note.observedKind, 'negative');
  assert.ok(!JSON.stringify(pushed.snapshot).includes('-3'));
});

test('GAP2-05 null, zero and negative stay three different facts', () => {
  assert.deepEqual(classifyValue(null), { kind: 'unknown', value: null });
  assert.deepEqual(classifyValue(0), { kind: 'zero', value: 0 });
  assert.deepEqual(classifyValue(-200000), { kind: 'negative', value: -200000 });
  assert.equal(classifyValue('12').kind, 'not_a_number');
  assert.equal(classifyValue(Number.NaN).kind, 'not_a_number');
  assert.equal(classifyAmount(-1, 'krw').accepted, true);
  assert.equal(classifyAmount(-1, 'count').accepted, false);
  assert.equal(classifyAmount(0, 'count').value, 0);
  assert.equal(classifyAmount(null, 'krw').value, null);

  const unknown = toOfficeSnapshot(
    bridgeWith({ connections: { blog: 'connected' }, blogReport: { published: null }, blogSourceObservedAt: at(HOUR) }),
    { clock: () => NOW, audience: 'private', compatibility: 'contract' });
  const zero = toOfficeSnapshot(
    bridgeWith({ connections: { blog: 'connected' }, blogReport: { published: 0 }, blogSourceObservedAt: at(HOUR) }),
    { clock: () => NOW, audience: 'private', compatibility: 'contract' });

  assert.equal(valueOf(unknown, 'published'), null);
  assert.equal(valueOf(zero, 'published'), 0);
  assert.equal(valueOf(toOfficeSnapshot(deficitBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  }), 'observed_balance'), -200000);
});

test('GAP2-06 a non-numeric amount is recorded, not silently zeroed', () => {
  const stub = {
    dataStatus: () => 'PARTIAL',
    sourceStatus: () => [{ id: 'blog', status: 'connected', sourceObservedAt: at(HOUR) }],
    businessMetrics: () => ({ blogPublished: '12' })
  };
  const snapshot = toOfficeSnapshot(stub, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(valueOf(snapshot, 'published'), null);
  assert.ok(snapshot.linkNotes.some(note =>
    note.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE &&
    note.reason === VALUE_REASON.NOT_A_NUMBER));
});

/* GAP3. 집계 기간 ----------------------------------------------------- */

test('GAP3-01 the period is the source month, not the observation date nor the check date', () => {
  // 원본: 2027년 5월 원장 / 관측: 2027-06-15 11:00 KST / 조회: 2027-06-15 12:00 KST
  const bridge = oneMonthRevenueBridge();
  const snapshot = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const balance = snapshot.metrics.find(item => item.metric === 'observed_balance');
  assert.equal(balance.period, '2027-05');
  assert.equal(balance.sourceObservedAt, at(HOUR));
  assert.equal(seoulDate(balance.sourceObservedAt), '2027-06-15');
  assert.equal(seoulDate(NOW), '2027-06-15');
  assert.notEqual(balance.period, seoulDate(balance.sourceObservedAt));
  assert.notEqual(balance.period, seoulDate(NOW));
});

test('GAP3-02 an unconfirmed period stays null and is never invented', () => {
  const bridge = bridgeWith({
    connections: { blog: 'connected' },
    blogReport: { published: 4 }
  });

  const contract = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const contractBlog = contract.metrics.find(item => item.metric === 'published');
  assert.equal(contractBlog.period, null);
  assert.equal(contractBlog.sourceObservedAt, null);
  assert.ok(contract.linkNotes.some(note =>
    note.code === LINK_NOTE.PERIOD_UNKNOWN &&
    note.metric === 'published' &&
    note.reason === PERIOD_REASON.NOT_REPORTED));

  const delivered = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  const deliveredBlog = delivered.metrics.find(item => item.metric === 'published');
  assert.equal(deliveredBlog.period, UNKNOWN_PERIOD);
  assert.notEqual(deliveredBlog.period, seoulDate(NOW), 'the check date is never used as the period');
  assert.equal(periodCoverage(delivered).confirmed, 0, 'the marker is not counted as a period');
});

test('GAP3-03 checkedAt, collectedAt, sourceObservedAt and period are four separate facts', () => {
  const checkedAtMs = NOW + 3 * DAY;
  const snapshot = toOfficeSnapshot(oneMonthRevenueBridge(), {
    clock: () => checkedAtMs,
    audience: 'private',
    compatibility: 'contract'
  });
  const balance = snapshot.metrics.find(item => item.metric === 'observed_balance');

  assert.equal(snapshot.connection.checkedAt, new Date(checkedAtMs).toISOString());
  assert.equal(balance.collectedAt, new Date(checkedAtMs).toISOString());
  assert.equal(balance.sourceObservedAt, at(HOUR));
  assert.equal(balance.period, '2027-05');
  assert.equal(new Set([balance.period, seoulDate(balance.sourceObservedAt),
    seoulDate(balance.collectedAt), seoulDate(snapshot.connection.checkedAt)]).size, 3,
    'the period differs from the observation day and the check day');
});

test('GAP3-04 the period does not drift with the query time (regression)', () => {
  const bridge = oneMonthRevenueBridge();
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const today = pushToOffice(adapter, bridge, { clock: () => NOW, audience: 'private' });
  const threeDaysLater = pushToOffice(adapter, bridge, { clock: () => NOW + 3 * DAY, audience: 'private' });

  assert.equal(today.accepted && threeDaysLater.accepted, true);
  assert.equal(threeDaysLater.result.metricCount, today.result.metricCount);
  assert.equal(adapter.getDiagnostics().duplicateCount, 0);
  assert.equal(valueOf(threeDaysLater.snapshot, 'observed_balance'),
    valueOf(today.snapshot, 'observed_balance'));
  const periods = new Set(threeDaysLater.snapshot.metrics.map(item => item.period));
  assert.ok(periods.has('2027-05'));
  assert.equal([...periods].filter(period => period !== UNKNOWN_PERIOD).length, 1);
});

test('GAP3-05 several source months are never squeezed into one period', () => {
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
  const snapshot = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(valueOf(snapshot, 'observed_balance'), 150000);
  assert.equal(valueOf(snapshot, 'observed_balance') !== null, true, 'the amount is kept');
  const balance = snapshot.metrics.find(item => item.metric === 'observed_balance');
  assert.equal(balance.period, null);
  assert.ok(snapshot.linkNotes.some(note =>
    note.code === LINK_NOTE.PERIOD_UNKNOWN &&
    note.reason === PERIOD_REASON.MULTIPLE_PERIODS));
});

/* BUILD. 건물 ID 매핑 ------------------------------------------------- */

test('BUILD-01 the building map is confirmed on the Data side, the 3D ids stay untouched', () => {
  assert.deepEqual([...CONTRACT_BUILDING_IDS], [
    'hq', 'meeting', 'poniq', 'automation', 'revenue',
    'learning', 'investment', 'cafe', 'residence', 'lifehouse'
  ]);
  assert.equal(toContractBuildingId('life'), 'lifehouse');
  assert.deepEqual([...NO_PERFORMANCE_LINK], ['cafe', 'residence']);
  const report = compatibilityReport();
  assert.equal(report.buildings.status, 'confirmed');
  assert.equal(report.buildings.sceneToContract.life, 'lifehouse');
  assert.deepEqual(report.buildings.contractIds, [...CONTRACT_BUILDING_IDS]);
  // 공통 계약 파일의 필드는 원본이라 여전히 pending 입니다(수정 금지).
  assert.equal(report.buildings.contractField, 'pending');
});

/* GAP4. 고정 오류 코드 ------------------------------------------------ */

test('GAP4-01 an adapter exception becomes a fixed code, never the raw message', () => {
  const adapter = {
    applySnapshot: () => {
      throw new Error('raw failure: spreadsheetId=1AbC-sheet');
    }
  };
  const pushed = pushToOffice(adapter, linkedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.PUSH_FAILED);
  assert.equal(pushed.stage, 'apply');
  assert.ok(pushed.snapshot, 'the prepared snapshot is handed back for diagnosis');
  assert.ok(!JSON.stringify(pushed).includes('spreadsheetId'));
  assert.ok(!JSON.stringify(pushed).includes('raw failure'));
});

test('GAP4-02 a raw bridge exception becomes a fixed code too', () => {
  const rawBridge = {
    dataStatus: () => {
      throw new Error('boom: token=abc123');
    },
    sourceStatus: () => [],
    businessMetrics: () => ({})
  };
  const pushed = pushToOffice(createDataBridgeAdapter({ clock: () => NOW }), rawBridge, {
    clock: () => NOW,
    audience: 'private'
  });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.PUSH_FAILED);
  assert.equal(pushed.stage, 'snapshot');
  assert.equal(pushed.snapshot, null);
  assert.ok(!JSON.stringify(pushed).includes('abc123'));
});

test('GAP4-03 a non-fixed code from the adapter is normalised', () => {
  const junk = {
    applySnapshot: () => ({ accepted: false, code: 'cannot read properties of undefined' })
  };
  const pushed = pushToOffice(junk, linkedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, false);
  assert.equal(pushed.code, LINK_NOTE.ADAPTER_INVALID);

  const notAnObject = { applySnapshot: () => 'ok' };
  const second = pushToOffice(notAnObject, linkedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(second.accepted, false);
  assert.equal(second.code, LINK_NOTE.ADAPTER_INVALID);
});

test('GAP4-04 known fixed codes still travel unchanged', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });

  const missing = pushToOffice(null, linkedBridge(), { clock: () => NOW });
  assert.equal(missing.code, LINK_NOTE.ADAPTER_REQUIRED);

  const invalidBridge = pushToOffice(adapter, {}, { clock: () => NOW });
  assert.equal(invalidBridge.code, LINK_NOTE.BRIDGE_INVALID);

  const disposedBridge = linkedBridge();
  disposedBridge.dispose();
  assert.equal(pushToOffice(adapter, disposedBridge, { clock: () => NOW }).code, LINK_NOTE.BRIDGE_DISPOSED);

  const badOption = pushToOffice(adapter, linkedBridge(), { clock: () => NOW, compatibility: 'mostly' });
  assert.equal(badOption.code, LINK_NOTE.INVALID_COMPATIBILITY);
  assert.throws(() => toOfficeSnapshot(linkedBridge(), { compatibility: 'mostly' }), /INVALID_COMPATIBILITY/);

  assert.equal(pushToOffice(adapter, linkedBridge(), { clock: () => NOW, audience: 'private' }).accepted, true);
  adapter.dispose();
  const disposedAdapter = pushToOffice(adapter, linkedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(disposedAdapter.code, LINK_NOTE.ADAPTER_DISPOSED);
});

test('GAP4-05 every code pushToOffice returns is a fixed code', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const legacy = createLegacyAdapter({ clock: () => NOW });
  const throwing = { applySnapshot: () => { throw new Error('lowercase raw message'); } };
  const junk = { applySnapshot: () => ({ accepted: false, code: 'not a code' }) };
  const disposedBridge = linkedBridge();
  disposedBridge.dispose();

  const outcomes = [
    pushToOffice(adapter, linkedBridge(), { clock: () => NOW, audience: 'private' }),
    pushToOffice(legacy, degradedBridge(), { clock: () => NOW, audience: 'private' }),
    pushToOffice(adapter, deficitBridge(), { clock: () => NOW, audience: 'private' }),
    pushToOffice(throwing, linkedBridge(), { clock: () => NOW }),
    pushToOffice(junk, linkedBridge(), { clock: () => NOW }),
    pushToOffice(null, linkedBridge(), { clock: () => NOW }),
    pushToOffice(adapter, {}, { clock: () => NOW }),
    pushToOffice(adapter, disposedBridge, { clock: () => NOW })
  ];

  for (const outcome of outcomes) {
    if (outcome.code === null) continue;
    assert.match(outcome.code, FIXED_CODE, `unfixed code: ${outcome.code}`);
    assert.ok(!outcome.code.includes(' '));
  }
  assert.ok(outcomes.slice(3).every(outcome => FIXED_CODE.test(outcome.code)));
});

/* GAP 요약 ------------------------------------------------------------ */

test('GAPX-01 the compatibility report states all four gaps and their bottlenecks', () => {
  const report = compatibilityReport();
  for (const id of ['GAP1', 'GAP2', 'GAP3', 'GAP4']) {
    assert.equal(report.gaps[id].data, 'fixed', `${id} must be marked fixed on the Data side`);
    assert.equal(typeof report.gaps[id].title, 'string');
    assert.equal(typeof report.gaps[id].evidence, 'string');
  }
  assert.match(report.gaps.GAP1.bottleneck, /3db726a/);
  assert.match(report.gaps.GAP2.bottleneck, /3db726a/);
  assert.match(report.gaps.GAP3.bottleneck, /adapter/);
  assert.equal(report.gaps.GAP4.bottleneck, null);
  assert.deepEqual(report.connection.contractStatuses, [...CONTRACT_CONNECTION_STATUSES]);
  assert.deepEqual(report.connection.officeAccepts, [...OFFICE_CONNECTION_STATUSES]);
  assert.deepEqual(report.connection.currentOfficeAccepts, [...CONTRACT_CONNECTION_STATUSES]);
  assert.equal(report.adapterLimits.acceptsNegativeValue, 'money');
  assert.equal(report.adapterLimits.acceptsErrorStatus, true);
  assert.equal(report.period.includes('never the observation date'), true);
});

test('GAPX-02 the adapter blocker preflight matches each adapter generation', () => {
  const faithful = toOfficeSnapshot(degradedBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const legacyBlockers = officeAdapterBlockers(faithful, REFERENCE_ADAPTER_LIMITS);
  assert.ok(legacyBlockers.some(item => item.code === 'CONNECTION_STATUS_NOT_ACCEPTED'));
  assert.ok(legacyBlockers.some(item => item.code === 'PERIOD_NOT_CONFIRMED'));

  const currentBlockers = officeAdapterBlockers(faithful, ADAPTER_LIMITS);
  assert.ok(!currentBlockers.some(item => item.code === 'CONNECTION_STATUS_NOT_ACCEPTED'),
    'the current adapter accepts error');
  assert.ok(currentBlockers.some(item => item.code === 'PERIOD_NOT_CONFIRMED'));

  const legacy = createLegacyAdapter({ clock: () => NOW });
  assert.equal(legacy.applySnapshot(faithful).accepted, false, 'preflight is not guessing');
  assert.equal(createDataBridgeAdapter({ clock: () => NOW }).applySnapshot(faithful).accepted, false,
    'the period is still required by the current adapter');

  const deficit = toOfficeSnapshot(deficitBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.ok(officeAdapterBlockers(deficit, REFERENCE_ADAPTER_LIMITS)
    .some(item => item.code === 'NEGATIVE_VALUE_NOT_ACCEPTED'));
  assert.ok(!officeAdapterBlockers(deficit, ADAPTER_LIMITS)
    .some(item => item.code === 'NEGATIVE_VALUE_NOT_ACCEPTED'));
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`DATA-RC-FINAL GAP: ALL ${count} TEST GROUPS PASSED`);
