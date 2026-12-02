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
 * FINAL-K05 | 통합 일정 · 마감센터 · CEO 브리핑 공통 10종 유형 및 운영 계정 분류
 * 실제 원본 데이터로만 분류하고, 확인되지 않은 유형은 UNCONFIRMED로 남깁니다(임의 추정 금지).
 */
export const SCHEDULE_CATEGORIES = Object.freeze({
  VISIT: 'visit',
  LIVING_PRODUCT: 'living_product',
  BEAUTY_PRODUCT: 'beauty_product',
  HEALTH_PRODUCT: 'health_product',
  REPORTER: 'reporter',
  GROUP_BUY: 'group_buy',
  AGENCY: 'agency',
  SETTLEMENT: 'settlement',
  PERSONAL: 'personal',
  KINDERGARTEN: 'kindergarten',
  UNCONFIRMED: 'unconfirmed',
});

export const SCHEDULE_CATEGORY_META = Object.freeze({
  [SCHEDULE_CATEGORIES.VISIT]: Object.freeze({
    key: SCHEDULE_CATEGORIES.VISIT,
    tag: '[방문]',
    label: '방문 체험단',
    ownerAgent: 'kkoomi',
    icon: '🍽️',
    color: '#E07A5F',
  }),
  [SCHEDULE_CATEGORIES.LIVING_PRODUCT]: Object.freeze({
    key: SCHEDULE_CATEGORIES.LIVING_PRODUCT,
    tag: '[꼬미]',
    label: '리빙 제품 체험단 마감',
    ownerAgent: 'kkoomi',
    icon: '🏠',
    color: '#4EA8DE',
  }),
  [SCHEDULE_CATEGORIES.BEAUTY_PRODUCT]: Object.freeze({
    key: SCHEDULE_CATEGORIES.BEAUTY_PRODUCT,
    tag: '[곰뎅]',
    label: '뷰티 제품 체험단 마감',
    ownerAgent: 'gomdeng',
    icon: '💄',
    color: '#F28482',
  }),
  [SCHEDULE_CATEGORIES.HEALTH_PRODUCT]: Object.freeze({
    key: SCHEDULE_CATEGORIES.HEALTH_PRODUCT,
    tag: '[핏챌린저]',
    label: '생활건강 체험단 마감',
    ownerAgent: 'fitchallenger',
    icon: '💪',
    color: '#52B788',
  }),
  [SCHEDULE_CATEGORIES.REPORTER]: Object.freeze({
    key: SCHEDULE_CATEGORIES.REPORTER,
    tag: '[기자단]',
    label: '기자단 업무',
    ownerAgent: null,
    icon: '📝',
    color: '#9B5DE5',
  }),
  [SCHEDULE_CATEGORIES.GROUP_BUY]: Object.freeze({
    key: SCHEDULE_CATEGORIES.GROUP_BUY,
    tag: '[공구]',
    label: '공동구매 일정',
    ownerAgent: null,
    icon: '🛒',
    color: '#F4A261',
  }),
  [SCHEDULE_CATEGORIES.AGENCY]: Object.freeze({
    key: SCHEDULE_CATEGORIES.AGENCY,
    tag: '[대행]',
    label: '블로그 대행 업무',
    ownerAgent: null,
    icon: '💼',
    color: '#577590',
  }),
  [SCHEDULE_CATEGORIES.SETTLEMENT]: Object.freeze({
    key: SCHEDULE_CATEGORIES.SETTLEMENT,
    tag: '[정산]',
    label: '정산 및 입금 일정',
    ownerAgent: null,
    icon: '💰',
    color: '#2A9D8F',
  }),
  [SCHEDULE_CATEGORIES.PERSONAL]: Object.freeze({
    key: SCHEDULE_CATEGORIES.PERSONAL,
    tag: '[개인]',
    label: '개인 일정',
    ownerAgent: null,
    icon: '📅',
    color: '#8D99AE',
  }),
  [SCHEDULE_CATEGORIES.KINDERGARTEN]: Object.freeze({
    key: SCHEDULE_CATEGORIES.KINDERGARTEN,
    tag: '[유치원]',
    label: '키즈노트 공지 및 유치원 일정',
    ownerAgent: 'kkoomi',
    icon: '🎒',
    color: '#F6BD60',
  }),
  [SCHEDULE_CATEGORIES.UNCONFIRMED]: Object.freeze({
    key: SCHEDULE_CATEGORIES.UNCONFIRMED,
    tag: null,
    label: '미분류',
    ownerAgent: null,
    icon: '📌',
    color: '#ADB5BD',
  }),
});

/**
 * 원본 데이터(출처, 캠페인 유형, 채널, 콘텐츠 채널, 캘린더 계정, 제목 접두사)만을 근거로
 * 10개 유형 중 하나를 반환합니다. 근거가 없으면 UNCONFIRMED를 반환해 임의 추정을 막습니다.
 */
export function classifyScheduleCategory({
  sources = [],
  source = '',
  campaignType = null,
  contentChannel = null,
  channel = '',
  calendarAccount = null,
  title = '',
} = {}) {
  const allSources = [source, ...(Array.isArray(sources) ? sources : [])].filter(Boolean);
  const t = String(title || '').trim();
  const ch = String(channel || '').trim().toLowerCase();

  if (
    allSources.some((s) => s === 'kidsnote' || s.startsWith('kidsnote:')) ||
    /\[유치원[^\]]*\]|유치원|키즈노트|등원\s*복장|원복/.test(t)
  ) {
    return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.KINDERGARTEN];
  }

  if (
    campaignType === CAMPAIGN_TYPES.VISIT ||
    allSources.includes(`campaign:${CAMPAIGN_TYPES.VISIT}`) ||
    (/방문\s*체험단|레뷰\s*체험단/.test(t) && /방문/.test(t))
  ) {
    return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.VISIT];
  }

  if (
    campaignType === CAMPAIGN_TYPES.REPORTER ||
    allSources.includes(`campaign:${CAMPAIGN_TYPES.REPORTER}`) ||
    /기자단/.test(t)
  ) {
    return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.REPORTER];
  }

  if (
    campaignType === CAMPAIGN_TYPES.GROUP_BUY ||
    allSources.includes(`campaign:${CAMPAIGN_TYPES.GROUP_BUY}`) ||
    /\[[^\]]*공구[^\]]*\]|공동구매/.test(t)
  ) {
    return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.GROUP_BUY];
  }

  if (
    campaignType === CAMPAIGN_TYPES.BRAND_CONNECT ||
    allSources.includes(`campaign:${CAMPAIGN_TYPES.BRAND_CONNECT}`) ||
    /정산|입금|배당/.test(t)
  ) {
    return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.SETTLEMENT];
  }

  if (
    contentChannel === CONTENT_CHANNELS.DAWON_AGENCY ||
    contentChannel === CONTENT_CHANNELS.BRIDGEWORKS_AGENCY ||
    allSources.includes(`content:${CONTENT_CHANNELS.DAWON_AGENCY}`) ||
    allSources.includes(`content:${CONTENT_CHANNELS.BRIDGEWORKS_AGENCY}`) ||
    /\[대행\]|블로그\s*대행/.test(t)
  ) {
    return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.AGENCY];
  }

  if (
    campaignType === CAMPAIGN_TYPES.PRODUCT ||
    allSources.includes(`campaign:${CAMPAIGN_TYPES.PRODUCT}`) ||
    /\[[^\]]*체험단[^\]]*\]/.test(t)
  ) {
    if (/리빙|꼬미|living/.test(ch) || /\[꼬미\]/.test(t)) {
      return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.LIVING_PRODUCT];
    }
    if (/뷰티|곰뎅|beauty/.test(ch) || /\[곰뎅\]/.test(t)) {
      return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.BEAUTY_PRODUCT];
    }
    if (/생활건강|생건|핏챌린저|tatu1545|health/.test(ch) || /\[핏챌린저\]/.test(t)) {
      return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.HEALTH_PRODUCT];
    }
    return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.UNCONFIRMED];
  }

  if (
    calendarAccount === 'xsangraalx' ||
    calendarAccount === 'primary' ||
    allSources.includes('calendar:xsangraalx') ||
    allSources.includes('calendar:primary')
  ) {
    return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.PERSONAL];
  }

  return SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.UNCONFIRMED];
}

export function formatCategoryTitle(title, tag) {
  const clean = String(title || '').trim() || '미확인';
  if (!tag) return clean;
  if (clean.startsWith(tag)) return clean;
  return `${tag} ${clean}`;
}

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
