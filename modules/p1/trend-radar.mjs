/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 자동화 스튜디오 · 콘텐츠 트렌드 레이더
 * Version: 0.1.0
 *
 * 수집·정규화·점수는 **꼬미의 K2 모듈**
 * (`integration/daily-ops/trend-radar.mjs`, origin `760485c`)을 그대로 씁니다.
 * 이 파일이 더하는 것은 셋입니다.
 *   - 분야(뷰티·리빙·육아·AI) → 발행 계정 연결 (없는 계정은 임의 배정하지 않음)
 *   - 발행 후보 초안 (발행은 사용자가 — 자동 발행 없음)
 *   - 확인되지 않은 수치(`미확인`)와 미연동 분야를 화면이 구분할 수 있게 상태 정리
 */

import { buildTrendRadar, TREND_CATEGORIES } from "../../integration/daily-ops/trend-radar.mjs";
import {
  LINK,
  METRIC_STATE,
  TREND_FIELD,
  TREND_FIELD_LABEL,
  TREND_ACCOUNT,
  isFiniteNumber
} from "./constants.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "P1-04";
export const DELEGATED_TO = "integration/daily-ops/trend-radar.mjs@760485c";

export const TREND_ERROR = Object.freeze({
  ITEM_INVALID: "TREND_ITEM_INVALID",
  CATEGORY_UNKNOWN: "TREND_CATEGORY_UNKNOWN"
});

/**
 * 레이더 + 발행 후보.
 * context.mandalartGoalIds 를 주면 후보가 연결할 목표 후보를 함께 제안합니다.
 */
export function buildTrendView(context = {}) {
  const nowIso = context.nowIso ?? new Date().toISOString();
  const sourceTrends = Array.isArray(context.trends)
    ? context.trends
    : (Array.isArray(context.datasetTrends) ? context.datasetTrends : []);
  const invalid = sourceTrends.filter(item => !TREND_CATEGORIES.includes(item?.category));
  const radar = buildTrendRadar({
    trends: sourceTrends,
    keywordChallengeRanks: context.keywordChallengeRanks ?? [],
    crmItems: context.crmItems ?? [],
    contents: context.contents ?? [],
    publishRecommendations: context.publishRecommendations ?? [],
    nowIso
  });

  const items = radar.items.map(item => {
    const accountId = TREND_ACCOUNT[item.category] ?? null;
    const unconfirmed = [];
    if (item.searchVolume === null) unconfirmed.push("검색량");
    if (item.engagementRate === null) unconfirmed.push("참여율");
    return Object.freeze({
      ...item,
      fieldLabel: TREND_FIELD_LABEL[item.category] ?? item.category,
      accountId,
      accountState: accountId ? LINK.MANUAL : LINK.NOT_CONNECTED,
      unconfirmed,
      verified: unconfirmed.length === 0
    });
  });

  const candidates = buildPublishCandidates(items, context);
  const byField = {};
  for (const category of TREND_CATEGORIES) {
    const rows = items.filter(item => item.category === category);
    byField[category] = Object.freeze({
      label: TREND_FIELD_LABEL[category] ?? category,
      count: rows.length,
      topScore: rows.length > 0 ? rows[0].opportunityScore : null,
      accountId: TREND_ACCOUNT[category] ?? null,
      state: rows.length > 0 ? METRIC_STATE.OK : METRIC_STATE.NOT_CONNECTED
    });
  }

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    delegatedTo: DELEGATED_TO,
    generatedAt: radar.generatedAt,
    dataIntegration: items.length > 0 ? (context.connection ?? LINK.MANUAL) : LINK.NOT_CONNECTED,
    collection: Object.freeze({
      mode: context.collectionMode ?? (items.length > 0 ? LINK.IMPORTED : LINK.NOT_CONNECTED),
      label: items.length > 0 ? "가져옴" : "미연동",
      note: "검색량·참여율은 확인된 값만 표시합니다. 확인되지 않으면 미확인입니다."
    }),
    categories: TREND_CATEGORIES,
    byField: Object.freeze(byField),
    items: Object.freeze(items),
    candidates: Object.freeze(candidates),
    totals: Object.freeze({
      count: items.length,
      unconfirmedMetrics: items.filter(item => !item.verified).length,
      dropped: invalid.length,
      accountsLinked: [...new Set(items.map(item => item.accountId).filter(Boolean))].length
    }),
    errors: Object.freeze(invalid.map((item, index) => ({
      code: TREND_ERROR.CATEGORY_UNKNOWN,
      path: `$.trends[${index}]`,
      detail: item?.category ?? null
    })))
  });
}

/**
 * 발행 후보 초안.
 * 분야별 상위 2개까지만 만들고, 계정이 정해지지 않은 분야(AI)는 후보를 만들되
 * `accountId: null` 로 두어 "계정 미정"을 숨기지 않습니다.
 */
export function buildPublishCandidates(items, context = {}) {
  const limitPerField = Number.isInteger(context.candidatesPerField) ? context.candidatesPerField : 2;
  const goalIds = Array.isArray(context.mandalartGoalIds) ? context.mandalartGoalIds : [];
  const out = [];
  for (const category of TREND_CATEGORIES) {
    const rows = items
      .filter(item => item.category === category)
      .slice(0, Math.max(0, limitPerField));
    for (const item of rows) {
      const reasons = [];
      if (isFiniteNumber(item.opportunityScore) && item.opportunityScore > 0) {
        reasons.push(`기회 점수 ${item.opportunityScore}`);
      }
      if (item.keywordChallenge?.needsReinforcement) reasons.push("키워드 순위 보강 필요");
      if (item.estimatedCrmReward) reasons.push("CRM 수익 연결");
      if (item.publishedCount === 0) reasons.push("아직 발행 없음");
      out.push(Object.freeze({
        id: `publish-${item.id}`,
        trendId: item.id,
        category,
        fieldLabel: TREND_FIELD_LABEL[category] ?? category,
        keyword: item.keyword,
        titleDraft: item.keyword ? `${item.keyword} — 지금 정리해 둘 것` : item.title,
        accountId: TREND_ACCOUNT[category] ?? null,
        accountState: TREND_ACCOUNT[category] ? LINK.MANUAL : LINK.NOT_CONNECTED,
        reasons: Object.freeze(reasons),
        goalCandidates: goalIds.slice(0, 3),
        dispatch: Object.freeze({
          status: "draft",
          note: "발행 후보 초안입니다. 작성·발행은 사용자가 확인 후 진행합니다."
        })
      }));
    }
  }
  return out;
}

/** 공개 투영 — 키워드·계정 없이 개수와 상태만. */
export function buildTrendPublicView(view) {
  const connected = view.dataIntegration !== LINK.NOT_CONNECTED;
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: view.dataIntegration,
    state: connected ? METRIC_STATE.PARTIAL : METRIC_STATE.NOT_CONNECTED,
    fields: Object.freeze(Object.fromEntries(
      Object.entries(view.byField).map(([key, value]) => [key, value.state])
    )),
    count: connected ? view.totals.count : null,
    valuesExposed: false
  });
}

export { TREND_FIELD };
