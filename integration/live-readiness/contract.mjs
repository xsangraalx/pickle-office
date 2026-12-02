/**
 * FINAL-K01 | 실시간 지시 방(`/messages`) 라이브 계약 — 검증·정규화 전용
 *
 * 목적
 *  - `docs/chat-room.md` 의 필드 계약을 **코드로 고정**하고, 실제 RTDB 에 쌓인 메시지를
 *    읽기 전용으로 검사(audit)할 수 있게 합니다.
 *  - 새 채팅 엔진을 만들지 않습니다. 전송·상태 갱신은 기존 `index.html` 실시간 지시 방과
 *    `💬-실시간-지시-감시` 의 `rtdb.py` 가 그대로 합니다. 이 파일은 **판정만** 합니다.
 *
 * 이 파일이 정하는 것
 *  1) 화자·멘션·상태 어휘와 계약 별칭(`seen`→`received`, `running`→`working`, `failed`→`error`)
 *  2) 한 건의 계약 검사(`validateMessage`) — 오류(고쳐야 함)와 경고(기존 데이터 허용)를 나눕니다
 *  3) 수신 대상 계산(`recipientsOf`) — 개별·복수·전체, 답장 제외
 *  4) 지시 판정(`isDirective`) — 감시기와 **같은 조건**(pending · replyTo 없음 · 멘션 있음)
 *  5) 중복 방지 키(`dedupeKey`) — `id@ea<editedAt>@rc<retryCount>` (감시기 커서와 같은 규칙)
 *  6) 상태 전이(`canTransition`) — pending→received→working→done/error, error→pending(재시도)
 *  7) 라이브 감사(`audit`) — 최근 메시지 묶음의 상태 분포·레거시·이상 징후(본문 없이)
 *
 * 2026-12-02 실제 조회에서 확인한 레거시(경고로만 처리, 데이터 수정 없음)
 *  - 20건 중 11건은 `mentions` 필드가 없습니다(멘션 기능 이전). 감시기는 이 메시지를 집지 않습니다.
 *  - 답장 12건의 `target` 이 `"대표님"`, 1건이 `"전체"` 입니다. 계약 표기는 `""` / `"@전체"` 입니다.
 *
 * 비공개 값은 두지 않습니다. 메시지 본문을 반환·출력하지 않습니다(감사는 개수·코드만).
 */

export const CHAT_ROOM = 'pickle-office';
export const MESSAGE_VERSION = 1;
export const MAX_TEXT = 5000;
export const MAX_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = Math.floor(1.5 * 1024 * 1024);
export const MAX_REASON = 300;
export const STALE_PENDING_MS = 15 * 60 * 1000;
export const DUPLICATE_WINDOW_MS = 2000;

export const BOSS = Object.freeze({ senderId: 'boss', sender: '대표님' });
export const MENTION_ALL = '@전체';

/**
 * 채팅 화자 5명 + 대표님.
 *  - `senderId` 는 `/messages` 의 화자 ID 이고, `contractId` 는 공통 계약(Office·Data) ID 입니다.
 *  - `taskExecution` 은 Office 업무 스토어에 배정할 수 있는지입니다.
 *    `mungchi`(뭉치)는 화면·채팅에는 있지만 Office 업무 실행 권한이 없습니다(계약 그대로).
 *    **채팅 전달과 업무 실행 권한은 다릅니다** — 뭉치에게도 메시지는 전달됩니다.
 */
export const CHAT_STAFF = Object.freeze([
  Object.freeze({ senderId: 'gomdeng', contractId: 'gomdeng', name: '곰뎅', mention: '@곰뎅', taskExecution: true }),
  Object.freeze({ senderId: 'kkoomi', contractId: 'kkomi', name: '꼬미', mention: '@꼬미', taskExecution: true }),
  Object.freeze({ senderId: 'porori', contractId: 'porori', name: '포로리', mention: '@포로리', taskExecution: true }),
  Object.freeze({ senderId: 'mungchi', contractId: 'mungchi', name: '뭉치', mention: '@뭉치', taskExecution: false }),
  Object.freeze({ senderId: 'chati', contractId: 'chatty', name: '채티', mention: '@채티', taskExecution: true })
]);

export const SENDER_IDS = Object.freeze([BOSS.senderId, ...CHAT_STAFF.map(item => item.senderId)]);
export const MENTIONS = Object.freeze([...CHAT_STAFF.map(item => item.mention), MENTION_ALL]);
export const STAFF_SENDER_IDS = Object.freeze(CHAT_STAFF.map(item => item.senderId));

const STAFF_BY_SENDER = new Map(CHAT_STAFF.map(item => [item.senderId, item]));
const STAFF_BY_MENTION = new Map(CHAT_STAFF.map(item => [item.mention, item]));

export function chatStaff(senderId) {
  return STAFF_BY_SENDER.get(String(senderId)) ?? null;
}

export function staffByMention(mention) {
  return STAFF_BY_MENTION.get(String(mention)) ?? null;
}

/** 화자 ID → 화면 이름. 모르는 값은 null(화면은 `손님`으로 그립니다). */
export function senderNameOf(senderId) {
  if (senderId === BOSS.senderId) return BOSS.sender;
  return chatStaff(senderId)?.name ?? null;
}

/** 화면 이름 → 화자 ID (`대표님` → `boss`). */
export function senderIdOfName(name) {
  if (name === BOSS.sender) return BOSS.senderId;
  const found = CHAT_STAFF.find(item => item.name === name);
  return found?.senderId ?? null;
}

export const STATUS = Object.freeze({
  PENDING: 'pending',
  RECEIVED: 'received',
  WORKING: 'working',
  DONE: 'done',
  ANSWERED: 'answered',
  ERROR: 'error',
  SENT: 'sent'
});

/** 화면·감시기가 받아 주는 별칭(문서 `docs/chat-room.md` 상태표). */
export const STATUS_ALIASES = Object.freeze({
  seen: STATUS.RECEIVED,
  reading: STATUS.RECEIVED,
  running: STATUS.WORKING,
  failed: STATUS.ERROR
});

export const OPEN_STATUSES = Object.freeze([STATUS.PENDING, STATUS.RECEIVED, STATUS.WORKING]);
export const CLOSED_STATUSES = Object.freeze([STATUS.DONE, STATUS.ANSWERED, STATUS.ERROR]);
export const DIRECTIVE_STATUSES = Object.freeze(['', STATUS.PENDING]);

export function canonicalStatus(value) {
  const raw = String(value ?? '').trim();
  if (raw === '') return '';
  if (Object.values(STATUS).includes(raw)) return raw;
  return STATUS_ALIASES[raw] ?? null;
}

export function isClosedStatus(value) {
  return CLOSED_STATUSES.includes(canonicalStatus(value));
}

/** 멘션 목록 — 배열이 아니면 빈 배열(레거시 메시지). */
export function mentionsOf(message) {
  const value = message?.mentions;
  return Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
}

/** 멘션 → 계약 `target` 표기. 첫 직원 멘션, 없으면 `@전체`, 멘션이 없으면 `''`. */
export function deriveTarget(mentions) {
  const list = Array.isArray(mentions) ? mentions.filter(item => typeof item === 'string') : [];
  const first = list.find(item => item !== MENTION_ALL);
  if (first) return first;
  return list.includes(MENTION_ALL) ? MENTION_ALL : '';
}

/**
 * 이 메시지를 받아야 하는 직원들.
 *  - 답장(`replyTo` 있음)은 **아무도 받지 않습니다**(감시 대상 아님).
 *  - `@전체` 는 5명 전원, 개별/복수 멘션은 그 직원만.
 *  - `@전체` 와 개별 멘션이 함께 있으면 전원(중복 없이).
 */
export function recipientsOf(message) {
  if (!message || typeof message !== 'object') return Object.freeze({ staff: Object.freeze([]), all: false });
  if (message.replyTo) return Object.freeze({ staff: Object.freeze([]), all: false });
  const mentions = mentionsOf(message);
  const all = mentions.includes(MENTION_ALL);
  const explicit = mentions.map(mention => staffByMention(mention)?.senderId).filter(Boolean);
  const staff = all ? [...STAFF_SENDER_IDS] : [...new Set(explicit)];
  return Object.freeze({ staff: Object.freeze(staff), all });
}

export function isReply(message) {
  return Boolean(message && typeof message === 'object' && message.replyTo);
}

/**
 * 감시기가 집어 가는 지시인가 — `💬-실시간-지시-감시` 의 `check.sh` 와 같은 조건.
 * `senderId` 는 보지 않습니다(화면에서 말하는 사람을 잘못 골라도 지시는 지시).
 */
export function isDirective(message) {
  if (!message || typeof message !== 'object') return false;
  if (message.replyTo) return false;
  const status = canonicalStatus(message.status);
  if (status !== STATUS.PENDING) return false;
  return mentionsOf(message).length > 0;
}

/** 중복 처리 방지 키 — 같은 메시지라도 수정(editedAt)·재시도(retryCount)가 바뀌면 새 지시. */
export function dedupeKey(id, message) {
  const editedAt = Number.isFinite(message?.editedAt) ? message.editedAt : 0;
  const retry = Number.isFinite(message?.retryCount) ? message.retryCount : 0;
  return `${String(id)}@ea${editedAt}@rc${retry}`;
}

const TRANSITIONS = Object.freeze({
  '': Object.freeze([STATUS.PENDING]),
  [STATUS.PENDING]: Object.freeze([STATUS.RECEIVED, STATUS.WORKING, STATUS.DONE, STATUS.ERROR]),
  [STATUS.RECEIVED]: Object.freeze([STATUS.WORKING, STATUS.DONE, STATUS.ERROR]),
  [STATUS.WORKING]: Object.freeze([STATUS.DONE, STATUS.ANSWERED, STATUS.ERROR]),
  [STATUS.ERROR]: Object.freeze([STATUS.PENDING]),
  [STATUS.DONE]: Object.freeze([]),
  [STATUS.ANSWERED]: Object.freeze([]),
  [STATUS.SENT]: Object.freeze([])
});

/** 상태 전이 허용 여부. 모르는 상태는 허용하지 않습니다. */
export function canTransition(from, to) {
  const a = canonicalStatus(from);
  const b = canonicalStatus(to);
  if (a === null) return { ok: false, reason: 'UNKNOWN_FROM_STATUS' };
  if (b === null || b === '') return { ok: false, reason: 'UNKNOWN_TO_STATUS' };
  const allowed = TRANSITIONS[a] ?? [];
  return allowed.includes(b)
    ? { ok: true, from: a, to: b }
    : { ok: false, reason: 'TRANSITION_NOT_ALLOWED', from: a, to: b, allowed: [...allowed] };
}

function issue(code, field, detail = null) {
  return detail === null ? { code, field } : { code, field, detail };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function attachmentBytes(attachments) {
  return attachments.reduce((sum, item) => sum + (Number.isFinite(item?.size) ? item.size : 0), 0);
}

/**
 * 한 건 계약 검사.
 *  - `errors`: 계약을 어긴 값. **새 메시지를 만들거나 넘길 때는 이게 있으면 안 됩니다.**
 *  - `warnings`: 기존 데이터에 실제로 있는 레거시(경고). 감사에서만 씁니다.
 *  - `normalized`: 판정에 쓰는 정규화 값(상태·target·멘션).
 *
 * @param {object} message `/messages/{id}` 한 건
 * @param {{id?: string|null, now?: number}} [options]
 */
export function validateMessage(message, { id = null, now = Date.now() } = {}) {
  const errors = [];
  const warnings = [];

  if (!isPlainObject(message)) {
    return { ok: false, errors: [issue('NOT_AN_OBJECT', 'message')], warnings, normalized: null };
  }

  const senderId = message.senderId;
  if (typeof senderId !== 'string' || senderId === '') {
    errors.push(issue('MISSING_SENDER_ID', 'senderId'));
  } else if (!SENDER_IDS.includes(senderId)) {
    errors.push(issue('UNKNOWN_SENDER_ID', 'senderId'));
  }

  if (message.sender !== undefined) {
    if (typeof message.sender !== 'string' || message.sender === '') {
      errors.push(issue('SENDER_NOT_STRING', 'sender'));
    } else {
      const expected = senderNameOf(senderId);
      if (expected && message.sender !== expected) {
        errors.push(issue('SENDER_MISMATCH', 'sender', { sender: message.sender, expected }));
      }
    }
  } else {
    warnings.push(issue('MISSING_SENDER_NAME', 'sender'));
  }

  if (typeof message.text !== 'string') {
    errors.push(issue('TEXT_NOT_STRING', 'text'));
  } else if (message.text.length > MAX_TEXT) {
    errors.push(issue('TEXT_TOO_LONG', 'text', { length: message.text.length, max: MAX_TEXT }));
  }

  const status = canonicalStatus(message.status);
  if (status === null) {
    errors.push(issue('UNKNOWN_STATUS', 'status'));
  } else if (status === '') {
    warnings.push(issue('MISSING_STATUS', 'status'));
  } else if (normalizeStatusAlias(message.status) !== status) {
    warnings.push(issue('STATUS_ALIAS', 'status', { value: message.status, canonical: status }));
  }

  let mentions = [];
  if (message.mentions === undefined) {
    warnings.push(issue('LEGACY_NO_MENTIONS', 'mentions'));
  } else if (!Array.isArray(message.mentions)) {
    errors.push(issue('MENTIONS_NOT_ARRAY', 'mentions'));
  } else {
    mentions = message.mentions.filter(item => typeof item === 'string');
    if (mentions.length !== message.mentions.length) {
      errors.push(issue('MENTION_NOT_STRING', 'mentions'));
    }
    for (const mention of mentions) {
      if (!MENTIONS.includes(mention)) errors.push(issue('UNKNOWN_MENTION', 'mentions', { mention }));
    }
  }

  let target = typeof message.target === 'string' ? message.target : null;
  if (message.target !== undefined && target === null) {
    errors.push(issue('TARGET_NOT_STRING', 'target'));
  }
  if (target !== null) {
    if (target === '대표님' || target === '전체') {
      warnings.push(issue('LEGACY_TARGET', 'target', { value: target }));
    } else if (target !== '' && !MENTIONS.includes(target)) {
      errors.push(issue('UNKNOWN_TARGET', 'target', { value: target }));
    }
  }

  if (message.replyTo !== undefined && message.replyTo !== null) {
    if (typeof message.replyTo !== 'string') {
      errors.push(issue('REPLY_TO_NOT_STRING', 'replyTo'));
    } else if (message.replyTo.length > 64) {
      errors.push(issue('REPLY_TO_TOO_LONG', 'replyTo', { length: message.replyTo.length }));
    }
  }

  if (!Number.isFinite(message.createdAt)) {
    errors.push(issue('MISSING_CREATED_AT', 'createdAt'));
  }

  if (message.room !== undefined && message.room !== CHAT_ROOM) {
    warnings.push(issue('ROOM_MISMATCH', 'room', { value: message.room }));
  }
  if (message.v !== undefined && message.v !== MESSAGE_VERSION) {
    warnings.push(issue('VERSION_MISMATCH', 'v', { value: message.v }));
  }

  if (message.attachments !== undefined) {
    if (!Array.isArray(message.attachments)) {
      errors.push(issue('ATTACHMENTS_NOT_ARRAY', 'attachments'));
    } else {
      if (message.attachments.length > MAX_ATTACHMENTS) {
        errors.push(issue('ATTACHMENT_COUNT', 'attachments', { count: message.attachments.length, max: MAX_ATTACHMENTS }));
      }
      for (const [index, item] of message.attachments.entries()) {
        if (!isPlainObject(item)) {
          errors.push(issue('ATTACHMENT_NOT_OBJECT', `attachments/${index}`));
          continue;
        }
        if (typeof item.name !== 'string' || item.name.length > 120) errors.push(issue('ATTACHMENT_NAME', `attachments/${index}/name`));
        if (typeof item.type !== 'string' || item.type.length > 80) errors.push(issue('ATTACHMENT_TYPE', `attachments/${index}/type`));
        if (!Number.isFinite(item.size) || item.size < 0) errors.push(issue('ATTACHMENT_SIZE', `attachments/${index}/size`));
        if (item.kind !== 'image' && item.kind !== 'file') errors.push(issue('ATTACHMENT_KIND', `attachments/${index}/kind`));
        if (typeof item.dataUrl !== 'string') errors.push(issue('ATTACHMENT_DATA_URL', `attachments/${index}/dataUrl`));
      }
      if (attachmentBytes(message.attachments) > MAX_ATTACHMENT_BYTES) {
        errors.push(issue('ATTACHMENT_TOO_LARGE', 'attachments', { bytes: attachmentBytes(message.attachments), max: MAX_ATTACHMENT_BYTES }));
      }
      if (typeof message.text === 'string' && message.text.trim() === '' && message.attachments.length === 0) {
        warnings.push(issue('EMPTY_MESSAGE', 'text'));
      }
    }
  }

  if (message.replyTo && status !== STATUS.SENT) {
    warnings.push(issue('REPLY_WITHOUT_SENT_STATUS', 'status'));
  }

  const contractTarget = mentions.length > 0 ? deriveTarget(mentions) : '';
  if (target !== null && target !== '' && target !== '대표님' && target !== '전체' && mentions.length > 0 && target !== contractTarget) {
    warnings.push(issue('TARGET_MISMATCH', 'target', { target, expected: contractTarget }));
  }

  if (isDirective(message) && Number.isFinite(message.createdAt) && now - message.createdAt > STALE_PENDING_MS) {
    warnings.push(issue('STALE_PENDING', 'status', { ageMs: now - message.createdAt }));
  }

  return {
    ok: errors.length === 0,
    id,
    errors,
    warnings,
    normalized: {
      senderId: typeof senderId === 'string' ? senderId : null,
      status,
      mentions: [...mentions],
      target: target === '대표님' || target === '전체' ? contractTarget : (target ?? contractTarget),
      recipients: recipientsOf({ ...message, mentions }).staff
    }
  };
}

function normalizeStatusAlias(value) {
  const raw = String(value ?? '').trim();
  return Object.values(STATUS).includes(raw) ? raw : (STATUS_ALIASES[raw] ?? raw);
}

/**
 * 메시지 묶음 감사 — **본문을 돌려주지 않습니다.** 개수·코드·대상만.
 * `messagesById` 는 `GET /messages.json` 결과 그대로(객체)입니다.
 */
export function audit(messagesById, { now = Date.now(), complete = true } = {}) {
  const entries = Object.entries(isPlainObject(messagesById) ? messagesById : {});
  const byStatus = {};
  const bySender = {};
  const anomalyCounts = {};
  const anomalies = [];
  const pendingByRecipient = {};
  const pending = [];
  const ids = new Set(entries.map(([id]) => id));
  let missingMentions = 0;
  let legacyTarget = 0;
  let orphanReplies = 0;

  const bump = (map, key) => { map[key] = (map[key] ?? 0) + 1; };
  const flag = (id, code, detail = null) => {
    bump(anomalyCounts, code);
    if (anomalies.length < 200) anomalies.push(detail ? { id, code, detail } : { id, code });
  };

  for (const [id, message] of entries) {
    const report = validateMessage(message, { id, now });
    const status = report.normalized?.status || '(none)';
    bump(byStatus, status || '(none)');
    bump(bySender, typeof message?.senderId === 'string' ? message.senderId : '(none)');

    for (const error of report.errors) flag(id, error.code);
    for (const warning of report.warnings) {
      flag(id, warning.code);
      if (warning.code === 'LEGACY_NO_MENTIONS') missingMentions += 1;
      if (warning.code === 'LEGACY_TARGET') legacyTarget += 1;
    }

    if (complete && message?.replyTo && !ids.has(message.replyTo)) {
      orphanReplies += 1;
      flag(id, 'ORPHAN_REPLY', { replyTo: message.replyTo });
    }

    if (isDirective(message)) {
      const recipients = recipientsOf(message);
      pending.push({
        id,
        senderId: message.senderId ?? null,
        mentions: mentionsOf(message),
        recipients: [...recipients.staff],
        createdAt: Number.isFinite(message.createdAt) ? message.createdAt : null
      });
      for (const staffId of recipients.staff) bump(pendingByRecipient, staffId);
    }
  }

  // 같은 발신자가 2초 안에 같은 본문을 두 번 보낸 경우(네트워크 재전송 등) — 본문은 담지 않습니다.
  const recent = new Map();
  for (const [id, message] of entries) {
    if (!message || typeof message.text !== 'string' || message.replyTo) continue;
    const key = `${message.senderId ?? ''}|${message.text}`;
    const at = Number.isFinite(message.createdAt) ? message.createdAt : null;
    const previous = recent.get(key);
    if (previous !== undefined && at !== null && Math.abs(at - previous) <= DUPLICATE_WINDOW_MS) {
      flag(id, 'DUPLICATE_SENDER_TEXT');
    }
    if (at !== null) recent.set(key, at);
  }

  return {
    total: entries.length,
    byStatus,
    bySender,
    pending,
    pendingByRecipient,
    anomalies,
    anomalyCounts,
    legacy: { missingMentions, legacyTarget, orphanReplies }
  };
}
