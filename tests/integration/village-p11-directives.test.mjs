/**
 * VILLAGE-V1.1-P | 실시간 업무지시 · 직원 프로필 · 뭉치 연동 · 응답 감시 회귀 검사 (2026-12-02)
 *
 * 화면 없이 순수 함수와 REST 스텁으로 확인합니다.
 *  - @멘션 자동 인식(개별·복수·전체·충돌 시 개별 우선·미연결 직원 제외)
 *  - 대상 미지정 전송 차단, 전송 후 대상 초기화, 중복 저장 방지
 *  - 직원 프로필 직접 지시(sendTo) — 화면 대상 선택을 건드리지 않음
 *  - 뭉치 정식 연결 / 채티·버핏 미연결(호출 금지)
 *  - 응답 감시 체인(뭉치 → 꼬미 → 포로리), 5분+ '지연' 표시(토큰 만료 단정 없음)
 *  - 비공개 데이터(만다라트) → Life Planner 데이터셋 변환, 운영 현황(미연동 표시)
 */
import assert from 'node:assert/strict';

import {
  MENTION_ALL,
  buildOpsView,
  createRealtimeDirectiveRoom,
  mandalartDatasetFromPrivate,
  parseDirectiveText,
  resolveTarget,
  stripLeadingMentions,
  targetSpecFromText
} from '../../js/village-final.src.js';
import { setKnownExhausted } from '../../integration/daily-ops/staff-availability.mjs';
setKnownExhausted([]); // 대상 라우팅 검사 — 소진표는 staff-availability.test.mjs 에서 따로 검증
import { STAFF_LINKS, isDirectiveConnected } from '../../integration/contract/staff-links.mjs';
import { evaluateAgentWatch, WATCH_STATES } from '../../integration/daily-ops/watch-backup.mjs';

const queued = [];
const test = (name, fn) => queued.push([name, fn]);
const clock = () => 1796217600000;

/* ---------------- 1. @멘션 자동 인식 ---------------- */
test('P11-01 @이름 하나 → 그 직원만', () => {
  const parsed = parseDirectiveText('@꼬미 이번 주 마감 정리해 줘');
  assert.deepEqual(parsed.mentions, ['@꼬미']);
  assert.equal(parsed.all, false);
  const out = targetSpecFromText('@꼬미 이번 주 마감 정리해 줘');
  assert.deepEqual(out.spec, { type: 'staff', ids: ['kkomi'] });
  assert.deepEqual(out.mentions, ['@꼬미']);
});

test('P11-02 복수 멘션 → 모두 대상', () => {
  const out = targetSpecFromText('@꼬미 @곰뎅 @뭉치 확인 부탁해');
  assert.deepEqual(out.spec, { type: 'staff', ids: ['kkomi', 'gomdeng', 'mungchi'] });
  assert.deepEqual(out.mentions, ['@꼬미', '@곰뎅', '@뭉치']);
});

test('P11-03 @전체는 명시했을 때만 전체', () => {
  assert.deepEqual(targetSpecFromText('@전체 주간 보고 정리').spec, { type: 'all' });
  assert.equal(targetSpecFromText('전체 보고 정리').spec, null, '골뱅이 없는 전체는 대상이 아니다');
  assert.deepEqual(resolveTarget({ type: 'all' }).mentions, [MENTION_ALL]);
});

test('P11-04 개별 멘션과 @전체가 함께 있으면 개별 멘션 우선', () => {
  const out = targetSpecFromText('@전체 @꼬미 이건 꼬미만');
  assert.deepEqual(out.spec, { type: 'staff', ids: ['kkomi'] });
  assert.equal(out.all, false);
});

test('P11-05 실행 채널이 없는 직원(채티·버핏) 멘션은 대상에서 빠진다', () => {
  const only = targetSpecFromText('@채티 전략 회의 잡아 줘');
  assert.equal(only.spec, null);
  assert.deepEqual(only.blocked, ['@채티']);
  const mixed = targetSpecFromText('@채티 @꼬미 둘 다');
  assert.deepEqual(mixed.spec, { type: 'staff', ids: ['kkomi'] });
  assert.deepEqual(mixed.blocked, ['@채티']);
  assert.equal(isDirectiveConnected('chatty'), false);
  assert.equal(isDirectiveConnected('buffett'), false);
  assert.equal(isDirectiveConnected('mungchi'), true);
  assert.equal(STAFF_LINKS.mungchi.department, '운영지원실');
});

test('P11-06 앞쪽 멘션은 서버가 다시 붙이므로 본문에서 걷어낸다', () => {
  assert.equal(stripLeadingMentions('@꼬미 @곰뎅 이번 주 마감'), '이번 주 마감');
  assert.equal(stripLeadingMentions('오늘 @꼬미 확인'), '오늘 @꼬미 확인', '문장 중간 멘션은 남긴다');
  assert.equal(stripLeadingMentions('@전체 점검'), '점검');
});

/* ---------------- 2. 대상 미지정 → 전송 차단 · 전송 후 초기화 ---------------- */
function fakeWindow() {
  const calls = [];
  const win = {
    localStorage: { getItem: () => null, setItem: () => {} },
    firebase: { apps: [{}], auth: () => ({ currentUser: { getIdToken: async () => 'test-token' } }) },
    VillageAccess: {
      authState: () => ({ state: 'signed_in', signedIn: true, uid: 'uid-owner-0001', account: { emailHashPrefix: '04e7e813' } }),
      authorize: () => true,
      status: () => ({ owner: { configured: true } }),
      canAccess: () => ({ allowed: true })
    },
    setInterval: () => 0,
    clearInterval: () => {},
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    fetch: async (url, options = {}) => {
      calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
      if ((options.method || 'GET') === 'GET') return { ok: true, json: async () => ({}) };
      return { ok: true, json: async () => ({ name: 'push-key' }) };
    }
  };
  return { win, calls };
}
const fakeDoc = () => ({ visibilityState: 'visible', dispatchEvent: () => {} });

test('P11-07 대상이 없으면 전송하지 않고 안내한다', async () => {
  const { win, calls } = fakeWindow();
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  assert.equal(room.state.targetSpec, null, '기본 대상 선택 없음');
  const out = await room.send('아무 대상 없는 지시');
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'NO_TARGET_SELECTED');
  assert.equal(calls.filter(call => call.method === 'POST').length, 0);
});

test('P11-08 @멘션으로 보내면 그 직원에게만 가고, 보낸 뒤 대상은 비워진다', async () => {
  const { win, calls } = fakeWindow();
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  room.setTarget(targetSpecFromText('@꼬미 마감 정리').spec, 'text');
  const out = await room.send('@꼬미 마감 정리');
  assert.equal(out.ok, true);
  const post = calls.find(call => call.method === 'POST');
  assert.deepEqual(post.body.mentions, ['@꼬미']);
  assert.equal(post.body.text, '@꼬미 마감 정리');
  assert.equal(post.body.target, '@꼬미');
  assert.equal(room.state.targetSpec, null);
});

test('P11-09 개별·복수·전체 대상이 서버 전달 값까지 일치한다', async () => {
  const { win, calls } = fakeWindow();
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  room.setTarget({ type: 'staff', ids: ['kkoomi', 'gomdeng'] });
  await room.send('둘에게');
  room.setTarget({ type: 'all' });
  await room.send('모두에게');
  const posts = calls.filter(call => call.method === 'POST');
  assert.deepEqual(posts[0].body.mentions, ['@꼬미', '@곰뎅']);
  assert.deepEqual(posts[1].body.mentions, ['@전체']);
});

test('P11-10 같은 지시를 4초 안에 두 번 보내면 중복 저장하지 않는다', async () => {
  let now = clock();
  const { win, calls } = fakeWindow();
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock: () => now });
  room.setTarget({ type: 'staff', ids: ['kkomi'] });
  const first = await room.send('같은 지시');
  room.setTarget({ type: 'staff', ids: ['kkomi'] });
  now += 1000;
  const second = await room.send('같은 지시');
  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'DUPLICATE_IGNORED');
  assert.equal(calls.filter(call => call.method === 'POST').length, 1);
});

/* ---------------- 3. 직원 프로필 직접 지시 ---------------- */
test('P11-11 프로필에서 보내면 그 직원에게만 가고 화면 대상 선택은 그대로다', async () => {
  const { win, calls } = fakeWindow();
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  room.setTarget({ type: 'all' });
  const out = await room.sendTo('kkoomi', '프로필에서 바로');
  assert.equal(out.ok, true);
  const post = calls.find(call => call.method === 'POST');
  assert.deepEqual(post.body.mentions, ['@꼬미']);
  assert.deepEqual(room.state.targetSpec, { type: 'all' }, '대화창 대상 선택은 유지');
});

test('P11-12 미연결 직원 프로필에서는 보내지 않는다', async () => {
  const { win, calls } = fakeWindow();
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  for (const staffId of ['chatty', 'buffett']) {
    const out = await room.sendTo(staffId, '보내지면 안 됨');
    assert.equal(out.ok, false);
    assert.equal(out.reason, 'STAFF_NOT_CONNECTED');
  }
  assert.equal(calls.filter(call => call.method === 'POST').length, 0);
});

test('P11-13 뭉치에게도 프로필·대화창 어디서든 지시가 간다', async () => {
  const { win, calls } = fakeWindow();
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  const out = await room.sendTo('mungchi', '운영지원실 확인');
  assert.equal(out.ok, true);
  assert.deepEqual(calls.find(call => call.method === 'POST').body.mentions, ['@뭉치']);
});

/* ---------------- 4. 응답 감시 ---------------- */
test('P11-14 5분 넘게 응답이 없으면 지연(토큰 만료 단정 없음)', () => {
  const now = clock();
  const result = evaluateAgentWatch({
    messages: [
      { id: 'm1', status: 'pending', createdAt: now - 6 * 60 * 1000, mentions: ['@뭉치'] },
      { id: 'm2', status: 'pending', createdAt: now - 2 * 60 * 1000, mentions: ['@꼬미'] }
    ],
    nowMs: now,
    primaryWatcherStatus: { healthy: true, lastHeartbeatAt: now },
    tokenLedger: {},
    alreadyAlertedIds: []
  });
  assert.equal(result.delayedCount, 1);
  assert.equal(result.delayedMessages[0].state, WATCH_STATES.DELAYED);
  assert.equal(result.backupChain.join('>'), 'mungchi>kkoomi>porori');
  assert.equal(result.activeWatcher, 'mungchi');
});

test('P11-15 주담당이 멈추면 1차·2차 백업으로 넘어간다', () => {
  const now = clock();
  const first = evaluateAgentWatch({
    messages: [], nowMs: now,
    primaryWatcherStatus: { healthy: false, lastHeartbeatAt: now - 7 * 60 * 1000 },
    backupWatcherAvailable: true
  });
  assert.equal(first.activeWatcher, 'kkoomi');
  assert.equal(first.mode, 'backup_takeover');
  const second = evaluateAgentWatch({
    messages: [], nowMs: now,
    primaryWatcherStatus: { healthy: false, lastHeartbeatAt: now - 7 * 60 * 1000 },
    backupWatcherAvailable: false
  });
  assert.equal(second.activeWatcher, 'porori');
  assert.equal(second.escalateToPorori, true);
});

test('P11-16 실제 토큰 소진이 확인된 직원만 token_exhausted', () => {
  const now = clock();
  const result = evaluateAgentWatch({
    messages: [{ id: 'm1', status: 'pending', createdAt: now - 6 * 60 * 1000, mentions: ['@곰뎅'] }],
    nowMs: now,
    primaryWatcherStatus: { healthy: true, lastHeartbeatAt: 0 },
    tokenLedger: { gomdeng: { exhausted: true, confirmedAt: '2026-12-02T22:00:00Z' } },
    alreadyAlertedIds: []
  });
  assert.equal(result.delayedMessages[0].state, WATCH_STATES.TOKEN_EXHAUSTED);
});

test('P11-16b heartbeat 근거가 없으면 정상으로 단정하지 않고 미확인', () => {
  const now = clock();
  /* 화면이 넘기던 고정값(healthy:true, lastHeartbeatAt:0) — 실제 생존 신호가 없습니다. */
  const unknown = evaluateAgentWatch({
    messages: [], nowMs: now,
    primaryWatcherStatus: { healthy: true, lastHeartbeatAt: 0 },
    backupWatcherAvailable: true
  });
  assert.equal(unknown.watcherState, 'unknown');
  assert.equal(unknown.watcherHealthy, null);
  assert.equal(unknown.activeWatcher, null, '담당을 뭉치로 단정하지 않는다');
  assert.equal(unknown.mode, 'unknown');
  assert.equal(unknown.backupActive, false, '근거 없이 백업 인계도 단정하지 않는다');
  assert.equal(unknown.heartbeatAt, null);
  /* 상태 자체가 아예 비어 있어도 같습니다. */
  const empty = evaluateAgentWatch({ messages: [], nowMs: now, primaryWatcherStatus: {} });
  assert.equal(empty.mode, 'unknown');
  /* 실제 heartbeat 가 살아 있으면 정상. */
  const alive = evaluateAgentWatch({ messages: [], nowMs: now, primaryWatcherStatus: { lastHeartbeatAt: now - 60 * 1000 } });
  assert.equal(alive.watcherState, 'healthy');
  assert.equal(alive.activeWatcher, 'mungchi');
  assert.equal(alive.heartbeatAt, now - 60 * 1000);
});

/* ---------------- 5. 비공개 데이터 · 운영 현황 ---------------- */
test('P11-17 비공개 만다라트 payload → Life Planner 8영역·64목표', () => {
  const areas = Array.from({ length: 8 }, (_, i) => ({
    name: `영역 ${i + 1}`,
    cells: Array.from({ length: 8 }, (_, s) => ({ text: `목표 ${i + 1}-${s + 1}`, mark: s % 2 ? '○' : '●' }))
  }));
  const ds = mandalartDatasetFromPrivate({ schema: 'village.v1.mandalart', year: 2027, center: '중심', areas });
  assert.equal(ds.areas.length, 8);
  assert.equal(ds.goals.length, 64);
  assert.equal(ds.goals[0].id, 'M27-01-01');
  assert.equal(ds.goals[0].title, '목표 1-1');
  assert.equal(ds.vision, '중심');
  assert.equal(mandalartDatasetFromPrivate({ schema: 'other' }), null);
});

test('P11-18 운영 현황 — 데이터가 없으면 0이 아니라 null(미연동)', () => {
  const view = buildOpsView({ dailyOps: null });
  assert.equal(view.status, 'not_connected');
  assert.equal(view.categories.length, 10);
  assert.ok(view.categories.every(category => category.count === null));
  assert.equal(view.revenue.status, 'unconfirmed');
  assert.equal(view.revenue.monthlyGoal, null);
  assert.equal(view.sns.length, 3);
  assert.ok(view.sns.every(account => account.blspiScore === null));
});

test('P11-19 운영 현황 — 연결된 스냅샷의 값만 표시한다', () => {
  const view = buildOpsView({
    dailyOps: {
      observedAt: '2026-12-02T12:00:00+09:00',
      summary: {
        scheduleByCategory: { visit: 2, kindergarten: 1 },
        scheduleRawCount: 10,
        scheduleDedupCount: 9,
        scheduleBuckets: { due_today: 3 },
        ceoBriefing: { kindergartenNotices: 1, imminentDeadlines: 4 }
      },
      revenue: { status: 'connected', month: '2026-12', monthlyGoal: 4000000, actualAmount: 1500000 },
      snsMetrics: { mirca1004: { lastConfirmedScore: 68.4, lastConfirmedDate: '2026-11-27' } },
      campaigns: [{ id: 'C1', channel: '리빙', type: 'product', completed: false, dueDate: '2026-12-05', title: '테스트' }]
    }
  });
  assert.equal(view.status, 'connected');
  assert.equal(view.categories.find(category => category.key === 'visit').count, 2);
  assert.equal(view.categories.find(category => category.key === 'kindergarten').count, 1);
  assert.equal(view.revenue.achievementRate, 37.5);
  assert.equal(view.kidsnote.count, 1);
  const kkoomi = view.sns.find(account => account.accountId === 'mirca1004');
  assert.equal(kkoomi.blspiScore, 68.4);
  assert.equal(kkoomi.blspiStatus, 'last_confirmed');
  assert.equal(kkoomi.assignedCampaigns.length, 1);
});

for (const [name, fn] of queued) {
  await fn();
  console.log('ok ' + name);
}
console.log(`\nVILLAGE-P11-DIRECTIVES: ALL ${queued.length} TESTS PASSED`);
