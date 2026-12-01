/**
 * Pickle AI Village
 * SC-02-A | External tick scheduler
 *
 * 브리지에는 내부 타이머가 없다. 이 모듈이 외부 갱신 주기를 관리한다.
 * - 기본 60초 주기
 * - 화면이 숨김(hidden)이면 갱신 생략
 * - 화면 복귀 시 즉시 1회 갱신
 * - 동시 실행(중복 tick) 방지
 * - stop 후 재시작 가능
 *
 * DOM·HTML을 직접 수정하지 않는다. 타이머·가시성 제공자는 주입받는다.
 * 브라우저 백그라운드 실행은 보장하지 않는다.
 */

export const DEFAULT_INTERVAL_MS = 60 * 1000;

const noop = () => {};

export function createTickScheduler({
  bridge,
  intervalMs = DEFAULT_INTERVAL_MS,
  clock = () => Date.now(),
  setIntervalFn = globalThis.setInterval,
  clearIntervalFn = globalThis.clearInterval,
  isHidden = () => false
} = {}) {
  if (!bridge || typeof bridge.tick !== "function") {
    throw new Error("BRIDGE_REQUIRED");
  }

  if (!Number.isSafeInteger(intervalMs) || intervalMs <= 0) {
    throw new Error("INVALID_INTERVAL");
  }

  if (
    typeof setIntervalFn !== "function" ||
    typeof clearIntervalFn !== "function"
  ) {
    throw new Error("INVALID_TIMER");
  }

  if (typeof isHidden !== "function") {
    throw new Error("INVALID_VISIBILITY_PROVIDER");
  }

  let timer = null;
  let running = false;
  // SC-QA-11: 실행 세대. stop 이전에 만들어진 콜백은 재시작 뒤에도 실행되지 않는다.
  let generation = 0;
  let hidden = Boolean(isHidden());
  let ticks = 0;
  let skipped = 0;
  let errors = 0;
  let lastTickAt = null;

  // 중복 실행 방지: 한 번에 하나의 tick만 진행한다.
  let inFlight = false;

  function runTick(reason) {
    if (inFlight) {
      skipped++;
      return { ok: false, reason: "IN_PROGRESS" };
    }

    inFlight = true;

    try {
      bridge.tick();
      ticks++;
      lastTickAt = new Date(clock()).toISOString();
      return { ok: true, reason };
    } catch (error) {
      errors++;
      return { ok: false, reason: error?.message ?? "TICK_FAILED" };
    } finally {
      inFlight = false;
    }
  }

  function scheduledTick(gen) {
    // SC-QA-08/11: 종료되었거나 이전 세대의 타이머 콜백은 실행하지 않는다.
    if (!running) {
      return { ok: false, reason: "NOT_RUNNING" };
    }

    if (gen !== generation) {
      return { ok: false, reason: "STALE_GENERATION" };
    }

    // 주기 실행마다 현재 가시성을 다시 확인한다.
    hidden = Boolean(isHidden());

    if (hidden) {
      skipped++;
      return { ok: false, reason: "HIDDEN" };
    }

    return runTick("interval");
  }

  function start() {
    if (running) {
      return false;
    }

    running = true;
    generation++;
    const activeGeneration = generation;
    hidden = Boolean(isHidden());
    timer = setIntervalFn(
      () => scheduledTick(activeGeneration),
      intervalMs
    );

    return true;
  }

  function stop() {
    if (!running) {
      return false;
    }

    running = false;
    generation++;

    if (timer !== null) {
      clearIntervalFn(timer);
      timer = null;
    }

    return true;
  }

  // 화면 가시성 변화 처리: 숨김이면 건너뛰고, 복귀하면 즉시 1회 갱신한다.
  function onVisibilityChange(nextHidden) {
    const wasHidden = hidden;
    hidden = Boolean(nextHidden);

    if (hidden) {
      return { ok: false, reason: "HIDDEN" };
    }

    if (!running) {
      return { ok: false, reason: "NOT_RUNNING" };
    }

    if (wasHidden) {
      return runTick("visibility");
    }

    return { ok: true, reason: "UNCHANGED" };
  }

  function tickNow() {
    // SC-QA-08: 시작 전·종료 후에는 수동 실행도 허용하지 않는다.
    if (!running) {
      return { ok: false, reason: "NOT_RUNNING" };
    }

    if (inFlight) {
      skipped++;
      return { ok: false, reason: "IN_PROGRESS" };
    }

    return runTick("manual");
  }

  function getState() {
    return {
      running,
      hidden,
      intervalMs,
      ticks,
      skipped,
      errors,
      inFlight,
      lastTickAt
    };
  }

  return Object.freeze({
    start,
    stop,
    tickNow,
    onVisibilityChange,
    getState,
    // 테스트·정리용. 실제 타이머 정리는 stop()을 쓴다.
    dispose: () => {
      stop();
      timer = null;
      noop();
    }
  });
}
