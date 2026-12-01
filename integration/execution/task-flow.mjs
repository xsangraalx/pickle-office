/**
 * MASTER-INTEGRATION | AI 직원 업무 지시 → 실행 → 결과 수신 (실제 계약 기준)
 *
 * 이 모듈은 **이미 운영 중인** RTDB `#chat` 계약(`docs/chat-room.md`)과
 * `syncRequests` 계약(`docs/chat-room.md` 8절)을 코드로 고정합니다.
 * 새 실행기를 만들지 않고, 실제로 도는 흐름을 검증·감사할 수 있게 합니다.
 *
 * 실제 흐름(운영)
 *   대표님/피클이 `/messages` 에 지시를 남김(status: pending, mentions: [@꼬미 …])
 *        → 감시 스케줄(`💬 실시간 지시 감시`)이 인증 자격으로 읽어 새 지시만 집음
 *        → 실행이 `received` → `working` 으로 적고
 *        → 끝나면 `answered`(또는 `done`) + `replyTo` 답장(status: sent) 또는 `error` + errorReason
 *
 * 이 파일은 네트워크·저장을 하지 않습니다. 메시지 객체는 호출자가 넘깁니다.
 */

import { STAFF_MAP, staffMapping } from '../contract/mapping.mjs';

export const FLOW_VERSION = '1.0.0';

/** RTDB `/messages` 상태(sender 기준 문서와 동일). */
export const MESSAGE_STATUS = Object.freeze({
  PENDING: 'pending',
  RECEIVED: 'received',
  WORKING: 'working',
  ANSWERED: 'answered',
  ERROR: 'error',
  SENT: 'sent'
});

const ALIASES = Object.freeze({ seen: 'received', reading: 'received', running: 'working', done: 'answered', failed: 'error' });

/** 표기가 흔들려도 계약 상태로 정규화합니다. 모르는 값은 null. */
export function normalizeMessageStatus(value) {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (raw === '') return MESSAGE_STATUS.PENDING;
  const alias = ALIASES[raw];
  if (alias) return alias;
  return Object.values(MESSAGE_STATUS).includes(raw) ? raw : null;
}

/** 실행이 적을 수 있는 전이. 되돌리기(재시도)는 error → pending 하나뿐입니다. */
export const MESSAGE_TRANSITIONS = Object.freeze({
  pending: ['received', 'working', 'error'],
  received: ['working', 'error'],
  working: ['answered', 'error'],
  answered: [],
  error: ['pending'],
  sent: []
});

export function canTransition(from, to) {
  const current = normalizeMessageStatus(from);
  const next = normalizeMessageStatus(to);
  if (current === null || next === null) return false;
  return (MESSAGE_TRANSITIONS[current] ?? []).includes(next);
}

/**
 * 감시가 집어야 하는 지시인가.
 *  - status 가 pending(빈 값 포함)
 *  - replyTo 없음(답장이 아니라 지시)
 *  - mentions 에 대상(`@꼬미`·`@전체`) 포함
 *  - senderId 는 보지 않습니다(화면에서 말하는 사람을 잘못 골라도 지시로 처리).
 */
export function isPickable(message, { targets = ['@꼬미', '@전체'] } = {}) {
  if (!message || typeof message !== 'object') return false;
  if (normalizeMessageStatus(message.status) !== MESSAGE_STATUS.PENDING) return false;
  if (typeof message.replyTo === 'string' && message.replyTo !== '') return false;
  const mentions = Array.isArray(message.mentions) ? message.mentions : [];
  return mentions.some(mention => targets.includes(mention));
}

/** 수정·재시도까지 새 지시로 구분하는 커서 키. */
export function messageKey(message, fallbackId = null) {
  const id = message?.id ?? message?.key ?? fallbackId;
  if (id === null || id === undefined) return null;
  const editedAt = Number.isFinite(message?.editedAt) ? message.editedAt : 0;
  const retryCount = Number.isFinite(message?.retryCount) ? message.retryCount : 0;
  return `${id}@ea${editedAt}@rc${retryCount}`;
}

export function shouldPick(message, seen = {}, fallbackId = null) {
  if (!isPickable(message)) return false;
  const key = messageKey(message, fallbackId);
  if (key === null) return false;
  const id = message?.id ?? message?.key ?? fallbackId;
  const recorded = seen[id];
  if (recorded === undefined) return true;
  const normalized = typeof recorded === 'string' ? recorded : `${id}@ea${recorded?.at ?? 0}@rc${recorded?.rc ?? 0}`;
  return normalized !== key;
}

/**
 * 다음 상태를 만든 상태 객체를 돌려줍니다(원본은 그대로).
 * 허용되지 않는 전이는 `{ ok:false, code }` 입니다.
 */
export function transition(message, nextStatus, { now = Date.now(), errorReason = null } = {}) {
  const current = normalizeMessageStatus(message?.status);
  const next = normalizeMessageStatus(nextStatus);
  if (current === null || next === null) return { ok: false, code: 'EXECUTION_STATUS_UNKNOWN' };
  if (!canTransition(current, next)) return { ok: false, code: 'EXECUTION_TRANSITION_NOT_ALLOWED' };

  const updated = { ...message, status: next };
  if (next === MESSAGE_STATUS.ERROR) {
    if (typeof errorReason !== 'string' || errorReason.trim() === '') {
      return { ok: false, code: 'EXECUTION_REPLY_BEFORE_TERMINAL' };
    }
    updated.errorReason = errorReason.trim().slice(0, 200);
    updated.failedAt = now;
  }
  if (next === MESSAGE_STATUS.PENDING) {
    updated.retryCount = (Number.isFinite(message.retryCount) ? message.retryCount : 0) + 1;
    updated.retriedAt = now;
    updated.errorReason = '';
  }
  if (next === MESSAGE_STATUS.WORKING) updated.startedAt = now;
  if (next === MESSAGE_STATUS.ANSWERED) updated.answeredAt = now;
  return { ok: true, message: updated };
}

/**
 * 답장 메시지(`status: "sent"`, `replyTo`)를 만듭니다.
 * senderId 는 계약 직원 ID 중 하나여야 합니다(모르면 손님 표기로 두지 않고 거부).
 */
export function buildReply({ instruction, staffId, text, now = Date.now(), room = 'pickle-office' }) {
  const staff = staffMapping(staffId);
  if (!staff) return { ok: false, code: 'EXECUTION_TARGET_UNKNOWN' };
  if (staff.kind === 'reserved') return { ok: false, code: 'EXECUTION_TARGET_UNKNOWN' };
  if (!instruction || typeof instruction !== 'object' || (instruction.id ?? instruction.key) == null) {
    return { ok: false, code: 'EXECUTION_STATUS_UNKNOWN' };
  }
  const normalized = normalizeMessageStatus(instruction.status);
  if (normalized === null) return { ok: false, code: 'EXECUTION_STATUS_UNKNOWN' };
  if (normalized !== MESSAGE_STATUS.ANSWERED) return { ok: false, code: 'EXECUTION_REPLY_BEFORE_TERMINAL' };
  if (typeof text !== 'string' || text.trim() === '') return { ok: false, code: 'EXECUTION_REPLY_BEFORE_TERMINAL' };

  const at = new Date(now).toISOString();
  return {
    ok: true,
    reply: {
      sender: staff.name,
      senderId: staff.chatSenderId,
      target: '',
      mentions: [],
      text: text.slice(0, 5000),
      createdAt: now,
      createdAtISO: at,
      status: MESSAGE_STATUS.SENT,
      replyTo: instruction.id ?? instruction.key,
      room,
      v: 1
    }
  };
}

/** 화면/로그에 쓰는 안전한 한 줄 요약(비밀 값 없음). */
export function describeExecution(message) {
  const status = normalizeMessageStatus(message?.status) ?? 'unknown';
  const staff = staffMapping(message?.assignedTo);
  const labels = {
    pending: '전달 대기',
    received: '수신 완료',
    working: '작업 중',
    answered: '완료',
    error: '오류',
    sent: '답장',
    unknown: '상태 미확인'
  };
  return Object.freeze({
    status,
    label: labels[status] ?? labels.unknown,
    assignedTo: staff ? staff.contractId : null,
    assignedName: staff ? staff.name : null,
    hasReply: status === MESSAGE_STATUS.SENT || typeof message?.replyTo === 'string',
    errorCode: status === MESSAGE_STATUS.ERROR ? 'EXECUTION_FAILED' : null
  });
}

/**
 * 운영 중인 방을 감사합니다 — 지시는 답장까지, 오류는 원인까지 남았는지.
 * @param {object[]} messages `/messages` 값 배열
 */
export function auditExecution(messages, { now = Date.now(), staleMs = 15 * 60 * 1000 } = {}) {
  const list = Array.isArray(messages) ? messages.filter(item => item && typeof item === 'object') : [];
  const byId = new Map();
  for (const message of list) {
    const id = message.id ?? message.key;
    if (id !== undefined && id !== null) byId.set(String(id), message);
  }
  const findings = [];

  for (const message of list) {
    const id = message.id ?? message.key ?? null;
    const status = normalizeMessageStatus(message.status);
    if (status === null) {
      findings.push({ id, code: 'EXECUTION_STATUS_UNKNOWN' });
      continue;
    }
    if (status === MESSAGE_STATUS.ERROR && (typeof message.errorReason !== 'string' || message.errorReason.trim() === '')) {
      findings.push({ id, code: 'EXECUTION_ERROR_WITHOUT_REASON' });
    }
    if (status === MESSAGE_STATUS.ANSWERED) {
      const hasReply = list.some(item => item?.replyTo != null && String(item.replyTo) === String(id) && normalizeMessageStatus(item.status) === MESSAGE_STATUS.SENT);
      if (!hasReply) findings.push({ id, code: 'EXECUTION_ANSWERED_WITHOUT_REPLY' });
    }
    if (status === MESSAGE_STATUS.WORKING) {
      const startedAt = Number.isFinite(message.startedAt) ? message.startedAt : null;
      if (startedAt !== null && now - startedAt > staleMs) findings.push({ id, code: 'EXECUTION_STALE_WORKING' });
    }
  }

  return Object.freeze({
    total: list.length,
    instructions: list.filter(message => (message.replyTo ?? '') === '').length,
    replies: list.filter(message => (message.replyTo ?? '') !== '').length,
    findings
  });
}

/* ------------------------------------------------------------------ *
 * 동기화 요청(`/syncRequests`) — 지시 실행과 같은 감시 워커가 처리합니다.
 * ------------------------------------------------------------------ */
export const SYNC_STATUS = Object.freeze({ PENDING: 'pending', RUNNING: 'running', SUCCESS: 'success', ERROR: 'error' });

export function canSyncTransition(from, to) {
  const table = {
    pending: ['running', 'error'],
    running: ['success', 'error'],
    success: [],
    error: []
  };
  return Boolean(table[String(from ?? '').toLowerCase()]?.includes(String(to ?? '').toLowerCase()));
}

/** 오래 running 인 요청은 끊긴 것으로 봅니다(워커 규칙 20분). */
export function staleSyncRequests(requests, { now = Date.now(), staleMs = 20 * 60 * 1000 } = {}) {
  const list = Array.isArray(requests) ? requests : [];
  return list
    .filter(request => String(request?.status ?? '').toLowerCase() === SYNC_STATUS.RUNNING)
    .filter(request => Number.isFinite(request.startedAt) && now - request.startedAt > staleMs)
    .map(request => request.id ?? request.key ?? null);
}

/** 실행 결과를 받은 뒤 Office 업무로 옮길 때 쓰는 참고 매핑(강제 아님). */
export const EXECUTION_TO_TASK_HINT = Object.freeze({
  pending: 'pending',
  received: 'ready',
  working: 'in_progress',
  answered: 'review',
  error: 'blocked'
});
