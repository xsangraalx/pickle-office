/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 교육센터 어댑터 (기존 AI Learning Hub 재사용)
 * Version: 0.1.0
 *
 * 수집·점수·중복 방지·요약 차단 규칙은 **꼬미의 K1 모듈**
 * (`integration/daily-ops/education-center.mjs`, origin `760485c`)을 그대로 씁니다.
 * 이 파일은 그 위에 P1 화면이 쓰는 것만 더합니다.
 *
 *   - 학습 주제 검색·업무지시 창 (기간·수집 편수 선택 → 검색 계획)
 *   - 영상 상태 5단계: 미시청 · 요약 확인 · 학습 중 · 학습 완료 · 실무 적용
 *   - 피클 업무지시 초안 / 만다라트 목표 연결 (초안까지만 — 전송은 사용자가)
 *   - 세컨드 브레인(영상·책·뉴스·링크·아이디어 통합 아카이빙)
 *   - 정부 교육혜택·무료·국비 강의 카탈로그(2026-12-04 공식 사이트 확인값, education-catalog.mjs)
 *
 * 지켜야 하는 것
 *   - 자막·영상 내용을 확인하지 않았으면 요약·타임스탬프·아이디어를 만들지 않습니다
 *     (꼬미 모듈이 이미 null 로 막습니다 — 이 파일도 그 값을 덮어쓰지 않습니다).
 *   - AI 요약 완료와 사용자의 학습 완료를 같은 칸으로 합치지 않습니다.
 *   - 유료 API 를 부르지 않습니다. 검색 실행은 `미연동` 상태로 계획만 세웁니다.
 */

import {
  extractYoutubeVideoId,
  normalizeEducationVideo,
  deduplicateVideosById,
  toSecondBrainItem
} from "../../integration/daily-ops/education-center.mjs";
import { createLearningHubAdapter } from "../data/learning.mjs";
import { buildEducationCatalog, filterCourses } from "./education-catalog.mjs";
import {
  LINK,
  METRIC_STATE,
  VIDEO_STATUS,
  VIDEO_STATUS_LABEL,
  VIDEO_TRANSITIONS,
  ARCHIVE_KIND,
  ARCHIVE_KIND_LABEL,
  isFiniteNumber,
  parseDateKey,
  kstDateKey
} from "./constants.mjs";

export const SCHEMA_VERSION = "0.2.0";
export const TASK_ID = "P1-03";
export const DELEGATED_TO = "integration/daily-ops/education-center.mjs@760485c";

export const SEARCH_ERROR = Object.freeze({
  TOPIC_REQUIRED: "TOPIC_REQUIRED",
  PERIOD_INVALID: "PERIOD_INVALID",
  COUNT_INVALID: "COUNT_INVALID",
  VIDEO_INVALID: "VIDEO_INVALID",
  STATUS_INVALID: "STATUS_INVALID",
  TRANSITION_INVALID: "TRANSITION_INVALID",
  ARCHIVE_INVALID: "ARCHIVE_INVALID"
});

/** 검색 기간 선택지(일). 화면 칩과 같은 값입니다. */
export const PERIOD_OPTIONS = Object.freeze([7, 30, 90, 365]);
export const VIDEO_COUNT_RANGE = Object.freeze({ min: 1, max: 20, default: 5 });

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.trim() !== "";
const text = value => (isText(value) ? String(value).trim() : null);

/**
 * 학습 주제 검색·업무지시 창.
 * 실제 유튜브 검색은 무료 공식 API 키가 없어 실행하지 않습니다(`미연동`).
 * 사용자가 직접 받은 영상 URL 목록을 넣는 길(`manual_import`)은 열어 둡니다.
 */
export function buildSearchRequest(input = {}, options = {}) {
  const errors = [];
  const nowIso = options.nowIso ?? new Date().toISOString();
  const topic = text(input.topic);
  const periodDays = input.periodDays ?? 30;
  const videoCount = input.videoCount ?? VIDEO_COUNT_RANGE.default;

  if (!topic) errors.push({ code: SEARCH_ERROR.TOPIC_REQUIRED, path: "topic" });
  if (!PERIOD_OPTIONS.includes(periodDays)) {
    errors.push({ code: SEARCH_ERROR.PERIOD_INVALID, path: "periodDays", detail: periodDays });
  }
  if (!Number.isInteger(videoCount) || videoCount < VIDEO_COUNT_RANGE.min || videoCount > VIDEO_COUNT_RANGE.max) {
    errors.push({ code: SEARCH_ERROR.COUNT_INVALID, path: "videoCount", detail: videoCount });
  }

  const today = kstDateKey(Date.parse(nowIso));
  const from = today && isFiniteNumber(periodDays)
    ? kstDateKey(parseDateKey(today) - (periodDays - 1) * 86400000)
    : null;
  const keywords = topic
    ? [...new Set(topic.split(/[\s,·/]+/).map(part => part.trim()).filter(Boolean))]
    : [];

  return Object.freeze({
    ok: errors.length === 0,
    topic,
    periodDays,
    videoCount,
    keywords,
    query: topic && keywords.length > 0
      ? `${topic} (${keywords.map(keyword => `"${keyword}"`).join(" OR ")})`
      : topic,
    dateRange: Object.freeze({ from, to: today }),
    execution: Object.freeze({
      status: LINK.NOT_CONNECTED,
      label: "미연동",
      requires: Object.freeze(["youtube_api_key"]),
      allowedWithoutConnection: Object.freeze(["manual_import"]),
      note: "무료 할당량 안의 공식 API 키가 연결되면 그때 자동 수집합니다. 지금은 직접 받은 URL 목록만 받습니다."
    }),
    errors
  });
}

/** 검색 결과·붙여넣기 목록을 꼬미 모듈로 정규화하고 중복을 걸러 냅니다. */
export function ingestVideos(rows, options = {}) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(rows)) {
    return Object.freeze({ ok: false, errors: [{ code: SEARCH_ERROR.VIDEO_INVALID, path: "$.videos" }], warnings, items: [], skipped: 0 });
  }
  const existing = options.existingIds instanceof Set
    ? options.existingIds
    : new Set(Array.isArray(options.existingIds) ? options.existingIds : []);
  const normalized = [];
  (rows ?? []).forEach((row, index) => {
    const video = normalizeEducationVideo(row, {
      topic: options.topic ?? "",
      nowIso: options.nowIso ?? new Date().toISOString()
    });
    if (!video) {
      errors.push({ code: SEARCH_ERROR.VIDEO_INVALID, path: `$.videos[${index}]`, detail: row?.url ?? row?.videoId ?? null });
      return;
    }
    if (video.transcriptVerified !== true) {
      warnings.push({
        code: "TRANSCRIPT_UNVERIFIED",
        path: `$.videos[${index}]`,
        detail: "자막 미확인 — 요약·타임스탬프·아이디어는 비워 둡니다."
      });
    }
    normalized.push(video);
  });
  const items = deduplicateVideosById(normalized, existing);
  return Object.freeze({
    ok: errors.length === 0,
    errors,
    warnings,
    items,
    skipped: normalized.length - items.length
  });
}

/** 영상의 현재 단계 — AI 요약과 사용자 학습을 따로 봅니다. */
export function videoStatusOf(video, overrides = {}) {
  const applied = overrides.applied === true;
  const status = overrides.status;
  if (Object.values(VIDEO_STATUS).includes(status)) return status;
  if (applied) return VIDEO_STATUS.APPLIED;
  if (video?.userLearningDone === true) return VIDEO_STATUS.COMPLETED;
  if (video?.aiSummaryDone === true) return VIDEO_STATUS.SUMMARIZED;
  return VIDEO_STATUS.UNWATCHED;
}

/** 상태 전이 — 허용된 방향만. 되돌리기는 되지만 건너뛰기는 안 됩니다. */
export function transitionStatus(current, next) {
  const from = Object.values(VIDEO_STATUS).includes(current) ? current : VIDEO_STATUS.UNWATCHED;
  const allowed = VIDEO_TRANSITIONS[from] ?? [];
  if (!Object.values(VIDEO_STATUS).includes(next)) {
    return Object.freeze({ ok: false, code: SEARCH_ERROR.STATUS_INVALID, from, next });
  }
  if (!allowed.includes(next)) {
    return Object.freeze({ ok: false, code: SEARCH_ERROR.TRANSITION_INVALID, from, next, allowed });
  }
  return Object.freeze({ ok: true, from, next, label: VIDEO_STATUS_LABEL[next] });
}

/**
 * AI 요약 붙이기.
 * 자막이 확인되지 않은 영상에는 요약을 붙이지 않고 경고만 돌려줍니다.
 */
export function attachSummary(video, payload = {}) {
  if (!video?.videoId) {
    return Object.freeze({ ok: false, code: SEARCH_ERROR.VIDEO_INVALID, video: null });
  }
  if (video.transcriptVerified !== true) {
    return Object.freeze({
      ok: false,
      code: "TRANSCRIPT_UNVERIFIED",
      video,
      detail: "자막·내용을 확인한 뒤에만 요약을 붙일 수 있습니다."
    });
  }
  const lines = Array.isArray(payload.summary3Lines)
    ? payload.summary3Lines.map(line => String(line ?? "").trim()).filter(Boolean).slice(0, 3)
    : null;
  const updated = Object.freeze({
    ...video,
    summary3Lines: lines && lines.length === 3 ? lines : null,
    detailedSummary: text(payload.detailedSummary),
    timestamps: Array.isArray(payload.timestamps)
      ? payload.timestamps.map(item => Object.freeze({
        at: text(item.at),
        label: text(item.label),
        note: text(item.note)
      }))
      : null,
    actionIdeas: Array.isArray(payload.actionIdeas)
      ? payload.actionIdeas.map(item => String(item ?? "").trim()).filter(Boolean)
      : null,
    aiSummaryDone: Boolean(lines && lines.length === 3) || isText(payload.detailedSummary)
  });
  return Object.freeze({ ok: true, video: updated });
}

/**
 * 피클 업무지시 초안.
 * 화면은 이 초안을 보여 주고, 실제 전송은 사용자가 지시 창에서 합니다
 * (다른 사람에게 가는 일은 사용자 몫).
 */
export function buildDirectiveDraft(video, options = {}) {
  if (!video?.videoId) return Object.freeze({ ok: false, code: SEARCH_ERROR.VIDEO_INVALID });
  const staffId = text(options.staffId) ?? "porori";
  const goalIds = Array.isArray(options.goalIds)
    ? options.goalIds.map(String).filter(Boolean)
    : (Array.isArray(video.goalIds) ? video.goalIds : []);
  const lines = [
    `[학습 적용] ${video.title ?? video.videoId}`,
    video.summary3Lines?.length === 3 ? `요약: ${video.summary3Lines.join(" / ")}` : null,
    video.actionIdeas?.length ? `실무 적용: ${video.actionIdeas.join(" · ")}` : null,
    `원본: ${video.url}`
  ].filter(Boolean);

  return Object.freeze({
    ok: true,
    staffId,
    goalIds,
    text: lines.join("\n"),
    source: Object.freeze({ kind: "video", videoId: video.videoId, url: video.url }),
    dispatch: Object.freeze({
      status: "draft",
      note: "초안입니다. 업무지시 전송은 사용자가 지시 창에서 확인 후 실행합니다."
    })
  });
}

/** 목표 연결 — 만다라트 목표 ID 만 받고, 모르는 ID 는 경고로 남깁니다. */
export function linkGoals(video, goalIds, options = {}) {
  const known = options.knownGoalIds instanceof Set
    ? options.knownGoalIds
    : new Set(Array.isArray(options.knownGoalIds) ? options.knownGoalIds : []);
  const accepted = [];
  const rejected = [];
  for (const raw of Array.isArray(goalIds) ? goalIds : []) {
    const id = String(raw ?? "").trim();
    if (!id) continue;
    if (known.size > 0 && !known.has(id)) rejected.push(id);
    else accepted.push(id);
  }
  return Object.freeze({
    video: Object.freeze({ ...video, goalIds: accepted }),
    accepted,
    rejected,
    warnings: rejected.map(id => ({ code: "GOAL_UNKNOWN", goalId: id }))
  });
}

function createdAtOf(raw) {
  return String(raw?.createdAt ?? "");
}

/** 브라우저에서도 쓰는 짧은 해시(FNV-1a) — ID 생성에만 씁니다. */
function shortHash(value) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** canonical URL — 같은 링크의 표기 차이만 정리합니다(쿼리 추적 제거). */
export function canonicalUrl(value) {
  const raw = text(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|si$)/.test(key)) url.searchParams.delete(key);
    }
    const videoId = /youtu\.?be/.test(url.hostname) ? extractYoutubeVideoId(raw) : null;
    if (videoId) return `https://www.youtube.com/watch?v=${videoId}`;
    return `${url.origin}${url.pathname}${url.search}`;
  } catch (error) {
    return null;
  }
}

/**
 * 세컨드 브레인 정규화 — 영상은 꼬미 변환기를 그대로 쓰고, 나머지 종류를 같은 모양으로 맞춥니다.
 * 모양: { id, kind, title, url, summary, insight, tags, goalIds, createdAt, source, status }
 */
export function normalizeArchiveItem(raw) {
  if (!isObject(raw)) return null;
  const kind = Object.values(ARCHIVE_KIND).includes(raw.kind) ? raw.kind : ARCHIVE_KIND.LINK;
  const title = text(raw.title);
  const url = canonicalUrl(raw.url);
  if (!title && !url) return null;
  const id = text(raw.id)
    ?? (url ? `${kind}-${shortHash(url)}` : null)
    ?? (title ? `${kind}-${shortHash(`${title}|${createdAtOf(raw)}`)}` : null);
  if (!id) return null;
  const createdAt = text(raw.createdAt) ?? null;
  return Object.freeze({
    id,
    kind,
    kindLabel: ARCHIVE_KIND_LABEL[kind],
    title: title ?? url,
    url,
    summary: text(raw.summary),
    insight: text(raw.insight),
    tags: Array.isArray(raw.tags) ? raw.tags.map(tag => String(tag).trim()).filter(Boolean) : [],
    goalIds: Array.isArray(raw.goalIds ?? raw.goal_ids) ? (raw.goalIds ?? raw.goal_ids).map(String) : [],
    createdAt,
    source: text(raw.source) ?? "manual",
    status: text(raw.status) ?? "collected"
  });
}

/** 영상·책·뉴스·링크·아이디어 통합 아카이빙. 같은 URL 은 한 번만. */
export function buildArchive({ videos = [], books = [], items = [] } = {}) {
  const errors = [];
  const warnings = [];
  const out = [];
  const seenUrl = new Map();

  const push = (entry, path) => {
    if (!entry) {
      errors.push({ code: SEARCH_ERROR.ARCHIVE_INVALID, path });
      return;
    }
    if (entry.url && seenUrl.has(entry.url)) {
      warnings.push({ code: "ARCHIVE_DUPLICATE", path, detail: seenUrl.get(entry.url) });
      return;
    }
    if (entry.url) seenUrl.set(entry.url, entry.id);
    out.push(entry);
  };

  (Array.isArray(videos) ? videos : []).forEach((video, index) => {
    const base = toSecondBrainItem(video);
    if (!base) {
      errors.push({ code: SEARCH_ERROR.ARCHIVE_INVALID, path: `$.videos[${index}]` });
      return;
    }
    push(normalizeArchiveItem({
      id: base.id,
      kind: ARCHIVE_KIND.VIDEO,
      title: base.title,
      url: base.url,
      summary: base.verifiedSummary?.join(" / ") ?? null,
      insight: base.actionIdeas?.join(" · ") ?? null,
      tags: base.topic ? [base.topic] : [],
      goalIds: video.goalIds ?? [],
      createdAt: base.createdAt,
      source: "education_center",
      status: base.status
    }), `$.videos[${index}]`);
  });

  (Array.isArray(books) ? books : []).forEach((book, index) => {
    push(normalizeArchiveItem({
      id: book.id ? `book-${book.id}` : null,
      kind: ARCHIVE_KIND.BOOK,
      title: book.title,
      url: book.url ?? null,
      summary: book.aiSummary ?? null,
      insight: book.insight ?? book.notes ?? null,
      tags: book.author ? [book.author] : [],
      goalIds: book.goalId ? [book.goalId] : [],
      createdAt: book.finishedAt ?? book.startedAt ?? null,
      source: book.source ?? "manual",
      status: book.status ?? "reading"
    }), `$.books[${index}]`);
  });

  (Array.isArray(items) ? items : []).forEach((item, index) => {
    push(normalizeArchiveItem(item), `$.items[${index}]`);
  });

  const byKind = {};
  for (const kind of Object.values(ARCHIVE_KIND)) byKind[kind] = 0;
  for (const entry of out) byKind[entry.kind] = (byKind[entry.kind] ?? 0) + 1;

  return Object.freeze({
    ok: errors.length === 0,
    errors,
    warnings,
    items: out,
    summary: Object.freeze({ total: out.length, byKind }),
    tags: Object.freeze([...new Set(out.flatMap(entry => entry.tags))].slice(0, 40))
  });
}

/** 아카이브 검색 — 제목·요약·태그 안에서만 찾습니다(전문 검색 엔진 아님). */
export function searchArchive(archive, query, filters = {}) {
  const needle = String(query ?? "").trim().toLowerCase();
  const byKind = filters.kind ?? null;
  return archive.items
    .filter(entry => (byKind ? entry.kind === byKind : true))
    .filter(entry => {
      if (!needle) return true;
      return [entry.title, entry.summary, entry.insight, ...entry.tags]
        .filter(Boolean)
        .some(value => String(value).toLowerCase().includes(needle));
    })
    .map(entry => Object.freeze(entry));
}

/**
 * 교육센터 뷰 — 패널이 쓰는 최종 묶음.
 * context.learningHub 는 기존 AI Learning Hub 연결 상태({pageAvailable, loadRecords})입니다.
 */
export function buildLearningCenterView(dataset = {}, context = {}) {
  const nowIso = context.nowIso ?? new Date().toISOString();
  const search = buildSearchRequest(context.search ?? dataset.search ?? {}, { nowIso });
  const rawVideos = context.videos ?? dataset.videos ?? [];
  // 이미 정규화된 항목(metrics 있음)은 그대로, 원본 행은 꼬미 변환기로 맞춥니다.
  const sourceVideos = rawVideos
    .map(video => (video && video.metrics ? video : normalizeEducationVideo(video ?? {}, {
      topic: search.topic,
      nowIso
    })))
    .filter(Boolean);
  const existingIds = new Set(sourceVideos.map(video => video?.videoId).filter(Boolean));
  const ingested = context.newVideos
    ? ingestVideos(context.newVideos, { existingIds, topic: search.topic, nowIso })
    : Object.freeze({ ok: true, errors: [], warnings: [], items: [], skipped: 0 });
  const videos = [...sourceVideos, ...ingested.items].map(video => {
    const status = videoStatusOf(video, context.overrides?.[video.videoId] ?? {});
    return Object.freeze({
      ...video,
      status,
      statusLabel: VIDEO_STATUS_LABEL[status],
      goalIds: Array.isArray(video.goalIds) ? video.goalIds : []
    });
  });

  const statusCounts = {};
  for (const status of Object.values(VIDEO_STATUS)) statusCounts[status] = 0;
  for (const video of videos) statusCounts[video.status]++;

  const archive = buildArchive({
    videos,
    books: context.books ?? dataset.books ?? [],
    items: context.archiveItems ?? dataset.archiveItems ?? []
  });

  const learningHub = createLearningHubAdapter(context.learningHub ?? {});
  /* 러닝센터 데이터 연결 — 영상 파이프라인(유튜브 API)은 미연동이지만,
     정부 교육혜택·무료·국비 강의는 공식 사이트에서 확인한 값을 카탈로그로 연결합니다. */
  const education = buildEducationCatalog(context.education ?? dataset.education ?? {});
  const educationConnected = education.totals.courses > 0 || education.totals.programs > 0;
  const catalogFilters = context.courseFilters ?? {};
  const visibleCourses = filterCourses(education, catalogFilters);
  const directiveQueue = (context.directiveGoalIds?.length
    ? videos
    : videos.filter(video => video.status === VIDEO_STATUS.APPLIED || video.status === VIDEO_STATUS.COMPLETED))
    .slice(0, 10)
    .map(video => buildDirectiveDraft(video, {
      staffId: context.defaultStaffId ?? "porori",
      goalIds: video.goalIds
    }));

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    delegatedTo: DELEGATED_TO,
    dataIntegration: videos.length > 0 ? (context.connection ?? LINK.MANUAL) : LINK.NOT_CONNECTED,
    search,
    videos: Object.freeze(videos),
    statusCounts: Object.freeze(statusCounts),
    totals: Object.freeze({
      videos: videos.length,
      withVerifiedSummary: videos.filter(video => video.aiSummaryDone).length,
      userLearningDone: videos.filter(video => video.userLearningDone).length,
      applied: videos.filter(video => video.status === VIDEO_STATUS.APPLIED).length,
      duplicatesSkipped: ingested.skipped
    }),
    directiveQueue: Object.freeze(directiveQueue),
    archive,
    education: Object.freeze({
      ...education,
      visibleCourses: Object.freeze(visibleCourses),
      filters: Object.freeze({ ...catalogFilters }),
      integration: educationConnected ? LINK.IMPORTED : LINK.NOT_CONNECTED
    }),
    connections: Object.freeze({
      learningHubPage: learningHub.pageAccess,
      learningHubData: learningHub.dataConnection,
      youtubeSearch: search.execution.status,
      educationCatalog: educationConnected ? LINK.IMPORTED : LINK.NOT_CONNECTED
    }),
    errors: Object.freeze([...ingested.errors]),
    warnings: Object.freeze([...ingested.warnings])
  });
}

/** 공개 투영 — 제목·요약·링크 없이 개수와 상태만. */
export function buildLearningCenterPublicView(view) {
  const connected = view.dataIntegration !== LINK.NOT_CONNECTED;
  const education = view.education ?? null;
  const educationConnected = Boolean(education && education.integration !== LINK.NOT_CONNECTED);
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: view.dataIntegration,
    state: connected || educationConnected ? METRIC_STATE.PARTIAL : METRIC_STATE.NOT_CONNECTED,
    statusCounts: connected
      ? Object.fromEntries(Object.entries(view.statusCounts).map(([key, value]) => [key, value]))
      : null,
    totals: connected
      ? Object.freeze({ videos: view.totals.videos, applied: view.totals.applied })
      : null,
    /* 카탈로그는 제목·기관 없이 개수만 — 개인 학습 기록과 섞이지 않게 합니다. */
    education: educationConnected
      ? Object.freeze({
        verifiedAt: education.verifiedAt,
        courses: education.totals.courses,
        programs: education.totals.programs,
        free: education.totals.free,
        gov: education.totals.gov
      })
      : null,
    valuesExposed: false
  });
}
