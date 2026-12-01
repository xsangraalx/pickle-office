/**
 * Pickle AI Village
 * DATA-08 | Learning center data layer
 * Version: 0.1.0
 * Dependencies: DATA-06 (mandalart.mjs), DATA-07 (kpi.mjs)
 *
 * AI classroom, practice room, reading lounge, knowledge archive, applied
 * research room and growth records — as data, not as screens.
 *
 * - The 3D learning center belongs to 포로리; this module never touches it.
 * - No private reading list, note, goal text or evidence is embedded here.
 * - Millie's Library has no official API: manual / screenshot import only,
 *   and the status stays NOT_CONNECTED until a real connection exists.
 * - AI-generated material never counts as the user's own learning.
 */

import {
  SCHEMA_VERSION as MANDALART_SCHEMA_VERSION,
  VERIFICATION_STATUS,
  buildIndexes,
  buildLifePlannerView
} from "./mandalart.mjs";
import {
  SCHEMA_VERSION as KPI_SCHEMA_VERSION,
  buildKpiReport
} from "./kpi.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "DATA-08";
export const DEPENDENCIES = Object.freeze({
  mandalart: MANDALART_SCHEMA_VERSION,
  kpi: KPI_SCHEMA_VERSION
});

export const LEARNING_TYPE = Object.freeze({
  COURSE: "course",
  READING: "reading",
  PRACTICE: "practice",
  STUDY: "study",
  VIDEO: "video",
  WORKSHOP: "workshop",
  OTHER: "other"
});

export const LEARNING_STATUS = Object.freeze({
  PLANNED: "planned",
  IN_PROGRESS: "in_progress",
  COMPLETED: "completed",
  DROPPED: "dropped"
});

export const BOOK_STATUS = Object.freeze({
  TO_READ: "to_read",
  READING: "reading",
  FINISHED: "finished",
  PAUSED: "paused"
});

export const LEARNING_SOURCE = Object.freeze({
  MANUAL: "manual",
  LEARNING_HUB: "learning_hub",
  MILLIE: "millie",
  SCREENSHOT: "screenshot",
  AI: "ai"
});

export const ACTOR = Object.freeze({
  USER: "user",
  AI: "ai"
});

/**
 * Four activities are counted separately and never merged:
 * recommendation, AI summary, the user's own study, and work application.
 */
export const ACTIVITY = Object.freeze({
  AI_RECOMMENDATION: "ai_recommendation",
  AI_SUMMARY: "ai_summary",
  USER_STUDY: "user_study",
  WORK_APPLICATION: "work_application"
});

export const CONNECTION = Object.freeze({
  NOT_CONNECTED: "NOT_CONNECTED",
  MANUAL: "manual",
  READ_ONLY: "read_only",
  CONNECTED: "connected"
});

export const LEARNING_ERROR = Object.freeze({
  SESSION_INVALID: "SESSION_INVALID",
  SESSION_ID_DUPLICATE: "SESSION_ID_DUPLICATE",
  SESSION_TYPE_INVALID: "SESSION_TYPE_INVALID",
  SESSION_STATUS_INVALID: "SESSION_STATUS_INVALID",
  SESSION_SOURCE_INVALID: "SESSION_SOURCE_INVALID",
  SESSION_ACTOR_INVALID: "SESSION_ACTOR_INVALID",
  SESSION_TIME_INVALID: "SESSION_TIME_INVALID",
  SESSION_DURATION_INVALID: "SESSION_DURATION_INVALID",
  SESSION_GOAL_UNKNOWN: "SESSION_GOAL_UNKNOWN",
  BOOK_INVALID: "BOOK_INVALID",
  BOOK_ID_DUPLICATE: "BOOK_ID_DUPLICATE",
  BOOK_STATUS_INVALID: "BOOK_STATUS_INVALID",
  BOOK_DATE_INVALID: "BOOK_DATE_INVALID",
  BOOK_MINUTES_INVALID: "BOOK_MINUTES_INVALID",
  MILLIE_UNAVAILABLE: "MILLIE_UNAVAILABLE"
});

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.trim() !== "";
const isFiniteNumber = value =>
  typeof value === "number" && Number.isFinite(value);
const copy = value => JSON.parse(JSON.stringify(value));

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze(value[key]);
    }
  }
  return value;
}

/** "제목 | 저자" 정규화 키: 표기 차이만 다른 같은 책을 묶는다. */
export function bookKey(book) {
  const normalize = value => String(value ?? "")
    .toLowerCase()
    .replace(/[(){}\[\]<>「」『』]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const title = normalize(book?.title);
  const author = normalize(book?.author);
  if (!title) {
    return null;
  }
  return `${title}|${author}`;
}

/**
 * Reading de-duplication key.
 * The same book may be read again: a re-read has its own dates, so the key
 * includes the reading period. Only an identical imported record collapses.
 */
export function readingRecordKey(book) {
  const identity = bookKey(book);
  if (!identity) {
    return null;
  }
  const cycle = [
    String(book?.started_at ?? "").trim(),
    String(book?.finished_at ?? "").trim()
  ].join("→");
  return `${identity}#${cycle}`;
}

/** Minutes that belong to the user's own verified study only. */
export function userStudyMinutes(sessions) {
  return sessions
    .filter(session => session.actor === ACTOR.USER)
    .filter(session => session.verification === VERIFICATION_STATUS.VERIFIED)
    .filter(session => session.status === LEARNING_STATUS.COMPLETED)
    .reduce((total, session) => total + session.minutes, 0);
}

/* ---------------------------------------------------------------------------
 * Learning sessions
 * ------------------------------------------------------------------------- */

/**
 * Normalize learning sessions (AI classroom, practice room, archive, applied
 * research). Returns { ok, errors, warnings, items } and never throws.
 */
export function normalizeSessions(sessions, options = {}) {
  const errors = [];
  const warnings = [];
  const items = [];
  const push = (code, path, detail = null) => errors.push({ code, path, detail });
  const goalIds = options.goalIds instanceof Set
    ? options.goalIds
    : new Set((options.dataset?.goals ?? []).map(goal => goal.id));
  const seen = new Set();

  if (sessions === undefined || sessions === null) {
    return { ok: true, errors, warnings, items };
  }
  if (!Array.isArray(sessions)) {
    push(LEARNING_ERROR.SESSION_INVALID, "$.sessions");
    return { ok: false, errors, warnings, items };
  }

  sessions.forEach((session, index) => {
    const path = `$.sessions[${index}]`;
    if (!isObject(session)) {
      push(LEARNING_ERROR.SESSION_INVALID, path);
      return;
    }
    const id = String(session.id ?? "").trim();
    if (!id) {
      push(LEARNING_ERROR.SESSION_INVALID, `${path}.id`);
    } else if (seen.has(id)) {
      push(LEARNING_ERROR.SESSION_ID_DUPLICATE, `${path}.id`, id);
    } else {
      seen.add(id);
    }
    if (!isText(session.topic)) {
      push(LEARNING_ERROR.SESSION_INVALID, `${path}.topic`);
    }
    if (!Object.values(LEARNING_TYPE).includes(session.type)) {
      push(LEARNING_ERROR.SESSION_TYPE_INVALID, `${path}.type`, session.type ?? null);
    }
    if (!Object.values(LEARNING_STATUS).includes(session.status)) {
      push(LEARNING_ERROR.SESSION_STATUS_INVALID, `${path}.status`, session.status ?? null);
    }
    if (!Object.values(LEARNING_SOURCE).includes(session.source)) {
      push(LEARNING_ERROR.SESSION_SOURCE_INVALID, `${path}.source`, session.source ?? null);
    }
    if (!Object.values(ACTOR).includes(session.actor)) {
      push(LEARNING_ERROR.SESSION_ACTOR_INVALID, `${path}.actor`, session.actor ?? null);
    }
    const startedAt = String(session.started_at ?? "");
    if (!isText(startedAt) || !Number.isFinite(Date.parse(startedAt))) {
      push(LEARNING_ERROR.SESSION_TIME_INVALID, `${path}.started_at`, startedAt || null);
    }
    if (!isFiniteNumber(session.minutes) || session.minutes < 0) {
      push(LEARNING_ERROR.SESSION_DURATION_INVALID, `${path}.minutes`, session.minutes ?? null);
    }
    const goalId = session.goal_id === undefined || session.goal_id === null
      ? null
      : String(session.goal_id);
    if (goalId !== null && !goalIds.has(goalId)) {
      push(LEARNING_ERROR.SESSION_GOAL_UNKNOWN, `${path}.goal_id`, goalId);
    }
    const verification = session.verification_status ?? VERIFICATION_STATUS.UNVERIFIED;
    if (!Object.values(VERIFICATION_STATUS).includes(verification)) {
      push(LEARNING_ERROR.SESSION_INVALID, `${path}.verification_status`, verification);
    }
    if (session.actor === ACTOR.AI && goalId !== null) {
      warnings.push({
        code: "AI_SESSION_LINKED_TO_GOAL",
        path: `${path}.goal_id`,
        detail: "AI 생성·요약 기록은 사용자 학습 달성으로 집계되지 않습니다."
      });
    }
    items.push({
      id: id || null,
      type: session.type,
      topic: String(session.topic ?? ""),
      startedAt: isText(startedAt) ? startedAt : null,
      minutes: isFiniteNumber(session.minutes) ? session.minutes : 0,
      status: session.status,
      source: session.source,
      actor: session.actor,
      verification,
      evidenceId: isText(session.evidence_id) ? String(session.evidence_id) : null,
      goalId,
      appliedToWork: session.applied_to_work === true,
      activity: activityOfSession(session)
    });
  });

  return { ok: errors.length === 0, errors, warnings, items };
}

export function activityOfSession(session) {
  if (session.actor === ACTOR.AI) {
    return session.source === LEARNING_SOURCE.AI
      ? ACTIVITY.AI_SUMMARY
      : ACTIVITY.AI_RECOMMENDATION;
  }
  return session.applied_to_work === true
    ? ACTIVITY.WORK_APPLICATION
    : ACTIVITY.USER_STUDY;
}

/* ---------------------------------------------------------------------------
 * Reading
 * ------------------------------------------------------------------------- */

/**
 * Normalize reading records. The same book is de-duplicated by book identity,
 * so a re-imported screenshot does not create a second copy.
 */
export function normalizeBooks(books, options = {}) {
  const errors = [];
  const warnings = [];
  const items = [];
  const push = (code, path, detail = null) => errors.push({ code, path, detail });
  const seenIds = new Set();
  const seenKeys = new Map();
  const identityReadings = new Map();

  if (books === undefined || books === null) {
    return { ok: true, errors, warnings, items };
  }
  if (!Array.isArray(books)) {
    push(LEARNING_ERROR.BOOK_INVALID, "$.books");
    return { ok: false, errors, warnings, items };
  }

  books.forEach((book, index) => {
    const path = `$.books[${index}]`;
    if (!isObject(book)) {
      push(LEARNING_ERROR.BOOK_INVALID, path);
      return;
    }
    const id = String(book.id ?? "").trim();
    if (!id) {
      push(LEARNING_ERROR.BOOK_INVALID, `${path}.id`);
    } else if (seenIds.has(id)) {
      push(LEARNING_ERROR.BOOK_ID_DUPLICATE, `${path}.id`, id);
    } else {
      seenIds.add(id);
    }
    if (!isText(book.title)) {
      push(LEARNING_ERROR.BOOK_INVALID, `${path}.title`);
    }
    if (!Object.values(BOOK_STATUS).includes(book.status)) {
      push(LEARNING_ERROR.BOOK_STATUS_INVALID, `${path}.status`, book.status ?? null);
    }
    const startedAt = isText(book.started_at) ? book.started_at : null;
    const finishedAt = isText(book.finished_at) ? book.finished_at : null;
    for (const value of [startedAt, finishedAt]) {
      if (value !== null && !Number.isFinite(Date.parse(value))) {
        push(LEARNING_ERROR.BOOK_DATE_INVALID, path, value);
      }
    }
    if (startedAt && finishedAt && Date.parse(finishedAt) < Date.parse(startedAt)) {
      push(LEARNING_ERROR.BOOK_DATE_INVALID, `${path}.finished_at`, finishedAt);
    }
    if (finishedAt && book.status !== BOOK_STATUS.FINISHED) {
      warnings.push({ code: "BOOK_FINISHED_WITHOUT_STATUS", path: `${path}.status` });
    }
    if (!isFiniteNumber(book.minutes) || book.minutes < 0) {
      push(LEARNING_ERROR.BOOK_MINUTES_INVALID, `${path}.minutes`, book.minutes ?? null);
    }
    const identity = bookKey(book);
    const key = readingRecordKey(book);
    const duplicate = key ? seenKeys.get(key) : null;
    if (duplicate) {
      warnings.push({
        code: "BOOK_DUPLICATE",
        path,
        detail: `같은 독서 기록으로 판단되어 기존 기록을 유지합니다: ${duplicate.id}`
      });
      return;
    }
    if (key) {
      seenKeys.set(key, { id });
    }
    const readingNumber = identity
      ? (identityReadings.get(identity) ?? 0) + 1
      : 1;
    if (identity) {
      identityReadings.set(identity, readingNumber);
    }
    items.push({
      id: id || null,
      bookKey: identity,
      readingKey: key,
      readingNumber,
      title: String(book.title ?? ""),
      author: isText(book.author) ? String(book.author) : null,
      status: book.status,
      startedAt,
      finishedAt,
      minutes: isFiniteNumber(book.minutes) ? book.minutes : 0,
      notes: isText(book.notes) ? String(book.notes) : null,
      insight: isText(book.insight) ? String(book.insight) : null,
      aiSummary: isText(book.ai_summary) ? String(book.ai_summary) : null,
      source: isText(book.source) ? String(book.source) : LEARNING_SOURCE.MANUAL,
      goalId: isText(book.goal_id) ? String(book.goal_id) : null,
      verification: Object.values(VERIFICATION_STATUS).includes(book.verification_status)
        ? book.verification_status
        : VERIFICATION_STATUS.UNVERIFIED
    });
  });

  return { ok: errors.length === 0, errors, warnings, items };
}

export function summarizeBooks(items) {
  const byStatus = {};
  for (const status of Object.values(BOOK_STATUS)) {
    byStatus[status] = 0;
  }
  for (const book of items) {
    byStatus[book.status]++;
  }
  return {
    total: items.length,
    distinctBooks: new Set(items.map(book => book.bookKey).filter(Boolean)).size,
    rereads: items.filter(book => book.readingNumber > 1).length,
    byStatus,
    minutes: items.reduce((total, book) => total + book.minutes, 0),
    finished: items.filter(book => book.status === BOOK_STATUS.FINISHED).length,
    withNotes: items.filter(book => book.notes || book.insight).length,
    aiSummaries: items.filter(book => book.aiSummary).length
  };
}

/* ---------------------------------------------------------------------------
 * Millie's Library (no official API)
 * ------------------------------------------------------------------------- */

/**
 * Millie adapter: accepts manual entries or screenshot-extracted rows, maps them
 * to reading records. It never logs in, never stores credentials and never calls
 * a paid API. Without a real connector the status stays NOT_CONNECTED.
 */
export function createMillieAdapter(options = {}) {
  const connector = typeof options.connector === "function" ? options.connector : null;
  const status = connector
    ? (options.status ?? CONNECTION.READ_ONLY)
    : CONNECTION.NOT_CONNECTED;

  function normalizeImport(payload = {}) {
    const mode = payload.mode;
    if (!["manual", "screenshot"].includes(mode)) {
      const error = new Error(LEARNING_ERROR.MILLIE_UNAVAILABLE);
      error.code = LEARNING_ERROR.MILLIE_UNAVAILABLE;
      throw error;
    }
    const rows = Array.isArray(payload.records) ? payload.records : [];
    const books = rows.map((row, index) => ({
      id: row.id ?? `MILLIE-${index + 1}`,
      title: row.title,
      author: row.author,
      status: row.status ?? (row.finished_at ? BOOK_STATUS.FINISHED : BOOK_STATUS.READING),
      started_at: row.started_at,
      finished_at: row.finished_at,
      minutes: isFiniteNumber(row.minutes) ? row.minutes : 0,
      notes: row.notes,
      insight: row.insight,
      source: mode === "screenshot" ? LEARNING_SOURCE.SCREENSHOT : LEARNING_SOURCE.MILLIE,
      verification_status: VERIFICATION_STATUS.UNVERIFIED
    }));
    return {
      status,
      mode,
      accepted: books.length,
      books,
      note: "스크린샷 추출값은 사용자 확인 전까지 미검증으로 둡니다."
    };
  }

  async function fetchRemote() {
    if (!connector) {
      return { status: CONNECTION.NOT_CONNECTED, records: [] };
    }
    const records = await connector();
    return { status, records: Array.isArray(records) ? records : [] };
  }

  return Object.freeze({
    id: "millie",
    status,
    normalizeImport,
    fetchRemote,
    capabilities: Object.freeze({
      officialApi: false,
      loginAutomation: false,
      credentialStorage: false,
      paidApi: false,
      manualInput: true,
      screenshotImport: true
    })
  });
}

/* ---------------------------------------------------------------------------
 * AI Learning Hub (read only)
 * ------------------------------------------------------------------------- */

/**
 * Read-only adapter for the existing AI Learning Hub page.
 * Page availability and data connection are reported separately: a page that
 * opens does not mean its records are connected.
 */
export function createLearningHubAdapter(options = {}) {
  const pageAvailable = options.pageAvailable === true;
  const loader = typeof options.loadRecords === "function" ? options.loadRecords : null;
  const records = Array.isArray(options.records) ? options.records : null;
  const dataConnected = Boolean(loader || records) && pageAvailable;

  return Object.freeze({
    id: "ai_learning_hub",
    pageAccess: pageAvailable ? "available" : "unverified",
    dataConnection: dataConnected ? CONNECTION.READ_ONLY : CONNECTION.NOT_CONNECTED,
    accessMode: "read_only",
    async load() {
      if (!dataConnected) {
        return { status: CONNECTION.NOT_CONNECTED, records: [] };
      }
      const loaded = loader ? await loader() : records;
      return { status: CONNECTION.READ_ONLY, records: Array.isArray(loaded) ? loaded : [] };
    }
  });
}

/* ---------------------------------------------------------------------------
 * Learning view
 * ------------------------------------------------------------------------- */

/**
 * Combine sessions, reading records and goal links.
 * Goal progress itself comes from DATA-06 / DATA-07 so the calculation exists
 * in one place.
 */
export function buildLearningView(dataset, context = {}) {
  const now = isFiniteNumber(context.now) ? context.now : Date.now();
  const year = Number.isInteger(context.year) ? context.year : dataset.year;
  const goalIds = new Set((dataset.goals ?? []).map(goal => goal.id));
  const sessions = normalizeSessions(context.sessions ?? [], { goalIds });
  const books = normalizeBooks(context.books ?? [], { goalIds });
  const kpi = buildKpiReport(dataset, { ...context, now, year });
  const planProgress = buildLifePlannerView(dataset, { ...context, now, year });
  const progressByGoal = new Map(
    planProgress.goals.map(goal => [goal.id, goal])
  );

  const byType = {};
  for (const type of Object.values(LEARNING_TYPE)) {
    byType[type] = 0;
  }
  const bySource = {};
  for (const source of Object.values(LEARNING_SOURCE)) {
    bySource[source] = 0;
  }
  for (const session of sessions.items) {
    byType[session.type] = (byType[session.type] ?? 0) + 1;
    bySource[session.source] = (bySource[session.source] ?? 0) + 1;
  }

  const activity = {
    aiRecommendations: sessions.items.filter(
      session => session.activity === ACTIVITY.AI_RECOMMENDATION
    ).length,
    aiSummaries: sessions.items.filter(
      session => session.activity === ACTIVITY.AI_SUMMARY
    ).length,
    userStudySessions: sessions.items.filter(
      session => session.activity === ACTIVITY.USER_STUDY
    ).length,
    workApplications: sessions.items.filter(
      session => session.activity === ACTIVITY.WORK_APPLICATION
    ).length
  };

  const reading = summarizeBooks(books.items);

  const linkedGoals = [...new Set([
    ...sessions.items.map(session => session.goalId),
    ...books.items.map(book => book.goalId)
  ].filter(Boolean))].map(goalId => {
    const goal = progressByGoal.get(goalId) ?? null;
    return {
      goalId,
      title: goal?.title ?? null,
      progress: goal?.progress ?? null,
      status: goal?.status ?? null,
      sessions: sessions.items.filter(session => session.goalId === goalId).length,
      books: books.items.filter(book => book.goalId === goalId).length
    };
  });

  const learningSources = (dataset.goals ?? [])
    .filter(goal => goal.source === "learning")
    .map(goal => goal.id);

  return {
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    year,
    dataIntegration: kpi.dataIntegration,
    totals: {
      sessions: sessions.items.length,
      completed: sessions.items.filter(
        session => session.status === LEARNING_STATUS.COMPLETED
      ).length,
      minutes: sessions.items.reduce((total, session) => total + session.minutes, 0),
      userVerifiedMinutes: userStudyMinutes(sessions.items),
      verifiedSessions: sessions.items.filter(
        session => session.verification === VERIFICATION_STATUS.VERIFIED
      ).length
    },
    activity,
    byType,
    bySource,
    reading,
    linkedGoals,
    learningGoalIds: learningSources,
    connections: {
      millie: context.millie?.status ?? CONNECTION.NOT_CONNECTED,
      learningHubPage: context.learningHub?.pageAccess ?? "unverified",
      learningHubData: context.learningHub?.dataConnection ?? CONNECTION.NOT_CONNECTED
    },
    issues: {
      sessions: sessions.errors,
      books: books.errors,
      warnings: [...sessions.warnings, ...books.warnings]
    },
    kpiRates: kpi.rates
  };
}

/** Public projection: structure and connection only, never minutes or notes. */
export function buildLearningPublicView(view, options = {}) {
  const exposeProgress = options.exposeProgress === true;
  return {
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    year: view.year,
    dataIntegration: view.dataIntegration,
    progressExposed: exposeProgress,
    totals: {
      sessions: view.totals.sessions,
      completed: view.totals.completed,
      verifiedSessions: view.totals.verifiedSessions,
      minutes: exposeProgress ? view.totals.minutes : null
    },
    activity: {
      aiRecommendations: view.activity.aiRecommendations,
      aiSummaries: view.activity.aiSummaries,
      userStudySessions: view.activity.userStudySessions,
      workApplications: view.activity.workApplications
    },
    reading: {
      total: view.reading.total,
      finished: view.reading.finished,
      byStatus: view.reading.byStatus,
      minutes: exposeProgress ? view.reading.minutes : null
    },
    connections: { ...view.connections }
  };
}

/** True when AI material alone is being used to claim a learning goal. */
export function buildLearningAlerts(view) {
  const alerts = [];
  if (view.activity.aiSummaries > 0 && view.totals.userVerifiedMinutes === 0) {
    alerts.push({ code: "AI_ONLY_NO_USER_STUDY" });
  }
  if (view.connections.millie === CONNECTION.NOT_CONNECTED) {
    alerts.push({ code: "MILLIE_NOT_CONNECTED" });
  }
  if (view.connections.learningHubData === CONNECTION.NOT_CONNECTED) {
    alerts.push({ code: "LEARNING_HUB_DATA_NOT_CONNECTED" });
  }
  if (view.connections.learningHubPage === "available" &&
    view.connections.learningHubData === CONNECTION.NOT_CONNECTED) {
    alerts.push({ code: "PAGE_OPEN_WITHOUT_DATA" });
  }
  return alerts;
}
