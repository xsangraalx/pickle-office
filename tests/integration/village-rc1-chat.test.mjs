/**
 * VILLAGE-FINAL-INTEGRATION | RC1 실제 업무 지시·회신 채팅 회귀 검사 (2026-12-02)
 *
 * 화면 없이 순수 함수·방(REST 스텁)으로 확인합니다.
 *  - 개별 · 복수 · 부서 · 전체 지시의 멘션·대상
 *  - 발신자 고정(세션)과 소유자 스코프(사칭 방지)
 *  - 상태 4단계(저장 → 직원 수신 → 실행 → 회신) 해석과 집계
 *  - 첨부(기존 계약: dataUrl · 최대 3개 · 1.5MB) 전송
 *  - 알림 배지 기준(새 남의 메시지 수)
 */
import assert from 'node:assert/strict';

import { resolveTarget, readPrincipal, createRealtimeDirectiveRoom } from '../../js/village-final.src.js';
import { setKnownExhausted } from '../../integration/daily-ops/staff-availability.mjs';
setKnownExhausted([]); // 대상 라우팅 검사 — 소진표는 staff-availability.test.mjs 에서 따로 검증
import {
  DIRECTIVE_STAGES,
  directiveCounts,
  directiveStatus,
  isDirective,
  statusOf,
  unreadCount
} from '../../js/village-directive-status.mjs';
import { buildMessage, mentionsForTarget } from '../../integration/functional-upgrade/directives/chat-bridge.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);
const clock = () => 1795912280142;

/* ---------------- 1. 대상 선택 ---------------- */
test('RC1-01 개별 직원 지시 — @꼬미 한 명', () => {
  const out = resolveTarget({ type: 'staff', id: 'kkoomi' });
  assert.equal(out.kind, 'staff');
  assert.deepEqual(out.mentions, ['@꼬미']);
  assert.equal(out.label, '꼬미');
  assert.deepEqual(out.target.staffIds, ['kkomi']);
});

test('RC1-02 복수 직원 지시 — 고른 직원 모두 멘션', () => {
  const out = resolveTarget({ type: 'staff', ids: ['kkoomi', 'gomdeng', 'chati'] });
  assert.equal(out.kind, 'staff');
  // VILLAGE-V1.1-P — 채티는 실행 채널 미연결이라 대상이 아니다(뭉치가 정식 대상).
  /* VILLAGE-V1.2-P 6 — 소진표가 비어 있으면 고른 직원 모두가 대상이다(소진 제외는 availability 테스트). */
  assert.deepEqual(out.mentions, ['@꼬미', '@곰뎅']);
  assert.equal(out.label, '꼬미 · 곰뎅');
  assert.deepEqual(out.target.staffIds.sort(), ['gomdeng', 'kkomi'].sort());
});

test('RC1-03 복수 선택에 실행 권한 없는 직원은 빼고 알린다', () => {
  // VILLAGE-V1.1-P — 뭉치는 정식 대상으로 연결되었고, 채티가 제외 대상이 되었다.
  const out = resolveTarget({ type: 'staff', ids: ['kkoomi', 'mungchi'] });
  assert.deepEqual(out.mentions, ['@꼬미', '@뭉치']);
  assert.equal(out.note, null);
  const withChati = resolveTarget({ type: 'staff', ids: ['kkoomi', 'chati'] });
  assert.deepEqual(withChati.mentions, ['@꼬미']);
  assert.match(String(withChati.note), /채티/);
  const none = resolveTarget({ type: 'staff', ids: ['buffett'] });
  assert.equal(none.kind, 'none');
  assert.match(String(none.note), /업무 실행 권한/);
});

test('RC1-04 부서·전체·건물 지시', () => {
  const dept = resolveTarget({ type: 'dept', dept: '경영총괄실' });
  assert.equal(dept.kind, 'dept');
  assert.deepEqual(dept.mentions, ['@곰뎅']);
  assert.deepEqual(resolveTarget({ type: 'all' }).mentions, ['@전체']);
  const hq = resolveTarget({ type: 'building', id: 'hq' });
  assert.equal(hq.kind, 'building');
  // VILLAGE-V1.1-P — hq 지시 대상은 곰뎅(경영총괄실) · 뭉치(운영지원실).
  assert.deepEqual(hq.mentions.sort(), ['@곰뎅', '@뭉치'].sort());
  const cafe = resolveTarget({ type: 'building', id: 'cafe' });
  assert.equal(cafe.kind, 'none');
});

test('RC1-05 chat-bridge 멘션은 복수 직원을 모두 남긴다', () => {
  assert.deepEqual(
    mentionsForTarget({ kind: 'staff', staffIds: ['kkomi', 'gomdeng'] }).sort(),
    ['@곰뎅', '@꼬미'].sort()
  );
});

/* ---------------- 2. 발신자·사칭 방지 ---------------- */
test('RC1-06 소유자 스코프 설정 전 — 허용 계정이라도 대표님으로 보내지 않는다(fail-closed)', () => {
  const p = readPrincipal(fakeWindow({ ownerConfigured: false }).win);
  assert.equal(p.authenticated, true);
  assert.equal(p.isOwner, false);
  assert.equal(p.ownerMode, 'owner_unconfigured');
});

test('RC1-07 소유자 스코프 설정 후 — 소유자만 대표님으로 보낸다', () => {
  const owner = readPrincipal(fakeWindow({ ownerConfigured: true, ownerAllowed: true }).win);
  assert.equal(owner.isOwner, true);
  assert.equal(owner.ownerMode, 'owner_verified');
  const other = readPrincipal(fakeWindow({ ownerConfigured: true, ownerAllowed: false }).win);
  assert.equal(other.authenticated, true);
  assert.equal(other.isOwner, false);
  assert.equal(other.ownerMode, 'not_owner');
});

test('RC1-08 로그인 세션이 없으면 발신자를 정하지 않는다', () => {
  const p = readPrincipal({ VillageAccess: { authState: () => ({ state: 'signed_out', signedIn: false }), authorize: () => false } });
  assert.equal(p.authenticated, false);
  assert.equal(p.ownerMode, 'unauthenticated');
});

/* ---------------- 3. 메시지 만들기 ---------------- */
test('RC1-09 복수 지시 메시지는 기존 /messages 형식 그대로', () => {
  const built = buildMessage({
    sender: { authenticated: true, isOwner: true },
    target: { kind: 'staff', staffIds: ['kkomi', 'gomdeng'] },
    text: '이번 주 마감 정리해 줘',
    clock
  });
  assert.equal(built.ok, true);
  assert.equal(built.message.senderId, 'boss');
  assert.deepEqual(built.message.mentions, ['@꼬미', '@곰뎅']);
  assert.equal(built.message.target, '@꼬미');
  assert.equal(built.message.text, '@꼬미 @곰뎅 이번 주 마감 정리해 줘');
  assert.equal(built.message.status, 'pending');
});

test('RC1-10 첨부만 있는 메시지 — 본문 없이 저장(기존 대시보드와 같은 계약)', () => {
  const dataUrl = 'data:image/webp;base64,AAAA';
  const built = buildMessage({
    sender: { authenticated: true, isOwner: true },
    target: { kind: 'staff', staffIds: ['kkomi'] },
    text: '',
    attachments: [{ name: '현황.png', type: 'image/webp', size: 1200, kind: 'image', dataUrl }],
    clock
  });
  assert.equal(built.ok, true);
  assert.equal(built.message.text, '');
  assert.equal(built.message.attachments.length, 1);
  assert.equal(built.message.attachmentsV, 1);
  assert.equal(buildMessage({ sender: { authenticated: true, isOwner: true }, target: { kind: 'staff', staffIds: ['kkomi'] }, text: '' }).reason, 'TEXT_REQUIRED');
});

/* ---------------- 4. 상태 4단계 ---------------- */
test('RC1-11 원본 status → 저장·수신·실행·회신', () => {
  assert.equal(directiveStatus('pending').stage, 'saved');
  assert.equal(directiveStatus('received').stage, 'received');
  assert.equal(directiveStatus('seen').stage, 'received');
  assert.equal(directiveStatus('working').stage, 'working');
  assert.equal(directiveStatus('running').stage, 'working');
  assert.equal(directiveStatus('answered').stage, 'answered');
  assert.equal(directiveStatus('done').stage, 'answered');
  assert.equal(directiveStatus('error').stage, 'error');
  assert.equal(directiveStatus('sent'), null, '답장은 지시 단계가 아니다');
  assert.deepEqual(DIRECTIVE_STAGES.map(step => step.key), ['saved', 'received', 'working', 'answered']);
  assert.equal(directiveStatus('알 수 없음'), null);
  assert.equal(statusOf({ status: '알 수 없음' }).stage, 'saved', '모르는 값은 저장됨으로 본다');
});

test('RC1-12 지시 집계 — 회신 대기(open)는 회신 전 단계', () => {
  const messages = [
    { key: 'a', mentions: ['@꼬미'], status: 'pending', text: '@꼬미 a' },
    { key: 'b', mentions: ['@꼬미'], status: 'received', text: '@꼬미 b' },
    { key: 'c', mentions: ['@꼬미'], status: 'working', text: '@꼬미 c' },
    { key: 'd', mentions: ['@꼬미'], status: 'answered', text: '@꼬미 d' },
    { key: 'e', mentions: ['@꼬미'], status: 'failed', text: '@꼬미 e' },
    { key: 'f', senderId: 'kkoomi', replyTo: 'd', status: 'sent', text: '완료했습니다' },
    { key: 'g', senderId: 'gomdeng', mentions: [], status: 'sent', text: '안내' },
    { key: 'h', senderId: 'gomdeng', mentions: ['@포로리'], status: 'sent', text: '보고입니다' }
  ];
  const counts = directiveCounts(messages);
  assert.deepEqual(counts, { total: 5, saved: 1, received: 1, working: 1, answered: 1, error: 1, stale: 0, open: 3 });
  assert.equal(isDirective(messages[5]), false, '답장은 지시가 아니다');
  assert.equal(isDirective(messages[7]), false, 'sent 본문(직원 보고)은 지시가 아니다 — 예전엔 저장으로 새었습니다');
});

test('RC1-12b 지시 집계 — 답장이 달린 지시는 상태가 pending 이어도 회신으로 센다', () => {
  const messages = [
    { key: 'a', mentions: ['@꼬미'], status: 'pending', text: '@꼬미 a', createdAt: 1000 },
    { key: 'b', mentions: ['@곰뎅'], status: 'pending', text: '@곰뎅 b', createdAt: 1000 },
    { key: 'r', senderId: 'kkoomi', replyTo: 'a', status: 'sent', text: '했습니다', createdAt: 2000 }
  ];
  const counts = directiveCounts(messages, { now: 3000 });
  assert.equal(counts.answered, 1, '답장이 있으면 회신');
  assert.equal(counts.saved, 1, '답장이 없는 지시만 저장');
  assert.equal(counts.open, 1);
});

test('RC1-12c 지시 집계 — 24시간 넘게 미종료인 지시는 open 이 아니라 stale 로 센다', () => {
  const day = 24 * 60 * 60 * 1000;
  const messages = [
    { key: 'old', mentions: ['@꼬미'], status: 'pending', text: '@꼬미 old', createdAt: 1000 },
    { key: 'new', mentions: ['@꼬미'], status: 'pending', text: '@꼬미 new', createdAt: 1000 + day }
  ];
  const counts = directiveCounts(messages, { now: 1000 + day + 1000 });
  assert.equal(counts.stale, 1);
  assert.equal(counts.open, 1);
  assert.equal(counts.saved, 2, '단계 자체는 그대로 센다');
});

test('RC1-13 알림 배지 — 마지막으로 본 뒤 온 남의 메시지', () => {
  const messages = [
    { senderId: 'boss', createdAt: 100 },
    { senderId: 'kkoomi', createdAt: 90 },
    { senderId: 'kkoomi', createdAt: 200 },
    { senderId: 'gomdeng', createdAt: 300 }
  ];
  assert.equal(unreadCount(messages, 150), 2);
  assert.equal(unreadCount(messages, 300), 0);
  assert.equal(unreadCount(messages, 0), 3);
});

/* ---------------- 5. 방(REST) 전송 ---------------- */
test('RC1-14 방은 복수 대상·첨부를 기존 방에 그대로 쓴다', async () => {
  /* 2026-12-03 — 허용 계정 폴백 제거: 실제 소유자 확인(ownerConfigured)이 있어야 대표님으로 보냅니다. */
  const { win, calls } = fakeWindow({ ownerConfigured: true, ownerAllowed: true, withFetch: true });
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  room.setTarget({ type: 'staff', ids: ['kkoomi', 'gomdeng'] });
  const out = await room.send('마감 정리', {
    attachments: [{ name: '표.png', type: 'image/webp', size: 10, kind: 'image', dataUrl: 'data:image/webp;base64,AAAA' }]
  });
  assert.equal(out.ok, true);
  const post = calls.find(call => call.method === 'POST');
  assert.ok(post, 'POST /messages.json 이 있어야 한다');
  assert.ok(post.url.includes('/messages.json'));
  assert.deepEqual(post.body.mentions, ['@꼬미', '@곰뎅']);
  assert.equal(post.body.senderId, 'boss');
  assert.equal(post.body.status, 'pending');
  assert.equal(post.body.authorUid, 'uid-owner-0001', 'FINAL-K02 — 브라우저 작성은 로그인 계정 UID 를 남긴다');
  assert.equal(post.body.attachments.length, 1);
  // VILLAGE-V1.1-P — 보낸 뒤 대상은 비워진다(다음 지시는 다시 대상을 정해야 한다).
  assert.equal(room.state.targetSpec, null);
});

test('RC1-15 소유자 아님으로 확인되면 전송을 거부한다', async () => {
  const { win, calls } = fakeWindow({ ownerConfigured: true, ownerAllowed: false, withFetch: true });
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  room.setTarget({ type: 'staff', ids: ['kkoomi'] });
  const out = await room.send('보내지면 안 되는 지시');
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'SENDER_NOT_IDENTIFIED');
  assert.equal(calls.filter(call => call.method === 'POST').length, 0);
});

test('RC1-16 1.5MB 를 넘는 첨부는 보내지 않는다', async () => {
  const { win, calls } = fakeWindow({ ownerConfigured: false, withFetch: true });
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  const out = await room.send('큰 파일', { attachments: [{ name: 'big.bin', size: 2 * 1024 * 1024, kind: 'file', dataUrl: 'data:application/octet-stream;base64,AAAA' }] });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'ATTACHMENT_TOO_LARGE');
  assert.equal(calls.filter(call => call.method === 'POST').length, 0);
});

/* ---------------- 스텁 ---------------- */
function fakeWindow({ ownerConfigured = false, ownerAllowed = false, withFetch = false, uid = 'uid-owner-0001' } = {}) {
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
    setInterval: () => 0,
    clearInterval: () => {},
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  };
  if (withFetch) {
    win.fetch = async (url, options = {}) => {
      const method = options.method || 'GET';
      calls.push({ url, method, body: options.body ? JSON.parse(options.body) : null });
      if (method === 'GET') return { ok: true, json: async () => ({}) };
      return { ok: true, json: async () => ({ name: 'push-key' }) };
    };
  }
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
console.log(`\nVILLAGE-RC1-CHAT: ALL ${count} TESTS PASSED`);
