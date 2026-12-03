/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | Life House · 인생 비전보드
 * Version: 0.1.0
 *
 * 기존 버킷리스트 40개(B01~B40)와 성취 기록을 한 화면에 시각화합니다.
 * 진행 계산은 `modules/data/mandalart.mjs` 의 `buildLifePlannerView` 결과를
 * 그대로 받아 씁니다(같은 계산을 두 번 하지 않음).
 *
 * - 버킷 상태: 성취(연결 목표가 모두 완료 또는 성취 기록 있음) · 진행 중 · 시작 전
 * - 성취 기록: 날짜·메모·증빙 링크. 증빙이 없으면 `미검증`으로 남깁니다.
 * - 목표 제목은 개인 기록이므로 공개 투영에는 개수만 나갑니다.
 */

import { buildLifePlannerView } from "../data/mandalart.mjs";
import { buildSourceRegistryView, toVisionInput } from "./mandalart-private.mjs";
import {
  LINK,
  METRIC_STATE,
  isFiniteNumber,
  round,
  percent,
  parseDateKey,
  kstDateKey
} from "./constants.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "P1-06";
export const BUCKET_TOTAL = 40;

export const VISION_ERROR = Object.freeze({
  ACHIEVEMENT_INVALID: "ACHIEVEMENT_INVALID",
  ACHIEVEMENT_BUCKET_UNKNOWN: "ACHIEVEMENT_BUCKET_UNKNOWN",
  ACHIEVEMENT_DATE_INVALID: "ACHIEVEMENT_DATE_INVALID"
});

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.trim() !== "";
const text = value => (isText(value) ? String(value).trim() : null);

export function normalizeAchievements(rows, options = {}) {
  const errors = [];
  const items = [];
  const buckets = options.buckets instanceof Set
    ? options.buckets
    : new Set(Array.isArray(options.buckets) ? options.buckets : []);
  if (rows === undefined || rows === null) return { ok: true, errors, items };
  if (!Array.isArray(rows)) {
    errors.push({ code: VISION_ERROR.ACHIEVEMENT_INVALID, path: "$.achievements" });
    return { ok: false, errors, items };
  }
  rows.forEach((row, index) => {
    const path = `$.achievements[${index}]`;
    if (!isObject(row)) {
      errors.push({ code: VISION_ERROR.ACHIEVEMENT_INVALID, path });
      return;
    }
    const bucketId = text(row.bucketId ?? row.bucket_id);
    if (!bucketId) {
      errors.push({ code: VISION_ERROR.ACHIEVEMENT_INVALID, path: `${path}.bucketId` });
      return;
    }
    if (buckets.size > 0 && !buckets.has(bucketId)) {
      errors.push({ code: VISION_ERROR.ACHIEVEMENT_BUCKET_UNKNOWN, path: `${path}.bucketId`, detail: bucketId });
      return;
    }
    const achievedAt = text(row.achievedAt ?? row.achieved_at);
    if (!achievedAt || parseDateKey(achievedAt) === null) {
      errors.push({ code: VISION_ERROR.ACHIEVEMENT_DATE_INVALID, path: `${path}.achievedAt`, detail: achievedAt });
      return;
    }
    const evidence = text(row.evidenceUrl ?? row.evidence_url);
    items.push(Object.freeze({
      id: text(row.id) ?? `A${String(index + 1).padStart(3, "0")}`,
      bucketId,
      achievedAt,
      note: text(row.note),
      evidenceUrl: evidence,
      verified: row.verified === true && Boolean(evidence)
    }));
  });
  return { ok: errors.length === 0, errors, items };
}

/**
 * 버킷 하나의 상태.
 * 연결 목표가 없으면 진행률을 지어내지 않고 `진행률 없음` 입니다.
 */
export function bucketStatus(bucket, linkedGoals, achievements) {
  const achieved = achievements.filter(item => item.bucketId === bucket.id);
  const measured = linkedGoals.filter(goal => isFiniteNumber(goal.progress));
  const progress = measured.length > 0
    ? round(measured.reduce((sum, goal) => sum + goal.progress, 0) / measured.length, 1)
    : null;
  const allComplete = linkedGoals.length > 0
    && linkedGoals.every(goal => goal.status === "achieved" || goal.status === "completed" || goal.progress === 100);
  if (achieved.length > 0 || allComplete) return { status: "achieved", progress: 100 };
  if (progress !== null && progress > 0) return { status: "in_progress", progress };
  if (linkedGoals.length > 0 && progress === null) return { status: "tracking", progress: null };
  return { status: "not_started", progress: null };
}

/** 8칸 × 5줄 보드 — 화면이 그대로 그리는 셀 배열. */
export function toBoardGrid(items, columns = 8) {
  const cells = items.map(item => Object.freeze({
    id: item.id,
    title: item.title,
    status: item.status,
    progress: item.progress,
    level: item.status === "achieved" ? 4
      : item.status === "in_progress" ? 1 + Math.min(3, Math.floor((item.progress ?? 0) / 25))
        : 0
  }));
  const rows = [];
  for (let index = 0; index < cells.length; index += columns) {
    rows.push(Object.freeze(cells.slice(index, index + columns)));
  }
  return Object.freeze(rows);
}

/**
 * 비전보드 뷰.
 *
 * 입력 우선순위
 *  1. `context.visionInput`   — `/private/mandalart` 원본을 `toVisionInput` 으로 옮긴 값
 *  2. `context.mandalartPayload` — 검사를 통과한 원본 JSON(이 모듈이 옮김)
 *  3. `context.plannerView`  — `buildLifePlannerView` 결과
 *  4. `dataset`              — mandalart dataset(goals/areas/buckets)
 *
 * 진행률은 어느 경로든 **이미 계산된 값**만 씁니다. 여기서 다시 계산하지 않습니다.
 */
export function buildVisionView(dataset = {}, context = {}) {
  const now = isFiniteNumber(context.now) ? context.now : Date.now();
  const fromPrivate = context.visionInput
    ?? (context.mandalartPayload ? toVisionInput(context.mandalartPayload) : null);
  const planner = !fromPrivate
    ? (context.plannerView
      ?? (dataset && Array.isArray(dataset.goals) ? buildLifePlannerView(dataset, { now }) : null))
    : null;

  const bucketRows = fromPrivate
    ? fromPrivate.buckets
    : (planner?.buckets ?? dataset?.buckets ?? []).map(bucket => ({
      id: bucket.id,
      title: bucket.title ?? null,
      goal_ids: bucket.goal_ids ?? bucket.goalIds ?? []
    }));
  const goalRows = fromPrivate
    ? fromPrivate.goals
    : (planner?.goals ?? dataset?.goals ?? []).map(goal => ({
      id: goal.id,
      title: goal.title ?? null,
      status: goal.status ?? null,
      progress: isFiniteNumber(goal.progress) ? goal.progress : null,
      method: goal.method ?? null,
      area: goal.area ?? null,
      slot: goal.slot ?? null,
      owner: goal.owner ?? null,
      due: goal.due ?? null
    }));
  const linked = new Map(goalRows.map(goal => [goal.id, goal]));
  const known = new Set(bucketRows.map(bucket => bucket.id));
  const achievements = normalizeAchievements(context.achievements ?? dataset?.achievements ?? [], { buckets: known });

  const items = bucketRows.map(bucket => {
    const goalIds = (bucket.goalIds ?? bucket.goal_ids ?? []).map(String);
    const linkedGoals = goalIds.map(id => linked.get(id)).filter(Boolean).map(goal => ({
      id: goal.id,
      title: goal.title ?? null,
      status: goal.status ?? null,
      progress: isFiniteNumber(goal.progress) ? goal.progress : null,
      owner: goal.owner ?? null,
      due: goal.due ?? null,
      isStretch: goal.method === "stretch"
    }));
    const bucketAchievements = achievements.items
      .filter(item => item.bucketId === bucket.id)
      .sort((a, b) => b.achievedAt.localeCompare(a.achievedAt));
    const state = bucketStatus({ ...bucket, id: bucket.id }, linkedGoals, achievements.items);
    return Object.freeze({
      id: bucket.id,
      title: bucket.title ?? null,
      goalIds,
      linkedGoals: Object.freeze(linkedGoals),
      status: state.status,
      progress: state.progress,
      achievements: Object.freeze(bucketAchievements),
      lastAchievedAt: bucketAchievements[0]?.achievedAt ?? null
    });
  });

  const achieved = items.filter(item => item.status === "achieved");
  const inProgress = items.filter(item => item.status === "in_progress");
  const tracking = items.filter(item => item.status === "tracking");
  const untouched = items.filter(item => item.status === "not_started");
  const connected = bucketRows.length > 0;

  // 측정률 — 도전(stretch) 목표는 종합 달성률에서 빠지므로 따로 셉니다.
  const measurable = goalRows.filter(goal => goal.method !== "stretch");
  const measured = measurable.filter(goal => isFiniteNumber(goal.progress));
  const approval = fromPrivate?.approval ?? context.approval ?? null;
  const sourceRegistry = buildSourceRegistryView(context.sources ?? dataset?.sources ?? {});

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: connected ? (context.connection ?? LINK.READ_ONLY) : LINK.NOT_CONNECTED,
    dataSource: fromPrivate ? "private_mandalart" : (planner ? "mandalart_dataset" : null),
    year: fromPrivate?.year ?? planner?.year ?? dataset?.year ?? null,
    version: fromPrivate?.version ?? null,
    approval,
    approvalPending: approval === "pending",
    bucketTotal: BUCKET_TOTAL,
    bucketsPresent: bucketRows.length,
    missingBuckets: Math.max(0, BUCKET_TOTAL - bucketRows.length),
    items: Object.freeze(items),
    images: Object.freeze({ ...(context.images ?? {}) }),
    grid: toBoardGrid(items),
    goals: Object.freeze(goalRows),
    stats: Object.freeze({
      total: items.length,
      achieved: achieved.length,
      inProgress: inProgress.length,
      tracking: tracking.length,
      untouched: untouched.length,
      completion: connected ? percent(achieved.length, BUCKET_TOTAL) : null,
      achievements: achievements.items.length,
      unverifiedAchievements: achievements.items.filter(item => !item.verified).length,
      goalCount: goalRows.length,
      measuredGoals: measured.length,
      measurableGoals: measurable.length,
      measurementRate: percent(measured.length, measurable.length)
    }),
    sourceRegistry,
    timeline: Object.freeze([...achievements.items]
      .sort((a, b) => b.achievedAt.localeCompare(a.achievedAt))
      .map(item => Object.freeze({
        ...item,
        bucketTitle: items.find(bucket => bucket.id === item.bucketId)?.title ?? null
      }))),
    errors: achievements.errors,
    today: kstDateKey(now)
  });
}

/** 공개 투영 — 제목·성취 메모 없이 개수만. */
export function buildVisionPublicView(view) {
  const connected = view.dataIntegration !== LINK.NOT_CONNECTED;
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: view.dataIntegration,
    state: connected ? METRIC_STATE.PARTIAL : METRIC_STATE.NOT_CONNECTED,
    counts: connected
      ? Object.freeze({
        total: view.stats.total,
        achieved: view.stats.achieved,
        inProgress: view.stats.inProgress
      })
      : null,
    valuesExposed: false
  });
}
