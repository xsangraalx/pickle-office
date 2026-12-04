/**
 * FINAL-K03 | 실사용 업무 데이터 어댑터 & 통합 일정 중복 제거기
 */

import {
  CAMPAIGN_TYPES,
  CONTENT_CHANNELS,
  CONTENT_STATUSES,
  SCHEDULE_CATEGORIES,
  buildDedupKey,
  buildDedupTokens,
  classifyScheduleBucket,
  classifyScheduleCategory,
  formatCategoryTitle,
  normalizeDate,
} from './schema.mjs';

const CONTENT_STATUS_MAP = new Map([
  ['작성예정', CONTENT_STATUSES.PLANNED],
  ['작성 예정', CONTENT_STATUSES.PLANNED],
  ['대기', CONTENT_STATUSES.PLANNED],
  ['초안', CONTENT_STATUSES.PLANNED],
  ['작성완료', CONTENT_STATUSES.DRAFTED],
  ['작성 완료', CONTENT_STATUSES.DRAFTED],
  ['원고완료', CONTENT_STATUSES.DRAFTED],
  ['원고 완료', CONTENT_STATUSES.DRAFTED],
  ['보유', CONTENT_STATUSES.DRAFTED],
  ['검수필요', CONTENT_STATUSES.REVIEW_NEEDED],
  ['검수 필요', CONTENT_STATUSES.REVIEW_NEEDED],
  ['수정필요', CONTENT_STATUSES.REVIEW_NEEDED],
  ['발행예정', CONTENT_STATUSES.SCHEDULED],
  ['발행 예정', CONTENT_STATUSES.SCHEDULED],
  ['발행대기', CONTENT_STATUSES.SCHEDULED],
  ['발행 대기', CONTENT_STATUSES.SCHEDULED],
  ['예약완료', CONTENT_STATUSES.SCHEDULED],
  ['예약 완료', CONTENT_STATUSES.SCHEDULED],
  ['임시저장', CONTENT_STATUSES.SCHEDULED],
  ['발행완료', CONTENT_STATUSES.PUBLISHED],
  ['발행 완료', CONTENT_STATUSES.PUBLISHED],
  ['완료', CONTENT_STATUSES.PUBLISHED],
  ['보류', CONTENT_STATUSES.HOLD],
]);

export function mapContentStatus(rawStatus, hasBody = false) {
  const key = String(rawStatus || '').replace(/\s+/g, '').trim();
  if (CONTENT_STATUS_MAP.has(key)) return CONTENT_STATUS_MAP.get(key);
  if (hasBody && !key) return CONTENT_STATUSES.DRAFTED;
  return CONTENT_STATUSES.UNCONFIRMED;
}

/**
 * 체험단 통합 마감 관리 항목 정규화 (7개 유형)
 * 실제 원본 시트(2026 블로그 운영 현황)에서 읽은 행을 표준 구조로 변환합니다.
 */
export function normalizeCampaignItems(items = []) {
  /* 제목·URL이 모두 비고 날짜만 남은 공란 행은 집계하지 않습니다(FINAL-K04 5). */
  const rows = items.filter((item) => String(item.title || '').trim() || String(item.sourceLink || item.url || '').trim());
  return rows.map((item, idx) => {
    const type = Object.values(CAMPAIGN_TYPES).includes(item.type)
      ? item.type
      : CAMPAIGN_TYPES.OTHER_CRM;
    const dueDate = normalizeDate(item.dueDate);
    const visitDate = normalizeDate(item.visitDate);
    const publishedDate = normalizeDate(item.publishedDate);
    const submittedDate = normalizeDate(item.submittedDate);
    const completed = Boolean(item.completed || item.cancelled || submittedDate || publishedDate);
    const cat = classifyScheduleCategory({
      campaignType: type,
      channel: item.channel,
      title: item.title,
    });

    return {
      id: item.id || `${type}-${idx + 1}`,
      type,
      channel: item.channel || 'unconfirmed',
      title: item.title || '미확인',
      displayTitle: formatCategoryTitle(item.title || '미확인', cat.tag),
      categoryKey: cat.key,
      categoryTag: cat.tag,
      categoryLabel: cat.label,
      badge: cat.tag,
      ownerAgent: cat.ownerAgent,
      platform: item.platform || 'unconfirmed',
      dueDate,
      visitDate,
      publishedStatus: publishedDate ? 'published' : (item.publishedStatus || 'pending'),
      submitted: Boolean(submittedDate || item.submitted),
      completed,
      cancelled: Boolean(item.cancelled),
      sourceRef: item.sourceRef || null,
      sourceLink: item.sourceLink || null,
    };
  });
}

/* ------------------------------------------------------------------
 * FINAL-K06 | 체험단 공용 스키마(2026-12-04 조율안 v1.0) → daily-ops 어댑터
 *
 * `campaigns/latest.json`(꼬미)·`campaigns/beauty-status.json`(곰뎅)은 snake_case 파일이고,
 * 이 모듈은 지금까지 camelCase(`dueDate`·`visitDate`) 객체만 받았습니다. 그 사이를 잇는
 * 변환은 여기 한 곳에서만 합니다(경계에서 한 번).
 *
 *  - 마감 3필드 의미는 2026-12-03 확정 그대로입니다.
 *      `deadline` = 모집(신청) 마감 · `apply_deadline`/`applyDeadline` = 모집 마감 별칭
 *      `submit_deadline`/`submitDeadline` = 콘텐츠 등록(제출) 마감
 *  - `deadline` 은 전략 모듈(`source-map.mjs`)이 기회 마감으로 읽으므로 의미를 바꾸지 않고,
 *    여기서도 모집 마감으로만 읽습니다.
 *  - 표기가 섞여 들어와도 같은 값으로 읽습니다(마이그레이션 기간 별칭 허용):
 *      모집: apply_deadline | applyDeadline | applyDue | applyDate | deadline
 *      등록: submit_deadline | submitDeadline | register_deadline | registerDeadline | submitDue | submitDate
 *  - 등록 마감이 없으면 모집 마감을 `dueDate` 로 올리고 `dueKind:"apply"` 로 표시합니다(조율안 §7).
 *    두 마감이 같은 날이어도 필드를 합치지 않습니다.
 *  - 유형·채널·계정은 원본 표기에서 확인되는 것만 바꾸고, 모르면 OTHER_CRM/unconfirmed 로 둡니다
 *    (임의 추정 금지 원칙 — 분류기가 태그를 붙이지 않습니다).
 * ------------------------------------------------------------------ */

/** 체험단 유형 표기(시트·캠페인 피드) → daily-ops 7분류 */
export const CAMPAIGN_TYPE_MAP = Object.freeze({
  배송형: CAMPAIGN_TYPES.PRODUCT,
  회수형: CAMPAIGN_TYPES.PRODUCT,
  기자단: CAMPAIGN_TYPES.REPORTER,
  공동구매: CAMPAIGN_TYPES.GROUP_BUY,
  방문형: CAMPAIGN_TYPES.VISIT,
  브랜드커넥트: CAMPAIGN_TYPES.BRAND_CONNECT,
  대행: CAMPAIGN_TYPES.OTHER_CRM,
});

/** 플랫폼 표시명 → platform_key(조율안 §4-2 등록표). 표시명은 그대로 두고 키만 분리합니다. */
export const PLATFORM_KEY_MAP = Object.freeze({
  레뷰: 'revu',
  리뷰플레이스: 'reviewplace',
  서울오빠: 'seouloppa',
  디너의여왕: 'dinnerqueen',
  브랜드커넥트: 'brandconnect',
  '브랜드커넥트 공구': 'brandconnect',
});

const APPLY_DEADLINE_KEYS = ['apply_deadline', 'applyDeadline', 'applyDue', 'applyDate', 'deadline'];
const SUBMIT_DEADLINE_KEYS = ['submit_deadline', 'submitDeadline', 'register_deadline', 'registerDeadline', 'submitDue', 'submitDate'];

/* category(뷰티/리빙/생활건강) → daily-ops channel — classifyScheduleCategory 가 읽는 표기 그대로 */
const CHANNEL_BY_CATEGORY = Object.freeze({ 뷰티: '뷰티', 리빙: '리빙', 생활건강: '생활건강' });
const ACCOUNT_IDS = new Set(['xsangraalx', 'mirca1004']);
const FINISHED_SUBMIT_STATUSES = new Set(['등록완료', '회신완료']);

function firstDate(item, keys) {
  for (const key of keys) {
    const value = normalizeDate(item[key]);
    if (value) return value;
  }
  return null;
}

function normalizeDueKind(value) {
  const key = String(value ?? '').trim().toLowerCase();
  return key === 'submit' || key === 'apply' ? key : null;
}

function detectPlatformKey(item) {
  const explicit = String(item.platform_key ?? item.platformKey ?? '').trim();
  if (explicit) return explicit;
  const name = String(item.platform ?? '').trim();
  return PLATFORM_KEY_MAP[name] || null;
}

function detectCampaignId(item) {
  const explicit = String(item.campaign_id ?? item.campaignId ?? '').trim();
  if (explicit) return explicit;
  /* 기존 id 규칙 `{platform_key}-{campaign_id}` 에서 되살립니다(하위 호환). */
  const m = String(item.id ?? '').match(/^([a-z][a-z0-9_]*)-(.+)$/);
  return m ? m[2] : null;
}

function detectUid(item, platformKey, campaignId) {
  const explicit = String(item.uid ?? '').trim();
  if (explicit) return explicit;
  if (platformKey && campaignId) return `${platformKey}:${campaignId}`;
  const m = String(item.id ?? '').match(/^([a-z][a-z0-9_]*)-(.+)$/);
  return m ? `${m[1]}:${m[2]}` : null;
}

/**
 * 체험단 레코드 1건(`campaigns/*.json` 항목, parts `deadlines[]` 항목)을
 * daily-ops 캠페인 항목으로 바꿉니다. 제목이 없으면 null(집계 제외).
 *
 * 반환값은 `normalizeCampaignItems()` 결과와 같은 모양에 다음 필드를 더합니다:
 * `uid` `platformKey` `campaignId` `accountId` `dueKind` `applyDate` `submitDate`
 * `typeRaw` `applyStatus` `submitStatus` — 화면이 마감 종류를 라벨로 구분할 때 씁니다.
 */
export function campaignToDailyOps(item = {}) {
  if (!item || typeof item !== 'object') return null;
  const title = String(item.title ?? item.campaign ?? '').trim();
  if (!title) return null;

  const platformKey = detectPlatformKey(item);
  const campaignId = detectCampaignId(item);
  const uid = detectUid(item, platformKey, campaignId);

  const submitDue = firstDate(item, SUBMIT_DEADLINE_KEYS);
  const applyDue = firstDate(item, APPLY_DEADLINE_KEYS);
  const declaredDue = firstDate(item, ['dueDate', 'due']);
  const declaredBasis = normalizeDueKind(item.deadlineBasis ?? item.dueBasis ?? item.dueKind);

  /* 두 마감을 합치지 않습니다 — 등록 마감이 우선, 없으면 모집 마감 + dueKind:"apply" */
  let dueDate = null;
  let dueKind = null;
  if (submitDue) {
    dueDate = submitDue;
    dueKind = 'submit';
  } else if (applyDue) {
    dueDate = applyDue;
    dueKind = 'apply';
  } else if (declaredDue) {
    dueDate = declaredDue;
    dueKind = declaredBasis || 'submit';
  } else {
    dueKind = declaredBasis;
  }
  const applyDate = applyDue || (dueKind === 'apply' ? dueDate : null);
  const submitDate = submitDue || (dueKind === 'submit' ? dueDate : null);

  const typeRaw = String(item.type ?? '').trim();
  const platformName = String(item.platform ?? '').trim();
  let type = CAMPAIGN_TYPE_MAP[typeRaw]
    || (Object.values(CAMPAIGN_TYPES).includes(typeRaw) ? typeRaw : null);
  /* `브랜드커넥트 공구` 처럼 표시명에 유형이 섞인 칸만 유형으로 되살립니다(조율안 §4-2). */
  if (!type && /공구/.test(platformName)) type = CAMPAIGN_TYPES.GROUP_BUY;
  if (!type) type = CAMPAIGN_TYPES.OTHER_CRM;

  const categoryRaw = String(item.category ?? '').trim();
  const channel = CHANNEL_BY_CATEGORY[categoryRaw]
    || (item.channel ? String(item.channel) : 'unconfirmed');

  const target = String(item.target_blog ?? item.targetBlog ?? '').trim();
  const accountId = ACCOUNT_IDS.has(target) ? target : null;

  const applyStatus = item.apply_status ?? item.applyStatus ?? item.status ?? null;
  const submitStatus = item.submit_status ?? item.submitStatus ?? null;
  const completed = Boolean(item.completed)
    || (submitStatus ? FINISHED_SUBMIT_STATUSES.has(String(submitStatus)) : false);

  const [normalized] = normalizeCampaignItems([{
    id: item.id || (uid ? uid.replace(':', '-') : `${dueDate || 'undated'}::${title}`),
    type,
    channel,
    title,
    platform: platformName || platformKey || 'unconfirmed',
    dueDate,
    visitDate: item.visitDate ?? item.visit_date ?? null,
    submitted: Boolean(item.submitted),
    completed,
    cancelled: Boolean(item.cancelled) || applyStatus === '취소',
    sourceRef: uid ? `campaign:${uid}` : (item.sourceRef ?? null),
    sourceLink: item.url ?? item.campaign_url ?? item.sourceLink ?? null,
  }]);
  if (!normalized) return null;

  return {
    ...normalized,
    uid,
    platformKey,
    campaignId,
    accountId,
    targetBlog: target || null,
    dueKind,
    applyDate,
    submitDate,
    typeRaw: typeRaw || null,
    applyStatus: applyStatus == null ? null : String(applyStatus),
    submitStatus: submitStatus == null ? null : String(submitStatus),
  };
}

/** 여러 건을 한 번에. 형식이 깨져 제목이 없는 항목은 조용히 빠집니다(집계 제외). */
export function campaignsToDailyOps(items = []) {
  return (Array.isArray(items) ? items : []).map((item) => campaignToDailyOps(item)).filter(Boolean);
}

/**
 * 콘텐츠 업무 현황 정규화 (5개 채널, 5단계 상태)
 * 브릿지웍스 대행 등 원본이 없는 채널은 unconfirmed로 명시합니다.
 */
export function normalizeContentItems(items = []) {
  /* 원고 ID도 제목도 없는 공란 행은 집계하지 않습니다(FINAL-K04 5). */
  const rows = items.filter((item) => String(item.title || '').trim() || String(item.manuscriptId || '').trim());
  return rows.map((item, idx) => {
    const channel = Object.values(CONTENT_CHANNELS).includes(item.channel)
      ? item.channel
      : CONTENT_CHANNELS.BRIDGEWORKS_AGENCY;
    const status = item.unconfirmed
      ? CONTENT_STATUSES.UNCONFIRMED
      : mapContentStatus(item.rawStatus, Boolean(item.hasBody));

    return {
      id: item.id || `${channel}-${idx + 1}`,
      channel,
      manuscriptId: item.manuscriptId || null,
      title: item.title || '미확인',
      status,
      imageStatus: item.imageStatus || 'unconfirmed',
      reviewStatus: item.reviewStatus || 'unconfirmed',
      /* 25열 자동체크처럼 검수 판정이 아닌 점검 기록은 reviewStatus와 섞지 않고 따로 돌립니다. */
      checkStatus: item.checkStatus || null,
      scheduledDate: normalizeDate(item.scheduledDate),
      publishedDate: normalizeDate(item.publishedDate),
      sourceRef: item.sourceRef || null,
      imageFolderRef: item.imageFolderRef || null,
    };
  });
}

/**
 * 캘린더 이벤트와 시트 항목의 제목 핵심어가 같은 상품·일정을 가리키는지 판단합니다.
 * 짧은 쪽의 핵심어가 모두 긴 쪽에 들어 있으면 같은 건으로 봅니다(예: 캘린더
 * "오페라 립틴트" ⊂ 시트 "일본 쇼핑리스트 필수템 [오페라 립틴트] …").
 * 한 단어짜리 제목은 3자 이상일 때만 인정해 "회의" 같은 일반어 오병합을 막습니다.
 */
function sameSubject(aTokens, bTokens) {
  if (!aTokens.length || !bTokens.length) return false;
  const [short, long] = aTokens.length <= bTokens.length ? [aTokens, bTokens] : [bTokens, aTokens];
  if (short.length === 1 && short[0].length < 3) return false;
  const set = new Set(long);
  return short.every((token) => set.has(token));
}

/**
 * Google Calendar 이벤트와 체험단·콘텐츠 마감 데이터를 통합하고
 * 동일 일정·마감 건의 중복 표시를 방지한 뒤 6개 버킷으로 분류합니다.
 * 같은 날짜에서 제목 핵심어가 겹치면(접두사·공백만 다른 경우 포함) 같은 건으로 병합해,
 * 작성 완료·취소된 공구가 캘린더 일정 때문에 기한 초과로 오탐되지 않게 합니다.
 */
export function mergeUnifiedSchedule({
  calendarEvents = [],
  campaigns = [],
  contents = [],
  kidsnoteNotices = [],
  baseDate,
}) {
  const merged = new Map();

  /** 같은 날짜에서 제목 핵심어가 겹치는 기존 항목을 찾습니다(완료 건 우선). */
  const findSubjectMatch = (date, title) => {
    if (!date) return null;
    const tokens = buildDedupTokens(title);
    if (!tokens.length) return null;
    const candidates = [];
    for (const [key, item] of merged) {
      if (item.date !== date) continue;
      if (!sameSubject(tokens, buildDedupTokens(item.title))) continue;
      candidates.push([key, item]);
    }
    if (!candidates.length) return null;
    const done = candidates.filter(([, item]) => item.completed);
    return (done.length ? done[0] : candidates[0])[0];
  };

  const applyCategory = (item, metaHint = {}) => {
    const cat = classifyScheduleCategory({
      sources: item.sources,
      campaignType: metaHint.campaignType,
      contentChannel: metaHint.contentChannel,
      channel: metaHint.channel,
      calendarAccount: metaHint.calendarAccount,
      title: item.title,
    });
    if (
      !item.categoryKey ||
      item.categoryKey === SCHEDULE_CATEGORIES.UNCONFIRMED ||
      (item.categoryKey === SCHEDULE_CATEGORIES.PERSONAL && cat.key !== SCHEDULE_CATEGORIES.UNCONFIRMED)
    ) {
      item.categoryKey = cat.key;
      item.categoryTag = cat.tag;
      item.categoryLabel = cat.label;
      item.badge = cat.tag;
      item.ownerAgent = cat.ownerAgent;
      item.displayTitle = formatCategoryTitle(item.title, cat.tag);
    }
  };

  const upsert = (entry) => {
    let key = buildDedupKey(entry.date, entry.title);
    if (!merged.has(key)) key = findSubjectMatch(normalizeDate(entry.date), entry.title) || key;
    if (!merged.has(key)) {
      const item = {
        dedupKey: key,
        title: entry.title,
        date: normalizeDate(entry.date),
        endDate: normalizeDate(entry.endDate),
        completed: Boolean(entry.completed),
        held: Boolean(entry.held),
        sources: [entry.source],
        refs: entry.ref ? [entry.ref] : [],
        bucket: classifyScheduleBucket({
          dueDate: entry.date,
          endDate: entry.endDate,
          completed: Boolean(entry.completed),
          held: Boolean(entry.held),
          baseDate,
        }),
      };
      applyCategory(item, entry.metaHint);
      merged.set(key, item);
      return;
    }
    const prev = merged.get(key);
    if (!prev.sources.includes(entry.source)) prev.sources.push(entry.source);
    if (entry.ref && !prev.refs.includes(entry.ref)) prev.refs.push(entry.ref);
    if (entry.endDate && !prev.endDate) prev.endDate = normalizeDate(entry.endDate);
    prev.completed = prev.completed || Boolean(entry.completed);
    prev.held = prev.held || Boolean(entry.held);
    prev.bucket = classifyScheduleBucket({
      dueDate: prev.date,
      endDate: prev.endDate,
      completed: prev.completed,
      held: prev.held,
      baseDate,
    });
    applyCategory(prev, entry.metaHint);
  };

  for (const kn of kidsnoteNotices) {
    const targetDate = kn.eventDate || kn.dueDate || kn.scheduleDate;
    if (!targetDate) continue;
    upsert({
      title: kn.title,
      date: targetDate,
      completed: Boolean(kn.completed),
      held: kn.status === 'canceled',
      source: 'kidsnote',
      ref: kn.id,
      metaHint: { source: 'kidsnote' },
    });
  }

  for (const ev of calendarEvents) {
    const date = normalizeDate(ev.date || ev.start?.date || ev.start?.dateTime);
    if (!date) continue;
    let endDate = null;
    if (ev.end?.date) {
      const ed = normalizeDate(ev.end.date);
      if (ed && ed > date) {
        const dt = new Date(`${ed}T00:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() - 1);
        endDate = dt.toISOString().slice(0, 10);
      }
    } else if (ev.end?.dateTime) {
      endDate = normalizeDate(ev.end.dateTime);
    }
    const account = ev.account || 'primary';
    upsert({
      title: ev.summary || ev.title || '일정',
      date,
      endDate,
      completed: Boolean(ev.completed),
      source: `calendar:${account}`,
      ref: ev.id || null,
      metaHint: { calendarAccount: account },
    });
  }

  for (const c of campaigns) {
    const targetDate = c.dueDate || c.visitDate;
    if (!targetDate) continue;
    upsert({
      title: c.title,
      date: targetDate,
      completed: c.completed,
      held: Boolean(c.cancelled),
      source: `campaign:${c.type}`,
      ref: c.id,
      metaHint: { campaignType: c.type, channel: c.channel },
    });
  }

  for (const ct of contents) {
    const targetDate = ct.scheduledDate || ct.publishedDate;
    if (!targetDate) continue;
    upsert({
      title: ct.title,
      date: targetDate,
      completed: ct.status === CONTENT_STATUSES.PUBLISHED,
      held: ct.status === CONTENT_STATUSES.HOLD,
      source: `content:${ct.channel}`,
      ref: ct.manuscriptId || ct.id,
      metaHint: { contentChannel: ct.channel },
    });
  }

  return Array.from(merged.values());
}

/**
 * 마감센터 항목 생성 (통합 일정·CEO 브리핑과 동일한 10종 분류 기준 적용)
 */
export function buildDeadlineItems({ campaigns = [], kidsnoteNotices = [] } = {}) {
  const out = [];
  for (const c of campaigns) {
    const due = c.dueDate || c.visitDate;
    if (!due) continue;
    out.push({
      id: c.id,
      title: c.title,
      displayTitle: c.displayTitle || formatCategoryTitle(c.title, c.categoryTag),
      due,
      completed: Boolean(c.completed),
      categoryKey: c.categoryKey,
      categoryTag: c.categoryTag,
      categoryLabel: c.categoryLabel,
      badge: c.badge || c.categoryTag,
      ownerAgent: c.ownerAgent || null,
      sourceRef: c.sourceRef || null,
      /* 공용 스키마 어댑터(campaignToDailyOps)를 거친 항목만 채워집니다 — 없으면 null */
      uid: c.uid || null,
      dueKind: c.dueKind || null,
    });
  }
  for (const kn of kidsnoteNotices) {
    const due = kn.dueDate || kn.eventDate || kn.scheduleDate;
    if (!due || kn.status === 'canceled') continue;
    out.push({
      id: kn.id,
      title: kn.title,
      displayTitle: formatCategoryTitle(kn.title, '[유치원]'),
      due,
      completed: Boolean(kn.completed),
      categoryKey: SCHEDULE_CATEGORIES.KINDERGARTEN,
      categoryTag: '[유치원]',
      categoryLabel: '키즈노트 공지 및 유치원 일정',
      badge: '[유치원]',
      ownerAgent: 'kkoomi',
      sourceRef: `kidsnote:${kn.id}`,
    });
  }
  return out;
}

/**
 * 체험단 및 콘텐츠 목록: 완료 건 기본 숨김, 마감일 순 정렬, 계정별 필터링
 */
export function filterAndSortCampaigns(campaigns = [], { includeCompleted = false, accountId = null } = {}) {
  return campaigns
    .filter((c) => {
      if (!includeCompleted && c.completed) return false;
      if (accountId && c.accountId && c.accountId !== accountId) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      const da = a.dueDate || a.visitDate || '9999-12-31';
      const db = b.dueDate || b.visitDate || '9999-12-31';
      return da.localeCompare(db);
    });
}

/**
 * 업무 결과 연결: 실제 원고 ID, 업무 ID, 원본 시트, 이미지 폴더, 결과 보고서를
 * 기존 업무 패널 항목으로 매핑합니다.
 */
export function linkWorkResults({ campaigns = [], contents = [], reports = [] }) {
  const reportByTaskId = new Map(reports.map((r) => [r.taskId, r]));
  const linked = [];

  for (const ct of contents) {
    const rep = reportByTaskId.get(ct.manuscriptId || ct.id);
    linked.push({
      taskId: ct.id,
      manuscriptId: ct.manuscriptId || null,
      channel: ct.channel,
      title: ct.title,
      status: ct.status,
      sourceSheetRef: ct.sourceRef || null,
      imageFolderRef: ct.imageFolderRef || null,
      reportRef: rep ? rep.reportRef : null,
    });
  }

  for (const cp of campaigns) {
    const rep = reportByTaskId.get(cp.id);
    linked.push({
      taskId: cp.id,
      manuscriptId: null,
      channel: cp.type,
      title: cp.title,
      status: cp.completed ? 'completed' : 'pending',
      sourceSheetRef: cp.sourceRef || null,
      imageFolderRef: null,
      reportRef: rep ? rep.reportRef : cp.sourceLink || null,
    });
  }

  return linked;
}
