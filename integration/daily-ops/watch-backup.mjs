/**
 * FINAL-K05 | 직원 응답 감시 1차 백업 모듈 (꼬미 1차 백업 · 주담당 뭉치)
 *
 * - 뭉치의 감시 기능 정상 작동 여부 확인 및 중단 시 1차 백업 인계
 * - 뭉치 본인의 무응답 상태도 감시 대상에 포함
 * - 5분(300,000ms) 무응답 발생 시 응답 지연(delayed) 표시
 * - 실제 토큰 소진이 확인된 경우에만 토큰 소진(token_exhausted) 표시
 * - 중복 호출 및 중복 알림 방지
 * - 뭉치 복귀 시 감시 담당 정상화
 * - 감시기 생존 근거(heartbeat)가 없으면 정상으로 단정하지 않고 '미확인(unknown)'으로 표시
 */

export const RESPONSE_DELAY_MS = 5 * 60 * 1000;

/** 주담당 감시기 판정 — 실제 heartbeat 근거가 있을 때만 healthy/down 을 냅니다. */
export const WATCHER_STATE = Object.freeze({
  HEALTHY: 'healthy',
  DOWN: 'down',
  UNKNOWN: 'unknown',
});

export const WATCH_STATES = Object.freeze({
  NORMAL: 'normal',
  DELAYED: 'delayed',
  TOKEN_EXHAUSTED: 'token_exhausted',
});

/** 멘션(@표시 이름) → 직원 ID. 토큰 원장은 ID 로 적재되므로 둘을 맞춘다. */
export const STAFF_ID_BY_ALIAS = Object.freeze({
  '뭉치': 'mungchi', '꼬미': 'kkoomi', '포로리': 'porori',
  '곰뎅': 'gomdeng', '채티': 'chatty', '버핏': 'buffett',
  mungchi: 'mungchi', kkoomi: 'kkoomi', porori: 'porori',
  gomdeng: 'gomdeng', chatty: 'chatty', buffett: 'buffett',
});

function staffIdOf(value) {
  const name = String(value || '').replace(/^@/, '').trim();
  return STAFF_ID_BY_ALIAS[name] || name;
}

/**
 * 뭉치 감시 상태와 미처리 지시 목록을 평가해 백업 활성화 여부, 지연/토큰소진 알림 목록을 산출합니다.
 */
export function evaluateAgentWatch({
  messages = [],
  nowMs = Date.now(),
  primaryWatcherStatus = {},
  backupWatcherAvailable = true,
  tokenLedger = {},
  alreadyAlertedIds = [],
} = {}) {
  const lastHeartbeat = Number(primaryWatcherStatus.lastHeartbeatAt || 0);
  /**
   * 감시기 상태는 **실제 heartbeat(>0)** 가 있어야 판정합니다(뭉치 #5 D3).
   * `healthy:true` 만 넘기고 heartbeat 가 없으면(화면이 고정값을 넣던 경로) '정상'이 아니라 '미확인'입니다.
   *  - heartbeat 최신 + healthy !== false → healthy
   *  - healthy === false 또는 heartbeat 만료 → down(백업 인계)
   *  - 그 외(heartbeat 없음) → unknown(미확인) — 백업 인계도 단정하지 않습니다.
   */
  const hasHeartbeat = Number.isFinite(lastHeartbeat) && lastHeartbeat > 0;
  const heartbeatFresh = hasHeartbeat && nowMs - lastHeartbeat <= RESPONSE_DELAY_MS;
  const healthyReported = typeof primaryWatcherStatus.healthy === 'boolean'
    ? primaryWatcherStatus.healthy
    : null;
  const watcherState = healthyReported === false || (hasHeartbeat && !heartbeatFresh)
    ? WATCHER_STATE.DOWN
    : (heartbeatFresh && healthyReported !== false ? WATCHER_STATE.HEALTHY : WATCHER_STATE.UNKNOWN);
  const watcherHealthy = watcherState === WATCHER_STATE.HEALTHY
    ? true
    : (watcherState === WATCHER_STATE.DOWN ? false : null);

  const backupActive = watcherState === WATCHER_STATE.DOWN && backupWatcherAvailable;
  const escalateToPorori = watcherState === WATCHER_STATE.DOWN && !backupWatcherAvailable;
  const activeWatcher = watcherState === WATCHER_STATE.HEALTHY
    ? 'mungchi'
    : (watcherState === WATCHER_STATE.DOWN ? (backupWatcherAvailable ? 'kkoomi' : 'porori') : null);
  const mode = watcherState === WATCHER_STATE.HEALTHY
    ? 'primary_normal'
    : (watcherState === WATCHER_STATE.DOWN
      ? (backupWatcherAvailable ? 'backup_takeover' : 'escalated_to_porori')
      : 'unknown');
  const alertedSet = new Set(alreadyAlertedIds);
  const delayedMessages = [];
  const tokenExhaustedAgents = [];

  for (const [agentId, info] of Object.entries(tokenLedger || {})) {
    if (info && info.exhausted === true) {
      tokenExhaustedAgents.push({
        agentId,
        state: WATCH_STATES.TOKEN_EXHAUSTED,
        confirmedAt: info.confirmedAt || null,
      });
    }
  }

  for (const msg of messages) {
    if (!msg || msg.replyTo) continue;
    const status = msg.status || 'pending';
    if (status !== 'pending' && status !== 'received' && status !== 'working') continue;
    const createdAt = Number(msg.createdAt || 0);
    if (!createdAt || nowMs - createdAt < RESPONSE_DELAY_MS) continue;

    const mentions = Array.isArray(msg.mentions) ? msg.mentions : [];
    const targetAgents = mentions.length ? mentions : [msg.target].filter(Boolean);
    // 뭉치 본인(@뭉치)에 대한 무응답도 감시 대상에 포함합니다.
    const exhaustedMatch = targetAgents.some((m) => tokenLedger[staffIdOf(m)]?.exhausted === true);

    const state = exhaustedMatch ? WATCH_STATES.TOKEN_EXHAUSTED : WATCH_STATES.DELAYED;
    const shouldAlert = !alertedSet.has(msg.id);

    delayedMessages.push({
      id: msg.id,
      targetAgents,
      elapsedMs: nowMs - createdAt,
      state,
      shouldAlert,
    });
  }

  return {
    primaryWatcher: 'mungchi',
    backupWatcher: 'kkoomi',
    secondaryBackupWatcher: 'porori',
    backupChain: ['mungchi', 'kkoomi', 'porori'],
    watcherState,
    watcherHealthy,
    activeWatcher,
    heartbeatAt: hasHeartbeat ? lastHeartbeat : null,
    heartbeatAgeMs: hasHeartbeat ? nowMs - lastHeartbeat : null,
    backupActive,
    escalateToPorori,
    mode,
    delayedCount: delayedMessages.length,
    delayedMessages,
    tokenExhaustedAgents,
  };
}
