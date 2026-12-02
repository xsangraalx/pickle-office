/**
 * VILLAGE-V1.2-P 6 | 토큰 소진 직원 관리
 *
 * - 토큰 소진이 **확인된** 직원은 `@전체`·신규 업무 배정에서 자동으로 뺀다.
 * - 단순 무응답(5분 감시)과 토큰 소진을 구분한다 — 감시 모듈의 '무응답'은 소진의 근거가 아니다.
 * - 초기화가 확인되면(그 직원이 소진 시각 이후에 다시 회신/보고하면) 자동으로 복귀한다.
 * - 새 저장소를 만들지 않는다. 상태는 이 모듈의 표 + 기존 `/messages` 관찰값으로만 판단한다.
 */

/** 확인된 소진 기록 — 근거(누가/언제/무엇으로)를 함께 남긴다. */
export const KNOWN_EXHAUSTED = Object.freeze([
  Object.freeze({
    staffId: 'gomdeng',
    name: '곰뎅',
    since: '2026-12-02T20:00:00+09:00',
    basis: '대표님 확인 — 곰뎅 잔여 토큰 부족, FINAL-G03 후속 업무를 포로리에게 이관 지시(-P7qx…)',
    autoRecover: true
  }),
  Object.freeze({
    staffId: 'kkomi',
    name: '꼬미',
    since: '2026-12-03T00:20:00+09:00',
    basis: '대표님 지시 — 꼬미도 토큰 소진 임박, 추가 호출 금지(2026-12-03)',
    autoRecover: true
  })
]);

export const AVAILABILITY = Object.freeze({
  AVAILABLE: 'available',
  QUOTA_EXHAUSTED: 'quota_exhausted',
  NO_RESPONSE: 'no_response'
});

const DEFAULTS_KEY = Symbol.for('pickle.village.exhausted');
/** 테스트·검증용 — 기본 소진표를 통째로 바꾼다(null 이면 기본값 사용). */
let KNOWN_OVERRIDE = null;
export function setKnownExhausted(records = null) {
  KNOWN_OVERRIDE = Array.isArray(records) ? records.map(record => ({ ...record })) : null;
  return exhaustedRecords();
}

/** 현재 소진 표 — 기본값 + 런타임에 추가/해제된 값. */
export function exhaustedRecords() {
  const extra = globalThis[DEFAULTS_KEY];
  const list = (KNOWN_OVERRIDE ?? KNOWN_EXHAUSTED).map(record => ({ ...record }));
  if (extra && typeof extra === 'object') {
    for (const [staffId, record] of Object.entries(extra)) {
      const at = list.findIndex(item => item.staffId === staffId);
      if (record === null) { if (at >= 0) list.splice(at, 1); continue; }
      if (at >= 0) list[at] = { ...list[at], ...record };
      else list.push({ staffId, name: record.name || staffId, since: record.since || null, basis: record.basis || null, autoRecover: record.autoRecover !== false });
    }
  }
  return list.filter(record => record && record.staffId);
}

/** 소진 표시/해제(세션 안에서만). `null` 이면 해제. */
export function setExhausted(staffId, record = null) {
  const id = String(staffId || '').trim();
  if (!id) return exhaustedRecords();
  if (!globalThis[DEFAULTS_KEY]) globalThis[DEFAULTS_KEY] = {};
  globalThis[DEFAULTS_KEY][id] = record;
  return exhaustedRecords();
}

export function resetExhausted() {
  globalThis[DEFAULTS_KEY] = {};
  return exhaustedRecords();
}

function messageTime(message) {
  const raw = message && (message.createdAt ?? message.createdAtISO);
  if (typeof raw === 'number') return raw;
  const parsed = Date.parse(String(raw || ''));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * 소진 기록 + `/messages` 관찰값 → 직원별 가용성.
 * - 소진 시각 이후 그 직원(senderId)의 메시지가 있으면 '초기화 확인'으로 보고 복귀시킨다.
 * - `watching`(감시 모듈 결과)은 '무응답'으로만 쓰고 소진으로 승격하지 않는다.
 */
export function staffAvailability({ messages = [], watching = {}, records = null, now = Date.now() } = {}) {
  const list = Array.isArray(records) ? records : exhaustedRecords();
  const byStaff = {};
  const exhausted = [];
  for (const record of list) {
    const since = Date.parse(String(record.since || ''));
    const recovered = Number.isFinite(since)
      ? messages.some(message => {
        const sender = String(message?.senderId || '');
        const at = messageTime(message);
        return sender === record.staffId && at !== null && at > since;
      })
      : false;
    const state = recovered ? AVAILABILITY.AVAILABLE : AVAILABILITY.QUOTA_EXHAUSTED;
    byStaff[record.staffId] = {
      staffId: record.staffId,
      name: record.name || record.staffId,
      state,
      reason: recovered ? 'RESET_CONFIRMED' : 'TOKEN_EXHAUSTED',
      since: record.since || null,
      basis: record.basis || null,
      recovered,
      lastMessageAt: messages
        .filter(message => String(message?.senderId || '') === record.staffId)
        .reduce((latest, message) => Math.max(latest, messageTime(message) ?? 0), 0) || null
    };
    if (!recovered) exhausted.push(record.staffId);
  }
  for (const [staffId, watch] of Object.entries(watching || {})) {
    if (byStaff[staffId]) continue;
    const state = watch && watch.state === 'no_response' ? AVAILABILITY.NO_RESPONSE : AVAILABILITY.AVAILABLE;
    byStaff[staffId] = {
      staffId,
      name: watch?.name || staffId,
      state,
      reason: state === AVAILABILITY.NO_RESPONSE ? 'NO_RESPONSE' : 'OK',
      since: watch?.since || null,
      basis: watch?.basis || null,
      recovered: false,
      lastMessageAt: watch?.lastMessageAt || null
    };
  }
  return { byStaff, exhausted, records: list, at: now };
}

/** 화면 문구 — 소진과 무응답을 섞지 않는다. */
export function availabilityLabel(entry) {
  if (!entry) return '확인 안 됨';
  if (entry.state === AVAILABILITY.QUOTA_EXHAUSTED) return '토큰 소진 · 복귀 대기';
  if (entry.state === AVAILABILITY.NO_RESPONSE) return '응답 지연(무응답)';
  return '정상';
}
