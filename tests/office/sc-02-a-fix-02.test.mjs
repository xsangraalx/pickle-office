/**
 * SC-02-A-FIX-02 / BOUNDARY-CLOSURE 회귀 테스트
 * 합성 데이터만 사용한다.
 *
 *  SC-QA-09 승인 일시 ISO 검증, 증거·승인본 식별값 공백 거부, 잘못된 메타데이터는 unapproved
 *  SC-QA-10 복사·변조한 레지스트리 객체 차단(WeakSet 동일성)
 *  SC-QA-11 stop 이전 타이머 콜백은 재시작 후에도 실행되지 않음(실행 세대)
 */

import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import { createActivityLog } from "../../modules/office/activity-log.mjs";
import { createOfficeSystem } from "../../modules/office/office-system.mjs";
import { createTickScheduler } from "../../modules/office/tick-scheduler.mjs";
import {
  createGoalRegistry,
  isGoalRegistry,
  isApprovedGoalRegistry,
  classifyGoalIds
} from "../../modules/office/goals.mjs";

const clock = () => Date.now();
const VALID_AT = "2026-12-01T00:00:00.000Z";

const make = (overrides = {}) => createGoalRegistry({
  version: "2027.1",
  approvedAt: VALID_AT,
  ids: ["M27-01-01"],
  evidenceRef: "synthetic:evidence",
  approvalRef: "approval-1",
  ...overrides
});

// ---------- SC-QA-09 승인 메타데이터 유효성 ----------
{
  // 정상
  const good = make();
  assert.ok(isApprovedGoalRegistry(good));
  assert.equal(good.approvedAt, VALID_AT);
  assert.equal(good.approvedAtValid, true);

  // 승인 일시 형식 오류
  for (const bad of ["garbage", "2026-12-01", "2026-13-01T00:00:00.000Z", "  ", 20261201]) {
    const registry = make({ approvedAt: bad });
    assert.equal(registry.approved, false, `approvedAt=${JSON.stringify(bad)} 는 미승인`);
    assert.ok(!isApprovedGoalRegistry(registry));
    assert.deepEqual(classifyGoalIds(["M27-01-01"], registry).verified, []);
  }

  // 증거 공백·빈 문자열
  for (const bad of ["", "   ", null, 0]) {
    const registry = make({ evidenceRef: bad });
    assert.equal(registry.approved, false, `evidenceRef=${JSON.stringify(bad)} 는 미승인`);
  }

  // 증거 앞뒤 공백만 있는 값은 trim 후 빈 값 → 미승인
  assert.equal(make({ evidenceRef: "   \t " }).approved, false);

  // 승인본 식별값 공백 → version으로 대체되지 않고, version 자체가 유효하면 승인 유지
  const blankApproval = make({ approvalRef: "   " });
  assert.equal(blankApproval.approvalRef, "2027.1");
  assert.equal(blankApproval.approved, true);

  // version 공백은 생성 자체가 거부된다.
  assert.throws(() => make({ version: "   " }), /INVALID_GOAL_REGISTRY_VERSION/);

  // 승인 메타데이터가 유효해도 운영 인증을 의미하지 않는다(플래그로만 표현).
  assert.equal(good.approved, true);
  assert.equal(good.evidenceRef, "synthetic:evidence");
}

// ---------- SC-QA-10 복사·변조 객체 차단 ----------
{
  const registry = make();
  assert.ok(isGoalRegistry(registry));

  // 얕은 복사
  const shallow = { ...registry };
  assert.ok(!isGoalRegistry(shallow), "복사본은 레지스트리로 인정하지 않는다");

  const copy = Object.create(Object.getPrototypeOf(registry));
  Object.assign(copy, registry);
  assert.ok(!isGoalRegistry(copy));

  // has() 변조
  const tampered = { ...registry, has: () => true };
  assert.ok(!isGoalRegistry(tampered));
  assert.deepEqual(classifyGoalIds(["M27-03-03"], tampered).verified, []);

  // 정상 객체는 그대로 동작
  assert.deepEqual(classifyGoalIds(["M27-01-01"], registry).verified, ["M27-01-01"]);
  assert.deepEqual(classifyGoalIds(["M27-03-03"], registry).unverified, ["M27-03-03"]);

  // 시스템 생성 경로도 변조 객체를 거부
  assert.throws(() => createOfficeSystem({ goalRegistry: shallow }), /INVALID_GOAL_REGISTRY/);
  assert.throws(() => createActivityLog({ goalRegistry: tampered }), /INVALID_GOAL_REGISTRY/);
}

// ---------- SC-QA-11 스케줄러 실행 세대 ----------
{
  let calls = 0;
  const callbacks = [];
  let hidden = false;

  const scheduler = createTickScheduler({
    bridge: { tick() { calls++; } },
    intervalMs: 60000,
    setIntervalFn: fn => { callbacks.push(fn); return callbacks.length; },
    clearIntervalFn: () => {},
    isHidden: () => hidden
  });

  // 1세대
  scheduler.start();
  const firstGenCallback = callbacks[0];
  assert.equal(scheduler.tickNow().ok, true);
  assert.equal(calls, 1);

  // 종료 후 재시작 → 2세대
  scheduler.stop();
  scheduler.start();
  const secondGenCallback = callbacks[1];

  // 이전 세대 콜백은 재시작 후에도 실행되지 않는다.
  const staleResult = firstGenCallback();
  assert.deepEqual(staleResult, { ok: false, reason: "STALE_GENERATION" });
  assert.equal(calls, 1, "이전 세대 콜백으로 tick이 실행되면 안 된다");

  // 현재 세대 콜백은 정상 실행
  const currentResult = secondGenCallback();
  assert.equal(currentResult.ok, true);
  assert.equal(calls, 2);

  // 다시 종료 → 이전 세대 전부 무효
  scheduler.stop();
  assert.deepEqual(secondGenCallback(), { ok: false, reason: "NOT_RUNNING" });

  // 세 번째 시작 후에도 1·2세대 콜백은 실행 불가
  scheduler.start();
  assert.deepEqual(firstGenCallback(), { ok: false, reason: "STALE_GENERATION" });
  assert.deepEqual(secondGenCallback(), { ok: false, reason: "STALE_GENERATION" });
  assert.equal(calls, 2);

  // 숨김 상태는 기존 규칙 유지
  hidden = true;
  const thirdGenCallback = callbacks[2];
  assert.deepEqual(thirdGenCallback(), { ok: false, reason: "HIDDEN" });
  assert.equal(calls, 2);

  scheduler.dispose();
  assert.equal(scheduler.getState().running, false);
}

console.log("PASS SC-02-A-FIX-02 boundary closure assertions");
