/**
 * VILLAGE-V1.2-K (K2) | 콘텐츠 트렌드 레이더
 *
 * - 뷰티, 리빙, 육아, AI 분야 트렌드 수집/정규화
 * - 기존 키워드챌린지 순위, CRM 수익성, 콘텐츠 발행 이력, 기존 발행 추천 연결
 * - 수익성과 최신성 중심 추천
 * - 확인 불가능한 검색량 및 참여율 창작 금지 (null/'unconfirmed' 유지)
 */

export const TREND_CATEGORIES = Object.freeze(['beauty', 'living', 'parenting', 'ai']);

function toNumOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function scoreTrendOpportunity(item = {}, { nowIso = new Date().toISOString() } = {}) {
  const crmRevenue = toNumOrNull(item.estimatedCrmReward) ?? toNumOrNull(item.crmAvgRevenue) ?? 0;
  const publishedMs = item.observedAt ? Date.parse(item.observedAt) : NaN;
  const nowMs = Date.parse(nowIso);
  const ageDays = Number.isFinite(publishedMs) && Number.isFinite(nowMs)
    ? Math.max(0, (nowMs - publishedMs) / 86400000)
    : null;

  const recencyScore = ageDays == null ? 0 : (ageDays <= 3 ? 40 : ageDays <= 14 ? 25 : 10);
  const profitabilityScore = crmRevenue > 0 ? Math.min(50, Math.round(crmRevenue / 2000)) : 0;
  const rankBoost = item.keywordChallenge?.needsReinforcement ? 15 : 0;

  return Math.round((recencyScore + profitabilityScore + rankBoost) * 10) / 10;
}

export function buildTrendRadar({
  trends = [],
  keywordChallengeRanks = [],
  crmItems = [],
  contents = [],
  publishRecommendations = [],
  nowIso = new Date().toISOString(),
} = {}) {
  const kcByKeyword = new Map(
    (Array.isArray(keywordChallengeRanks) ? keywordChallengeRanks : [])
      .filter((k) => k && k.keyword)
      .map((k) => [String(k.keyword).trim().toLowerCase(), k]),
  );

  const recByKeyword = new Map(
    (Array.isArray(publishRecommendations) ? publishRecommendations : [])
      .filter((r) => r && r.keyword)
      .map((r) => [String(r.keyword).trim().toLowerCase(), r]),
  );

  const normalized = (Array.isArray(trends) ? trends : [])
    .filter((t) => TREND_CATEGORIES.includes(t?.category))
    .map((t, idx) => {
      const kwKey = String(t.keyword || '').trim().toLowerCase();
      const kc = kcByKeyword.get(kwKey) || null;
      const existingRec = recByKeyword.get(kwKey) || null;
      const relatedCrm = (Array.isArray(crmItems) ? crmItems : []).filter(
        (c) => String(c.keyword || c.title || '').toLowerCase().includes(kwKey) && kwKey,
      );
      const relatedContents = (Array.isArray(contents) ? contents : []).filter(
        (ct) => String(ct.keyword || ct.title || '').toLowerCase().includes(kwKey) && kwKey,
      );

      const estimatedCrmReward = relatedCrm.length > 0
        ? Math.max(...relatedCrm.map((c) => toNumOrNull(c.reward) ?? toNumOrNull(c.commission) ?? 0))
        : toNumOrNull(t.estimatedCrmReward);

      const item = {
        id: t.id || `trend-${t.category}-${idx + 1}`,
        category: t.category,
        keyword: t.keyword || null,
        title: t.title || t.keyword || '미확인',
        source: t.source || 'unconfirmed',
        observedAt: t.observedAt || nowIso,
        // 확인 불가능한 검색량 및 참여율은 창작 금지
        searchVolume: t.searchVolumeVerified === true ? toNumOrNull(t.searchVolume) : null,
        engagementRate: t.engagementVerified === true ? toNumOrNull(t.engagementRate) : null,
        keywordChallenge: kc
          ? {
              currentRank: kc.currentRank ?? null,
              rankDelta: kc.rankDelta ?? null,
              needsReinforcement: Boolean(kc.needsReinforcement),
            }
          : null,
        existingRecommendation: existingRec
          ? { priority: existingRec.priority ?? null, score: existingRec.score ?? null }
          : null,
        estimatedCrmReward,
        publishedCount: relatedContents.length,
      };

      return {
        ...item,
        opportunityScore: scoreTrendOpportunity(item, { nowIso }),
      };
    });

  normalized.sort((a, b) => b.opportunityScore - a.opportunityScore);

  return {
    generatedAt: nowIso,
    categories: TREND_CATEGORIES,
    totalCount: normalized.length,
    items: normalized,
  };
}
