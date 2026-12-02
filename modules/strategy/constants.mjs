/**
 * Pickle AI Village — VILLAGE-NIGHT-G | 경영·전략 시스템 공통 정의
 * Version: 1.0.0
 *
 * 이 파일은 **값과 규칙만** 정의합니다. 계산·저장·네트워크·AI 호출이 없습니다.
 *
 * 이 모듈은 포로리 V1.2 통합본(`modules/p1/*`)을 수정하지 않고 그 위에 얹는
 * 독립 모듈입니다. 그래서 P1 상수를 import 하지 않고, 공통 계약
 * (`contracts/shared-contract.mjs`)의 직원 ID·목표 ID 규칙만 빌려 씁니다.
 *
 * 값의 출처를 세 가지로 구분합니다. 이 구분이 이 모듈의 핵심 계약입니다.
 *   actual        — 실제 기록(시트·메일·업무 기록·사용자 결정). 근거 참조가 있어야 합니다.
 *   ai_recommended— AI(또는 규칙 엔진)가 제안한 아이디어. 실제 제안이 아닙니다.
 *   assumption    — 시뮬레이션용 가정값. 실제값과 절대 섞지 않습니다.
 */

export const SCHEMA_VERSION = "1.0.0";
export const TASK_ID = "VILLAGE-NIGHT-G";

/** 값이 없을 때 화면에 쓰는 말 — 0 이나 빈칸으로 대신하지 않습니다. */
export const NOT_CONNECTED_TEXT = "미연동";

/** 데이터 연결 상태. 공통 계약의 4개 값을 그대로 씁니다. */
export const LINK = Object.freeze({
  NOT_CONNECTED: "not_connected",
  PARTIAL: "partial",
  ERROR: "error",
  CONNECTED: "connected"
});

export const LINK_LABEL = Object.freeze({
  [LINK.NOT_CONNECTED]: NOT_CONNECTED_TEXT,
  [LINK.PARTIAL]: "일부 연결",
  [LINK.ERROR]: "연결 오류",
  [LINK.CONNECTED]: "연결됨"
});

/** 지표 상태. 값이 null 인 이유를 화면이 구분할 수 있게 합니다. */
export const METRIC_STATE = Object.freeze({
  OK: "OK",
  EMPTY: "empty",
  PARTIAL: "partial",
  NOT_CONNECTED: "NOT_CONNECTED"
});

/** 값의 출처. 모든 레코드·지표가 이 셋 중 하나를 답니다. */
export const ORIGIN = Object.freeze({
  ACTUAL: "actual",
  DERIVED: "derived",
  AI_RECOMMENDED: "ai_recommended",
  ASSUMPTION: "assumption",
  GOAL: "goal"
});

export const ORIGIN_LABEL = Object.freeze({
  [ORIGIN.ACTUAL]: "실제 기록",
  [ORIGIN.DERIVED]: "규칙 계산",
  [ORIGIN.AI_RECOMMENDED]: "AI 추천",
  [ORIGIN.ASSUMPTION]: "가정값",
  [ORIGIN.GOAL]: "목표값"
});

/* ------------------------------------------------------------------ *
 * 1. 사업 기회 관리센터
 * ------------------------------------------------------------------ */

/** 사업 기회 5분류 — 사용자가 지시한 분류 그대로입니다. */
export const OPPORTUNITY_CATEGORY = Object.freeze({
  GROUP_BUY: "group_buy",
  AD_SPONSORSHIP: "ad_sponsorship",
  MARKETING_AGENCY: "marketing_agency",
  NEW_BUSINESS_IDEA: "new_business_idea",
  PARTNERSHIP: "partnership"
});

export const OPPORTUNITY_CATEGORY_LABEL = Object.freeze({
  [OPPORTUNITY_CATEGORY.GROUP_BUY]: "공동구매 제안",
  [OPPORTUNITY_CATEGORY.AD_SPONSORSHIP]: "광고·협찬 제안",
  [OPPORTUNITY_CATEGORY.MARKETING_AGENCY]: "마케팅 대행 문의",
  [OPPORTUNITY_CATEGORY.NEW_BUSINESS_IDEA]: "신규 사업 아이디어",
  [OPPORTUNITY_CATEGORY.PARTNERSHIP]: "제휴·협업 기회"
});

export const OPPORTUNITY_CATEGORIES = Object.freeze(Object.values(OPPORTUNITY_CATEGORY));

/** 진행 상태 — 열린 상태(open)와 닫힌 상태(closed)를 나눠 셉니다. */
export const OPPORTUNITY_STATUS = Object.freeze({
  INBOX: "inbox",
  REVIEWING: "reviewing",
  PROPOSED: "proposed",
  ACCEPTED: "accepted",
  IN_PROGRESS: "in_progress",
  DONE: "done",
  DECLINED: "declined",
  EXPIRED: "expired"
});

export const OPPORTUNITY_STATUS_LABEL = Object.freeze({
  [OPPORTUNITY_STATUS.INBOX]: "접수",
  [OPPORTUNITY_STATUS.REVIEWING]: "검토 중",
  [OPPORTUNITY_STATUS.PROPOSED]: "제안서 준비",
  [OPPORTUNITY_STATUS.ACCEPTED]: "수락",
  [OPPORTUNITY_STATUS.IN_PROGRESS]: "진행 중",
  [OPPORTUNITY_STATUS.DONE]: "완료",
  [OPPORTUNITY_STATUS.DECLINED]: "거절",
  [OPPORTUNITY_STATUS.EXPIRED]: "기한 지남"
});

export const OPPORTUNITY_OPEN_STATUSES = Object.freeze([
  OPPORTUNITY_STATUS.INBOX,
  OPPORTUNITY_STATUS.REVIEWING,
  OPPORTUNITY_STATUS.PROPOSED,
  OPPORTUNITY_STATUS.ACCEPTED,
  OPPORTUNITY_STATUS.IN_PROGRESS
]);

export const OPPORTUNITY_CLOSED_STATUSES = Object.freeze([
  OPPORTUNITY_STATUS.DONE,
  OPPORTUNITY_STATUS.DECLINED,
  OPPORTUNITY_STATUS.EXPIRED
]);

/** 반복 수익 가능성 — 5단계 대신 4단계로 두고, 비교용 점수만 따로 둡니다. */
export const RECURRING_POTENTIAL = Object.freeze({
  NONE: "none",
  LOW: "low",
  MEDIUM: "medium",
  HIGH: "high"
});

export const RECURRING_POTENTIAL_LABEL = Object.freeze({
  [RECURRING_POTENTIAL.NONE]: "없음",
  [RECURRING_POTENTIAL.LOW]: "낮음",
  [RECURRING_POTENTIAL.MEDIUM]: "보통",
  [RECURRING_POTENTIAL.HIGH]: "높음"
});

/** 반복 수익 점수 — **비교용**이며 매출 예측이 아닙니다. */
export const RECURRING_SCORE = Object.freeze({
  [RECURRING_POTENTIAL.NONE]: 0,
  [RECURRING_POTENTIAL.LOW]: 0.25,
  [RECURRING_POTENTIAL.MEDIUM]: 0.5,
  [RECURRING_POTENTIAL.HIGH]: 0.75
});

/** 기회 비교 점수 가중치와 만점 기준 — 화면에 같은 문구로 표시합니다. */
export const OPPORTUNITY_SCORE_WEIGHTS = Object.freeze({
  hourlyYield: 0.4,
  netProfit: 0.3,
  recurring: 0.2,
  probability: 0.1
});

export const OPPORTUNITY_SCORE_SCALE = Object.freeze({
  hourlyYield: 100_000,
  netProfit: 5_000_000
});

/* ------------------------------------------------------------------ *
 * 2. 의사결정 기록장
 * ------------------------------------------------------------------ */

/** 결정의 출처. `actual` 은 실제로 내린 결정, `ai_proposal` 은 아직 결정이 아닙니다. */
export const DECISION_ORIGIN = Object.freeze({
  ACTUAL: "actual",
  AI_PROPOSAL: "ai_proposal"
});

export const DECISION_OUTCOME = Object.freeze({
  PENDING: "pending",
  SUCCESS: "success",
  MIXED: "mixed",
  FAIL: "fail",
  UNKNOWN: "unknown"
});

export const DECISION_OUTCOME_LABEL = Object.freeze({
  [DECISION_OUTCOME.PENDING]: "결과 미기록",
  [DECISION_OUTCOME.SUCCESS]: "의도대로",
  [DECISION_OUTCOME.MIXED]: "일부 달성",
  [DECISION_OUTCOME.FAIL]: "의도와 다름",
  [DECISION_OUTCOME.UNKNOWN]: "판단 보류"
});

/** 회고 시점 — 결정일로부터 30일·90일. */
export const REVIEW_HORIZONS = Object.freeze([30, 90]);

/** 근거 종류 — 값이 아니라 **어디에 있는지**만 가리킵니다. */
export const EVIDENCE_KIND = Object.freeze({
  MEMORY: "memory",
  EPISODE: "episode",
  SHEET: "sheet",
  EMAIL: "email",
  CALENDAR: "calendar",
  TASK: "task",
  COMMIT: "commit",
  DOCUMENT: "document",
  USER_MESSAGE: "user_message"
});

export const EVIDENCE_KINDS = Object.freeze(Object.values(EVIDENCE_KIND));

/* ------------------------------------------------------------------ *
 * 3. AI CEO 전략 자문
 * ------------------------------------------------------------------ */

/** 자문 9개 항목 — 사용자가 지시한 순서 그대로입니다. */
export const ADVISORY_SECTION = Object.freeze({
  OWNER_TODAY: "owner_must_do_today",
  DELEGATE: "delegate_to_staff",
  DEADLINES: "imminent_deadlines",
  REVENUE: "revenue_opportunities",
  AUTOMATION: "repetitive_work_candidates",
  BOTTLENECK: "bottlenecks",
  TOKEN: "token_and_reassignment",
  MANDALART: "mandalart_next_actions",
  HOLD_OR_STOP: "hold_or_stop"
});

export const ADVISORY_SECTION_ORDER = Object.freeze([
  ADVISORY_SECTION.OWNER_TODAY,
  ADVISORY_SECTION.DELEGATE,
  ADVISORY_SECTION.DEADLINES,
  ADVISORY_SECTION.REVENUE,
  ADVISORY_SECTION.AUTOMATION,
  ADVISORY_SECTION.BOTTLENECK,
  ADVISORY_SECTION.TOKEN,
  ADVISORY_SECTION.MANDALART,
  ADVISORY_SECTION.HOLD_OR_STOP
]);

export const ADVISORY_SECTION_LABEL = Object.freeze({
  [ADVISORY_SECTION.OWNER_TODAY]: "오늘 사용자가 직접 해야 하는 일",
  [ADVISORY_SECTION.DELEGATE]: "AI 직원에게 위임할 업무",
  [ADVISORY_SECTION.DEADLINES]: "마감 임박 업무",
  [ADVISORY_SECTION.REVENUE]: "수익화 기회",
  [ADVISORY_SECTION.AUTOMATION]: "반복 업무·자동화 후보",
  [ADVISORY_SECTION.BOTTLENECK]: "업무 병목",
  [ADVISORY_SECTION.TOKEN]: "토큰 소진·업무 재배정",
  [ADVISORY_SECTION.MANDALART]: "만다라트 다음 행동",
  [ADVISORY_SECTION.HOLD_OR_STOP]: "보류·중단 제안"
});

export const ADVICE_SEVERITY = Object.freeze({
  RISK: "risk",
  WARN: "warn",
  INFO: "info"
});

export const ADVICE_SEVERITY_ORDER = Object.freeze({
  [ADVICE_SEVERITY.RISK]: 0,
  [ADVICE_SEVERITY.WARN]: 1,
  [ADVICE_SEVERITY.INFO]: 2
});

/* ------------------------------------------------------------------ *
 * 4. 경제적 자유 시뮬레이터
 * ------------------------------------------------------------------ */

/** 2031 목표 — 사용자가 정한 값(월 순이익 1,000만 원·주 20시간). */
export const FREEDOM_TARGET = Object.freeze({
  year: 2031,
  monthlyNetProfit: 10_000_000,
  weeklyCoreHours: 20
});

export const FREEDOM_METRIC = Object.freeze({
  SALARY_REPLACEMENT: "salary_replacement_rate",
  LIVING_COVERAGE: "living_expense_coverage_rate",
  RECURRING_SHARE: "recurring_revenue_share",
  MONTHLY_NET_PROFIT: "monthly_business_net_profit",
  HOURLY_PROFIT: "hourly_profit",
  TARGET_ACHIEVEMENT: "target_achievement_rate"
});

/**
 * 3개 시나리오 — **모델 가정값**입니다. 실제 예측이 아닙니다.
 * `monthlyGrowthPct` 는 월 사업 순이익의 월평균 성장률, `monthlyCostIncrease` 는
 * 매월 늘어나는 고정비(원)입니다. 화면과 보고서에 이 문구를 함께 내보냅니다.
 */
export const SCENARIO = Object.freeze({
  CONSERVATIVE: "conservative",
  BASE: "base",
  GROWTH: "growth"
});

export const SCENARIO_ORDER = Object.freeze([SCENARIO.CONSERVATIVE, SCENARIO.BASE, SCENARIO.GROWTH]);

export const SCENARIO_LABEL = Object.freeze({
  [SCENARIO.CONSERVATIVE]: "보수적",
  [SCENARIO.BASE]: "기본",
  [SCENARIO.GROWTH]: "성장"
});

/** 시나리오 기본값 — 사용자가 파일·화면에서 덮어쓸 수 있는 가정값입니다. */
export const SCENARIO_PRESETS = Object.freeze({
  [SCENARIO.CONSERVATIVE]: Object.freeze({
    monthlyGrowthPct: 1,
    monthlyCostIncrease: 0,
    hoursChangePct: 0,
    note: "현재 속도가 거의 유지된다고 보는 가정(월 +1%)."
  }),
  [SCENARIO.BASE]: Object.freeze({
    monthlyGrowthPct: 2.5,
    monthlyCostIncrease: 0,
    hoursChangePct: 0,
    note: "최근 흐름이 조금씩 개선된다고 보는 가정(월 +2.5%)."
  }),
  [SCENARIO.GROWTH]: Object.freeze({
    monthlyGrowthPct: 4,
    monthlyCostIncrease: 0,
    hoursChangePct: -1,
    note: "새 수익원이 붙는다고 보는 가정(월 +4%, 핵심 업무 시간 월 1% 감소)."
  })
});

export const SCENARIO_ASSUMPTION_NOTICE = "시나리오 수치는 계산을 위한 가정값이며 실제 예측이 아닙니다.";

/* ------------------------------------------------------------------ *
 * 5. 공통 도우미
 * ------------------------------------------------------------------ */

export function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function round(value, digits = 1) {
  if (!isFiniteNumber(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function percent(part, whole, digits = 1) {
  if (!isFiniteNumber(part) || !isFiniteNumber(whole) || whole <= 0) return null;
  return round((part / whole) * 100, digits);
}

/** "2026-12-03" → Date.UTC 값. 형식이 틀리면 null (던지지 않음). */
export function parseDateKey(value) {
  const text = String(value ?? "").trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  const time = Date.UTC(y, m - 1, d);
  const check = new Date(time);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return time;
}

/** KST 기준 날짜 키. */
export function kstDateKey(time = Date.now()) {
  if (!isFiniteNumber(time)) return null;
  return new Date(time + 9 * 3600000).toISOString().slice(0, 10);
}

export function daysBetween(fromKey, toKey) {
  const a = parseDateKey(fromKey);
  const b = parseDateKey(toKey);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86400000);
}

export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isNonEmptyText(value) {
  return typeof value === "string" && value.trim() !== "";
}

export function textOrNull(value) {
  return isNonEmptyText(value) ? String(value).trim() : null;
}

export function linkLabel(link) {
  return LINK_LABEL[link] ?? NOT_CONNECTED_TEXT;
}

/** 0 이 아닌 "값 없음" 을 만드는 유일한 통로. */
export function missingMetric(state = METRIC_STATE.NOT_CONNECTED, label = null) {
  return Object.freeze({ value: null, state, label });
}
