/**
 * FINAL-G02 | 실제 데이터 연결 수집기
 *
 * 1. 10개 대상을 읽기 전용으로 읽습니다(설정이 없으면 시도하지 않고 not_connected).
 * 2. 읽힌 값을 **꼬미 모듈**에 그대로 통과시켜 브리지 입력을 만듭니다(새 계산 없음).
 * 3. 계약이 받을 수 있는 것만 `createVillageDataBridge` 에 넘깁니다.
 * 4. 브리지 비공개 스냅샷 → Office 어댑터(`pushToOffice`)까지 실제로 밀어 봅니다.
 * 5. 산출물은 **저장소 밖 경로**(기본 `private-data/real-data/`)에만 씁니다.
 *
 * 이 파일은 화면 번들에 포함되지 않습니다(Node 전용). 브라우저는 여전히 브리지·파사드만 씁니다.
 */

import fs from 'node:fs';
import path from 'node:path';
import { TARGETS, CONNECTION_STATUS, REASON, SHEET_KEYS, assertCatalogIntegrity } from './catalog.mjs';
import { loadSourceConfig } from './config.mjs';
import { createReadOnlyProvider } from './providers/read-only-provider.mjs';
import {
  readBlog,
  readCrm,
  readRevenue,
  readEducation,
  readMandalart,
  readKpi,
  readLearning,
  readInvestment,
  readCalendar,
  readResources
} from './adapters/readers.mjs';
import { buildAutomationAreaView, AUTOMATION_BUILDING_ID } from './education/automation-area.mjs';
import { verifyRevenueExclusion } from './education/revenue-guard.mjs';
import { reconcileAffiliateRevenue } from './education/reconciliation.mjs';
import { compareMandalart, summarizeComparison } from './audit/mandalart-compare.mjs';
import { validateRoadmapMapping, summarizeMapping } from './audit/roadmap-map.mjs';
import { verifyLearningGuard, inventoryLearningSources } from './audit/learning-guard.mjs';
import { checkInvestment, summarizeInvestment } from './audit/investment-check.mjs';
import { checkAccountSplit, summarizeAccountSplit } from './audit/dual-account.mjs';
import { buildBuildingMapping, summarizeBuildingMapping } from './buildings.mjs';
import { buildStageVerification, summarizeStages } from './audit/stages.mjs';
import { createDeltaGate } from './quota.mjs';
import { createVillageDataBridge } from '../../modules/data/village-bridge.mjs';
import { pushToOffice } from '../../modules/data/office-link.mjs';
import { createDataBridgeAdapter } from '../../modules/office/data-bridge.mjs';

export const SCHEMA_VERSION = '1.0.0';
export const DEFAULT_OUT_DIR = 'private-data/real-data';

const READERS = Object.freeze({
  readBlog,
  readCrm,
  readRevenue,
  readEducation,
  readMandalart,
  readKpi,
  readLearning,
  readInvestment,
  readCalendar,
  readResources
});

/** 부분 수집은 계약 어휘(connected/partial/error/not_connected)에 없습니다. */
const BRIDGE_CONNECTION = Object.freeze({
  connected: 'connected',
  partial: 'manual',
  error: 'error',
  not_connected: 'not_connected'
});

/** 대상 결과 → 브리지 `connections` 옵션. 값이 실제로 만들어진 소스만 연결로 표시합니다. */
export function connectionsFromResults(results, inputs = null) {
  const connections = {};
  const presence = inputs === null
    ? null
    : {
      blog: Boolean(inputs.blogReport),
      crm: Boolean(inputs.crmReport),
      revenue: Boolean(inputs.revenueInput),
      mandalart: Boolean(inputs.dataset),
      kpi: Boolean(inputs.dataset),
      learning: Boolean(inputs.dataset)
    };
  for (const result of results) {
    const target = TARGETS.find(item => item.id === result.id);
    if (!target?.contractSource) continue;
    // 계약 입력이 만들어지지 않았으면 연결로 올리지 않습니다(읽혔다≠넣었다).
    if (presence && presence[target.contractSource] === false) {
      connections[target.contractSource] = 'not_connected';
      continue;
    }
    const mapped = BRIDGE_CONNECTION[result.status] ?? 'not_connected';
    const previous = connections[target.contractSource];
    if (previous === 'error' || mapped === 'manual') {
      connections[target.contractSource] = previous === 'error' ? previous : mapped;
      continue;
    }
    connections[target.contractSource] = mapped;
  }
  return connections;
}

/** 대상이 실제로 준 모듈 입력을 모읍니다. */
function collectInputs(results) {
  const inputs = { blogReport: null, crmReport: null, revenueInput: null, dataset: null };
  for (const result of results) {
    if (result.inputs?.blogReport) inputs.blogReport = result.inputs.blogReport;
    if (result.inputs?.crmReport) inputs.crmReport = result.inputs.crmReport;
    if (result.inputs?.revenueInput) inputs.revenueInput = result.inputs.revenueInput;
    if (result.inputs?.dataset) inputs.dataset = result.inputs.dataset;
  }
  return inputs;
}

/** 건물별 성과 — 파생 대상. 새 지표를 만들지 않고 브리지 연결 상태만 옮깁니다. */
export function buildBuildingPerformance({ bridge }) {
  const rows = [];
  for (const buildingId of bridge.buildingIds) {
    const view = bridge.buildingData(buildingId, { audience: 'private' });
    rows.push({
      buildingId,
      status: view?.connection?.state ?? CONNECTION_STATUS.NOT_CONNECTED,
      freshness: view?.connection?.freshness ?? null,
      sources: (view?.connection?.sources ?? []).map(source => ({ id: source.id, status: source.status, freshness: source.freshness }))
    });
  }
  const connected = rows.filter(row => row.status === CONNECTION_STATUS.CONNECTED).length;
  return {
    id: 'building_performance',
    status: connected === 0 ? CONNECTION_STATUS.NOT_CONNECTED : connected === rows.length ? CONNECTION_STATUS.CONNECTED : CONNECTION_STATUS.PARTIAL,
    reason: connected === 0 ? REASON.SOURCE_NOT_CONFIGURED : REASON.OK,
    collectedAt: new Date().toISOString(),
    observedAt: null,
    counts: { buildings: rows.length, connected },
    issues: [],
    boundary: [],
    inputs: {},
    detail: { rows }
  };
}

/**
 * 수집 실행.
 * @param {object} options
 * @param {object} [options.provider]   읽기 전용 provider(테스트에서는 가짜)
 * @param {object} [options.config]     loadSourceConfig 결과
 * @param {() => number} [options.clock]
 * @param {boolean} [options.pushOffice] Office 어댑터까지 밀어 볼지(기본 true)
 */
export async function collectRealData({
  provider,
  config = loadSourceConfig(),
  clock = () => Date.now(),
  pushOffice = true,
  /** 변경분 수집: 이전 회차 리포트를 주면 원본 modifiedTime 이 같은 대상을 다시 읽지 않습니다. */
  previousReport = null,
  /** 승인본 v3 JSON(있을 때만 제목·ID·버킷 1:1 대조) */
  mandalartDataset = null,
  includeTitles = false
} = {}) {
  if (!provider) throw new Error('READ_ONLY_PROVIDER_REQUIRED');
  const integrity = assertCatalogIntegrity();
  const results = [];
  const delta = createDeltaGate({ previousReport, fileMeta: id => provider.fileMeta(id), clock });

  for (const target of TARGETS) {
    if (target.id === 'building_performance') continue; // 파생: 브리지 만든 뒤 계산
    const reuse = await delta.reuseFor(target, config);
    if (reuse) {
      results.push(reuse);
      continue;
    }
    const reader = READERS[target.reader];
    if (!reader) {
      results.push({
        id: target.id,
        status: CONNECTION_STATUS.NOT_CONNECTED,
        reason: REASON.PROVIDER_UNAVAILABLE,
        collectedAt: new Date(clock()).toISOString(),
        observedAt: null,
        counts: {},
        issues: [{ code: REASON.PROVIDER_UNAVAILABLE }],
        boundary: [],
        inputs: {},
        detail: {}
      });
      continue;
    }
    try {
      const result = await reader({ provider, config, clock });
      results.push({ ...result, id: target.id });
    } catch (error) {
      results.push({
        id: target.id,
        status: CONNECTION_STATUS.ERROR,
        reason: REASON.MODULE_REJECTED,
        collectedAt: new Date(clock()).toISOString(),
        observedAt: null,
        counts: {},
        issues: [{ code: REASON.MODULE_REJECTED, stage: 'reader' }],
        boundary: [],
        inputs: {},
        detail: {}
      });
    }
  }

  const inputs = collectInputs(results);
  const connections = connectionsFromResults(results, inputs);

  const bridge = createVillageDataBridge({
    dataset: inputs.dataset,
    year: 2027,
    blogReport: inputs.blogReport,
    crmReport: inputs.crmReport,
    revenueInput: inputs.revenueInput ?? undefined,
    connections,
    authorize: () => true, // 로컬 실행 한정. 저장소·화면에는 이 콜백을 넣지 않습니다.
    now: clock()
  });

  const buildingPerformance = buildBuildingPerformance({ bridge });
  results.push(buildingPerformance);

  const bridgeSnapshot = bridge.snapshot({ audience: 'private' });

  /* ---- 교육 CRM → automation 건물 영역 확장 --------------------------- */
  const educationResult = results.find(result => result.id === 'education_blog_automation') ?? null;
  const educationReport = educationResult?.inputs?.educationReport ?? null;
  const automationConnection = bridge.buildingData(AUTOMATION_BUILDING_ID, { audience: 'private' })?.connection ?? null;
  const automationAreas = buildAutomationAreaView({
    buildingId: AUTOMATION_BUILDING_ID,
    connection: automationConnection,
    blogReport: inputs.blogReport,
    educationReport
  });

  /* ---- 교육 제휴 정산 ↔ 기존 수익 기록 대조(집계하지 않음) ------------ */
  const revenuePayload = bridge.buildingData('revenue', { audience: 'private' })?.payload?.revenue ?? null;
  const crmResult = results.find(result => result.id === 'crm_dashboard') ?? null;
  const affiliateRevenue = reconcileAffiliateRevenue({
    educationConfig: config.education ?? null,
    revenueReport: revenuePayload,
    affiliatePerformance: crmResult?.detail?.affiliatePerformance ?? null
  });

  let office = null;
  let officeMetrics = [];
  if (pushOffice) {
    const adapter = createDataBridgeAdapter({ clock });
    office = pushToOffice(adapter, bridge, { clock, audience: 'private' });
    officeMetrics = adapter.listMetrics({ scope: null });
  }

  const revenueGuard = verifyRevenueExclusion({
    educationReport,
    officeMetrics,
    officeSnapshot: office?.snapshot ?? null,
    buildingAreas: automationAreas
  });

  /* ---- A1~A10 후속 점검(audit) ------------------------------------------ */
  const mandalartResult = results.find(result => result.id === 'mandalart_2027') ?? null;
  const kpiResult = results.find(result => result.id === 'roadmap_kpi') ?? null;
  const learningResult = results.find(result => result.id === 'learning_hub') ?? null;
  const investmentResult = results.find(result => result.id === 'investment_holdings') ?? null;
  const blogResult = results.find(result => result.id === 'blog_automation') ?? null;

  const kpiNumbers = kpiResult?.detail?.kpiNumbers ?? [];
  const mandalartAudit = mandalartResult?.detail?.grid
    ? compareMandalart({
      grid: mandalartResult.detail.grid,
      summary: mandalartResult.detail.summary ?? null,
      kpiNumbers,
      dataset: mandalartDataset,
      includeTitles
    })
    : null;

  const sheetGoals = mandalartResult?.detail?.grid
    ? mandalartResult.detail.grid.areas.flatMap((area, index) => area.items.map(item => ({
      area: index + 1,
      slot: item.slot,
      title: item.title
    })))
    : null;
  const roadmapAudit = kpiResult?.detail?.roadmapTable
    ? validateRoadmapMapping({
      rows: kpiResult.detail.roadmapTable,
      kpiNumbers,
      goalIds: null,
      sheetGoals,
      includeTitles
    })
    : null;

  const learningAudit = {
    sources: inventoryLearningSources({ config: config.learning ?? null, hub: learningResult?.detail?.hub ?? null }),
    guard: verifyLearningGuard()
  };
  const investmentAudit = investmentResult?.inputs?.investmentSheet
    ? checkInvestment({ parsed: investmentResult.inputs.investmentSheet })
    : null;
  const accountSplit = blogResult?.detail?.accountLabels?.living
    ? checkAccountSplit({
      sheetKey: 'living_blog',
      spreadsheetId: config.sheets.living_blog,
      labels: blogResult.detail.accountLabels.living,
      configuredLabels: ['리빙'],
      registeredSheets: config.sheets
    })
    : null;
  const buildingMapping = buildBuildingMapping({
    bridgeSnapshot,
    automationAreas,
    targets: results
  });
  const stageVerification = buildStageVerification({ results, bridge: { sources: bridge.sourceStatus() } });

  return {
    schemaVersion: SCHEMA_VERSION,
    task: 'FINAL-G02',
    generatedAt: new Date(clock()).toISOString(),
    catalogIntegrity: integrity,
    quota: {
      provider: typeof provider.stats === 'function' ? provider.stats() : null,
      delta: delta.stats()
    },
    audits: {
      mandalart: mandalartAudit,
      roadmap: roadmapAudit,
      learning: learningAudit,
      investment: investmentAudit,
      accountSplit,
      buildings: buildingMapping,
      stages: stageVerification
    },
    config: {
      sheetsConfigured: config.configuredSheetCount,
      sheetsMissing: SHEET_KEYS.filter(key => !config.sheets[key]),
      calendarDays: config.calendar.days,
      resources: config.resources.length,
      problems: config.problems
    },
    targets: results,
    bridge: {
      dataStatus: bridge.dataStatus(),
      sources: bridge.sourceStatus(),
      connections
    },
    buildingAreas: {
      [AUTOMATION_BUILDING_ID]: automationAreas
    },
    affiliateRevenue,
    revenueGuard,
    bridgeSnapshot,
    office: office
      ? {
        accepted: office.accepted,
        code: office.code,
        compatibility: office.compatibility,
        form: office.form,
        attempts: office.attempts,
        stage: office.stage
      }
      : null
  };
}

/** 저장소 밖 출력 — 이 함수는 공개 저장소 경로를 거부합니다. */
export function assertPrivateOutDir(outDir) {
  const absolute = path.resolve(outDir);
  const repo = path.resolve('.');
  const relative = path.relative(repo, absolute);
  // 저장소 밖(절대 경로)은 공개되지 않으므로 허용합니다.
  if (relative === '') throw new Error('OUTPUT_OUTSIDE_PRIVATE_DATA');
  if (relative.startsWith('..')) return absolute;
  if (relative.split(path.sep)[0] !== 'private-data') {
    throw new Error('OUTPUT_OUTSIDE_PRIVATE_DATA');
  }
  return absolute;
}

/** 산출물 쓰기 — 비공개 값이 들어 있는 파일은 `private-data/` 밖으로 나가지 않습니다. */
export function writeArtifacts(report, { outDir = DEFAULT_OUT_DIR, clock = () => Date.now() } = {}) {
  const absolute = assertPrivateOutDir(outDir);
  const stamp = new Date(clock()).toISOString().replace(/[:.]/g, '-');
  const runDir = path.join(absolute, stamp);
  fs.mkdirSync(runDir, { recursive: true });
  const files = {
    report: path.join(runDir, 'connection-report.json'),
    bridge: path.join(runDir, 'bridge-snapshot.json'),
    office: path.join(runDir, 'office-push.json'),
    areas: path.join(runDir, 'building-areas.json'),
    latest: path.join(absolute, 'latest.json')
  };
  fs.writeFileSync(files.report, JSON.stringify(report, null, 2));
  fs.writeFileSync(files.bridge, JSON.stringify(report.bridgeSnapshot ?? null, null, 2));
  fs.writeFileSync(files.office, JSON.stringify(report.office ?? null, null, 2));
  fs.writeFileSync(files.areas, JSON.stringify(report.buildingAreas ?? null, null, 2));
  fs.writeFileSync(files.latest, JSON.stringify({
    generatedAt: report.generatedAt,
    runDir,
    targets: report.targets.map(target => ({ id: target.id, status: target.status, reason: target.reason, observedAt: target.observedAt })),
    buildingAreas: Object.fromEntries(Object.entries(report.buildingAreas ?? {}).map(([buildingId, view]) => [
      buildingId,
      {
        status: view?.status ?? null,
        areas: (view?.areas ?? []).map(area => ({ areaId: area.areaId, status: area.status }))
      }
    ])),
    revenueGuard: report.revenueGuard
      ? { ok: report.revenueGuard.ok, revenueSource: report.revenueGuard.revenueSource, educationRevenueExcluded: report.revenueGuard.educationRevenueExcluded }
      : null
  }, null, 2));
  return files;
}

/** 연결 현황 요약(값 없음) — 콘솔·보고서에 쓰는 형태. */
export function summarize(report) {
  const byStatus = { connected: 0, partial: 0, error: 0, not_connected: 0 };
  const rows = report.targets.map(target => {
    byStatus[target.status] = (byStatus[target.status] ?? 0) + 1;
    return {
      id: target.id,
      status: target.status,
      reason: target.reason,
      observedAt: target.observedAt,
      collectedAt: target.collectedAt,
      counts: target.counts,
      issueCodes: [...new Set((target.issues ?? []).map(issue => issue.code))],
      boundary: (target.boundary ?? []).map(item => item.code)
    };
  });
  return {
    generatedAt: report.generatedAt,
    bridgeDataStatus: report.bridge?.dataStatus ?? null,
    office: report.office,
    byStatus,
    quota: report.quota ?? null,
    audits: report.audits
      ? {
        mandalart: report.audits.mandalart ? summarizeComparison(report.audits.mandalart) : null,
        roadmap: report.audits.roadmap ? summarizeMapping(report.audits.roadmap) : null,
        learning: report.audits.learning
          ? { status: report.audits.learning.sources.status, reason: report.audits.learning.sources.reason, guardOk: report.audits.learning.guard.ok }
          : null,
        investment: report.audits.investment ? summarizeInvestment(report.audits.investment) : null,
        accountSplit: report.audits.accountSplit ? summarizeAccountSplit(report.audits.accountSplit) : null,
        buildings: report.audits.buildings ? summarizeBuildingMapping(report.audits.buildings) : null,
        stages: report.audits.stages ? summarizeStages(report.audits.stages) : null
      }
      : null,
    automationAreas: Object.fromEntries(Object.entries(report.buildingAreas ?? {}).map(([buildingId, view]) => [
      buildingId,
      {
        status: view?.status ?? null,
        areas: (view?.areas ?? []).map(area => ({
          areaId: area.areaId,
          status: area.status,
          counts: area.areaId === 'education_crm'
            ? {
              contentRows: area.content?.rows ?? null,
              affiliates: Array.isArray(area.affiliates) ? area.affiliates.length : null,
              keywordRows: area.keywords?.rows ?? null,
              imageRows: area.images?.rows ?? null
            }
            : null
        }))
      }
    ])),
    revenueGuard: report.revenueGuard
      ? {
        ok: report.revenueGuard.ok,
        revenueSource: report.revenueGuard.revenueSource,
        educationRevenueExcluded: report.revenueGuard.educationRevenueExcluded,
        doubleCounted: report.revenueGuard.doubleCounted,
        checks: (report.revenueGuard.checks ?? []).map(check => ({ id: check.id, ok: check.ok }))
      }
      : null,
    affiliateRevenue: report.affiliateRevenue
      ? {
        revenueSource: report.affiliateRevenue.revenueSource,
        countedInEducation: report.affiliateRevenue.countedInEducation,
        totalSettlements: report.affiliateRevenue.totalSettlements,
        matched: report.affiliateRevenue.matched,
        unrecorded: report.affiliateRevenue.unrecorded,
        ambiguous: report.affiliateRevenue.ambiguous,
        duplicateCount: report.affiliateRevenue.duplicateCount
      }
      : null,
    targets: rows
  };
}

export { CONNECTION_STATUS, REASON };
