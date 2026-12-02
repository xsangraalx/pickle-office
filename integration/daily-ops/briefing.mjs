/**
 * FINAL-K03 | CEO 브리핑 빌더 (실데이터 기반)
 *
 * 오늘 해야 할 일, 임박한 마감, 검수 필요 원고, 미완료 업무, 승인 대기 항목을
 * 추정 없이 실제 정규화된 데이터에서만 산출합니다.
 */

import { CONTENT_STATUSES, SCHEDULE_BUCKETS, classifyScheduleCategory, formatCategoryTitle } from './schema.mjs';
import { extractGeneralKindergartenNotices } from './kidsnote.mjs';

export function buildCeoBriefing({
  baseDate,
  unifiedSchedule = [],
  contents = [],
  campaigns = [],
  kidsnoteNotices = [],
  pendingApprovals = [],
  sourceStatus = {},
}) {
  const todayTodos = unifiedSchedule.filter(
    (s) => s.bucket === SCHEDULE_BUCKETS.DUE_TODAY && !s.completed,
  );

  const imminentDeadlines = unifiedSchedule.filter(
    (s) =>
      !s.completed &&
      (s.bucket === SCHEDULE_BUCKETS.OVERDUE ||
        s.bucket === SCHEDULE_BUCKETS.DUE_TODAY ||
        s.bucket === SCHEDULE_BUCKETS.DUE_D1 ||
        s.bucket === SCHEDULE_BUCKETS.DUE_D3),
  );

  const reviewNeeded = contents.filter(
    (c) => c.status === CONTENT_STATUSES.REVIEW_NEEDED,
  );

  const incompleteTasks = [
    ...campaigns.filter((c) => !c.completed).map((c) => {
      const cat = c.categoryKey
        ? { key: c.categoryKey, tag: c.categoryTag, ownerAgent: c.ownerAgent }
        : classifyScheduleCategory({ campaignType: c.type, channel: c.channel, title: c.title });
      return {
        kind: 'campaign',
        id: c.id,
        title: c.title,
        displayTitle: c.displayTitle || formatCategoryTitle(c.title, cat.tag),
        categoryKey: cat.key,
        categoryTag: cat.tag,
        badge: cat.tag,
        ownerAgent: cat.ownerAgent || null,
        dueDate: c.dueDate || c.visitDate || null,
      };
    }),
    ...contents
      .filter(
        (c) =>
          c.status !== CONTENT_STATUSES.PUBLISHED &&
          c.status !== CONTENT_STATUSES.UNCONFIRMED &&
          c.status !== CONTENT_STATUSES.HOLD,
      )
      .map((c) => {
        const cat = classifyScheduleCategory({ contentChannel: c.channel, title: c.title });
        return {
          kind: 'content',
          id: c.manuscriptId || c.id,
          title: c.title,
          displayTitle: formatCategoryTitle(c.title, cat.tag),
          categoryKey: cat.key,
          categoryTag: cat.tag,
          badge: cat.tag,
          ownerAgent: cat.ownerAgent || null,
          dueDate: c.scheduledDate || null,
        };
      }),
  ];

  const kindergartenNotices = extractGeneralKindergartenNotices(kidsnoteNotices);

  const byCategory = {};
  for (const item of unifiedSchedule) {
    if (!item.categoryKey || item.completed || item.held) continue;
    byCategory[item.categoryKey] = (byCategory[item.categoryKey] || 0) + 1;
  }

  return {
    baseDate,
    sourceStatus,
    counts: {
      todayTodos: todayTodos.length,
      imminentDeadlines: imminentDeadlines.length,
      reviewNeeded: reviewNeeded.length,
      incompleteTasks: incompleteTasks.length,
      pendingApprovals: pendingApprovals.length,
      kindergartenNotices: kindergartenNotices.length,
    },
    byCategory,
    todayTodos,
    imminentDeadlines,
    reviewNeeded,
    incompleteTasks,
    kindergartenNotices,
    pendingApprovals,
  };
}
