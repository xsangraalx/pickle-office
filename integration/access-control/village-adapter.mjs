/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 포로리 화면 연결 인터페이스(어댑터)
 *
 * `village-s0.html` 은 이미 아래 두 가지를 기대합니다.
 *   ① `SYSTEM.api.authState()` — `{ state: 'signed_in' | 'expired' | 'pending' | ... }`
 *   ② `document` 의 `pickle:auth-cleared` 이벤트 — 열린 창 닫기·배지 갱신
 *
 * 이 어댑터는 그 두 기대를 **파일 수정 없이** 채우는 얇은 층입니다.
 *  - `authState()` / `onAuthChange(fn)` 를 파사드가 그대로 위임하면 됩니다.
 *  - 개인 전용 영역은 `canAccess('mandalart'|'revenue'|'investment'|'lifehouse')` 로 확인합니다.
 *  - 비공개 스냅샷은 `privateSnapshot(bridge)` 로만 만듭니다(로그인 전에는 `snapshot: null`).
 *
 * 수명 모듈(`integration/session/auth-lifecycle.mjs`, 포로리 브랜치)이 있으면 `lifecycle` 로 넘겨
 * 같은 세션 상태를 그 모듈에도 반영합니다. 없으면 이 모듈이 직접 관리합니다.
 */

import { privateSnapshot as gatePrivateSnapshot } from '../auth/private-gate.mjs';
import { ACCESS_STATE, CLEAR_REASON } from './policy.mjs';

export const ADAPTER_VERSION = '1.0.0';

export function createVillageAuthAdapter({ access, lifecycle = null } = {}) {
  if (!access || typeof access.authState !== 'function') throw new Error('ACCESS_CONTROL_REQUIRED');

  function authorize() {
    return access.status().allowed === true;
  }

  const api = {
    version: ADAPTER_VERSION,
    /** 포로리 파사드 `authState()` 대체. */
    authState: () => access.authState(),
    /** 구독 — 콜백에는 최신 `authState()` 를 넘깁니다. */
    onAuthChange(fn) {
      if (typeof fn !== 'function') throw new Error('INVALID_LISTENER');
      return access.onChange(() => {
        try { fn(access.authState()); } catch { /* 무시 */ }
      });
    },
    /** 게이트 통과 여부(동기). */
    authorize,
    /** 영역 접근 판정 — 개인 전용은 소유자만. */
    canAccess: (area) => access.canAccess(area),
    areas: () => access.areas(),
    privateAreas: () => access.privateAreas(),
    /** 비공개 스냅샷 — 인증 전에는 `AUTH_REQUIRED` + `snapshot: null`. */
    privateSnapshot(bridge) {
      if (!authorize()) {
        return Object.freeze({
          status: 'AUTH_REQUIRED',
          code: 'AUTH_REQUIRED',
          snapshot: null,
          requestedAt: new Date().toISOString()
        });
      }
      return gatePrivateSnapshot(bridge, { authorize });
    },
    status: () => access.status(),
    signIn: () => access.signIn(),
    signOut: () => access.signOut(),
    checkExpiry: () => access.checkExpiry(),
    refresh: () => access.refresh(),
    clearPrivateState: (reason = CLEAR_REASON.MANUAL) => access.clearPrivateState(reason),
    onClear: (fn) => access.onClear(fn)
  };

  if (lifecycle && typeof lifecycle.subscribe === 'function') {
    api.lifecycleSubscribe = (fn) => lifecycle.subscribe(fn);
  }

  return Object.freeze(api);
}

/** 상태 이름 매핑(테스트·문서용). */
export function facadeState(accessState) {
  if (accessState === ACCESS_STATE.SIGNED_IN) return 'signed_in';
  if (accessState === ACCESS_STATE.PENDING) return 'pending';
  if (accessState === ACCESS_STATE.EXPIRED) return 'expired';
  return 'signed_out';
}

/** `window.VillageAccess` 로 노출해 파사드가 import 없이 쓸 수 있게 합니다. */
export function publishWindow(adapter, target = globalThis) {
  if (!target || typeof target !== 'object') return null;
  target.VillageAccess = adapter;
  return adapter;
}
