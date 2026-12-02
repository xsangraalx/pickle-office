/**
 * FINAL-K03 | CEO 브리핑 빌더 (실데이터 기반)
 *
 * 오늘 해야 할 일, 임박한 마감, 검수 필요 원고, 미완료 업무, 승인 대기 항목을
 * 추정 없이 실제 정규화된 데이터에서만 산출합니다.
 */

import { CONTENT_STATUSES, SCHEDULE_BUCKETS } from './schema.mjs';

export function buildCeoBriefing({
  baseDate,
  unifiedSchedule = [],
  contents = [],
  campaigns = [],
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
    ...campaigns.filter((c) => !c.completed).map((c) => ({
      kind: 'campaign',
      id: c.id,
      title: c.title,
      dueDate: c.dueDate || c.visitDate || null,
    })),
    ...contents
      .filter(
        (c) =>
          c.status !== CONTENT_STATUSES.PUBLISHED &&
          c.status !== CONTENT_STATUSES.UNCONFIRMED &&
          c.status !== CONTENT_STATUSES.HOLD,
      )
      .map((c) => ({
        kind: 'content',
        id: c.manuscriptId || c.id,
        title: c.title,
        dueDate: c.scheduledDate || null,
      })),
  ];

  return {
    baseDate,
    sourceStatus,
    counts: {
      todayTodos: todayTodos.length,
      imminentDeadlines: imminentDeadlines.length,
      reviewNeeded: reviewNeeded.length,
      incompleteTasks: incompleteTasks.length,
      pendingApprovals: pendingApprovals.length,
    },
    todayTodos,
    imminentDeadlines,
    reviewNeeded,
    incompleteTasks,
    pendingApprovals,
  };
}
