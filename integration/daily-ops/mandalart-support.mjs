/**
 * VILLAGE-V1.1-K | 연중 수정 가능한 동적 만다라트 및 건물별 데이터 지원 모듈
 *
 * - 확정된 만다라트 8대 영역 · 64개 세부 목표 · 버킷리스트 40개 구조 지원
 * - 원본 구글 시트에서 목표명·KPI·담당자·실행계획·마감일 수정 시 코드/GitHub 재배포 없이 동기화 반영
 * - 목표값 변경 시 달성률 자동 재계산, 동일 목표 고유 ID 및 기존 실적 유지
 * - 완전히 다른 목표로 교체 시 기존 목표 이력(history) 보존 및 신규 ID 부여
 * - 2028년 이후 연도별(year) 데이터 확장 지원
 * - JSON은 고정 운영 데이터가 아닌 초기 데이터·구조 검증용으로만 활용
 * - 비공개 JSON 및 개인 목표는 공개 GitHub에 저장하지 않음
 */

export const MANDALART_SPEC = Object.freeze({
  version: 'v3.0',
  pillarsCount: 8,
  goalsCount: 64,
  bucketListCount: 40,
});

export function recalculateAchievementRate(actualValue, targetValue) {
  const actual = Number(actualValue);
  const target = Number(targetValue);
  if (!Number.isFinite(actual) || !Number.isFinite(target) || target <= 0) return null;
  return Math.round((actual / target) * 1000) / 10;
}

/**
 * 시트에서 읽어 온 동적 만다라트 행(sheetRows)을 이전 상태(previousState)와 대조해
 * 연도별 동적 상태를 갱신합니다. (원본 시트 수정 없음, 비공개 저장소/RTDB 전용)
 */
export function syncDynamicMandalart({
  year = 2027,
  sheetRows = [],
  previousState = null,
  bucketList = [],
  syncedAt = new Date().toISOString(),
} = {}) {
  const prevGoals = new Map(
    (previousState?.goals || []).map((g) => [g.slotKey || g.goalId, g]),
  );
  const history = Array.isArray(previousState?.history) ? [...previousState.history] : [];
  const nextGoals = [];

  for (let i = 0; i < sheetRows.length; i++) {
    const row = sheetRows[i] || {};
    const slotKey = String(row.slotKey || `${year}-${row.pillarId || 'P'}-${row.slotIndex ?? i}`);
    const prev = prevGoals.get(slotKey);
    const title = String(row.title || '').trim();
    if (!title) continue;

    const isReplaced = Boolean(
      prev &&
        ((row.replaced === true) ||
          (row.goalId && prev.goalId && row.goalId !== prev.goalId) ||
          (prev.title && prev.title !== title && row.keepIdentity !== true && row.isSameGoal === false)),
    );

    let goalId = prev?.goalId || row.goalId || `M-${year}-${slotKey}`;
    let actualValue = row.actualValue ?? prev?.actualValue ?? 0;

    if (isReplaced) {
      history.push({
        changedAt: syncedAt,
        year,
        slotKey,
        changeType: 'goal_replaced',
        previousGoalId: prev.goalId,
        previousTitle: prev.title,
        previousActualValue: prev.actualValue ?? 0,
        previousAchievementRate: prev.achievementRate ?? null,
        newGoalId: row.newGoalId || `${goalId}-r${history.length + 1}`,
        newTitle: title,
      });
      goalId = row.newGoalId || `${goalId}-r${history.length}`;
      actualValue = row.actualValue ?? 0;
    } else if (prev && (prev.title !== title || prev.targetValue !== row.targetValue || prev.kpi !== row.kpi)) {
      history.push({
        changedAt: syncedAt,
        year,
        slotKey,
        changeType: 'goal_updated',
        goalId,
        previousTarget: prev.targetValue ?? null,
        newTarget: row.targetValue ?? null,
      });
    }

    const targetValue = row.targetValue ?? prev?.targetValue ?? null;
    const achievementRate = recalculateAchievementRate(actualValue, targetValue);

    nextGoals.push({
      year,
      slotKey,
      goalId,
      pillarId: row.pillarId || prev?.pillarId || null,
      title,
      kpi: row.kpi ?? prev?.kpi ?? null,
      targetValue,
      actualValue,
      achievementRate,
      owner: row.owner ?? prev?.owner ?? null,
      actionPlan: row.actionPlan ?? prev?.actionPlan ?? null,
      dueDate: row.dueDate ?? prev?.dueDate ?? null,
      linkedBucketIds: Array.isArray(row.linkedBucketIds)
        ? row.linkedBucketIds
        : (prev?.linkedBucketIds || []),
      updatedAt: syncedAt,
    });
  }

  return {
    year,
    dynamic: true,
    syncedAt,
    spec: MANDALART_SPEC,
    goals: nextGoals,
    bucketList: Array.isArray(bucketList) ? bucketList : [],
    history,
  };
}

export function summarizeMandalartSupport({ privateData = null, buildingAssignments = {} } = {}) {
  if (!privateData || (!Array.isArray(privateData.pillars) && !Array.isArray(privateData.goals))) {
    return {
      status: 'unconfirmed',
      connected: false,
      dynamic: true,
      reason: 'private_mandalart_source_missing',
      spec: MANDALART_SPEC,
      pillarsLoaded: 0,
      goalsLoaded: 0,
      bucketListLoaded: 0,
      buildings: {},
    };
  }

  const goalsLoaded = Array.isArray(privateData.goals)
    ? privateData.goals.length
    : privateData.pillars.reduce(
        (sum, p) => sum + (Array.isArray(p.goals) ? p.goals.length : 0),
        0,
      );
  const bucketListLoaded = Array.isArray(privateData.bucketList) ? privateData.bucketList.length : 0;

  return {
    status: 'connected',
    connected: true,
    dynamic: true,
    year: privateData.year || 2027,
    reason: null,
    spec: MANDALART_SPEC,
    pillarsLoaded: Array.isArray(privateData.pillars) ? privateData.pillars.length : 8,
    goalsLoaded,
    bucketListLoaded,
    historyCount: Array.isArray(privateData.history) ? privateData.history.length : 0,
    buildings: buildingAssignments,
  };
}
