/**
 * VILLAGE-V1.2-P 6 | 토큰 소진 직원 관리
 *
 * - 토큰 소진이 **확인된** 직원만 `@전체`·신규 업무 배정에서 뺀다.
 * - 단순 무응답(5분 감시)과 토큰 소진을 구분한다 — 감시 모듈의 '무응답'은 소진의 근거가 아니다.
 * - 소진 이력은 남기되, **지금 상태는 실제 근거로만** 판정한다.
 *   · 복귀 근거(산출물 커밋·보고가 `recoveredAt`/`recoveryBasis` 로 기록됨) → `available`
 *   · 지금 이 순간 확인된 소진(사용자·운영 확인으로 `confirmed: true`) → `quota_exhausted`
 *   · 그 밖에 이력만 있는 직원 → `unknown` ('확인 안 됨')
 * - **메시지(회신)는 복귀 근거가 아니다.** 2026-12-03 지시: 고정시각·메시지 기반
 *   RESET_CONFIRMED 를 제거하고, 실제 증거가 없으면 unknown 으로 둔다.
 *   메시지는 화면에 '마지막 회신 시각'을 보여 주는 참고값으로만 쓴다.
 * - 새 저장소를 만들지 않는다. 상태는 이 모듈의 표 + 기존 `/messages` 관찰값으로만 판단한다.
 */

/**
 * 확인된 토큰 소진 **이력** — 지금 상태가 아니라 판단 근거의 기록입니다.
 *  - 2026-12-03 04:30 이후 두 직원 모두 산출물을 다시 냈으므로 `recoveredAt`/`recoveryBasis` 로 복귀를 남깁니다.
 *  - `confirmed` 가 없는 기록은 '과거에 소진이 있었다'는 이력일 뿐, 지금 소진이라는 뜻이 아닙니다 → `unknown`.
 *  - 근거 없이 상태를 지어내지 않습니다(확인 불가 = '확인 안 됨').
 */
export const KNOWN_EXHAUSTED = Object.freeze([
  Object.freeze({
    staffId: 'gomdeng',
    name: '곰뎅',
    since: '2026-12-02T20:00:00+09:00',
    basis: '대표님 확인 — 곰뎅 잔여 토큰 부족, FINAL-G03 후속 업무를 포로리에게 이관 지시(-P7qx…)',
    recoveredAt: '2026-12-03T04:30:04+09:00',
    recoveryBasis: 'NIGHT-G 산출물 커밋 155f912(04:30) 푸시 확인 — 토큰 초기화 후 작업 재개',
    autoRecover: true
  }),
  Object.freeze({
    staffId: 'kkomi',
    name: '꼬미',
    since: '2026-12-03T00:20:00+09:00',
    basis: '대표님 지시 — 꼬미도 토큰 소진 임박, 추가 호출 금지(2026-12-03)',
    recoveredAt: '2026-12-03T00:32:02+09:00',
    recoveryBasis: 'NIGHT-K 커밋 760485c(00:32)·d8de4dd(04:07) 푸시 확인 — 소진 아님(오전 상태표도 여유)',
    autoRecover: true
  })
]);

export const AVAILABILITY = Object.freeze({
  AVAILABLE: 'available',
  QUOTA_EXHAUSTED: 'quota_exhausted',
  NO_RESPONSE: 'no_response',
  UNKNOWN: 'unknown'
});

const DEFAULTS_KEY = Symbol.for('pickle.village.exhausted');
/** 테스트·검증용 — 기본 소진표를 통째로 바꾼다(null 이면 기본값 사용). */
let KNOWN_OVERRIDE = null;
export function setKnownExhausted(records = null) {
  KNOWN_OVERRIDE = Array.isArray(records) ? records.map(record => ({ ...record })) : null;
  return exhaustedRecords();
}

/** 복귀 근거(산출물 커밋·보고)가 기록된 항목인가. */
export function isEvidenceRecovered(record) {
  if (!record || !record.recoveredAt) return false;
  const since = Date.parse(String(record.since || ''));
  const at = Date.parse(String(record.recoveredAt));
  return Number.isFinite(at) && (!Number.isFinite(since) || at >= since);
}

/**
 * 기록 하나의 **지금** 상태.
 * 복귀 근거 → available / 지금 확인된 소진(`confirmed:true`) → quota_exhausted / 그 밖 → unknown.
 * 메시지·고정시각으로는 절대 복귀/소진을 만들지 않는다.
 */
export function availabilityOf(record) {
  if (!record || !record.staffId) return AVAILABILITY.UNKNOWN;
  if (isEvidenceRecovered(record)) return AVAILABILITY.AVAILABLE;
  if (record.confirmed === true) return AVAILABILITY.QUOTA_EXHAUSTED;
  return AVAILABILITY.UNKNOWN;
}

/** 소진 이력 전체 — 복귀한 직원도 근거와 함께 남긴다(감사용). */
export function exhaustedHistory() {
  const extra = globalThis[DEFAULTS_KEY];
  const list = (KNOWN_OVERRIDE ?? KNOWN_EXHAUSTED).map(record => ({ ...record }));
  if (extra && typeof extra === 'object') {
    for (const [staffId, record] of Object.entries(extra)) {
      const at = list.findIndex(item => item.staffId === staffId);
      if (record === null) { if (at >= 0) list.splice(at, 1); continue; }
      if (at >= 0) {
        /* 새 확인이 기존 복귀 근거를 덮는다 — 명시적으로 다시 소진이면 recoveredAt 을 지운다. */
        list[at] = {
          ...list[at],
          ...record,
          recoveredAt: record.recoveredAt ?? null,
          recoveryBasis: record.recoveryBasis ?? null
        };
      }
      else list.push({ staffId, name: record.name || staffId, since: record.since || null, basis: record.basis || null, confirmed: record.confirmed === true, autoRecover: record.autoRecover !== false });
    }
  }
  return list.filter(record => record && record.staffId);
}

/** 지금 **실제로 소진이 확인된** 직원 — 복귀 근거가 있거나 미확인인 기록은 빼고 돌려준다. */
export function exhaustedRecords() {
  return exhaustedHistory().filter(record => availabilityOf(record) === AVAILABILITY.QUOTA_EXHAUSTED);
}

/** 소진 표시/해제(세션 안에서만). `null` 이면 해제. */
export function setExhausted(staffId, record = null) {
  const id = String(staffId || '').trim();
  if (!id) return exhaustedRecords();
  if (!globalThis[DEFAULTS_KEY]) globalThis[DEFAULTS_KEY] = {};
  /* 호출자가 직접 소진을 지정한 것이므로 '지금 확인된 소진'으로 기록한다. */
  globalThis[DEFAULTS_KEY][id] = record == null ? null : { confirmed: true, ...record };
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
 * - 상태는 `availabilityOf` 로만 정한다(복귀 근거 / 확인된 소진 / 미확인).
 * - `messages` 는 마지막 회신 시각 표시용 참고값일 뿐, 복귀 판정에 쓰지 않는다.
 * - `watching`(감시 모듈 결과)은 '무응답'으로만 쓰고 소진으로 승격하지 않는다.
 */
export function staffAvailability({ messages = [], watching = {}, records = null, now = Date.now() } = {}) {
  const list = Array.isArray(records) ? records : exhaustedHistory();
  const byStaff = {};
  const exhausted = [];
  for (const record of list) {
    const state = availabilityOf(record);
    const recovered = state === AVAILABILITY.AVAILABLE;
    const reason = recovered
      ? 'RESET_CONFIRMED_EVIDENCE'
      : (state === AVAILABILITY.QUOTA_EXHAUSTED ? 'TOKEN_EXHAUSTED_CONFIRMED' : 'TOKEN_STATE_UNVERIFIED');
    byStaff[record.staffId] = {
      staffId: record.staffId,
      name: record.name || record.staffId,
      state,
      reason,
      since: record.since || null,
      basis: record.basis || null,
      recoveredAt: record.recoveredAt || null,
      recoveryBasis: record.recoveryBasis || null,
      recovered,
      lastMessageAt: messages
        .filter(message => String(message?.senderId || '') === record.staffId)
        .reduce((latest, message) => Math.max(latest, messageTime(message) ?? 0), 0) || null
    };
    if (state === AVAILABILITY.QUOTA_EXHAUSTED) exhausted.push(record.staffId);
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

/** 화면 문구 — 소진·무응답·미확인을 섞지 않는다. */
export function availabilityLabel(entry) {
  if (!entry) return '확인 안 됨';
  if (entry.state === AVAILABILITY.QUOTA_EXHAUSTED) return '토큰 소진 확인 · 복귀 미확인';
  if (entry.state === AVAILABILITY.NO_RESPONSE) return '응답 지연(무응답)';
  if (entry.state === AVAILABILITY.UNKNOWN) return '확인 안 됨';
  return '정상';
}
