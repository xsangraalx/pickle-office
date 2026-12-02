/**
 * VILLAGE-V1.1-K | SNS 3계정 독립 운영 현황 어댑터
 *
 * - 솔직한꼬미 (mirca1004) / 매력녀곰뎅 (xsangraalx) / 핏챌린저 (tatu1545)
 * - 블스피 지수는 실제 측정값만 사용(미수집 시 마지막 확인값과 측정일 표시)
 * - 핏챌린저와 리빙이 같은 시트를 쓰는 경우에도 accountId 기준으로 구분하고 중복 수집 금지
 */

export const SNS_ACCOUNTS = Object.freeze({
  KKOOMI: Object.freeze({ accountId: 'mirca1004', name: '솔직한꼬미', domain: 'living', ownerAgent: 'kkoomi' }),
  GOMDENG: Object.freeze({ accountId: 'xsangraalx', name: '매력녀곰뎅', domain: 'beauty', ownerAgent: 'gomdeng' }),
  FITCHALLENGER: Object.freeze({ accountId: 'tatu1545', name: '핏챌린저', domain: 'health', ownerAgent: 'porori' }),
});

const ACCOUNT_BY_ID = new Map(Object.values(SNS_ACCOUNTS).map((a) => [a.accountId, a]));

export function resolveSnsAccountId(channelOrId) {
  const s = String(channelOrId || '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('mirca1004') || s.includes('꼬미') || s.includes('리빙') || s.includes('living')) return 'mirca1004';
  if (s.includes('xsangraalx') || s.includes('곰뎅') || s.includes('뷰티') || s.includes('beauty')) return 'xsangraalx';
  if (s.includes('tatu1545') || s.includes('핏챌린저') || s.includes('생건') || s.includes('생활건강') || s.includes('health')) return 'tatu1545';
  return null;
}

/**
 * 3개 계정의 독립 운영 현황을 정규화합니다.
 * 동일 시트에서 읽은 체험단/콘텐츠 항목도 accountId로 한 번씩만 배분해 중복 집계를 막습니다.
 */
export function normalizeSnsAccountStatuses({
  metricsByAccount = {},
  campaigns = [],
  contents = [],
  crmItems = [],
} = {}) {
  const seenCampaignIds = new Set();
  const seenContentIds = new Set();

  return Object.values(SNS_ACCOUNTS).map((acct) => {
    const m = metricsByAccount[acct.accountId] || {};
    const assignedCampaigns = [];
    for (const c of campaigns) {
      if (seenCampaignIds.has(c.id)) continue;
      const resolved = resolveSnsAccountId(c.accountId || c.channel);
      if (resolved === acct.accountId) {
        seenCampaignIds.add(c.id);
        assignedCampaigns.push(c);
      }
    }

    const accountContents = [];
    for (const ct of contents) {
      if (seenContentIds.has(ct.id)) continue;
      const resolved = resolveSnsAccountId(ct.accountId || ct.channel);
      if (resolved === acct.accountId) {
        seenContentIds.add(ct.id);
        accountContents.push(ct);
      }
    }

    const hasMeasuredScore = typeof m.blspiScore === 'number' && Number.isFinite(m.blspiScore);
    const hasLastConfirmed = typeof m.lastConfirmedScore === 'number' && Number.isFinite(m.lastConfirmedScore);

    return {
      accountId: acct.accountId,
      name: acct.name,
      domain: acct.domain,
      ownerAgent: acct.ownerAgent,
      blspiScore: hasMeasuredScore ? m.blspiScore : (hasLastConfirmed ? m.lastConfirmedScore : null),
      blspiStatus: hasMeasuredScore ? 'measured' : (hasLastConfirmed ? 'last_confirmed' : 'unconfirmed'),
      lastMeasuredAt: m.lastMeasuredAt || m.lastConfirmedDate || null,
      blspiDelta: typeof m.blspiDelta === 'number' ? m.blspiDelta : null,
      visitors: typeof m.visitors === 'number' ? m.visitors : null,
      keywordChallengeRanks: Array.isArray(m.keywordChallengeRanks) ? m.keywordChallengeRanks : [],
      droppedKeywords: Array.isArray(m.droppedKeywords) ? m.droppedKeywords : [],
      assignedCampaigns,
      imminentAndWaiting: assignedCampaigns.filter((c) => !c.completed),
      contentSummary: {
        total: accountContents.length,
        reviewNeeded: accountContents.filter((ct) => ct.status === 'review_needed').length,
        scheduled: accountContents.filter((ct) => ct.status === 'scheduled').length,
        published: accountContents.filter((ct) => ct.status === 'published').length,
      },
      crmAndOtherRevenue: crmItems.filter((r) => resolveSnsAccountId(r.accountId || r.channel) === acct.accountId),
    };
  });
}

export function getSnsAccountMeta(accountId) {
  return ACCOUNT_BY_ID.get(accountId) || null;
}

/**
 * VILLAGE-V1.2 | SNS 현황 대시보드 뷰 구성
 * - 최상단: 네이버 인플루언서 키워드챌린지 순위
 * - 상단: 주요 3개 블로그 (솔직한꼬미, 매력녀곰뎅, 핏챌린저)
 * - 하단: 그 외 운영 블로그 (티스토리 등)
 */
export function buildSnsDashboardView({
  metricsByAccount = {},
  campaigns = [],
  contents = [],
  crmItems = [],
  secondaryBlogs = [],
  influencerKeywordChallenge = null,
} = {}) {
  const primaryBlogs = normalizeSnsAccountStatuses({
    metricsByAccount,
    campaigns,
    contents,
    crmItems,
  });

  const aggregatedRanks = [];
  const aggregatedDropped = [];
  for (const acct of primaryBlogs) {
    for (const r of acct.keywordChallengeRanks) {
      aggregatedRanks.push({ accountId: acct.accountId, accountName: acct.name, ...r });
    }
    for (const d of acct.droppedKeywords) {
      aggregatedDropped.push({ accountId: acct.accountId, accountName: acct.name, ...(typeof d === 'string' ? { keyword: d } : d) });
    }
  }

  const ranks = Array.isArray(influencerKeywordChallenge?.ranks)
    ? influencerKeywordChallenge.ranks
    : aggregatedRanks;
  const droppedKeywords = Array.isArray(influencerKeywordChallenge?.droppedKeywords)
    ? influencerKeywordChallenge.droppedKeywords
    : aggregatedDropped;

  const normalizedRanks = ranks.map((r) => {
    const currentRank = typeof r.currentRank === 'number' ? r.currentRank : (typeof r.rank === 'number' ? r.rank : null);
    const previousRank = typeof r.previousRank === 'number' ? r.previousRank : null;
    const rankDelta = currentRank != null && previousRank != null ? previousRank - currentRank : (typeof r.rankDelta === 'number' ? r.rankDelta : null);
    const needsReinforcement =
      typeof r.needsReinforcement === 'boolean'
        ? r.needsReinforcement
        : Boolean((rankDelta != null && rankDelta <= -5) || (currentRank != null && currentRank > 20));
    return {
      accountId: r.accountId || null,
      accountName: r.accountName || null,
      topic: r.topic || null,
      keyword: r.keyword || '',
      currentRank,
      previousRank,
      rankDelta,
      lastPublishedAt: r.lastPublishedAt || r.updated || null,
      needsReinforcement,
    };
  });

  const normalizedSecondary = (Array.isArray(secondaryBlogs) ? secondaryBlogs : []).map((b, idx) => ({
    blogId: b.blogId || b.id || `secondary-${idx + 1}`,
    name: b.name || '미확인 블로그',
    platform: b.platform || b.group || 'tistory',
    url: b.url || null,
    ownerAgent: b.ownerAgent || b.owner_id || null,
    status: b.status || 'unconfirmed',
    note: b.note || null,
  }));

  return {
    influencerKeywordChallenge: {
      status: normalizedRanks.length > 0 ? (influencerKeywordChallenge?.status || 'measured') : 'unconfirmed',
      measuredAt: influencerKeywordChallenge?.measuredAt || null,
      ranks: normalizedRanks,
      droppedKeywords,
    },
    primaryBlogs,
    secondaryBlogs: normalizedSecondary,
  };
}
