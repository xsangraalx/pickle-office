/**
 * FINAL-G02-R1 | A2 — 실행 로드맵·KPI ↔ DATA-07 매핑 검증
 *
 * `2027 실행 로드맵` 시트는 한 표에 연간·분기·월·주간을 함께 적습니다.
 * DATA-07(DATA-07 `modules/data/kpi.mjs`)의 계획 레코드는
 *   `{ id, period(2027-Qn | 2027-MM | 2027-Www), goal_ids[] }`
 * 를 요구합니다.
 *
 * 이 모듈은 **시트를 고치지 않고**(기존 목표·계획 변경 금지) 다음만 검증합니다.
 *  - 행이 계획 레코드가 될 수 있는가(기간 분류·필수 열)
 *  - 목표 ID 열이 있는가(없으면 `GOAL_ID_MISSING` — 추정으로 채우지 않음)
 *  - 측정 지표가 KPI 정의 12개 안에 있는가
 *  - 목표 ID가 확인된 경우 `M27-aa-ss` 형식과 레지스트리 존재 여부
 *
 * 목표 ID 열이 나중에 생기면(승인 A2-1) 이 모듈이 그대로 검증기로 동작합니다.
 */

import { parseGoalId, GOAL_ID_PATTERN } from '../../../contracts/shared-contract.mjs';
import { normalizeGoalTitle } from './mandalart-compare.mjs';
import { parseKpiRefs } from '../adapters/structure.mjs';

export const MAP_VERSION = '1.0.0';

const GOAL_ID_HEADERS = ['목표 id', '목표id', 'goal id', 'goal_id', 'goalids', '목표 id(들)'];
const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();

/** 헤더 행에서 열 위치를 이름으로 찾습니다(위치 고정 금지). */
export function findRoadmapHeader(rows) {
  for (let index = 0; index < (rows?.length ?? 0); index += 1) {
    const row = rows[index];
    if (!Array.isArray(row)) continue;
    const names = row.map(clean);
    if (names.includes('핵심 과제')) {
      return {
        index,
        columns: {
          annual: names.findIndex(name => name === '연간 목표'),
          quarter: names.findIndex(name => name === '분기'),
          month: names.findIndex(name => name === '월'),
          task: names.findIndex(name => name === '핵심 과제'),
          owner: names.findIndex(name => name === '담당'),
          status: names.findIndex(name => name === '진행 상태'),
          acceptance: names.findIndex(name => name === '완료 기준'),
          metric: names.findIndex(name => name === '측정 지표'),
          due: names.findIndex(name => name === '기한'),
          note: names.findIndex(name => name === '비고'),
          goalId: names.findIndex(name => GOAL_ID_HEADERS.includes(name.toLowerCase()) || GOAL_ID_HEADERS.includes(name))
        }
      };
    }
  }
  return null;
}

/** 행 하나 → 기간 유형. `2027-Q1`·`2027-03` 처럼 DATA-07 어휘로만 바꿉니다. */
export function classifyPeriod({ quarter, month }, year = 2027) {
  const q = clean(quarter);
  const m = clean(month);
  const monthNumber = Number(String(m).replace(/[^0-9.]/g, ''));
  if (q === '연간') return { kind: 'annual', period: null, code: 'PLAN_PERIOD_NOT_IN_CONTRACT' };
  if (/^Q[1-4]$/i.test(q) && m === '') return { kind: 'quarter', period: `${year}-${q.toUpperCase()}` };
  if (/^Q[1-4]$/i.test(q) && Number.isFinite(monthNumber) && monthNumber >= 1 && monthNumber <= 12) {
    return { kind: 'month', period: `${year}-${String(monthNumber).padStart(2, '0')}` };
  }
  if (q === '' && m === '') return { kind: 'none', period: null, code: 'PLAN_PERIOD_MISSING' };
  return { kind: 'invalid', period: null, code: 'PLAN_PERIOD_INVALID' };
}

/**
 * @param {object} input
 * @param {string[][]} input.rows        `2027 실행 로드맵` 값(제목·안내 줄 포함)
 * @param {number[]} [input.kpiNumbers]  KPI 정의 번호
 * @param {Set<string>} [input.goalIds]  승인된 목표 ID 레지스트리(있을 때만 존재 검증)
 * @param {Array<{area:number,slot:number,title:string}>} [input.sheetGoals] 격자 목표(제목 대조용)
 * @param {number} [input.year]
 * @param {boolean} [input.includeTitles]
 */
export function validateRoadmapMapping({ rows, kpiNumbers = [], goalIds = null, sheetGoals = null, year = 2027, includeTitles = false } = {}) {
  const header = findRoadmapHeader(rows);
  if (!header) {
    return Object.freeze({
      mapVersion: MAP_VERSION,
      ok: false,
      code: 'ROADMAP_HEADER_NOT_FOUND',
      rows: 0,
      counts: {},
      issues: [],
      planContract: { satisfied: false, missingFields: ['id', 'goal_ids', 'period'] }
    });
  }

  const issues = [];
  const push = (code, detail = {}) => issues.push({ code, ...detail });
  const counts = {
    rows: 0, sectionHeaders: 0, annual: 0, quarter: 0, month: 0, routine: 0, invalid: 0
  };
  const periods = { annual: new Set(), quarter: new Set(), month: new Set() };
  const kpiDefined = new Set((kpiNumbers ?? []).map(Number));
  const kpiUsed = new Set();
  const goalIdColumn = header.columns.goalId;
  const hasGoalIdColumn = goalIdColumn >= 0;
  if (!hasGoalIdColumn) push('GOAL_ID_MISSING', { column: null, rows: null });

  const planRows = [];
  const titleIndex = sheetGoals
    ? new Map(sheetGoals.map(goal => [normalizeGoalTitle(goal.title), goal]))
    : null;

  for (let index = header.index + 1; index < rows.length; index += 1) {
    const row = Array.isArray(rows[index]) ? rows[index] : [];
    if (row.every(cell => clean(cell) === '')) continue;
    const line = index + 1;
    const task = clean(row[header.columns.task]);
    const quarter = clean(row[header.columns.quarter]);
    const month = clean(row[header.columns.month]);
    const annual = clean(row[header.columns.annual]);
    if (task === '' && quarter === '' && month === '') {
      counts.sectionHeaders += 1; // 구역 제목 줄
      continue;
    }
    counts.rows += 1;
    const period = classifyPeriod({ quarter, month }, year);
    if (period.kind === 'routine' || (period.kind === 'none' && task !== '')) {
      counts.routine += 1;
      push('ROW_NOT_A_PLAN', { line, kind: 'routine' });
      continue;
    }
    if (period.kind === 'invalid' || period.kind === 'none') {
      counts.invalid += 1;
      push(period.code ?? 'PLAN_PERIOD_INVALID', { line });
      continue;
    }
    if (period.kind === 'annual') {
      counts.annual += 1;
      push('PLAN_PERIOD_NOT_IN_CONTRACT', { line, kind: 'annual' });
      continue;
    }
    if (period.kind === 'quarter') {
      counts.quarter += 1;
      periods.quarter.add(period.period);
    }
    if (period.kind === 'month') {
      counts.month += 1;
      periods.month.add(period.period);
    }

    const record = { line, period: period.period, periodKind: period.kind, title: task, goalIds: [] };
    if (task === '') push('PLAN_TITLE_MISSING', { line });

    if (hasGoalIdColumn) {
      const raw = clean(row[goalIdColumn]);
      const ids = raw.split(/[,·;/\s]+/).filter(Boolean);
      if (ids.length === 0) push('PLAN_GOAL_ID_MISSING', { line });
      for (const id of ids) {
        if (!new RegExp(GOAL_ID_PATTERN).test(id)) {
          push('GOAL_ID_INVALID', { line, value: includeTitles ? id : undefined });
          continue;
        }
        const parsed = parseGoalId(id);
        if (!parsed) {
          push('GOAL_ID_INVALID', { line });
          continue;
        }
        if (goalIds instanceof Set && !goalIds.has(id)) {
          push('GOAL_ID_UNKNOWN', { line, areaId: parsed.areaId, slot: parsed.slot });
          continue;
        }
        record.goalIds.push(id);
      }
    }

    const metricRefs = parseKpiRefs(row[header.columns.metric]);
    for (const ref of metricRefs) {
      kpiUsed.add(ref);
      if (kpiDefined.size > 0 && !kpiDefined.has(ref)) push('KPI_REF_UNKNOWN', { line, ref });
    }
    record.kpiRefs = metricRefs;

    // 제목으로 목표를 찾을 수 있는 경우만 '연결 후보'로 셉니다(추정 연결 금지).
    if (titleIndex) {
      const found = titleIndex.get(normalizeGoalTitle(task)) ?? null;
      record.titleMatchesGoal = found ? { areaId: `A${String(found.area).padStart(2, '0')}`, slot: found.slot } : null;
    }
    planRows.push(record);
  }

  const titleLinked = planRows.filter(record => record.titleMatchesGoal).length;

  // DATA-07 계획 레코드 계약 충족 여부
  const missingFields = [];
  if (planRows.length > 0 && !planRows.some(record => record.period)) missingFields.push('period');
  if (!hasGoalIdColumn) missingFields.push('goal_ids');
  missingFields.push('id'); // 계획 ID 열 자체가 없습니다(자동 생성은 계획 변경이므로 하지 않음)
  if (!planRows.every(record => record.title)) missingFields.push('title');

  const unique = set => [...set].sort();
  const calendar = { expectedMonths: 12, coveredMonths: unique(periods.month).length, coveredQuarters: unique(periods.quarter).length };

  if (calendar.coveredMonths !== 12) push('MONTH_COVERAGE_INCOMPLETE', { covered: calendar.coveredMonths });

  return Object.freeze({
    mapVersion: MAP_VERSION,
    ok: missingFields.length === 0 && calendar.coveredMonths === 12,
    header: { line: header.index + 1, hasGoalIdColumn },
    counts: {
      ...counts,
      planRecords: planRows.length,
      titleLinked,
      kpiDefinitions: kpiDefined.size,
      kpiReferenced: [...kpiUsed].sort((a, b) => a - b),
      kpiUnreferenced: [...kpiDefined].filter(ref => !kpiUsed.has(ref)).sort((a, b) => a - b)
    },
    calendar,
    planContract: { satisfied: missingFields.length === 0, missingFields },
    issues,
    byCode: issues.reduce((acc, issue) => ({ ...acc, [issue.code]: (acc[issue.code] ?? 0) + 1 }), {}),
    planRows: includeTitles ? planRows : planRows.length
  });
}

/** 결과 → 값 없는 요약. */
export function summarizeMapping(result) {
  return {
    ok: result.ok,
    counts: result.counts,
    calendar: result.calendar,
    planContract: result.planContract,
    byCode: result.byCode
  };
}
