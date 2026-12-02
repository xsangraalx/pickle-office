/**
 * FINAL-K01 | RTDB 규칙 변경안 생성기 + 같은 규칙의 로컬 검사기
 *
 * 규칙안과 로컬 검사가 **같은 표(MESSAGE_FIELD_SPECS)** 에서 나옵니다.
 *  - `buildRulesProposal()` → `rules/live-readiness-rules.proposal.json` (콘솔에 **추가**할 조각)
 *  - `checkPatch()` → 화면·워커가 실제로 쓰는 patch 객체를 같은 기준으로 미리 검사(테스트용)
 * 그래서 규칙 JSON 과 테스트가 서로 갈라지지 않습니다(드리프트 테스트로 고정).
 *
 * 이 파일이 바꾸지 않는 것
 *  - `/messages` 의 `.read`·`.write` 표현식은 콘솔에 이미 있는 값과 **완전히 같습니다**(약화 없음).
 *  - 기존 운영 노드(`meta`·`learningHub`·`syncRequests`)의 읽기·쓰기 권한.
 *  - 데이터·업무 모듈 소스. 여기는 규칙안과 검사만 있습니다.
 *
 * 2026-12-02 대표님·포로리 협의 반영
 *  - `senderId === 'boss'` 는 **허용 3계정 중 어느 계정으로 로그인해도** 발신할 수 있습니다.
 *    (대표님이 여러 계정을 쓰므로 소유자 1개 UID 로 좁히지 않습니다. 허용 계정 밖은 `.write` 에서 이미 차단.)
 *  - 첨부 전용 메시지의 `text: ""` 를 허용합니다.
 *  - `PATCH`(상태·재시도·수정)·`DELETE`(한 건·방 전체)와 호환됩니다.
 *    → 필드별 `.validate` 만 두고, 노드 전체를 요구하는 `.validate` 는 두지 않습니다.
 *    → 삭제는 `.write` 로만 판정되고 `.validate` 는 값이 있을 때만 평가됩니다.
 */

import { CHAT_ROOM, MESSAGE_VERSION, MAX_TEXT, MAX_ATTACHMENTS, MAX_REASON } from './contract.mjs';

export const DEFAULT_ALLOWED_EMAILS = Object.freeze(['<ALLOWED_EMAIL_1>', '<ALLOWED_EMAIL_2>', '<ALLOWED_EMAIL_3>']);
export const DEFAULT_OWNER_UID = '<OWNER_UID>';
export const RULES_GENERATED_ON = '2026-12-02';

/** 콘솔에 이미 있는 허용 계정 표현식 — 이 문자열은 바뀌지 않습니다. */
export function allowlistExpression(emails = DEFAULT_ALLOWED_EMAILS) {
  const parts = emails.map(email => `auth.token.email === '${email}'`).join(' || ');
  return `auth != null && auth.token.email_verified === true && (${parts})`;
}

function bossEmailExpression(emails = DEFAULT_ALLOWED_EMAILS) {
  return emails.map(email => `auth.token.email === '${email}'`).join(' || ');
}

const STATUS_RULE = 'pending|received|working|answered|done|error|sent|seen|reading|running|failed';
const MENTION_RULE = '곰뎅|꼬미|포로리|뭉치|채티|전체';
const SENDER_ID_RULE = 'boss|gomdeng|kkoomi|porori|mungchi|chati';
const SENDER_NAME_RULE = '대표님|곰뎅|꼬미|포로리|뭉치|채티';

/**
 * 필드별 표.
 *  - `rule(ctx)` 는 콘솔 규칙 문자열입니다.
 *  - `check(value, ctx)` 는 같은 판정을 JS 로 옮긴 것입니다(테스트·사전 검사).
 *  - `null` 값(삭제)은 검사하지 않습니다 — 규칙도 삭제에는 평가되지 않습니다.
 */
export const MESSAGE_FIELD_SPECS = Object.freeze([
  {
    path: 'sender',
    rule: () => `newData.isString() && newData.val().matches(/^(${SENDER_NAME_RULE})$/) && (` +
      `(newData.val() === '대표님' && newData.parent().child('senderId').val() === 'boss') || ` +
      `(newData.val() === '곰뎅' && newData.parent().child('senderId').val() === 'gomdeng') || ` +
      `(newData.val() === '꼬미' && newData.parent().child('senderId').val() === 'kkoomi') || ` +
      `(newData.val() === '포로리' && newData.parent().child('senderId').val() === 'porori') || ` +
      `(newData.val() === '뭉치' && newData.parent().child('senderId').val() === 'mungchi') || ` +
      `(newData.val() === '채티' && newData.parent().child('senderId').val() === 'chati'))`,
    check: (value, ctx) => {
      const pairs = { 대표님: 'boss', 곰뎅: 'gomdeng', 꼬미: 'kkoomi', 포로리: 'porori', 뭉치: 'mungchi', 채티: 'chati' };
      return typeof value === 'string' && pairs[value] !== undefined && ctx?.senderId === pairs[value];
    }
  },
  {
    path: 'senderId',
    rule: ({ emails }) => `newData.isString() && newData.val().matches(/^(${SENDER_ID_RULE})$/) && ` +
      `(newData.val() !== 'boss' || ${bossEmailExpression(emails)})`,
    check: (value, ctx) => {
      if (typeof value !== 'string' || !new RegExp(`^(${SENDER_ID_RULE})$`).test(value)) return false;
      if (value !== 'boss') return true;
      return ctx?.auth?.emailVerified === true && ctx?.allowedEmails?.includes(ctx?.auth?.email);
    }
  },
  {
    path: 'text',
    rule: () => `newData.isString() && newData.val().length <= ${MAX_TEXT}`,
    check: value => typeof value === 'string' && value.length <= MAX_TEXT
  },
  {
    path: 'status',
    rule: () => `newData.isString() && newData.val().matches(/^(${STATUS_RULE})$/)`,
    check: value => typeof value === 'string' && new RegExp(`^(${STATUS_RULE})$`).test(value)
  },
  {
    path: 'target',
    rule: () => `newData.isString() && (newData.val() === '' || newData.val().matches(/^@(${MENTION_RULE})$/))`,
    check: value => typeof value === 'string' && (value === '' || new RegExp(`^@(${MENTION_RULE})$`).test(value))
  },
  {
    path: 'replyTo',
    rule: () => 'newData.isString() && newData.val().length <= 64',
    check: value => typeof value === 'string' && value.length <= 64
  },
  {
    path: 'createdAt',
    rule: () => 'newData.isNumber()',
    check: value => typeof value === 'number' && Number.isFinite(value)
  },
  {
    path: 'createdAtISO',
    rule: () => 'newData.isString() && newData.val().length <= 32',
    check: value => typeof value === 'string' && value.length <= 32
  },
  {
    path: 'editedAt',
    rule: () => 'newData.isNumber()',
    check: value => typeof value === 'number' && Number.isFinite(value)
  },
  {
    path: 'editedAtISO',
    rule: () => 'newData.isString() && newData.val().length <= 32',
    check: value => typeof value === 'string' && value.length <= 32
  },
  {
    path: 'completedAtISO',
    rule: () => 'newData.isString() && newData.val().length <= 32',
    check: value => typeof value === 'string' && value.length <= 32
  },
  {
    path: 'retryCount',
    rule: () => 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 100',
    check: value => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100
  },
  {
    path: 'retriedAt',
    rule: () => 'newData.isNumber()',
    check: value => typeof value === 'number' && Number.isFinite(value)
  },
  {
    path: 'errorReason',
    rule: () => `newData.isString() && newData.val().length <= ${MAX_REASON}`,
    check: value => typeof value === 'string' && value.length <= MAX_REASON
  },
  {
    path: 'assignedTo',
    rule: () => 'newData.isString() && newData.val().matches(/^(gomdeng|kkoomi|porori|mungchi|chati)$/)',
    check: value => typeof value === 'string' && /^(gomdeng|kkoomi|porori|mungchi|chati)$/.test(value)
  },
  {
    path: 'room',
    rule: () => `newData.val() === '${CHAT_ROOM}'`,
    check: value => value === CHAT_ROOM
  },
  {
    path: 'v',
    rule: () => `newData.val() === ${MESSAGE_VERSION}`,
    check: value => value === MESSAGE_VERSION
  },
  {
    path: 'attachmentsV',
    rule: () => 'newData.val() === 1',
    check: value => value === 1
  }
]);

/** 멘션 배열의 각 원소(`/messages/$id/mentions/$m`). */
export const MENTION_ITEM_SPEC = Object.freeze({
  path: 'mentions/$m',
  rule: () => `newData.isString() && newData.val().matches(/^@(${MENTION_RULE})$/)`,
  check: value => typeof value === 'string' && new RegExp(`^@(${MENTION_RULE})$`).test(value)
});

/** 첨부 한 건(`/messages/$id/attachments/$i`). */
export const ATTACHMENT_SPECS = Object.freeze([
  { path: 'name', rule: () => 'newData.isString() && newData.val().length <= 120', check: value => typeof value === 'string' && value.length <= 120 },
  { path: 'type', rule: () => 'newData.isString() && newData.val().length <= 80', check: value => typeof value === 'string' && value.length <= 80 },
  { path: 'size', rule: () => 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 2097152', check: value => typeof value === 'number' && value >= 0 && value <= 2 * 1024 * 1024 },
  { path: 'kind', rule: () => "newData.val() === 'image' || newData.val() === 'file'", check: value => value === 'image' || value === 'file' },
  { path: 'dataUrl', rule: () => 'newData.isString() && newData.val().length <= 2100000', check: value => typeof value === 'string' && value.length <= 2100000 }
]);

function fieldValidators(ctx) {
  const fields = {};
  for (const spec of MESSAGE_FIELD_SPECS) {
    fields[spec.path] = { '.validate': spec.rule(ctx) };
  }
  fields.mentions = { $m: { '.validate': MENTION_ITEM_SPEC.rule(ctx) } };
  const attachment = {};
  for (const spec of ATTACHMENT_SPECS) attachment[spec.path] = { '.validate': spec.rule(ctx) };
  fields.attachments = { $i: attachment };
  return fields;
}

/**
 * 콘솔의 현재 `messages` 노드에 **추가**할 조각.
 * `.read`·`.write`·`.indexOn` 은 현재 값 그대로이고, `$msgId` 아래 필드 검사만 새로 생깁니다.
 */
export function buildMessagesFragment({ emails = DEFAULT_ALLOWED_EMAILS } = {}) {
  return {
    '.read': allowlistExpression(emails),
    '.write': allowlistExpression(emails),
    '.indexOn': ['createdAt'],
    $msgId: fieldValidators({ emails })
  };
}

/** AI Village 읽기 전용 조각(`integration/access-control/rules/village-rules.proposal.json` 와 같은 값). */
export function buildVillageFragment({ emails = DEFAULT_ALLOWED_EMAILS } = {}) {
  return {
    '.read': allowlistExpression(emails),
    '.write': false,
    design: { '.read': allowlistExpression(emails), '.write': false },
    meta: { '.read': allowlistExpression(emails), '.write': false }
  };
}

/** 개인 전용 조각 — 소유자 UID 하나만 읽기, 쓰기는 워커(서비스 계정)만. */
export function buildPrivateFragment({ ownerUid = DEFAULT_OWNER_UID } = {}) {
  const rule = `auth != null && auth.uid === '${ownerUid}'`;
  return {
    '.read': rule,
    '.write': false,
    mandalart: { '.read': rule, '.write': false },
    metrics: { '.read': rule, '.write': false },
    meta: { '.read': rule, '.write': false }
  };
}

/**
 * 현황판 데이터 — 브라우저는 읽기만 합니다(쓰기는 서비스 계정 워커가 규칙을 우회).
 * 예외 하나: 화면의 주간 일정 숨김 토글이 `/officeData/weeklyScheduleHidden` 에 씁니다.
 */
export function buildOfficeDataFragment({ emails = DEFAULT_ALLOWED_EMAILS } = {}) {
  return {
    '.read': allowlistExpression(emails),
    '.write': false,
    weeklyScheduleHidden: { '.write': allowlistExpression(emails) }
  };
}

/** 동기화 상태 — 화면은 읽기만, 쓰기는 워커만. */
export function buildSyncStateFragment({ emails = DEFAULT_ALLOWED_EMAILS } = {}) {
  return {
    '.read': allowlistExpression(emails),
    '.write': false
  };
}

/**
 * 콘솔에 붙일 **추가 조각**(전체 규칙이 아닙니다).
 * `meta`·`learningHub`·`syncRequests` 는 지금 규칙 그대로라 여기에 넣지 않습니다(덮어쓰기 방지).
 */
export function buildRulesProposal({ emails = DEFAULT_ALLOWED_EMAILS, ownerUid = DEFAULT_OWNER_UID } = {}) {
  return {
    _상태: '제안(PROPOSAL) — Firebase 콘솔에 반영하지 않았습니다. 반영은 대표님 승인 후에만 합니다.',
    _생성: `integration/live-readiness/scripts/build-rules-proposal.mjs · ${RULES_GENERATED_ON}`,
    _원칙: [
      '이 파일은 전체 규칙이 아니라 현재 규칙의 rules 객체 안에 **추가**할 조각입니다. 통째로 붙여 넣으면 기존 운영 노드가 사라집니다.',
      '기존 .read·.write 표현식은 콘솔 값과 같습니다(약화 없음). /messages 는 필드별 .validate 만 새로 생깁니다.',
      '워커(rtdb.py, 서비스 계정)는 규칙을 우회하므로 worker 전용 쓰기 권한을 브라우저에 주지 않습니다.',
      '삭제(DELETE)는 .write 로만 판정되고 .validate 는 값이 있을 때만 평가됩니다 — 기존 수정·재시도·삭제 기능과 호환.'
    ],
    _적용절차: [
      '1) 대표님 승인 (docs/APPROVALS.md 순서)',
      '2) Firebase 콘솔 → Realtime Database → 규칙에서 현재 JSON 전체를 복사해 파일로 보관(되돌리기용)',
      '3) 현재 rules 객체 안에 아래 messages·village·private·officeData·syncState 조각을 하나씩 추가 (다른 키는 그대로)',
      '4) <ALLOWED_EMAIL_1..3>·<OWNER_UID> 자리를 콘솔에서만 실제 값으로 교체 (저장소에는 원문을 두지 않음)',
      '5) 저장 → 비로그인 GET /messages.json 401 · /meta/lastMessageAt 200 · /village.json 401 · /private/mandalart.json 401 확인',
      '6) 허용 3계정 각각 로그인 → #chat 읽기·보내기·수정·재시도·삭제, 대화 전체 삭제 확인',
      '7) 문제가 있으면 2)의 JSON 을 붙여 넣어 1분 안에 복구 (docs/RULES-CHANGE-PLAN.md §4)'
    ],
    _주의: '학습(/learningHub)·동기화 요청(/syncRequests)·시각(/meta)은 이 조각에 없습니다 — 현재 규칙을 그대로 둡니다.',
    rules: {
      messages: buildMessagesFragment({ emails }),
      village: buildVillageFragment({ emails }),
      private: buildPrivateFragment({ ownerUid }),
      officeData: buildOfficeDataFragment({ emails }),
      syncState: buildSyncStateFragment({ emails })
    }
  };
}

/* ------------------------------------------------------------------ *
 * 로컬 검사기 — 콘솔에 넣기 전에 같은 기준으로 patch 를 검사합니다.
 * ------------------------------------------------------------------ */

function checkNested(field, value, ctx) {
  if (field === 'mentions') {
    if (!Array.isArray(value)) return { ok: false, field, reason: 'NOT_ARRAY' };
    for (const item of value) {
      if (!MENTION_ITEM_SPEC.check(item, ctx)) return { ok: false, field: `${field}[]`, reason: 'INVALID_MENTION' };
    }
    return { ok: true };
  }
  if (field === 'attachments') {
    if (!Array.isArray(value)) return { ok: false, field, reason: 'NOT_ARRAY' };
    if (value.length > MAX_ATTACHMENTS) return { ok: false, field, reason: 'TOO_MANY' };
    for (const item of value) {
      if (!item || typeof item !== 'object') return { ok: false, field, reason: 'NOT_OBJECT' };
      for (const spec of ATTACHMENT_SPECS) {
        if (item[spec.path] === undefined) continue;
        if (!spec.check(item[spec.path], ctx)) return { ok: false, field: `${field}.${spec.path}`, reason: 'INVALID' };
      }
    }
    return { ok: true };
  }
  return null;
}

/**
 * `/messages/{id}` 에 한 번 쓰는 patch 를 검사합니다.
 *  - `null`(삭제)은 통과합니다 — 규칙도 삭제에는 .validate 를 평가하지 않습니다.
 *  - 모르는 필드는 규칙과 같이 통과시킵니다(맵에 없는 키는 .validate 가 없음).
 *  - `ctx.senderId` 는 같은 patch 안의 senderId, 또는 PATCH 처럼 sender 를 쓰지 않을 때 생략.
 */
export function checkPatch(patch, ctx = {}) {
  if (patch === null || patch === undefined) return { ok: true, checked: 0, failures: [] };
  if (typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, checked: 0, failures: [{ field: '(root)', reason: 'NOT_OBJECT' }] };
  const context = { ...ctx, senderId: patch.senderId ?? ctx.senderId };
  const failures = [];
  let checked = 0;

  for (const spec of MESSAGE_FIELD_SPECS) {
    if (!(spec.path in patch)) continue;
    checked += 1;
    if (spec.path === 'sender') {
      const value = patch.sender;
      const pairs = { 대표님: 'boss', 곰뎅: 'gomdeng', 꼬미: 'kkoomi', 포로리: 'porori', 뭉치: 'mungchi', 채티: 'chati' };
      const ok = typeof value === 'string' && pairs[value] !== undefined && context.senderId === pairs[value];
      if (!ok) failures.push({ field: 'sender', reason: 'SENDER_MISMATCH' });
      continue;
    }
    if (!spec.check(patch[spec.path], context)) failures.push({ field: spec.path, reason: 'INVALID' });
  }

  for (const field of ['mentions', 'attachments']) {
    if (!(field in patch)) continue;
    checked += 1;
    const nested = checkNested(field, patch[field], context);
    if (nested && !nested.ok) failures.push({ field: nested.field, reason: nested.reason });
  }

  return { ok: failures.length === 0, checked, failures };
}

/** 새 메시지 한 건(생성)의 필수 필드 + 필드 검사. */
export function checkNewMessage(message, ctx = {}) {
  const required = ['sender', 'senderId', 'text', 'createdAt', 'status', 'room', 'v'];
  const missing = required.filter(field => !(field in (message ?? {})));
  const patch = checkPatch(message, ctx);
  return { ok: missing.length === 0 && patch.ok, missing, failures: patch.failures, checked: patch.checked };
}

/* ================================================================== *
 * FINAL-K02 — 부모 `/messages/.write` 를 메시지 단위로 내린 규칙안
 *
 * 왜: 부모에 허용 3계정 `.write` 가 있으면 규칙이 자식에서 **취소되지 않습니다**(상속).
 *     그래서 지금은 허용 계정끼리 서로의 메시지를 고치고 지울 수 있습니다.
 * 방법: `.write` 를 `/messages/$msgId` 하나에만 두고, 작성자(`authorUid`) 기준으로 나눕니다.
 *     - 신규(`!data.exists()`): 허용 3계정 + 브라우저는 `senderId:'boss'` + `authorUid === auth.uid`
 *     - 수정·삭제(`data.exists()`): `data.authorUid === auth.uid` (작성자 본인만)
 *       → `authorUid` 가 없는 기존 메시지(레거시)는 어떤 브라우저 계정도 고치거나 지울 수 없습니다(보존).
 * AI 직원 발신·회신·상태 전이는 서비스 계정 워커(규칙 우회)가 맡습니다 — 브라우저는 직원 이름으로 쓰지 못합니다.
 * ================================================================== */

/** 작성 후 바뀌면 안 되는 필드. 규칙에서는 `(!data.exists() || newData.val() === data.val())` 로 검사합니다. */
export const IMMUTABLE_MESSAGE_FIELDS = Object.freeze(['sender', 'senderId', 'createdAt', 'authorUid']);

/** 브라우저가 남기는 로그인 계정 UID. 이름·ID 짝과 달리 **실제 세션 값**과 대조됩니다. */
export const AUTHOR_UID_SPEC = Object.freeze({
  path: 'authorUid',
  rule: () => 'newData.isString() && newData.val().length <= 128 && ' +
    '(!data.exists() ? newData.val() === auth.uid : newData.val() === data.val())',
  check: (value, ctx = {}) => typeof value === 'string' && value.length <= 128 && value.trim() !== '' &&
    (ctx.existingAuthorUid === undefined || ctx.existingAuthorUid === null
      ? value === ctx.auth?.uid
      : value === ctx.existingAuthorUid)
});

/** 콘솔의 `/messages/$msgId/.write` 표현식 (FINAL-K02). */
export function buildMessagesWriteExpression({ emails = DEFAULT_ALLOWED_EMAILS } = {}) {
  return 'auth != null && auth.token.email_verified === true && (' + bossEmailExpression(emails) + ') && (' +
    '!data.exists()' +
    " ? (newData.child('senderId').val() === 'boss' && newData.child('createdAt').isNumber() && newData.child('authorUid').val() === auth.uid)" +
    " : data.child('authorUid').val() === auth.uid)";
}

/**
 * `/messages` 노드를 **통째로 교체**하는 조각(FINAL-K02).
 *  - `.read`·`.indexOn` 은 현행 그대로.
 *  - `.write` 는 부모에 두지 않습니다(상속 문제 해결). 자식 `$msgId` 에만 둡니다.
 */
export function buildMessagesWriteScopeFragment({ emails = DEFAULT_ALLOWED_EMAILS } = {}) {
  const fields = {};
  for (const spec of MESSAGE_FIELD_SPECS) {
    const base = spec.rule({ emails });
    fields[spec.path] = {
      '.validate': IMMUTABLE_MESSAGE_FIELDS.includes(spec.path)
        ? `${base} && (!data.exists() || newData.val() === data.val())`
        : base
    };
  }
  fields.authorUid = { '.validate': AUTHOR_UID_SPEC.rule() };
  fields.mentions = { $m: { '.validate': MENTION_ITEM_SPEC.rule({ emails }) } };
  const attachment = {};
  for (const spec of ATTACHMENT_SPECS) attachment[spec.path] = { '.validate': spec.rule({ emails }) };
  fields.attachments = { $i: attachment };

  return {
    '.read': allowlistExpression(emails),
    '.indexOn': ['createdAt'],
    $msgId: { '.write': buildMessagesWriteExpression({ emails }), ...fields }
  };
}

/** 승인 요청용 FINAL-K02 규칙안 문서(콘솔에는 아직 반영하지 않았습니다). */
export function buildMessagesWriteScopeProposal({ emails = DEFAULT_ALLOWED_EMAILS } = {}) {
  return {
    _상태: '제안(PROPOSAL) FINAL-K02 — Firebase 콘솔에 반영하지 않았습니다. 반영은 대표님 승인 후 단일 담당자(포로리)가 합니다.',
    _생성: `integration/live-readiness/scripts/build-rules-proposal.mjs --write-scope · ${RULES_GENERATED_ON}`,
    _무엇: '`/messages` 노드를 통째로 교체하는 조각입니다. 부모 `.write` 를 없애고 `/messages/$msgId` 로 내려, 작성자(authorUid) 단위로 수정·삭제를 가립니다.',
    _현행: {
      '.read': '허용 3계정(이메일 해시 3개와 같은 계정)',
      '.write': '허용 3계정 — **부모에 있어 자식에서 취소 불가**(서로의 메시지 수정·삭제 가능)',
      '.indexOn': ['createdAt'],
      '$msgId': { '.validate': '1차 적용분(필수 필드·길이)만 있음 — 발신자 어휘·짝·상태 검사 없음' }
    },
    _변경: [
      "부모 `.write` 제거 → `$msgId/.write` 하나로 이동(허용 3계정 + 작성자 기준)",
      "신규 생성: `senderId === 'boss'` + `authorUid === auth.uid` (브라우저는 대표님 이름만, 계정 UID 를 함께 기록)",
      "수정·삭제: `data.authorUid === auth.uid` — 작성자 본인만. `authorUid` 없는 기존 메시지는 보존(수정·삭제 불가)",
      "필드별 `.validate` 추가: sender·senderId·text·status·target·mentions·replyTo·createdAt·editedAt·retryCount·errorReason·assignedTo·room·v·attachments",
      "`sender`·`senderId`·`createdAt`·`authorUid` 는 생성 후 불변(수정 요청 거부)",
      "`sender`↔`senderId` 짝은 **스키마 정합성 검사일 뿐 직원 인증이 아닙니다**. 직원 발신자 인증은 서비스 계정 워커 경로가 담당합니다."
    ],
    _영향: {
      'index.html #chat': [
        '보내기(POST): `authorUid` 를 보내도록 화면을 함께 갱신해야 합니다(현재 payload 에 없음 → 규칙 적용 시 403).',
        '재시도·수정·한 건 삭제: 자기 메시지(authorUid 일치)만 통과. 레거시 353건은 수정·삭제 불가.',
        '대화 전체 삭제(`DELETE /messages.json`): 부모 `.write` 가 없어져 차단됩니다 — 전체 삭제 비활성화 권고.'
      ],
      'AI Village (village-final)': [
        'POST payload 에 `authorUid` 포함(이번 통합에서 반영). UID 없으면 전송 중단.',
        '재시도 PATCH: 계약 전이표(error/failed→pending) 안에서만 허용.',
        '대화 전체 삭제: 같은 이유로 차단 — 설정의 전체 삭제는 사용하지 않도록 안내 필요.'
      ],
      '워커(rtdb.py·서비스 계정)': [
        '규칙을 우회하므로 영향 없음. 직원 답장·상태 PATCH 는 종전대로 동작합니다.',
        '워커가 만든 메시지는 `authorUid` 가 없어 브라우저에서 수정·삭제되지 않습니다(이력 보존).'
      ]
    },
    _적용절차: [
      '1) 대표님 승인 (화면 `authorUid` 반영과 같은 창에서 적용)',
      '2) Firebase 콘솔 → Realtime Database → 규칙에서 현재 JSON 전체 복사·보관(되돌리기용)',
      '3) 콘솔 `rules.messages` 노드를 이 파일의 `rules.messages` 로 교체 (다른 노드는 그대로)',
      '4) <ALLOWED_EMAIL_1..3> 을 콘솔에서만 실제 이메일로 교체 (저장소에는 해시·자리표시자만)',
      '5) 게시 → 허용 계정 3개 각각: 보내기 200 · 내 메시지 수정/삭제 200 · 남의 메시지 수정/삭제 403 · 비로그인 401',
      '6) 문제 시 2)의 JSON 붙여넣기로 1분 내 복구 (docs/RULES-CHANGE-PLAN.md §4)'
    ],
    _한계: [
      '이름·ID 짝 검사는 스키마 검사입니다. 브라우저가 `authorUid` 를 스스로 적으므로, 악성 클라이언트는 남의 UID 를 적을 수 없지만(규칙이 auth.uid 와 대조) 계정 자체가 뚫리면 작성자 구분도 뚫립니다.',
      '첨부 개수·합계 용량은 배열 길이를 셀 수 없어 화면·로컬 검사에서만 막습니다.',
      'AI 직원 발신자 인증은 규칙이 아니라 서비스 계정 경로 분리로 보장합니다.'
    ],
    rules: { messages: buildMessagesWriteScopeFragment({ emails }) }
  };
}

/* ------------------------------------------------------------------ *
 * FINAL-K02 로컬 검사기 — 콘솔에 넣기 전에 같은 판정을 JS 로 확인합니다.
 * ------------------------------------------------------------------ */

function scopeDeny(reason, detail = null) {
  return detail === null ? { ok: false, reason } : { ok: false, reason, detail };
}

/**
 * `/messages/$msgId` 한 번의 쓰기를 규칙과 같은 순서로 판정합니다.
 *  - `existing`: 지금 저장된 메시지(없으면 신규)
 *  - `next`: 쓰려는 결과(삭제면 `null`)
 *  - `auth`: `{ uid, email, emailVerified, allowedEmails }`
 */
export function checkWriteScope({ auth = null, existing = null, next = null } = {}) {
  const allowedEmails = Array.isArray(auth?.allowedEmails) ? auth.allowedEmails : DEFAULT_ALLOWED_EMAILS;
  if (!auth || auth.emailVerified !== true) return scopeDeny('UNAUTHENTICATED');
  if (!allowedEmails.includes(auth.email)) return scopeDeny('EMAIL_NOT_ALLOWED');
  if (typeof auth.uid !== 'string' || auth.uid === '') return scopeDeny('UID_MISSING');

  if (existing === null) {
    if (next === null) return scopeDeny('NOTHING_TO_WRITE');
    if (next.senderId !== 'boss') return scopeDeny('BROWSER_SENDER_MUST_BE_BOSS', { senderId: next.senderId });
    if (next.authorUid !== auth.uid) return scopeDeny('AUTHOR_UID_MISMATCH');
    if (!Number.isFinite(next.createdAt)) return scopeDeny('CREATED_AT_REQUIRED');
    const report = checkNewMessage(next, { auth, allowedEmails });
    const author = AUTHOR_UID_SPEC.check(next.authorUid, { auth });
    const ok = report.ok && author;
    return ok
      ? { ok: true, reason: 'CREATE_BY_ALLOWED' }
      : { ok: false, reason: 'FIELD_INVALID', failures: [...report.failures, ...(author ? [] : [{ field: 'authorUid', reason: 'INVALID' }])], missing: report.missing };
  }

  if (existing.authorUid !== auth.uid) return scopeDeny('NOT_AUTHOR');
  if (next === null) return { ok: true, reason: 'DELETE_BY_AUTHOR' };

  for (const field of IMMUTABLE_MESSAGE_FIELDS) {
    if ((next[field] ?? null) !== (existing[field] ?? null)) return scopeDeny('IMMUTABLE_FIELD', { field });
  }
  const patch = checkPatch(next, { auth, allowedEmails, senderId: existing.senderId, existingAuthorUid: existing.authorUid ?? null });
  return patch.ok ? { ok: true, reason: 'UPDATE_BY_AUTHOR' } : { ok: false, reason: 'FIELD_INVALID', failures: patch.failures };
}

/**
 * `DELETE /messages.json`(대화 전체 삭제) 판정 — FINAL-K02 에서는 부모 `.write` 가 없어 **항상 차단**됩니다.
 * (워커는 서비스 계정이라 규칙을 우회합니다.)
 */
export function checkClearAll() {
  return scopeDeny('PARENT_WRITE_REMOVED');
}
