/**
 * VILLAGE-NIGHT-K | 2. 세컨드 브레인 통합 아카이빙 모듈
 *
 * - 유튜브, 도서, 뉴스, 웹사이트, 아이디어 통합 아카이빙
 * - 주제별 자동 분류, 태그, 검색, URL/ID 정규화 기반 중복 방지
 * - 기존 AI Learning Hub (/learningHub/items) 및 education-center 재사용
 * - 만다라트 목표(2027 8영역·64목표) 및 실제 업무 연결
 * - AI 요약 완료(aiSummaryDone)와 사용자 직접 학습 완료(userLearningDone) 구분
 */

import { extractYoutubeVideoId, toSecondBrainItem } from '../daily-ops/education-center.mjs';
import { normalizePrivateMandalart } from '../daily-ops/mandalart-support.mjs';

export const BRAIN_SOURCE_TYPES = Object.freeze(['youtube', 'book', 'news', 'website', 'idea']);

const TOPIC_RULES = [
  { topic: '숏폼', keywords: ['숏폼', '쇼츠', '릴스', '클립', 'shorts', 'reels'] },
  { topic: '블로그', keywords: ['블로그', '키워드', '체험단', '애드포스트', '쇼핑커넥트', '티스토리'] },
  { topic: '자동화', keywords: ['자동화', '파이프라인', '바이브코딩', 'claude code', '클로드코드', 'github'] },
  { topic: 'AI·도구', keywords: ['ai', '클로드', 'claude', 'chatgpt', '채티', '제미나이', '프롬프트', 'aeo'] },
  { topic: '국가·국비', keywords: ['국비', 'step', 'k-mooc', '고용24', '나라배움터', '이솦'] },
  { topic: '육아·생활', keywords: ['육아', '유치원', '키즈', '가습기', '생활', '리빙'] },
  { topic: '브랜드·커머스', keywords: ['포니크', '브릿지웍스', '스마트스토어', '물류', '커머스', '수익화'] },
];

export function normalizeArchiveUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  const ytId = extractYoutubeVideoId(s);
  if (ytId) return `https://www.youtube.com/watch?v=${ytId}`;
  try {
    const u = new URL(s);
    for (const k of [...u.searchParams.keys()]) {
      if (k.startsWith('utm_') || k === 'si' || k === 'fbclid') u.searchParams.delete(k);
    }
    const cleanPath = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.protocol}//${u.host.toLowerCase()}${cleanPath}${u.search}`;
  } catch {
    return s;
  }
}

export function computeSecondBrainKey(item = {}) {
  const normUrl = normalizeArchiveUrl(item.url);
  if (normUrl) return `url:${normUrl}`;
  const title = String(item.title || '').trim().toLowerCase();
  const type = String(item.sourceType || 'idea').toLowerCase();
  return `txt:${type}:${title}`;
}

export function classifyTopicAndTags(item = {}) {
  const text = `${item.title || ''} ${item.summary || ''} ${item.topic || ''} ${(item.tags || []).join(' ')}`.toLowerCase();
  const matchedTopics = [];
  const tags = new Set(Array.isArray(item.tags) ? item.tags.map((t) => String(t).trim()).filter(Boolean) : []);

  for (const rule of TOPIC_RULES) {
    if (rule.keywords.some((kw) => text.includes(kw))) {
      matchedTopics.push(rule.topic);
      tags.add(rule.topic);
    }
  }

  return {
    topic: item.topic || matchedTopics[0] || '일반',
    tags: [...tags],
  };
}

export function normalizeSecondBrainEntry(raw = {}, { nowIso = new Date().toISOString() } = {}) {
  if (!raw || (!raw.title && !raw.url)) return null;
  const sourceType = BRAIN_SOURCE_TYPES.includes(raw.sourceType) ? raw.sourceType : 'website';
  const normUrl = normalizeArchiveUrl(raw.url);
  const { topic, tags } = classifyTopicAndTags(raw);
  const aiSummaryDone = raw.aiSummaryDone === true || Boolean(raw.verifiedSummary || raw.summary);
  const userLearningDone = raw.userLearningDone === true || raw.status === '적용완료' || raw.status === 'learned';

  return {
    id: raw.id || computeSecondBrainKey({ ...raw, url: normUrl, sourceType }),
    dedupKey: computeSecondBrainKey({ ...raw, url: normUrl, sourceType }),
    sourceType,
    title: String(raw.title || '').trim() || '미확인',
    url: normUrl,
    topic,
    tags,
    summary: raw.verifiedSummary || raw.summary || null,
    actionIdeas: Array.isArray(raw.actionIdeas) ? raw.actionIdeas : (raw.applyPlan ? [raw.applyPlan] : []),
    aiSummaryDone,
    userLearningDone,
    appliedToWork: raw.applied === true || raw.appliedToWork === true,
    linkedGoalIds: Array.isArray(raw.linkedGoalIds) ? raw.linkedGoalIds : [],
    linkedTasks: Array.isArray(raw.linkedTasks) ? raw.linkedTasks : [],
    source: raw.source || 'second_brain',
    createdAt: raw.createdAt || nowIso,
    updatedAt: raw.updatedAt || nowIso,
  };
}

export function fromLearningHubItem(hubItem = {}) {
  const url = String(hubItem.url || '').trim();
  const isYt = Boolean(extractYoutubeVideoId(url));
  return normalizeSecondBrainEntry({
    id: hubItem.id,
    sourceType: isYt ? 'youtube' : 'website',
    title: hubItem.title,
    url,
    topic: hubItem.category || null,
    tags: [hubItem.category, hubItem.aiTool].filter(Boolean),
    summary: hubItem.summary || null,
    applyPlan: hubItem.applyPlan || null,
    aiSummaryDone: Boolean(hubItem.summary),
    userLearningDone: hubItem.status === '적용완료',
    applied: hubItem.applied === true,
    source: hubItem.source || 'learning_hub',
    createdAt: hubItem.createdAt,
    updatedAt: hubItem.updatedAt,
  });
}

export function linkBrainItemsToMandalartAndTasks(brainItems = [], rawMandalart = null, tasks = []) {
  const mandalart = rawMandalart ? normalizePrivateMandalart(rawMandalart) : null;
  const goals = Array.isArray(mandalart?.goals) ? mandalart.goals : [];

  return (Array.isArray(brainItems) ? brainItems : []).map((item) => {
    const text = `${item.title} ${item.topic} ${(item.tags || []).join(' ')}`.toLowerCase();
    const matchedGoals = goals
      .filter((g) => {
        const gText = `${g.title || ''} ${g.areaId || ''}`.toLowerCase();
        return (item.tags || []).some((t) => gText.includes(String(t).toLowerCase()))
          || (text.includes('숏폼') && gText.includes('숏폼'))
          || (text.includes('블로그') && gText.includes('블로그'))
          || (text.includes('ai') && gText.includes('ai'));
      })
      .slice(0, 3)
      .map((g) => g.id || g.goalId);

    const matchedTasks = (Array.isArray(tasks) ? tasks : [])
      .filter((tk) => {
        const tkText = `${tk.title || ''} ${tk.category || ''}`.toLowerCase();
        return (item.tags || []).some((t) => tkText.includes(String(t).toLowerCase()));
      })
      .slice(0, 3)
      .map((tk) => tk.id || tk.title);

    return {
      ...item,
      linkedGoalIds: [...new Set([...(item.linkedGoalIds || []), ...matchedGoals])],
      linkedTasks: [...new Set([...(item.linkedTasks || []), ...matchedTasks])],
    };
  });
}

export function buildSecondBrainArchive({
  educationItems = [],
  learningHubItems = [],
  customItems = [],
  mandalart = null,
  tasks = [],
  nowIso = new Date().toISOString(),
} = {}) {
  const candidates = [
    ...(Array.isArray(educationItems) ? educationItems.map((e) => normalizeSecondBrainEntry(toSecondBrainItem(e), { nowIso })) : []),
    ...(Array.isArray(learningHubItems) ? learningHubItems.map((h) => fromLearningHubItem(h)) : []),
    ...(Array.isArray(customItems) ? customItems.map((c) => normalizeSecondBrainEntry(c, { nowIso })) : []),
  ].filter(Boolean);

  const byKey = new Map();
  for (const item of candidates) {
    if (!byKey.has(item.dedupKey)) {
      byKey.set(item.dedupKey, item);
    }
  }

  const linked = linkBrainItemsToMandalartAndTasks([...byKey.values()], mandalart, tasks);

  return {
    lastUpdatedAt: nowIso,
    source: 'second_brain_unified',
    totalCount: linked.length,
    aiSummarizedCount: linked.filter((i) => i.aiSummaryDone).length,
    userCompletedCount: linked.filter((i) => i.userLearningDone).length,
    items: linked,
  };
}

export function searchSecondBrain(archive, { query = '', sourceType = null, topic = null, onlyUnlearned = false } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const items = Array.isArray(archive?.items) ? archive.items : [];
  return items.filter((it) => {
    if (sourceType && it.sourceType !== sourceType) return false;
    if (topic && it.topic !== topic) return false;
    if (onlyUnlearned && it.userLearningDone) return false;
    if (!q) return true;
    const hay = `${it.title} ${it.topic} ${(it.tags || []).join(' ')} ${it.summary || ''}`.toLowerCase();
    return hay.includes(q);
  });
}
