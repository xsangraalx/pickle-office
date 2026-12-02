/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 신규 확장 모듈 공통 정의
 *
 * P1 모듈은 기존 10개 건물 패널과 하단 메뉴 4개(CEO 브리핑 · AI 직원 관리 ·
 * SNS 현황 · Life Planner) 안쪽 화면으로만 붙습니다. 새 건물·새 대시보드를
 * 만들지 않기 위해, 화면에 나갈 수 있는 자리(mount point)도 여기서 고정합니다.
 *
 * 이 파일은 값만 정의합니다. 계산도, 저장도, 네트워크 호출도 없습니다.
 */

export const P1_VERSION = "0.1.0";
export const P1_TASK_ID = "VILLAGE-V1.2-P1";

/** 값이 없을 때 화면에 쓰는 말 — 0 이나 빈칸으로 대신하지 않습니다. */
export const NOT_CONNECTED_TEXT = "미연동";

/** 데이터 연결 상태. 연결 안 됨과 값 없음(0)을 구분합니다. */
export const LINK = Object.freeze({
  NOT_CONNECTED: "NOT_CONNECTED",
  MANUAL: "manual",
  IMPORTED: "imported",
  READ_ONLY: "read_only",
  CONNECTED: "connected"
});

/** 화면 배지 문구 — LINK 값 → 한국어. */
export const LINK_LABEL = Object.freeze({
  [LINK.NOT_CONNECTED]: NOT_CONNECTED_TEXT,
  [LINK.MANUAL]: "수동 입력",
  [LINK.IMPORTED]: "가져옴",
  [LINK.READ_ONLY]: "읽기 전용",
  [LINK.CONNECTED]: "연결됨"
});

/** 데이터를 못 받았을 때 쓰는 지표 상태 — null 값과 함께 내보냅니다. */
export const METRIC_STATE = Object.freeze({
  OK: "OK",
  EMPTY: "empty",
  PARTIAL: "partial",
  NOT_CONNECTED: "NOT_CONNECTED"
});

/** 사업 기회 종류 (본사 오피스 · CEO 집무실). */
export const OPPORTUNITY_KIND = Object.freeze({
  AD: "ad",
  GROUP_BUY: "group_buy",
  AGENCY: "agency",
  NEW_BUSINESS: "new_business"
});

export const OPPORTUNITY_KIND_LABEL = Object.freeze({
  [OPPORTUNITY_KIND.AD]: "광고",
  [OPPORTUNITY_KIND.GROUP_BUY]: "공동구매",
  [OPPORTUNITY_KIND.AGENCY]: "대행",
  [OPPORTUNITY_KIND.NEW_BUSINESS]: "신규 사업"
});

export const OPPORTUNITY_STATUS = Object.freeze({
  DRAFT: "draft",
  REVIEW: "review",
  ACTIVE: "active",
  CLOSED: "closed",
  REJECTED: "rejected"
});

/** 의사결정 기록 (본사 오피스 · CEO 집무실). */
export const DECISION_OUTCOME = Object.freeze({
  PENDING: "pending",
  SUCCESS: "success",
  MIXED: "mixed",
  FAIL: "fail"
});

export const REVIEW_HORIZON_DAYS = Object.freeze([30, 90]);

/** 학습 영상 상태 5단계 (교육센터 · 기존 AI Learning Hub 재사용). */
export const VIDEO_STATUS = Object.freeze({
  UNWATCHED: "unwatched",
  SUMMARIZED: "summarized",
  LEARNING: "learning",
  COMPLETED: "completed",
  APPLIED: "applied"
});

export const VIDEO_STATUS_LABEL = Object.freeze({
  [VIDEO_STATUS.UNWATCHED]: "미시청",
  [VIDEO_STATUS.SUMMARIZED]: "요약 확인",
  [VIDEO_STATUS.LEARNING]: "학습 중",
  [VIDEO_STATUS.COMPLETED]: "학습 완료",
  [VIDEO_STATUS.APPLIED]: "실무 적용"
});

/** 상태 전이 — 뒤로 되돌리는 것도 기록이므로 허용합니다(초기화만 없음). */
export const VIDEO_TRANSITIONS = Object.freeze({
  [VIDEO_STATUS.UNWATCHED]: Object.freeze([VIDEO_STATUS.SUMMARIZED]),
  [VIDEO_STATUS.SUMMARIZED]: Object.freeze([VIDEO_STATUS.LEARNING, VIDEO_STATUS.UNWATCHED]),
  [VIDEO_STATUS.LEARNING]: Object.freeze([VIDEO_STATUS.COMPLETED, VIDEO_STATUS.SUMMARIZED]),
  [VIDEO_STATUS.COMPLETED]: Object.freeze([VIDEO_STATUS.APPLIED, VIDEO_STATUS.LEARNING]),
  [VIDEO_STATUS.APPLIED]: Object.freeze([VIDEO_STATUS.COMPLETED])
});

/** 세컨드 브레인(교육센터): 영상·책·뉴스·링크·아이디어 통합 아카이빙. */
export const ARCHIVE_KIND = Object.freeze({
  VIDEO: "video",
  BOOK: "book",
  NEWS: "news",
  LINK: "link",
  IDEA: "idea"
});

export const ARCHIVE_KIND_LABEL = Object.freeze({
  [ARCHIVE_KIND.VIDEO]: "영상",
  [ARCHIVE_KIND.BOOK]: "책",
  [ARCHIVE_KIND.NEWS]: "뉴스",
  [ARCHIVE_KIND.LINK]: "링크",
  [ARCHIVE_KIND.IDEA]: "아이디어"
});

/** 콘텐츠 트렌드 레이더 분야 (자동화 스튜디오). */
export const TREND_FIELD = Object.freeze({
  BEAUTY: "beauty",
  LIVING: "living",
  PARENTING: "parenting",
  AI: "ai"
});

export const TREND_FIELD_LABEL = Object.freeze({
  [TREND_FIELD.BEAUTY]: "뷰티",
  [TREND_FIELD.LIVING]: "리빙",
  [TREND_FIELD.PARENTING]: "육아",
  [TREND_FIELD.AI]: "AI"
});

/**
 * 분야 → 발행 후보가 향하는 블로그 계정.
 * 계정 ID 는 블로그 운영에서 쓰는 값 그대로이고, 새 계정을 만들지 않습니다.
 * `null` 은 아직 발행 계정이 정해지지 않은 분야입니다(임의 배정 금지).
 */
export const TREND_ACCOUNT = Object.freeze({
  [TREND_FIELD.BEAUTY]: "xsangraalx",
  [TREND_FIELD.LIVING]: "mirca1004",
  [TREND_FIELD.PARENTING]: "tatu1545",
  [TREND_FIELD.AI]: null
});

/** 시간 가계부 분류 (Life House). */
export const TIME_CATEGORY = Object.freeze({
  CORE_WORK: "core_work",
  SIDE_WORK: "side_work",
  LEARNING: "learning",
  FAMILY: "family",
  HOUSEHOLD: "household",
  REST: "rest",
  MOVE: "move",
  OTHER: "other"
});

export const TIME_CATEGORY_LABEL = Object.freeze({
  [TIME_CATEGORY.CORE_WORK]: "핵심 업무",
  [TIME_CATEGORY.SIDE_WORK]: "부수 업무",
  [TIME_CATEGORY.LEARNING]: "학습",
  [TIME_CATEGORY.FAMILY]: "가족",
  [TIME_CATEGORY.HOUSEHOLD]: "집안일",
  [TIME_CATEGORY.REST]: "휴식",
  [TIME_CATEGORY.MOVE]: "이동",
  [TIME_CATEGORY.OTHER]: "기타"
});

/** 2031 목표 — 수익관리센터 경제적 자유 시뮬레이터가 쓰는 목표값. */
export const FREEDOM_TARGET = Object.freeze({
  year: 2031,
  monthlyNetProfit: 10_000_000,
  weeklyCoreHours: 20
});

/** 건강·생활 루틴 영역 (Life House). 삼성 헬스 연동은 UI·인터페이스만 준비. */
export const ROUTINE_KIND = Object.freeze({
  SLEEP: "sleep",
  STEPS: "steps",
  BLOOD_PRESSURE: "blood_pressure",
  MEDICATION: "medication",
  WATER: "water",
  EXERCISE: "exercise",
  MEAL: "meal"
});

export const ROUTINE_KIND_LABEL = Object.freeze({
  [ROUTINE_KIND.SLEEP]: "수면",
  [ROUTINE_KIND.STEPS]: "걸음 수",
  [ROUTINE_KIND.BLOOD_PRESSURE]: "혈압",
  [ROUTINE_KIND.MEDICATION]: "복약",
  [ROUTINE_KIND.WATER]: "수분",
  [ROUTINE_KIND.EXERCISE]: "운동",
  [ROUTINE_KIND.MEAL]: "식사"
});

export function linkLabel(link) {
  return LINK_LABEL[link] ?? NOT_CONNECTED_TEXT;
}

/** 0 이 아닌 "값 없음" 을 만드는 유일한 통로. */
export function missingMetric(state = METRIC_STATE.NOT_CONNECTED) {
  return Object.freeze({ value: null, state });
}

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

/** 한국 시간(KST) 기준 날짜 키. */
export function kstDateKey(time = Date.now()) {
  if (!isFiniteNumber(time)) return null;
  return new Date(time + 9 * 3600000).toISOString().slice(0, 10);
}

/** ISO 주 키(월요일 시작) — "2026-W49". */
export function isoWeekKey(value) {
  const time = typeof value === "string" ? parseDateKey(value) : value;
  if (!isFiniteNumber(time)) return null;
  const date = new Date(time);
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day + 3);
  const firstThursday = Date.UTC(date.getUTCFullYear(), 0, 4);
  const firstDay = (new Date(firstThursday).getUTCDay() + 6) % 7;
  const week1 = firstThursday - firstDay * 86400000 + 3 * 86400000;
  const week = 1 + Math.round((date.getTime() - week1) / (7 * 86400000));
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** 깊은 복사(작은 데이터 전용) — 원본 데이터셋을 건드리지 않기 위해 씁니다. */
export function copy(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
