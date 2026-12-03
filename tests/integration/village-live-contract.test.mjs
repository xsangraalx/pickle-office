/**
 * FINAL-K02 — 라이브 계약(FINAL-K01)을 화면 실행 경로에 연결한 회귀 검사
 *
 * 확인하는 것
 *  1) `buildLiveDirective` 가 메시지를 계약(`integration/live-readiness/contract.mjs`)으로 검사하고
 *     로그인 계정 UID 를 `authorUid` 로 남기는가 — 규칙이 작성자 단위 변조·삭제를 가릴 수 있게.
 *  2) 브라우저 직접 작성은 `senderId: 'boss'` 만 (AI 직원 발신은 서비스 계정 워커 경로).
 *  3) UID 를 확인할 수 없으면 POST 하지 않는가(규칙에서 거부될 값 사전 차단).
 *  4) 상태 전이(재시도)가 계약 표와 같은가.
 *  5) 실제 번들(`js/village-final.js`)에 이 계약이 들어 있는가 — 소스만 고치고 다시 굽지 않은 상태를 막는다.
 *  6) 워커 경로(`chat-bridge-live.mjs`)의 직원 답장은 `authorUid` 를 붙이지 않는가(규칙 우회 경로, 의도된 값).
 *
 * 사용: node tests/integration/village-live-contract.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildLiveDirective,
  canRetry,
  createRealtimeDirectiveRoom,
  readPrincipal,
  LIVE_CONTRACT_LAYER
} from '../../js/village-final.src.js';
import { setKnownExhausted } from '../../integration/daily-ops/staff-availability.mjs';
setKnownExhausted([]); // 대상 라우팅 검사 — 소진표는 staff-availability.test.mjs 에서 따로 검증
import { validateMessage, canTransition } from '../../integration/live-readiness/contract.mjs';
import { createLiveChatBridge } from '../../integration/live-readiness/chat-bridge-live.mjs';
import { authorize } from '../../integration/message-security/rules-final.mjs';
import { resolveTarget } from '../../js/village-final.src.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const clock = () => 1796175600000;
const OWNER_UID = 'uid_owner_test_000000000000';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const ownerSender = { ok: true, senderId: 'boss', sender: '대표님' };
const target = () => resolveTarget({ type: 'staff', ids: ['kkoomi', 'gomdeng'] }).target;

/* ---------------- 1. 계약 + authorUid ---------------- */
test('K02-01 브라우저 지시는 계약을 통과하고 authorUid 를 남긴다', () => {
  assert.equal(LIVE_CONTRACT_LAYER, 'FINAL-K02');
  const built = buildLiveDirective({
    sender: ownerSender,
    target: target(),
    text: '마감 정리해 줘',
    authorUid: OWNER_UID,
    clock
  });
  assert.equal(built.ok, true);
  assert.equal(built.message.authorUid, OWNER_UID);
  assert.equal(built.message.senderId, 'boss');
  assert.equal(built.message.room, 'pickle-office');
  assert.equal(built.message.v, 1);
  assert.deepEqual(built.validation.errors, []);
  assert.deepEqual(validateMessage(built.message, { now: clock() }).errors, []);
});

test('K02-02 로그인 UID 가 없으면 만들지 않는다 (규칙이 거부할 값)', () => {
  for (const authorUid of [null, undefined, '', '   ']) {
    const built = buildLiveDirective({ sender: ownerSender, target: target(), text: '지시', authorUid, clock });
    assert.equal(built.ok, false);
    assert.equal(built.reason, 'AUTHOR_UID_REQUIRED');
  }
});

test('K02-03 브라우저에서 직원 이름(senderId)으로 쓰지 못한다', () => {
  const built = buildLiveDirective({
    sender: { authenticated: true, staffId: 'kkoomi' },
    target: target(),
    text: '직원이 보내는 척',
    authorUid: OWNER_UID,
    clock
  });
  assert.equal(built.ok, false);
  assert.equal(built.reason, 'BROWSER_SENDER_MUST_BE_BOSS');
  assert.equal(built.detail.senderId, 'kkoomi');
});

test('K02-04 계약을 어긴 본문은 보내지 않는다', () => {
  const built = buildLiveDirective({
    sender: ownerSender,
    target: target(),
    text: 'x'.repeat(5001),
    authorUid: OWNER_UID,
    clock
  });
  assert.equal(built.ok, false);
  assert.equal(built.reason, 'CONTRACT_VIOLATION');
  assert.ok(built.errors.some(error => error.code === 'TEXT_TOO_LONG'));
});

test('K02-05 계약이 정의한 첨부 상한(3건·1.5MB)을 넘으면 만들지 않는다', () => {
  const big = 'data:image/webp;base64,AAAA';
  const built = buildLiveDirective({
    sender: ownerSender,
    target: target(),
    text: '첨부',
    authorUid: OWNER_UID,
    attachments: [
      { name: 'a', type: 'image/webp', size: 900 * 1024, kind: 'image', dataUrl: big },
      { name: 'b', type: 'image/webp', size: 900 * 1024, kind: 'image', dataUrl: big }
    ],
    clock
  });
  assert.equal(built.ok, false);
  assert.equal(built.reason, 'CONTRACT_VIOLATION');
  assert.ok(built.errors.some(error => error.code === 'ATTACHMENT_TOO_LARGE'));
});

/* ---------------- 2. 상태 전이 ---------------- */
test('K02-06 재시도 전이는 계약 표와 같다', () => {
  assert.equal(canRetry({ status: 'error' }).ok, true);
  assert.equal(canRetry({ status: 'failed' }).ok, true, '오류 별칭도 재시도 가능');
  assert.equal(canRetry({ status: '' }).ok, true, '레거시 빈 상태');
  assert.equal(canRetry(undefined).ok, true, '목록에 없으면 전이 규칙만 본다');
  assert.equal(canRetry({ status: 'done' }).ok, false);
  assert.equal(canRetry({ status: 'answered' }).ok, false);
  assert.equal(canRetry({ status: 'working' }).ok, false);
  assert.equal(canRetry({ status: 'hacked' }).ok, false);
  for (const status of ['error', 'failed', 'done', 'answered', 'working']) {
    assert.deepEqual(canRetry({ status }), canTransition(status, 'pending'));
  }
});

/* ---------------- 3. 세션 ---------------- */
test('K02-07 로그인 세션의 UID 를 읽고, 없으면 null 이다', () => {
  const signedIn = readPrincipal({
    VillageAccess: {
      authState: () => ({ state: 'signed_in', signedIn: true, uid: OWNER_UID, account: { emailHashPrefix: '04e7e8131c42126215258331e1b50860' } }),
      authorize: () => true,
      status: () => ({ owner: { configured: false } })
    }
  });
  assert.equal(signedIn.uid, OWNER_UID);
  assert.equal(signedIn.authenticated, true);

  const noUid = readPrincipal({
    VillageAccess: {
      authState: () => ({ state: 'signed_in', signedIn: true, account: { emailHashPrefix: '04e7e8131c42126215258331e1b50860' } }),
      authorize: () => true,
      status: () => ({ owner: { configured: false } })
    }
  });
  assert.equal(noUid.uid, null);

  const signedOut = readPrincipal({ VillageAccess: { authState: () => ({ state: 'signed_out', signedIn: false }), authorize: () => false } });
  assert.equal(signedOut.uid, null);
});

test('K02-08 UID 없는 세션은 방에서 POST 하지 않는다', async () => {
  const { win, calls } = fakeWindow({ uid: '' });
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  room.setTarget({ type: 'staff', ids: ['kkoomi'] });
  const out = await room.send('UID 없는 세션');
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'AUTHOR_UID_REQUIRED');
  assert.equal(calls.filter(call => call.method === 'POST').length, 0);
});

test('K02-09 방 스냅샷이 계약 레이어와 요구 필드를 알린다', async () => {
  const { win } = fakeWindow({});
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  const snap = room.snapshot();
  assert.equal(snap.contract.layer, 'FINAL-K02', 'FINAL-K02 레이어 표식');
  assert.equal(snap.contract.room, 'pickle-office');
  assert.equal(snap.contract.requires, 'authorUid');
  assert.equal(snap.principal.uid, OWNER_UID);
});

/* ---------------- 4. 실제 번들 ---------------- */
test('K02-10 다시 구운 번들에 계약·authorUid 가 들어 있다', () => {
  const src = fs.readFileSync(path.join(repo, 'js/village-final.src.js'), 'utf8');
  const bundle = fs.readFileSync(path.join(repo, 'js/village-final.js'), 'utf8');
  assert.ok(src.includes("from '../integration/live-readiness/contract.mjs'"), '소스가 라이브 계약을 import');
  assert.ok(src.includes('buildLiveDirective'), '소스가 계약 검사 함수를 쓴다');
  for (const marker of ['AUTHOR_UID_REQUIRED', 'BROWSER_SENDER_MUST_BE_BOSS', 'CONTRACT_VIOLATION', 'FINAL-K02']) {
    assert.ok(bundle.includes(marker), `번들에 ${marker} 포함`);
  }
  const srcStamp = fs.statSync(path.join(repo, 'js/village-final.src.js')).mtimeMs;
  const bundleStamp = fs.statSync(path.join(repo, 'js/village-final.js')).mtimeMs;
  assert.ok(bundleStamp + 1000 >= srcStamp, 'esbuild 로 js/village-final.js 를 다시 만드세요');
});

test('K02-11 화면이 부르는 경로(village-s0.html → 번들)가 그대로다', () => {
  const html = fs.readFileSync(path.join(repo, 'village-s0.html'), 'utf8');
  assert.ok(html.includes("import('./js/village-final.js')"), 'village-s0.html 이 번들을 부른다');
  assert.ok(!/rawcdn\.githack\.com/.test(html + fs.readFileSync(path.join(repo, 'js/village-final.src.js'), 'utf8')),
    'rawcdn.githack.com 을 쓰지 않는다');
});

/* ---------------- 5. 워커 경로 ---------------- */
test('K02-12 직원 답장(워커)은 authorUid 없이 계약만 지킨다', () => {
  const bridge = createLiveChatBridge({ clock });
  const original = {
    sender: '대표님', senderId: 'boss', target: '@꼬미', mentions: ['@꼬미'],
    text: '@꼬미 마감 정리해 줘', createdAt: clock(), status: 'pending', room: 'pickle-office', v: 1
  };
  const reply = bridge.reply({ id: '-test-1', original, staffId: 'kkoomi', text: '완료했습니다', createdAt: clock(), messages: {} });
  assert.equal(reply.ok, true);
  assert.equal(reply.message.senderId, 'kkoomi');
  assert.equal(reply.message.replyTo, '-test-1');
  assert.equal(reply.message.status, 'sent');
  assert.equal('authorUid' in reply.message, false, '서비스 계정 워커 경로는 브라우저 UID 가 없다');
  assert.deepEqual(validateMessage(reply.message, { now: clock() }).errors, []);
});

/* ---------------- 6. 꼬미 FINAL-K02 단일 규칙안과의 합치 ---------------- */
const EMAILS = ['<ALLOWED_EMAIL_1>', '<ALLOWED_EMAIL_2>', '<ALLOWED_EMAIL_3>'];
const OTHER_UID = 'uid-owner-0002';
const AUTH = { email: EMAILS[0], emailVerified: true, uid: OWNER_UID };
const OTHER_AUTH = { email: EMAILS[1], emailVerified: true, uid: OTHER_UID };

const legacyBoss = {
  sender: '대표님', senderId: 'boss', target: '@꼬미', mentions: ['@꼬미'],
  text: '@꼬미 지난주 정리', createdAt: clock(), status: 'error', errorReason: '일시 오류', room: 'pickle-office', v: 1
};
const legacyAgentReply = {
  sender: '꼬미', senderId: 'kkoomi', target: '', mentions: [], text: '완료했습니다',
  createdAt: clock(), status: 'sent', replyTo: 'x', room: 'pickle-office', v: 1
};

test('K02-13 화면이 만든 지시는 꼬미 통합 규칙(create)을 그대로 통과한다', () => {
  const built = buildLiveDirective({ sender: ownerSender, target: target(), text: '마감 정리', authorUid: OWNER_UID, clock });
  assert.equal(built.ok, true);
  const decision = authorize({ op: 'create', auth: AUTH, existing: null, patch: built.message, emails: EMAILS });
  assert.equal(decision.ok, true, JSON.stringify(decision));
  assert.equal(decision.via, 'create');
});

test('K02-14 규칙과 화면이 같은 세 가지를 요구한다 (boss·대표님·authorUid)', () => {
  const ok = buildLiveDirective({ sender: ownerSender, target: target(), text: '지시', authorUid: OWNER_UID, clock }).message;
  assert.equal(authorize({ op: 'create', auth: AUTH, patch: { ...ok, senderId: 'kkoomi', sender: '꼬미' }, emails: EMAILS }).reason, 'SENDER_NOT_BOSS');
  assert.equal(authorize({ op: 'create', auth: AUTH, patch: { ...ok, authorUid: OTHER_UID }, emails: EMAILS }).reason, 'AUTHOR_UID_MISMATCH');
  const noUid = { ...ok }; delete noUid.authorUid;
  assert.equal(authorize({ op: 'create', auth: AUTH, patch: noUid, emails: EMAILS }).reason, 'AUTHOR_UID_REQUIRED');
  assert.equal(authorize({ op: 'create', auth: { ...AUTH, email: '<NOT_ALLOWED_EMAIL>' }, patch: ok, emails: EMAILS }).reason, 'NOT_ALLOWED_ACCOUNT');
});

test('K02-15 레거시(read_only) — 재시도만 열리고 본문·삭제는 아무도 못 바꾼다', () => {
  // 다른 허용 계정이 레거시 대표님 글을 재시도(error → pending + 부속 3필드)하는 것은 통과
  const retry = authorize({ op: 'patch', auth: OTHER_AUTH, existing: legacyBoss, patch: { status: 'pending', retryCount: 1, retriedAt: clock(), errorReason: '' }, emails: EMAILS });
  assert.equal(retry.ok, true, JSON.stringify(retry));
  // R1 확정: 레거시는 read_only — 본문 수정도, 개별 삭제도 거부
  assert.equal(authorize({ op: 'patch', auth: OTHER_AUTH, existing: legacyBoss, patch: { text: '@꼬미 다시 정리' }, emails: EMAILS }).reason, 'LEGACY_READ_ONLY');
  assert.equal(authorize({ op: 'delete', auth: AUTH, existing: legacyBoss, emails: EMAILS }).reason, 'LEGACY_READ_ONLY');
  // 레거시 직원 답장(sent)은 끝난 기록이라 삭제·본문 수정 자체가 안전 상태가 아니다
  assert.equal(authorize({ op: 'delete', auth: AUTH, existing: legacyAgentReply, emails: EMAILS }).reason, 'DELETE_NOT_SAFE_STATE');
  assert.equal(authorize({ op: 'patch', auth: AUTH, existing: legacyAgentReply, patch: { text: '바꿔치기' }, emails: EMAILS }).reason, 'NOT_SAFE_STATE');
});

test('K02-16 새 글은 작성자만 고치고, 실행 상태·배정은 워커 전용이다', () => {
  const created = buildLiveDirective({ sender: ownerSender, target: target(), text: '지시', authorUid: OWNER_UID, clock }).message;
  assert.equal(authorize({ op: 'delete', auth: OTHER_AUTH, existing: created, emails: EMAILS }).reason, 'NOT_AUTHOR');
  assert.equal(authorize({ op: 'patch', auth: OTHER_AUTH, existing: created, patch: { text: '본문 변조' }, emails: EMAILS }).reason, 'NOT_AUTHOR');
  // R1 확정: 브라우저는 재시도(error → pending)만. 실행 상태·배정·완료는 거부
  assert.equal(authorize({ op: 'patch', auth: AUTH, existing: created, patch: { status: 'received' }, emails: EMAILS }).reason, 'STATUS_WRITE_IS_RETRY_ONLY');
  assert.equal(authorize({ op: 'patch', auth: AUTH, existing: { ...created, status: 'error' }, patch: { assignedTo: 'kkoomi' }, emails: EMAILS }).reason, 'WORKER_ONLY_FIELD');
  assert.equal(authorize({ op: 'patch', auth: AUTH, existing: created, patch: { completedAtISO: clock() }, emails: EMAILS }).reason, 'WORKER_ONLY_FIELD');
  assert.equal(authorize({ op: 'clearAll', auth: AUTH, emails: EMAILS }).reason, 'ROOM_CLEAR_DISABLED');
});

test('K02-17 개별 삭제는 작성자 + 미선점 pending/error 에서만 (R2 CLOSE)', () => {
  const created = buildLiveDirective({ sender: ownerSender, target: target(), text: '지시', authorUid: OWNER_UID, clock }).message;
  const own = (patch) => authorize({ op: 'delete', auth: AUTH, existing: { ...created, ...patch }, emails: EMAILS });
  assert.equal(own({ status: 'pending' }).ok, true, JSON.stringify(own({ status: 'pending' })));
  assert.equal(own({ status: 'error' }).ok, true);
  assert.equal(own({ status: 'pending', assignedTo: 'kkoomi' }).reason, 'DELETE_NOT_SAFE_STATE');
  assert.equal(own({ status: 'received' }).reason, 'DELETE_NOT_SAFE_STATE');
  assert.equal(own({ status: 'working' }).reason, 'DELETE_NOT_SAFE_STATE');
  assert.equal(own({ status: 'done' }).reason, 'DELETE_NOT_SAFE_STATE');
  assert.equal(own({ status: 'answered' }).reason, 'DELETE_NOT_SAFE_STATE');
});

/* ---------------- 스텁 ---------------- */
function fakeWindow({ uid = OWNER_UID, ownerConfigured = true, ownerAllowed = true } = {}) {
  const calls = [];
  const store = new Map();
  const win = {
    localStorage: {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); }
    },
    firebase: {
      apps: [{}],
      auth: () => ({ currentUser: { getIdToken: async () => 'test-token' } })
    },
    VillageAccess: {
      authState: () => ({ state: 'signed_in', signedIn: true, uid, account: { emailHashPrefix: '04e7e8131c42126215258331e1b50860' } }),
      authorize: () => true,
      status: () => ({ owner: { configured: ownerConfigured } }),
      canAccess: () => ({ allowed: ownerAllowed })
    },
    fetch: async (url, options = {}) => {
      const method = options.method || 'GET';
      calls.push({ url, method, body: options.body ? JSON.parse(options.body) : null });
      if (method === 'GET') return { ok: true, json: async () => ({}) };
      return { ok: true, json: async () => ({ name: 'push-key' }) };
    },
    setInterval: () => 0,
    clearInterval: () => {},
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  };
  return { win, calls };
}

function fakeDoc() {
  return { visibilityState: 'visible', dispatchEvent: () => {} };
}

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`ok ${String(count).padStart(2, '0')} ${name}`);
}
console.log(`\nVILLAGE-LIVE-CONTRACT (FINAL-K02): ALL ${count} TESTS PASSED`);
