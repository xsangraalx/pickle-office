/**
 * Pickle AI Village — VILLAGE-NIGHT-G | 경영·전략 시스템 묶음 뷰
 *
 * 4개 모듈을 한 번에 조립합니다. 화면이 한 번 호출하면 나머지는 각 모듈의 순수 함수가 계산합니다.
 *
 * 붙는 자리 (새 건물·새 대시보드를 만들지 않습니다)
 *   본사 오피스 `hq`            → 사업 기회 관리센터 + AI CEO 전략 자문 요약
 *   CEO 집무실 `hq` CEO 화면     → 의사결정 기록장 + AI CEO 전략 자문 전문
 *   수익관리센터 `revenue`       → 경제적 자유 시뮬레이터
 *
 * 포로리 V1.2-P1 은 이 파일을 import 해서 자기 화면에 얹으면 됩니다.
 * 이 모듈은 P1 파일을 수정하지 않습니다.
 */

import { buildStrategyAdvisory, createAdvisoryService } from "./advisory.mjs";
import { decisionAccuracy, dueReviews, normalizeDecisions } from "./decisions.mjs";
import { buildFreedomSimulation } from "./freedom.mjs";
import {
  LINK,
  METRIC_STATE,
  ORIGIN,
  isFiniteNumber,
  kstDateKey
} from "./constants.mjs";
import {
  normalizeOpportunities,
  opportunityQueue,
  partitionByOrigin,
  pipelineSummary,
  rankOpportunities,
  recentOpportunities
} from "./opportunities.mjs";

export const SCHEMA_VERSION = "1.0.0";
export const TASK_ID = "VILLAGE-NIGHT-G";

export const MOUNT_MAP = Object.freeze({
  hq: Object.freeze({ buildingId: "hq", sections: Object.freeze(["opportunities", "advisory_summary"]) }),
  hqCeo: Object.freeze({ buildingId: "hq", view: "ceo", sections: Object.freeze(["decisions", "advisory"]) }),
  revenue: Object.freeze({ buildingId: "revenue", sections: Object.freeze(["freedom"]) })
});

const sharedService = createAdvisoryService();

/**
 * @param {object} dataset  실제 수집기가 채운 데이터. 비어 있으면 전부 `미연동`.
 * @param {object} context  now·scope·viewer·connection·advisoryService
 */
export function buildStrategyView(dataset = {}, context = {}) {
  const now = isFiniteNumber(context.now) ? context.now : Date.now();
  const today = context.today ?? kstDateKey(now);
  const scope = context.scope === "owner" ? "owner" : "viewer";

  const opportunityResult = normalizeOpportunities(
    context.opportunities ?? dataset.opportunities ?? [],
    { now, today }
  );
  const decisionResult = normalizeDecisions(
    context.decisions ?? dataset.decisions ?? [],
    { now, today }
  );

  const groups = partitionByOrigin(opportunityResult.items);
  const ranked = rankOpportunities(opportunityResult.items);
  const queue = opportunityQueue(opportunityResult.items, { now, today });
  const summary = pipelineSummary(opportunityResult.items, { now, today });
  const accuracy = decisionAccuracy(decisionResult.items);
  const reviews = dueReviews(decisionResult.items);

  const freedom = buildFreedomSimulation({
    months: context.months ?? dataset.months,
    revenueCurrent: context.revenueCurrent ?? dataset.revenueCurrent,
    revenuePrevious: context.revenuePrevious ?? dataset.revenuePrevious,
    mandalartGoals: context.mandalartGoals ?? dataset.mandalartGoals,
    livingExpenseMonthly: context.livingExpenseMonthly ?? dataset.livingExpenseMonthly,
    targetSalaryMonthly: context.targetSalaryMonthly ?? dataset.targetSalaryMonthly,
    hoursWorkedMonthly: context.hoursWorkedMonthly ?? dataset.hoursWorkedMonthly,
    weeklyCoreHours: context.weeklyCoreHours ?? dataset.weeklyCoreHours,
    simulatedBusinessNet: context.simulatedBusinessNet ?? dataset.simulatedBusinessNet,
    revenueFreedom: context.revenueFreedom ?? dataset.revenueFreedom,
    scenarios: context.scenarios ?? dataset.scenarios,
    target: context.target ?? dataset.target,
    scope
  });

  const advisoryInput = {
    now,
    today,
    briefing: context.briefing ?? dataset.briefing ?? null,
    schedule: context.schedule ?? dataset.schedule ?? null,
    staff: context.staff ?? dataset.staff ?? [],
    tasks: context.tasks ?? dataset.tasks ?? [],
    bottlenecks: context.bottlenecks ?? dataset.bottlenecks ?? [],
    campaigns: context.campaigns ?? dataset.campaigns ?? [],
    keywordChallengeRanks: context.keywordChallengeRanks ?? dataset.keywordChallengeRanks ?? [],
    revenueCurrent: context.revenueCurrent ?? dataset.revenueCurrent ?? null,
    revenuePrevious: context.revenuePrevious ?? dataset.revenuePrevious ?? null,
    opportunities: opportunityResult.items,
    decisions: decisionResult.items,
    revenue: freedom,
    goals: context.goals ?? dataset.goals ?? [],
    existingAutomations: context.existingAutomations ?? dataset.existingAutomations ?? []
  };
  const service = context.advisoryService ?? sharedService;
  const advisory = service.run(advisoryInput);

  const hasOpportunitySource = opportunityResult.items.length > 0;
  const hasDecisionSource = decisionResult.items.length > 0;
  const separation = Object.freeze({
    opportunities: Object.freeze({
      actual: groups.actual.length,
      aiRecommended: groups.aiRecommended.length
    }),
    decisions: Object.freeze({
      actual: decisionResult.items.filter(item => item.origin === ORIGIN.ACTUAL).length,
      aiProposal: decisionResult.items.filter(item => item.origin !== ORIGIN.ACTUAL).length
    }),
    advisory: Object.freeze({
      actual: advisory.items.filter(item => item.origin === ORIGIN.ACTUAL).length,
      derived: advisory.items.filter(item => item.origin === ORIGIN.DERIVED).length,
      aiRecommended: advisory.items.filter(item => item.origin === ORIGIN.AI_RECOMMENDED).length,
      assumption: advisory.items.filter(item => item.origin === ORIGIN.ASSUMPTION).length
    }),
    note: "실제 기록과 AI 추천은 같은 합계로 더하지 않습니다."
  });

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    generatedAt: new Date(now).toISOString(),
    today,
    scope,
    mount: MOUNT_MAP,
    dataIntegration: {
      opportunities: hasOpportunitySource ? (context.connection ?? LINK.PARTIAL) : LINK.NOT_CONNECTED,
      decisions: hasDecisionSource ? (context.connection ?? LINK.PARTIAL) : LINK.NOT_CONNECTED,
      freedom: freedom.dataIntegration,
      advisory: advisory.dataBasis
    },
    opportunities: Object.freeze({
      items: Object.freeze(opportunityResult.items),
      actual: groups.actual,
      aiRecommended: groups.aiRecommended,
      ranked: Object.freeze(ranked),
      queue: Object.freeze(queue),
      recent: Object.freeze(recentOpportunities(opportunityResult.items, { now, today, days: context.historyDays ?? 120 })),
      summary,
      errors: Object.freeze(opportunityResult.errors),
      warnings: Object.freeze(opportunityResult.warnings),
      scoreBasis: Object.freeze({ note: "비교용 점수입니다. 수익 예측이 아닙니다." })
    }),
    decisions: Object.freeze({
      items: Object.freeze(decisionResult.items),
      actual: Object.freeze(decisionResult.items.filter(item => item.origin === ORIGIN.ACTUAL)),
      aiProposals: Object.freeze(decisionResult.items.filter(item => item.origin !== ORIGIN.ACTUAL)),
      dueReviews: Object.freeze(reviews),
      accuracy,
      errors: Object.freeze(decisionResult.errors),
      warnings: Object.freeze(decisionResult.warnings)
    }),
    advisory,
    freedom,
    separation,
    status: Object.freeze({
      level: levelOf({ hasOpportunitySource, hasDecisionSource, advisory, freedom }),
      label: labelOf({ hasOpportunitySource, hasDecisionSource, advisory, freedom })
    })
  });
}

function levelOf({ hasOpportunitySource, hasDecisionSource, advisory, freedom }) {
  const sources = [
    hasOpportunitySource,
    hasDecisionSource,
    advisory.items.length > 0,
    freedom.dataIntegration === LINK.CONNECTED
  ].filter(Boolean).length;
  if (sources === 0) return METRIC_STATE.NOT_CONNECTED;
  if (sources === 4) return METRIC_STATE.OK;
  return METRIC_STATE.PARTIAL;
}

function labelOf(input) {
  const level = levelOf(input);
  if (level === METRIC_STATE.NOT_CONNECTED) return "미연동 — 수집된 기록이 없습니다";
  if (level === METRIC_STATE.OK) return "4개 모듈 모두 연결";
  return "일부 연결 — 비어 있는 값은 계산하지 않습니다";
}

/** 공개 투영 — 제목·금액·회고 내용 없이 개수와 상태만. */
export function buildStrategyPublicView(view) {
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    generatedAt: view.generatedAt,
    status: view.status,
    opportunities: Object.freeze({
      count: view.opportunities.items.length,
      actual: view.opportunities.actual.length,
      aiRecommended: view.opportunities.aiRecommended.length,
      open: view.opportunities.summary.openCount,
      state: view.dataIntegration.opportunities
    }),
    decisions: Object.freeze({
      count: view.decisions.accuracy.total,
      actual: view.decisions.accuracy.actual,
      aiProposal: view.decisions.accuracy.aiProposal,
      pendingReviews: view.decisions.dueReviews.length,
      state: view.dataIntegration.decisions
    }),
    advisory: Object.freeze({
      risk: view.advisory.summary.risk,
      warn: view.advisory.summary.warn,
      sections: Object.freeze(Object.fromEntries(
        Object.entries(view.advisory.sections).map(([key, items]) => [key, items.length])
      )),
      mode: view.advisory.mode
    }),
    freedom: Object.freeze({
      dataBasis: view.freedom.dataBasis,
      state: view.freedom.dataIntegration,
      metrics: Object.freeze(Object.fromEntries(
        Object.entries(view.freedom.metrics).map(([key, metric]) => [key, metric.state])
      ))
    }),
    separation: view.separation,
    valuesExposed: false
  });
}

/** 화면이 쓰는 빈 뷰 — 수집 전에도 오류 없이 그립니다. */
export function emptyStrategyView(context = {}) {
  return buildStrategyView({}, { ...context, advisoryService: createAdvisoryService() });
}
