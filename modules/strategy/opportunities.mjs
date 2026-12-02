/**
 * Pickle AI Village — VILLAGE-NIGHT-G | 1. 사업 기회 관리센터
 *
 * 본사 오피스(`hq`) 패널 안쪽에 붙는 독립 모듈입니다.
 * 공동구매·광고/협찬·마케팅 대행·신규 사업 아이디어·제휴/협업 5분류를 **같은 잣대**로
 * 비교하되, 실제로 들어온 제안(`actual`)과 AI가 추천한 아이디어(`ai_recommended`)를
 * 섞지 않습니다. 화면·집계·순위가 모두 `origin` 별로 나뉩니다.
 *
 * 원칙
 *  - 금액·시간이 없으면 0 이 아니라 null 이고, 비교 점수에서 빠집니다(0 으로 깎지 않음).
 *  - `actual` 은 근거(원본 링크 또는 evidence 참조)가 없으면 오류입니다. 링크 없는 제안을
 *    실제 제안으로 올리지 않습니다.
 *  - `ai_recommended` 는 외부 원본 링크를 가질 수 없습니다. AI 가 만든 아이디어에
 *    실제 제안의 출처를 붙이면 구분이 무너지기 때문입니다.
 *  - 점수는 **비교용**입니다. 수익 예측이 아닙니다.
 *
 * 저장·네트워크·AI 호출이 없습니다. 입력은 이미 읽어 온 행(row)·레코드입니다.
 */

import { toContractStaffId, STAFF_IDS, SCENE_ONLY_STAFF_IDS, RESERVED_STAFF_IDS } from "../../contracts/shared-contract.mjs";
import {
  LINK,
  METRIC_STATE,
  ORIGIN,
  ORIGIN_LABEL,
  OPPORTUNITY_CATEGORY,
  OPPORTUNITY_CATEGORY_LABEL,
  OPPORTUNITY_CATEGORIES,
  OPPORTUNITY_CLOSED_STATUSES,
  OPPORTUNITY_OPEN_STATUSES,
  OPPORTUNITY_SCORE_SCALE,
  OPPORTUNITY_SCORE_WEIGHTS,
  OPPORTUNITY_STATUS,
  OPPORTUNITY_STATUS_LABEL,
  RECURRING_POTENTIAL,
  RECURRING_POTENTIAL_LABEL,
  RECURRING_SCORE,
  daysBetween,
  isFiniteNumber,
  isNonEmptyText,
  isPlainObject,
  kstDateKey,
  parseDateKey,
  round,
  textOrNull
} from "./constants.mjs";

export const SCHEMA_VERSION = "1.0.0";

export const OPPORTUNITY_ERROR = Object.freeze({
  INVALID: "OPPORTUNITY_INVALID",
  ID_DUPLICATE: "OPPORTUNITY_ID_DUPLICATE",
  CATEGORY_INVALID: "OPPORTUNITY_CATEGORY_INVALID",
  STATUS_INVALID: "OPPORTUNITY_STATUS_INVALID",
  ORIGIN_INVALID: "OPPORTUNITY_ORIGIN_INVALID",
  AMOUNT_INVALID: "OPPORTUNITY_AMOUNT_INVALID",
  HOURS_INVALID: "OPPORTUNITY_HOURS_INVALID",
  RECURRING_INVALID: "OPPORTUNITY_RECURRING_INVALID",
  PROBABILITY_INVALID: "OPPORTUNITY_PROBABILITY_INVALID",
  DATE_INVALID: "OPPORTUNITY_DATE_INVALID",
  OWNER_INVALID: "OPPORTUNITY_OWNER_INVALID",
  EVIDENCE_REQUIRED: "OPPORTUNITY_EVIDENCE_REQUIRED",
  SOURCE_LINK_NOT_ALLOWED: "OPPORTUNITY_SOURCE_LINK_NOT_ALLOWED",
  GOAL_ID_INVALID: "OPPORTUNITY_GOAL_ID_INVALID"
});

export const OPPORTUNITY_WARNING = Object.freeze({
  PARTIAL_VALUES: "OPPORTUNITY_PARTIAL_VALUES",
  OWNER_UNKNOWN: "OPPORTUNITY_OWNER_UNKNOWN",
  NO_DEADLINE: "OPPORTUNITY_NO_DEADLINE",
  NO_RECURRING: "OPPORTUNITY_NO_RECURRING"
});

const STATUS_SET = new Set(Object.values(OPPORTUNITY_STATUS));
const CATEGORY_SET = new Set(OPPORTUNITY_CATEGORIES);
const ORIGIN_SET = new Set([ORIGIN.ACTUAL, ORIGIN.AI_RECOMMENDED]);
const RECURRING_SET = new Set(Object.values(RECURRING_POTENTIAL));
const STAFF_SET = new Set([...STAFF_IDS, ...SCENE_ONLY_STAFF_IDS, ...RESERVED_STAFF_IDS]);
const GOAL_PATTERN = /^M\d{2}-(0[1-8])-(0[1-8])$/;

function scoreOf({ hourlyYield, netProfit, recurringScore, probability }) {
  /* 수익·시간이 둘 다 없으면 경제성 비교가 불가능합니다 — 반복 가능성만으로 점수를 만들지 않습니다. */
  if (!isFiniteNumber(hourlyYield) && !isFiniteNumber(netProfit)) return null;
  const parts = [
    [hourlyYield, OPPORTUNITY_SCORE_SCALE.hourlyYield, OPPORTUNITY_SCORE_WEIGHTS.hourlyYield],
    [netProfit, OPPORTUNITY_SCORE_SCALE.netProfit, OPPORTUNITY_SCORE_WEIGHTS.netProfit],
    [recurringScore, 1, OPPORTUNITY_SCORE_WEIGHTS.recurring],
    [probability, 1, OPPORTUNITY_SCORE_WEIGHTS.probability]
  ];
  let weighted = 0;
  let used = 0;
  for (const [value, full, weight] of parts) {
    if (!isFiniteNumber(value) || !isFiniteNumber(full) || full <= 0) continue;
    weighted += Math.max(0, Math.min(1, value / full)) * weight;
    used += weight;
  }
  return used > 0 ? round((weighted / used) * 100, 1) : null;
}

function readEvidence(item) {
  const list = [];
  if (Array.isArray(item.evidence)) {
    for (const entry of item.evidence) {
      if (typeof entry === "string" && entry.trim() !== "") {
        list.push(Object.freeze({ kind: "reference", ref: entry.trim() }));
        continue;
      }
      if (isPlainObject(entry) && isNonEmptyText(entry.ref)) {
        list.push(Object.freeze({ kind: textOrNull(entry.kind) ?? "reference", ref: entry.ref.trim() }));
      }
    }
  }
  if (isNonEmptyText(item.source_ref)) list.push(Object.freeze({ kind: "reference", ref: item.source_ref.trim() }));
  return list;
}

/**
 * 기회 레코드 정규화.
 *
 * @param {Array} items 원본 레코드. 실제 수집기는 아래 필드 이름을 채워 넣습니다.
 *   id, title, category, status, origin, expected_revenue, initial_cost, estimated_hours,
 *   recurring_potential, probability, due, owner, source_link, source_ref, memo,
 *   linked_goal_id, evidence[]
 * @param {{now?: number, today?: string}} options
 */
export function normalizeOpportunities(items, options = {}) {
  const errors = [];
  const warnings = [];
  const out = [];
  const seen = new Set();
  const push = (code, path, detail = null) => errors.push({ code, path, detail });
  const warn = (code, path, detail = null) => warnings.push({ code, path, detail });
  const today = options.today ?? kstDateKey(options.now ?? Date.now());

  if (items === undefined || items === null) return { ok: true, errors, warnings, items: out };
  if (!Array.isArray(items)) {
    push(OPPORTUNITY_ERROR.INVALID, "$.opportunities");
    return { ok: false, errors, warnings, items: out };
  }

  items.forEach((item, index) => {
    const path = `$.opportunities[${index}]`;
    if (!isPlainObject(item)) {
      push(OPPORTUNITY_ERROR.INVALID, path);
      return;
    }
    const errorStart = errors.length;

    const id = textOrNull(item.id);
    if (!id) push(OPPORTUNITY_ERROR.INVALID, `${path}.id`);
    else if (seen.has(id)) push(OPPORTUNITY_ERROR.ID_DUPLICATE, `${path}.id`, id);
    else seen.add(id);

    const title = textOrNull(item.title);
    if (!title) push(OPPORTUNITY_ERROR.INVALID, `${path}.title`);

    const category = item.category ?? null;
    if (!CATEGORY_SET.has(category)) push(OPPORTUNITY_ERROR.CATEGORY_INVALID, `${path}.category`, category);

    const origin = item.origin ?? null;
    if (!ORIGIN_SET.has(origin)) push(OPPORTUNITY_ERROR.ORIGIN_INVALID, `${path}.origin`, origin);

    const status = item.status ?? OPPORTUNITY_STATUS.INBOX;
    if (!STATUS_SET.has(status)) push(OPPORTUNITY_ERROR.STATUS_INVALID, `${path}.status`, status);

    const expectedRevenue = item.expected_revenue ?? item.expectedRevenue ?? null;
    const initialCost = item.initial_cost ?? item.initialCost ?? 0;
    const hours = item.estimated_hours ?? item.estimatedHours ?? null;
    for (const [name, value] of [["expected_revenue", expectedRevenue], ["initial_cost", initialCost]]) {
      if (value !== null && (!isFiniteNumber(value) || value < 0)) {
        push(OPPORTUNITY_ERROR.AMOUNT_INVALID, `${path}.${name}`, value);
      }
    }
    if (hours !== null && (!isFiniteNumber(hours) || hours <= 0)) {
      push(OPPORTUNITY_ERROR.HOURS_INVALID, `${path}.estimated_hours`, hours);
    }

    const recurring = item.recurring_potential ?? item.recurringPotential ?? null;
    if (recurring !== null && !RECURRING_SET.has(recurring)) {
      push(OPPORTUNITY_ERROR.RECURRING_INVALID, `${path}.recurring_potential`, recurring);
    }

    const probability = item.probability ?? null;
    if (probability !== null && (!isFiniteNumber(probability) || probability < 0 || probability > 1)) {
      push(OPPORTUNITY_ERROR.PROBABILITY_INVALID, `${path}.probability`, probability);
    }

    const start = textOrNull(item.start);
    if (start !== null && parseDateKey(start) === null) {
      push(OPPORTUNITY_ERROR.DATE_INVALID, `${path}.start`, start);
    }
    const due = textOrNull(item.due);
    if (due !== null && parseDateKey(due) === null) {
      push(OPPORTUNITY_ERROR.DATE_INVALID, `${path}.due`, due);
    }

    const sourceLink = textOrNull(item.source_link ?? item.sourceLink);
    const evidence = readEvidence(item);
    if (origin === ORIGIN.ACTUAL && sourceLink === null && evidence.length === 0) {
      push(OPPORTUNITY_ERROR.EVIDENCE_REQUIRED, `${path}.source_link`);
    }
    if (origin === ORIGIN.AI_RECOMMENDED && sourceLink !== null) {
      push(OPPORTUNITY_ERROR.SOURCE_LINK_NOT_ALLOWED, `${path}.source_link`, sourceLink);
    }

    let ownerStaffId = null;
    const owner = textOrNull(item.owner);
    if (owner !== null) {
      const resolved = toContractStaffId(owner);
      if (resolved !== null && STAFF_SET.has(resolved)) {
        ownerStaffId = resolved;
      } else if (owner === "owner" || owner === "사용자" || owner === "대표님") {
        ownerStaffId = "owner";
      } else {
        warn(OPPORTUNITY_WARNING.OWNER_UNKNOWN, `${path}.owner`, owner);
      }
    }

    const linkedGoalId = textOrNull(item.linked_goal_id ?? item.linkedGoalId);
    if (linkedGoalId !== null && !GOAL_PATTERN.test(linkedGoalId)) {
      push(OPPORTUNITY_ERROR.GOAL_ID_INVALID, `${path}.linked_goal_id`, linkedGoalId);
    }

    const netProfit = isFiniteNumber(expectedRevenue) && isFiniteNumber(initialCost)
      ? expectedRevenue - initialCost
      : null;
    const hourlyYield = isFiniteNumber(netProfit) && isFiniteNumber(hours)
      ? round(netProfit / hours, 0)
      : null;
    const roi = isFiniteNumber(netProfit) && isFiniteNumber(initialCost) && initialCost > 0
      ? round((netProfit / initialCost) * 100, 1)
      : null;
    const recurringScore = recurring === null ? null : RECURRING_SCORE[recurring] ?? null;
    const open = OPPORTUNITY_OPEN_STATUSES.includes(status);
    const daysLeft = due !== null && today !== null ? daysBetween(today, due) : null;

    const candidate = Object.freeze({
      id: id ?? null,
      title: title ?? "",
      category: category ?? null,
      categoryLabel: OPPORTUNITY_CATEGORY_LABEL[category] ?? null,
      status,
      statusLabel: OPPORTUNITY_STATUS_LABEL[status] ?? null,
      open: open && !OPPORTUNITY_CLOSED_STATUSES.includes(status),
      origin,
      originLabel: ORIGIN_LABEL[origin] ?? null,
      expectedRevenue: isFiniteNumber(expectedRevenue) ? expectedRevenue : null,
      initialCost: isFiniteNumber(initialCost) ? initialCost : null,
      netProfit,
      estimatedHours: isFiniteNumber(hours) ? hours : null,
      hourlyYield,
      roi,
      recurringPotential: recurring,
      recurringLabel: recurring === null ? null : RECURRING_POTENTIAL_LABEL[recurring] ?? null,
      recurringScore,
      probability: isFiniteNumber(probability) ? probability : null,
      start,
      due,
      daysLeft,
      overdue: Boolean(due !== null && daysLeft !== null && daysLeft < 0 && open),
      owner: ownerStaffId ?? owner,
      ownerStaffId,
      sourceLink,
      evidence: Object.freeze(evidence),
      memo: textOrNull(item.memo),
      linkedGoalId,
      dataState: isFiniteNumber(expectedRevenue) && isFiniteNumber(hours)
        ? METRIC_STATE.OK
        : METRIC_STATE.PARTIAL,
      score: scoreOf({ hourlyYield, netProfit, recurringScore, probability })
    });

    if (candidate.dataState === METRIC_STATE.PARTIAL) {
      warn(OPPORTUNITY_WARNING.PARTIAL_VALUES, path, "예상 수익 또는 투입 시간이 없어 비교 점수에서 빠집니다.");
    }
    if (candidate.open && due === null) {
      warn(OPPORTUNITY_WARNING.NO_DEADLINE, `${path}.due`);
    }
    if (candidate.open && recurring === null) {
      warn(OPPORTUNITY_WARNING.NO_RECURRING, `${path}.recurring_potential`);
    }
    /* 검증에 실패한 레코드는 화면에 올리지 않습니다 — 근거 없는 제안이 '실제 제안'으로 보이면 안 됩니다. */
    if (errors.length > errorStart) return;
    out.push(candidate);
  });

  return { ok: errors.length === 0, errors, warnings, items: out };
}

/** 실제 제안과 AI 추천을 나눕니다. 화면·집계가 섞이지 않게 하는 기본 단위. */
export function partitionByOrigin(items) {
  const actual = items.filter(item => item.origin === ORIGIN.ACTUAL);
  const recommended = items.filter(item => item.origin === ORIGIN.AI_RECOMMENDED);
  const other = items.filter(item => item.origin !== ORIGIN.ACTUAL && item.origin !== ORIGIN.AI_RECOMMENDED);
  return Object.freeze({
    actual: Object.freeze(actual),
    aiRecommended: Object.freeze(recommended),
    other: Object.freeze(other)
  });
}

/** 순위 — 점수 → 시간당 이익 → 순이익. 거절·완료는 뺍니다. */
export function rankOpportunities(items) {
  const active = items.filter(item => item.open && item.status !== OPPORTUNITY_STATUS.DECLINED);
  const ranked = [...active].sort((a, b) => {
    const scoreA = a.score ?? -1;
    const scoreB = b.score ?? -1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    const hourA = a.hourlyYield ?? -1;
    const hourB = b.hourlyYield ?? -1;
    if (hourB !== hourA) return hourB - hourA;
    return (b.netProfit ?? -1) - (a.netProfit ?? -1);
  });
  return ranked.map((item, index) => Object.freeze({
    rank: index + 1,
    ...item,
    reasons: Object.freeze(reasonList(item, index))
  }));
}

function reasonList(item, index) {
  const reasons = [];
  if (index === 0) reasons.push("종합 1위");
  if (isFiniteNumber(item.hourlyYield) && item.hourlyYield >= OPPORTUNITY_SCORE_SCALE.hourlyYield) {
    reasons.push("시간당 이익 기준 이상");
  }
  if (isFiniteNumber(item.roi) && item.roi >= 100) reasons.push("초기 비용 대비 2배 이상");
  if (item.recurringPotential === RECURRING_POTENTIAL.HIGH) reasons.push("반복 수익 가능성 높음");
  if (item.origin === ORIGIN.AI_RECOMMENDED) reasons.push("AI 추천 — 실제 제안 아님");
  if (item.dataState === METRIC_STATE.PARTIAL) reasons.push("값 일부 미입력");
  if (item.overdue) reasons.push("마감 지남");
  return reasons;
}

/** 이번 주에 볼 기회 — 마감 임박·진행 중 우선. 실제/AI 추천 구분은 유지합니다. */
export function opportunityQueue(items, options = {}) {
  const today = options.today ?? kstDateKey(options.now ?? Date.now());
  const rank = item => {
    if (item.overdue) return 0;
    if (isFiniteNumber(item.daysLeft)) {
      if (item.daysLeft <= 3) return 1;
      if (item.daysLeft <= 7) return 2;
    }
    if (item.status === OPPORTUNITY_STATUS.REVIEWING || item.status === OPPORTUNITY_STATUS.PROPOSED) return 3;
    return 4;
  };
  return items
    .filter(item => item.open)
    .slice()
    .sort((a, b) => rank(a) - rank(b) || (b.score ?? -1) - (a.score ?? -1))
    .map(item => Object.freeze({ ...item, urgency: rank(item), today }));
}

/**
 * 파이프라인 요약.
 * 금액 합계는 **값이 있는 항목만** 더하고, 몇 건이 비었는지 함께 내보냅니다.
 * 실제 제안과 AI 추천은 합계도 따로 냅니다(섞은 합계를 '예상 수익'으로 부르지 않음).
 */
export function pipelineSummary(items, options = {}) {
  const now = options.now ?? Date.now();
  const today = options.today ?? kstDateKey(now);
  const groups = partitionByOrigin(items);
  const sum = (list, key) => list.reduce((total, item) => total + (isFiniteNumber(item[key]) ? item[key] : 0), 0);
  const countKnown = (list, key) => list.filter(item => isFiniteNumber(item[key])).length;
  const byCategory = {};
  for (const category of OPPORTUNITY_CATEGORIES) {
    const list = items.filter(item => item.category === category);
    byCategory[category] = Object.freeze({
      category,
      label: OPPORTUNITY_CATEGORY_LABEL[category],
      count: list.length,
      open: list.filter(item => item.open).length,
      actual: list.filter(item => item.origin === ORIGIN.ACTUAL).length,
      aiRecommended: list.filter(item => item.origin === ORIGIN.AI_RECOMMENDED).length
    });
  }
  const summarize = list => Object.freeze({
    count: list.length,
    open: list.filter(item => item.open).length,
    overdue: list.filter(item => item.overdue).length,
    expectedRevenueKnown: countKnown(list, "expectedRevenue"),
    expectedRevenueSum: sum(list, "expectedRevenue"),
    netProfitKnown: countKnown(list, "netProfit"),
    netProfitSum: sum(list, "netProfit"),
    hoursKnown: countKnown(list, "estimatedHours"),
    hoursSum: sum(list, "estimatedHours"),
    recurringSum: sum(list, "recurringScore")
  });
  return Object.freeze({
    asOf: today,
    total: summarize(items),
    actual: summarize(groups.actual),
    aiRecommended: summarize(groups.aiRecommended),
    byCategory: Object.freeze(byCategory),
    openCount: items.filter(item => item.open).length,
    stale: items.filter(item => item.open && isFiniteNumber(item.daysLeft) && item.daysLeft < 0).length
  });
}

/**
 * 꼬미 K3 신호 모듈에 넘길 기회 목록.
 * 꼬미 모듈은 `{ message }` 만 읽으므로, 여기서 문장을 만들어 전달합니다.
 * 값이 비어 있는 항목은 "값 일부 미입력"으로 표시해 과장하지 않습니다.
 */
export function toAdvisoryOpportunities(items) {
  return items
    .filter(item => item.open)
    .slice(0, 10)
    .map(item => ({
      id: item.id,
      message: [
        item.title,
        item.categoryLabel,
        item.origin === ORIGIN.AI_RECOMMENDED ? "AI 추천" : "실제 제안",
        isFiniteNumber(item.hourlyYield) ? `시간당 ${Math.round(item.hourlyYield).toLocaleString("ko-KR")}원` : "시간당 이익 미입력",
        isFiniteNumber(item.daysLeft) ? (item.daysLeft < 0 ? `마감 ${Math.abs(item.daysLeft)}일 지남` : `마감 D-${item.daysLeft}`) : null
      ].filter(Boolean).join(" · ")
    }));
}

/**
 * 화면에 올릴 만한 기회 — 열린 것 + 최근(기본 120일) 닫힌 것.
 * 수년치 시트 이력을 매번 그리지 않기 위한 필터입니다. 원본 `items` 는 그대로 보존합니다.
 */
export function recentOpportunities(items, options = {}) {
  const today = options.today ?? kstDateKey(options.now ?? Date.now());
  const days = Number.isInteger(options.days) && options.days > 0 ? options.days : 120;
  return items.filter(item => {
    if (item.open) return true;
    const anchor = item.due ?? item.start ?? null;
    if (anchor === null) return false;
    const gap = daysBetween(anchor, today);
    return gap !== null && gap <= days;
  });
}

/** 화면 배지 — 기회 목록이 어느 출처에서 왔는지. */
export function opportunitySourceStatus(items, connection = LINK.NOT_CONNECTED) {
  if (items.length === 0) return LINK.NOT_CONNECTED;
  return connection;
}

/** 테스트·화면이 쓰는 빈 뷰. */
export function emptyOpportunityView() {
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    dataIntegration: LINK.NOT_CONNECTED,
    items: Object.freeze([]),
    actual: Object.freeze([]),
    aiRecommended: Object.freeze([]),
    ranked: Object.freeze([]),
    queue: Object.freeze([]),
    summary: pipelineSummary([]),
    errors: Object.freeze([]),
    warnings: Object.freeze([])
  });
}

/** 날짜 계산 보조 — 화면이 "D-3" 을 만들 때 씁니다. */
export function dueLabel(item, today = kstDateKey(Date.now())) {
  if (!item?.due) return "마감 미정";
  const gap = daysBetween(today, item.due);
  if (gap === null) return "마감 미정";
  if (gap < 0) return `마감 ${Math.abs(gap)}일 지남`;
  if (gap === 0) return "오늘 마감";
  return `D-${gap}`;
}
