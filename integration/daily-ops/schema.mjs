/**
 * FINAL-K03 | 실사용 업무 데이터 연결 공통 스키마
 *
 * 곰뎅(FINAL-G02)의 `integration/real-data/`와 계약·경계 원칙을 공유하며,
 * 꼬미 전담 5대 업무 데이터(체험단 통합 마감 / 콘텐츠 현황 / 통합 일정 / 업무 결과 연결 / CEO 브리핑)를 정의합니다.
 * 이 파일에는 시트 ID·이메일·금액·개인정보 등 비공개 데이터가 포함되지 않습니다.
 */

export const SCHEMA_VERSION = '1.0.0';
export const TASK_ID = 'FINAL-K03';

export const CAMPAIGN_TYPES = Object.freeze({
  PRODUCT: 'product',
  VISIT: 'visit',
  REPORTER: 'reporter',
  PURCHASE_REVIEW: 'purchase_review',
  GROUP_BUY: 'group_buy',
  BRAND_CONNECT: 'brand_connect',
  OTHER_CRM: 'other_crm',
});

export const CONTENT_CHANNELS = Object.freeze({
  BEAUTY_BLOG: 'beauty_blog',
  LIVING_BLOG: 'living_blog',
  EDUCATION_CRM: 'education_crm',
  DAWON_AGENCY: 'dawon_agency',
  BRIDGEWORKS_AGENCY: 'bridgeworks_agency',
});

export const CONTENT_STATUSES = Object.freeze({
  PLANNED: 'planned',           // 작성 예정
  DRAFTED: 'drafted',           // 작성 완료
  REVIEW_NEEDED: 'review_needed', // 검수 필요
  SCHEDULED: 'scheduled',       // 발행 예정
  PUBLISHED: 'published',       // 발행 완료
  HOLD: 'hold',                 // 보류
  UNCONFIRMED: 'unconfirmed',   // 미확인
});

export const SCHEDULE_BUCKETS = Object.freeze({
  DUE_TODAY: 'due_today',   // 오늘 마감 (D-0)
  DUE_D1: 'due_d1',         // D-1
  DUE_D3: 'due_d3',         // D-3 (D-2 ~ D-3)
  OVERDUE: 'overdue',       // 기한 초과
  THIS_WEEK: 'this_week',   // 이번 주 예정 (D-4 ~ D-7)
  COMPLETED: 'completed',   // 완료 건
});

export const SOURCE_CONNECTION = Object.freeze({
  CONNECTED: 'connected',
  PARTIAL: 'partial',
  UNCONFIRMED: 'unconfirmed',
});

/**
 * 날짜 문자열(YYYY-MM-DD, YYYY. MM. DD., MM/DD(요일)·시간, ISO 등)을 YYYY-MM-DD로 정규화합니다.
 * 연도가 없는 `11/24(화)`, `12/2(수) 오후 18:30` 같은 표기는 defaultYear(기본: 현재 연도)로 채웁니다.
 */
export function normalizeDate(raw, defaultYear = new Date().getFullYear()) {
  if (raw == null) return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    const pad = (n) => String(n).padStart(2, '0');
    return `${raw.getFullYear()}-${pad(raw.getMonth() + 1)}-${pad(raw.getDate())}`;
  }
  const s = String(raw).trim();
  if (!s) return null;
  const m = s.match(/(\d{4})[-./\s]+(\d{1,2})[-./\s]+(\d{1,2})/);
  if (m) {
    const [, y, mo, d] = m;
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const m2 = s.match(/(?<!\d)(\d{1,2})\/(\d{1,2})(?!\d)/);
  if (m2) {
    const [, mo, d] = m2;
    const month = Number(mo);
    const day = Number(d);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${defaultYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

/**
 * 기준일(baseDate: YYYY-MM-DD) 대비 targetDate(YYYY-MM-DD)의 D-day 차이를 구하고
 * 통합 일정 6개 버킷 중 하나로 분류합니다.
 * 다일 일정(endDate)이 기준일 이후까지 이어지면 기한 초과로 분류하지 않습니다.
 * 보류(held) 건은 마감 일정으로 집계하지 않습니다(버킷 없음).
 */
export function classifyScheduleBucket({ dueDate, endDate = null, completed = false, held = false, baseDate }) {
  if (completed) return SCHEDULE_BUCKETS.COMPLETED;
  if (held) return null;
  const target = normalizeDate(dueDate);
  const end = normalizeDate(endDate);
  const base = normalizeDate(baseDate);
  if (!target || !base) return null;

  const tMs = Date.parse(`${target}T00:00:00Z`);
  const bMs = Date.parse(`${base}T00:00:00Z`);
  const diffDays = Math.round((tMs - bMs) / 86400000);

  if (diffDays < 0 && end) {
    const eMs = Date.parse(`${end}T00:00:00Z`);
    const endDiff = Math.round((eMs - bMs) / 86400000);
    if (endDiff === 0) return SCHEDULE_BUCKETS.DUE_TODAY;
    if (endDiff > 0) return SCHEDULE_BUCKETS.THIS_WEEK;
  }

  if (diffDays < 0) return SCHEDULE_BUCKETS.OVERDUE;
  if (diffDays === 0) return SCHEDULE_BUCKETS.DUE_TODAY;
  if (diffDays === 1) return SCHEDULE_BUCKETS.DUE_D1;
  if (diffDays <= 3) return SCHEDULE_BUCKETS.DUE_D3;
  if (diffDays <= 7) return SCHEDULE_BUCKETS.THIS_WEEK;
  return null;
}

/* 일정 제목에서 빼고 보는 일반어 — 캘린더 접두사([공구 콘텐츠 마감] 등)와 같은 말은 상품명이 아닙니다. */
const TITLE_NOISE = /(체험단|방문|마감|공구|콘텐츠|리뷰|포스팅|일정|완료|제출|예정)/g;

/** 대괄호 접두사·일반어·공백을 걷어낸 제목 본문입니다.
 *  선두의 [공구 콘텐츠 마감] 같은 접두사만 걷어내고, 상품명이 든 가운데·끝 대괄호
 *  ([오페라 립틴트], [원산지:페루])는 괄호만 구분자로 바꿔 내용을 남깁니다. */
function normalizeTitle(title) {
  return String(title || '')
    .replace(/^\s*(?:\[[^\]]*\]\s*)+/, ' ')
    .replace(/[\[\]()<>{}「」『』]/g, ' ')
    .replace(TITLE_NOISE, ' ')
    .replace(/[^0-9a-zA-Z가-힣]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * 동일 일정 및 마감 건의 중복 표시를 방지하기 위한 정규화 키를 생성합니다.
 * 예: 캘린더 "[레뷰 체험단] 365싱싱회수산 방문" + 시트 "365싱싱회수산" -> 동일 날짜+핵심어 병합
 */
export function buildDedupKey(dateStr, title) {
  const d = normalizeDate(dateStr) || 'undated';
  const core = normalizeTitle(title).replace(/\s+/g, '').slice(0, 14) || 'untitled';
  return `${d}::${core}`;
}

/**
 * 제목을 상품명 조각(토큰)으로 나눕니다.
 * 캘린더 "[공구 콘텐츠 마감] 오페라 립틴트" -> ['오페라', '립틴트'] 처럼 접두사를 걷어낸
 * 핵심어만 남겨, 시트의 긴 상품명("일본 쇼핑리스트 필수템 [오페라 립틴트] …")과 맞출 때 씁니다.
 */
export function buildDedupTokens(title) {
  const tokens = normalizeTitle(title).split(' ').filter((t) => t.length >= 2);
  return [...new Set(tokens)];
}
