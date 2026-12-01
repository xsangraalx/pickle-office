/**
 * Pickle AI Village
 * SC-01 | Shared Contract V1.0 — goal ID adapter
 * SC-02-A | approvn goal registry
 *
 * 목표 ID를 계약 형식으로 검증한다. 계약 기준본(contracts/shared-contract.mjs)은
 * 수정하지 않고 그대로 참조한다. 승인된 목표 레지스트리는 비공개 데이터셋에서
 * 주입하며 저장소에 커밋하지 않는다.
 *
 * - 계약 형식: M{\d\d}-0[1-8]-0[1-8]  (예: M27-01-01, M28-01-01)
 * - 기존 형식(M01~M08, M04-01 …)은 레거시로 보존한다. 자동 삭제·변환하지 않는다.
 * - 레지스트리가 주입되면 계약 형식 ID의 소속을 검사하고 없는 ID는 명시적으로 거부한다.
 * - 레지스트리가 없으면 형식만 검사하고 GOAL_REGISTRY_NOT_CONNECTED로 보고한다.
 */

import { validateGoal } from "../../contracts/shared-contract.mjs";

const LEGACY_GOAL_ID = /^M0[1-8](?:[-_.][A-Za-z0-9]+)*$/;

export const GOAL_ID_ERROR = Object.freeze({
  INVALID: "INVALID_GOAL_ID",
  UNKNOWN: "UNKNOWN_GOAL_ID",
  REGISTRY_NOT_CONNECTED: "GOAL_REGISTRY_NOT_CONNECTED",
  REGISTRY_VERSION_MISMATCH: "GOAL_REGISTRY_VERSION_MISMATCH",
  INVALID_LIST: "INVALID_GOAL_IDS"
});

export function goalIdKind(id) {
  if (typeof id !== "string" || !id.trim()) {
    return null;
  }

  const value = id.trim();

  if (LEGACY_GOAL_ID.test(value)) {
    return "legacy";
  }

  // 계약 형식은 연도 확장(M27, M28 …)을 포함한다.
  if (/^M\d{2}-0[1-8]-0[1-8]$/.test(value)) {
    return "contract";
  }

  return null;
}

/**
 * 승인된 목표 레지스트리(SC-02-A).
 * 외부에서 목록을 바꿀 수 없도록 내부 복사본을 동결해 보관한다.
 */
export function createGoalRegistry({ version, approvedAt = null, ids, evidenceRef = null } = {}) {
  if (typeof version !== "string" || !version.trim()) {
    throw new Error("INVALID_GOAL_REGISTRY_VERSION");
  }

  const source = ids instanceof Set ? [...ids] : ids;

  if (!Array.isArray(source)) {
    throw new Error("INVALID_GOAL_REGISTRY_IDS");
  }

  const frozen = Object.freeze([...new Set(source.map(String))].sort());
  const index = new Set(frozen);

  return Object.freeze({
    version: version.trim(),
    approvedAt,
    evidenceRef,
    size: frozen.length,
    has: id => index.has(String(id ?? "").trim()),
    list: () => [...frozen]
  });
}

export function isGoalRegistry(value) {
  return Boolean(
    value &&
    typeof value === "object" &&
    typeof value.has === "function" &&
    typeof value.version === "string"
  );
}

export function checkGoalId(id, registry = null) {
  const kind = goalIdKind(id);

  if (!kind) {
    return { code: GOAL_ID_ERROR.INVALID, kind: null };
  }

  if (kind === "legacy") {
    return { code: null, kind };
  }

  if (!isGoalRegistry(registry)) {
    return { code: GOAL_ID_ERROR.REGISTRY_NOT_CONNECTED, kind };
  }

  const verdict = validateGoal(id.trim(), new Set([id.trim()]));

  if (verdict !== null) {
    return { code: GOAL_ID_ERROR.INVALID, kind };
  }

  return registry.has(id)
    ? { code: null, kind }
    : { code: GOAL_ID_ERROR.UNKNOWN, kind };
}

/**
 * 입력 목표 ID 목록을 정규화한다.
 * throwOnInvalid가 true면 잘못된 ID에서 예외를 던진다(업무 생성 경로).
 * false면 유효한 ID만 남기고 진단 코드를 함께 돌려준다(노출 경로).
 */
export function normalizeGoalIds(value, registry = null, { throwOnInvalid = false } = {}) {
  const registryState = isGoalRegistry(registry) ? "connected" : "not_connected";

  if (value == null) {
    return { goalIds: [], legacyIds: [], issueCodes: [], registry: registryState };
  }

  if (!Array.isArray(value)) {
    if (throwOnInvalid) {
      throw new Error(GOAL_ID_ERROR.INVALID_LIST);
    }

    return { goalIds: [], legacyIds: [], issueCodes: [GOAL_ID_ERROR.INVALID_LIST], registry: registryState };
  }

  const goalIds = [];
  const legacyIds = [];
  const issueCodes = [];

  for (const raw of value) {
    const id = typeof raw === "string" ? raw.trim() : raw;
    const { code, kind } = checkGoalId(id, registry);

    if (code === GOAL_ID_ERROR.INVALID || code === GOAL_ID_ERROR.UNKNOWN) {
      if (throwOnInvalid) {
        throw new Error(code);
      }

      issueCodes.push(code);
      continue;
    }

    if (code === GOAL_ID_ERROR.REGISTRY_NOT_CONNECTED) {
      issueCodes.push(code);
    }

    const text = String(id);

    if (!goalIds.includes(text)) {
      goalIds.push(text);
    }

    if (kind === "legacy" && !legacyIds.includes(text)) {
      legacyIds.push(text);
    }
  }

  goalIds.sort();

  return {
    goalIds,
    legacyIds: legacyIds.sort(),
    issueCodes: [...new Set(issueCodes)],
    registry: registryState
  };
}

/** 목표 ID를 검증/미검증/레거시로 나눈다(내부·스냅샷 분류용). */
export function classifyGoalIds(value, registry = null) {
  const normalized = normalizeGoalIds(value, registry);
  const verified = [];
  const unverified = [];
  const legacy = [];

  for (const id of normalized.goalIds) {
    if (goalIdKind(id) === "legacy") {
      legacy.push(id);
      continue;
    }

    if (isGoalRegistry(registry) && registry.has(id)) {
      verified.push(id);
    } else {
      unverified.push(id);
    }
  }

  return {
    verified,
    unverified,
    legacy,
    registryVersion: isGoalRegistry(registry) ? registry.version : null
  };
}
