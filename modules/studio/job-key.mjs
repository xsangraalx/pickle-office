/* 공통 작업 ID(멱등 키) 계약 — av-jobkey-1
 *
 * 수동 실행(스튜디오 버튼)과 예약 실행(스케줄 액션·워커)이 **같은 작업을 두 번 만들지 않게**
 * 두 경로가 같은 문자열을 계산하고, 서버(원자적 예약 경계)가 그 문자열로 한 레코드만 갖습니다.
 * 브라우저 메모리 락은 증거가 아니므로 이 모듈은 키를 '결정'할 뿐 예약하지 않습니다.
 *
 *   requestId = `${actionType}:${channel}:${targetId}:${revision}`
 *
 *   actionType  ACTION_TYPES 중 하나 — 동작 종류(무엇을 하는가)
 *   channel     CHANNEL_KEYS 중 하나 — 어느 채널의 일인가. 블로그 계정 아이디는 키에 넣지 않는다
 *               (공개 저장소에 계정↔채널 매핑이 남지 않게 하는 규칙과 같은 이유).
 *   targetId    원본이 안정적으로 주는 식별자 — 원고 workId · 키워드 id · 캠페인 id ·
 *               날짜 단위 작업이면 대상 날짜(YYYY-MM-DD)
 *   revision    원본 리비전. 리비전이 바뀌면 다른 작업이다. 날짜 단위 작업은 '-'
 *
 * 각 구성요소는 `[A-Za-z0-9._-]`, 1~80자. 하나라도 규칙을 벗어나면 null을 돌려주고
 * 호출자는 작업을 만들지 않습니다(fail-closed).
 *
 * 상태 전이
 *   requested → queued → running → succeeded | failed
 *   requested | queued | running → canceled
 *   failed → queued            (재시도: 같은 requestId, attempt+1)
 *   succeeded / canceled       (끝 — 같은 requestId로 다시 만들지 않음)
 */

export const CONTRACT_VERSION = 'av-jobkey-1';

export const ACTION_TYPES = Object.freeze([
  'sheet.check',        // 시트 점검(08:30 감시 등) — 대상: 날짜
  'review.sync',        // 체험단 사이트 선정건 확인 — 대상: 날짜
  'review.add',         // 선정된 캠페인 1건 시트 반영 — 대상: 캠페인 id
  'topic.draft',        // 인플루언서 토픽 임시저장 — 대상: 날짜(1일 1건 슬롯)
  'challenge.scan',     // 키워드 챌린지 미참여/이탈 점검 — 대상: 날짜(48h 주기 실행일)
  'challenge.register', // 키워드 1개에 글 1편 등록 — 대상: `{keywordId}.{postId}`
  'rank.revise',        // 3위 밖 키워드 보완 요청(스튜디오) — 대상: 원고 workId
  'content.publish',    // 원고 1건 발행/예약 — 대상: 원고 workId
  'content.draft'       // 원고 1건 작성 — 대상: 원고 workId
]);

export const CHANNEL_KEYS = Object.freeze(['beauty', 'living', 'health', 'agency']);

export const JOB_STATES = Object.freeze(['requested', 'queued', 'running', 'succeeded', 'failed', 'canceled']);

export const TRANSITIONS = Object.freeze({
  requested: Object.freeze(['queued', 'canceled']),
  queued: Object.freeze(['running', 'canceled']),
  running: Object.freeze(['succeeded', 'failed']),
  failed: Object.freeze(['queued']),
  succeeded: Object.freeze([]),
  canceled: Object.freeze([])
});

const PART = /^[A-Za-z0-9._-]{1,80}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function part(value) {
  return typeof value === 'string' && PART.test(value) ? value : null;
}

/* 화면 채널 이름 → 계약 채널 키. 모르는 이름은 null(추측하지 않음). */
export function channelKeyOf(name) {
  const key = { 뷰티: 'beauty', beauty: 'beauty', 리빙: 'living', living: 'living', 생건: 'health', health: 'health', 대행: 'agency', agency: 'agency' }[name];
  return key || null;
}

/* 날짜 단위 작업의 targetId — 실행일(KST). 하루에 한 번이면 충분한 작업에 씁니다. */
export function dayTarget(now = Date.now()) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}

export function requestId({ actionType, channel, targetId, revision = '-' } = {}) {
  if (!ACTION_TYPES.includes(actionType)) return null;
  if (!CHANNEL_KEYS.includes(channel)) return null;
  const target = part(targetId);
  const rev = part(revision);
  if (!target || !rev) return null;
  return [actionType, channel, target, rev].join(':');
}

/* requestId → 구성요소. 형식이 아니면 null. (구성요소에 ':'가 없으므로 4칸 고정) */
export function parseRequestId(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split(':');
  if (parts.length !== 4) return null;
  const [actionType, channel, targetId, revision] = parts;
  if (requestId({ actionType, channel, targetId, revision }) !== value) return null;
  return Object.freeze({ actionType, channel, targetId, revision });
}

/* 날짜 단위 target인지 — 재실행 판단(같은 날 두 번 vs 다른 날)에 씁니다. */
export function isDayScoped(value) {
  const parsed = parseRequestId(value);
  return !!parsed && DATE.test(parsed.targetId) && parsed.revision === '-';
}

/* 기존 스튜디오 원장 키(`modules/studio/ledger.mjs`)와의 다리.
 *
 * 지금까지 브라우저 버튼이 원장에 예약하던 키는 `studio.rank.revise:{workId}:{revision}` 이고
 * 채널이 없습니다. 두 채널의 sheet 행 id가 겹칠 수 있어 그대로는 수동·예약 중복을 막을 수
 * 없습니다(Codex 격리 시험 결론). 그래서 계약 키를 정본으로 두고, 기존 원장 레코드는
 * 아래 변환으로 **같은 작업**임을 확인해 이중 조회합니다. */
export function legacyStudioKey(value) {
  const parsed = parseRequestId(value);
  if (!parsed || parsed.actionType !== 'rank.revise') return null;
  return `studio.${parsed.actionType}:${parsed.targetId}:${parsed.revision}`;
}

export function fromLegacyStudioKey(key, channel) {
  if (typeof key !== 'string') return null;
  const match = /^studio\.([a-z.]+):([A-Za-z0-9._-]{1,80}):([A-Za-z0-9._-]{1,80})$/.exec(key);
  if (!match) return null;
  return requestId({ actionType: match[1], channel, targetId: match[2], revision: match[3] });
}

/* ── 상태 전이 ─────────────────────────────────────────────── */

export function canTransition(from, to) {
  return Array.isArray(TRANSITIONS[from]) && TRANSITIONS[from].includes(to);
}

export function nextStates(state) {
  return Array.isArray(TRANSITIONS[state]) ? [...TRANSITIONS[state]] : [];
}

/* 새 요청을 받아들일지 결정합니다. 레코드를 만들지 않고 결정만 돌려줍니다.
 *   enqueue           새 레코드(requested)
 *   duplicate         진행 중(요청·대기·실행) — 기존 레코드를 그대로 보여줌
 *   reclaim           실행 중이지만 실행권(lease)이 만료 — 같은 레코드로 다시 실행
 *   already_succeeded 끝난 작업 — 다시 실행하지 않음
 *   retry             실패한 작업 — 같은 키로 다시 대기(failed → queued)
 *   requeue           취소한 작업 — 사용자가 다시 눌렀을 때만 대기로 되돌림
 */
export function admit(existing, { now = Date.now(), leaseMs = 15 * 60000 } = {}) {
  if (!existing || typeof existing !== 'object') return { decision: 'enqueue', state: 'requested', attempt: 0 };
  const state = existing.state;
  const attempt = Number.isSafeInteger(existing.attempt) && existing.attempt >= 0 ? existing.attempt : 0;
  if (state === 'succeeded') return { decision: 'already_succeeded', state, attempt };
  if (state === 'failed') return { decision: 'retry', state: 'queued', attempt: attempt + 1 };
  if (state === 'canceled') return { decision: 'requeue', state: 'queued', attempt };
  if (state === 'running') {
    const lease = Number.isFinite(existing.leaseUntil) ? existing.leaseUntil : 0;
    if (lease > now) return { decision: 'duplicate', state, attempt, leaseUntil: lease };
    return { decision: 'reclaim', state: 'running', attempt, leaseMs };
  }
  if (state === 'requested' || state === 'queued') return { decision: 'duplicate', state, attempt };
  /* 알 수 없는 상태 — 새 작업으로 취급하지 않습니다. */
  return { decision: 'blocked', state: state ?? null, attempt };
}

/* 실행권 획득 — 대기 중인 작업만 실행으로 옮깁니다. 만료된 실행권은 넘겨받습니다.
 * 돌려주는 레코드는 새 객체이고 입력은 바꾸지 않습니다. */
export function claim(record, { workerId, now = Date.now(), leaseMs = 15 * 60000 } = {}) {
  const id = part(workerId);
  if (!id) return { ok: false, reason: 'WORKER_ID_REQUIRED' };
  if (!record || typeof record !== 'object') return { ok: false, reason: 'NOT_FOUND' };
  const attempt = Number.isSafeInteger(record.attempt) && record.attempt >= 0 ? record.attempt : 0;
  const leaseUntil = now + leaseMs;
  if (record.state === 'queued') {
    return { ok: true, record: { ...record, state: 'running', attempt, workerId: id, leaseUntil, startedAt: now } };
  }
  if (record.state === 'running') {
    const lease = Number.isFinite(record.leaseUntil) ? record.leaseUntil : 0;
    if (lease > now) return { ok: false, reason: 'LEASE_HELD', leaseUntil: lease, workerId: record.workerId ?? null };
    return { ok: true, takeover: true, record: { ...record, state: 'running', attempt, workerId: id, leaseUntil, startedAt: now } };
  }
  return { ok: false, reason: 'NOT_QUEUED', state: record.state ?? null };
}

/* 완료 — 실행 중이고 **같은 attempt**만 결과를 씁니다.
 * 같은 결과를 다시 쓰는 것은 중복으로 보고 아무것도 바꾸지 않습니다(재전송 안전).
 * 그 밖의 두 번째 완료는 거부합니다. */
export function complete(record, { attempt, outcome, resultId = null, now = Date.now() } = {}) {
  if (!record || typeof record !== 'object') return { ok: false, reason: 'NOT_FOUND' };
  if (outcome !== 'succeeded' && outcome !== 'failed') return { ok: false, reason: 'INVALID_OUTCOME' };
  const current = Number.isSafeInteger(record.attempt) ? record.attempt : 0;
  const result = part(resultId);
  if (record.state === 'succeeded') {
    const same = result && record.resultId === result && record.outcome === 'succeeded';
    return same ? { ok: true, duplicate: true, record } : { ok: false, reason: 'ALREADY_FINISHED' };
  }
  if (record.state !== 'running') return { ok: false, reason: 'NOT_RUNNING', state: record.state ?? null };
  if (!Number.isSafeInteger(attempt) || attempt !== current) return { ok: false, reason: 'STALE_ATTEMPT', attempt: current };
  return { ok: true, record: { ...record, state: outcome, outcome, resultId: result, finishedAt: now, leaseUntil: null } };
}

/* ── 기존 예약 작업 재사용 매핑 ───────────────────────────────
 * 새로 만들지 말고, 이미 도는 예약 작업이 같은 키를 계산하게 합니다.
 *   targetKind  day  = 실행일(YYYY-MM-DD), item = 원본 식별자
 *   perItem     한 번의 실행이 여러 건을 만들 때의 최소 단위 키(대상 id + 리비전)
 */
export const SCHEDULED_ACTION_CONTRACTS = Object.freeze({
  '🔍 블로그 자동화 오류 감시': Object.freeze({
    actionType: 'sheet.check', channel: 'beauty', targetKind: 'day', perItem: null,
    note: '시트 점검은 하루 한 번 — 수동으로 같은 날 다시 돌려도 같은 키로 중복 접수'
  }),
  '🛍️ 체험단 선정건 자동 반영': Object.freeze({
    actionType: 'review.sync', channel: 'beauty', targetKind: 'day',
    perItem: Object.freeze({ actionType: 'review.add', targetKind: 'campaignId', revision: 'required' }),
    note: '확인(하루 1회)과 캠페인 1건 추가를 다른 키로 나눔 — 시트 행 한 줄이 곧 한 작업'
  }),
  '📰 뷰티 인플루언서 토픽 임시저장 준비': Object.freeze({
    actionType: 'topic.draft', channel: 'beauty', targetKind: 'day', perItem: null,
    note: '임시저장은 1건 슬롯 — 날짜가 키이므로 같은 날 두 번 만들지 않음'
  }),
  '🏆 뷰티 키워드 챌린지 자동 등록': Object.freeze({
    actionType: 'challenge.scan', channel: 'beauty', targetKind: 'day',
    perItem: Object.freeze({ actionType: 'challenge.register', targetKind: 'keywordId.postId', revision: '-' }),
    note: '48시간 주기의 점검과 키워드·글 등록을 분리 — 등록은 같은 키워드+같은 글이면 다시 만들지 않음'
  }),
  '자동화 스튜디오 · 보완 요청(원장)': Object.freeze({
    actionType: 'rank.revise', channel: 'beauty', targetKind: 'workId', perItem: null,
    revision: 'required',
    note: '원고 workId + revision. revision이 바뀌면 새 작업이고, 기존 원장 레코드는 legacyStudioKey로 이중 조회'
  })
});

/* 예약 작업 하나의 키 — channel 을 넘기면 매핑의 대표 채널을 바꿔 계산합니다(리빙은 꼬미 담당). */
export function scheduledRequestId(actionId, { channel = null, targetId, revision = '-', perItem = false } = {}) {
  const rule = SCHEDULED_ACTION_CONTRACTS[actionId];
  if (!rule) return null;
  const spec = perItem && rule.perItem ? rule.perItem : rule;
  const rev = spec.revision === 'required'
    ? (typeof revision === 'string' && revision !== '-' ? revision : null)
    : '-';
  if (rev === null) return null;
  return requestId({ actionType: spec.actionType, channel: channel || rule.channel, targetId, revision: rev });
}
