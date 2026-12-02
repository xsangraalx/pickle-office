/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 본사 오피스 & CEO 집무실
 * Version: 0.1.0
 *
 * 기존 `hq` 건물 패널 안쪽 화면 3개를 데이터로 만듭니다.
 *   1. 사업 기회 관리 — 광고·공동구매·대행·신규 사업 제안을 같은 잣대로 비교
 *   2. 의사결정 기록장 — 결정 이유·예상 결과·실제 결과·30일/90일 회고
 *   3. AI CEO 전략 자문 — 수익·일정·목표·업무 병목·신규 기회를 한 뷰로 종합
 *
 * - 새 건물·새 대시보드를 만들지 않습니다(마운트는 기존 hq 패널 내부).
 * - 유료 AI API 를 부르지 않습니다. 자문은 **규칙 기반 신호**이고, AI 해석이
 *   필요한 부분은 `aiAdvisor.status = NOT_CONNECTED` 로 남겨 호출자가 연결합니다.
 * - 값이 없는 지표는 0 이 아니라 null + `미연동` 입니다.
 */

import { buildCeoAdvisorySignals } from "../../integration/daily-ops/freedom-simulator.mjs";
import {
  LINK,
  METRIC_STATE,
  OPPORTUNITY_KIND,
  OPPORTUNITY_KIND_LABEL,
  OPPORTUNITY_STATUS,
  DECISION_OUTCOME,
  REVIEW_HORIZON_DAYS,
  FREEDOM_TARGET,
  isFiniteNumber,
  percent,
  round,
  parseDateKey,
  kstDateKey
} from "./constants.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "P1-01";

export const OFFICE_ERROR = Object.freeze({
  INVALID: "OPPORTUNITY_INVALID",
  ID_DUPLICATE: "OPPORTUNITY_ID_DUPLICATE",
  KIND_INVALID: "OPPORTUNITY_KIND_INVALID",
  STATUS_INVALID: "OPPORTUNITY_STATUS_INVALID",
  AMOUNT_INVALID: "OPPORTUNITY_AMOUNT_INVALID",
  HOURS_INVALID: "OPPORTUNITY_HOURS_INVALID",
  PROBABILITY_INVALID: "OPPORTUNITY_PROBABILITY_INVALID",
  DECISION_INVALID: "DECISION_INVALID",
  DECISION_ID_DUPLICATE: "DECISION_ID_DUPLICATE",
  DECISION_DATE_INVALID: "DECISION_DATE_INVALID",
  DECISION_OUTCOME_INVALID: "DECISION_OUTCOME_INVALID"
});

/** 비교 점수 가중치 — 화면에 같은 문구로 표시합니다. */
export const SCORE_WEIGHTS = Object.freeze({
  hourlyYield: 0.5,
  netProfit: 0.3,
  probability: 0.2
});

/** 시간당 이익·순이익 만점 기준(비교용). 실제 목표값이 아닙니다. */
export const SCORE_SCALE = Object.freeze({
  hourlyYield: 100_000,
  netProfit: 5_000_000
});

const OPPORTUNITY_STATUSES = Object.freeze(Object.values(OPPORTUNITY_STATUS));
const OPPORTUNITY_KINDS = Object.freeze(Object.values(OPPORTUNITY_KIND));
const OUTCOMES = Object.freeze(Object.values(DECISION_OUTCOME));

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.trim() !== "";
const text = value => (isText(value) ? String(value).trim() : null);
const day = 86400000;

function scoreOf(candidate) {
  const yieldPart = isFiniteNumber(candidate.hourlyYield)
    ? Math.max(0, Math.min(1, candidate.hourlyYield / SCORE_SCALE.hourlyYield))
    : 0;
  const profitPart = isFiniteNumber(candidate.netProfit)
    ? Math.max(0, Math.min(1, candidate.netProfit / SCORE_SCALE.netProfit))
    : 0;
  const probabilityPart = isFiniteNumber(candidate.probability) ? candidate.probability : 0.5;
  const weighted = yieldPart * SCORE_WEIGHTS.hourlyYield
    + profitPart * SCORE_WEIGHTS.netProfit
    + probabilityPart * SCORE_WEIGHTS.probability;
  return round(weighted * 100, 1);
}

/**
 * 사업 기회 정규화.
 * 금액은 원(KRW) 단위이고, 비용을 빼기 전 매출과 투입 시간을 함께 받습니다.
 */
export function normalizeOpportunities(items, options = {}) {
  const errors = [];
  const warnings = [];
  const out = [];
  const push = (code, path, detail = null) => errors.push({ code, path, detail });
  const seen = new Set();
  const today = options.today ?? kstDateKey(options.now ?? Date.now());

  if (items === undefined || items === null) return { ok: true, errors, warnings, items: out };
  if (!Array.isArray(items)) {
    push(OFFICE_ERROR.INVALID, "$.opportunities");
    return { ok: false, errors, warnings, items: out };
  }

  items.forEach((item, index) => {
    const path = `$.opportunities[${index}]`;
    if (!isObject(item)) {
      push(OFFICE_ERROR.INVALID, path);
      return;
    }
    const id = text(item.id);
    if (!id) push(OFFICE_ERROR.INVALID, `${path}.id`);
    else if (seen.has(id)) push(OFFICE_ERROR.ID_DUPLICATE, `${path}.id`, id);
    else seen.add(id);

    const title = text(item.title);
    if (!title) push(OFFICE_ERROR.INVALID, `${path}.title`);
    if (!OPPORTUNITY_KINDS.includes(item.kind)) {
      push(OFFICE_ERROR.KIND_INVALID, `${path}.kind`, item.kind ?? null);
    }
    const status = item.status ?? OPPORTUNITY_STATUS.DRAFT;
    if (!OPPORTUNITY_STATUSES.includes(status)) {
      push(OFFICE_ERROR.STATUS_INVALID, `${path}.status`, status);
    }

    const expectedRevenue = item.expected_revenue ?? item.expectedRevenue ?? null;
    const cost = item.cost ?? 0;
    const hours = item.estimated_hours ?? item.estimatedHours ?? null;
    for (const [name, value] of [["expected_revenue", expectedRevenue], ["cost", cost]]) {
      if (value !== null && (!isFiniteNumber(value) || value < 0)) {
        push(OFFICE_ERROR.AMOUNT_INVALID, `${path}.${name}`, value);
      }
    }
    if (hours !== null && (!isFiniteNumber(hours) || hours <= 0)) {
      push(OFFICE_ERROR.HOURS_INVALID, `${path}.estimated_hours`, hours);
    }
    if (item.probability !== undefined && item.probability !== null
      && (!isFiniteNumber(item.probability) || item.probability < 0 || item.probability > 1)) {
      push(OFFICE_ERROR.PROBABILITY_INVALID, `${path}.probability`, item.probability);
    }
    const due = text(item.due);
    if (due && parseDateKey(due) === null) push(OFFICE_ERROR.INVALID, `${path}.due`, due);

    const netProfit = isFiniteNumber(expectedRevenue) && isFiniteNumber(cost)
      ? expectedRevenue - cost
      : null;
    const hourlyYield = isFiniteNumber(netProfit) && isFiniteNumber(hours)
      ? round(netProfit / hours, 0)
      : null;
    const roi = isFiniteNumber(netProfit) && isFiniteNumber(cost) && cost > 0
      ? round((netProfit / cost) * 100, 1)
      : null;
    const probability = isFiniteNumber(item.probability) ? item.probability : null;

    const candidate = {
      id: id ?? null,
      title: title ?? "",
      kind: item.kind ?? null,
      kindLabel: OPPORTUNITY_KIND_LABEL[item.kind] ?? null,
      status,
      source: text(item.source),
      owner: text(item.owner),
      expectedRevenue: isFiniteNumber(expectedRevenue) ? expectedRevenue : null,
      cost: isFiniteNumber(cost) ? cost : null,
      netProfit,
      estimatedHours: isFiniteNumber(hours) ? hours : null,
      hourlyYield,
      roi,
      probability,
      due,
      overdue: Boolean(due && today && due < today && status === OPPORTUNITY_STATUS.ACTIVE),
      memo: text(item.memo),
      linkedGoalId: text(item.linked_goal_id) ?? null,
      dataState: isFiniteNumber(expectedRevenue) && isFiniteNumber(hours)
        ? METRIC_STATE.OK
        : METRIC_STATE.PARTIAL,
      score: scoreOf({ hourlyYield, netProfit, probability })
    };
    if (candidate.dataState === METRIC_STATE.PARTIAL) {
      warnings.push({
        code: "OPPORTUNITY_PARTIAL",
        path,
        detail: "예상 수익 또는 투입 시간이 없어 비교 점수가 낮게 잡힙니다."
      });
    }
    out.push(candidate);
  });

  return { ok: errors.length === 0, errors, warnings, items: out };
}

/** 순위 비교 — 점수 → 시간당 이익 → 순이익 순. 사유를 함께 남깁니다. */
export function compareOpportunities(items) {
  const active = items.filter(item => item.status !== OPPORTUNITY_STATUS.REJECTED);
  const ranked = [...active].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if ((b.hourlyYield ?? -1) !== (a.hourlyYield ?? -1)) return (b.hourlyYield ?? -1) - (a.hourlyYield ?? -1);
    return (b.netProfit ?? -1) - (a.netProfit ?? -1);
  });
  return ranked.map((item, index) => {
    const reasons = [];
    if (index === 0) reasons.push("종합 1위");
    if (isFiniteNumber(item.hourlyYield) && item.hourlyYield >= SCORE_SCALE.hourlyYield) {
      reasons.push("시간당 이익 기준 이상");
    }
    if (isFiniteNumber(item.roi) && item.roi >= 100) reasons.push("투입 비용 대비 2배 이상");
    if (item.dataState === METRIC_STATE.PARTIAL) reasons.push("값 일부 미입력");
    return Object.freeze({ rank: index + 1, ...item, reasons });
  });
}

/** 이번 주에 볼 만한 기회 — 마감 임박·진행 중 우선. */
export function opportunityQueue(items, options = {}) {
  const today = options.today ?? kstDateKey(options.now ?? Date.now());
  return items
    .filter(item => item.status === OPPORTUNITY_STATUS.ACTIVE || item.status === OPPORTUNITY_STATUS.REVIEW)
    .map(item => {
      let urgency = 3;
      if (item.overdue) urgency = 0;
      else if (item.due && today) {
        const gap = Math.round((parseDateKey(item.due) - parseDateKey(today)) / day);
        if (gap <= 3) urgency = 1;
        else if (gap <= 7) urgency = 2;
      }
      return { ...item, urgency };
    })
    .sort((a, b) => a.urgency - b.urgency || b.score - a.score)
    .map(item => Object.freeze(item));
}

/** 의사결정 기록 정규화 — 30일·90일 회고 시점을 함께 계산합니다. */
export function normalizeDecisions(items, options = {}) {
  const errors = [];
  const warnings = [];
  const out = [];
  const push = (code, path, detail = null) => errors.push({ code, path, detail });
  const seen = new Set();
  const now = isFiniteNumber(options.now) ? options.now : Date.now();
  const today = kstDateKey(now);

  if (items === undefined || items === null) return { ok: true, errors, warnings, items: out };
  if (!Array.isArray(items)) {
    push(OFFICE_ERROR.DECISION_INVALID, "$.decisions");
    return { ok: false, errors, warnings, items: out };
  }

  items.forEach((item, index) => {
    const path = `$.decisions[${index}]`;
    if (!isObject(item)) {
      push(OFFICE_ERROR.DECISION_INVALID, path);
      return;
    }
    const id = text(item.id);
    if (!id) push(OFFICE_ERROR.DECISION_INVALID, `${path}.id`);
    else if (seen.has(id)) push(OFFICE_ERROR.DECISION_ID_DUPLICATE, `${path}.id`, id);
    else seen.add(id);
    const title = text(item.title);
    if (!title) push(OFFICE_ERROR.DECISION_INVALID, `${path}.title`);
    const decidedAt = text(item.decided_at ?? item.decidedAt);
    const decidedTime = parseDateKey(decidedAt);
    if (decidedTime === null) push(OFFICE_ERROR.DECISION_DATE_INVALID, `${path}.decided_at`, decidedAt);
    const outcome = item.outcome ?? DECISION_OUTCOME.PENDING;
    if (!OUTCOMES.includes(outcome)) {
      push(OFFICE_ERROR.DECISION_OUTCOME_INVALID, `${path}.outcome`, outcome);
    }
    if (!text(item.reason)) warnings.push({ code: "DECISION_REASON_EMPTY", path: `${path}.reason` });

    const reviews = {};
    for (const horizon of REVIEW_HORIZON_DAYS) {
      const key = `review_${horizon}`;
      const record = isObject(item[key]) ? item[key] : {};
      const dueAt = decidedTime === null ? null : kstDateKey(decidedTime + horizon * day);
      const recordedNote = text(record.note);
      reviews[horizon] = {
        dueAt,
        note: recordedNote,
        recordedAt: text(record.recorded_at) ?? null,
        due: Boolean(dueAt && today && dueAt <= today && !recordedNote),
        overdueDays: dueAt && today && dueAt <= today && !recordedNote
          ? Math.round((parseDateKey(today) - parseDateKey(dueAt)) / day)
          : 0
      };
    }

    out.push({
      id: id ?? null,
      title: title ?? "",
      decidedAt: decidedTime === null ? null : decidedAt,
      reason: text(item.reason),
      expectedResult: text(item.expected_result ?? item.expectedResult),
      actualResult: text(item.actual_result ?? item.actualResult),
      outcome,
      linkedOpportunityId: text(item.opportunity_id) ?? null,
      linkedGoalId: text(item.linked_goal_id) ?? null,
      reviews,
      reviewDue: Object.values(reviews).some(review => review.due),
      dataState: decidedTime === null ? METRIC_STATE.PARTIAL : METRIC_STATE.OK
    });
  });

  return { ok: errors.length === 0, errors, warnings, items: out };
}

/** 회고가 밀린 결정 — 오래된 것부터. */
export function dueReviews(decisions, options = {}) {
  const list = [];
  for (const decision of decisions) {
    for (const horizon of REVIEW_HORIZON_DAYS) {
      const review = decision.reviews?.[horizon];
      if (review?.due) {
        list.push(Object.freeze({
          decisionId: decision.id,
          title: decision.title,
          horizon,
          dueAt: review.dueAt,
          overdueDays: review.overdueDays
        }));
      }
    }
  }
  return list.sort((a, b) => b.overdueDays - a.overdueDays);
}

/** 결정 적중률 — 결과가 기록된 결정만 셉니다(미기록은 분모에서 제외). */
export function decisionScores(decisions) {
  const settled = decisions.filter(decision => decision.outcome !== DECISION_OUTCOME.PENDING);
  const success = settled.filter(decision => decision.outcome === DECISION_OUTCOME.SUCCESS).length;
  const mixed = settled.filter(decision => decision.outcome === DECISION_OUTCOME.MIXED).length;
  const fail = settled.filter(decision => decision.outcome === DECISION_OUTCOME.FAIL).length;
  return {
    total: decisions.length,
    settled: settled.length,
    pending: decisions.length - settled.length,
    success,
    mixed,
    fail,
    successRate: percent(success, settled.length),
    partialRate: percent(mixed, settled.length)
  };
}

const SEVERITY = Object.freeze({ INFO: "info", WARN: "warn", RISK: "risk" });

/** 꼬미 긴급 신호(high/medium/info) → 이 뷰의 심각도. */
const K_SEVERITY = Object.freeze({ high: SEVERITY.RISK, medium: SEVERITY.WARN, info: SEVERITY.INFO });

/**
 * 꼬미 K3 의 `buildCeoAdvisorySignals` 를 그대로 불러 중복 구현을 피합니다.
 * 수익 감소·마감 임박·키워드 순위 하락만 가져오고, 병목·기회는 이 모듈이 더 자세히 봅니다.
 */
function kModuleSignals(input) {
  const raw = buildCeoAdvisorySignals({
    revenueCurrent: input.revenueCurrent ?? null,
    revenuePrevious: input.revenuePrevious ?? null,
    campaigns: input.campaigns ?? [],
    keywordChallengeRanks: input.keywordChallengeRanks ?? [],
    bottlenecks: [],
    opportunities: []
  });
  return raw.map(item => signal(
    `K_${String(item.type ?? "signal").toUpperCase()}`,
    K_SEVERITY[item.severity] ?? SEVERITY.INFO,
    item.message ?? item.type ?? "신호",
    "꼬미 VILLAGE-V1.2-K 모듈이 계산한 신호입니다.",
    item
  ));
}

function signal(code, severity, title, detail, evidence = null) {
  return Object.freeze({ code, severity, title, detail, evidence });
}

/**
 * AI CEO 전략 자문 뷰.
 *
 * 입력은 다른 P1 모듈의 **이미 계산된 뷰**입니다(중복 계산 금지).
 *   revenue      — 수익관리센터 경제적 자유 뷰
 *   goals        — 만다라트/Life Planner 진행(overall)
 *   schedule     — { upcoming: [{title, dueAt, hours?}], committedHours }
 *   bottlenecks  — [{ title, kind, waitingDays }]
 *   opportunities / decisions — normalize 결과 items
 *
 * 여기서 AI 를 부르지 않습니다. 신호(규칙)만 만들고, AI 해석이 필요한 자리는
 * `aiAdvisor` 에 요청서만 담아 둡니다(호출자는 유료 API 없이도 이 뷰를 씁니다).
 */
export function buildAdvisory(input = {}) {
  const signals = kModuleSignals(input);
  const revenue = input.revenue ?? null;
  const goals = input.goals ?? null;
  const schedule = input.schedule ?? {};
  const bottlenecks = Array.isArray(input.bottlenecks) ? input.bottlenecks : [];
  const opportunities = Array.isArray(input.opportunities) ? input.opportunities : [];
  const decisions = Array.isArray(input.decisions) ? input.decisions : [];

  const net = revenue?.metrics?.monthlyNetProfit?.value ?? null;
  const target = FREEDOM_TARGET.monthlyNetProfit;

  if (!revenue || revenue.dataIntegration === LINK.NOT_CONNECTED || !isFiniteNumber(net)) {
    signals.push(signal(
      "REVENUE_NOT_CONNECTED",
      SEVERITY.WARN,
      "수익 데이터가 아직 연결되지 않았습니다",
      "월 순이익을 모르면 자문의 수익 판단은 비워 둡니다. 수익관리센터 원본 연결이 먼저입니다.",
      { state: revenue?.dataIntegration ?? LINK.NOT_CONNECTED }
    ));
  } else {
    const rate = percent(net, target);
    if (isFiniteNumber(rate) && rate < 30) {
      signals.push(signal(
        "REVENUE_GAP",
        SEVERITY.RISK,
        `2031 목표의 ${rate}% 수준입니다`,
        `월 순이익 ${Math.round(net).toLocaleString("ko-KR")}원 — 목표 ${target.toLocaleString("ko-KR")}원까지 여유가 큽니다. 반복 수익 상품을 먼저 늘리는 편이 빠릅니다.`,
        { net, target, rate }
      ));
    } else if (isFiniteNumber(rate)) {
      signals.push(signal(
        "REVENUE_ON_TRACK",
        SEVERITY.INFO,
        `2031 목표의 ${rate}% 수준입니다`,
        "현재 속도를 유지하면 목표 구간에 들어옵니다. 비용 구조만 고정해 두세요.",
        { net, target, rate }
      ));
    }
    if (isFiniteNumber(revenue.metrics?.recurringShare?.value)
      && revenue.metrics.recurringShare.value < 20) {
      signals.push(signal(
        "LOW_RECURRING",
        SEVERITY.WARN,
        "반복 수익 비중이 낮습니다",
        "반복 수익이 20% 아래면 월마다 처음부터 다시 버는 구조입니다.",
        { recurringShare: revenue.metrics.recurringShare.value }
      ));
    }
  }

  if (isFiniteNumber(schedule.committedHours) && schedule.committedHours > FREEDOM_TARGET.weeklyCoreHours * 1.5) {
    signals.push(signal(
      "SCHEDULE_OVERLOAD",
      SEVERITY.RISK,
      "이번 주 업무 시간이 목표(주 20시간)를 크게 넘습니다",
      `약속된 업무 ${Math.round(schedule.committedHours)}시간 — 핵심 업무만 남기고 나머지는 다음 주로 미루는 편이 낫습니다.`,
      { committedHours: schedule.committedHours, target: FREEDOM_TARGET.weeklyCoreHours }
    ));
  }

  const upcoming = Array.isArray(schedule.upcoming) ? schedule.upcoming : [];
  if (upcoming.length > 0) {
    signals.push(signal(
      "SCHEDULE_UPCOMING",
      SEVERITY.INFO,
      `이번 주 마감 ${upcoming.length}건`,
      upcoming.slice(0, 3).map(item => item.title).filter(Boolean).join(" · "),
      { count: upcoming.length }
    ));
  }

  if (goals) {
    const coverage = isFiniteNumber(goals.coverage) ? goals.coverage : null;
    const score = isFiniteNumber(goals.score) ? goals.score : null;
    if (coverage !== null && coverage < 0.5) {
      signals.push(signal(
        "GOAL_COVERAGE_LOW",
        SEVERITY.WARN,
        "목표 절반 이상이 아직 측정되지 않았습니다",
        "측정되지 않은 목표는 달성률에 잡히지 않습니다. 지표를 붙일 목표부터 정하세요.",
        { coverage, score }
      ));
    } else if (score !== null) {
      signals.push(signal(
        "GOAL_PROGRESS",
        SEVERITY.INFO,
        `연간 목표 진행 ${Math.round(score)}%`,
        "진행률은 검증된 기록만 반영합니다.",
        { score, coverage }
      ));
    }
  }

  for (const item of bottlenecks.slice(0, 3)) {
    signals.push(signal(
      "BOTTLENECK",
      item.waitingDays >= 3 ? SEVERITY.RISK : SEVERITY.WARN,
      `병목: ${item.title}`,
      item.waitingDays >= 3
        ? `${item.waitingDays}일째 멈춰 있습니다. 담당 직원에게 지시를 내리거나 보류로 내리세요.`
        : "진행이 더뎌지고 있습니다.",
      { kind: item.kind ?? null, waitingDays: item.waitingDays ?? null }
    ));
  }

  const top = compareOpportunities(opportunities)[0] ?? null;
  if (top) {
    signals.push(signal(
      "TOP_OPPORTUNITY",
      SEVERITY.INFO,
      `신규 기회 1순위: ${top.title}`,
      isFiniteNumber(top.hourlyYield)
        ? `예상 시간당 이익 ${Math.round(top.hourlyYield).toLocaleString("ko-KR")}원 · 순이익 ${Math.round(top.netProfit ?? 0).toLocaleString("ko-KR")}원`
        : "값이 일부 비어 있습니다. 예상 수익·투입 시간을 채우면 비교가 정확해집니다.",
      { opportunityId: top.id, score: top.score }
    ));
  }

  const pendingReviews = dueReviews(decisions);
  if (pendingReviews.length > 0) {
    signals.push(signal(
      "DECISION_REVIEW_DUE",
      SEVERITY.WARN,
      `회고할 결정 ${pendingReviews.length}건`,
      "30일·90일 회고가 비어 있습니다. 결과를 적어야 다음 결정이 좋아집니다.",
      { items: pendingReviews.slice(0, 5) }
    ));
  }

  const order = { risk: 0, warn: 1, info: 2 };
  const ranked = [...signals].sort((a, b) => order[a.severity] - order[b.severity]);

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    generatedAt: new Date(isFiniteNumber(input.now) ? input.now : Date.now()).toISOString(),
    summary: {
      risk: ranked.filter(item => item.severity === SEVERITY.RISK).length,
      warn: ranked.filter(item => item.severity === SEVERITY.WARN).length,
      info: ranked.filter(item => item.severity === SEVERITY.INFO).length
    },
    signals: ranked,
    topActions: ranked.filter(item => item.severity !== SEVERITY.INFO).slice(0, 3),
    scope: {
      revenue: revenue ? revenue.dataIntegration ?? null : null,
      goals: goals ? goals.dataIntegration ?? null : null,
      schedule: upcoming.length > 0 ? LINK.MANUAL : LINK.NOT_CONNECTED,
      bottlenecks: bottlenecks.length > 0 ? LINK.MANUAL : LINK.NOT_CONNECTED,
      opportunities: opportunities.length > 0 ? LINK.MANUAL : LINK.NOT_CONNECTED,
      kModule: LINK.CONNECTED
    },
    aiAdvisor: Object.freeze({
      status: LINK.NOT_CONNECTED,
      reason: "유료 AI API 를 쓰지 않습니다. 자문 문장이 필요하면 연결된 AI 에 아래 요청서를 넘깁니다.",
      request: Object.freeze({
        task: "CEO_STRATEGY_ADVISORY",
        inputs: ranked.map(item => ({ code: item.code, severity: item.severity, evidence: item.evidence })),
        constraints: Object.freeze(["비용 0원", "확인되지 않은 수치는 쓰지 않기", "실행은 하지 않고 제안만"])
      })
    })
  });
}

/** 본사 오피스 뷰 — 패널 한 화면이 쓰는 최종 묶음. */
export function buildOfficeCeoView(dataset = {}, context = {}) {
  const now = isFiniteNumber(context.now) ? context.now : Date.now();
  const opportunities = normalizeOpportunities(
    context.opportunities ?? dataset.opportunities ?? [],
    { now }
  );
  const decisions = normalizeDecisions(
    context.decisions ?? dataset.decisions ?? [],
    { now }
  );
  const ranked = compareOpportunities(opportunities.items);
  const advisory = buildAdvisory({
    ...context.advisory,
    now,
    revenue: context.revenue ?? null,
    goals: context.goals ?? null,
    opportunities: opportunities.items,
    decisions: decisions.items
  });
  const hasSource = opportunities.items.length > 0 || decisions.items.length > 0;

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: hasSource
      ? (context.connection ?? LINK.MANUAL)
      : LINK.NOT_CONNECTED,
    opportunities: {
      items: opportunities.items,
      ranked,
      queue: opportunityQueue(opportunities.items, { now }),
      totals: Object.freeze({
        count: opportunities.items.length,
        active: opportunities.items.filter(item => item.status === OPPORTUNITY_STATUS.ACTIVE).length,
        review: opportunities.items.filter(item => item.status === OPPORTUNITY_STATUS.REVIEW).length,
        expectedRevenue: opportunities.items.reduce((sum, item) => sum + (item.expectedRevenue ?? 0), 0),
        expectedNetProfit: opportunities.items.reduce((sum, item) => sum + (item.netProfit ?? 0), 0),
        hours: opportunities.items.reduce((sum, item) => sum + (item.estimatedHours ?? 0), 0)
      }),
      errors: opportunities.errors,
      warnings: opportunities.warnings
    },
    decisions: {
      items: decisions.items,
      dueReviews: dueReviews(decisions.items),
      scores: decisionScores(decisions.items),
      errors: decisions.errors,
      warnings: decisions.warnings
    },
    advisory,
    scoreBasis: Object.freeze({
      weights: SCORE_WEIGHTS,
      scale: SCORE_SCALE,
      note: "비교용 점수입니다. 실제 수익 예측이 아닙니다."
    })
  });
}

/** 공개 투영 — 제목·금액·회고 내용 없이 개수와 상태만. */
export function buildOfficeCeoPublicView(view) {
  const connected = view.dataIntegration !== LINK.NOT_CONNECTED;
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: view.dataIntegration,
    opportunities: Object.freeze({
      count: connected ? view.opportunities.totals.count : null,
      active: connected ? view.opportunities.totals.active : null,
      state: connected ? METRIC_STATE.PARTIAL : METRIC_STATE.NOT_CONNECTED
    }),
    decisions: Object.freeze({
      count: connected ? view.decisions.scores.total : null,
      pendingReviews: connected ? view.decisions.dueReviews.length : null,
      state: connected ? METRIC_STATE.PARTIAL : METRIC_STATE.NOT_CONNECTED
    }),
    advisory: Object.freeze({
      risk: connected ? view.advisory.summary.risk : null,
      warn: connected ? view.advisory.summary.warn : null,
      state: connected ? METRIC_STATE.OK : METRIC_STATE.NOT_CONNECTED
    }),
    valuesExposed: false
  });
}
