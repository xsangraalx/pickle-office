/**
 * FINAL-G02-R1 | A10 — 4단계 검증 (원본 읽기 / 정규화 / 브리지 / 화면)
 *
 * 한 대상이 "연결됐다"는 말은 네 단계를 모두 통과했다는 뜻이어야 합니다.
 * 단계마다 다른 것이 실패할 수 있으므로 **따로** 표시합니다.
 *
 *   1) read      — 원본을 실제로 읽었는가(오류·미설정·빈 응답 아님)
 *   2) normalize — 꼬미 모듈/어댑터가 받아들여 정규화 결과를 만들었는가
 *   3) bridge    — 그 결과가 공통 계약 소스로 브리지에 들어갔는가
 *   4) display   — 인증된 화면에 표시할 수 있는가(비공개 전송 경로가 열렸는가)
 *
 * 4단계는 이번 회차에 계약상 `pending` 이므로 모든 대상이 `blocked` 입니다.
 * 화면에서 숨기는 것은 인증이 아니며, RTDB `/private` 규칙 반영은 승인 뒤에 합니다.
 */

import { CONTRACT_REVISION, CONTRACT_VERSION, PRIVATE_TRANSPORT_STATUS } from '../../../contracts/shared-contract.mjs';

export const STAGES_VERSION = '1.0.0';

export const STAGE = Object.freeze({
  READ: 'read',
  NORMALIZE: 'normalize',
  BRIDGE: 'bridge',
  DISPLAY: 'display'
});

export const STAGE_RESULT = Object.freeze({
  PASS: 'pass',
  FAIL: 'fail',
  NOT_APPLICABLE: 'not_applicable',
  BLOCKED: 'blocked'
});

/** 대상별로 2단계(정규화) 판정에 쓰는 근거 필드. */
const NORMALIZE_EVIDENCE = Object.freeze({
  blog_automation: inputs => Boolean(inputs?.blogReport),
  crm_dashboard: inputs => Boolean(inputs?.crmReport),
  education_blog_automation: inputs => Boolean(inputs?.educationReport),
  revenue_overview: inputs => Boolean(inputs?.revenueInput),
  mandalart_2027: inputs => Boolean(inputs?.dataset),
  roadmap_kpi: inputs => Boolean(inputs?.dataset),
  learning_hub: inputs => Boolean(inputs?.dataset),
  investment_holdings: inputs => Boolean(inputs?.investmentSheet),
  google_calendar: () => null, // 계약 지표 없음 — 보고서 전용
  work_resources: () => null,
  building_performance: () => null
});

/**
 * @param {object} input
 * @param {Array} input.results          수집 결과(대상별)
 * @param {object} input.bridge          브리지 상태(bridge.sourceStatus())
 * @param {string} [input.transport]     계약의 비공개 전송 상태
 */
export function buildStageVerification({ results = [], bridge = null, transport = PRIVATE_TRANSPORT_STATUS } = {}) {
  const sources = new Map((bridge?.sources ?? []).map(source => [source.id, source]));
  const contractSourceOf = new Map([
    ['blog_automation', 'blog'],
    ['crm_dashboard', 'crm'],
    ['revenue_overview', 'revenue'],
    ['mandalart_2027', 'mandalart'],
    ['roadmap_kpi', 'kpi'],
    ['learning_hub', 'learning'],
    ['investment_holdings', 'investment']
  ]);

  const rows = results.map(result => {
    const ids = [result.id];
    const read = result.status === 'connected' || result.status === 'partial'
      ? STAGE_RESULT.PASS
      : result.status === 'not_connected'
        ? STAGE_RESULT.NOT_APPLICABLE
        : STAGE_RESULT.FAIL;

    const evidence = NORMALIZE_EVIDENCE[result.id];
    const normalizeValue = evidence ? evidence(result.inputs ?? {}) : null;
    const normalize = normalizeValue === null
      ? STAGE_RESULT.NOT_APPLICABLE
      : normalizeValue
        ? STAGE_RESULT.PASS
        : STAGE_RESULT.FAIL;

    const contractSource = contractSourceOf.get(result.id) ?? result.contractSource ?? null;
    let bridgeStage;
    let bridgeDetail = null;
    if (!contractSource) {
      bridgeStage = STAGE_RESULT.NOT_APPLICABLE;
      bridgeDetail = 'report_only';
    } else {
      const source = sources.get(contractSource) ?? null;
      bridgeStage = source?.status === 'connected' ? STAGE_RESULT.PASS : STAGE_RESULT.FAIL;
      bridgeDetail = source?.status ?? 'missing';
    }

    // 화면 표시 — 비공개 전송 경로가 `connected` 로 확인되기 전에는 막혀 있습니다.
    const display = transport === 'connected' ? STAGE_RESULT.PASS : STAGE_RESULT.BLOCKED;

    return {
      targetId: result.id,
      status: result.status,
      reason: result.reason ?? null,
      reused: Boolean(result.reused),
      stages: {
        [STAGE.READ]: read,
        [STAGE.NORMALIZE]: normalize,
        [STAGE.BRIDGE]: bridgeStage,
        [STAGE.DISPLAY]: display
      },
      contractSource,
      bridgeStatus: bridgeDetail,
      ids,
      note: display === STAGE_RESULT.BLOCKED
        ? '비공개 전송 경로(pending) — 인증된 화면 표시는 승인 뒤'
        : null
    };
  });

  const count = stage => rows.filter(row => row.stages[stage] === STAGE_RESULT.PASS).length;
  return Object.freeze({
    stagesVersion: STAGES_VERSION,
    contract: { version: CONTRACT_VERSION, revision: CONTRACT_REVISION, privateTransport: transport },
    rows,
    totals: {
      targets: rows.length,
      read: count(STAGE.READ),
      normalize: count(STAGE.NORMALIZE),
      bridge: count(STAGE.BRIDGE),
      display: count(STAGE.DISPLAY)
    }
  });
}

/** 결과 → 값 없는 요약. */
export function summarizeStages(stages) {
  return {
    contract: stages.contract,
    totals: stages.totals,
    rows: stages.rows.map(row => ({
      targetId: row.targetId,
      status: row.status,
      stages: row.stages
    }))
  };
}
