/**
 * Pickle AI Village — VILLAGE-NIGHT-G | 2. 의사결정 기록장
 *
 * CEO 집무실(`hq` 패널의 CEO 화면) 안쪽에 붙는 독립 모듈입니다.
 * 결정 내용·배경/근거·검토한 대안·예상 결과·실제 결과·30일/90일 회고·관련 업무/자료 연결을
 * 한 레코드로 다룹니다.
 *
 * 이 모듈에서 가장 중요한 규칙 — **과거 결정을 만들어내지 않습니다.**
 *  - `origin: "actual"` 은 **결정일과 근거 참조가 모두 있어야** 통과합니다.
 *  - `origin: "ai_proposal"` 은 아직 결정이 아닙니다. 결정일·실제 결과를 가질 수 없습니다.
 *  - 자문(3번 모듈)이 "보류·중단 제안"을 내도 이 기록장에 자동으로 들어오지 않습니다.
 *    제안을 결정으로 승격하는 것은 사용자의 몫이고, 승격 함수도 `actual` 로 바꾸지 않습니다.
 *
 * 저장·네트워크·AI 호출이 없습니다.
 */

import {
  DECISION_ORIGIN,
  DECISION_OUTCOME,
  DECISION_OUTCOME_LABEL,
  EVIDENCE_KINDS,
  METRIC_STATE,
  REVIEW_HORIZONS,
  daysBetween,
  isFiniteNumber,
  isNonEmptyText,
  isPlainObject,
  kstDateKey,
  parseDateKey,
  percent,
  textOrNull
} from "./constants.mjs";

export const SCHEMA_VERSION = "1.0.0";

export const DECISION_ERROR = Object.freeze({
  INVALID: "DECISION_INVALID",
  ID_DUPLICATE: "DECISION_ID_DUPLICATE",
  ORIGIN_INVALID: "DECISION_ORIGIN_INVALID",
  DATE_REQUIRED: "DECISION_DATE_REQUIRED",
  DATE_INVALID: "DECISION_DATE_INVALID",
  EVIDENCE_REQUIRED: "DECISION_EVIDENCE_REQUIRED",
  EVIDENCE_INVALID: "DECISION_EVIDENCE_INVALID",
  OUTCOME_INVALID: "DECISION_OUTCOME_INVALID",
  PROPOSAL_HAS_RESULT: "DECISION_PROPOSAL_HAS_RESULT",
  PROPOSAL_HAS_DATE: "DECISION_PROPOSAL_HAS_DATE",
  REVIEW_INVALID: "DECISION_REVIEW_INVALID",
  GOAL_ID_INVALID: "DECISION_GOAL_ID_INVALID"
});

export const DECISION_WARNING = Object.freeze({
  NO_ALTERNATIVES: "DECISION_NO_ALTERNATIVES",
  NO_EXPECTED_RESULT: "DECISION_NO_EXPECTED_RESULT",
  REVIEW_NOTE_MISSING: "DECISION_REVIEW_NOTE_MISSING",
  REVIEW_DUE: "DECISION_REVIEW_DUE"
});

const ORIGINS = new Set(Object.values(DECISION_ORIGIN));
const OUTCOMES = new Set(Object.values(DECISION_OUTCOME));
const EVIDENCE_SET = new Set(Object.values(EVIDENCE_KINDS));
const GOAL_PATTERN = /^M\d{2}-(0[1-8])-(0[1-8])$/;
const DAY = 86400000;

function normalizeAlternatives(value) {
  if (value === undefined || value === null) return { items: [], invalid: false };
  if (!Array.isArray(value)) return { items: [], invalid: true };
  const items = [];
  for (const entry of value) {
    if (typeof entry === "string" && entry.trim() !== "") {
      items.push(Object.freeze({ option: entry.trim(), pros: null, cons: null, rejectedBecause: null }));
      continue;
    }
    if (isPlainObject(entry) && isNonEmptyText(entry.option)) {
      items.push(Object.freeze({
        option: entry.option.trim(),
        pros: textOrNull(entry.pros),
        cons: textOrNull(entry.cons),
        rejectedBecause: textOrNull(entry.rejected_because ?? entry.rejectedBecause)
      }));
    }
  }
  return { items, invalid: false };
}

function normalizeEvidence(value) {
  if (value === undefined || value === null) return { items: [], errors: [] };
  const errors = [];
  const items = [];
  const list = Array.isArray(value) ? value : [value];
  list.forEach((entry, index) => {
    if (typeof entry === "string" && entry.trim() !== "") {
      items.push(Object.freeze({ kind: "reference", ref: entry.trim(), note: null }));
      return;
    }
    if (!isPlainObject(entry) || !isNonEmptyText(entry.ref)) {
      errors.push({ index, reason: "ref 필요" });
      return;
    }
    const kind = textOrNull(entry.kind) ?? "reference";
    if (kind !== "reference" && !EVIDENCE_SET.has(kind)) {
      errors.push({ index, reason: `알 수 없는 kind: ${kind}` });
      return;
    }
    items.push(Object.freeze({ kind, ref: entry.ref.trim(), note: textOrNull(entry.note) }));
  });
  return { items, errors };
}

function normalizeLinks(item) {
  const taskIds = [];
  const materialRefs = [];
  const rawTasks = item.task_ids ?? item.taskIds;
  if (Array.isArray(rawTasks)) {
    for (const id of rawTasks) if (isNonEmptyText(id)) taskIds.push(id.trim());
  } else if (isNonEmptyText(rawTasks)) {
    taskIds.push(rawTasks.trim());
  }
  const rawMaterials = item.material_refs ?? item.materialRefs;
  if (Array.isArray(rawMaterials)) {
    for (const ref of rawMaterials) if (isNonEmptyText(ref)) materialRefs.push(ref.trim());
  }
  return Object.freeze({
    taskIds: Object.freeze(taskIds),
    opportunityId: textOrNull(item.opportunity_id ?? item.opportunityId),
    goalId: textOrNull(item.linked_goal_id ?? item.linkedGoalId),
    materialRefs: Object.freeze(materialRefs)
  });
}

/**
 * 결정 레코드 정규화.
 *
 * @param {Array} items
 *   id, title, origin, decided_at, decided_by, background, evidence[], alternatives[],
 *   expected_result, actual_result, outcome, review_30{note, recorded_at}, review_90{...},
 *   task_ids[], opportunity_id, linked_goal_id, material_refs[]
 * @param {{now?: number, today?: string}} options
 */
export function normalizeDecisions(items, options = {}) {
  const errors = [];
  const warnings = [];
  const out = [];
  const seen = new Set();
  const push = (code, path, detail = null) => errors.push({ code, path, detail });
  const warn = (code, path, detail = null) => warnings.push({ code, path, detail });
  const now = isFiniteNumber(options.now) ? options.now : Date.now();
  const today = options.today ?? kstDateKey(now);

  if (items === undefined || items === null) return { ok: true, errors, warnings, items: out };
  if (!Array.isArray(items)) {
    push(DECISION_ERROR.INVALID, "$.decisions");
    return { ok: false, errors, warnings, items: out };
  }

  items.forEach((item, index) => {
    const path = `$.decisions[${index}]`;
    if (!isPlainObject(item)) {
      push(DECISION_ERROR.INVALID, path);
      return;
    }
    const errorStart = errors.length;

    const id = textOrNull(item.id);
    if (!id) push(DECISION_ERROR.INVALID, `${path}.id`);
    else if (seen.has(id)) push(DECISION_ERROR.ID_DUPLICATE, `${path}.id`, id);
    else seen.add(id);

    const title = textOrNull(item.title);
    if (!title) push(DECISION_ERROR.INVALID, `${path}.title`);

    const origin = item.origin ?? null;
    if (!ORIGINS.has(origin)) push(DECISION_ERROR.ORIGIN_INVALID, `${path}.origin`, origin);

    const decidedAtRaw = textOrNull(item.decided_at ?? item.decidedAt);
    const decidedTime = decidedAtRaw === null ? null : parseDateKey(decidedAtRaw);
    if (origin === DECISION_ORIGIN.ACTUAL) {
      if (decidedAtRaw === null) push(DECISION_ERROR.DATE_REQUIRED, `${path}.decided_at`);
      else if (decidedTime === null) push(DECISION_ERROR.DATE_INVALID, `${path}.decided_at`, decidedAtRaw);
    }
    if (origin === DECISION_ORIGIN.AI_PROPOSAL && decidedAtRaw !== null) {
      push(DECISION_ERROR.PROPOSAL_HAS_DATE, `${path}.decided_at`, decidedAtRaw);
    }
    if (decidedAtRaw !== null && decidedTime === null && origin !== DECISION_ORIGIN.ACTUAL) {
      push(DECISION_ERROR.DATE_INVALID, `${path}.decided_at`, decidedAtRaw);
    }

    const evidence = normalizeEvidence(item.evidence ?? item.evidence_refs ?? item.evidenceRefs);
    if (evidence.errors.length > 0) {
      push(DECISION_ERROR.EVIDENCE_INVALID, `${path}.evidence`, evidence.errors);
    }
    if (origin === DECISION_ORIGIN.ACTUAL && evidence.items.length === 0) {
      push(DECISION_ERROR.EVIDENCE_REQUIRED, `${path}.evidence`);
    }

    const alternatives = normalizeAlternatives(item.alternatives ?? item.alternative_options);
    if (alternatives.invalid) push(DECISION_ERROR.INVALID, `${path}.alternatives`);
    if (alternatives.items.length === 0) warn(DECISION_WARNING.NO_ALTERNATIVES, `${path}.alternatives`);

    const outcome = item.outcome ?? DECISION_OUTCOME.PENDING;
    if (!OUTCOMES.has(outcome)) push(DECISION_ERROR.OUTCOME_INVALID, `${path}.outcome`, outcome);
    const actualResult = textOrNull(item.actual_result ?? item.actualResult);
    if (origin === DECISION_ORIGIN.AI_PROPOSAL
      && (actualResult !== null || (outcome !== DECISION_OUTCOME.PENDING && outcome !== DECISION_OUTCOME.UNKNOWN))) {
      push(DECISION_ERROR.PROPOSAL_HAS_RESULT, `${path}.actual_result`);
    }

    const expectedResult = textOrNull(item.expected_result ?? item.expectedResult);
    if (expectedResult === null) warn(DECISION_WARNING.NO_EXPECTED_RESULT, `${path}.expected_result`);

    const reviews = {};
    for (const horizon of REVIEW_HORIZONS) {
      const key = `review_${horizon}`;
      const record = isPlainObject(item[key]) ? item[key] : {};
      const dueAt = decidedTime === null ? null : kstDateKey(decidedTime + horizon * DAY);
      const note = textOrNull(record.note);
      const recordedAtRaw = textOrNull(record.recorded_at ?? record.recordedAt);
      if (recordedAtRaw !== null && parseDateKey(recordedAtRaw) === null) {
        push(DECISION_ERROR.REVIEW_INVALID, `${path}.${key}.recorded_at`, recordedAtRaw);
      }
      const overdue = dueAt !== null && today !== null && dueAt <= today && note === null;
      reviews[horizon] = Object.freeze({
        dueAt,
        note,
        recordedAt: recordedAtRaw,
        due: overdue,
        overdueDays: overdue ? Math.max(0, daysBetween(dueAt, today) ?? 0) : 0
      });
      if (overdue) warn(DECISION_WARNING.REVIEW_DUE, `${path}.${key}.dueAt`, dueAt);
    }

    const links = normalizeLinks(item);
    if (links.goalId !== null && !GOAL_PATTERN.test(links.goalId)) {
      push(DECISION_ERROR.GOAL_ID_INVALID, `${path}.linked_goal_id`, links.goalId);
    }

    if (errors.length > errorStart) return;
    out.push(Object.freeze({
      id: id ?? null,
      title: title ?? "",
      origin,
      originLabel: origin === DECISION_ORIGIN.ACTUAL ? "실제 결정" : "AI 제안(결정 아님)",
      decidedAt: decidedAtRaw,
      decidedBy: textOrNull(item.decided_by ?? item.decidedBy),
      background: textOrNull(item.background ?? item.reason),
      evidence: Object.freeze(evidence.items),
      alternatives: Object.freeze(alternatives.items),
      expectedResult,
      actualResult,
      outcome,
      outcomeLabel: DECISION_OUTCOME_LABEL[outcome] ?? null,
      reviews: Object.freeze(reviews),
      reviewDue: Object.values(reviews).some(review => review.due),
      links,
      dataState: origin === DECISION_ORIGIN.ACTUAL
        ? (decidedTime === null || evidence.items.length === 0 ? METRIC_STATE.PARTIAL : METRIC_STATE.OK)
        : METRIC_STATE.PARTIAL
    }));
  });

  return { ok: errors.length === 0, errors, warnings, items: out };
}

/** 회고가 밀린 결정 — 오래된 것부터. AI 제안은 회고 대상이 아닙니다. */
export function dueReviews(decisions) {
  const list = [];
  for (const decision of decisions) {
    if (decision.origin !== DECISION_ORIGIN.ACTUAL) continue;
    for (const horizon of REVIEW_HORIZONS) {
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

/** 결정 적중률 — 결과가 기록된 실제 결정만 분모로 셉니다. */
export function decisionAccuracy(decisions) {
  const actual = decisions.filter(item => item.origin === DECISION_ORIGIN.ACTUAL);
  const settled = actual.filter(item => item.outcome !== DECISION_OUTCOME.PENDING && item.outcome !== DECISION_OUTCOME.UNKNOWN);
  const success = settled.filter(item => item.outcome === DECISION_OUTCOME.SUCCESS).length;
  const mixed = settled.filter(item => item.outcome === DECISION_OUTCOME.MIXED).length;
  const fail = settled.filter(item => item.outcome === DECISION_OUTCOME.FAIL).length;
  return Object.freeze({
    total: decisions.length,
    actual: actual.length,
    aiProposal: decisions.length - actual.length,
    settled: settled.length,
    pending: actual.length - settled.length,
    success,
    mixed,
    fail,
    successRate: percent(success, settled.length),
    mixedRate: percent(mixed, settled.length),
    reviewDue: dueReviews(decisions).length
  });
}

/**
 * 자문의 제안을 **AI 제안 레코드**로만 만듭니다.
 * 결정일·실제 결과·근거를 붙이지 않으므로 이 함수로는 실제 결정이 생기지 않습니다.
 * 사용자가 실제로 결정하면 그때 별도 입력(decided_at + evidence)으로 승격합니다.
 */
export function proposalFromAdvice({ id, title, rationale, expectedResult = null, linkedGoalId = null, opportunityId = null } = {}) {
  if (!isNonEmptyText(id) || !isNonEmptyText(title)) {
    return Object.freeze({ ok: false, code: DECISION_ERROR.INVALID });
  }
  return Object.freeze({
    ok: true,
    record: Object.freeze({
      id,
      title: title.trim(),
      origin: DECISION_ORIGIN.AI_PROPOSAL,
      decided_at: null,
      background: textOrNull(rationale),
      evidence: Object.freeze([]),
      alternatives: Object.freeze([]),
      expected_result: textOrNull(expectedResult),
      actual_result: null,
      outcome: DECISION_OUTCOME.PENDING,
      linked_goal_id: linkedGoalId,
      opportunity_id: opportunityId
    })
  });
}

/** 테스트·화면이 쓰는 빈 기록장. */
export function emptyDecisionView() {
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    items: Object.freeze([]),
    actual: Object.freeze([]),
    aiProposals: Object.freeze([]),
    dueReviews: Object.freeze([]),
    accuracy: decisionAccuracy([]),
    errors: Object.freeze([]),
    warnings: Object.freeze([])
  });
}
