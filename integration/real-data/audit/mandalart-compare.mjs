/**
 * FINAL-G02-R1 | A1 — 2027 만다라트 v3.0 대조
 *
 * 기준은 두 가지입니다.
 *  ① **구현 명세 V3.0** (`docs/data-integration/mandalart-v3.md`, `modules/data/mandalart.mjs`)
 *     — 8영역 × 8목표 = 64, `M27-aa-ss` 고유 ID, 버킷 `B01`~`B40` 양방향 링크,
 *       목표 필드 12개(제목·목표값·방법·출처·입력방식·담당·실행·기한·완료조건·계산식·단위·가중치).
 *  ② **승인본 `mandalart_2027_v3_private.json`** — 있으면 제목·ID·버킷까지 1:1 대조합니다.
 *
 * 승인본이 없을 때는 **없다고 말합니다**(`DATASET_NOT_SUPPLIED`). 시트 제목을 추정으로
 * 승인본 제목이라고 부르지 않고, 목표를 재설계하거나 새로 만들지 않습니다.
 *
 * 시트에는 값(제목)이 있으므로 이 모듈의 결과는 `includeTitles` 를 켠 경우에만 제목을 담습니다.
 * 기본값은 개수·ID·슬롯·사유 코드만입니다(로그·보고서에 원문이 새지 않게).
 */

import { validateDataset, GOAL_COUNT, BUCKET_COUNT, AREA_COUNT, SLOT_POSITIONS } from '../../../modules/data/mandalart.mjs';
import { validateGoal, isKnownUnit } from '../../../contracts/shared-contract.mjs';

export const AUDIT_VERSION = '1.0.0';

/** v3.0 계약이 목표마다 요구하는 필드(시트 열로는 하나도 존재하지 않습니다). */
export const REQUIRED_GOAL_FIELDS = Object.freeze([
  'goal_id', 'target', 'unit', 'acceptance', 'formula', 'bucket_ids', 'due', 'owner'
]);

const MARK = Object.freeze({ core: '●', secondary: '○' });

/** 제목 비교용 정규화 — 공백·구두점·마커만 정리하고 글자는 바꾸지 않습니다. */
export function normalizeGoalTitle(value) {
  return String(value ?? '')
    .replace(/[●○◯•·]/g, '')
    .replace(/[\s\u00a0]+/g, '')
    .replace(/[()[\]{}'"'"`.,;:!?~\-–—/\\|]/g, '')
    .toLowerCase();
}

/** 격자의 영역 순서 → 계약 영역 ID(A01~A08). 순서는 BLOCK_CENTERS = 읽기 순서입니다. */
export function areaIdOf(index) {
  return `A${String(index + 1).padStart(2, '0')}`;
}

/** 시트 슬롯 순서 → 후보 목표 ID. **제안**일 뿐 승인 없이는 ID로 쓰지 않습니다. */
export function candidateGoalId(areaIndex, slot, year = 2027) {
  const yy = String(year).slice(-2);
  return `M${yy}-${String(areaIndex + 1).padStart(2, '0')}-${String(slot).padStart(2, '0')}`;
}

/**
 * @param {object} input
 * @param {object} input.grid      analyzeMandalartGrid 결과
 * @param {object} [input.summary] analyzeAreaSummary 결과
 * @param {number[]} [input.kpiNumbers] `2027 KPI 관리` 정의 번호
 * @param {object|null} [input.dataset] 승인본 v3 JSON(있으면 1:1 대조)
 * @param {boolean} [input.includeTitles]
 */
export function compareMandalart({ grid, summary = null, kpiNumbers = [], dataset = null, includeTitles = false } = {}) {
  const mismatches = [];
  const push = (code, detail = {}) => mismatches.push({ code, ...detail });

  const areas = Array.isArray(grid?.areas) ? grid.areas : [];
  const goalItems = Number(grid?.goalItems ?? 0);
  const emptySlots = Number(grid?.emptySlots ?? 0);
  const core = Number(grid?.coreMarked ?? 0);
  const secondary = areas.reduce((sum, area) => sum + (area.secondary ?? 0), 0);
  const unmarked = Number(grid?.unmarked ?? 0);

  /* ---- 1. 구조: 영역·목표 칸 ---------------------------------------- */
  if (areas.length !== AREA_COUNT) push('AREA_COUNT_MISMATCH', { expected: AREA_COUNT, found: areas.length });
  areas.forEach((area, index) => {
    if (!area.title) push('AREA_TITLE_MISSING', { areaId: areaIdOf(index) });
    if ((area.missingSlots ?? []).length > 0) {
      push('GOAL_SLOT_EMPTY', { areaId: areaIdOf(index), slots: [...area.missingSlots] });
    }
  });
  if (goalItems + emptySlots !== GOAL_COUNT) {
    push('GOAL_SLOT_COUNT_MISMATCH', { expected: GOAL_COUNT, found: goalItems + emptySlots });
  }
  if (unmarked > 0) push('GOAL_MARKER_MISSING', { count: unmarked });

  /* ---- 2. 시트 내부 정합: 요약표(L2:O10) ↔ 격자 ---------------------- */
  let summaryOrderOk = null;
  if (summary) {
    const gridTitles = areas.map(area => normalizeGoalTitle(area.title));
    const summaryTitles = (summary.entries ?? []).map(entry => normalizeGoalTitle(entry.areaTitle));
    summaryOrderOk = gridTitles.length === summaryTitles.length
      && gridTitles.every((title, index) => title === summaryTitles[index]);
    if (!summaryOrderOk) {
      push('SUMMARY_ORDER_MISMATCH', {
        grid: gridTitles.map((_, index) => areaIdOf(index)),
        summaryFilled: summary.filled ?? null
      });
    }
    if ((summary.filled ?? 0) !== AREA_COUNT) push('SUMMARY_TITLE_MISSING', { filled: summary.filled ?? 0 });
  } else {
    push('SUMMARY_TABLE_UNREADABLE');
  }

  /* ---- 3. KPI 참조가 정의 12개 안에 있는가 --------------------------- */
  const definedKpi = new Set((kpiNumbers ?? []).map(Number));
  const referenced = new Set();
  for (const entry of summary?.entries ?? []) {
    for (const ref of entry.kpiRefs ?? []) {
      referenced.add(ref);
      if (definedKpi.size > 0 && !definedKpi.has(ref)) {
        push('KPI_REF_UNKNOWN', { row: entry.row, ref });
      }
    }
  }

  /* ---- 4. 계약 필드·ID·버킷 ----------------------------------------- */
  // 시트 격자는 목표 문장만 있습니다. ID 열도, 목표값·단위·판정·버킷 열도 없습니다.
  push('GOAL_ID_COLUMN_MISSING', { goals: goalItems });
  for (const field of REQUIRED_GOAL_FIELDS.filter(name => name !== 'goal_id')) {
    push('GOAL_CONTRACT_FIELD_MISSING', { field, goals: goalItems, count: goalItems });
  }
  push('BUCKET_TABLE_MISSING', { expectedBuckets: BUCKET_COUNT });
  push('BUCKET_LINKS_MISSING', { expectedLinks: BUCKET_COUNT, found: 0 });

  /* ---- 5. 승인본 대조(있을 때만) ------------------------------------ */
  let datasetReport;
  if (!dataset) {
    datasetReport = {
      supplied: false,
      code: 'DATASET_NOT_SUPPLIED',
      note: '승인본 JSON이 없어 제목·ID·버킷 1:1 대조는 하지 않았습니다. 시트 구조·계약 필드만 대조했습니다.'
    };
  } else {
    const validation = validateDataset(dataset);
    const goals = Array.isArray(dataset.goals) ? dataset.goals : [];
    const datasetAreas = Array.isArray(dataset.areas) ? dataset.areas : [];
    const bySlot = new Map(goals.map(goal => [`${goal.area}-${goal.slot}`, goal]));
    const titleDiffs = [];
    let compared = 0;
    areas.forEach((area, areaIndex) => {
      for (const item of area.items ?? []) {
        const goal = bySlot.get(`${areaIndex + 1}-${item.slot}`);
        if (!goal) {
          push('DATASET_GOAL_MISSING_AT_SLOT', { areaId: areaIdOf(areaIndex), slot: item.slot });
          continue;
        }
        compared += 1;
        if (normalizeGoalTitle(goal.title) !== normalizeGoalTitle(item.title)) {
          titleDiffs.push({
            areaId: areaIdOf(areaIndex),
            slot: item.slot,
            ...(includeTitles ? { sheetTitle: item.title, datasetTitle: goal.title } : {})
          });
        }
      }
    });
    for (const diff of titleDiffs) push('GOAL_TITLE_MISMATCH', diff);

    const areaTitleDiffs = [];
    datasetAreas.forEach((area, index) => {
      const sheetArea = areas[index];
      if (!sheetArea) return;
      if (normalizeGoalTitle(area.title) !== normalizeGoalTitle(sheetArea.title)) {
        areaTitleDiffs.push({
          areaId: area.id ?? areaIdOf(index),
          ...(includeTitles ? { sheetTitle: sheetArea.title, datasetTitle: area.title } : {})
        });
      }
    });
    for (const diff of areaTitleDiffs) push('AREA_TITLE_MISMATCH', diff);

    const bucketIds = new Set((dataset.buckets ?? []).map(bucket => bucket.id));
    const linkedGoals = goals.filter(goal => Array.isArray(goal.bucket_ids) && goal.bucket_ids.length > 0).length;
    for (const goal of goals) {
      const id = String(goal.id ?? '');
      if (validateGoal(id, new Set(goals.map(item => item.id))) !== null) {
        push('GOAL_ID_INVALID', { areaId: `A${String(goal.area ?? 0).padStart(2, '0')}`, slot: goal.slot ?? null });
      }
      for (const bucketId of goal.bucket_ids ?? []) {
        if (!bucketIds.has(bucketId)) push('BUCKET_LINK_UNKNOWN', { bucketId });
      }
      if (goal.unit !== undefined && !isKnownUnit(goal.unit)) push('GOAL_UNIT_UNKNOWN', { areaId: goal.area ?? null, slot: goal.slot ?? null });
    }
    datasetReport = {
      supplied: true,
      validation: { ok: validation.ok, errors: validation.errors.length, warnings: validation.warnings.length },
      counts: {
        goals: goals.length,
        areas: datasetAreas.length,
        buckets: (dataset.buckets ?? []).length,
        slotsCompared: compared,
        titleDiffs: titleDiffs.length,
        areaTitleDiffs: areaTitleDiffs.length,
        goalsWithBucketLink: linkedGoals
      },
      approval: dataset.approval ?? null,
      version: dataset.version ?? null
    };
  }

  /* ---- 6. 후보 ID 제안(승인 없이는 쓰지 않음) ------------------------ */
  const candidateIds = [];
  areas.forEach((area, areaIndex) => {
    for (const item of area.items ?? []) candidateIds.push({ areaId: areaIdOf(areaIndex), slot: item.slot, candidateId: candidateGoalId(areaIndex, item.slot) });
  });
  if (candidateIds.length > 0) {
    // 후보 ID는 순서 기반이라 '확정 ID'가 아닙니다. 승인 항목으로만 남깁니다.
    push('GOAL_ID_POSITIONAL_ONLY', { goals: candidateIds.length, note: '격자 순서 기반 후보 ID — 승인 없이는 확정 ID로 쓰지 않습니다.' });
  }

  const byCode = {};
  for (const item of mismatches) byCode[item.code] = (byCode[item.code] ?? 0) + 1;

  const structuralMismatch = mismatches.filter(item => [
    'AREA_COUNT_MISMATCH', 'AREA_TITLE_MISSING', 'GOAL_SLOT_EMPTY', 'GOAL_SLOT_COUNT_MISMATCH',
    'SUMMARY_ORDER_MISMATCH', 'SUMMARY_TITLE_MISSING', 'KPI_REF_UNKNOWN'
  ].includes(item.code)).length;

  return Object.freeze({
    auditVersion: AUDIT_VERSION,
    spec: {
      areas: AREA_COUNT,
      goals: GOAL_COUNT,
      buckets: BUCKET_COUNT,
      slotOrder: SLOT_POSITIONS.map(([row, col]) => `${row}${col}`),
      requiredGoalFields: [...REQUIRED_GOAL_FIELDS]
    },
    sheet: {
      areas: areas.length,
      areasWithTitle: areas.filter(area => area.title).length,
      goalItems,
      emptySlots,
      core,
      secondary,
      unmarked,
      summaryOrderOk,
      kpiDefined: definedKpi.size,
      kpiReferenced: [...referenced].sort((a, b) => a - b),
      kpiUnreferenced: [...definedKpi].filter(ref => !referenced.has(ref)).sort((a, b) => a - b),
      markers: { core: MARK.core, secondary: MARK.secondary },
      goalIdColumn: false,
      bucketTable: false
    },
    dataset: datasetReport,
    mismatches,
    byCode,
    structuralMismatch,
    candidateIds: includeTitles ? candidateIds : candidateIds.length,
    verdict: structuralMismatch === 0 ? 'STRUCTURE_OK_CONTRACT_FIELDS_MISSING' : 'STRUCTURE_MISMATCH'
  });
}

/** 비교 결과 → 한 줄 요약(값 없음). 콘솔·보고서용. */
export function summarizeComparison(result) {
  return {
    verdict: result.verdict,
    sheet: {
      areas: result.sheet.areas,
      goalItems: result.sheet.goalItems,
      emptySlots: result.sheet.emptySlots,
      core: result.sheet.core,
      secondary: result.sheet.secondary,
      summaryOrderOk: result.sheet.summaryOrderOk,
      kpiDefined: result.sheet.kpiDefined,
      kpiReferenced: result.sheet.kpiReferenced
    },
    dataset: result.dataset?.supplied ? result.dataset.counts : result.dataset?.code ?? null,
    byCode: result.byCode
  };
}
