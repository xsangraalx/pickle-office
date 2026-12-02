/**
 * FINAL-K02 | 메시지 보안 최종안 — 단일 규칙 생성기 + 같은 규칙의 로컬 판정기
 *
 * 이 파일이 만드는 것
 *  - `buildFinalRules()`  → `docs/rtdb-rules-village-final.json` (콘솔에 통째로 넣는 **전체** 규칙)
 *  - `authorize()`        → 규칙과 **같은 표**에서 나온 JS 판정(테스트·사전 검사)
 *
 * FINAL-K01 모듈(`../live-readiness/rules.mjs`)은 동결 그대로 둡니다.
 * 필드별 `.validate` 는 K01 표(`MESSAGE_FIELD_SPECS`)를 **가져다 쓰고**, K02 에서 바뀌는
 * 네 필드(sender·senderId·status·text)와 새 필드(authorUid)만 덮어씁니다.
 * 그래서 K01 과 K02 의 검사 기준이 갈라질 수 없습니다(테스트 R-F01 이 대조).
 *
 * K02 가 새로 정하는 것 (2026-12-02 대표님 지시 + 포로리 협의)
 *  1) 부모 `/messages` 의 `.write` 를 **없앱니다**(false). 쓰기는 `$msgId` 로만 내립니다.
 *     → 지금은 부모의 허용 계정 `.write` 가 모든 자식에게 상속되어, 자식에 무엇을 걸어도 무효였습니다.
 *  2) 그래서 `DELETE /messages.json`(대화 전체 삭제)은 **차단**됩니다(화면 버튼 비활성화 권고).
 *  3) 브라우저(Firebase ID 토큰) 작성은 **대표님 1인칭(`senderId:"boss"`) + `authorUid === auth.uid`** 만.
 *     AI 직원 발신은 규칙을 우회하는 서비스 계정 워커(`rtdb.py` 등) 경로로 분리합니다.
 *  4) 수정·삭제는 `authorUid` 가 일치하는 작성자만. 레거시(`authorUid` 없음)는 정책 선택지로 처리.
 *  5) 브라우저의 상태 쓰기는 **재시도 요청 하나**로 좁힙니다(`error → pending` + `retryCount`·`retriedAt`·`errorReason`).
 *     실제 업무 상태(`received`·`working`·`done`·`answered`)와 `assignedTo`·`completedAtISO` 는
 *     **서비스 계정 워커 전용**입니다(2026-12-02 채티 R1 판정 ① 반영).
 *  6) 발신자 이름↔ID 짝 검사는 **스키마 검증**일 뿐 인증이 아닙니다(포로리 합의). 인증 축은 `authorUid`.
 *
 * 이 파일이 바꾸지 않는 것
 *  - `/officeData`·`/syncState`·`/village`·`/private` 는 K01 2차 개선안 그대로.
 *  - `/meta`·`/learningHub`·`/syncRequests` 는 `docs/rtdb-rules.json` 현행 그대로(생성 시 복사).
 *  - 화면·워커·데이터 모듈 소스. 여기에는 규칙과 판정만 있습니다.
 *
 * 값을 넣지 않습니다. 이메일은 `<ALLOWED_EMAIL_1..3>`, 소유자 UID 는 `<OWNER_UID>` 자리표시자입니다.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_ALLOWED_EMAILS,
  allowlistExpression,
  buildOfficeDataFragment,
  buildSyncStateFragment,
  buildVillageFragment,
  checkPatch,
  MESSAGE_FIELD_SPECS,
  MENTION_ITEM_SPEC,
  ATTACHMENT_SPECS
} from '../live-readiness/rules.mjs';
import { MAX_TEXT, MAX_REASON, CHAT_ROOM, MESSAGE_VERSION, STATUS, STATUS_ALIASES } from '../live-readiness/contract.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

export const SECURITY_VERSION = 'FINAL-K02/1.0.0';
export const RULES_GENERATED_ON = '2026-12-02';
export const FINAL_RULES_PATH = 'docs/rtdb-rules-village-final.json';
export const BASE_RULES_PATH = 'docs/rtdb-rules.json';

/** 브라우저가 쓸 수 있는 유일한 발신자. AI 직원은 서비스 계정 워커 경로로만 발신합니다. */
export const BROWSER_SENDER = Object.freeze({ senderId: 'boss', sender: '대표님' });

/** 브라우저가 쓸 수 있는 유일한 상태 쓰기 — '재시도 요청'(error → pending)과 그 부속 필드. */
export const RETRY_REQUEST_FIELDS = Object.freeze(['status', 'retryCount', 'retriedAt', 'errorReason']);

/** 실행 워커만 쓰는 필드 — 브라우저에는 쓰기 권한을 주지 않습니다(규칙을 우회하는 서비스 계정 경로). */
export const WORKER_ONLY_FIELDS = Object.freeze(['assignedTo', 'completedAtISO']);

/** 하위 호환 이름(문서·테스트가 같은 목록을 본다). */
export const WORK_STATE_FIELDS = Object.freeze([...RETRY_REQUEST_FIELDS, ...WORKER_ONLY_FIELDS]);

/** 본문 — 작성자만, 그리고 아직 처리되지 않은 상태에서만 바꿀 수 있는 필드. */
export const BODY_FIELDS = Object.freeze(['text', 'target', 'mentions', 'editedAt', 'editedAtISO']);

/** 신원 — 만든 뒤에는 아무도 바꿀 수 없는 필드. */
export const IDENTITY_FIELDS = Object.freeze([
  'sender', 'senderId', 'authorUid', 'createdAt', 'createdAtISO', 'room', 'v', 'replyTo', 'attachmentsV'
]);

/** 본문을 고칠 수 있는 상태(화면의 수정 버튼과 같은 기준: 전달 전·수신·오류). */
export const EDITABLE_STATUSES = Object.freeze(['pending', 'received', 'error']);

/** 본문 수정이 허용되는 '안전한 업무 상태' — 처리 중(working)·끝난 기록(done/answered/sent)은 불변. */
export const SAFE_EDIT_STATUSES = EDITABLE_STATUSES;

/**
 * 삭제가 허용되는 상태 (2026-12-02 채티 CLOSE 판정 ③).
 *  - `pending`: 아직 아무도 집지 않은 지시만. `assignedTo` 가 있으면 실행이 선점한 것으로 보고 막습니다.
 *  - `error`: 실행이 끝난 실패 기록은 정리할 수 있게 남깁니다.
 *  - `received` 는 **제외** — 실행이 막 집어 간 상태라 지우면 실행 기록이 사라집니다.
 */
export const DELETE_SAFE_STATUSES = Object.freeze([STATUS.PENDING, STATUS.ERROR]);

export const AUTHOR_UID_POLICIES = Object.freeze({ REQUIRED: 'required', OPTIONAL: 'optional' });

/**
 * 레거시(`authorUid` 없음) 처리 정책.
 *  - `browser_boss`(기본): 브라우저가 만든 대표님 메시지만 수정·삭제 허용(포로리 1차와 같은 동작).
 *  - `allowlist`: 허용 3계정이면 무엇이든(가장 관대, 사칭 여지 있음).
 *  - `owner_only`: 소유자 UID 한 명만.
 *  - `read_only`: 아무도 못 고침(상태 필드만).
 */
export const LEGACY_POLICIES = Object.freeze({
  BROWSER_BOSS: 'browser_boss',
  ALLOWLIST: 'allowlist',
  OWNER_ONLY: 'owner_only',
  READ_ONLY: 'read_only'
});

/*
 * 상태 전이표 — 브라우저 경로에만 적용됩니다(워커는 규칙을 우회).
 * `contract.mjs` 의 `canTransition` 보다 **넓습니다**: 같은 값 유지(no-op)와
 * 완료 뒤 재실행(done|answered → pending)을 허용합니다. 그 밖의 되돌리기는 막습니다.
 */
export const STATUS_TRANSITIONS = Object.freeze({
  pending: Object.freeze([STATUS.PENDING, STATUS.RECEIVED, STATUS.WORKING, STATUS.DONE, STATUS.ERROR]),
  received: Object.freeze([STATUS.RECEIVED, STATUS.WORKING, STATUS.DONE, STATUS.ERROR]),
  working: Object.freeze([STATUS.WORKING, STATUS.DONE, STATUS.ANSWERED, STATUS.ERROR]),
  error: Object.freeze([STATUS.ERROR, STATUS.PENDING]),
  done: Object.freeze([STATUS.DONE, STATUS.PENDING]),
  answered: Object.freeze([STATUS.ANSWERED, STATUS.PENDING]),
  sent: Object.freeze([STATUS.SENT])
});

export const CREATABLE_STATUSES = Object.freeze([STATUS.PENDING, STATUS.SENT]);

/* ------------------------------------------------------------------ *
 * 규칙 문자열
 * ------------------------------------------------------------------ */

function quoteList(values) {
  return values.map(value => `newData.val() === '${value}'`).join(' || ');
}

function senderIdValidateRule({ emails }) {
  return `newData.isString() && newData.val() === '${BROWSER_SENDER.senderId}' && ` +
    `(${emails.map(email => `auth.token.email === '${email}'`).join(' || ')})`;
}

/** 본문은 값이 바뀔 때만, 그리고 처리 전 상태에서만 바뀔 수 있습니다. */
function textValidateRule() {
  const editable = EDITABLE_STATUSES
    .map(status => `data.parent().child('status').val() === '${status}'`)
    .join(' || ');
  return `newData.isString() && newData.val().length <= ${MAX_TEXT} && ` +
    `(!data.exists() || newData.val() === data.val() || ${editable})`;
}

/**
 * 상태 규칙 — 브라우저가 쓸 수 있는 것은 **재시도 요청 하나**입니다.
 *  - 새 메시지: pending | sent
 *  - 기존 메시지: 값이 그대로이거나(`error → pending` 재시도)만 허용
 * 실행 상태(received·working·done·answered)는 서비스 계정 워커만 바꿉니다(규칙 우회).
 */
function statusValidateRule() {
  return `newData.isString() && newData.val().matches(/^(${Object.values(STATUS).join('|')}|seen|reading|running|failed)$/) && ` +
    `(!data.exists() ? (${quoteList(CREATABLE_STATUSES)}) : ` +
    `(newData.val() === data.val() || (data.val() === '${STATUS.ERROR}' && newData.val() === '${STATUS.PENDING}')))`;
}

function authorUidValidateRule({ authorUidPolicy }) {
  if (authorUidPolicy === AUTHOR_UID_POLICIES.OPTIONAL) {
    return 'newData.isString() && newData.val() === auth.uid';
  }
  return 'newData.isString() && newData.val() === auth.uid && ' +
    '(!data.exists() || newData.val() === data.val())';
}

function immutableClause() {
  return '(!data.exists() || newData.val() === data.val())';
}

/**
 * 부모 `/messages` 의 `.write` 상속을 끊는 `$msgId` 쓰기 규칙.
 *  - 새 메시지: 대표님 1인칭 + `authorUid === auth.uid` (+ 정책에 따라 생략 허용)
 *  - 기존 메시지: `authorUid` 일치(작성자), 또는 레거시 정책
 */
export function messageWriteRule({
  emails = DEFAULT_ALLOWED_EMAILS,
  ownerUid = null,
  authorUidPolicy = AUTHOR_UID_POLICIES.REQUIRED,
  legacyPolicy = LEGACY_POLICIES.READ_ONLY
} = {}) {
  const authorUidClause = authorUidPolicy === AUTHOR_UID_POLICIES.OPTIONAL
    ? `(!newData.child('authorUid').exists() || newData.child('authorUid').val() === auth.uid)`
    : `newData.child('authorUid').val() === auth.uid`;
  const create =
    `(!data.exists() && newData.child('senderId').val() === '${BROWSER_SENDER.senderId}' && ` +
    `newData.child('sender').val() === '${BROWSER_SENDER.sender}' && ${authorUidClause})`;
  const editSafe = SAFE_EDIT_STATUSES.map(status => `data.child('status').val() === '${status}'`).join(' || ');
  const deleteSafe =
    `(data.child('status').val() === '${STATUS.ERROR}' || ` +
    `(data.child('status').val() === '${STATUS.PENDING}' && !data.child('assignedTo').exists()))`;
  /* 작성자 분기 — 쓰기(본문)와 삭제를 newData.exists() 로 가릅니다(삭제면 newData 가 null). */
  const own =
    `(data.exists() && data.child('authorUid').exists() && data.child('authorUid').val() === auth.uid && ` +
    `((newData.exists() && (${editSafe})) || (!newData.exists() && ${deleteSafe})))`;

  let legacy = '';
  if (legacyPolicy === LEGACY_POLICIES.BROWSER_BOSS) {
    legacy = `(data.exists() && !data.child('authorUid').exists() && data.child('senderId').val() === '${BROWSER_SENDER.senderId}' && ` +
      `((newData.exists() && (${editSafe})) || (!newData.exists() && ${deleteSafe})))`;
  } else if (legacyPolicy === LEGACY_POLICIES.ALLOWLIST) {
    legacy = "(data.exists() && !data.child('authorUid').exists())";
  } else if (legacyPolicy === LEGACY_POLICIES.OWNER_ONLY) {
    legacy = `(data.exists() && !data.child('authorUid').exists() && auth.uid === '${ownerUid ?? '<OWNER_UID>'}')`;
  }

  const branches = [create, own, legacy].filter(Boolean).join(' || ');
  return `${allowlistExpression(emails)} && (${branches})`;
}

function messageFieldNodes(ctx) {
  const fields = {};
  for (const spec of MESSAGE_FIELD_SPECS) {
    let rule = spec.rule(ctx);
    if (spec.path === 'senderId') rule = senderIdValidateRule(ctx);
    if (spec.path === 'status') rule = statusValidateRule();
    if (spec.path === 'text') rule = textValidateRule();
    if (IDENTITY_FIELDS.includes(spec.path)) rule = `(${rule}) && ${immutableClause()}`;
    fields[spec.path] = { '.validate': rule };
  }
  fields.authorUid = { '.validate': authorUidValidateRule(ctx) };

  /* 재시도 요청만 연다: status 는 error → pending 한 방향, 부속 필드는 기존 상태가 error 일 때만. */
  fields.status = {
    ...fields.status,
    '.write': `${allowlistExpression(ctx.emails)} && newData.val() === '${STATUS.PENDING}' && data.val() === '${STATUS.ERROR}'`
  };
  for (const field of ['retryCount', 'retriedAt', 'errorReason']) {
    fields[field] = {
      '.validate': `${fields[field]['.validate']} && (newData.val() === data.val() || data.parent().child('status').val() === '${STATUS.ERROR}')`,
      '.write': `${allowlistExpression(ctx.emails)} && data.parent().child('status').val() === '${STATUS.ERROR}'`
    };
  }
  /* 실행 워커 전용 필드 — 브라우저에는 쓰기 권한을 주지 않고, 값 변경도 검증에서 막습니다. */
  for (const field of WORKER_ONLY_FIELDS) {
    fields[field] = {
      '.validate': `(${fields[field]['.validate']}) && newData.val() === data.val()`
    };
  }

  fields.mentions = { $m: { '.validate': MENTION_ITEM_SPEC.rule(ctx) } };
  const attachment = {};
  for (const spec of ATTACHMENT_SPECS) attachment[spec.path] = { '.validate': spec.rule(ctx) };
  fields.attachments = { $i: attachment };
  return fields;
}

export function buildMessagesNode(options = {}) {
  const ctx = {
    emails: options.emails ?? DEFAULT_ALLOWED_EMAILS,
    ownerUid: options.ownerUid ?? null,
    authorUidPolicy: options.authorUidPolicy ?? AUTHOR_UID_POLICIES.REQUIRED,
    legacyPolicy: options.legacyPolicy ?? LEGACY_POLICIES.READ_ONLY
  };
  return {
    '.read': allowlistExpression(ctx.emails),
    '.write': false,
    '.indexOn': ['createdAt'],
    $msgId: {
      '.write': messageWriteRule(ctx),
      ...messageFieldNodes(ctx)
    }
  };
}

/** 개인 전용 — 소유자 UID 를 아직 확정하지 못했으면 누구에게도 열지 않습니다(fail-closed). */
export function buildPrivateNode({ ownerUid = null } = {}) {
  if (!ownerUid) {
    return { '.read': false, '.write': false, mandalart: { '.read': false, '.write': false }, metrics: { '.read': false, '.write': false }, meta: { '.read': false, '.write': false } };
  }
  const rule = `auth != null && auth.uid === '${ownerUid}'`;
  return {
    '.read': rule,
    '.write': false,
    mandalart: { '.read': rule, '.write': false },
    metrics: { '.read': rule, '.write': false },
    meta: { '.read': rule, '.write': false }
  };
}

/** `docs/rtdb-rules.json` 의 현행 노드(손대지 않는 것)를 그대로 가져옵니다. */
export function readBaseRules(file = path.join(repo, BASE_RULES_PATH)) {
  return JSON.parse(fs.readFileSync(file, 'utf8')).rules;
}

const NODE_ORDER = ['messages', 'meta', 'learningHub', 'officeData', 'syncRequests', 'syncState', 'village', 'private'];

/**
 * 단일 규칙안 — 콘솔에 넣는 **전체** `rules` 객체.
 * 현행 노드(`meta`·`learningHub`·`syncRequests`)는 바이트 그대로 복사합니다.
 */
export function buildFinalRules({
  emails = DEFAULT_ALLOWED_EMAILS,
  ownerUid = null,
  authorUidPolicy = AUTHOR_UID_POLICIES.REQUIRED,
  legacyPolicy = LEGACY_POLICIES.READ_ONLY,
  baseRules = null
} = {}) {
  const base = baseRules ?? readBaseRules();
  const merged = {
    '.read': base['.read'],
    '.write': base['.write'],
    messages: buildMessagesNode({ emails, ownerUid, authorUidPolicy, legacyPolicy }),
    meta: base.meta,
    learningHub: base.learningHub,
    officeData: buildOfficeDataFragment({ emails }),
    syncRequests: base.syncRequests,
    syncState: buildSyncStateFragment({ emails }),
    village: buildVillageFragment({ emails }),
    private: buildPrivateNode({ ownerUid })
  };
  const ordered = { '.read': merged['.read'], '.write': merged['.write'] };
  for (const key of NODE_ORDER) if (key in merged) ordered[key] = merged[key];
  return ordered;
}

/** 문서용 전체 파일 — 콘솔에는 이 파일의 `rules` **안쪽**만 붙여 넣습니다. */
export function buildFinalDocument(options = {}) {
  const ctx = {
    emails: options.emails ?? DEFAULT_ALLOWED_EMAILS,
    ownerUid: options.ownerUid ?? null,
    authorUidPolicy: options.authorUidPolicy ?? AUTHOR_UID_POLICIES.REQUIRED,
    legacyPolicy: options.legacyPolicy ?? LEGACY_POLICIES.READ_ONLY
  };
  return {
    _상태: '제안(PROPOSAL) — Firebase 콘솔에 반영하지 않았습니다. 반영은 대표님 승인 후 단일 담당자(포로리)만 합니다.',
    _버전: SECURITY_VERSION,
    _생성: `integration/message-security/scripts/build-rules-final.mjs · ${RULES_GENERATED_ON}`,
    _단일규칙안: 'K02 는 조각이 아니라 **전체 규칙**입니다. 콘솔 편집창에는 아래 `rules` 객체의 안쪽만 붙여 넣습니다(바깥 `_` 키는 편집기 형식이 아닙니다).',
    _대체: [
      'integration/live-readiness/rules/live-readiness-rules.proposal.json (FINAL-K01 — 필드 검사 원본, 이 파일이 흡수)',
      'integration/access-control/rules/village-rules.proposal.json (VILLAGE-ACCESS-CONTROL — /village 조각, 이 파일이 흡수)'
    ],
    _핵심변경: [
      '/messages 의 .write 를 false 로 내리고 $msgId/.write 로만 씀 (부모 상속 차단 → 대화 전체 삭제 차단)',
      '브라우저 작성은 senderId:"boss" + authorUid === auth.uid 만 (AI 직원 발신은 서비스 계정 워커 경로)',
      '수정·삭제는 authorUid 일치 작성자만 + 안전한 상태(pending|received|error)에서만',
      '브라우저의 상태 쓰기는 재시도 요청 하나(error → pending + retryCount·retriedAt·errorReason)로 제한 — 실행 상태(received·working·done·answered)와 assignedTo·completedAtISO 는 워커 전용',
      'authorUid·sender·senderId·createdAt 등 신원 필드는 만든 뒤 변경 불가',
      '본문(text)은 처리 전(pending|received|error) 상태에서만 변경 가능',
      '/officeData·/syncState 브라우저 쓰기 차단(weeklyScheduleHidden 예외), /village 읽기 전용, /private fail-closed'
    ],
    _적용순서: [
      '0) (선행) 화면 패치 patches/0002-chat-author-uid-boss-only.patch 를 먼저 배포한다 — 이 규칙은 authorUid 없는 글을 거부하므로, 규칙을 먼저 넣으면 #chat 전송이 전부 403 이 된다. 현재 저장소에서 RTDB /messages 로 쓰는 화면은 index.html 하나다(village.html·village-s0.html 은 발신 경로 없음 — tests/message-security/send-paths.test.mjs 가 고정).',
      '1) Firebase 콘솔 → Realtime Database → 규칙에서 현재 JSON 전체 복사 → secrets/rtdb-rules-before-YYYYMMDD-HHMM.json 로 보관',
      '2) `node integration/message-security/scripts/compare-rules.mjs <현재JSON>` 으로 노드 키 차이 확인(이 파일에 없는 노드가 있으면 그 노드를 합친 뒤 넣는다)',
      '3) 편집창에 이 파일의 rules 객체 안쪽을 붙여 넣고, <ALLOWED_EMAIL_1..3> 을 실제 이메일로 바꾼다(저장소에는 원문 금지)',
      '4) <OWNER_UID> 는 확정 전까지 쓰지 않는다 — /private 는 false 로 잠겨 있다(fail-closed)',
      '5) 게시 → 비로그인 GET /messages.json 401 · /meta/lastMessageAt 200 · /village.json 401 · /private/mandalart.json 401 확인',
      '6) 허용 3계정 각각 로그인 → #chat 읽기·보내기·수정·재시도·개별 삭제, AI 직원 답장 수정 거부(403) 확인',
      '7) 문제 시 1)의 JSON 을 붙여 넣어 1분 안에 복구'
    ],
    _복구: '규칙 저장은 부분 적용이 없습니다. 1)에서 복사한 JSON 전체를 붙여 넣고 게시하면 즉시 원복됩니다. 비로그인 401 · /meta 200 두 줄이 기준선입니다.',
    _레거시정책: {
      기본: ctx.legacyPolicy,
      확정: ctx.legacyPolicy === LEGACY_POLICIES.READ_ONLY
        ? 'read_only — authorUid 가 없는 기존 메시지(2026-12-02 현재 361건 전부)는 본문·삭제를 아무도 바꿀 수 없습니다. 재시도 요청(error→pending)만 열려 있습니다. (2026-12-02 채티 R1 판정 ③)'
        : 'read_only 가 권고안입니다(채티 R1). 이 파일은 다른 정책으로 생성되었습니다.',
      설명: '레거시는 작성자를 증명할 수 없으므로 원본 보존을 기본으로 둡니다. 재시도는 상태 필드(재시도 요청)로만 가능하고, 본문 수정·삭제는 새 메시지부터 적용됩니다.',
      선택지: {
        allowlist: '허용 3계정이면 레거시 전부 수정·삭제(가장 관대, 계정 간 사칭 여지)',
        browser_boss: 'senderId:"boss" 인 레거시만 수정·삭제(안전 상태에서만)',
        owner_only: '소유자 UID 1명만 수정·삭제',
        read_only: '아무도 못 고침(재시도 요청만) — 레거시를 완전히 동결 (확정)'
      },
      충돌: [
        '레거시 pending 2건(그중 1건은 @뭉치 단독)은 화면의 수정·삭제 버튼이 더 이상 동작하지 않습니다 — 재시도는 동작합니다.',
        '레거시 답장·업무 기록은 개별 삭제도 불가합니다(대화 전체 삭제도 이미 차단).',
        '그 밖의 기존 기능(새 지시·재시도·새 메시지 수정·삭제·일정 숨김·동기화)은 영향 없습니다.'
      ]
    },
    _결정필요: [
      'boss 발신 계정: 브라우저 작성은 3계정 모두(=각 계정의 authorUid) — 유지.',
      '<OWNER_UID> 확정: /private 를 열 시점(개인 영역 실사용)에 결정. 확정 전에는 false.',
      '레거시 정책: read_only 확정(채티 R1) — 다른 정책이 필요하면 --legacy= 옵션으로 재생성.',
      '대화 전체 삭제: 비활성화 확정(채티 R1). 소유자 1계정에 허용하려면 부모 .write 재개방이 필요해 자식 보호가 무효가 된다.'
    ],
    _한계: [
      '서비스 계정 워커는 규칙을 우회한다 — AI 직원 상호 변조·사칭은 규칙으로 막을 수 없다. 워커 키 관리와 코드 경로 통제가 그 몫이다. 실행 상태 변경은 워커만 하므로, 워커의 선점·중복 방지가 그대로 업무 무결성이 된다(docs/message-security-final.md §10).',
      'data.parent() 는 이 저장소의 규칙 시뮬레이터로 검증했지만, 그것은 Firebase 벤더 에뮬레이터가 아니다. 콘솔 저장 전 포로리 또는 에뮬레이터에서 한 번 더 확인한다.',
      '이름↔ID 짝 검사는 스키마 검증이다. 인증 축은 authorUid 이며, authorUid 없는 글은 작성자를 증명하지 못한다.',
      '첨부 개수·합계 용량은 RTDB 규칙으로 배열 길이를 셀 수 없어 화면·워커 검사로만 막는다.'
    ],
    rules: buildFinalRules(ctx)
  };
}

/* ------------------------------------------------------------------ *
 * 로컬 판정기 — 생성된 규칙과 같은 결정을 JS 로 옮긴 것(테스트용)
 * ------------------------------------------------------------------ */

function allowedAccount(auth, emails) {
  return Boolean(auth) && auth.emailVerified === true && emails.includes(auth.email);
}

function mergedMessage(existing, patch) {
  if (!existing) return { ...patch };
  const merged = { ...existing };
  for (const [key, value] of Object.entries(patch ?? {})) merged[key] = value;
  return merged;
}

function sameValue(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** 상태 전이 허용 여부(브라우저 경로). */
export function statusChangeAllowed(from, to) {
  const target = Object.values(STATUS).includes(to) ? to : STATUS_ALIASES[to] ?? null;
  if (!target) return { ok: false, reason: 'UNKNOWN_STATUS' };
  if (from === undefined || from === null || from === '') {
    return CREATABLE_STATUSES.includes(target) ? { ok: true } : { ok: false, reason: 'STATUS_NOT_CREATABLE' };
  }
  const allowed = STATUS_TRANSITIONS[from] ?? [];
  return allowed.includes(target) ? { ok: true } : { ok: false, reason: 'TRANSITION_NOT_ALLOWED' };
}

function canTouchMessage(existing, auth, { ownerUid, legacyPolicy }) {
  if (!existing) return { ok: false, reason: 'MESSAGE_MISSING' };
  if (typeof existing.authorUid === 'string' && existing.authorUid !== '') {
    return existing.authorUid === auth.uid
      ? { ok: true, via: 'author_uid' }
      : { ok: false, reason: 'NOT_AUTHOR' };
  }
  if (legacyPolicy === LEGACY_POLICIES.ALLOWLIST) return { ok: true, via: 'legacy_allowlist' };
  if (legacyPolicy === LEGACY_POLICIES.OWNER_ONLY) {
    return ownerUid && auth.uid === ownerUid ? { ok: true, via: 'legacy_owner' } : { ok: false, reason: 'LEGACY_OWNER_ONLY' };
  }
  if (legacyPolicy === LEGACY_POLICIES.READ_ONLY) return { ok: false, reason: 'LEGACY_READ_ONLY' };
  return existing.senderId === BROWSER_SENDER.senderId
    ? { ok: true, via: 'legacy_browser_boss' }
    : { ok: false, reason: 'LEGACY_AGENT_MESSAGE' };
}

/**
 * 한 번의 쓰기를 판정합니다.
 * @param {object} input
 * @param {'create'|'patch'|'delete'|'clearAll'} input.op
 * @param {{email:string,emailVerified:boolean,uid:string}|null} input.auth
 * @param {object|null} [input.existing]  지금 DB 값
 * @param {object|null} [input.patch]     쓰려는 값(create 면 새 메시지 전체)
 */
export function authorize({
  op,
  auth,
  existing = null,
  patch = null,
  emails = DEFAULT_ALLOWED_EMAILS,
  ownerUid = null,
  authorUidPolicy = AUTHOR_UID_POLICIES.REQUIRED,
  legacyPolicy = LEGACY_POLICIES.READ_ONLY
} = {}) {
  if (op === 'clearAll') return { ok: false, reason: 'ROOM_CLEAR_DISABLED' };
  if (!auth) return { ok: false, reason: 'NOT_AUTHENTICATED' };
  if (auth.emailVerified !== true) return { ok: false, reason: 'EMAIL_NOT_VERIFIED' };
  if (!emails.includes(auth.email)) return { ok: false, reason: 'NOT_ALLOWED_ACCOUNT' };

  if (op === 'create') {
    if (existing) return { ok: false, reason: 'ALREADY_EXISTS' };
    if (patch?.senderId !== BROWSER_SENDER.senderId) return { ok: false, reason: 'SENDER_NOT_BOSS' };
    if (patch?.sender !== BROWSER_SENDER.sender) return { ok: false, reason: 'SENDER_NAME_MISMATCH' };
    if (authorUidPolicy === AUTHOR_UID_POLICIES.REQUIRED && typeof patch?.authorUid !== 'string') {
      return { ok: false, reason: 'AUTHOR_UID_REQUIRED' };
    }
    if (patch?.authorUid !== undefined && patch.authorUid !== auth.uid) {
      return { ok: false, reason: 'AUTHOR_UID_MISMATCH' };
    }
    const status = statusChangeAllowed(null, patch?.status ?? STATUS.PENDING);
    if (!status.ok) return { ok: false, reason: status.reason, field: 'status' };
    const checked = checkPatch(patch ?? {}, { auth, allowedEmails: emails, senderId: patch?.senderId });
    if (!checked.ok) return { ok: false, reason: 'FIELD_INVALID', failures: checked.failures };
    return { ok: true, via: 'create' };
  }

  if (op === 'delete') {
    if (!existing) return { ok: false, reason: 'MESSAGE_MISSING' };
    const status = String(existing.status ?? '');
    const unclaimedPending = status === STATUS.PENDING && !(typeof existing.assignedTo === 'string' && existing.assignedTo);
    if (!DELETE_SAFE_STATUSES.includes(status) || (status === STATUS.PENDING && !unclaimedPending)) {
      return { ok: false, reason: 'DELETE_NOT_SAFE_STATE', field: 'status' };
    }
    const touch = canTouchMessage(existing, auth, { ownerUid, legacyPolicy });
    return touch.ok ? { ok: true, via: `delete:${touch.via}` } : { ok: false, reason: touch.reason };
  }

  if (op !== 'patch') return { ok: false, reason: 'UNKNOWN_OP' };
  if (!existing) return { ok: false, reason: 'MESSAGE_MISSING' };
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, reason: 'PATCH_NOT_OBJECT' };

  const keys = Object.keys(patch);
  const immutable = keys.filter(key => IDENTITY_FIELDS.includes(key) && key !== 'authorUid');
  const body = keys.filter(key => BODY_FIELDS.includes(key) || key === 'authorUid');
  const retry = keys.filter(key => RETRY_REQUEST_FIELDS.includes(key));
  const workerOnly = keys.filter(key => WORKER_ONLY_FIELDS.includes(key));
  const other = keys.filter(key => !IDENTITY_FIELDS.includes(key) && !BODY_FIELDS.includes(key) && !WORK_STATE_FIELDS.includes(key));

  for (const field of immutable) {
    if (!sameValue(existing[field], patch[field])) return { ok: false, reason: 'IMMUTABLE_FIELD', field };
  }
  if ('authorUid' in patch) {
    if (typeof patch.authorUid !== 'string' || patch.authorUid !== auth.uid) {
      return { ok: false, reason: 'AUTHOR_UID_MISMATCH', field: 'authorUid' };
    }
    if (typeof existing.authorUid === 'string' && existing.authorUid !== patch.authorUid) {
      return { ok: false, reason: 'IMMUTABLE_FIELD', field: 'authorUid' };
    }
  }

  /* 실행 워커 전용 필드는 값이 바뀌면 거부(무변경 재전송은 통과). */
  for (const field of workerOnly) {
    if (!sameValue(existing[field], patch[field])) return { ok: false, reason: 'WORKER_ONLY_FIELD', field };
  }

  /* 브라우저의 상태 쓰기는 '재시도 요청'(error → pending) 하나뿐 — 실행 상태는 워커 전용. */
  if ('status' in patch && !sameValue(existing.status, patch.status)) {
    if (!(String(existing.status ?? '') === STATUS.ERROR && patch.status === STATUS.PENDING)) {
      return { ok: false, reason: 'STATUS_WRITE_IS_RETRY_ONLY', field: 'status' };
    }
  }
  for (const field of retry.filter(key => key !== 'status')) {
    if (!sameValue(existing[field], patch[field]) && String(existing.status ?? '') !== STATUS.ERROR) {
      return { ok: false, reason: 'RETRY_ONLY_FROM_ERROR', field };
    }
  }

  const needsOwnership = body.length > 0 || other.length > 0;
  if (needsOwnership) {
    if (!SAFE_EDIT_STATUSES.includes(String(existing.status ?? ''))) {
      return { ok: false, reason: 'NOT_SAFE_STATE', field: 'status' };
    }
    const touch = canTouchMessage(existing, auth, { ownerUid, legacyPolicy });
    if (!touch.ok) return { ok: false, reason: touch.reason };
  }

  if ('text' in patch && !sameValue(existing.text, patch.text)) {
    const status = String(existing.status ?? '');
    if (!EDITABLE_STATUSES.includes(status)) return { ok: false, reason: 'BODY_LOCKED', field: 'text' };
  }

  const checked = checkPatch(patch, { auth, allowedEmails: emails, senderId: mergedMessage(existing, patch).senderId });
  if (!checked.ok) return { ok: false, reason: 'FIELD_INVALID', failures: checked.failures };
  return { ok: true, via: retry.length ? 'retry_request' : 'author' };
}

/* ------------------------------------------------------------------ *
 * 레거시 분류 — 본문 없이 종류만 셉니다(감사·호환성 표)
 * ------------------------------------------------------------------ */

export function classifyMessage(message) {
  if (!message || typeof message !== 'object') return 'invalid';
  if (typeof message.authorUid === 'string' && message.authorUid !== '') return 'owned';
  if (message.senderId === BROWSER_SENDER.senderId) return 'legacy_browser_boss';
  if (['gomdeng', 'kkoomi', 'porori', 'mungchi', 'chati'].includes(message.senderId)) return 'legacy_agent';
  return 'legacy_unknown_sender';
}

/** `GET /messages.json` 결과 그대로 받아 종류별 개수만 돌려줍니다(본문·ID 미포함). */
export function auditLegacy(messagesById) {
  const counts = { total: 0, owned: 0, legacy_browser_boss: 0, legacy_agent: 0, legacy_unknown_sender: 0, invalid: 0 };
  let withoutAuthorUid = 0;
  let bodyLockedOverLongText = 0;
  for (const message of Object.values(messagesById ?? {})) {
    const kind = classifyMessage(message);
    counts.total += 1;
    counts[kind] += 1;
    if (!(typeof message?.authorUid === 'string' && message.authorUid)) withoutAuthorUid += 1;
    if (typeof message?.text === 'string' && message.text.length > MAX_TEXT) bodyLockedOverLongText += 1;
  }
  return { ...counts, withoutAuthorUid, overLongText: bodyLockedOverLongText, maxReason: MAX_REASON, room: CHAT_ROOM, version: MESSAGE_VERSION };
}
