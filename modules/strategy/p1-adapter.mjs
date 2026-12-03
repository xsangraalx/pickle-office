/**
 * VILLAGE-NIGHT-G → VILLAGE-V1.2-P1 계약 어댑터
 *
 * 배경 (Issue #2 · #4, 2026-12-03 곰뎅 검수 · 채티 결정)
 *   - 전략 모듈(NIGHT-G)과 P1 화면 모듈은 계약이 다릅니다.
 *       기회 분류 5종(제휴 포함) vs 4종 / 상태 8종 vs 5종 / 결정 결과 5종 vs 4종
 *       결정 집계 `accuracy` vs `scores`, 자문 `sections` vs `signals`, 자유 지표 `metrics` vs `freedomIndex`
 *   - 화면의 단일 소유자는 **P1** 로 두고, 전략 모듈은 **데이터·계산 계층**으로 남깁니다.
 *     이 파일이 전략 출력을 P1 계약 모양으로 바꿔 공급합니다(기존 화면 회귀 0, 신규 기능 없음).
 *   - 화면 마운트는 이번 범위가 아닙니다. `hq`·`revenue` 섹션 id 가 겹치므로 마운트는
 *     별도 작업으로 분리합니다(중복 섹션을 그리지 않기 위해). P1 화면은 지금 그대로 동작합니다.
 *
 * 원칙
 *   - 값을 만들지 않습니다. 전략 모듈이 `null` 로 둔 값(월 손익 원장·지표 7종 등)은 P1 계약에서도 `null`.
 *   - 월별 사업 손익 원장·시뮬레이터 지표 7종은 대표님 결정으로 **보류** 입니다(합성값 금지).
 *   - 이 모듈은 P1 을 import 하지만, P1·전략 `index.mjs` 는 이 파일을 import 하지 않습니다(순환 없음).
 */

import {
  normalizeDecisions,
  normalizeOpportunities
} from "../p1/office-ceo.mjs";
import { freedomIndexOf } from "../p1/revenue-freedom.mjs";
import {
  DECISION_OUTCOME as P1_OUTCOME,
  LINK as P1_LINK,
  METRIC_STATE,
  OPPORTUNITY_KIND as P1_KIND,
  OPPORTUNITY_KIND_LABEL as P1_KIND_LABEL,
  OPPORTUNITY_STATUS as P1_STATUS
} from "../p1/constants.mjs";
import { ADVICE_SEVERITY, ORIGIN as STRATEGY_ORIGIN } from "./constants.mjs";

export const SCHEMA_VERSION = "1.0.0";
export const TASK_ID = "VILLAGE-NIGHT-G-ADAPTER";
export const SOURCE_TASK = "VILLAGE-NIGHT-G";
export const TARGET_TASK = "VILLAGE-V1.2-P1";

/** NIGHT-G 5분류 → P1 4종. 제휴·협업은 P1 에 전용 분류가 없어 '신규 사업'으로 매핑합니다. */
export const CATEGORY_TO_P1_KIND = Object.freeze({
  group_buy: P1_KIND.GROUP_BUY,
  ad_sponsorship: P1_KIND.AD,
  marketing_agency: P1_KIND.AGENCY,
  new_business_idea: P1_KIND.NEW_BUSINESS,
  partnership: P1_KIND.NEW_BUSINESS
});

/** P1 분류에 없는 원본 분류 — 화면 라벨에 원래 이름을 남깁니다. */
export const CATEGORY_LABEL_KEPT = Object.freeze({
  partnership: "제휴·협업"
});

/** NIGHT-G 8상태 → P1 5상태. */
export const STATUS_TO_P1 = Object.freeze({
  inbox: P1_STATUS.DRAFT,
  reviewing: P1_STATUS.REVIEW,
  proposed: P1_STATUS.REVIEW,
  accepted: P1_STATUS.ACTIVE,
  in_progress: P1_STATUS.ACTIVE,
  done: P1_STATUS.CLOSED,
  declined: P1_STATUS.REJECTED,
  expired: P1_STATUS.CLOSED
});

/** 결정 결과 5종 → P1 4종. `unknown`(판단 보류)은 P1 적중률 분모에 들어가지 않게 `pending` 으로 둡니다. */
export const OUTCOME_TO_P1 = Object.freeze({
  pending: P1_OUTCOME.PENDING,
  success: P1_OUTCOME.SUCCESS,
  mixed: P1_OUTCOME.MIXED,
  fail: P1_OUTCOME.FAIL,
  unknown: P1_OUTCOME.PENDING
});

const LINK_TO_P1 = Object.freeze({
  connected: P1_LINK.CONNECTED,
  partial: P1_LINK.MANUAL,
  error: P1_LINK.MANUAL,
  not_connected: P1_LINK.NOT_CONNECTED
});

const numberOrNull = value => (Number.isFinite(value) ? value : null);

function mapLink(value) {
  return LINK_TO_P1[value] ?? P1_LINK.NOT_CONNECTED;
}

/** NIGHT-G 기회 레코드(정규화된 item) → P1 정규화 입력. */
export function toP1OpportunityInput(item) {
  const category = String(item?.category ?? "");
  return {
    id: item?.id ?? null,
    title: item?.title ?? "",
    kind: CATEGORY_TO_P1_KIND[category] ?? null,
    status: STATUS_TO_P1[item?.status] ?? P1_STATUS.DRAFT,
    expected_revenue: numberOrNull(item?.expectedRevenue ?? item?.expected_revenue),
    /* 값이 없으면 넘기지 않습니다 — P1 기본값(0)으로 순이익을 만들지 않도록 아래에서 다시 맞춥니다. */
    ...(Number.isFinite(item?.initialCost ?? item?.initial_cost)
      ? { cost: item.initialCost ?? item.initial_cost }
      : {}),
    estimated_hours: numberOrNull(item?.estimatedHours ?? item?.estimated_hours),
    probability: numberOrNull(item?.probability),
    due: item?.due ?? null,
    memo: item?.memo ?? null,
    linked_goal_id: item?.linkedGoalId ?? item?.linked_goal_id ?? null,
    owner: item?.owner ?? null,
    source: item?.sourceLink ?? item?.source_link ?? item?.sourceRef ?? null,
    /* P1 은 모르는 필드를 무시합니다 — 추적용으로 남깁니다. */
    origin: item?.origin ?? null,
    category
  };
}

/**
 * 전략 회고 레코드(`reviews[h]`) → P1 정규화 입력(`review_30`/`review_90`).
 * 전략은 `reviews:{30:{note,recordedAt,due,overdueDays}}` 만 내보내므로 그대로 넘기면 P1 이
 * `decided_at` 만으로 회고를 다시 계산해 **이미 기록한 회고를 '필요'로 되돌립니다**(곰뎅 결함 2).
 * 기록(note·recordedAt)이 있는 회고만 넘겨 P1 이 `due:false` 로 유지하게 합니다.
 */
export function toP1Review(item, horizon) {
  const record = item?.reviews?.[horizon] ?? item?.[`review_${horizon}`] ?? null;
  if (!record || typeof record !== "object") return null;
  const note = typeof record.note === "string" && record.note.trim() !== "" ? record.note.trim() : null;
  const recordedAt = record.recordedAt ?? record.recorded_at ?? null;
  if (note === null && recordedAt === null) return null;
  return { note, recorded_at: recordedAt };
}

/** NIGHT-G 결정 레코드 → P1 정규화 입력. */
export function toP1DecisionInput(item) {
  /* 전략은 연결 정보를 `links:{opportunityId,goalId}` 로만 냅니다 — 평탄화하지 않으면 전량 소실됩니다(곰뎅 결함 1). */
  const links = item?.links && typeof item.links === "object" ? item.links : {};
  return {
    id: item?.id ?? null,
    title: item?.title ?? "",
    decided_at: item?.decidedAt ?? item?.decided_at ?? null,
    reason: item?.background ?? item?.reason ?? null,
    expected_result: item?.expectedResult ?? item?.expected_result ?? null,
    actual_result: item?.actualResult ?? item?.actual_result ?? null,
    outcome: OUTCOME_TO_P1[item?.outcome] ?? P1_OUTCOME.PENDING,
    opportunity_id: item?.opportunity_id ?? item?.opportunityId ?? links.opportunityId ?? null,
    linked_goal_id: item?.linked_goal_id ?? item?.linkedGoalId ?? links.goalId ?? null,
    review_30: toP1Review(item, 30),
    review_90: toP1Review(item, 90),
    origin: item?.origin ?? null
  };
}

/**
 * 전략 기회 목록 → P1 기회 계약.
 * P1 `normalizeOpportunities` 가 스키마 검사를 하고, 순위·큐는 **전략이 계산한 것을 그대로** 옮깁니다
 * (곰뎅 인계 4-4 — P1 `compareOpportunities` 로 재계산하지 않음: 필터·가중치가 다릅니다).
 * 단, 전략이 `null` 로 둔 순이익·시간당 이익은 P1 기본값으로 채우지 않고 되돌립니다.
 */
export function toP1Opportunities(items = [], options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const source = Array.isArray(items) ? items : [];
  const normalized = normalizeOpportunities(source.map(toP1OpportunityInput), { now });
  const byId = new Map(source.filter(item => item && item.id).map(item => [String(item.id), item]));
  const mapped = normalized.items.map(item => {
    const src = byId.get(String(item.id));
    if (!src) return item;
    const categoryLabel = CATEGORY_LABEL_KEPT[src.category] ?? null;
    return {
      ...item,
      kindLabel: categoryLabel ?? P1_KIND_LABEL[item.kind] ?? item.kindLabel ?? null,
      expectedRevenue: numberOrNull(src.expectedRevenue),
      /* P1 은 비용 누락을 0 으로 채웁니다 — 전략이 null 로 둔 값은 null 로 되돌립니다(곰뎅 경미 1). */
      cost: numberOrNull(src.initialCost ?? src.cost),
      netProfit: numberOrNull(src.netProfit),
      hourlyYield: numberOrNull(src.hourlyYield),
      roi: numberOrNull(src.roi),
      /* 전략이 점수를 만들 수 없어 null 로 둔 경우 P1 기본 가중치로 점수를 만들지 않습니다(곰뎅 주의 1). */
      score: numberOrNull(src.score),
      /* 마감 경과는 전략 판정을 그대로 씁니다 — P1 규칙(진행 중만)으로 다시 계산하면 '(지남)'이 사라집니다(곰뎅 주의 2). */
      overdue: typeof src.overdue === "boolean" ? src.overdue : item.overdue,
      origin: src.origin ?? null,
      dataState: numberOrNull(src.expectedRevenue) !== null && numberOrNull(src.estimatedHours) !== null
        ? METRIC_STATE.OK
        : METRIC_STATE.PARTIAL
    };
  });
  const mappedById = new Map(mapped.filter(item => item.id).map(item => [String(item.id), item]));
  const ranked = (Array.isArray(options.ranked) ? options.ranked : [])
    .map(entry => {
      const item = mappedById.get(String(entry?.id));
      return item ? { ...item, rank: entry.rank ?? null, reasons: entry.reasons ?? null } : null;
    })
    .filter(Boolean);
  const queue = (Array.isArray(options.queue) ? options.queue : [])
    .map(entry => {
      const item = mappedById.get(String(entry?.id));
      return item ? { ...item, urgency: entry.urgency ?? null } : null;
    })
    .filter(Boolean);
  const sumKnown = key => mapped.reduce((sum, item) => sum + (Number.isFinite(item[key]) ? item[key] : 0), 0);
  const countKnown = key => mapped.filter(item => Number.isFinite(item[key])).length;
  const totals = {
    count: mapped.length,
    active: mapped.filter(item => item.status === P1_STATUS.ACTIVE).length,
    review: mapped.filter(item => item.status === P1_STATUS.REVIEW).length,
    /* 합계는 값이 있는 건만 더하고, 몇 건이 값 있는지 함께 남깁니다(곰뎅 경미 2 — null 을 0 으로 합산하지 않음). */
    expectedRevenue: sumKnown("expectedRevenue"),
    expectedNetProfit: sumKnown("netProfit"),
    hours: sumKnown("estimatedHours"),
    expectedRevenueKnown: countKnown("expectedRevenue"),
    netProfitKnown: countKnown("netProfit"),
    hoursKnown: countKnown("estimatedHours")
  };
  return {
    items: mapped,
    /* 전략이 순위·큐를 주지 않으면 빈 배열 그대로 둡니다 — P1 규칙으로 재계산하면 필터가 달라집니다(곰뎅 주의 3). */
    ranked,
    queue,
    totals,
    errors: normalized.errors,
    warnings: normalized.warnings
  };
}

/** 전략 결정 목록 → P1 결정 계약(회고·적중률은 P1 규칙).
 *  P1 화면은 출처를 구분해 그리지 않으므로 **실제 결정만** 전달합니다(곰뎅 인계 4-5).
 *  AI 제안 건수는 `aiProposalCount` 로 따로 남깁니다.
 */
export function toP1Decisions(items = [], options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const all = Array.isArray(items) ? items : [];
  const source = all.filter(item => item?.origin !== "ai_proposal");
  const normalized = normalizeDecisions(source.map(toP1DecisionInput), { now });
  const byId = new Map(source.filter(item => item && item.id).map(item => [String(item.id), item]));
  const mapped = normalized.items.map(item => {
    const src = byId.get(String(item.id));
    return src
      ? { ...item, origin: src.origin ?? null, outcomeLabel: src.outcomeLabel ?? null }
      : item;
  });
  const scores = {
    total: mapped.length,
    settled: mapped.filter(item => item.outcome !== P1_OUTCOME.PENDING).length,
    pending: mapped.filter(item => item.outcome === P1_OUTCOME.PENDING).length,
    success: mapped.filter(item => item.outcome === P1_OUTCOME.SUCCESS).length,
    mixed: mapped.filter(item => item.outcome === P1_OUTCOME.MIXED).length,
    fail: mapped.filter(item => item.outcome === P1_OUTCOME.FAIL).length
  };
  scores.successRate = scores.settled > 0 ? Math.round((scores.success / scores.settled) * 1000) / 10 : null;
  scores.partialRate = scores.settled > 0 ? Math.round((scores.mixed / scores.settled) * 1000) / 10 : null;
  const reviews = mapped.flatMap(item => [30, 90]
    .map(horizon => ({ decisionId: item.id, title: item.title, horizon, review: item.reviews?.[horizon] }))
    .filter(entry => entry.review?.due)
    .map(entry => ({
      decisionId: entry.decisionId,
      title: entry.title,
      horizon: entry.horizon,
      dueAt: entry.review.dueAt,
      overdueDays: entry.review.overdueDays
    })))
    .sort((a, b) => b.overdueDays - a.overdueDays);
  return { items: mapped, dueReviews: reviews, scores, errors: normalized.errors, warnings: normalized.warnings, aiProposalCount: all.length - source.length };
}

/** 전략 자문(9개 항목) → P1 자문 신호 계약. */
export function toP1Advisory(strategyAdvisory, dataIntegration = null) {
  const items = Array.isArray(strategyAdvisory?.items) ? strategyAdvisory.items : [];
  /* 전략 `not_connected` 토큰을 P1 `NOT_CONNECTED` 로 바꿉니다 — 그대로 넘기면 화면이 "AI 해석 undefined"(곰뎅 결함 3). */
  const aiAdvisor = strategyAdvisory?.aiAdvisor
    ? { ...strategyAdvisory.aiAdvisor, status: mapLink(strategyAdvisory.aiAdvisor.status) }
    : null;
  const order = { risk: 0, warn: 1, info: 2 };
  const signals = items
    .map(item => ({
      code: item.code ?? item.id ?? null,
      severity: order[item.severity] === undefined ? ADVICE_SEVERITY.INFO : item.severity,
      title: item.title ?? "",
      detail: item.detail ?? "",
      evidence: item.evidence ?? null,
      section: item.section ?? null,
      origin: item.origin ?? null
    }))
    .sort((a, b) => order[a.severity] - order[b.severity]);
  const summary = {
    risk: signals.filter(item => item.severity === "risk").length,
    warn: signals.filter(item => item.severity === "warn").length,
    info: signals.filter(item => item.severity === "info").length
  };
  return {
    signals,
    topActions: signals.filter(item => item.severity !== "info").slice(0, 3),
    summary,
    aiAdvisor: aiAdvisor ?? {
      status: P1_LINK.NOT_CONNECTED,
      reason: "유료 AI API 를 쓰지 않습니다. 자문 문장이 필요하면 연결된 AI 에 요청서를 넘깁니다."
    },
    scope: strategyAdvisory?.dataBasis ?? null,
    dataIntegration: mapLink(dataIntegration)
  };
}

/**
 * 전략 자유 지표 → P1 자유 계약.
 * 지표 7종은 전략 모듈 값을 그대로 옮깁니다(없으면 null). 원장·시나리오 투영은 **보류** 라
 * `projection.ok = false` 로 두고 사유만 남깁니다 — 숫자를 만들지 않습니다.
 */
export function toP1Freedom(strategyFreedom) {
  if (!strategyFreedom) {
    return {
      dataIntegration: P1_LINK.NOT_CONNECTED,
      metrics: null,
      freedomIndex: freedomIndexOf(null),
      targets: null,
      projection: { ok: false, reason: "경제적 자유 데이터가 연결되지 않았습니다.", timeline: [] },
      notice: null
    };
  }
  const metrics = strategyFreedom.metrics ?? null;
  const rates = metrics
    ? {
      salaryReplacement: metrics.salaryReplacement?.value,
      livingCoverage: metrics.livingCoverage?.value,
      targetAchievement: metrics.targetAchievement?.value,
      recurringShare: metrics.recurringShare?.value
    }
    : null;
  const base = strategyFreedom.scenarios?.base?.projection ?? null;
  const projection = base && base.ok
    ? {
      ok: true,
      basis: base.basis ?? null,
      reachedMonth: base.reachedMonth ?? null,
      assumptions: base.assumptions ?? null,
      note: base.note ?? null,
      timeline: (Array.isArray(base.timeline) ? base.timeline : []).map(point => ({
        month: point.month,
        value: point.netProfit,
        reached: point.reached ?? null
      }))
    }
    : {
      ok: false,
      reason: base?.reason ?? "월별 사업 손익 원장·시뮬레이터 투영은 보류 중입니다(대표님 결정).",
      timeline: []
    };
  return {
    dataIntegration: mapLink(strategyFreedom.dataIntegration),
    dataBasis: strategyFreedom.dataBasis ?? null,
    dataBasisLabel: strategyFreedom.dataBasisLabel ?? null,
    dataPeriods: strategyFreedom.dataPeriods ?? null,
    actual: strategyFreedom.actual ?? null,
    assumptions: strategyFreedom.assumptions ?? null,
    metrics,
    freedomIndex: freedomIndexOf(rates),
    targets: strategyFreedom.targets ?? null,
    notice: strategyFreedom.notice ?? null,
    fileMetrics: strategyFreedom.fileMetrics ?? null,
    gaps: strategyFreedom.gaps ?? null,
    /* 월별 원장·시뮬레이터 투영은 월 사업 순이익 기준값이 있을 때만 옮깁니다(0 대체 없음). */
    projection
  };
}

/**
 * 전략 뷰 전체를 P1 화면 계약으로 변환합니다.
 * @param {object} strategyView `buildStrategyView()` 결과
 * @param {{now?:number}} options
 */
export function buildP1Bridge(strategyView, options = {}) {
  const now = Number.isFinite(options.now)
    ? options.now
    : (Number.isFinite(Date.parse(String(strategyView?.generatedAt ?? ""))) ? Date.parse(String(strategyView?.generatedAt)) : Date.now());
  const view = strategyView ?? {};
  const opportunities = toP1Opportunities(view.opportunities?.items ?? [], {
    now,
    ranked: view.opportunities?.ranked,
    queue: view.opportunities?.queue
  });
  const decisions = toP1Decisions(view.decisions?.items ?? [], { now });
  const advisory = toP1Advisory(view.advisory, view.dataIntegration?.advisory);
  const freedom = toP1Freedom(view.freedom);
  const hasOpportunity = opportunities.items.length > 0;
  const hasDecision = decisions.items.length > 0;
  return {
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    source: SOURCE_TASK,
    target: TARGET_TASK,
    generatedAt: new Date(now).toISOString(),
    dataIntegration: hasOpportunity || hasDecision ? P1_LINK.MANUAL : P1_LINK.NOT_CONNECTED,
    opportunities,
    decisions,
    advisory,
    freedom,
    scoreBasis: {
      weights: view.opportunities?.scoreBasis?.weights ?? null,
      note: view.opportunities?.scoreBasis?.note ?? "비교용 점수입니다. 전략 모듈 기준(0.4/0.3/0.2/0.1)이며 수익 예측이 아닙니다."
    },
    separation: view.separation ?? null,
    /* 값 자체는 전략이 이미 마스킹합니다 — P1 이 소유자/뷰어를 구분할 수 있게 표시만 옮깁니다(곰뎅 경미 3). */
    privacy: view.freedom?.privacy
      ?? (view.scope ? { amountsVisible: view.scope === "owner", scope: view.scope } : null),
    notes: [
      "화면 소유자는 P1 입니다. 이 브리지는 데이터 계약만 바꿉니다.",
      "제휴·협업은 P1 에 전용 분류가 없어 '신규 사업'으로 표시하고 원래 이름을 라벨로 남깁니다.",
      "결정 결과 '판단 보류(unknown)'는 P1 적중률 분모에서 제외되도록 pending 으로 둡니다.",
      "월별 사업 손익 원장·시뮬레이터 지표 7종은 보류 — 합성값으로 채우지 않습니다."
    ]
  };
}
