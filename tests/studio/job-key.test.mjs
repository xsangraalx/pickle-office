import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_VERSION, ACTION_TYPES, CHANNEL_KEYS, TRANSITIONS,
  requestId, parseRequestId, isDayScoped, channelKeyOf, dayTarget,
  legacyStudioKey, fromLegacyStudioKey,
  canTransition, nextStates, admit, claim, complete,
  SCHEDULED_ACTION_CONTRACTS, scheduledRequestId
} from '../../modules/studio/job-key.mjs';
import { ledgerIntent, createLedgerClient, LEDGER_REPO } from '../../modules/studio/ledger.mjs';

const RANK_ROW = { workId: 'fixture-group', revision: 'r1' };

test('a job key is four stable parts and nothing outside the closed sets', () => {
  assert.equal(CONTRACT_VERSION, 'av-jobkey-1');
  assert.equal(requestId({ actionType: 'rank.revise', channel: 'beauty', targetId: 'fixture-group', revision: 'r1' }),
    'rank.revise:beauty:fixture-group:r1');
  assert.equal(requestId({ actionType: 'sheet.check', channel: 'beauty', targetId: '2026-12-07' }),
    'sheet.check:beauty:2026-12-07:-');
  /* 같은 의도는 같은 키, 리비전이 다르면 다른 작업. */
  assert.equal(requestId({ actionType: 'rank.revise', channel: 'beauty', targetId: 'fixture-group', revision: 'r2' }),
    'rank.revise:beauty:fixture-group:r2');
  /* 닫힌 집합 밖은 키를 만들지 않습니다. */
  assert.equal(requestId({ actionType: 'publish.blog', channel: 'beauty', targetId: 'x' }), null);
  assert.equal(requestId({ actionType: 'sheet.check', channel: 'xsangraalx', targetId: '2026-12-07' }), null);
  assert.equal(requestId({ actionType: 'sheet.check', channel: 'beauty', targetId: '' }), null);
  assert.equal(requestId({ actionType: 'sheet.check', channel: 'beauty', targetId: 'a:b' }), null);
  assert.equal(requestId({ actionType: 'sheet.check', channel: 'beauty', targetId: 'x'.repeat(81) }), null);
  assert.equal(requestId({ actionType: 'sheet.check', channel: 'beauty', targetId: '2026-12-07', revision: 'r 1' }), null);
  assert.equal(requestId(), null);
  assert.deepEqual(ACTION_TYPES.length, new Set(ACTION_TYPES).size);
  assert.deepEqual([...CHANNEL_KEYS], ['beauty', 'living', 'health', 'agency']);
});

test('parsing round-trips and rejects anything it did not produce', () => {
  const key = 'challenge.register:beauty:kw-1.post-2:-';
  assert.equal(requestId(parseRequestId(key)), key);
  assert.equal(parseRequestId(key).targetId, 'kw-1.post-2');
  for (const bad of ['', 'a:b', 'a:b:c', 'a:b:c:d:e', 'rank.revise:beauty:w:r1:extra', 'rank.revise:nope:w:r1', null, 42]) {
    assert.equal(parseRequestId(bad), null, String(bad));
  }
  assert.equal(isDayScoped('sheet.check:beauty:2026-12-07:-'), true);
  assert.equal(isDayScoped('rank.revise:beauty:w:r1'), false);
  assert.equal(isDayScoped('sheet.check:beauty:2026-12-07'), false);
  assert.equal(dayTarget(Date.parse('2026-12-07T16:00:00+09:00')), '2026-12-07');
  assert.equal(dayTarget(Date.parse('2026-12-07T08:00:00Z')), '2026-12-07');
});

test('the ledger key the studio already uses is the same job as the new key', () => {
  const legacy = 'studio.rank.revise:fixture-group:r1';
  assert.equal(legacyStudioKey('rank.revise:beauty:fixture-group:r1'), legacy);
  assert.equal(fromLegacyStudioKey(legacy, 'beauty'), 'rank.revise:beauty:fixture-group:r1');
  assert.equal(legacyStudioKey('sheet.check:beauty:2026-12-07:-'), null);
  assert.equal(fromLegacyStudioKey('studio.rank.revise:fixture-group:r1', 'xsangraalx'), null);
  assert.equal(fromLegacyStudioKey('rank.revise:fixture-group:r1', 'beauty'), null);

  /* 채널을 모르는 예전 호출은 예전 키 그대로 — 기존 원장 레코드와 호환. */
  const withoutChannel = ledgerIntent(RANK_ROW);
  assert.equal(withoutChannel.key, legacy);
  assert.equal(withoutChannel.requestId, undefined);
  /* 채널을 알면 같은 키에 계약 requestId가 붙습니다. */
  const withChannel = ledgerIntent(RANK_ROW, '뷰티');
  assert.equal(withChannel.key, legacy);
  assert.equal(withChannel.requestId, 'rank.revise:beauty:fixture-group:r1');
});

test('manual and scheduled runs share one requestId at the atomic bridge', async () => {
  const seen = [];
  const records = new Map();
  let bookings = 0;
  const bridge = {
    repository: LEDGER_REPO,
    async reserveOrRead(intent) {
      seen.push(intent);
      const id = intent.requestId ?? intent.key;
      if (!records.has(id)) { records.set(id, { repository: LEDGER_REPO, key: id, recordId: 'record-1' }); bookings++; }
      return records.get(id);
    },
    lookup(intent) { return records.get(intent.requestId ?? intent.key); }
  };
  const manual = createLedgerClient(() => true, bridge);
  const scheduled = createLedgerClient(() => true, bridge);
  await Promise.all([
    manual.perform(RANK_ROW, false, '뷰티'),
    manual.perform(RANK_ROW, false, '뷰티'),
    scheduled.perform(RANK_ROW, false, '뷰티')
  ]);
  assert.equal(bookings, 1);
  assert.ok(seen.every(intent => intent.requestId === 'rank.revise:beauty:fixture-group:r1'));
  assert.ok(seen.every(intent => intent.key === 'studio.rank.revise:fixture-group:r1'));
  /* 다른 리비전은 다른 작업이므로 따로 예약됩니다. */
  await manual.perform({ ...RANK_ROW, revision: 'r2' }, false, '뷰티');
  assert.equal(bookings, 2);
});

test('state transitions follow the contract and nothing else', () => {
  assert.deepEqual(nextStates('requested'), ['queued', 'canceled']);
  assert.deepEqual(nextStates('running'), ['succeeded', 'failed']);
  assert.deepEqual(nextStates('succeeded'), []);
  assert.deepEqual(nextStates('bogus'), []);
  assert.equal(canTransition('failed', 'queued'), true);
  assert.equal(canTransition('failed', 'succeeded'), false);
  assert.equal(canTransition('canceled', 'queued'), false);
  for (const [from, list] of Object.entries(TRANSITIONS)) {
    for (const to of list) assert.ok(TRANSITIONS[to] !== undefined, `${from}->${to}`);
  }
});

test('a second click cannot create a second job while the first is alive', () => {
  const now = 1_000_000;
  assert.deepEqual(admit(null), { decision: 'enqueue', state: 'requested', attempt: 0 });
  assert.equal(admit({ state: 'requested' }).decision, 'duplicate');
  assert.equal(admit({ state: 'queued' }).decision, 'duplicate');
  assert.equal(admit({ state: 'running', leaseUntil: now + 1000 }, { now }).decision, 'duplicate');
  assert.equal(admit({ state: 'running', leaseUntil: now - 1 }, { now }).decision, 'reclaim');
  assert.equal(admit({ state: 'running' }, { now }).decision, 'reclaim');
  assert.equal(admit({ state: 'succeeded' }).decision, 'already_succeeded');
  assert.deepEqual(admit({ state: 'failed', attempt: 1 }), { decision: 'retry', state: 'queued', attempt: 2 });
  assert.deepEqual(admit({ state: 'canceled', attempt: 0 }), { decision: 'requeue', state: 'queued', attempt: 0 });
  assert.equal(admit({ state: 'mystery' }).decision, 'blocked');
});

test('one planning run cannot be claimed twice, and an empty lease can be taken over', () => {
  const now = 5_000;
  const queued = { state: 'queued', attempt: 0 };
  const first = claim(queued, { workerId: 'worker-a', now, leaseMs: 1000 });
  assert.equal(first.ok, true);
  assert.equal(first.record.state, 'running');
  assert.equal(first.record.leaseUntil, now + 1000);
  assert.equal(queued.state, 'queued', '원본 레코드를 바꾸지 않습니다');
  const held = claim(first.record, { workerId: 'worker-b', now: now + 500, leaseMs: 1000 });
  assert.equal(held.ok, false);
  assert.equal(held.reason, 'LEASE_HELD');
  const taken = claim(first.record, { workerId: 'worker-b', now: now + 1001, leaseMs: 1000 });
  assert.equal(taken.ok, true);
  assert.equal(taken.takeover, true);
  assert.equal(claim(queued, { workerId: '', now }).reason, 'WORKER_ID_REQUIRED');
  assert.equal(claim({ state: 'succeeded' }, { workerId: 'w', now }).reason, 'NOT_QUEUED');
  assert.equal(claim(null, { workerId: 'w', now }).reason, 'NOT_FOUND');
});

test('a second completion is refused; a repeated identical completion is a no-op', () => {
  const running = { state: 'running', attempt: 2, workerId: 'w' };
  const done = complete(running, { attempt: 2, outcome: 'succeeded', resultId: 'post-1', now: 10 });
  assert.equal(done.ok, true);
  assert.equal(done.record.state, 'succeeded');
  assert.equal(done.record.resultId, 'post-1');
  assert.equal(running.state, 'running');
  /* 재전송: 같은 결과는 중복으로 인정하고 아무것도 바꾸지 않음. */
  assert.deepEqual(complete(done.record, { attempt: 2, outcome: 'succeeded', resultId: 'post-1' }),
    { ok: true, duplicate: true, record: done.record });
  /* 다른 결과를 덮어쓰는 두 번째 완료는 거부. */
  assert.equal(complete(done.record, { attempt: 2, outcome: 'succeeded', resultId: 'post-9' }).reason, 'ALREADY_FINISHED');
  /* 이전 실행권(attempt)의 늦은 완료는 거부. */
  assert.equal(complete(running, { attempt: 1, outcome: 'succeeded' }).reason, 'STALE_ATTEMPT');
  assert.equal(complete(running, { attempt: 2, outcome: 'unknown' }).reason, 'INVALID_OUTCOME');
  assert.equal(complete({ state: 'queued', attempt: 0 }, { attempt: 0, outcome: 'failed' }).reason, 'NOT_RUNNING');
  assert.equal(complete(running, { attempt: 2, outcome: 'failed' }).record.state, 'failed');
});

test('existing scheduled actions map onto the same keys instead of inventing new ones', () => {
  assert.equal(scheduledRequestId('🔍 블로그 자동화 오류 감시', { targetId: '2026-12-07' }),
    'sheet.check:beauty:2026-12-07:-');
  /* 리빙은 꼬미 담당 — 같은 규칙, 채널만 바꿔 계산합니다. */
  assert.equal(scheduledRequestId('🔍 블로그 자동화 오류 감시', { channel: 'living', targetId: '2026-12-07' }),
    'sheet.check:living:2026-12-07:-');
  assert.equal(scheduledRequestId('🛍️ 체험단 선정건 자동 반영', { targetId: '2026-12-07' }),
    'review.sync:beauty:2026-12-07:-');
  assert.equal(scheduledRequestId('🛍️ 체험단 선정건 자동 반영',
    { perItem: true, targetId: 'CMP-123', revision: 'r2' }), 'review.add:beauty:CMP-123:r2');
  assert.equal(scheduledRequestId('🛍️ 체험단 선정건 자동 반영', { perItem: true, targetId: 'CMP-123' }), null);
  assert.equal(scheduledRequestId('🏆 뷰티 키워드 챌린지 자동 등록', { targetId: '2026-12-07' }),
    'challenge.scan:beauty:2026-12-07:-');
  assert.equal(scheduledRequestId('🏆 뷰티 키워드 챌린지 자동 등록',
    { perItem: true, targetId: 'kw-1.post-2' }), 'challenge.register:beauty:kw-1.post-2:-');
  assert.equal(scheduledRequestId('📰 뷰티 인플루언서 토픽 임시저장 준비', { targetId: '2026-12-07' }),
    'topic.draft:beauty:2026-12-07:-');
  assert.equal(scheduledRequestId('자동화 스튜디오 · 보완 요청(원장)',
    { targetId: 'fixture-group', revision: 'r1' }), 'rank.revise:beauty:fixture-group:r1');
  assert.equal(scheduledRequestId('자동화 스튜디오 · 보완 요청(원장)', { targetId: 'fixture-group' }), null);
  assert.equal(scheduledRequestId('없는 작업', { targetId: '2026-12-07' }), null);
  for (const rule of Object.values(SCHEDULED_ACTION_CONTRACTS)) {
    assert.ok(ACTION_TYPES.includes(rule.actionType));
    assert.ok(CHANNEL_KEYS.includes(rule.channel));
  }
});

test('the studio button and the scheduled action collide on purpose, in one record', async () => {
  /* 서버 원자 예약 경계를 흉내 낸 저장소: requestId 하나에 레코드 하나. */
  const store = new Map();
  function submit(key, { now = 1_000 } = {}) {
    const existing = store.get(key) ?? null;
    const verdict = admit(existing, { now });
    if (verdict.decision === 'enqueue') { store.set(key, { key, state: 'requested', attempt: 0 }); return 'created'; }
    if (verdict.decision === 'retry' || verdict.decision === 'requeue') {
      store.set(key, { ...existing, state: 'queued', attempt: verdict.attempt }); return verdict.decision;
    }
    return verdict.decision;
  }
  const fromStudio = ledgerIntent(RANK_ROW, '뷰티').requestId;
  const fromSchedule = scheduledRequestId('자동화 스튜디오 · 보완 요청(원장)', { targetId: 'fixture-group', revision: 'r1' });
  assert.equal(fromStudio, fromSchedule);
  assert.equal(submit(fromStudio), 'created');
  assert.equal(submit(fromSchedule), 'duplicate');
  assert.equal(store.size, 1);
  /* 실패하면 같은 키로 한 번 더 대기(재시도), 두 번째 완료는 따로 만들지 않습니다. */
  store.set(fromStudio, { key: fromStudio, state: 'failed', attempt: 0 });
  assert.equal(submit(fromSchedule), 'retry');
  assert.equal(store.get(fromStudio).attempt, 1);
  assert.equal(store.size, 1);
});
