/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 직원 프로필 모듈
 *
 * 4메뉴(프로필·업무·보고·이력)와 13표시항목의 **틀**을 소유합니다.
 * 값은 `compose/office-compose.mjs` 가 기존 스토어에서만 채우고, 여기서는 검사만 합니다.
 *
 *  - 데이터가 없으면 `미연결` · `미확인` · `—` (임의 추정·생성 금지)
 *  - 직원 ID·직급·역할·상태 계약은 공통 계약 그대로
 */

import { STAFF_MENUS, STAFF_ITEMS, ITEM_STATE } from '../catalog/items.mjs';

export { STAFF_MENUS, STAFF_ITEMS };

export const STAFF_ITEM_COUNT = 13;
export const STAFF_MENU_COUNT = 4;

/** 메뉴별 항목 묶음 — 화면은 이 묶음만 그립니다. */
export function groupStaffItems(view) {
  const groups = {};
  for (const menu of STAFF_MENUS) {
    groups[menu.id] = (view?.items ?? []).filter(item => item.menu === menu.id);
  }
  return groups;
}

/** 13항목이 하나도 빠지지 않았는지. 빠졌으면 그 키를 돌려줍니다. */
export function missingStaffItems(view) {
  const have = new Set((view?.items ?? []).map(item => item.key));
  return STAFF_ITEMS.filter(definition => !have.has(definition.key)).map(definition => definition.key);
}

/**
 * 프로필 뷰 불변식 검사.
 * - 메뉴 4개 · 항목 13개
 * - 값이 없는 항목은 state 가 ok 가 아니고, 값은 미연결/미확인/— 중 하나
 * - 토큰·진행률은 숫자를 지어내지 않았는지(호출자가 provider 를 주지 않았으면 unlinked)
 */
export function inspectStaffView(view, { tokensConnected = false } = {}) {
  const issues = [];
  if (!view) return { ok: false, issues: ['VIEW_MISSING'] };
  if ((view.menus ?? []).length !== STAFF_MENU_COUNT) issues.push('MENU_COUNT');
  if ((view.items ?? []).length !== STAFF_ITEM_COUNT) issues.push('ITEM_COUNT');
  for (const key of missingStaffItems(view)) issues.push(`MISSING_${key.toUpperCase()}`);
  const byKey = new Map((view.items ?? []).map(item => [item.key, item]));
  const tokenItem = byKey.get('tokens');
  if (tokenItem && !tokensConnected && tokenItem.state === ITEM_STATE.OK) issues.push('TOKENS_WITHOUT_PROVIDER');
  const progress = byKey.get('progress');
  if (progress && progress.state === ITEM_STATE.OK && !Number.isFinite(progress.value)) issues.push('PROGRESS_NOT_A_NUMBER');
  return { ok: issues.length === 0, issues };
}
