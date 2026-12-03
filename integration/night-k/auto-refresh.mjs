/**
 * VILLAGE-NIGHT-K | 4. 데이터 자동 갱신 & 장애 격리 모듈
 *
 * - 대상: SNS 10개 블로그, 인플루언서 순위, 체험단, 일정, 교육센터, 만다라트
 *   (수익 데이터 세부 감사 및 수식 최적화는 제외)
 * - 마지막 갱신 시각(lastUpdatedAt) 및 데이터 출처(source) 명시
 * - 조회 실패 시 기존 정상 데이터를 0/빈값으로 덮어쓰지 않고 error_stale_preserved 로 격리
 */

import { buildSnsDashboardView } from '../daily-ops/sns.mjs';
import { normalizePrivateMandalart } from '../daily-ops/mandalart-support.mjs';
import { normalizeKidsnotePayload } from '../daily-ops/kidsnote.mjs';
import { filterAndSortCampaigns } from '../daily-ops/adapters.mjs';

export const AUTO_REFRESH_DOMAINS = Object.freeze([
  'sns_blogs',
  'influencer_ranks',
  'campaigns',
  'schedule',
  'education_center',
  'mandalart',
]);

export function refreshDatasetSafely({
  domain,
  previousSnapshot = null,
  fetcherResult = null,
  source = 'unconfirmed',
  nowIso = new Date().toISOString(),
} = {}) {
  if (!AUTO_REFRESH_DOMAINS.includes(domain)) {
    return {
      domain: domain || 'unknown',
      status: 'error_unsupported_domain',
      lastUpdatedAt: previousSnapshot?.lastUpdatedAt ?? null,
      lastAttemptAt: nowIso,
      source,
      data: previousSnapshot?.data ?? null,
      error: { code: 'unsupported_domain', message: `Unsupported domain: ${domain}` },
    };
  }

  const ok = fetcherResult && fetcherResult.ok === true && fetcherResult.data != null;
  if (ok) {
    return {
      domain,
      status: 'ok',
      lastUpdatedAt: nowIso,
      lastAttemptAt: nowIso,
      lastSuccessfulAt: nowIso,
      source: fetcherResult.source || source,
      data: fetcherResult.data,
      error: null,
    };
  }

  // 실패 시 기존 정상 데이터를 0/빈값으로 덮어쓰지 않고 보존
  return {
    domain,
    status: previousSnapshot?.data != null ? 'error_stale_preserved' : 'error_no_cache',
    lastUpdatedAt: previousSnapshot?.lastUpdatedAt ?? null,
    lastAttemptAt: nowIso,
    lastSuccessfulAt: previousSnapshot?.lastUpdatedAt ?? null,
    source: previousSnapshot?.source || source,
    data: previousSnapshot?.data ?? null,
    error: {
      code: fetcherResult?.error?.code || 'fetch_failed',
      message: fetcherResult?.error?.message || '원천 조회 실패 (기존 정상 데이터 보존)',
    },
  };
}

export function buildAutoRefreshStatusBoard(snapshots = {}, { nowIso = new Date().toISOString() } = {}) {
  const domains = {};
  let okCount = 0;
  let errorCount = 0;

  for (const domain of AUTO_REFRESH_DOMAINS) {
    const snap = snapshots[domain] || {
      domain,
      status: 'unconfirmed',
      lastUpdatedAt: null,
      lastAttemptAt: nowIso,
      source: 'unconfirmed',
      data: null,
      error: null,
    };
    domains[domain] = {
      status: snap.status,
      lastUpdatedAt: snap.lastUpdatedAt ?? null,
      lastAttemptAt: snap.lastAttemptAt ?? nowIso,
      source: snap.source || 'unconfirmed',
      hasCachedData: snap.data != null,
      error: snap.error || null,
    };
    if (snap.status === 'ok') okCount += 1;
    else if (String(snap.status).startsWith('error')) errorCount += 1;
  }

  return {
    checkedAt: nowIso,
    totalDomains: AUTO_REFRESH_DOMAINS.length,
    okCount,
    errorCount,
    domains,
  };
}

export {
  buildSnsDashboardView,
  normalizePrivateMandalart,
  normalizeKidsnotePayload,
  filterAndSortCampaigns,
};
