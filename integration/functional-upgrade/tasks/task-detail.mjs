/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 업무 상세 모듈
 *
 * 업무는 **고유 ID(`task.id`)** 로만 상세를 엽니다. 같은 ID 는 같은 상세 뷰 하나입니다
 * (`panel-core.mjs` 의 `focus()` 가 중복 상세를 만들지 않습니다).
 * 13항목의 값은 `compose/office-compose.mjs` 가 Office 업무 스토어에서 그대로 가져옵니다.
 */

import { TASK_ITEMS, ITEM_STATE, VIEW_KIND } from '../catalog/items.mjs';

export { TASK_ITEMS };

export const TASK_ITEM_COUNT = 13;
export const detailKey = taskId => `${VIEW_KIND.TASK}:${String(taskId ?? '')}`;

/** 같은 업무 ID 인지 — 네비게이션에서 중복 상세를 막을 때 씁니다. */
export function isSameTaskView(a, b) {
  return Boolean(a && b && a.kind === VIEW_KIND.TASK && b.kind === VIEW_KIND.TASK && String(a.id) === String(b.id));
}

/** 13항목 누락 검사 + 진행률 규칙(완료 외에는 부분 진행률을 만들지 않음). */
export function inspectTaskView(result) {
  const issues = [];
  if (!result || result.status !== 'OK') return { ok: false, status: result?.status ?? 'NO_RESULT', issues: ['NOT_FOUND'] };
  const view = result.task;
  if ((view.items ?? []).length !== TASK_ITEM_COUNT) issues.push('ITEM_COUNT');
  const byKey = new Map((view.items ?? []).map(item => [item.key, item]));
  for (const definition of TASK_ITEMS) if (!byKey.has(definition.key)) issues.push(`MISSING_${definition.key.toUpperCase()}`);
  const id = byKey.get('id');
  if (!id || id.state !== ITEM_STATE.OK || !id.value) issues.push('ID_REQUIRED');
  const progress = byKey.get('progress');
  const rawProgress = progress?.value;
  const percent = Number.isFinite(rawProgress) ? rawProgress : (Number.isFinite(rawProgress?.percent) ? rawProgress.percent : null);
  const progressNote = progress?.note ?? rawProgress?.note ?? null;
  if (progress?.state === ITEM_STATE.OK && percent !== null && percent !== 100 && !progressNote) issues.push('PARTIAL_PROGRESS_WITHOUT_BASIS');
  if (progress?.state === ITEM_STATE.OK && percent === null && !progressNote) issues.push('PROGRESS_WITHOUT_BASIS');
  return { ok: issues.length === 0, issues, status: result.status };
}

/** 결과물 링크가 붙을 자리(요구사항 5) — 13항목 중 12번. */
export function resultsItem(view) {
  return (view?.items ?? []).find(item => item.key === 'results') ?? null;
}
