/**
 * FINAL-K01 | 채팅 지시 ↔ 직원 감시·회신 연결 (라이브 준비 레이어)
 *
 * **동결된 기능 통합(`integration/functional-upgrade`)을 고치지 않고**, 그 위에서
 * 기존 `#chat` RTDB(`/messages`)와 직원 감시·회신 시스템(`💬-실시간-지시-감시`)을 잇습니다.
 *
 *  - 메시지 작성은 기존 `createChatDirectiveBridge(...).prepare()` 를 그대로 씁니다.
 *    → 발신자는 로그인 세션에서만, 멘션·target 은 계약 어휘, 새 채팅 엔진 없음.
 *  - 이 파일이 더하는 것은 **집기·실행·회신의 안전 규칙**입니다.
 *      1) `claim`   — pending · 지시(답장 아님) · 내가 받을 대상일 때만 `received` 로 집는다.
 *                     중복 집기(같은 id·같은 수정/재시도)는 거부한다.
 *      2) `start`   — 내가 집은(received·assignedTo=나) 건만 `working` 으로 올린다.
 *      3) `reply`   — 원문에 이미 답장이 있으면 또 달지 않는다. 답장은 `status: "sent"`,
 *                     `replyTo: 원문 id`, `mentions: []`, `target: ""` (계약 표기).
 *      4) `finish`  — 성공 `done`, 실패 `error` + 사용자가 읽을 한 줄 `errorReason`(300자).
 *      5) `handle`  — 위 순서를 한 번에(드라이런 패치 목록 + 실행 1회).
 *  - 원문 메시지는 **절대 수정하지 않습니다**(이력 보존). 반환값은 적용할 patch 객체입니다.
 *
 * 집기·회신은 `💬-실시간-지시-감시` 의 기존 흐름을 대체하지 않습니다. 감시 스크립트가
 * stdout 으로 넘긴 메시지를 처리할 때 이 판정을 쓰면 중복 실행·오대상·중복 답장을 막습니다.
 */

import {
  CHAT_ROOM,
  MESSAGE_VERSION,
  MAX_TEXT,
  MAX_REASON,
  STATUS,
  canonicalStatus,
  chatStaff,
  recipientsOf,
  isReply,
  isDirective,
  dedupeKey,
  canTransition,
  validateMessage
} from './contract.mjs';

import { createChatDirectiveBridge } from '../functional-upgrade/directives/chat-bridge.mjs';

export const CLAIM_REFUSAL = Object.freeze({
  INVALID_MESSAGE: 'INVALID_MESSAGE',
  NOT_A_DIRECTIVE: 'NOT_A_DIRECTIVE',
  NOT_PENDING: 'NOT_PENDING',
  WRONG_RECIPIENT: 'WRONG_RECIPIENT',
  DUPLICATE_CLAIM: 'DUPLICATE_CLAIM',
  NOT_RECEIVED: 'NOT_RECEIVED',
  ASSIGNED_TO_OTHER: 'ASSIGNED_TO_OTHER',
  ORIGINAL_REQUIRED: 'ORIGINAL_REQUIRED',
  TEXT_REQUIRED: 'TEXT_REQUIRED',
  TEXT_TOO_LONG: 'TEXT_TOO_LONG',
  ALREADY_REPLIED: 'ALREADY_REPLIED',
  ERROR_REASON_REQUIRED: 'ERROR_REASON_REQUIRED',
  TRANSITION_NOT_ALLOWED: 'TRANSITION_NOT_ALLOWED',
  CONTRACT_VIOLATION: 'CONTRACT_VIOLATION'
});

function hasOwnReply(originalId, messages) {
  const map = messages && typeof messages === 'object' ? messages : {};
  for (const [id, message] of Object.entries(map)) {
    if (id === originalId) continue;
    if (message && typeof message === 'object' && message.replyTo === originalId) return id;
  }
  return null;
}

/** 직원별 수신 계획 — 누가 받고 누가 받지 않는지와 이유(오대상 방지 검증용). */
export function deliveryPlan(message, { id = null } = {}) {
  const status = canonicalStatus(message?.status);
  const recipients = recipientsOf(message);
  if (isReply(message)) {
    return { id, anyone: false, reason: 'REPLY', staff: staffPlan(recipients.staff, false, 'REPLY') };
  }
  if (status !== STATUS.PENDING) {
    return { id, anyone: false, reason: status === null ? 'UNKNOWN_STATUS' : 'NOT_PENDING', staff: staffPlan(recipients.staff, false, 'NOT_PENDING') };
  }
  return {
    id,
    anyone: recipients.staff.length > 0,
    reason: recipients.staff.length > 0 ? 'DELIVERED' : 'NO_MENTION',
    staff: staffPlan(recipients.staff, true, 'BYSTANDER')
  };
}

function staffPlan(recipients, receiveAllowed, unreachedReason) {
  const plan = {};
  for (const staffId of ['gomdeng', 'kkoomi', 'porori', 'mungchi', 'chati']) {
    const addressed = recipients.includes(staffId);
    plan[staffId] = addressed && receiveAllowed
      ? { receive: true, reason: 'RECEIVE' }
      : { receive: false, reason: addressed ? unreachedReason : (receiveAllowed ? 'BYSTANDER' : unreachedReason) };
  }
  return plan;
}

/**
 * @param {object} options
 * @param {object|null} options.office 기존 Office 스토어(업무 생성까지 할 때만)
 * @param {() => number} options.clock
 * @param {() => object} options.messages 현재 `/messages` 맵(중복 답장 확인용). 없으면 중복 검사 생략.
 */
export function createLiveChatBridge({ office = null, clock = () => Date.now(), messages = null } = {}) {
  const chat = createChatDirectiveBridge({ office, clock });
  const claimed = new Set();
  const manualReplies = new Set();

  function currentMessages() {
    if (typeof messages !== 'function') return null;
    try {
      const value = messages();
      return value && typeof value === 'object' ? value : null;
    } catch {
      return null;
    }
  }

  /** 지시 메시지 준비 — 기존 chat bridge + 계약 검사. `sent` 는 아직 안 보냈다는 뜻입니다. */
  function prepare({ scope, id, sender, text, title = null, createTask = false } = {}) {
    const prepared = chat.prepare({ scope, id, sender, text, title, createTask });
    if (prepared.ok !== true) return prepared;
    const report = validateMessage(prepared.message, { now: clock() });
    if (!report.ok) {
      return { ok: false, reason: CLAIM_REFUSAL.CONTRACT_VIOLATION, errors: report.errors, resolution: prepared.resolution };
    }
    return { ...prepared, validation: { ok: true, errors: [], warnings: report.warnings } };
  }

  /** 집기 — 여기서 거부되면 실행하지 않습니다(중복 실행·오대상 방지의 첫 관문). */
  function claim({ id, message, staffId } = {}) {
    const me = chatStaff(staffId);
    if (!me) return { ok: false, reason: CLAIM_REFUSAL.WRONG_RECIPIENT, detail: { staffId } };

    const report = validateMessage(message, { id, now: clock() });
    if (!report.ok) return { ok: false, reason: CLAIM_REFUSAL.INVALID_MESSAGE, errors: report.errors };

    if (!isDirective(message)) {
      return { ok: false, reason: isReply(message) ? CLAIM_REFUSAL.NOT_A_DIRECTIVE : CLAIM_REFUSAL.NOT_PENDING, status: report.normalized.status };
    }

    const recipients = recipientsOf(message);
    if (!recipients.staff.includes(me.senderId)) {
      return { ok: false, reason: CLAIM_REFUSAL.WRONG_RECIPIENT, recipients: [...recipients.staff] };
    }

    const key = dedupeKey(id, message);
    if (claimed.has(key)) return { ok: false, reason: CLAIM_REFUSAL.DUPLICATE_CLAIM, key };
    claimed.add(key);

    const transition = canTransition(STATUS.PENDING, STATUS.RECEIVED);
    if (!transition.ok) return { ok: false, reason: CLAIM_REFUSAL.TRANSITION_NOT_ALLOWED, detail: transition };

    return { ok: true, key, recipients: [...recipients.staff], patch: { status: STATUS.RECEIVED, assignedTo: me.senderId } };
  }

  /** 실행 시작 — 내가 집은 건만 `working` 으로. */
  function start({ id, message, staffId } = {}) {
    const me = chatStaff(staffId);
    if (!me) return { ok: false, reason: CLAIM_REFUSAL.WRONG_RECIPIENT };
    const status = canonicalStatus(message?.status);
    if (message?.assignedTo && message.assignedTo !== me.senderId) {
      return { ok: false, reason: CLAIM_REFUSAL.ASSIGNED_TO_OTHER, assignedTo: message.assignedTo };
    }
    if (status !== STATUS.RECEIVED) return { ok: false, reason: CLAIM_REFUSAL.NOT_RECEIVED, status };
    const transition = canTransition(STATUS.RECEIVED, STATUS.WORKING);
    if (!transition.ok) return { ok: false, reason: CLAIM_REFUSAL.TRANSITION_NOT_ALLOWED, detail: transition };
    return { ok: true, id, patch: { status: STATUS.WORKING } };
  }

  /** 답장 — 원문에 이미 답장이 있으면 만들지 않습니다. */
  function reply({ id, original, staffId, text, createdAt = null, messages: snapshot = undefined } = {}) {
    const me = chatStaff(staffId);
    if (!me) return { ok: false, reason: CLAIM_REFUSAL.WRONG_RECIPIENT, detail: { staffId } };
    if (!original || typeof original !== 'object') return { ok: false, reason: CLAIM_REFUSAL.ORIGINAL_REQUIRED };

    const recipients = recipientsOf(original);
    if (!recipients.staff.includes(me.senderId)) {
      return { ok: false, reason: CLAIM_REFUSAL.WRONG_RECIPIENT, recipients: [...recipients.staff] };
    }

    const body = String(text ?? '').trim();
    if (body === '') return { ok: false, reason: CLAIM_REFUSAL.TEXT_REQUIRED };
    if (body.length > MAX_TEXT) return { ok: false, reason: CLAIM_REFUSAL.TEXT_TOO_LONG, length: body.length };

    const existing = hasOwnReply(id, snapshot === undefined ? currentMessages() : snapshot) || (manualReplies.has(id) ? 'local' : null);
    if (existing) return { ok: false, reason: CLAIM_REFUSAL.ALREADY_REPLIED, replyId: existing };

    const at = createdAt === null ? clock() : createdAt;
    const message = {
      sender: me.name,
      senderId: me.senderId,
      target: '',
      mentions: [],
      text: body,
      createdAt: at,
      createdAtISO: new Date(at).toISOString(),
      status: STATUS.SENT,
      replyTo: id,
      room: CHAT_ROOM,
      v: MESSAGE_VERSION
    };
    const report = validateMessage(message, { now: at });
    if (!report.ok) return { ok: false, reason: CLAIM_REFUSAL.CONTRACT_VIOLATION, errors: report.errors };
    manualReplies.add(id);
    return { ok: true, message };
  }

  /** 마감 — 성공/실패 patch. 실패 사유는 화면 말풍선 아래에 그대로 보이는 한 줄입니다. */
  function finish({ ok, errorReason = '' } = {}) {
    if (ok === true) return { ok: true, patch: { status: STATUS.DONE } };
    const reason = String(errorReason ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_REASON);
    if (reason === '') return { ok: false, reason: CLAIM_REFUSAL.ERROR_REASON_REQUIRED };
    return { ok: true, patch: { status: STATUS.ERROR, errorReason: reason } };
  }

  /**
   * 집기 → 시작 → 실행 1회 → 답장 → 마감까지 한 번에.
   * 거부되면 `executed: false` 이고 `perform` 은 **호출되지 않습니다.**
   */
  async function handle({ id, message, staffId, perform, messages: snapshot = undefined } = {}) {
    const claimedResult = claim({ id, message, staffId });
    if (!claimedResult.ok) return { executed: false, ...claimedResult };

    const started = start({ id, message: { ...message, status: STATUS.RECEIVED, assignedTo: staffId }, staffId });
    if (!started.ok) return { executed: false, ...started };

    let result;
    try {
      result = await perform({ id, message, staffId });
    } catch (error) {
      const failed = finish({ ok: false, errorReason: typeof error?.message === 'string' ? error.message : '실행 중 오류' });
      return { executed: true, ok: false, patches: [claimedResult.patch, started.patch, failed.patch], reply: null, error };
    }

    const text = typeof result === 'string' ? result : result?.text;
    const built = reply({ id, original: message, staffId, text, snapshot });
    if (!built.ok) {
      const failed = finish({ ok: false, errorReason: `답장을 남기지 못했습니다 (${built.reason})` });
      return { executed: true, ok: false, patches: [claimedResult.patch, started.patch, failed.patch], reply: null, result, replyRefusal: built.reason };
    }
    return {
      executed: true,
      ok: true,
      patches: [claimedResult.patch, started.patch, finish({ ok: true }).patch],
      reply: built.message,
      result
    };
  }

  return Object.freeze({
    prepare,
    claim,
    start,
    reply,
    finish,
    handle,
    planDelivery: deliveryPlan,
    directives: chat.directives,
    capabilities: Object.freeze({
      transport: 'existing_rtdb_messages',
      newChatEngine: false,
      senderFromSessionOnly: true,
      modifiesOriginalMessage: false,
      duplicateClaimGuard: true,
      duplicateReplyGuard: true,
      wrongRecipientGuard: true
    })
  });
}
