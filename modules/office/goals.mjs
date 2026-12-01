/**
 * Pickle AI Village
 * SC-01 | Shared Contract V1.0 — goal ID adapter
 * SC-02-A | approved goal registry
 * SC-02-A-FIX | registry trust boundary
 *
 * 목표 ID를 계약 형식으로 검증한다. 계약 기준본(contracts/shared-contract.mjs)은
 * 수정하지 않고 그대로 참조한다. 승인된 목표 레지스트리는 비공개 데이터셋에서
 * 주입하며 저장소에 커밋하지 않는다.
 *
 * - 계약 형식: M{\d\d}-0[1-8]-0[1-8]  (예: M27-01-01, M28-01-01)
 * - 기존 형식(M01~M08, M04-01 …)은 레거시로 보존한다. 자동 삭제·변환하지 않는다.
 * - 레지스트리가 주입되면 계약 형식 ID의 소속을 검사하고 없는 ID는 명시적으로 거부한다.
 * - 승인 일시·증거·승인본 식별값이 없는 레지스트리는 "검증 완료"로 취급하지 않는다.
 * - 이 모듈이 만든 레지스트리만 승인 레지스트리로 인정한다(임의 객체 주입 차단).
 */

import { validateGoal } from "../../contracts/shared-contract.mjs";

const LEGACY_GOAL_ID = /^M0[1-8](?:[-_.][A-Za-z0-9]+)*$/;

// 이 모듈이 만든 레지스트리만 식별한다(SC-QA-10).
// 복사·위조가 불가능한 WeakSet 동일성 검사만 사용한다.
const REGISTRIES = new WeakSet();

// 승인 일시는 실제 ISO 날짜·시각이어야 한다(SC-QA-09).
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export const GOAL_ID_ERROR = Object.freeze({
  INVALID: "INVALID_GOAL_ID",
  UNKNOWN: "UNKNOWN_GOAL_ID",
  REGISTRY_NOT_CONNECTED: "GOAL_REGISTRY_NOT_CONNECTED",
  REGISTRY_UNAPPROVED: "GOAL_REGISTRY_UNAPPROVED",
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
 * 승인된 목표 레지스트리(SC-02-A / SC-02-A-FIX).
 * 목록은 동결된 내부 복사본이며, 승인 메타데이터가 모두 있어야 "승인됨"이 된다.
 */
export function createGoalRegistry({
  version,
  approvedAt = null,
  ids,
  evidenceRef = null,
  approvalRef = null
} = {}) {
  if (typeof version !== "string" || !version.trim()) {
    throw new Error("INVALID_GOAL_REGISTRY_VERSION");
  }

  const source = ids instanceof Set ? [...ids] : ids;

  if (!Array.isArray(source)) {
    throw new Error("INVALID_GOAL_REGISTRY_IDS");
  }

  const frozen = Object.freeze([...new Set(source.map(String))].sort());
  const index = new Set(frozen);

  const approvedAtText = typeof approvedAt === "string" ? approvedAt.trim() : "";
  const evidenceText = typeof evidenceRef === "string" ? evidenceRef.trim() : "";
  const approvalText = typeof approvalRef === "string" && approvalRef.trim()
    ? approvalRef.trim()
    : version.trim();

  const approvedAtValid = ISO_DATE_TIME.test(approvedAtText) &&
    Number.isFinite(Date.parse(approvedAtText));

  // 잘못된 승인 메타데이터는 예외 대신 "미승인"으로 처리한다(SC-QA-09).
  const approved = Boolean(approvedAtValid && evidenceText && approvalText);

  const registry = Object.freeze({
    version: version.trim(),
    approvalRef: approvalText,
    approvedAt: approvedAtText || null,
    evidenceRef: evidenceText || null,
    approved,
    approvedAtValid,
    size: frozen.length,
    has: id => index.has(String(id ?? "").trim()),
    list: () => [...frozen]
  });

  REGISTRIES.add(registry);

  return registry;
}

/** 이 모듈이 만든 레지스트리인지 확인한다(복사·위조 객체 차단). */
export function isGoalRegistry(value) {
  return Boolean(
    value &&
    typeof value === "object" &&
    REGISTRIES.has(value)
  );
}

/** 승인 메타데이터까지 갖춘 레지스트리인지 확인한다. */
export function isApprovedGoalRegistry(value) {
  return isGoalRegistry(value) && value.approved === true;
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

  if (!isApprovedGoalRegistry(registry)) {
    return { code: GOAL_ID_ERROR.REGISTRY_UNAPPROVED, kind };
  }

  const formatVerdict = validateGoal(id.trim(), new Set([id.trim()]));

  if (formatVerdict !== null) {
    return { code: GOAL_ID_ERROR.INVALID, kind };
  }

  return registry.has(id)
    ? { code: null, kind }
    : { code: GOAL_ID_ERROR.UNKNOWN, kind };
}

function registryStateOf(registry) {
  if (!isGoalRegistry(registry)) return "not_connected";
  return isApprovedGoalRegistry(registry) ? "connected" : "unapproved";
}

/**
 * 입력 목표 ID 목록을 정규화한다.
 * throwOnInvalid가 true면 잘못된 ID에서 예외를 던진다(업무 생성 경로).
 * false면 유효한 ID만 남기고 진단 코드를 함께 돌려준다(노출 경로).
 */
export function normalizeGoalIds(value, registry = null, { throwOnInvalid = false } = {}) {
  const registryState = registryStateOf(registry);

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

    if (code !== null) {
      if (throwOnInvalid &&
        (code === GOAL_ID_ERROR.INVALID || code === GOAL_ID_ERROR.UNKNOWN)) {
        throw new Error(code);
      }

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

/**
 * 목표 ID를 검증/미검증/레거시/형식오류로 나눈다(내부·스냅샷 분류용).
 * 레지스트리에 없는 기존 목표도 삭제하지 않고 미검증으로 남긴다(SC-QA-06).
 */
export function classifyGoalIds(value, registry = null) {
  const verified = [];
  const unverified = [];
  const legacy = [];
  const invalid = [];
  const usable = isApprovedGoalRegistry(registry);

  const list = Array.isArray(value) ? value : [];

  for (const raw of list) {
    const id = typeof raw === "string" ? raw.trim() : String(raw ?? "").trim();

    if (!id) continue;

    const kind = goalIdKind(id);

    if (kind === "legacy") {
      if (!legacy.includes(id)) legacy.push(id);
      continue;
    }

    if (!kind) {
      if (!invalid.includes(id)) invalid.push(id);
      continue;
    }

    if (usable && registry.has(id)) {
      if (!verified.includes(id)) verified.push(id);
    } else if (!unverified.includes(id)) {
      unverified.push(id);
    }
  }

  return {
    verified: verified.sort(),
    unverified: unverified.sort(),
    legacy: legacy.sort(),
    invalid: invalid.sort(),
    registryVersion: isGoalRegistry(registry) ? registry.version : null,
    registryApprovalRef: isGoalRegistry(registry) ? registry.approvalRef : null,
    registryApproved: usable
  };
}
