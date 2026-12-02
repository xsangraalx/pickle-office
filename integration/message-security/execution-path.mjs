/**
 * FINAL-K02 | 실행 경로(`💬-실시간-지시-감시`)의 수신·중복 방지 규칙 — 코드로 고정
 *
 * 여기 있는 것은 새 실행기가 아닙니다. 이미 돌고 있는 감시기의 조건을 **같은 값으로** 옮겨
 * 테스트가 대조할 수 있게 둔 것입니다.
 *
 *  - `check.sh`     : `status === "pending"` · `replyTo` 없음 · `mentions` 에 `@꼬미|@전체` 포함
 *  - 중복 방지      : `state/watch.json` 의 `id -> {rc, at}` + 15분 staleness + `retryCount` 커서
 *  - 답장           : `status:"sent"` · `mentions:[]` · `target:""` · `replyTo:<원문 id>`
 *  - 마감           : `done` / `error`(+`errorReason`)
 *
 * 화면은 `mentions` 를 본문에서 다시 계산하고, 감시기는 `senderId` 를 보지 않습니다.
 * 그래서 **개별(@꼬미)·복수(@꼬미 @포로리)·전체(@전체)** 지시가 같은 조건으로 집힙니다.
 */

import { canonicalStatus, mentionsOf, isDirective, dedupeKey, STATUS } from '../live-readiness/contract.mjs';

/** 감시기가 집어 가는 지시 대상( `check.sh` 의 `TARGETS` ). */
export const PICKUP_TARGETS = Object.freeze(['@꼬미', '@전체']);
export const STALE_MS = 15 * 60 * 1000;
export const KEEP_MS = 7 * 24 * 3600 * 1000;
export const REPLY_STATUS = STATUS.SENT;
export const REPLY_FIELDS = Object.freeze({
  mentions: Object.freeze([]),
  target: '',
  status: REPLY_STATUS,
  room: 'pickle-office',
  v: 1
});

/**
 * 한 건이 이번 체크에서 집히는지 — `check.sh` 의 판정 순서 그대로.
 * @param {string} id
 * @param {object} message
 * @param {{handled?: Record<string, {rc?:number, at?:number}>, now?: number}} [state]
 */
export function pickupDecision(id, message, { handled = {}, now = Date.now() } = {}) {
  if (!message || typeof message !== 'object') return { picked: false, reason: 'NOT_OBJECT' };
  if (message.replyTo) return { picked: false, reason: 'REPLY' };
  if (message.status !== STATUS.PENDING) return { picked: false, reason: 'NOT_PENDING' };
  const mentions = mentionsOf(message);
  if (!mentions.some(mention => PICKUP_TARGETS.includes(mention))) return { picked: false, reason: 'NOT_MY_TARGET' };

  const retryCount = Number.isInteger(message.retryCount) && message.retryCount >= 0 ? message.retryCount : 0;
  const record = handled[id] ?? null;
  if (!record) return { picked: true, reason: 'NEW', key: dedupeKey(id, message) };
  const seen = Number.isInteger(record.rc) ? record.rc : -1;
  const at = Number.isInteger(record.at) ? record.at : 0;
  if (retryCount > seen) return { picked: true, reason: 'RETRY', key: dedupeKey(id, message) };
  if (now - at > STALE_MS) return { picked: true, reason: 'STALE_REHANDOFF', key: dedupeKey(id, message) };
  return { picked: false, reason: 'ALREADY_HANDLED' };
}

/**
 * 감시기와 계약 모듈의 차이 — 문서화용.
 *  - 계약(`isDirective`)은 **모든** 멘션을 지시로 봅니다(다른 피클 몫 포함).
 *  - 감시기는 `@꼬미|@전체` 만 집니다. 그래서 `@포로리` 단독 지시는 꼬미 쪽 실행 0건입니다.
 */
export function contractDivergence(message) {
  return {
    contractDirective: isDirective(message),
    pickupTargets: [...PICKUP_TARGETS],
    canonicalStatus: canonicalStatus(message?.status)
  };
}
