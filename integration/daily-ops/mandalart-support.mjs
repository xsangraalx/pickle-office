/**
 * VILLAGE-V1.1-K | 2027 만다라트 및 건물별 데이터 지원 모듈
 *
 * - 확정된 2027 만다라트 8대 영역 · 64개 세부 목표 · 버킷리스트 40개 구조 지원
 * - 기존 목표 ID 및 KPI 계산 기준 유지
 * - 원본 비공개 JSON 부재 시 미연동(unconfirmed)으로 표시하고 임의 데이터로 대체하지 않음
 * - 비공개 JSON 및 개인 목표는 공개 GitHub에 저장하지 않음
 */

export const MANDALART_SPEC = Object.freeze({
  version: 'v3.0',
  pillarsCount: 8,
  goalsCount: 64,
  bucketListCount: 40,
});

export function summarizeMandalartSupport({ privateData = null, buildingAssignments = {} } = {}) {
  if (!privateData || !Array.isArray(privateData.pillars) || privateData.pillars.length === 0) {
    return {
      status: 'unconfirmed',
      connected: false,
      reason: 'private_mandalart_source_missing',
      spec: MANDALART_SPEC,
      pillarsLoaded: 0,
      goalsLoaded: 0,
      bucketListLoaded: 0,
      buildings: {},
    };
  }

  const goalsLoaded = privateData.pillars.reduce(
    (sum, p) => sum + (Array.isArray(p.goals) ? p.goals.length : 0),
    0,
  );
  const bucketListLoaded = Array.isArray(privateData.bucketList) ? privateData.bucketList.length : 0;

  return {
    status: 'connected',
    connected: true,
    reason: null,
    spec: MANDALART_SPEC,
    pillarsLoaded: privateData.pillars.length,
    goalsLoaded,
    bucketListLoaded,
    buildings: buildingAssignments,
  };
}
