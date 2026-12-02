/**
 * FINAL-K03 | 실사용 업무 데이터 어댑터 & 통합 일정 중복 제거기
 */

import {
  CAMPAIGN_TYPES,
  CONTENT_CHANNELS,
  CONTENT_STATUSES,
  buildDedupKey,
  classifyScheduleBucket,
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
  return items.map((item, idx) => {
    const type = Object.values(CAMPAIGN_TYPES).includes(item.type)
      ? item.type
      : CAMPAIGN_TYPES.OTHER_CRM;
    const dueDate = normalizeDate(item.dueDate);
    const visitDate = normalizeDate(item.visitDate);
    const publishedDate = normalizeDate(item.publishedDate);
    const submittedDate = normalizeDate(item.submittedDate);
    const completed = Boolean(item.completed || submittedDate || publishedDate);

    return {
      id: item.id || `${type}-${idx + 1}`,
      type,
      channel: item.channel || 'unconfirmed',
      title: item.title || '미확인',
      platform: item.platform || 'unconfirmed',
      dueDate,
      visitDate,
      publishedStatus: publishedDate ? 'published' : (item.publishedStatus || 'pending'),
      submitted: Boolean(submittedDate || item.submitted),
      completed,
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
  return items.map((item, idx) => {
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
      scheduledDate: normalizeDate(item.scheduledDate),
      publishedDate: normalizeDate(item.publishedDate),
      sourceRef: item.sourceRef || null,
      imageFolderRef: item.imageFolderRef || null,
    };
  });
}

/**
 * Google Calendar 이벤트와 체험단·콘텐츠 마감 데이터를 통합하고
 * 동일 일정·마감 건의 중복 표시를 방지한 뒤 6개 버킷으로 분류합니다.
 */
export function mergeUnifiedSchedule({
  calendarEvents = [],
  campaigns = [],
  contents = [],
  baseDate,
}) {
  const merged = new Map();

  const upsert = (entry) => {
    const key = buildDedupKey(entry.date, entry.title);
    if (!merged.has(key)) {
      merged.set(key, {
        dedupKey: key,
        title: entry.title,
        date: normalizeDate(entry.date),
        endDate: normalizeDate(entry.endDate),
        completed: Boolean(entry.completed),
        sources: [entry.source],
        refs: entry.ref ? [entry.ref] : [],
        bucket: classifyScheduleBucket({
          dueDate: entry.date,
          endDate: entry.endDate,
          completed: Boolean(entry.completed),
          baseDate,
        }),
      });
      return;
    }
    const prev = merged.get(key);
    if (!prev.sources.includes(entry.source)) prev.sources.push(entry.source);
    if (entry.ref && !prev.refs.includes(entry.ref)) prev.refs.push(entry.ref);
    if (entry.endDate && !prev.endDate) prev.endDate = normalizeDate(entry.endDate);
    prev.completed = prev.completed || Boolean(entry.completed);
    prev.bucket = classifyScheduleBucket({
      dueDate: prev.date,
      endDate: prev.endDate,
      completed: prev.completed,
      baseDate,
    });
  };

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
    upsert({
      title: ev.summary || ev.title || '일정',
      date,
      endDate,
      completed: Boolean(ev.completed),
      source: `calendar:${ev.account || 'primary'}`,
      ref: ev.id || null,
    });
  }

  for (const c of campaigns) {
    const targetDate = c.dueDate || c.visitDate;
    if (!targetDate) continue;
    upsert({
      title: c.title,
      date: targetDate,
      completed: c.completed,
      source: `campaign:${c.type}`,
      ref: c.id,
    });
  }

  for (const ct of contents) {
    const targetDate = ct.scheduledDate || ct.publishedDate;
    if (!targetDate) continue;
    upsert({
      title: ct.title,
      date: targetDate,
      completed: ct.status === CONTENT_STATUSES.PUBLISHED,
      source: `content:${ct.channel}`,
      ref: ct.manuscriptId || ct.id,
    });
  }

  return Array.from(merged.values());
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
