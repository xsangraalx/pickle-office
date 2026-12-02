/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 개인정보 경계
 *
 * P1 이 다루는 출생·건강·자산·개인 기록은 **소유자 전용**입니다.
 *  - 원본은 `/private`(소유자 계정 전용 노드)에만 두고, 공개 GitHub·공용 시트·
 *    공개 미리보기에는 값이 나가지 않습니다.
 *  - 공개 화면에는 "미연동" 또는 "소유자 전용" 상태만 나갑니다.
 *  - 타인 만세력처럼 한 번 조회하고 마는 값은 **저장하지 않습니다**(ephemeral).
 *
 * 이 모듈은 값을 지우는 규칙만 가집니다. 저장소를 만들지 않고, 파일을 쓰지 않습니다.
 */

export const PRIVATE_DOMAIN = Object.freeze({
  BIRTH: "birth",
  HEALTH: "health",
  ASSET: "asset",
  PERSONAL: "personal"
});

export const PRIVATE_DOMAINS = Object.freeze(Object.values(PRIVATE_DOMAIN));

/** 소유자 전용 데이터의 유일한 저장 위치. */
export const PRIVATE_ROOT = "/private";

/** 소유자 전용 값을 공개로 내보낼 수 있는 대상 — 없습니다. */
export const PUBLIC_EXPORT_TARGETS = Object.freeze(["github", "public_repo", "shared_sheet", "public_preview"]);

/** 어느 화면에서 소유자 전용 값을 볼 수 있는가. */
export const OWNER_CHANNEL = Object.freeze({
  OWNER_BRIEFING: "owner_briefing",
  OWNER_PRIVATE_PANEL: "owner_private_panel"
});

const OWNER_VIEWERS = Object.freeze(["owner", "self"]);

export const PRIVACY_CODE = Object.freeze({
  OWNER_OK: "OWNER_OK",
  OWNER_ONLY: "OWNER_ONLY",
  DOMAIN_UNKNOWN: "DOMAIN_UNKNOWN",
  PUBLIC_EXPORT_BLOCKED: "PUBLIC_EXPORT_BLOCKED",
  PATH_OUTSIDE_PRIVATE: "PATH_OUTSIDE_PRIVATE"
});

export function isPrivateDomain(domain) {
  return PRIVATE_DOMAINS.includes(domain);
}

/**
 * 소유자 확인.
 * `viewer` 는 화면이 이미 인증한 주체(`owner`/`self`)이고, `scope` 는 요청 범위입니다.
 * 인증 자체를 여기서 하지 않습니다 — 화면 숨김은 인증이 아닙니다.
 */
export function guardPrivate(domain, { viewer = null, channel = null } = {}) {
  if (!isPrivateDomain(domain)) {
    return Object.freeze({ ok: false, code: PRIVACY_CODE.DOMAIN_UNKNOWN, domain });
  }
  const ownerViewer = OWNER_VIEWERS.includes(viewer);
  const ownerChannel = channel === null
    || channel === OWNER_CHANNEL.OWNER_BRIEFING
    || channel === OWNER_CHANNEL.OWNER_PRIVATE_PANEL;
  if (!ownerViewer || !ownerChannel) {
    return Object.freeze({ ok: false, code: PRIVACY_CODE.OWNER_ONLY, domain, viewer, channel });
  }
  return Object.freeze({ ok: true, code: PRIVACY_CODE.OWNER_OK, domain });
}

/** 소유자가 아니면 값 대신 상태만 돌려주는 블록. */
export function privateBlocked(domain) {
  return Object.freeze({
    state: "NOT_CONNECTED",
    label: "소유자 전용",
    domain,
    values: null
  });
}

/** 오늘의 운세처럼 채널이 정해진 값 — 소유자 브리핑 밖으로는 나가지 않습니다. */
export function ownerBriefingGate({ viewer = null, channel = null } = {}) {
  const guard = guardPrivate(PRIVATE_DOMAIN.BIRTH, { viewer, channel });
  if (!guard.ok) return Object.freeze({ ok: false, code: guard.code });
  if (channel !== OWNER_CHANNEL.OWNER_BRIEFING) {
    return Object.freeze({ ok: false, code: PRIVACY_CODE.OWNER_ONLY, channel });
  }
  return Object.freeze({ ok: true, code: PRIVACY_CODE.OWNER_OK });
}

/**
 * 개인정보 저장 위치 검사.
 * 소유자 전용 값은 `/private` 아래에만 둘 수 있습니다.
 */
export function checkStoragePath(path, domain = PRIVATE_DOMAIN.PERSONAL) {
  if (!isPrivateDomain(domain)) {
    return Object.freeze({ ok: false, code: PRIVACY_CODE.DOMAIN_UNKNOWN });
  }
  const text = String(path ?? "").trim();
  if (!text.startsWith(`${PRIVATE_ROOT}/`) && text !== PRIVATE_ROOT) {
    return Object.freeze({ ok: false, code: PRIVACY_CODE.PATH_OUTSIDE_PRIVATE, path: text });
  }
  return Object.freeze({ ok: true, code: PRIVACY_CODE.OWNER_OK, path: text });
}

/** 공개 내보내기 대상 검사 — 공개 GitHub·공용 시트 저장은 항상 막습니다. */
export function checkExportTarget(target) {
  const text = String(target ?? "").trim().toLowerCase();
  const blocked = PUBLIC_EXPORT_TARGETS.includes(text)
    || /github|gist|drive\.google\.com|docs\.google\.com|sheets\.google\.com/.test(text);
  if (blocked) {
    return Object.freeze({ ok: false, code: PRIVACY_CODE.PUBLIC_EXPORT_BLOCKED, target: text });
  }
  return Object.freeze({ ok: true, code: PRIVACY_CODE.OWNER_OK, target: text });
}

/**
 * 공개 화면용 화이트리스트 투영.
 * 목록에 없는 필드는 값이 아니라 상태(`null` + `미연동`)로 바뀝니다.
 */
export function projectPublic(record, allowedFields = []) {
  const source = record && typeof record === "object" ? record : {};
  const allowed = new Set(allowedFields);
  const out = {};
  for (const [key, value] of Object.entries(source)) {
    out[key] = allowed.has(key) ? value : null;
  }
  return Object.freeze(out);
}

const SENSITIVE_KEY_PATTERN = /(birth|birthday|birth_time|resident|rrn|passport|account|card|salary|income|asset|debt|diagnos|prescription|blood|weight|height|medication|phone|address)/i;

/**
 * 깊은 정리 — 민감 키의 값을 지웁니다(키는 남겨 "값 없음"을 분명히).
 * 공개 미리보기·로그에 개인 값을 실수로 싣지 않기 위한 마지막 그물입니다.
 */
export function stripSensitive(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value ?? null;
  if (Array.isArray(value)) return value.map(item => stripSensitive(item, depth + 1));
  if (typeof value !== "object") return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key) && item !== null && typeof item !== "object") {
      out[key] = null;
      continue;
    }
    out[key] = stripSensitive(item, depth + 1);
  }
  return out;
}

/** 한 번 쓰고 버리는 조회 결과 표시 — 저장하지 않았다는 사실을 결과에 남깁니다. */
export function ephemeral(payload) {
  return Object.freeze({
    ...payload,
    persisted: false,
    storagePath: null,
    notice: "조회 결과는 저장하지 않습니다."
  });
}
