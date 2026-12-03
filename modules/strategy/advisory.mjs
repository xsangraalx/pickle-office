/**
 * Pickle AI Village — VILLAGE-NIGHT-G | 3. AI CEO 전략 자문
 *
 * 기존 CEO 브리핑과 **같이** 쓰는 분석 모듈입니다. 브리핑을 다시 만들지 않습니다.
 *  - 브리핑 빌더(`integration/daily-ops/briefing.mjs`, `modules/office/briefing.mjs`)를
 *    import 하지 않습니다. 이미 만들어진 브리핑 **결과**를 입력으로만 받습니다.
 *  - 같은 입력으로 두 번 불러도 계산을 다시 하지 않습니다(`createAdvisoryService`).
 *  - 꼬미 K3 의 `buildCeoAdvisorySignals` 를 그대로 재사용합니다(중복 구현 없음).
 *  - 유료 AI 를 부르지 않습니다. 문장이 필요한 자리는 `aiAdvisor.request` 로 남깁니다.
 *
 * 9개 항목은 사용자가 지시한 순서 그대로입니다.
 *   1 오늘 사용자가 직접 해야 하는 일
 *   2 AI 직원에게 위임할 업무
 *   3 마감 임박 업무
 *   4 수익화 기회
 *   5 반복 업무·자동화 후보
 *   6 업무 병목
 *   7 토큰 소진·업무 재배정
 *   8 만다라트 목표 달성에 필요한 다음 행동
 *   9 보류·중단 제안
 *
 * 모든 항목은 `origin` 을 답니다.
 *   actual        — 실제 기록에서 바로 온 것
 *   derived       — 실제 기록을 규칙으로 계산한 것
 *   ai_recommended— 규칙 엔진의 제안(사용자가 결정하기 전에는 실행하지 않음)
 */

import { buildCeoAdvisorySignals } from "../../integration/daily-ops/freedom-simulator.mjs";
import { parseGoalId, STAFF_IDS, STAFF_STATUSES, toContractStaffId } from "../../contracts/shared-contract.mjs";
import {
  ADVICE_SEVERITY,
  ADVICE_SEVERITY_ORDER,
  ADVISORY_SECTION,
  ADVISORY_SECTION_LABEL,
  ADVISORY_SECTION_ORDER,
  FREEDOM_TARGET,
  LINK,
  ORIGIN,
  daysBetween,
  isFiniteNumber,
  isNonEmptyText,
  isPlainObject,
  kstDateKey,
  round,
  textOrNull
} from "./constants.mjs";

export const SCHEMA_VERSION = "1.0.0";
export const MODE = "rules_only";
export const K_MODULE_PATH = "integration/daily-ops/freedom-simulator.mjs#buildCeoAdvisorySignals";

const ACTIVE_STAFF = Object.freeze(["working", "reviewing", "meeting", "idle"]);
const STAFF_STATUS_SET = new Set(STAFF_STATUSES);

/* ------------------------------------------------------------------ *
 * 중복 실행 방지 — 같은 입력이면 다시 계산하지 않습니다.
 * ------------------------------------------------------------------ */

function stableStringify(value, depth = 0) {
  if (depth > 12) return '"[depth]"';
  if (value === null || value === undefined) return "null";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(item => stableStringify(item, depth + 1)).join(",")}]`;
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map(key => `${JSON.stringify(key)}:${stableStringify(value[key], depth + 1)}`).join(",")}}`;
  }
  return "null";
}

/** djb2 32bit — 서명용(보안 해시 아님). */
export function digestOf(value) {
  const text = stableStringify(value);
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
  }
  return `g${hash.toString(16).padStart(8, "0")}`;
}

/**
 * 브리핑 + 전략 데이터를 묶는 서비스.
 * 같은 날 같은 입력이면 마지막 결과를 그대로 돌려주고 `execution.mode = 'reused'` 로 표시합니다.
 */
export function createAdvisoryService({ now = Date.now, ttlMs = 6 * 60 * 60 * 1000 } = {}) {
  let cached = null;
  let computations = 0;
  return Object.freeze({
    run(input = {}) {
      const at = typeof now === "function" ? now() : now;
      const today = kstDateKey(at);
      const digest = digestOf({ today, input });
      if (cached && cached.digest === digest && at - cached.at < ttlMs) {
        return Object.freeze({
          ...cached.value,
          execution: Object.freeze({ mode: "reused", digest, builtAt: cached.value.generatedAt })
        });
      }
      computations += 1;
      const value = buildStrategyAdvisory({ ...input, now: at });
      cached = { digest, at, value };
      return Object.freeze({
        ...value,
        execution: Object.freeze({ mode: "computed", digest, builtAt: value.generatedAt })
      });
    },
    stats() {
      return Object.freeze({ computations, cached: cached ? cached.digest : null });
    },
    clear() {
      cached = null;
    }
  });
}

/* ------------------------------------------------------------------ *
 * 브리핑 결과 → 자문 입력 (브리핑을 다시 실행하지 않음)
 * ------------------------------------------------------------------ */

/**
 * `buildCeoBriefing`(K03) 또는 `createBriefingService().generate()` 결과를 받아
 * 자문이 쓰는 모양으로 옮깁니다. 원본 브리핑은 수정하지 않습니다.
 */
export function fromBriefing(briefing) {
  if (!isPlainObject(briefing)) {
    return Object.freeze({
      consumed: false,
      ownerItems: [],
      deadlineItems: [],
      delegateItems: [],
      incompleteItems: []
    });
  }
  const ownerItems = [];
  const deadlineItems = [];
  const delegateItems = [];
  const incompleteItems = [];

  const add = (bucket, entry) => {
    if (!isPlainObject(entry)) return;
    bucket.push(Object.freeze({
      id: textOrNull(entry.id),
      title: textOrNull(entry.title) ?? textOrNull(entry.displayTitle) ?? "제목 없음",
      dueAt: textOrNull(entry.dueDate) ?? textOrNull(entry.dueAt),
      owner: textOrNull(entry.ownerAgent) ?? textOrNull(entry.assigneeId),
      kind: textOrNull(entry.kind) ?? textOrNull(entry.type)
    }));
  };

  for (const item of Array.isArray(briefing.todayTodos) ? briefing.todayTodos : []) add(ownerItems, item);
  for (const item of Array.isArray(briefing.pendingApprovals) ? briefing.pendingApprovals : []) add(ownerItems, item);
  for (const item of Array.isArray(briefing.reviewNeeded) ? briefing.reviewNeeded : []) add(ownerItems, item);
  for (const item of Array.isArray(briefing.imminentDeadlines) ? briefing.imminentDeadlines : []) add(deadlineItems, item);
  for (const item of Array.isArray(briefing.incompleteTasks) ? briefing.incompleteTasks : []) {
    add(incompleteItems, item);
    add(delegateItems, item);
  }

  return Object.freeze({
    consumed: true,
    date: textOrNull(briefing.baseDate) ?? textOrNull(briefing.date),
    ownerItems: Object.freeze(ownerItems),
    deadlineItems: Object.freeze(deadlineItems),
    delegateItems: Object.freeze(delegateItems),
    incompleteItems: Object.freeze(incompleteItems),
    sourceStatus: isPlainObject(briefing.sourceStatus) ? Object.freeze({ ...briefing.sourceStatus }) : null
  });
}

/* ------------------------------------------------------------------ *
 * 항목 만들기
 * ------------------------------------------------------------------ */

function advice({
  section,
  refType,
  refId,
  severity,
  title,
  detail,
  origin,
  evidence = [],
  staffId = null,
  dueAt = null,
  value = null
}) {
  const fallback = digestOf({ section, refType, title, detail });
  return Object.freeze({
    id: `${section}:${refType}:${refId ?? fallback}`,
    section,
    refType,
    refId: refId ?? null,
    sectionLabel: ADVISORY_SECTION_LABEL[section],
    severity,
    title,
    detail,
    origin,
    evidence: Object.freeze(evidence.filter(Boolean)),
    staffId,
    dueAt,
    value,
    executable: false,
    note: origin === ORIGIN.AI_RECOMMENDED ? "제안입니다. 실행은 사용자 승인 뒤에 합니다." : null
  });
}

function resolveStaff(candidate) {
  const value = textOrNull(candidate);
  if (value === null) return null;
  const id = toContractStaffId(value);
  return id !== null && STAFF_IDS.includes(id) ? id : null;
}

function deadlineSeverity(daysLeft) {
  if (!isFiniteNumber(daysLeft)) return ADVICE_SEVERITY.INFO;
  if (daysLeft < 0) return ADVICE_SEVERITY.RISK;
  if (daysLeft <= 1) return ADVICE_SEVERITY.RISK;
  if (daysLeft <= 3) return ADVICE_SEVERITY.WARN;
  return ADVICE_SEVERITY.INFO;
}

/* ------------------------------------------------------------------ *
 * 본체
 * ------------------------------------------------------------------ */

/**
 * @param {object} input
 *  briefing       이미 생성된 브리핑 결과(선택). 이 모듈이 브리핑을 다시 만들지 않습니다.
 *  schedule       { today: [], upcoming: [{title,dueAt,hours,owner}], committedHours }
 *  staff          [{staffId, effectiveStatus, activeTaskCount, displayName?}]
 *  tasks          [{id,title,status,assigneeId,dueAt,waitingDays,repetitive,minutesPerRun,runsPerWeek,automated}]
 *  bottlenecks    [{title,kind,waitingDays,taskId,owner}]
 *  campaigns / keywordChallengeRanks / revenueCurrent / revenuePrevious  꼬미 K3 신호 입력
 *  opportunities  normalizeOpportunities().items
 *  decisions      normalizeDecisions().items
 *  revenue        buildFreedomSimulation() 결과(선택)
 *  goals          [{goalId, title, progress, dueAt, blocker}]
 *  existingAutomations [{key,title}] — 중복 자동화 제안 방지
 */
export function buildStrategyAdvisory(input = {}) {
  const now = isFiniteNumber(input.now) ? input.now : Date.now();
  const today = input.today ?? kstDateKey(now);
  const briefing = fromBriefing(input.briefing);
  const schedule = isPlainObject(input.schedule) ? input.schedule : {};
  const tasks = Array.isArray(input.tasks) ? input.tasks.filter(isPlainObject) : [];
  const staff = Array.isArray(input.staff) ? input.staff.filter(isPlainObject) : [];
  const bottlenecks = Array.isArray(input.bottlenecks) ? input.bottlenecks.filter(isPlainObject) : [];
  const opportunities = Array.isArray(input.opportunities) ? input.opportunities : [];
  const decisions = Array.isArray(input.decisions) ? input.decisions : [];
  const goals = Array.isArray(input.goals) ? input.goals.filter(isPlainObject) : [];
  const existingAutomations = Array.isArray(input.existingAutomations) ? input.existingAutomations : [];
  const revenue = isPlainObject(input.revenue) ? input.revenue : null;

  const sections = Object.fromEntries(ADVISORY_SECTION_ORDER.map(key => [key, []]));
  const put = item => { sections[item.section].push(item); };

  /* 1. 오늘 사용자가 직접 해야 하는 일 ---------------------------------- */
  for (const item of briefing.ownerItems) {
    put(advice({
      section: ADVISORY_SECTION.OWNER_TODAY,
      refType: "briefing",
      refId: item.id,
      severity: deadlineSeverity(item.dueAt ? daysBetween(today, item.dueAt) : null),
      title: item.title,
      detail: item.kind === "approval_pending"
        ? "승인은 사용자만 할 수 있습니다."
        : "브리핑이 오늘 처리 대상으로 올린 항목입니다.",
      origin: ORIGIN.ACTUAL,
      evidence: [{ kind: "task", ref: `briefing:${item.id ?? item.title}` }],
      staffId: resolveStaff(item.owner),
      dueAt: item.dueAt
    }));
  }
  for (const entry of Array.isArray(schedule.today) ? schedule.today : []) {
    if (!isPlainObject(entry)) continue;
    put(advice({
      section: ADVISORY_SECTION.OWNER_TODAY,
      refType: "schedule",
      refId: textOrNull(entry.id) ?? textOrNull(entry.title),
      severity: ADVICE_SEVERITY.INFO,
      title: textOrNull(entry.title) ?? "오늘 일정",
      detail: "일정에 잡힌 오늘 항목입니다.",
      origin: ORIGIN.ACTUAL,
      evidence: [{ kind: "calendar", ref: textOrNull(entry.ref) ?? "calendar:primary" }],
      dueAt: today
    }));
  }

  /* 2. AI 직원에게 위임할 업무 ------------------------------------------ */
  const delegated = new Map();
  for (const item of [...briefing.delegateItems, ...tasks]) {
    const staffId = resolveStaff(item.owner ?? item.assigneeId ?? item.assignee);
    if (staffId === null) continue;
    const key = `${staffId}:${textOrNull(item.id) ?? textOrNull(item.title)}`;
    if (delegated.has(key)) continue;
    delegated.set(key, true);
    put(advice({
      section: ADVISORY_SECTION.DELEGATE,
      refType: "task",
      refId: textOrNull(item.id) ?? textOrNull(item.title),
      severity: ADVICE_SEVERITY.INFO,
      title: textOrNull(item.title) ?? "업무",
      detail: `${staffId} 담당으로 잡혀 있습니다. 사용자가 직접 할 일이 아니면 그대로 맡기세요.`,
      origin: ORIGIN.ACTUAL,
      evidence: [{ kind: "task", ref: `task:${textOrNull(item.id) ?? "(id 없음)"}` }],
      staffId,
      dueAt: textOrNull(item.dueAt) ?? textOrNull(item.dueDate)
    }));
  }

  /* 3. 마감 임박 업무 --------------------------------------------------- */
  const deadlineSeen = new Set();
  const addDeadline = (entry) => {
    const key = `${entry.refType}:${entry.refId}`;
    if (deadlineSeen.has(key)) return;
    deadlineSeen.add(key);
    put(entry);
  };
  for (const item of briefing.deadlineItems) {
    const daysLeft = item.dueAt ? daysBetween(today, item.dueAt) : null;
    addDeadline(advice({
      section: ADVISORY_SECTION.DEADLINES,
      refType: "briefing",
      refId: item.id ?? item.title,
      severity: deadlineSeverity(daysLeft),
      title: item.title,
      detail: isFiniteNumber(daysLeft) ? (daysLeft < 0 ? `${Math.abs(daysLeft)}일 지났습니다.` : `D-${daysLeft}`) : "마감일 미확인",
      origin: ORIGIN.ACTUAL,
      evidence: [{ kind: "task", ref: `briefing:${item.id ?? item.title}` }],
      dueAt: item.dueAt
    }));
  }
  for (const entry of Array.isArray(schedule.upcoming) ? schedule.upcoming : []) {
    if (!isPlainObject(entry)) continue;
    const dueAt = textOrNull(entry.dueAt) ?? textOrNull(entry.due);
    const daysLeft = dueAt ? daysBetween(today, dueAt) : null;
    if (isFiniteNumber(daysLeft) && daysLeft > 3) continue;
    addDeadline(advice({
      section: ADVISORY_SECTION.DEADLINES,
      refType: "schedule",
      refId: textOrNull(entry.id) ?? textOrNull(entry.title),
      severity: deadlineSeverity(daysLeft),
      title: textOrNull(entry.title) ?? "마감 항목",
      detail: isFiniteNumber(daysLeft) ? (daysLeft < 0 ? `${Math.abs(daysLeft)}일 지났습니다.` : `D-${daysLeft}`) : "마감일 미확인",
      origin: ORIGIN.ACTUAL,
      evidence: [{ kind: "calendar", ref: textOrNull(entry.ref) ?? "calendar:primary" }],
      staffId: resolveStaff(entry.owner),
      dueAt
    }));
  }
  for (const item of opportunities) {
    if (!item.open || !isFiniteNumber(item.daysLeft) || item.daysLeft > 3) continue;
    addDeadline(advice({
      section: ADVISORY_SECTION.DEADLINES,
      refType: "opportunity",
      refId: item.id,
      severity: deadlineSeverity(item.daysLeft),
      title: item.title,
      detail: `${item.categoryLabel ?? "기회"} · ${item.origin === ORIGIN.AI_RECOMMENDED ? "AI 추천" : "실제 제안"} · ${item.daysLeft < 0 ? `${Math.abs(item.daysLeft)}일 지남` : `D-${item.daysLeft}`}`,
      origin: item.origin,
      evidence: item.evidence,
      staffId: item.ownerStaffId,
      dueAt: item.due
    }));
  }
  for (const decision of decisions) {
    if (decision.origin !== ORIGIN.ACTUAL || !decision.reviewDue) continue;
    const overdue = Math.max(...Object.values(decision.reviews).map(review => review.overdueDays ?? 0), 0);
    addDeadline(advice({
      section: ADVISORY_SECTION.DEADLINES,
      refType: "decision_review",
      refId: decision.id,
      severity: overdue >= 14 ? ADVICE_SEVERITY.RISK : ADVICE_SEVERITY.WARN,
      title: `회고: ${decision.title}`,
      detail: `30/90일 회고가 ${overdue}일 밀렸습니다.`,
      origin: ORIGIN.ACTUAL,
      evidence: decision.evidence,
      dueAt: Object.values(decision.reviews).find(review => review.due)?.dueAt ?? null
    }));
  }

  /* 4. 수익화 기회 ------------------------------------------------------ */
  const ranked = [...opportunities]
    .filter(item => item.open)
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  for (const item of ranked.slice(0, 5)) {
    put(advice({
      section: ADVISORY_SECTION.REVENUE,
      refType: "opportunity",
      refId: item.id,
      severity: item.overdue ? ADVICE_SEVERITY.WARN : ADVICE_SEVERITY.INFO,
      title: `${item.origin === ORIGIN.AI_RECOMMENDED ? "[AI 추천] " : "[실제 제안] "}${item.title}`,
      detail: [
        item.categoryLabel,
        isFiniteNumber(item.hourlyYield) ? `시간당 ${Math.round(item.hourlyYield).toLocaleString("ko-KR")}원` : "시간당 이익 미입력",
        isFiniteNumber(item.netProfit) ? `순이익 ${Math.round(item.netProfit).toLocaleString("ko-KR")}원` : "순이익 미입력",
        item.recurringLabel ? `반복 ${item.recurringLabel}` : null
      ].filter(Boolean).join(" · "),
      origin: item.origin,
      evidence: item.evidence,
      staffId: item.ownerStaffId,
      dueAt: item.due,
      value: { score: item.score, hourlyYield: item.hourlyYield }
    }));
  }
  if (revenue) {
    const net = revenue.metrics?.monthlyNetProfit?.value ?? null;
    const achievement = revenue.metrics?.targetAchievement?.value ?? null;
    if (isFiniteNumber(net) && isFiniteNumber(achievement)) {
      put(advice({
        section: ADVISORY_SECTION.REVENUE,
        refType: "freedom",
        refId: "target_gap",
        severity: achievement < 30 ? ADVICE_SEVERITY.RISK : ADVICE_SEVERITY.INFO,
        title: `2031 목표의 ${round(achievement, 1)}% 수준`,
        detail: `월 사업 순이익 ${Math.round(net).toLocaleString("ko-KR")}원 · 목표 ${FREEDOM_TARGET.monthlyNetProfit.toLocaleString("ko-KR")}원`,
        origin: revenue.dataBasis === "actual" || revenue.dataBasis === "actual_and_assumptions" ? ORIGIN.ACTUAL : ORIGIN.ASSUMPTION,
        evidence: [{ kind: "sheet", ref: "revenue:monthly_ledger" }],
        value: { net, achievement }
      }));
    }
    const recurringShare = revenue.metrics?.recurringShare?.value ?? null;
    if (isFiniteNumber(recurringShare) && recurringShare < 20) {
      put(advice({
        section: ADVISORY_SECTION.REVENUE,
        refType: "freedom",
        refId: "recurring_low",
        severity: ADVICE_SEVERITY.WARN,
        title: `반복 수익 비중 ${round(recurringShare, 1)}%`,
        detail: "반복 수익이 20% 아래면 매달 처음부터 다시 버는 구조입니다. 반복 상품·구독·정기 대행을 먼저 늘리세요.",
        origin: ORIGIN.DERIVED,
        evidence: [{ kind: "sheet", ref: "revenue:monthly_ledger" }],
        value: { recurringShare }
      }));
    }
  }

  /* 5. 반복 업무·자동화 후보 -------------------------------------------- */
  const automationKeys = new Set(existingAutomations.map(item => textOrNull(item.key) ?? textOrNull(item.title)).filter(Boolean));
  for (const task of tasks) {
    const repetitive = task.repetitive === true;
    if (!repetitive || task.automated === true) continue;
    const key = textOrNull(task.automation_key) ?? textOrNull(task.id) ?? textOrNull(task.title);
    if (key && automationKeys.has(key)) continue;
    const minutes = isFiniteNumber(task.minutesPerRun) ? task.minutesPerRun : null;
    const runs = isFiniteNumber(task.runsPerWeek) ? task.runsPerWeek : null;
    const monthlyHours = isFiniteNumber(minutes) && isFiniteNumber(runs)
      ? round((minutes * runs * 4.345) / 60, 1)
      : null;
    put(advice({
      section: ADVISORY_SECTION.AUTOMATION,
      refType: "task",
      refId: textOrNull(task.id) ?? textOrNull(task.title),
      severity: isFiniteNumber(monthlyHours) && monthlyHours >= 4 ? ADVICE_SEVERITY.WARN : ADVICE_SEVERITY.INFO,
      title: `자동화 후보: ${textOrNull(task.title) ?? "반복 업무"}`,
      detail: isFiniteNumber(monthlyHours)
        ? `월 약 ${monthlyHours}시간이 반복됩니다. 규칙 기반 자동화로 줄일 수 있는지 확인하세요.`
        : "반복 업무로 표시됐지만 실행 횟수·소요 시간이 없어 절감 시간을 계산하지 않았습니다.",
      origin: ORIGIN.AI_RECOMMENDED,
      evidence: [{ kind: "task", ref: `task:${textOrNull(task.id) ?? "(id 없음)"}` }],
      staffId: resolveStaff(task.assigneeId ?? task.assignee),
      value: { monthlyHours }
    }));
  }
  for (const item of opportunities) {
    if (!item.open || item.origin !== ORIGIN.ACTUAL) continue;
    if (!isFiniteNumber(item.hourlyYield) || item.hourlyYield >= 30000) continue;
    put(advice({
      section: ADVISORY_SECTION.AUTOMATION,
      refType: "opportunity",
      refId: item.id,
      severity: ADVICE_SEVERITY.INFO,
      title: `단가 낮은 실제 제안: ${item.title}`,
      detail: `시간당 ${Math.round(item.hourlyYield).toLocaleString("ko-KR")}원 — 템플릿·자동화로 시간을 줄이지 않으면 남는 게 적습니다.`,
      origin: ORIGIN.DERIVED,
      evidence: item.evidence,
      value: { hourlyYield: item.hourlyYield }
    }));
  }

  /* 6. 업무 병목 -------------------------------------------------------- */
  for (const item of bottlenecks) {
    const waiting = isFiniteNumber(item.waitingDays) ? item.waitingDays : null;
    put(advice({
      section: ADVISORY_SECTION.BOTTLENECK,
      refType: "bottleneck",
      refId: textOrNull(item.taskId) ?? textOrNull(item.title),
      severity: isFiniteNumber(waiting) && waiting >= 3 ? ADVICE_SEVERITY.RISK : ADVICE_SEVERITY.WARN,
      title: `병목: ${textOrNull(item.title) ?? "업무"}`,
      detail: isFiniteNumber(waiting) ? `${waiting}일째 멈춰 있습니다.` : "진행이 더뎌지고 있습니다.",
      origin: ORIGIN.ACTUAL,
      evidence: [{ kind: isNonEmptyText(item.taskId) ? "task" : "reference", ref: textOrNull(item.taskId) ?? "bottleneck" }],
      staffId: resolveStaff(item.owner)
    }));
  }
  for (const task of tasks) {
    const blocked = task.status === "blocked" || task.status === "waiting_approval";
    const waiting = isFiniteNumber(task.waitingDays) ? task.waitingDays : 0;
    if (!blocked && waiting < 3) continue;
    if (bottlenecks.some(item => textOrNull(item.taskId) === textOrNull(task.id))) continue;
    put(advice({
      section: ADVISORY_SECTION.BOTTLENECK,
      refType: "task",
      refId: textOrNull(task.id) ?? textOrNull(task.title),
      severity: waiting >= 3 || task.status === "blocked" ? ADVICE_SEVERITY.RISK : ADVICE_SEVERITY.WARN,
      title: `멈춘 업무: ${textOrNull(task.title) ?? "업무"}`,
      detail: task.status === "waiting_approval" ? "승인 대기 중입니다." : (waiting >= 3 ? `${waiting}일째 대기 중입니다.` : "막혀 있습니다."),
      origin: ORIGIN.ACTUAL,
      evidence: [{ kind: "task", ref: `task:${textOrNull(task.id) ?? "(id 없음)"}` }],
      staffId: resolveStaff(task.assigneeId ?? task.assignee)
    }));
  }

  /* 7. 토큰 소진·업무 재배정 -------------------------------------------- */
  const staffIndex = new Map();
  for (const person of staff) {
    const id = resolveStaff(person.staffId ?? person.id);
    if (id === null) continue;
    staffIndex.set(id, {
      staffId: id,
      status: STAFF_STATUS_SET.has(person.effectiveStatus) ? person.effectiveStatus : "unknown",
      activeTaskCount: isFiniteNumber(person.activeTaskCount) ? person.activeTaskCount : null,
      displayName: textOrNull(person.displayName) ?? id
    });
  }
  const exhausted = [...staffIndex.values()].filter(person => person.status === "quota_exhausted");
  for (const person of exhausted) {
    const candidates = [...staffIndex.values()]
      .filter(other => other.staffId !== person.staffId && ACTIVE_STAFF.includes(other.status))
      .sort((a, b) => (a.activeTaskCount ?? 999) - (b.activeTaskCount ?? 999));
    const target = candidates[0] ?? null;
    const openTasks = tasks.filter(task => resolveStaff(task.assigneeId ?? task.assignee) === person.staffId
      && !["completed", "cancelled"].includes(task.status));
    const moveable = openTasks.filter(task => !["in_progress", "review"].includes(task.status));
    put(advice({
      section: ADVISORY_SECTION.TOKEN,
      refType: "staff",
      refId: person.staffId,
      severity: ADVICE_SEVERITY.RISK,
      title: `${person.displayName} 토큰 소진`,
      detail: target === null
        ? "재배정할 여유 직원이 없습니다. 업무를 멈추고 사용자가 우선순위를 정해야 합니다."
        : `대기 중 업무 ${moveable.length}건을 ${target.displayName}(진행 ${target.activeTaskCount ?? 0}건)에게 넘기는 안을 제안합니다. 승인 뒤에 옮깁니다.`,
      origin: ORIGIN.AI_RECOMMENDED,
      evidence: [{ kind: "task", ref: `staff:${person.staffId}` }],
      staffId: target?.staffId ?? null,
      value: { moveable: moveable.length, target: target?.staffId ?? null }
    }));
  }
  if (staffIndex.size > 0 && exhausted.length === 0) {
    put(advice({
      section: ADVISORY_SECTION.TOKEN,
      refType: "staff",
      refId: "quota_ok",
      severity: ADVICE_SEVERITY.INFO,
      title: "토큰 소진 직원 없음",
      detail: "보고된 상태 기준으로 재배정이 필요한 직원이 없습니다.",
      origin: ORIGIN.ACTUAL,
      evidence: [{ kind: "task", ref: "staff-status:reports" }]
    }));
  }

  /* 8. 만다라트 다음 행동 ----------------------------------------------- */
  let unmeasured = 0;
  for (const goal of goals) {
    const rawId = textOrNull(goal.goalId ?? goal.id);
    const parsed = parseGoalId(rawId);
    if (parsed === null) continue;
    const progress = isFiniteNumber(goal.progress) ? goal.progress : null;
    const dueAt = textOrNull(goal.dueAt ?? goal.due);
    const daysLeft = dueAt ? daysBetween(today, dueAt) : null;
    if (progress === null) unmeasured += 1;
    const blocker = textOrNull(goal.blocker);
    let action;
    let severity = ADVICE_SEVERITY.INFO;
    if (blocker !== null) {
      action = `막힌 이유 해소: ${blocker}`;
      severity = ADVICE_SEVERITY.WARN;
    } else if (progress === null) {
      action = "측정 지표를 먼저 붙이세요. 측정되지 않은 목표는 달성률에 잡히지 않습니다.";
      severity = ADVICE_SEVERITY.WARN;
    } else if (progress >= 100) {
      action = "이미 달성했습니다. 다음 목표를 정하거나 이력을 닫으세요.";
    } else if (isFiniteNumber(daysLeft) && daysLeft <= 14) {
      action = `마감이 ${daysLeft}일 남았습니다. 이번 주에 1회 실행 기록을 남기세요.`;
      severity = ADVICE_SEVERITY.WARN;
    } else {
      action = "이번 주에 1회 실행하고 진척을 기록하세요.";
    }
    put(advice({
      section: ADVISORY_SECTION.MANDALART,
      refType: "goal",
      refId: rawId,
      severity,
      title: `${rawId} ${textOrNull(goal.title) ?? ""}`.trim(),
      detail: action,
      origin: ORIGIN.DERIVED,
      evidence: [{ kind: "document", ref: "mandalart:goals" }],
      dueAt,
      value: { areaId: parsed.areaId, progress }
    }));
  }
  if (goals.length > 0 && unmeasured > 0) {
    put(advice({
      section: ADVISORY_SECTION.MANDALART,
      refType: "goal",
      refId: "unmeasured",
      severity: ADVICE_SEVERITY.WARN,
      title: `측정 없는 목표 ${unmeasured}개`,
      detail: "달성률에 잡히지 않는 목표입니다. 지표부터 정하세요.",
      origin: ORIGIN.DERIVED,
      evidence: [{ kind: "document", ref: "mandalart:goals" }]
    }));
  }

  /* 9. 보류·중단 제안 --------------------------------------------------- */
  for (const item of opportunities) {
    if (!item.open) continue;
    const stale = isFiniteNumber(item.daysLeft) && item.daysLeft < -7;
    const lowValue = isFiniteNumber(item.hourlyYield) && item.hourlyYield < 10000
      && item.origin === ORIGIN.ACTUAL;
    if (!stale && !lowValue) continue;
    put(advice({
      section: ADVISORY_SECTION.HOLD_OR_STOP,
      refType: "opportunity",
      refId: item.id,
      severity: ADVICE_SEVERITY.WARN,
      title: `중단 검토: ${item.title}`,
      detail: stale
        ? `마감이 ${Math.abs(item.daysLeft)}일 지났는데 열려 있습니다. 닫거나 다시 협의하세요.`
        : `시간당 ${Math.round(item.hourlyYield).toLocaleString("ko-KR")}원 — 반복 수익도 없으면 중단을 검토하세요.`,
      origin: ORIGIN.AI_RECOMMENDED,
      evidence: item.evidence,
      value: { daysLeft: item.daysLeft ?? null, hourlyYield: item.hourlyYield ?? null }
    }));
  }
  for (const decision of decisions) {
    if (decision.origin !== ORIGIN.ACTUAL) continue;
    const overdue = Math.max(0, ...Object.values(decision.reviews).map(review => review.overdueDays ?? 0));
    if (overdue < 30) continue;
    put(advice({
      section: ADVISORY_SECTION.HOLD_OR_STOP,
      refType: "decision_review",
      refId: decision.id,
      severity: ADVICE_SEVERITY.INFO,
      title: `회고 장기 미기록: ${decision.title}`,
      detail: `${overdue}일째 회고가 없습니다. 결과를 모르는 결정은 다음 판단에 쓰지 마세요.`,
      origin: ORIGIN.AI_RECOMMENDED,
      evidence: decision.evidence
    }));
  }

  /* 꼬미 K3 신호 — 그대로 재사용 ---------------------------------------- */
  const kSignalsRaw = buildCeoAdvisorySignals({
    revenueCurrent: input.revenueCurrent ?? null,
    revenuePrevious: input.revenuePrevious ?? null,
    campaigns: input.campaigns ?? [],
    keywordChallengeRanks: input.keywordChallengeRanks ?? [],
    bottlenecks: [],
    opportunities: []
  });
  const kSignals = kSignalsRaw.map(item => Object.freeze({
    code: `K_${String(item.type ?? "signal").toUpperCase()}`,
    type: item.type ?? null,
    severity: item.severity === "high" ? ADVICE_SEVERITY.RISK : item.severity === "medium" ? ADVICE_SEVERITY.WARN : ADVICE_SEVERITY.INFO,
    message: item.message ?? item.type ?? "신호",
    module: K_MODULE_PATH,
    detail: item
  }));

  /* 정리 ---------------------------------------------------------------- */
  for (const key of ADVISORY_SECTION_ORDER) {
    sections[key].sort((a, b) => ADVICE_SEVERITY_ORDER[a.severity] - ADVICE_SEVERITY_ORDER[b.severity]);
  }
  const all = ADVISORY_SECTION_ORDER.flatMap(key => sections[key]);
  const counts = {
    risk: all.filter(item => item.severity === ADVICE_SEVERITY.RISK).length,
    warn: all.filter(item => item.severity === ADVICE_SEVERITY.WARN).length,
    info: all.filter(item => item.severity === ADVICE_SEVERITY.INFO).length,
    total: all.length
  };
  const topActions = all
    .filter(item => item.severity !== ADVICE_SEVERITY.INFO)
    .sort((a, b) => ADVICE_SEVERITY_ORDER[a.severity] - ADVICE_SEVERITY_ORDER[b.severity])
    .slice(0, 3);

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: "VILLAGE-NIGHT-G",
    mode: MODE,
    generatedAt: new Date(now).toISOString(),
    date: today,
    briefing: Object.freeze({
      consumed: briefing.consumed,
      builderCalled: false,
      source: briefing.consumed ? "existing_briefing_result" : "none",
      date: briefing.date
    }),
    summary: Object.freeze(counts),
    sections: Object.freeze(Object.fromEntries(
      ADVISORY_SECTION_ORDER.map(key => [key, Object.freeze(sections[key])])
    )),
    items: Object.freeze(all),
    topActions: Object.freeze(topActions),
    kSignals: Object.freeze(kSignals),
    dataBasis: Object.freeze({
      opportunities: opportunities.length > 0 ? LINK.PARTIAL : LINK.NOT_CONNECTED,
      decisions: decisions.length > 0 ? LINK.PARTIAL : LINK.NOT_CONNECTED,
      revenue: revenue ? revenue.dataIntegration ?? LINK.PARTIAL : LINK.NOT_CONNECTED,
      staff: staff.length > 0 ? LINK.PARTIAL : LINK.NOT_CONNECTED,
      goals: goals.length > 0 ? LINK.PARTIAL : LINK.NOT_CONNECTED,
      briefing: briefing.consumed ? "existing" : LINK.NOT_CONNECTED,
      kModule: K_MODULE_PATH
    }),
    aiAdvisor: Object.freeze({
      status: LINK.NOT_CONNECTED,
      reason: "유료 AI API 를 호출하지 않습니다. 문장 다듬기가 필요하면 아래 요청서를 연결된 AI 에 넘깁니다.",
      request: Object.freeze({
        task: "CEO_STRATEGY_ADVISORY",
        inputs: Object.freeze(all.slice(0, 20).map(item => ({
          id: item.id,
          section: item.section,
          severity: item.severity,
          origin: item.origin,
          evidence: item.evidence
        }))),
        constraints: Object.freeze([
          "비용 0원",
          "확인되지 않은 수치는 쓰지 않기",
          "실행하지 않고 제안만",
          "실제 기록과 AI 제안을 섞지 않기"
        ])
      })
    })
  });
}

/** 공개 투영 — 제목·금액 없이 개수와 상태만. */
export function buildAdvisoryPublicView(view) {
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: "VILLAGE-NIGHT-G",
    mode: view.mode,
    generatedAt: view.generatedAt,
    summary: view.summary,
    sections: Object.freeze(Object.fromEntries(
      ADVISORY_SECTION_ORDER.map(key => [key, view.sections[key].length])
    )),
    kSignals: view.kSignals.length,
    valuesExposed: false
  });
}

/** 테스트가 쓰는 최소 브리핑 모양 — 실제 브리핑 결과 구조와 같습니다. */
export function syntheticBriefing({ date = "2026-12-03" } = {}) {
  return {
    baseDate: date,
    todayTodos: [{ id: "todo-1", title: "샘플 오늘 할 일", dueDate: date }],
    imminentDeadlines: [{ id: "dl-1", title: "샘플 마감", dueDate: date }],
    reviewNeeded: [{ id: "review-1", title: "샘플 원고 검수" }],
    pendingApprovals: [{ id: "approval-1", title: "샘플 승인" }],
    incompleteTasks: [{ id: "task-1", title: "샘플 업무", ownerAgent: "kkomi", dueDate: date }]
  };
}

