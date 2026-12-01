/**
 * OFFICE-INTEGRATION / Data Bridge adapter 단위 테스트
 * 합성 데이터만 사용한다. 네트워크·저장 없음.
 *
 * 계약 경계(contracts/README.md) 중 Data 부분을 확인한다.
 *  - interface version 불일치·연결 상태 형식 오류는 이전 정상 상태를 덮지 않는다.
 *  - GAP1: 생산자가 보고한 error 연결 상태는 보존되어 뷰에 드러나고, 유지된 지표의 관측 시각·최신성은 보존된다.
 *  - GAP2: 금액 단위(krw·원·USD) 지표의 음수(취소·차감·손실)는 허용되고 0 으로 자르지 않는다.
 *    건수·시간·달성률·미등록 단위의 음수는 거부하며, 지표 이름으로 금액 여부를 추정하지 않는다.
 *  - null(모름) 과 0(실측 0) 을 구분한다.
 *  - 지표 증거는 sourceId/sourceRecordId/metric/period 로 중복 제거한다.
 *  - 세금·순이익류는 증거 없이 만들지 않는다.
 *  - personal 스코프는 public 뷰에 나가지 않는다.
 *  - dispose 는 종결이며 재사용할 수 없다.
 *  - data_integration/source.checked 는 여전히 예약(비활성) 상태다.
 */

import assert from "node:assert/strict";

import {
  createDataBridgeAdapter,
  DATA_ERROR,
  DATA_STATUS,
  DATA_FRESHNESS
} from "../../modules/office/data-bridge.mjs";

import { validateEvent } from "../../contracts/shared-contract.mjs";

let offset = 0;
const clock = () => Date.parse("2026-12-01T09:00:00.000Z") + offset;

const adapter = () => createDataBridgeAdapter({ clock });

const metric = (overrides = {}) => ({
  scope: "business",
  sourceId: "naver_blog",
  sourceRecordId: "record-1",
  metric: "visitors",
  period: "2026-12-01",
  value: 120,
  unit: "count",
  sourceObservedAt: "2026-12-01T08:30:00.000Z",
  collectedAt: "2026-12-01T08:55:00.000Z",
  ...overrides
});

const snapshot = (overrides = {}) => ({
  interfaceVersion: "1.0.0",
  connection: { status: "connected", checkedAt: "2026-12-01T08:55:00.000Z" },
  metrics: [metric()],
  ...overrides
});

console.log("DATA-BRIDGE: tests start");

// ---------- 1. 초기 상태 ----------
{
  const bridge = adapter();
  const view = bridge.getViewModel();
  assert.equal(view.status, DATA_STATUS.NOT_CONNECTED);
  assert.equal(view.freshness, DATA_FRESHNESS.UNKNOWN);
  assert.equal(view.counts.total, 0);
  assert.equal(view.flags.privateIncluded, false);
  assert.equal(view.flags.productionAuthorization, false);
  console.log("  1. 초기 not_connected PASS");
}

// ---------- 2. 정상 스냅샷 적용 ----------
{
  const bridge = adapter();
  const result = bridge.applySnapshot(snapshot());
  assert.equal(result.accepted, true);
  assert.equal(result.status, "connected");

  const view = bridge.getViewModel();
  assert.equal(view.status, "connected");
  assert.equal(view.counts.business, 1);
  assert.equal(view.freshness, DATA_FRESHNESS.FRESH);
  assert.equal(view.metrics.length, 0, "미리보기는 요청할 때만 나간다");
  console.log("  2. 정상 적용 PASS");
}

// ---------- 3. 계약 버전·연결 상태·시각 검증 ----------
{
  const bridge = adapter();

  for (const bad of [snapshot({ interfaceVersion: "2.0.0" }), snapshot({ interfaceVersion: undefined }), null, [], "x"]) {
    const result = bridge.applySnapshot(bad);
    assert.equal(result.accepted, false);
    assert.ok([DATA_ERROR.INTERFACE_VERSION_MISMATCH, DATA_ERROR.SNAPSHOT_REQUIRED].includes(result.code));
  }

  // GAP1: 생산자가 보고한 error 상태는 거부되지 않고 보존되어 뷰·브리핑에 드러난다.
  assert.equal(
    bridge.applySnapshot(snapshot({ connection: { status: "error", checkedAt: "2026-12-01T08:56:00.000Z" } })).accepted,
    true,
    "error 연결 상태는 적용된다"
  );
  const errorView = bridge.getViewModel();
  assert.equal(errorView.status, "error", "error 상태는 정상 상태로 덮이지 않는다");
  assert.equal(errorView.counts.business, 1, "장애 보고가 마지막 정상 지표를 지우지 않는다");
  assert.ok(errorView.notes.includes("CONNECTION_ERROR"));

  // GAP1: 장애 중에도 마지막 정상 지표의 관측 시각과 지표별 최신성은 보존된다.
  const kept = bridge.listMetrics()[0];
  assert.equal(kept.sourceObservedAt, "2026-12-01T08:30:00.000Z", "관측 시각은 장애 보고로 덮이지 않는다");
  assert.equal(kept.freshness, DATA_FRESHNESS.FRESH, "지표별 최신성은 관측 시각 기준 그대로다");
  assert.notEqual(errorView.freshness, DATA_FRESHNESS.FRESH, "장애 중 과거 값을 최신 확정값으로 보이지 않는다");
  assert.equal(errorView.freshness, DATA_FRESHNESS.UNKNOWN);

  // 관측 시각이 오래되면 장애 여부와 무관하게 stale 로 떨어지고, 값을 새 실적으로 만들지 않는다.
  const beforeOffset = offset;
  offset = 25 * 60 * 60 * 1000;
  assert.equal(bridge.listMetrics()[0].freshness, DATA_FRESHNESS.STALE, "오래된 지표는 stale");
  assert.equal(bridge.getViewModel().freshness, DATA_FRESHNESS.STALE);
  assert.equal(bridge.getViewModel().counts.business, 1, "관측 시각이 지나도 지표 수가 늘거나 줄지 않는다");
  offset = beforeOffset;

  // 실패한 입력도 error 상태를 덮지 않는다.
  bridge.applySnapshot(snapshot({ interfaceVersion: "9.9.9" }));
  assert.equal(bridge.getViewModel().status, "error");

  assert.equal(
    bridge.applySnapshot(snapshot({ connection: { status: "degraded" } })).code,
    DATA_ERROR.INVALID_CONNECTION_STATUS
  );
  assert.equal(
    bridge.applySnapshot(snapshot({ connection: { status: "connected", checkedAt: "yesterday" } })).code,
    DATA_ERROR.INVALID_CHECKED_AT
  );

  // 실패는 마지막 정상 스냅샷을 덮지 않는다.
  assert.equal(bridge.applySnapshot(snapshot()).accepted, true);
  assert.equal(bridge.getViewModel().status, "connected", "정상 보고로 회복된다");
  bridge.applySnapshot(snapshot({ interfaceVersion: "9.9.9" }));
  assert.equal(bridge.getViewModel().status, "connected");
  assert.equal(bridge.getViewModel().counts.business, 1);
  assert.ok(bridge.getDiagnostics().codes.includes(DATA_ERROR.INTERFACE_VERSION_MISMATCH));
  console.log("  3. 버전·상태 검증 및 실패 시 이전 상태 유지 PASS");
}

// ---------- 4. null 은 모름, 0 은 실측 ----------
{
  const bridge = adapter();
  bridge.applySnapshot(snapshot({
    metrics: [
      metric({ sourceRecordId: "record-null", value: null }),
      metric({ sourceRecordId: "record-zero", value: 0 })
    ]
  }));

  const metrics = bridge.listMetrics();
  const unknown = metrics.find(item => item.sourceRecordId === "record-null");
  const zero = metrics.find(item => item.sourceRecordId === "record-zero");

  assert.equal(unknown.value, null);
  assert.equal(zero.value, 0);
  assert.notEqual(unknown.value, zero.value);

  // GAP2: 금액 단위의 음수는 실측값(취소·차감·손실 등)이므로 0 으로 자르거나 거부하지 않는다.
  assert.equal(
    bridge.applySnapshot(snapshot({
      metrics: [metric({ sourceRecordId: "record-negative", metric: "revenue", value: -32000, unit: "krw" })]
    })).accepted,
    true,
    "음수 금액은 허용된다"
  );
  assert.equal(
    bridge.listMetrics().find(item => item.sourceRecordId === "record-negative").value,
    -32000,
    "음수는 0 으로 잘리지 않는다"
  );

  // GAP2(unit 기준): 금액 단위는 명시적 허용 목록(krw·원·USD)으로만 판정한다.
  const moneyUnits = ["krw", "KRW", " 원 ", "usd"];
  moneyUnits.forEach((moneyUnit, index) => {
    assert.equal(
      bridge.applySnapshot(snapshot({
        metrics: [metric({ sourceRecordId: `record-money-${index}`, metric: "refund", value: -1500, unit: moneyUnit })]
      })).accepted,
      true,
      `금액 단위 ${moneyUnit} 의 음수는 허용`
    );
  });

  // GAP2(unit 기준): 건수·시간·달성률·미등록 단위의 음수는 거부한다(기존 제한 유지).
  let nonMoneyIndex = 0;
  for (const nonMoney of [
    { unit: "count", metric: "orders", label: "건수" },
    { unit: "count", metric: "visitors", label: "건수(방문자)" },
    { unit: "min", metric: "focus_time", label: "시간(분)" },
    { unit: "hour", metric: "focus_time", label: "시간(시)" },
    { unit: "sec", metric: "load_time", label: "시간(초)" },
    { unit: "percent", metric: "progress", label: "달성률(%)" },
    { unit: "%", metric: "progress", label: "달성률(%) 기호" },
    { unit: undefined, metric: "orders", label: "미등록(단위 없음)" },
    { unit: "unknown", metric: "revenue", label: "미등록 단위" }
  ]) {
    assert.equal(
      bridge.applySnapshot(snapshot({
        metrics: [metric({ sourceRecordId: `record-neg-${nonMoneyIndex++}`, metric: nonMoney.metric, value: -5, unit: nonMoney.unit })]
      })).code,
      DATA_ERROR.INVALID_METRIC_VALUE,
      `${nonMoney.label} 음수는 거부`
    );
  }

  // 음수 금액 거부 규칙이 0·양수·null 처리를 바꾸지 않는다.
  for (const okCase of [
    { value: 0, unit: "count" },
    { value: 0, unit: "krw" },
    { value: 12, unit: "percent" },
    { value: null, unit: "count" },
    { value: null, unit: "krw" }
  ]) {
    assert.equal(
      bridge.applySnapshot(snapshot({
        metrics: [metric({ sourceRecordId: `record-ok-${okCase.value}-${okCase.unit}`, metric: "orders", value: okCase.value, unit: okCase.unit })]
      })).accepted,
      true,
      `value=${String(okCase.value)} unit=${okCase.unit} 는 허용`
    );
  }

  for (const bad of ["120", Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, true, {}]) {
    assert.equal(
      bridge.applySnapshot(snapshot({ metrics: [metric({ value: bad })] })).code,
      DATA_ERROR.INVALID_METRIC_VALUE,
      `value=${String(bad)} 는 거부`
    );
  }
  console.log("  4. null/0 구분 및 잘못된 값 거부 PASS");
}

// ---------- 5. 식별값·타임스탬프 검증 ----------
{
  const bridge = adapter();

  for (const bad of [
    { sourceId: "" },
    { sourceRecordId: "   " },
    { metric: "visitors visitors" },
    { period: null }
  ]) {
    assert.equal(
      bridge.applySnapshot(snapshot({ metrics: [metric(bad)] })).code,
      DATA_ERROR.INVALID_METRIC_IDENTITY
    );
  }

  assert.equal(
    bridge.applySnapshot(snapshot({ metrics: [metric({ scope: "public" })] })).code,
    DATA_ERROR.INVALID_METRIC_SCOPE
  );
  assert.equal(
    bridge.applySnapshot(snapshot({ metrics: [metric({ sourceObservedAt: "2026-13-01T00:00:00Z" })] })).code,
    DATA_ERROR.INVALID_METRIC_TIMESTAMP
  );
  assert.equal(
    bridge.applySnapshot(snapshot({ metrics: [metric({ collectedAt: 12345 })] })).code,
    DATA_ERROR.INVALID_METRIC_TIMESTAMP
  );
  console.log("  5. 식별값·스코프·타임스탬프 검증 PASS");
}

// ---------- 6. 중복 제거 ----------
{
  const bridge = adapter();
  const result = bridge.applySnapshot(snapshot({
    metrics: [
      metric({ value: 100, sourceObservedAt: "2026-12-01T07:00:00.000Z" }),
      metric({ value: 150, sourceObservedAt: "2026-12-01T08:00:00.000Z" }),
      metric({ value: 90, sourceObservedAt: "2026-12-01T06:00:00.000Z" }),
      metric({ sourceRecordId: "record-2", value: 10 })
    ]
  }));

  assert.equal(result.duplicateCount, 2);
  const view = bridge.getViewModel({ metricPreviewLimit: 10 });
  assert.equal(view.counts.business, 2);
  const kept = view.metrics.find(item => item.sourceRecordId === "record-1");
  assert.equal(kept.value, 150, "가장 최근 관측값이 이긴다");
  console.log("  6. 중복 제거(최신 관측 우선) PASS");
}

// ---------- 7. 추정 금지 ----------
{
  const bridge = adapter();

  for (const metricName of ["net_profit", "tax.due", "monthly.net"]) {
    assert.equal(
      bridge.applySnapshot(snapshot({ metrics: [metric({ metric: metricName })] })).code,
      DATA_ERROR.ESTIMATE_REQUIRES_EVIDENCE,
      `${metricName} 증거 없음 → 거부`
    );
  }

  assert.equal(
    bridge.applySnapshot(snapshot({
      metrics: [metric({ metric: "net_profit", value: 1200000, evidenceRef: "synthetic:pnl-1" })]
    })).accepted,
    true,
    "증거가 붙은 실측 순이익은 허용"
  );

  assert.equal(
    bridge.applySnapshot(snapshot({
      metrics: [metric({ metric: "net_profit", value: -500000, unit: "krw", evidenceRef: "synthetic:pnl-2" })]
    })).accepted,
    true,
    "증거가 붙은 음수 순이익(손실)도 허용"
  );

  assert.equal(
    bridge.applySnapshot(snapshot({
      metrics: [metric({ metric: "net_profit", value: null, evidenceRef: "synthetic:pnl-1" })]
    })).code,
    DATA_ERROR.ESTIMATE_REQUIRES_EVIDENCE,
    "값이 없으면 순이익을 만들어내지 않는다"
  );
  console.log("  7. 세금·순이익 추정 차단 PASS");
}

// ---------- 8. 개인 스코프는 public 뷰에서 제외 ----------
{
  const bridge = adapter();
  bridge.applySnapshot(snapshot({
    metrics: [
      metric(),
      metric({ scope: "personal", sourceId: "mandalart", sourceRecordId: "goal-1", metric: "progress", value: 42 })
    ]
  }));

  const publicView = bridge.getViewModel();
  assert.equal(publicView.counts.personal, null);
  assert.equal(publicView.counts.business, 1);
  assert.ok(publicView.metrics.every(item => item.scope === "business"));

  const privateView = bridge.getViewModel({ includePrivate: true, metricPreviewLimit: 10 });
  assert.equal(privateView.counts.personal, 1);
  assert.equal(privateView.flags.privateIncluded, true);
  console.log("  8. personal 스코프 비공개 PASS");
}

// ---------- 9. 신선도 분리 ----------
{
  const bridge = adapter();
  bridge.applySnapshot(snapshot());
  assert.equal(bridge.getViewModel().freshness, "fresh");

  offset = 25 * 60 * 60 * 1000;
  assert.equal(bridge.getViewModel().freshness, "stale");
  assert.equal(bridge.listMetrics({ includeStale: false }).length, 0);
  assert.equal(bridge.getViewModel().status, "connected", "연결 상태는 신선도와 별개다");

  offset = 0;
  console.log("  9. 연결/신선도 분리 PASS");
}

// ---------- 10. 연결 해제·진단·종결 ----------
{
  const bridge = adapter();
  bridge.applySnapshot(snapshot());
  bridge.disconnect();
  assert.equal(bridge.getViewModel().status, "not_connected");
  assert.equal(bridge.getViewModel().counts.total, 0);

  bridge.applySnapshot(snapshot());
  bridge.applySnapshot(snapshot({ metrics: [metric({ value: "x" })] }));

  const diagnostics = bridge.getDiagnostics();
  assert.equal(diagnostics.appliedCount, 2);
  assert.equal(diagnostics.rejectedCount, 1);
  assert.ok(diagnostics.codes.every(code => typeof code === "string" && !code.includes(" ")));

  bridge.dispose();
  assert.throws(() => bridge.applySnapshot(snapshot()), /DATA_ADAPTER_DISPOSED/);
  assert.throws(() => bridge.disconnect(), /DATA_ADAPTER_DISPOSED/);
  assert.equal(bridge.getDiagnostics().disposed, true);
  console.log("  10. 연결 해제·진단·종결 PASS");
}

// ---------- 11. 계약 예약 이벤트는 여전히 비활성 ----------
{
  assert.equal(validateEvent("data_integration", "source.checked"), "EVENT_NOT_ACTIVE");
  console.log("  11. source.checked 예약 유지 PASS");
}

console.log("DATA-BRIDGE: ALL TESTS PASSED");
