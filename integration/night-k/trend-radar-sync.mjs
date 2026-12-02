/**
 * VILLAGE-NIGHT-K | 3. 콘텐츠 트렌드 레이더 자동 갱신 & 중복 실행 방지 모듈
 *
 * - 기존 integration/daily-ops/trend-radar.mjs 재사용 (원본 무수정)
 * - 뷰티·리빙·육아·AI 트렌드 + 키워드챌린지 순위 + CRM 수익 + 발행 이력 연결
 * - 기존 발행 추천·진행 중 자동화와 중복 실행 방지
 * - 실제 발행 후보 및 실무 적용 아이디어 제공
 */

import {
  TREND_CATEGORIES,
  scoreTrendOpportunity,
  buildTrendRadar,
} from '../daily-ops/trend-radar.mjs';

export function deduplicatePublishCandidates(
  candidates = [],
  { existingRecommendations = [], recentPublished = [], pendingAutomationKeys = [] } = {},
) {
  const existingKeys = new Set(
    (Array.isArray(existingRecommendations) ? existingRecommendations : [])
      .map((r) => String(r?.keyword || r?.title || '').trim().toLowerCase())
      .filter(Boolean),
  );
  const publishedKeys = new Set(
    (Array.isArray(recentPublished) ? recentPublished : [])
      .map((p) => String(p?.keyword || p?.title || '').trim().toLowerCase())
      .filter(Boolean),
  );
  const pendingSet = new Set(
    (Array.isArray(pendingAutomationKeys) ? pendingAutomationKeys : [])
      .map((k) => String(k || '').trim().toLowerCase())
      .filter(Boolean),
  );

  return (Array.isArray(candidates) ? candidates : []).map((c) => {
    const key = String(c?.keyword || c?.title || '').trim().toLowerCase();
    let duplicateReason = null;
    if (key && pendingSet.has(key)) duplicateReason = 'pending_automation';
    else if (key && publishedKeys.has(key)) duplicateReason = 'already_published';
    else if (key && existingKeys.has(key)) duplicateReason = 'already_in_living_recommendations';

    return {
      ...c,
      duplicateBlocked: Boolean(duplicateReason),
      duplicateReason,
      publishCandidate: !duplicateReason,
    };
  });
}

export function buildActionableTrendRadar({
  trends = [],
  keywordChallengeRanks = [],
  crmItems = [],
  contents = [],
  publishRecommendations = [],
  recentPublished = [],
  pendingAutomationKeys = [],
  source = 'trend_radar_sync',
  nowIso = new Date().toISOString(),
} = {}) {
  const base = buildTrendRadar({
    trends,
    keywordChallengeRanks,
    crmItems,
    contents,
    publishRecommendations,
    nowIso,
  });

  const enriched = deduplicatePublishCandidates(base.items, {
    existingRecommendations: publishRecommendations,
    recentPublished,
    pendingAutomationKeys,
  }).map((item) => ({
    ...item,
    lastUpdatedAt: nowIso,
    actionIdea: item.keywordChallenge?.needsReinforcement
      ? `${item.title} — 기존 순위(${item.keywordChallenge.currentRank ?? '-'}) 보강 후속 원고 우선 발행`
      : `${item.title} — ${item.category} 채널 신규 원고 후보 검토`,
  }));

  return {
    ...base,
    lastUpdatedAt: nowIso,
    source,
    actionableCount: enriched.filter((i) => i.publishCandidate).length,
    blockedDuplicateCount: enriched.filter((i) => i.duplicateBlocked).length,
    items: enriched,
  };
}

export { TREND_CATEGORIES, scoreTrendOpportunity };
