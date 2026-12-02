/**
 * FINAL-K05 | 키즈노트 전담 관리 모듈 (꼬미 전담)
 *
 * - 신규 공지사항, 유치원 행사/일정, 준비물, 제출물/마감일, 신청서/마감일, 학부모 확인 필요, 긴급 공지 구분
 * - 실제 일정이 있는 공지는 통합 일정에 [유치원] 제목 형태로 연결
 * - 날짜가 없는 일반 공지는 CEO 브리핑의 신규 공지사항(kindergartenNotices)으로 연결
 * - 공지 수정/취소 반영 및 동일 공지·캘린더 중복 등록 방지
 * - 자녀 개인정보, 사진, 상세 공지 원문은 저장·반환하지 않음
 */

import { SCHEDULE_CATEGORIES, SCHEDULE_CATEGORY_META, buildDedupKey, normalizeDate } from './schema.mjs';

const META = SCHEDULE_CATEGORY_META[SCHEDULE_CATEGORIES.KINDERGARTEN];

function normalizeList(val) {
  if (!Array.isArray(val)) return [];
  return val.map((v) => String(v || '').trim()).filter(Boolean);
}

/**
 * 키즈노트 공지 목록을 정규화하고 동일 공지(같은 id 또는 같은 날짜+제목)를 병합합니다.
 * 자녀 이름·생년월일·사진·상세 본문 원문 등 민감 필드는 버립니다.
 */
export function normalizeKidsNoteNotices(notices = []) {
  const byKey = new Map();

  for (let i = 0; i < notices.length; i++) {
    const raw = notices[i] || {};
    const title = String(raw.title || '').trim();
    if (!title) continue;

    const postedDate = normalizeDate(raw.postedDate);
    const eventDate = normalizeDate(raw.eventDate);
    const dueDate = normalizeDate(raw.dueDate);
    const scheduleDate = eventDate || dueDate || null;
    const status = ['active', 'updated', 'canceled', 'closure'].includes(raw.status) ? raw.status : 'active';
    const id = String(raw.id || `kn-${i + 1}`);
    const dedupKey = buildDedupKey(scheduleDate || postedDate || 'undated', title);
    const mergeKey = raw.id ? `id:${id}` : `dk:${dedupKey}`;

    const entry = {
      id,
      dedupKey,
      title,
      noticeType: raw.noticeType === 'class' ? 'class' : 'school',
      postedDate,
      eventDate,
      dueDate,
      scheduleDate,
      hasSchedule: Boolean(scheduleDate),
      items: normalizeList(raw.items),
      submissions: normalizeList(raw.submissions),
      applications: normalizeList(raw.applications),
      requiresParentConfirm: Boolean(raw.requiresParentConfirm),
      isUrgent: Boolean(raw.isUrgent),
      status,
      completed: Boolean(raw.completed || status === 'canceled'),
      categoryKey: META.key,
      categoryTag: META.tag,
      categoryLabel: META.label,
      badge: META.tag,
      ownerAgent: META.ownerAgent,
    };

    if (!byKey.has(mergeKey)) {
      byKey.set(mergeKey, entry);
    } else {
      const prev = byKey.get(mergeKey);
      byKey.set(mergeKey, {
        ...prev,
        ...entry,
        items: entry.items.length ? entry.items : prev.items,
        submissions: entry.submissions.length ? entry.submissions : prev.submissions,
        applications: entry.applications.length ? entry.applications : prev.applications,
      });
    }
  }

  return Array.from(byKey.values());
}

/**
 * 날짜가 없는 일반 공지만 CEO 브리핑의 신규 공지사항 목록으로 추립니다(취소 건 제외).
 */
export function extractGeneralKindergartenNotices(normalizedNotices = []) {
  return normalizedNotices.filter((n) => !n.hasSchedule && n.status !== 'canceled');
}
