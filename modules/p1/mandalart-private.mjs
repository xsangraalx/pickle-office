/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 비공개 만다라트 원본 연결
 * Version: 0.1.0
 *
 * `2027 만다라트 v3.0` 확정 JSON(8영역 · 64목표 · 40버킷 · 비교 이력)을
 * **런타임에 `/private/mandalart` 에서만** 읽습니다.
 *
 * 지키는 것
 *  - 이 저장소(공개 GitHub)와 정적 번들에 원본 JSON·목표 제목·버킷 원문을 넣지 않습니다.
 *    이 파일에는 스키마와 검사 규칙만 있고, 데이터는 한 줄도 없습니다.
 *  - 원본 필드(ID·연결 관계·KPI·기한·담당자)를 바꾸지 않습니다. 읽어서 보여 주기만 합니다.
 *  - 달성률은 **이미 계산된 `progress` 값을 그대로** 씁니다. 자연어 `formula` 를
 *    코드로 해석하지 않습니다(명세 5장: 수식은 실행 코드가 아님).
 *  - `approval` 이 `pending` 이면 화면·배포에 "승인 전" 을 남깁니다.
 */

import { LINK, isFiniteNumber } from "./constants.mjs";
import { checkStoragePath, PRIVATE_DOMAIN } from "./privacy.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "P1-06A";

/** 유일한 원본 위치 — 공개 경로가 아닙니다. */
export const PRIVATE_MANDALART_PATH = "/private/mandalart";

export const EXPECTED = Object.freeze({
  areas: 8,
  goals: 64,
  buckets: 40,
  slotsPerArea: 8,
  auditRecords: 128
});

export const MANDALART_ERROR = Object.freeze({
  PAYLOAD_MISSING: "PAYLOAD_MISSING",
  AREA_COUNT: "AREA_COUNT_MISMATCH",
  GOAL_COUNT: "GOAL_COUNT_MISMATCH",
  BUCKET_COUNT: "BUCKET_COUNT_MISMATCH",
  GOAL_ID_DUPLICATE: "GOAL_ID_DUPLICATE",
  BUCKET_ID_DUPLICATE: "BUCKET_ID_DUPLICATE",
  SLOT_DUPLICATE: "SLOT_DUPLICATE",
  LINK_MISMATCH: "LINK_MISMATCH",
  LINK_UNKNOWN: "LINK_UNKNOWN",
  AUDIT_COUNT: "AUDIT_COUNT_MISMATCH",
  APPROVAL_PENDING: "APPROVAL_PENDING"
});

/** 출처 상태 → 화면 표기. `candidate_verified` 는 연동 완료가 아닙니다. */
export const SOURCE_STATUS_LABEL = Object.freeze({
  needs_binding: "미연동",
  candidate_verified: "후보 확인",
  manual: "수동 입력",
  connected: "연결됨",
  error: "오류"
});

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const asArray = value => (Array.isArray(value) ? value : []);

/**
 * 비공개 원본 어댑터.
 * `read(path)` 는 인증된 런타임(예: `/private` 규칙을 통과한 RTDB 읽기)이 넘깁니다.
 * 리더가 없으면 `미연동` 이고, 어떤 값도 만들어 내지 않습니다.
 */
export function createPrivateMandalartSource(options = {}) {
  const reader = typeof options.read === "function" ? options.read : null;
  const path = options.path ?? PRIVATE_MANDALART_PATH;
  const storage = checkStoragePath(path, PRIVATE_DOMAIN.PERSONAL);

  return Object.freeze({
    id: "private_mandalart",
    path,
    status: reader && storage.ok ? LINK.READ_ONLY : LINK.NOT_CONNECTED,
    label: reader && storage.ok ? "읽기 전용" : "미연동",
    storageCheck: storage.code,
    async load() {
      if (!reader || !storage.ok) {
        return Object.freeze({
          status: LINK.NOT_CONNECTED,
          label: "미연동",
          payload: null,
          validation: null,
          reason: storage.ok ? "비공개 저장소 리더가 연결되지 않았습니다." : "저장 경로가 /private 밖입니다."
        });
      }
      const payload = await reader(path);
      const validation = validateMandalartPayload(payload);
      return Object.freeze({
        status: validation.ok ? LINK.READ_ONLY : LINK.NOT_CONNECTED,
        label: validation.ok ? "읽기 전용" : "확인 필요",
        payload: validation.ok ? payload : null,
        validation,
        reason: validation.ok ? null : "원본 구조 검사에 실패했습니다."
      });
    }
  });
}

/**
 * 원본 구조 검사 — 개수·ID·연결 관계. **값은 바꾸지 않습니다.**
 * 실패해도 던지지 않고 문제 목록을 돌려줍니다(화면이 이유를 보여 줄 수 있게).
 */
export function validateMandalartPayload(payload) {
  const issues = [];
  const push = (code, path, detail = null) => issues.push({ code, path, detail });
  if (!isObject(payload)) {
    push(MANDALART_ERROR.PAYLOAD_MISSING, "$");
    return Object.freeze({
      ok: false,
      issues: Object.freeze(issues),
      counts: { areas: 0, goals: 0, buckets: 0, audit: 0 },
      approval: null,
      version: null,
      year: null
    });
  }

  const areas = asArray(payload.areas);
  const goals = asArray(payload.goals);
  const buckets = asArray(payload.buckets);
  const audit = [...asArray(payload.old_audit), ...asArray(payload.new_audit)];

  if (areas.length !== EXPECTED.areas) push(MANDALART_ERROR.AREA_COUNT, "$.areas", areas.length);
  if (goals.length !== EXPECTED.goals) push(MANDALART_ERROR.GOAL_COUNT, "$.goals", goals.length);
  if (buckets.length !== EXPECTED.buckets) push(MANDALART_ERROR.BUCKET_COUNT, "$.buckets", buckets.length);
  if (audit.length !== 0 && audit.length !== EXPECTED.auditRecords) {
    push(MANDALART_ERROR.AUDIT_COUNT, "$.old_audit+new_audit", audit.length);
  }

  const goalIds = new Set();
  const bucketIds = new Set();
  const slots = new Set();
  for (const [index, goal] of goals.entries()) {
    const path = `$.goals[${index}]`;
    const id = String(goal?.id ?? "").trim();
    if (!id) push(MANDALART_ERROR.PAYLOAD_MISSING, `${path}.id`);
    else if (goalIds.has(id)) push(MANDALART_ERROR.GOAL_ID_DUPLICATE, `${path}.id`, id);
    else goalIds.add(id);
    const slotKey = `${goal?.area}:${goal?.slot}`;
    if (slots.has(slotKey)) push(MANDALART_ERROR.SLOT_DUPLICATE, `${path}.slot`, slotKey);
    else slots.add(slotKey);
    if (!isFiniteNumber(goal?.area) || goal.area < 1 || goal.area > EXPECTED.areas) {
      push(MANDALART_ERROR.PAYLOAD_MISSING, `${path}.area`, goal?.area ?? null);
    }
    if (!isFiniteNumber(goal?.slot) || goal.slot < 1 || goal.slot > EXPECTED.slotsPerArea) {
      push(MANDALART_ERROR.PAYLOAD_MISSING, `${path}.slot`, goal?.slot ?? null);
    }
  }
  for (const [index, bucket] of buckets.entries()) {
    const path = `$.buckets[${index}]`;
    const id = String(bucket?.id ?? "").trim();
    if (!id) push(MANDALART_ERROR.PAYLOAD_MISSING, `${path}.id`);
    else if (bucketIds.has(id)) push(MANDALART_ERROR.BUCKET_ID_DUPLICATE, `${path}.id`, id);
    else bucketIds.add(id);
    if (!String(bucket?.title ?? "").trim()) push(MANDALART_ERROR.PAYLOAD_MISSING, `${path}.title`);
  }

  const linksFromGoals = new Map();
  for (const goal of goals) {
    const id = String(goal?.id ?? "").trim();
    const list = asArray(goal?.bucket_ids).map(String);
    linksFromGoals.set(id, list);
    for (const bucketId of list) {
      if (!bucketIds.has(bucketId)) push(MANDALART_ERROR.LINK_UNKNOWN, `$.goals.${id}.bucket_ids`, bucketId);
    }
  }
  const linksFromBuckets = new Map();
  for (const bucket of buckets) {
    const id = String(bucket?.id ?? "").trim();
    const list = asArray(bucket?.goal_ids).map(String);
    linksFromBuckets.set(id, list);
    for (const goalId of list) {
      if (!goalIds.has(goalId)) push(MANDALART_ERROR.LINK_UNKNOWN, `$.buckets.${id}.goal_ids`, goalId);
    }
  }
  for (const [goalId, list] of linksFromGoals) {
    for (const bucketId of list) {
      if (!(linksFromBuckets.get(bucketId) ?? []).includes(goalId)) {
        push(MANDALART_ERROR.LINK_MISMATCH, `$.goals.${goalId}`, bucketId);
      }
    }
  }
  for (const [bucketId, list] of linksFromBuckets) {
    for (const goalId of list) {
      if (!(linksFromGoals.get(goalId) ?? []).includes(bucketId)) {
        push(MANDALART_ERROR.LINK_MISMATCH, `$.buckets.${bucketId}`, goalId);
      }
    }
  }

  const approval = typeof payload.approval === "string" ? payload.approval : null;
  if (approval === "pending") {
    push(MANDALART_ERROR.APPROVAL_PENDING, "$.approval", "사용자 최종 승인 전입니다. 배포·완료 보고 금지.");
  }

  return Object.freeze({
    ok: issues.every(issue => issue.code === MANDALART_ERROR.APPROVAL_PENDING
      || issue.code === MANDALART_ERROR.AUDIT_COUNT),
    issues: Object.freeze(issues),
    counts: Object.freeze({
      areas: areas.length,
      goals: goals.length,
      buckets: buckets.length,
      audit: audit.length
    }),
    approval,
    version: payload.version ?? null,
    year: payload.year ?? null,
    links: Object.freeze({
      goalLinks: linksFromGoals.size,
      bucketLinks: linksFromBuckets.size
    })
  });
}

/**
 * 검사한 원본 → 비전보드 입력.
 * 진행률은 `goal.progress` 를 그대로 옮깁니다(없으면 null → 화면 `미측정`).
 * 도전(stretch) 목표는 종합 달성률에서 빠지므로 표시용으로만 넘깁니다.
 */
export function toVisionInput(payload) {
  const goals = asArray(payload?.goals).map(goal => Object.freeze({
    id: String(goal.id),
    title: goal.title ?? null,
    area: goal.area ?? null,
    slot: goal.slot ?? null,
    method: goal.method ?? null,
    unit: goal.unit ?? null,
    target: isFiniteNumber(goal.target) ? goal.target : null,
    owner: goal.owner ?? null,
    due: goal.due ?? null,
    weight: isFiniteNumber(goal.weight) ? goal.weight : null,
    status: goal.status ?? "unmeasured",
    progress: isFiniteNumber(goal.progress) ? goal.progress : null,
    actual: isFiniteNumber(goal.actual) ? goal.actual : null,
    source: goal.source ?? null,
    inputMode: goal.input_mode ?? null,
    isStretch: goal.method === "stretch"
  }));
  const byId = new Map(goals.map(goal => [goal.id, goal]));
  const buckets = asArray(payload?.buckets).map(bucket => Object.freeze({
    id: String(bucket.id),
    title: bucket.title ? String(bucket.title) : null,
    goalIds: asArray(bucket.goal_ids).map(String)
  }));
  return Object.freeze({
    year: payload?.year ?? null,
    version: payload?.version ?? null,
    approval: payload?.approval ?? null,
    vision: payload?.vision ?? null,
    areas: Object.freeze(asArray(payload?.areas).map(area => Object.freeze({ id: area.id, title: area.title ?? null }))),
    goals: Object.freeze(goals),
    buckets: Object.freeze(buckets),
    goalById: byId
  });
}

/** 출처(SourceRegistry) 화면 — 연결 상태만. */
export function buildSourceRegistryView(sources = {}) {
  const items = Object.entries(isObject(sources) ? sources : {}).map(([id, value]) => Object.freeze({
    id,
    candidate: value?.candidate ?? null,
    status: value?.status ?? "needs_binding",
    label: SOURCE_STATUS_LABEL[value?.status] ?? "미연동",
    rule: value?.rule ?? null,
    linked: value?.status === "connected"
  }));
  return Object.freeze({
    items: Object.freeze(items),
    connected: items.filter(item => item.linked).length,
    needsBinding: items.filter(item => item.status === "needs_binding").length,
    candidateVerified: items.filter(item => item.status === "candidate_verified").length,
    label: items.some(item => item.linked) ? "부분 연결" : "미연동"
  });
}

/** 검사 결과 요약 — 화면 상단 배너. */
export function buildMandalartStatus(validation, sourceStatus = LINK.NOT_CONNECTED) {
  if (!validation) {
    return Object.freeze({
      state: LINK.NOT_CONNECTED,
      label: "미연동",
      message: "비공개 만다라트 원본이 연결되지 않았습니다. (/private/mandalart)",
      sourceStatus
    });
  }
  const pending = validation.issues.some(issue => issue.code === MANDALART_ERROR.APPROVAL_PENDING);
  const broken = validation.issues.filter(issue => issue.code !== MANDALART_ERROR.APPROVAL_PENDING
    && issue.code !== MANDALART_ERROR.AUDIT_COUNT).length;
  return Object.freeze({
    state: broken > 0 ? "ERROR" : validation.ok ? LINK.READ_ONLY : "PARTIAL",
    label: broken > 0 ? "확인 필요" : validation.ok ? "읽기 전용" : "일부 확인",
    message: broken > 0
      ? `원본 구조 문제 ${broken}건 — 검사 결과를 확인하세요.`
      : pending
        ? "사용자 최종 승인 전입니다. 배포하지 않습니다."
        : "구조 검사를 통과했습니다.",
    approval: validation.approval,
    approvalPending: pending,
    counts: validation.counts,
    issues: validation.issues,
    sourceStatus
  });
}
