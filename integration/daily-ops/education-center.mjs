/**
 * VILLAGE-V1.2-K (K1) | 교육센터 데이터 모듈
 *
 * - 사용자 입력 주제 기반 유튜브 탐색·선별 기준 제공 (무료 공개/검색 범위)
 * - 영상 ID 기준 중복 수집 방지
 * - 자막/영상 내용 미확인 시 요약·타임스탬프·실무 아이디어를 창작하지 않고 null 유지
 * - AI 요약 완료(aiSummaryDone)와 사용자 학습 완료(userLearningDone) 구분
 * - 세컨드 브레인 공통 데이터 구조 지원
 */

function toNumOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function extractYoutubeVideoId(urlOrId) {
  const s = String(urlOrId || '').trim();
  if (!s) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

export function scoreYoutubeCandidate(video = {}, { topic = '', nowIso = new Date().toISOString() } = {}) {
  const views = toNumOrNull(video.viewCount) ?? 0;
  const likes = toNumOrNull(video.likeCount);
  const comments = toNumOrNull(video.commentCount);
  const publishedMs = video.publishedAt ? Date.parse(video.publishedAt) : NaN;
  const nowMs = Date.parse(nowIso);
  const ageDays = Number.isFinite(publishedMs) && Number.isFinite(nowMs)
    ? Math.max(1, (nowMs - publishedMs) / 86400000)
    : null;

  const viewsPerDay = ageDays != null ? Math.round((views / ageDays) * 10) / 10 : null;
  const engagementRate = views > 0 && (likes != null || comments != null)
    ? Math.round((((likes || 0) + (comments || 0)) / views) * 10000) / 100
    : null;

  const titleLower = String(video.title || '').toLowerCase();
  const topicTokens = String(topic || '').toLowerCase().split(/\s+/).filter(Boolean);
  const relevanceHits = topicTokens.filter((t) => titleLower.includes(t)).length;
  const relevanceScore = topicTokens.length > 0 ? Math.round((relevanceHits / topicTokens.length) * 100) : null;

  const recencyScore = ageDays == null ? 0 : (ageDays <= 30 ? 30 : ageDays <= 180 ? 20 : 10);
  const velocityScore = viewsPerDay == null ? 0 : Math.min(30, Math.round(Math.log10(viewsPerDay + 1) * 10));
  const engagementScore = engagementRate == null ? 0 : Math.min(20, Math.round(engagementRate * 4));
  const practicalScore = toNumOrNull(video.practicalApplicabilityScore) ?? 0;

  return {
    relevanceScore,
    viewsPerDay,
    engagementRate,
    totalScore: (relevanceScore || 0) * 0.2 + recencyScore + velocityScore + engagementScore + practicalScore,
  };
}

export function normalizeEducationVideo(raw = {}, { topic = '', nowIso = new Date().toISOString() } = {}) {
  const videoId = extractYoutubeVideoId(raw.videoId || raw.url);
  if (!videoId) return null;

  const transcriptVerified = raw.transcriptVerified === true;
  const metrics = scoreYoutubeCandidate(raw, { topic, nowIso });

  return {
    videoId,
    title: String(raw.title || '').trim() || null,
    channelName: String(raw.channelName || '').trim() || null,
    url: raw.url || `https://www.youtube.com/watch?v=${videoId}`,
    publishedAt: raw.publishedAt || null,
    viewCount: toNumOrNull(raw.viewCount),
    durationSec: toNumOrNull(raw.durationSec),
    recommendReason: raw.recommendReason || null,
    collectedAt: raw.collectedAt || nowIso,
    metrics,
    transcriptVerified,
    // 자막·영상 내용 확인 시에만 채우고 미확인 시 창작 금지
    summary3Lines: transcriptVerified && Array.isArray(raw.summary3Lines) ? raw.summary3Lines.slice(0, 3) : null,
    detailedSummary: transcriptVerified && raw.detailedSummary ? String(raw.detailedSummary) : null,
    timestamps: transcriptVerified && Array.isArray(raw.timestamps) ? raw.timestamps : null,
    actionIdeas: transcriptVerified && Array.isArray(raw.actionIdeas) ? raw.actionIdeas : null,
    aiSummaryDone: Boolean(transcriptVerified && (raw.summary3Lines || raw.detailedSummary)),
    userLearningDone: raw.userLearningDone === true,
    topic: topic || raw.topic || null,
  };
}

export function deduplicateVideosById(videos = [], existingIds = new Set()) {
  const seen = new Set(existingIds);
  const result = [];
  for (const v of Array.isArray(videos) ? videos : []) {
    const norm = v && v.videoId ? v : normalizeEducationVideo(v);
    if (!norm || !norm.videoId || seen.has(norm.videoId)) continue;
    seen.add(norm.videoId);
    result.push(norm);
  }
  return result;
}

/**
 * 세컨드 브레인 공통 데이터 구조 변환
 */
export function toSecondBrainItem(video) {
  if (!video || !video.videoId) return null;
  return {
    id: `yt-${video.videoId}`,
    sourceType: 'youtube',
    domain: 'education_center',
    title: video.title,
    url: video.url,
    topic: video.topic || null,
    createdAt: video.collectedAt,
    publishedAt: video.publishedAt,
    status: video.userLearningDone ? 'learned' : (video.aiSummaryDone ? 'summarized' : 'collected'),
    aiSummaryDone: video.aiSummaryDone,
    userLearningDone: video.userLearningDone,
    verifiedSummary: video.transcriptVerified ? video.summary3Lines : null,
    actionIdeas: video.transcriptVerified ? video.actionIdeas : null,
  };
}
