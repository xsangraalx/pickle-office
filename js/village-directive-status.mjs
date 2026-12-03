/**
 * PICKLE AI VILLAGE — 업무 지시 상태 모델 (RC1)
 *
 * 기존 `/messages` 방의 `status` 값은 Pickle Office(대시보드)가 쓰던 값 그대로입니다.
 *  - 화면(대시보드)·감시 워커가 쓰는 값: `pending` → `received`/`seen`/`reading` → `working`/`running` → `answered`/`done`, 실패 `error`/`failed`
 *  - 답장 메시지는 `sent`(지시가 아니라 회신 본문)
 *
 * 이 모듈은 새 저장소·새 상태를 만들지 않고, **그 값을 네 단계로만 묶어** 화면과 검사가 같은 해석을 쓰게 합니다.
 *   ① 저장(saved)   — 방에 저장됨. 직원이 아직 집어 가지 않음 (`pending`)
 *   ② 직원 수신(received) — 직원(실행 워커)이 읽음 (`received`·`seen`·`reading`)
 *   ③ 실행(working) — 지시 수행 중 (`working`·`running`·`in_progress`)
 *   ④ 회신(answered) — 회신까지 남김 (`answered`·`done`·`completed`·`replied`)
 * 실패(`error`·`failed`)는 단계가 아니라 **멈춤**으로 따로 표시합니다.
 */

export const DIRECTIVE_STAGE = Object.freeze({
  SAVED: 'saved',
  RECEIVED: 'received',
  WORKING: 'working',
  ANSWERED: 'answered',
  ERROR: 'error'
});

/** 화면 단계 막대 순서 (실패는 막대 밖) */
export const DIRECTIVE_STAGES = Object.freeze([
  Object.freeze({ key: 'saved', label: '저장' }),
  Object.freeze({ key: 'received', label: '수신' }),
  Object.freeze({ key: 'working', label: '실행' }),
  Object.freeze({ key: 'answered', label: '회신' })
]);

const SAVED = Object.freeze({ stage: 'saved', label: '저장됨', index: 0, tone: 'saved', terminal: false });
const RECEIVED = Object.freeze({ stage: 'received', label: '직원 수신', index: 1, tone: 'received', terminal: false });
const WORKING = Object.freeze({ stage: 'working', label: '실행 중', index: 2, tone: 'working', terminal: false });
const ANSWERED = Object.freeze({ stage: 'answered', label: '회신 완료', index: 3, tone: 'answered', terminal: true });
const ERROR = Object.freeze({ stage: 'error', label: '오류', index: 2, tone: 'error', terminal: true });

const TABLE = Object.freeze({
  pending: SAVED,
  saved: SAVED,
  queued: SAVED,
  '': SAVED,
  received: RECEIVED,
  seen: RECEIVED,
  reading: RECEIVED,
  delivered: RECEIVED,
  working: WORKING,
  running: WORKING,
  in_progress: WORKING,
  answered: ANSWERED,
  done: ANSWERED,
  completed: ANSWERED,
  replied: ANSWERED,
  error: ERROR,
  failed: ERROR
});

/**
 * 원본 `status` → 네 단계.
 * `sent`(답장)와 모르는 값은 지시 단계가 아니므로 `null` 을 돌려줍니다.
 */
export function directiveStatus(raw) {
  const key = String(raw ?? '').trim().toLowerCase();
  if (key === 'sent') return null;
  return TABLE[key] ?? null;
}

/** 지시 메시지인가 — 멘션이 있고 답장이 아닌 메시지(대시보드 상태 칩과 같은 기준).
 *  `sent` 는 답장·직원 보고 본문이라 지시가 아니다 — 예전에는 이 값이 '저장'으로 집계되어
 *  처리 끝난 직원 간 지시가 '회신 대기'에 영원히 남았습니다(2026-12-03 카운터 대조). */
export function isDirective(message) {
  if (!message || typeof message !== 'object') return false;
  if (message.replyTo) return false;
  if (String(message.status ?? '').trim().toLowerCase() === 'sent') return false;
  return Array.isArray(message.mentions) && message.mentions.length > 0;
}

/** 지시 상태(모르는 값·빈 값은 '저장됨'으로 본다 — 아직 아무도 집어 가지 않은 상태). */
export function statusOf(message) {
  return directiveStatus(message?.status) ?? SAVED;
}

/**
 * 지시 단계별 집계 — 회신 대기(open) = 저장+수신+실행.
 *
 * 2026-12-03 카운터 대조(저장3·수신0·실행0·회신216) 후 보완:
 *  · 답장(`replyTo`)이 실제로 달린 지시는 status 가 `pending`/빈값이어도 **회신으로 센다**.
 *    (직원이 답만 남기고 상태를 PATCH 하지 않은 경우가 있어 화면과 실제가 어긋났습니다.)
 *    단, 직원이 남긴 `received`/`working` 상태가 있으면 그 상태를 우선합니다 — 답장 하나로 진행 중 업무를 닫지 않습니다.
 *  · 24시간 넘게 상태가 바뀌지 않은 미종료 지시는 `stale` 로 따로 세고 `open` 에서 뺍니다.
 *    (처리된 지시가 '회신 대기'에 계속 쌓이지 않게 — 상태는 지어내지 않고 '지연'으로만 표시)
 *  · `sent` 본문은 지시가 아니므로 처음부터 세지 않습니다.
 * 반환값은 항상 같은 키를 가집니다: total·saved·received·working·answered·error·stale·open.
 */
export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function directiveCounts(messages = [], options = {}) {
  const out = { total: 0, saved: 0, received: 0, working: 0, answered: 0, error: 0, stale: 0, open: 0 };
  const list = Array.isArray(messages) ? messages : [];
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const staleMs = Number.isFinite(options.staleMs) ? options.staleMs : STALE_AFTER_MS;
  /* 답장이 달린 지시 키 — 상태 필드가 아니라 실제 회신 증거로 대조한다. */
  const repliedTo = new Set();
  list.forEach(message => {
    if (message && typeof message === 'object' && message.replyTo) repliedTo.add(String(message.replyTo));
  });
  list.forEach(message => {
    if (!isDirective(message)) return;
    let status = statusOf(message);
    if (status.stage === 'saved' && repliedTo.has(String(message.key ?? ''))) status = ANSWERED;
    out.total += 1;
    out[status.stage] = (out[status.stage] || 0) + 1;
    const created = Number(message.createdAt);
    const unknownAge = !Number.isFinite(created) || created <= 0;
    const stale = !status.terminal && !unknownAge && (now - created) >= staleMs;
    if (stale) out.stale += 1;
    if (!status.terminal && !stale) out.open += 1;
  });
  return out;
}

/**
 * 새로 온 남의 메시지 수 — 대시보드의 `#chat-badge` 와 같은 기준(`senderId !== 'boss'`).
 * `seenAt`(마지막으로 채팅을 열어 본 시각, epoch ms) 이후 것만 셉니다.
 */
export function unreadCount(messages = [], seenAt = 0) {
  const since = Number(seenAt) || 0;
  return (Array.isArray(messages) ? messages : []).filter(message => {
    if (!message || typeof message !== 'object') return false;
    if (message.senderId === 'boss') return false;
    return (Number(message.createdAt) || 0) > since;
  }).length;
}
