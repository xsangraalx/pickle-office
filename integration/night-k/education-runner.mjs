/**
 * VILLAGE-NIGHT-K | 1. 교육센터 실사용 완성 모듈
 *
 * - 기존 integration/daily-ops/education-center.mjs 재사용·확장 (원본 무수정)
 * - 사용자 입력 주제 기반 유튜브 검색 결과 필터·랭킹·중복 제거
 * - 자막·영상 내용 확인 시에만 3줄 요약, 상세 요약, 타임스탬프, 실무 적용 아이디어 제공
 * - 기존 숏폼 수익화 영상 10개(education-shortform.json)를 첫 학습 자료로 보존
 */

import {
  extractYoutubeVideoId,
  scoreYoutubeCandidate,
  normalizeEducationVideo,
  deduplicateVideosById,
  toSecondBrainItem,
} from '../daily-ops/education-center.mjs';

export function buildVerifiedSummaryRecord(video = {}, verifiedPayload = null) {
  const norm = video.videoId ? video : normalizeEducationVideo(video);
  if (!norm) return null;

  const isVerified = Boolean(
    verifiedPayload?.transcriptVerified === true || norm.transcriptVerified === true,
  );
  if (!isVerified) {
    return {
      ...norm,
      transcriptVerified: false,
      summary3Lines: null,
      detailedSummary: null,
      timestamps: null,
      actionIdeas: null,
      aiSummaryDone: false,
    };
  }

  const summary3Lines = Array.isArray(verifiedPayload?.summary3Lines)
    ? verifiedPayload.summary3Lines.slice(0, 3)
    : norm.summary3Lines;
  const detailedSummary = verifiedPayload?.detailedSummary ?? norm.detailedSummary ?? null;
  const timestamps = Array.isArray(verifiedPayload?.timestamps)
    ? verifiedPayload.timestamps
    : norm.timestamps;
  const actionIdeas = Array.isArray(verifiedPayload?.actionIdeas)
    ? verifiedPayload.actionIdeas
    : norm.actionIdeas;

  return {
    ...norm,
    transcriptVerified: true,
    summary3Lines: summary3Lines || null,
    detailedSummary: detailedSummary || null,
    timestamps: timestamps || null,
    actionIdeas: actionIdeas || null,
    aiSummaryDone: Boolean(summary3Lines || detailedSummary),
  };
}

export function rankAndFilterEducationCandidates(
  rawCandidates = [],
  { topic = '', existingIds = new Set(), nowIso = new Date().toISOString(), limit = 10 } = {},
) {
  const normalized = (Array.isArray(rawCandidates) ? rawCandidates : [])
    .map((raw) => normalizeEducationVideo(raw, { topic, nowIso }))
    .filter(Boolean);

  const deduped = deduplicateVideosById(normalized, existingIds);
  deduped.sort((a, b) => (b.metrics?.totalScore ?? 0) - (a.metrics?.totalScore ?? 0));
  return limit > 0 ? deduped.slice(0, limit) : deduped;
}

export function createEducationSearchPipeline({
  topic = '',
  rawCandidates = [],
  existingStore = null,
  source = 'youtube_public_search',
  nowIso = new Date().toISOString(),
  limit = 10,
} = {}) {
  const baseItems = Array.isArray(existingStore?.items) ? existingStore.items : [];
  const existingIds = new Set(
    baseItems.map((it) => extractYoutubeVideoId(it.videoId || it.url)).filter(Boolean),
  );

  const selected = rankAndFilterEducationCandidates(rawCandidates, {
    topic,
    existingIds,
    nowIso,
    limit,
  }).map((v) => buildVerifiedSummaryRecord(v));

  const mergedItems = [...baseItems, ...selected];

  return {
    lastUpdatedAt: nowIso,
    source,
    lastSearchTopic: topic || existingStore?.lastSearchTopic || null,
    totalCount: mergedItems.length,
    newlyAddedCount: selected.length,
    verifiedSummariesCount: mergedItems.filter((i) => i.aiSummaryDone === true).length,
    userCompletedCount: mergedItems.filter((i) => i.userLearningDone === true).length,
    items: mergedItems,
    secondBrainItems: mergedItems.map(toSecondBrainItem).filter(Boolean),
  };
}
