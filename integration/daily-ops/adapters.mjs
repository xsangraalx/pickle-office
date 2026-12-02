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
