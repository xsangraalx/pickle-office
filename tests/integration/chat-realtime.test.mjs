/**
 * 실시간 대화 구독 검사 — 2026-12-03 대표님 지시 2항
 *
 *  · 폴링과 같은 쿼리(`createdAt` 정렬 · 최근 200건)만 구독한다(과거 기록 삭제 없음).
 *  · 구독이 되면 5초 폴링을 돌리지 않는다.
 *  · 구독이 실패하면 조용히 REST 폴링으로 돌아간다.
 *  · stop() 은 구독을 해제한다.
 *
 * 사용: node tests/integration/chat-realtime.test.mjs
 */
import assert from 'node:assert/strict';
import { createRealtimeDirectiveRoom, CHAT_MESSAGES_LIMIT } from '../../js/village-final.src.js';

let n = 0;
const check = (name, fn) => { n += 1; fn(); console.log(`ok ${String(n).padStart(2, '0')} ${name}`); };

function makeFirebase() {
  const ref = {
    onCalls: [], offCalls: [],
    orderByChild(arg) { ref.query = { orderByChild: arg }; return ref; },
    limitToLast(arg) { ref.query.limitToLast = arg; return ref; },
    on(event, cb, err) { ref.onCalls.push({ event, cb, err }); return cb; },
    off(event, cb) { ref.offCalls.push({ event, cb }); }
  };
  const db = { ref(path) { ref.path = path; return ref; } };
  return { firebase: { apps: [{}], database: () => db, auth: () => ({ currentUser: { getIdToken: async () => 'T' } }) }, ref };
}

const intervals = [];
const fakeWin = (firebase) => ({
  firebase,
  setInterval: (fn, ms) => { const id = { fn, ms }; intervals.push(id); return id; },
  clearInterval: (id) => { const i = intervals.indexOf(id); if (i >= 0) intervals.splice(i, 1); },
  setTimeout: () => 0,
  fetch: async () => ({ ok: true, json: async () => ({}) }),
  localStorage: { getItem: () => null, setItem: () => {} }
});

/* 1) 구독 경로 */
{
  intervals.length = 0;
  const { firebase, ref } = makeFirebase();
  const room = createRealtimeDirectiveRoom({ win: fakeWin(firebase), doc: null });
  room.start();

  check('구독은 /messages 경로', () => assert.equal(ref.path, '/messages'));
  check('구독 쿼리는 createdAt 정렬 + 최근 200건', () => {
    assert.equal(ref.query.orderByChild, 'createdAt');
    assert.equal(ref.query.limitToLast, CHAT_MESSAGES_LIMIT);
    assert.equal(CHAT_MESSAGES_LIMIT, 200);
  });
  check('구독이 걸리면 5초 폴링을 만들지 않는다', () => assert.equal(intervals.length, 0));

  ref.onCalls[0].cb({ val: () => ({
    '-b': { createdAt: 2, sender: '대표님', senderId: 'boss', target: '@꼬미', mentions: ['@꼬미'], text: 'new', status: 'sent' },
    '-a': { createdAt: 1, sender: '꼬미', senderId: 'kkoomi', text: 'old', status: 'sent' }
  }) });
  const snap = room.snapshot();
  check('수신한 값을 시간순으로 반영', () => {
    assert.equal(snap.messages.length, 2);
    assert.equal(snap.messages[0].text, 'old');
    assert.equal(snap.messages[1].text, 'new');
    assert.equal(room.state ? room.state.status : 'live', 'live');
  });

  room.stop();
  check('stop() 이 구독을 해제한다', () => assert.equal(ref.offCalls.length, 1));
}

/* 2) 구독 실패 → 폴링 폴백 */
{
  intervals.length = 0;
  const { firebase, ref } = makeFirebase();
  const room = createRealtimeDirectiveRoom({ win: fakeWin(firebase), doc: null });
  room.start();
  ref.onCalls[0].err({ code: 'PERMISSION_DENIED' });
  check('구독 실패 시 폴링으로 복구(5초 간격)', () => {
    assert.equal(intervals.length, 1);
    assert.equal(intervals[0].ms, 5000);
  });
  room.stop();
  check('폴백 후 stop() 은 폴링도 멈춘다', () => assert.equal(intervals.length, 0));
}

/* 3) SDK 가 없으면 종전 폴링 그대로 */
{
  intervals.length = 0;
  const room = createRealtimeDirectiveRoom({ win: fakeWin(undefined), doc: null });
  room.start();
  check('SDK 미로드 환경은 REST 폴링 유지', () => assert.equal(intervals.length, 1));
  room.stop();
}

console.log(`\nCHAT-REALTIME: ${n} checks PASS`);
