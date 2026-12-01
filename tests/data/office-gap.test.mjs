/**
 * DATA-TO-OFFICE | GAP1~4 검증 테스트 (꼬미 담당)
 *
 * 채티 검수에서 확정된 4개 GAP 의 Data 측 수정을 고정합니다.
 *  GAP1 브리지/출처의 오류 상태(`error`/`DEGRADED`)를 `partial` 로 축소하지 않고 보존
 *  GAP2 금액 지표의 실제 음수를 0·null 로 덮지 않고 보존 (null·0·음수 엄격 구분)
 *  GAP3 집계 기간(`period`)과 조회 시각(`checkedAt`·`collectedAt`) 분리, 미확인 기간은 null
 *  GAP4 `pushToOffice` 실패 시 원시 예외 메시지 대신 고정 코드만 반환
 *
 * 곰뎅 어댑터(참조 사본 3db726a)가 `error` 상태·음수 값을 거부하는 동작은
 * **어댑터 측 병목**으로 여기서 실제로 재현해 기록합니다. 사본은 고치지 않습니다.
 * 합성 데이터만 사용하고, 실제 인증·전송·저장은 없습니다.
 */
import assert from 'node:assert/strict';
import { createVillageDataBridge } from '../../modules/data/village-bridge.mjs';
import { createSyntheticDataset } from '../../modules/data/validation.mjs';
import { HEADERS } from '../../modules/data/revenue.mjs';
import {
  CONTRACT_CONNECTION_STATUSES,
  OFFICE_CONNECTION_STATUSES,
  LINK_NOTE,
  UNKNOWN_PERIOD,
  classifyValue,
  aggregationPeriod,
  seoulDate,
  toOfficeSnapshot,
  pushToOffice,
  officeAdapterBlockers,
  compatibilityReport
} from '../../modules/data/office-link.mjs';
import {
  createDataBridgeAdapter,
  DATA_ERROR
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

/* GAP0. 자동 전달은 계약 스냅샷을 우선한다 ----------------------------- */

test('GAP0-01 a representable bridge is delivered as the faithful contract snapshot', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const pushed = pushToOffice(adapter, linkedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, true);
  assert.equal(pushed.compatibility, 'contract');
  assert.equal(pushed.downgraded, false);
  assert.deepEqual(pushed.downgradeReasons, []);
  assert.equal(pushed.snapshot.connection.compatibility, 'contract');
  assert.equal(pushed.snapshot.connection.status, pushed.snapshot.connection.contractStatus);
  assert.equal(adapter.getViewModel({ includePrivate: false }).status, 'partial');
});

test('GAP0-02 a blocker anywhere records why the delivery form changed', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const pushed = pushToOffice(adapter, deficitBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, true);
  assert.equal(pushed.compatibility, 'adapter');
  assert.equal(pushed.downgraded, true);
  assert.ok(pushed.downgradeReasons.includes('NEGATIVE_VALUE_NOT_ACCEPTED'));
  // 낮춘 형태로 보내도 계약 스냅샷에서는 음수가 그대로입니다.
  const contract = toOfficeSnapshot(deficitBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(valueOf(contract, 'observed_balance'), -200000);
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
  assert.ok(!OFFICE_CONNECTION_STATUSES.includes('error'), 'the adapter vocabulary has no error');
  assert.deepEqual(snapshot.connection.errorSources, ['kpi', 'learning']);
});

test('GAP1-02 the reduced delivery keeps the original error state and says so', () => {
  const snapshot = toOfficeSnapshot(degradedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(snapshot.connection.status, 'partial', 'the adapter only takes not_connected/connected/partial');
  assert.equal(snapshot.connection.contractStatus, 'error', 'the contract state is never collapsed');
  assert.deepEqual(snapshot.connection.errorSources, ['kpi', 'learning']);

  const translated = snapshot.linkNotes.find(note => note.code === LINK_NOTE.CONNECTION_STATUS_TRANSLATED);
  assert.ok(translated, 'the translation is recorded, not silent');
  assert.equal(translated.contractStatus, 'error');
  assert.equal(translated.deliveredStatus, 'partial');
  assert.ok(snapshot.linkNotes.some(note => note.code === LINK_NOTE.SOURCE_ERROR && note.sourceId === 'kpi'));
  assert.ok(JSON.stringify(snapshot).includes('"contractStatus":"error"'));
});

test('GAP1-03 pushToOffice reports the reduction and the adapter still gets a state', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const pushed = pushToOffice(adapter, degradedBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, true);
  assert.equal(pushed.compatibility, 'adapter');
  assert.equal(pushed.downgraded, true);
  assert.ok(pushed.downgradeReasons.includes('CONNECTION_STATUS_NOT_ACCEPTED'));
  assert.equal(pushed.snapshot.connection.contractStatus, 'error');
  assert.equal(adapter.getViewModel({ includePrivate: false }).status, 'partial');
});

test('GAP1-04 adapter bottleneck: the reference adapter rejects the error status', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });

  // 정상 상태를 먼저 적용해 두고,
  const good = toOfficeSnapshot(linkedBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.equal(adapter.applySnapshot(good).accepted, true);
  assert.equal(adapter.status, 'partial');

  // 계약 그대로(error)는 거부되며 마지막 정상 상태를 덮지 않습니다.
  const faithful = toOfficeSnapshot(degradedBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const rejected = adapter.applySnapshot(faithful);
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.code, DATA_ERROR.INVALID_CONNECTION_STATUS);
  assert.equal(adapter.status, 'partial');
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

/* GAP2. 음수 금액 보존 ------------------------------------------------ */

test('GAP2-01 a real deficit is preserved as the same negative number', () => {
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

test('GAP2-02 the reduced delivery keeps the amount in the diagnostics, never as 0', () => {
  const snapshot = toOfficeSnapshot(deficitBridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(valueOf(snapshot, 'observed_balance'), null, 'the adapter has no negative value');
  const note = snapshot.linkNotes.find(item =>
    item.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE && item.metric === 'observed_balance');
  assert.ok(note, 'the loss is recorded as a diagnostic');
  assert.equal(note.observedValue, -200000);
  assert.equal(note.observedKind, 'negative');
  assert.ok(!JSON.stringify(snapshot).includes('-200000'), 'diagnostics never serialize into the payload');
});

test('GAP2-03 adapter bottleneck: the reference adapter rejects a negative value', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  assert.equal(adapter.applySnapshot(toOfficeSnapshot(linkedBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  })).accepted, true);
  const before = adapter.getViewModel({ includePrivate: false }).status;

  const faithful = toOfficeSnapshot(deficitBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const rejected = adapter.applySnapshot(faithful);
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.code, DATA_ERROR.INVALID_METRIC_VALUE);
  assert.equal(adapter.getViewModel({ includePrivate: false }).status, before, 'a rejected snapshot never overwrites');
});

test('GAP2-04 null, zero and negative stay three different things', () => {
  assert.deepEqual(classifyValue(null), { kind: 'unknown', value: null });
  assert.deepEqual(classifyValue(0), { kind: 'zero', value: 0 });
  assert.deepEqual(classifyValue(-200000), { kind: 'negative', value: -200000 });
  assert.equal(classifyValue('12').kind, 'not_a_number');
  assert.equal(classifyValue(Number.NaN).kind, 'not_a_number');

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

test('GAP2-05 a non-numeric amount is recorded, not silently zeroed', () => {
  // 브리지는 이미 문자열을 null 로 걸러 내지만, 연결 계층은 그 앞을 맡은 원본도 방어합니다.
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
    note.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE && note.observedKind === 'not_a_number'));
});

/* GAP3. 집계 기간과 조회 시각 분리 ------------------------------------ */

test('GAP3-01 the period follows the observation, not the check date', () => {
  // 관측: 2027-06-14 23:30 KST / 검사: 2027-06-15 12:00 KST
  const observedAt = new Date(Date.UTC(2027, 5, 14, 14, 30, 0)).toISOString();
  const bridge = bridgeWith({
    connections: { blog: 'connected' },
    blogReport: { published: 5 },
    blogSourceObservedAt: observedAt
  });
  const snapshot = toOfficeSnapshot(bridge, {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const blog = snapshot.metrics.find(item => item.metric === 'published');
  assert.equal(blog.period, '2027-06-14');
  assert.equal(seoulDate(NOW), '2027-06-15');
  assert.notEqual(blog.period, seoulDate(NOW));
  assert.equal(aggregationPeriod(observedAt), '2027-06-14');
  assert.equal(aggregationPeriod(null), null);
  assert.equal(aggregationPeriod('not-a-date'), null);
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
    note.code === LINK_NOTE.PERIOD_UNKNOWN && note.metric === 'published'));

  const delivered = toOfficeSnapshot(bridge, { clock: () => NOW, audience: 'private' });
  const deliveredBlog = delivered.metrics.find(item => item.metric === 'published');
  assert.equal(deliveredBlog.period, UNKNOWN_PERIOD);
  assert.notEqual(deliveredBlog.period, seoulDate(NOW), 'the check date is never used as the period');
});

test('GAP3-03 checkedAt, collectedAt, sourceObservedAt and period are four separate facts', () => {
  const observedAt = at(2 * HOUR);
  const checkedAtMs = NOW + 30 * HOUR; // 다음 날 18:00 KST
  const snapshot = toOfficeSnapshot(linkedBridge({
    blogSourceObservedAt: observedAt,
    crmSourceObservedAt: observedAt,
    mandalartSourceObservedAt: observedAt,
    kpiSourceObservedAt: observedAt,
    learningSourceObservedAt: observedAt
  }), { clock: () => checkedAtMs, audience: 'private', compatibility: 'contract' });

  assert.equal(snapshot.connection.checkedAt, new Date(checkedAtMs).toISOString());
  for (const metric of snapshot.metrics) {
    assert.equal(metric.sourceObservedAt, observedAt);
    assert.equal(metric.period, seoulDate(observedAt));
    assert.equal(metric.collectedAt, new Date(checkedAtMs).toISOString());
    assert.notEqual(metric.period, seoulDate(checkedAtMs));
  }
});

test('GAP3-04 the period does not drift with the query time (regression)', () => {
  const bridge = linkedBridge();
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const today = pushToOffice(adapter, bridge, { clock: () => NOW, audience: 'private' });
  const threeDaysLater = pushToOffice(adapter, bridge, { clock: () => NOW + 3 * DAY, audience: 'private' });

  assert.equal(today.accepted && threeDaysLater.accepted, true);
  assert.equal(threeDaysLater.result.metricCount, today.result.metricCount);
  assert.equal(today.result.metricCount, today.snapshot.metrics.length);
  assert.equal(adapter.getDiagnostics().duplicateCount, 0);
  const periods = new Set(threeDaysLater.snapshot.metrics.map(item => item.period));
  assert.deepEqual([...periods], ['2027-06-15'], 'the row stays in its own period');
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
  const throwing = { applySnapshot: () => { throw new Error('lowercase raw message'); } };
  const junk = { applySnapshot: () => ({ accepted: false, code: 'not a code' }) };
  const disposedBridge = linkedBridge();
  disposedBridge.dispose();

  const outcomes = [
    pushToOffice(adapter, linkedBridge(), { clock: () => NOW, audience: 'private' }),
    pushToOffice(adapter, degradedBridge(), { clock: () => NOW, audience: 'private' }),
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
  assert.match(report.gaps.GAP1.bottleneck, /adapter/);
  assert.match(report.gaps.GAP2.bottleneck, /adapter/);
  assert.match(report.gaps.GAP3.bottleneck, /adapter/);
  assert.equal(report.gaps.GAP4.bottleneck, null);
  assert.deepEqual(report.connection.contractStatuses, [...CONTRACT_CONNECTION_STATUSES]);
  assert.deepEqual(report.connection.officeAccepts, [...OFFICE_CONNECTION_STATUSES]);
  assert.equal(report.adapterLimits.acceptsNegativeValue, false);
  assert.equal(report.period.includes('never the check time'), true);
});

test('GAPX-02 the adapter blocker preflight matches what the adapter really refuses', () => {
  const faithful = toOfficeSnapshot(degradedBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  const blockers = officeAdapterBlockers(faithful);
  assert.ok(blockers.some(item => item.code === 'CONNECTION_STATUS_NOT_ACCEPTED'));
  assert.ok(blockers.some(item => item.code === 'PERIOD_NOT_CONFIRMED'));

  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  assert.equal(adapter.applySnapshot(faithful).accepted, false, 'preflight is not guessing');

  const clean = toOfficeSnapshot(linkedBridge(), {
    clock: () => NOW,
    audience: 'private',
    compatibility: 'contract'
  });
  assert.deepEqual(officeAdapterBlockers(clean), []);
  assert.equal(adapter.applySnapshot(clean).accepted, true);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`DATA-TO-OFFICE GAP1-4: ALL ${count} TEST GROUPS PASSED`);
