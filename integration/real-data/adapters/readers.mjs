/**
 * FINAL-G02 | 대상별 읽기 어댑터
 *
 * 각 함수는 **읽기 전용**으로 원본을 읽고, 꼬미의 기존 모듈(DATA-03~10)을 그대로 통과시켜
 * 브리지가 먹을 수 있는 입력을 만듭니다. 새 계산식을 만들지 않습니다.
 *
 * 경계 보정(BOUNDARY) — 원본 표 모양과 모듈 계약 사이의 차이는 **모듈을 고치지 않고 여기서** 흡수합니다.
 *  - B1: 헤더 셀 안의 줄바꿈·중복 공백을 하나의 공백으로 접습니다(CRM링크 `수동확정\n키워드`).
 *  - B2: 분리된 두 시트 중 한 시트에 다른 블로그 행이 섞여 있으면 계정 소유 행만 넘깁니다.
 *  - B3: 판매 실적 탭은 `실적 유형`(L열)까지 읽어야 모듈이 직접/간접을 가릅니다.
 * 어느 보정을 했는지는 결과의 `boundary` 에 남고, 값을 만들지 않습니다.
 */

import { normalizeBlogAccount, ACCOUNT_CONFIG } from '../../../modules/data/blog.mjs';
import { normalizeLinks, normalizeSales, aggregateSales, ACCOUNTS } from '../../../modules/data/crm.mjs';
import { buildRevenueReport, HEADERS as LEDGER_HEADERS } from '../../../modules/data/revenue.mjs';
import { parseSheet } from '../../investment-center/schema.mjs';
import { analyzeMandalartGrid, analyzeRoadmap, analyzeKpiDefinitions, analyzeAreaSummary } from './structure.mjs';
import {
  buildEducationReport,
  EDUCATION_SOURCE_ID,
  EDUCATION_TABS,
  EDUCATION_TAB_RANGES
} from '../education/report.mjs';
import { REASON, CONNECTION_STATUS } from '../catalog.mjs';

const BLOG_NAMES = Object.freeze({ beauty: ['뷰티'], living: ['리빙'] });

/** 헤더 행의 공백·줄바꿈을 하나로 접습니다(B1). 원본 값은 바꾸지 않습니다. */
export function foldHeaderRow(row) {
  if (!Array.isArray(row)) return row;
  return row.map(cell => (typeof cell === 'string' ? cell.replace(/\s+/g, ' ').trim() : cell));
}

/** 지정 열 값이 허용 목록에 있는 행만 남깁니다(B2). 헤더 행은 그대로. */
export function filterRowsByColumn(rows, columnIndex, allowed) {
  if (!Array.isArray(rows) || rows.length === 0) return { rows: [], excluded: 0, kept: 0 };
  const header = rows[0];
  const kept = [header];
  let excluded = 0;
  for (const row of rows.slice(1)) {
    if (!Array.isArray(row)) continue;
    const value = String(row[columnIndex] ?? '').trim();
    if (value === '' || allowed.includes(value)) {
      kept.push(row);
      continue;
    }
    excluded += 1;
  }
  return { rows: kept, excluded, kept: kept.length - 1 };
}

/** 잘못된 요청·모듈 거부를 사유 코드로 낮춥니다. 예외를 위로 던지지 않습니다. */
function reasonOfError(error) {
  const message = String(error?.message ?? error?.code ?? '');
  if (['HEADER_MISMATCH', 'HEADER_NOT_FOUND', 'MISSING_HEADER', 'INVALID_TABLE'].some(code => message.includes(code))) {
    return REASON.HEADER_MISMATCH;
  }
  if (message.includes('INVALID_LEGACY_RANGE')) return REASON.INVALID_LEGACY_RANGE;
  if (message === 'RATE_LIMITED') return REASON.RATE_LIMITED;
  if (message === 'ACCESS_DENIED') return REASON.ACCESS_DENIED;
  if (message === 'SOURCE_NOT_CONFIGURED') return REASON.SOURCE_NOT_CONFIGURED;
  if (message === 'PROVIDER_UNAVAILABLE') return REASON.PROVIDER_UNAVAILABLE;
  if (message === 'SOURCE_NOT_FOUND') return REASON.SOURCE_NOT_FOUND;
  if (message === 'TIMEOUT') return REASON.TIMEOUT;
  if (message === 'INVALID_RESPONSE') return REASON.INVALID_RESPONSE;
  return REASON.MODULE_REJECTED;
}

/** 두 구간을 한 표로 합칩니다(건너뛴 열은 빈 칸). B5. */
export function mergeSplitRows(left, right, gapIndex = 12) {
  const rows = Math.max(left?.length ?? 0, right?.length ?? 0);
  const merged = [];
  for (let index = 0; index < rows; index += 1) {
    const leftRow = Array.isArray(left?.[index]) ? left[index] : [];
    const rightRow = Array.isArray(right?.[index]) ? right[index] : [];
    const gap = Math.max(0, gapIndex - leftRow.length);
    merged.push([...leftRow, ...new Array(gap).fill(''), ...rightRow]);
  }
  return merged;
}

const nowIso = clock => new Date(clock()).toISOString();

/**
 * `CRM_제휴성과` 월별 표 → 제휴사 정산 대조 후보.
 * 헤더 이름으로만 열을 찾고, 숫자는 쉼표만 벗겨 읽습니다(값을 만들지 않음).
 */
export function parseAffiliatePerformance(values) {
  if (!Array.isArray(values)) return { rows: 0, records: [], headerFound: false };
  const clean = cell => String(cell ?? '').replace(/\s+/g, ' ').trim();
  const headerIndex = values.findIndex(row => Array.isArray(row) && row.some(cell => clean(cell) === '발생월'));
  if (headerIndex < 0) return { rows: 0, records: [], headerFound: false };

  const header = values[headerIndex].map(clean);
  const find = pattern => header.findIndex(name => pattern.test(name));
  const periodIndex = find(/발생월/);
  const idIndex = find(/제휴사\s*id/i);
  const nameIndex = find(/^제휴사$/);
  const salesIndex = find(/판매\s*금액/);
  const commissionIndex = find(/발생\s*수수료/);
  const statusIndex = find(/데이터\s*상태/);

  const number = value => {
    const text = clean(value).replaceAll(',', '');
    if (text === '' || !/^-?\d+(\.\d+)?$/.test(text)) return null;
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const records = [];
  for (const row of values.slice(headerIndex + 1)) {
    const period = periodIndex >= 0 ? clean(row?.[periodIndex]) : '';
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) continue;
    records.push({
      period,
      affiliateId: idIndex >= 0 ? clean(row?.[idIndex]) || null : null,
      affiliateLabel: nameIndex >= 0 ? clean(row?.[nameIndex]) || null : null,
      salesAmount: number(salesIndex >= 0 ? row?.[salesIndex] : null),
      commission: number(commissionIndex >= 0 ? row?.[commissionIndex] : null),
      status: statusIndex >= 0 ? clean(row?.[statusIndex]) || null : null
    });
  }
  return { rows: records.length, records, headerFound: true };
}

/**
 * 대상 3 | 뷰티·리빙 블로그 자동화 시트
 * DATA-03 `normalizeBlogAccount` 그대로 사용. 계정별 시트가 분리되어 있어 계정마다 따로 읽습니다.
 */
export async function readBlog({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  const accounts = {};
  const issues = [];
  const boundary = [];
  const modified = { beauty: null, living: null };
  const accountLabels = {};

  for (const accountId of ACCOUNTS) {
    const sheetKey = accountId === 'beauty' ? 'beauty_blog' : 'living_blog';
    const spreadsheetId = config.sheets[sheetKey];
    if (!spreadsheetId) {
      issues.push({ code: REASON.SOURCE_NOT_CONFIGURED, accountId });
      continue;
    }
    const tabConfig = ACCOUNT_CONFIG[accountId];
    const tabs = {};
    const optionalTabs = {
      // 순위·추천 탭은 수천 행이라 이번 읽기에서 뺍니다(모듈은 없으면 TAB_NOT_LOADED 로 남깁니다).
      beauty: [
        [tabConfig.review, "'운영 검수'!A1:J400"],
        [tabConfig.candidates, "'오늘 발행 후보'!A1:M200"]
      ],
      living: [
        [tabConfig.review, "'운영 검수'!A1:J400"],
        [tabConfig.candidates, "'오늘 발행 후보'!A1:M200"]
      ]
    }[accountId];

    try {
      // 본문(M열)은 모듈이 쓰지 않으면서 출력만 키웁니다. 두 구간으로 나눠 읽고 열 위치를 맞춥니다(B5).
      const left = await provider.sheetsGet(spreadsheetId, "'콘텐츠관리'!A1:L400");
      const right = await provider.sheetsGet(spreadsheetId, "'콘텐츠관리'!N1:AD400");
      const content = { values: mergeSplitRows(left.values, right.values, 12) };
      boundary.push({ code: 'B5', accountId, splitRanges: 2, skippedColumn: 'M(본문)' });
      // 같은 시트를 여러 블로그가 같이 쓰는지(생활건강 ↔ 리빙) 확인할 때 쓰는 라벨 개수입니다(값 없음).
      const labelCounts = {};
      for (const row of content.values.slice(1)) {
        const label = String(row?.[2] ?? '').trim();
        if (label === '') continue;
        labelCounts[label] = (labelCounts[label] ?? 0) + 1;
      }
      accountLabels[accountId] = labelCounts;
      const filtered = filterRowsByColumn(content.values, 2, BLOG_NAMES[accountId]);
      if (filtered.excluded > 0) {
        boundary.push({ code: 'B2', accountId, excludedRows: filtered.excluded, column: '블로그' });
      }
      tabs[tabConfig.content] = [foldHeaderRow(filtered.rows[0]), ...filtered.rows.slice(1)];
    } catch (error) {
      issues.push({ code: reasonOfError(error), accountId, tab: '콘텐츠관리' });
      continue;
    }

    for (const [tabName, range] of optionalTabs) {
      try {
        const table = await provider.sheetsGet(spreadsheetId, range);
        tabs[tabName] = [foldHeaderRow(table.values[0]), ...table.values.slice(1)];
      } catch (error) {
        issues.push({ code: reasonOfError(error), accountId, tab: tabName, optional: true });
      }
    }

    try {
      const meta = await provider.fileMeta(spreadsheetId);
      modified[accountId] = meta.modifiedTime;
    } catch {
      modified[accountId] = null;
    }

    try {
      accounts[accountId] = normalizeBlogAccount({ accountId, tabs, now: clock() });
    } catch (error) {
      issues.push({ code: reasonOfError(error), accountId, stage: 'normalize' });
    }
  }

  const loaded = Object.keys(accounts);
  const status = loaded.length === 0
    ? CONNECTION_STATUS.NOT_CONNECTED
    : loaded.length === ACCOUNTS.length && issues.every(issue => issue.optional)
      ? CONNECTION_STATUS.CONNECTED
      : CONNECTION_STATUS.PARTIAL;

  const published = loaded.reduce((total, id) => total + accounts[id].summary.byStatus.published, 0);
  const total = loaded.reduce((total, id) => total + accounts[id].summary.validContentCount, 0);

  const blogReport = loaded.length === 0 ? null : {
    schemaVersion: accounts[loaded[0]].schemaVersion,
    sourceId: 'blog_automation',
    ok: status === CONNECTION_STATUS.CONNECTED,
    status,
    fetchedAt: collectedAt,
    dataAsOf: Object.values(modified).filter(Boolean).sort().at(-1) ?? null,
    accounts,
    published,
    totals: {
      totalContent: total,
      published,
      unpublished: loaded.reduce((sum, id) => sum + accounts[id].summary.unpublishedCount, 0),
      publicationCandidateCount: loaded.reduce((sum, id) => sum + accounts[id].summary.publicationCandidateCount, 0)
    },
    issues: [...issues, ...loaded.flatMap(id => accounts[id].issues)]
  };

  return {
    id: 'blog_automation',
    status,
    reason: status === CONNECTION_STATUS.CONNECTED ? REASON.OK : status === CONNECTION_STATUS.PARTIAL ? REASON.PARTIAL_TABS : REASON.SOURCE_NOT_CONFIGURED,
    collectedAt,
    observedAt: Object.values(modified).filter(Boolean).sort().at(-1) ?? null,
    counts: { accountsLoaded: loaded.length, contentRows: total, published },
    issues,
    boundary,
    inputs: { blogReport },
    detail: { accountLabels }
  };
}

/**
 * 대상 3-b | CRM 교육 블로그 자동화 시트
 *
 * 교육 CRM 은 공통 계약·꼬미 DATA 모듈에 소스 자리가 없습니다(모듈 수정 금지).
 * 그래서 이 계층에서 원본 4탭을 읽어 **개수·상태·제휴사 현황만** 집계하고,
 * automation 건물의 영역 확장(`automation-area.mjs`)으로 넘깁니다.
 * 금액은 집계하지 않습니다(수익은 crm 소스에서만).
 */
export async function readEducation({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  const spreadsheetId = config.sheets.education_crm;
  if (!spreadsheetId) {
    return emptyResult(EDUCATION_SOURCE_ID, collectedAt, REASON.SOURCE_NOT_CONFIGURED);
  }

  const issues = [];
  const boundary = [];
  const tables = {};

  for (const [key, range] of Object.entries(EDUCATION_TAB_RANGES)) {
    try {
      const result = await provider.sheetsGet(spreadsheetId, range);
      const values = Array.isArray(result.values) ? result.values : [];
      tables[key] = [foldHeaderRow(values[0] ?? []), ...values.slice(1)];
      boundary.push({ code: 'B7', tab: EDUCATION_TABS[key], headerFolded: true });
    } catch (error) {
      issues.push({ code: reasonOfError(error), tab: EDUCATION_TABS[key], optional: key !== 'content' });
    }
  }

  let observedAt = null;
  try {
    observedAt = (await provider.fileMeta(spreadsheetId)).modifiedTime;
  } catch {
    observedAt = null;
  }

  const report = buildEducationReport({ tables, config: config.education ?? null, now: clock() });
  report.dataAsOf = observedAt;

  const contentMissing = !Array.isArray(tables.content);
  const headerIssue = report.issues.some(issue => issue.code === REASON.HEADER_MISMATCH);
  const status = contentMissing
    ? CONNECTION_STATUS.ERROR
    : report.tabs.missing.length > 0 || headerIssue
      ? CONNECTION_STATUS.PARTIAL
      : CONNECTION_STATUS.CONNECTED;
  report.status = status;
  report.ok = status === CONNECTION_STATUS.CONNECTED;

  const mergedIssues = [...issues, ...report.issues];
  const firstIssue = mergedIssues[0]?.code ?? null;
  const reason = status === CONNECTION_STATUS.CONNECTED
    ? REASON.OK
    : status === CONNECTION_STATUS.PARTIAL
      ? REASON.PARTIAL_TABS
      : firstIssue ?? REASON.MODULE_REJECTED;

  const published = report.content?.byStage?.published ?? 0;

  return {
    id: EDUCATION_SOURCE_ID,
    status,
    reason,
    collectedAt,
    observedAt,
    counts: {
      contentRows: report.content?.rows ?? null,
      published,
      keywordRows: report.keywords?.rows ?? null,
      imageRows: report.images?.rows ?? null,
      affiliates: report.affiliates.length
    },
    issues: mergedIssues,
    boundary,
    inputs: { educationReport: report },
    detail: { report, tabs: report.tabs }
  };
}

/**
 * 대상 2 | [메인] CRM 대시보드 (+ 판매 실적 원본 두 탭)
 * DATA-04 `normalizeLinks`·`normalizeSales`·`aggregateSales` 그대로 사용.
 */
export async function readCrm({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  const issues = [];
  const dataIssues = [];
  const boundary = [];
  const accounts = {};
  let modifiedTime = null;

  const dashboardId = config.sheets.crm_dashboard;
  if (!dashboardId) {
    return {
      id: 'crm_dashboard',
      status: CONNECTION_STATUS.NOT_CONNECTED,
      reason: REASON.SOURCE_NOT_CONFIGURED,
      collectedAt,
      observedAt: null,
      counts: { accountsLoaded: 0, channelCount: 0 },
      issues: [{ code: REASON.SOURCE_NOT_CONFIGURED }],
      boundary,
      inputs: { crmReport: null }
    };
  }

  // `[메인] CRM 대시보드`는 IMPORTRANGE 파생 뷰입니다(원본: 블로그 시트 `CRM링크`).
  // 그래서 링크 원장은 계정별 시트에서 읽고, 대시보드는 '최신 시각'만 씁니다(B6).
  boundary.push({ code: 'B6', dashboard: 'derived_view', source: 'blog_sheet_crm_links' });
  let linkRows = null;
  let channelCount = 0;
  const seenProducts = new Set();

  for (const accountId of ACCOUNTS) {
    const sheetKey = accountId === 'beauty' ? 'beauty_blog' : 'living_blog';
    const spreadsheetId = config.sheets[sheetKey];
    const tabName = accountId === 'beauty' ? 'CRM 판매 실적_뷰티' : 'CRM 판매 실적_리빙';
    const range = accountId === 'beauty' ? "'CRM 판매 실적_뷰티'!A1:M1200" : "'CRM 판매 실적_리빙'!A1:M900";
    if (!spreadsheetId) {
      issues.push({ code: REASON.SOURCE_NOT_CONFIGURED, accountId, tab: tabName });
      continue;
    }
    try {
      const links = await provider.sheetsGet(spreadsheetId, "'CRM링크'!A1:N600");
      const foldedLinks = [foldHeaderRow(links.values[0]), ...links.values.slice(1)];
      linkRows = foldedLinks;
      boundary.push({ code: 'B1', accountId, tab: 'CRM링크', headerFolded: true });
      const normalized = normalizeLinks(accountId, foldedLinks);
      for (const product of normalized.products) {
        if (!product.active) continue;
        seenProducts.add(`${accountId}|${product.productName}|${product.category ?? ''}`);
      }
      channelCount = seenProducts.size;
      accounts[accountId] = { links: normalized, sales: null, totals: null };
    } catch (error) {
      issues.push({ code: reasonOfError(error), accountId, tab: 'CRM링크' });
    }

    try {
      const sales = await provider.sheetsGet(spreadsheetId, range);
      const rows = sales.values.map(row => (Array.isArray(row) ? row : []));
      // B3: 실적 유형(L열, index 11)까지 읽혔는지 확인합니다.
      const headerRow = accountId === 'beauty' ? rows[1] : rows[2];
      const hasType = Array.isArray(headerRow) && String(headerRow[11] ?? '').includes('실적');
      if (!hasType) {
        issues.push({ code: REASON.HEADER_MISMATCH, accountId, tab: tabName, column: '실적 유형', optional: true });
      }
      const result = normalizeSales(accountId, rows);
      const totals = aggregateSales(result.transactions);
      const previous = accounts[accountId];
      accounts[accountId] = {
        links: previous?.links ?? { products: [], issues: [] },
        sales: { transactions: result.transactions.length, issues: result.issues },
        totals
      };
      for (const item of result.issues) {
        dataIssues.push({ ...item, accountId, tab: tabName, optional: true });
      }
    } catch (error) {
      issues.push({ code: reasonOfError(error), accountId, tab: tabName });
    }
  }

  try {
    modifiedTime = (await provider.fileMeta(dashboardId)).modifiedTime;
  } catch {
    modifiedTime = null;
  }

  // 제휴 성과(월별) — 실제 제휴 수익이 기록되는 곳입니다. 없으면 education 정산 대조가
  // 수익현황 기록만 보게 되므로, 읽힐 때만 대조 후보로 넘깁니다(실패는 dataIssues 에만).
  let affiliatePerformance = null;
  try {
    const performance = await provider.sheetsGet(dashboardId, "'CRM_제휴성과'!A6:P200");
    affiliatePerformance = parseAffiliatePerformance(performance.values);
  } catch (error) {
    dataIssues.push({ code: reasonOfError(error), tab: 'CRM_제휴성과', optional: true });
  }

  const loaded = Object.keys(accounts);
  const activeProducts = channelCount;
  const directQuantity = loaded.reduce((sum, id) => sum + (accounts[id].totals?.direct?.netQuantity ?? 0), 0);

  const crmReport = loaded.length === 0 ? null : {
    schemaVersion: '0.1.0',
    sourceId: 'crm_dashboard',
    accounts,
    channelCount: activeProducts,
    totals: {
      direct: loaded.reduce((acc, id) => ({
        netQuantity: acc.netQuantity + (accounts[id].totals.direct.netQuantity ?? 0),
        netSalesAmount: acc.netSalesAmount + (accounts[id].totals.direct.netSalesAmount ?? 0),
        netEstimatedReward: acc.netEstimatedReward + (accounts[id].totals.direct.netEstimatedReward ?? 0)
      }), { netQuantity: 0, netSalesAmount: 0, netEstimatedReward: 0 }),
      directQuantity
    },
    issues: [...issues, ...dataIssues]
  };

  const status = !linkRows
    ? CONNECTION_STATUS.ERROR
    : loaded.filter(id => accounts[id].sales).length === ACCOUNTS.length && issues.length === 0
      ? CONNECTION_STATUS.CONNECTED
      : CONNECTION_STATUS.PARTIAL;

  return {
    id: 'crm_dashboard',
    status,
    reason: status === CONNECTION_STATUS.CONNECTED ? REASON.OK : status === CONNECTION_STATUS.ERROR ? REASON.HEADER_MISMATCH : REASON.PARTIAL_TABS,
    collectedAt,
    observedAt: modifiedTime,
    counts: { accountsLoaded: loaded.length, activeProducts, directQuantity },
    issues,
    dataIssues,
    boundary,
    inputs: { crmReport },
    detail: { affiliatePerformance }
  };
}

/**
 * 대상 4 | 전체 수익현황
 * DATA-05 `buildRevenueReport` 입력(2027 원장 + 2026 기록)을 만들어 그대로 넘깁니다.
 */
export async function readRevenue({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  const spreadsheetId = config.sheets.mandalart;
  if (!spreadsheetId) {
    return emptyResult('revenue_overview', collectedAt, REASON.SOURCE_NOT_CONFIGURED);
  }
  const issues = [];
  const boundary = [];
  let ledgerRows = null;
  let legacyRows = null;

  try {
    const ledger = await provider.sheetsGet(spreadsheetId, "'2027 전체 수익현황'!A1:G700");
    ledgerRows = ledger.values.map(row => (Array.isArray(row) ? row : []));
  } catch (error) {
    issues.push({ code: reasonOfError(error), tab: '2027 전체 수익현황' });
  }

  // 2026 기록 탭은 이름이 바뀌었습니다(2026-12-02 실측: `전체 수익현황` → `2026 수익현황`).
  // 이름 하나에 고정하지 않고 별칭 순서대로 시도하며, 어느 이름을 읽었는지만 남깁니다(B8).
  const legacyTabs = ['전체 수익현황', '2026 수익현황'];
  let legacyTabUsed = null;
  let lastLegacyError = null;
  for (const tab of legacyTabs) {
    try {
      const legacy = await provider.sheetsGet(spreadsheetId, `'${tab}'!A1:O38`);
      legacyRows = legacy.values.map(row => (Array.isArray(row) ? row : []));
      legacyTabUsed = tab;
      break;
    } catch (error) {
      lastLegacyError = error;
    }
  }
  if (legacyTabUsed && legacyTabUsed !== legacyTabs[0]) {
    boundary.push({ code: 'B8', legacyTab: legacyTabUsed, renamedFrom: legacyTabs[0] });
  }
  if (legacyRows === null) {
    issues.push({ code: reasonOfError(lastLegacyError ?? new Error()), tab: legacyTabs.join('|'), optional: true });
  }

  let revenueReport = null;
  try {
    revenueReport = buildRevenueReport({ ledgerRows, legacyRows, now: clock() });
  } catch (error) {
    issues.push({ code: reasonOfError(error), stage: 'buildRevenueReport' });
  }

  let observedAt = null;
  try {
    observedAt = (await provider.fileMeta(spreadsheetId)).modifiedTime;
  } catch {
    observedAt = null;
  }

  const ledgerState = revenueReport?.ledger
    ? { coverage: revenueReport.ledger.coverage, records: revenueReport.ledger.records.length, issues: revenueReport.ledger.issues.length }
    : null;
  const legacyState = revenueReport?.legacy
    ? { coverage: revenueReport.legacy.coverage, records: revenueReport.legacy.records.length, issues: revenueReport.legacy.issues.length }
    : null;

  const status = revenueReport === null
    ? CONNECTION_STATUS.ERROR
    : ledgerState && legacyState
      ? CONNECTION_STATUS.CONNECTED
      : CONNECTION_STATUS.PARTIAL;

  return {
    id: 'revenue_overview',
    status,
    reason: status === CONNECTION_STATUS.CONNECTED ? REASON.OK : status === CONNECTION_STATUS.ERROR ? REASON.MODULE_REJECTED : REASON.PARTIAL_TABS,
    collectedAt,
    observedAt,
    counts: { ledgerRecords: ledgerState?.records ?? null, legacyRecords: legacyState?.records ?? null, monthlyRows: revenueReport?.monthly?.length ?? null },
    issues,
    boundary,
    inputs: { revenueInput: ledgerRows === null && legacyRows === null ? null : { ledgerRows, legacyRows } },
    detail: {
      ledgerCoverage: ledgerState?.coverage ?? null,
      legacyCoverage: legacyState?.coverage ?? null,
      ledgerPeriods: Array.isArray(revenueReport?.monthly) ? revenueReport.monthly.map(row => row.period) : []
    }
  };
}

/** 대상 5 | 2027 만다라트 — 구조(8영역×8)만 검증하고, 계약 필드가 없으면 넘기지 않습니다. */
export async function readMandalart({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  const spreadsheetId = config.sheets.mandalart;
  if (!spreadsheetId) return emptyResult('mandalart_2027', collectedAt, REASON.SOURCE_NOT_CONFIGURED);
  let observedAt = null;
  let values;
  try {
    values = (await provider.sheetsGet(spreadsheetId, "'2027 만다라트'!A1:O14")).values;
  } catch (error) {
    return errorResult('mandalart_2027', collectedAt, reasonOfError(error));
  }
  try {
    observedAt = (await provider.fileMeta(spreadsheetId)).modifiedTime;
  } catch {
    observedAt = null;
  }

  const analysis = analyzeMandalartGrid(values);
  const summary = analyzeAreaSummary(values);
  const issues = [];
  if (!analysis.areasComplete) issues.push({ code: REASON.CONTRACT_FIELDS_MISSING, field: 'areas', expected: 8, found: analysis.areas.length });
  if (analysis.emptySlots > 0) issues.push({ code: 'EMPTY_SLOTS_KEPT_EMPTY', field: 'goals', emptySlots: analysis.emptySlots });
  issues.push({
    code: REASON.CONTRACT_FIELDS_MISSING,
    field: 'goal_contract',
    missing: ['target', 'unit', 'acceptance', 'formula', 'bucket_ids', 'due', 'owner']
  });

  return {
    id: 'mandalart_2027',
    status: CONNECTION_STATUS.PARTIAL,
    reason: REASON.CONTRACT_FIELDS_MISSING,
    collectedAt,
    observedAt,
    counts: {
      areas: analysis.areas.length,
      goalItems: analysis.goalItems,
      emptySlots: analysis.emptySlots,
      coreMarked: analysis.coreMarked,
      secondaryMarked: analysis.areas.reduce((sum, area) => sum + (area.secondary ?? 0), 0),
      summaryRows: summary.filled
    },
    issues,
    boundary: [],
    inputs: { dataset: null },
    detail: {
      center: analysis.center,
      areaTitles: analysis.areas.map(area => area.title),
      grid: analysis,
      summary,
      contractReady: false
    }
  };
}

/** 대상 6 | 실행 로드맵·KPI 관리 — 표는 읽히지만 DATA-07 계획 계약과 다릅니다. */
export async function readKpi({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  const spreadsheetId = config.sheets.mandalart;
  if (!spreadsheetId) return emptyResult('roadmap_kpi', collectedAt, REASON.SOURCE_NOT_CONFIGURED);
  const issues = [];
  let roadmap = null;
  let kpi = null;
  let roadmapRows = null;
  try {
    const values = (await provider.sheetsGet(spreadsheetId, "'2027 실행 로드맵'!A1:J120")).values;
    roadmapRows = values.map(row => (Array.isArray(row) ? row : []));
    roadmap = analyzeRoadmap(values);
  } catch (error) {
    issues.push({ code: reasonOfError(error), tab: '2027 실행 로드맵' });
  }
  try {
    const values = (await provider.sheetsGet(spreadsheetId, "'2027 KPI 관리'!A1:L40")).values;
    kpi = analyzeKpiDefinitions(values);
  } catch (error) {
    issues.push({ code: reasonOfError(error), tab: '2027 KPI 관리', optional: true });
  }
  let observedAt = null;
  try {
    observedAt = (await provider.fileMeta(spreadsheetId)).modifiedTime;
  } catch {
    observedAt = null;
  }
  issues.push({ code: REASON.CONTRACT_FIELDS_MISSING, field: 'plan_contract', missing: ['goal_id', 'period_type', 'plan_id'] });

  return {
    id: 'roadmap_kpi',
    status: roadmap ? CONNECTION_STATUS.PARTIAL : CONNECTION_STATUS.ERROR,
    reason: roadmap ? REASON.CONTRACT_FIELDS_MISSING : reasonOfError(issues[0] ?? new Error()),
    collectedAt,
    observedAt,
    counts: { roadmapRows: roadmap?.rows ?? null, kpiDefinitions: kpi?.definitions ?? null },
    issues,
    boundary: [],
    inputs: {},
    detail: {
      roadmapStatuses: roadmap?.statuses ?? null,
      kpiTypes: kpi?.types ?? null,
      kpiNumbers: kpi?.numbers ?? [],
      roadmapTable: roadmapRows
    }
  };
}

/** 대상 8 | 주식 보유현황·수익률 — investment-center 파서 그대로. */
export async function readInvestment({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  const spreadsheetId = config.sheets.mandalart;
  if (!spreadsheetId) return emptyResult('investment_holdings', collectedAt, REASON.SOURCE_NOT_CONFIGURED);
  let values;
  try {
    values = (await provider.sheetsGet(spreadsheetId, "'주식수익률'!A1:AC200")).values;
  } catch (error) {
    return errorResult('investment_holdings', collectedAt, reasonOfError(error));
  }
  let observedAt = null;
  try {
    observedAt = (await provider.fileMeta(spreadsheetId)).modifiedTime;
  } catch {
    observedAt = null;
  }
  const parsed = parseSheet(values, { readAt: collectedAt });
  const holdings = Array.isArray(parsed.holdings) ? parsed.holdings : [];
  const status = holdings.length === 0 ? CONNECTION_STATUS.NOT_CONNECTED : CONNECTION_STATUS.CONNECTED;
  return {
    id: 'investment_holdings',
    status,
    reason: status === CONNECTION_STATUS.CONNECTED ? REASON.OK : REASON.MODULE_REJECTED,
    collectedAt,
    observedAt,
    counts: { holdingBlocks: parsed.blocks?.length ?? 0, holdings: holdings.length },
    // 종목명 같은 값은 남기지 않고 사유 코드·행 번호만 남깁니다.
    issues: (parsed.issues ?? []).slice(0, 20).map(item => ({ code: item.code ?? 'SHEET_ISSUE', row: item.row ?? null })),
    boundary: [],
    inputs: { investmentSheet: parsed },
    detail: {
      // 값이 아니라 구조만 남깁니다.
      hasTotals: Boolean(parsed.holdings?.length),
      realizedRows: Array.isArray(parsed.realized) ? parsed.realized.length : null,
      contractNote: 'village-bridge 의 investment 소스는 not_connected 고정 — 계약 확장 전에는 화면에 붙이지 않습니다.'
    }
  };
}

/** 대상 1 | 구글 캘린더 — 일정 개수·바쁜 날만 남깁니다. */
export async function readCalendar({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  if (!config.calendar.enabled) return emptyResult('google_calendar', collectedAt, REASON.SOURCE_NOT_CONFIGURED);
  const days = config.calendar.days;
  const from = new Date(clock());
  const to = new Date(clock() + days * 86400000);
  let events;
  try {
    const result = await provider.calendarEvents(config.calendar.calendarId, {
      from: from.toISOString(),
      to: to.toISOString()
    });
    events = result.events;
  } catch (error) {
    return errorResult('google_calendar', collectedAt, reasonOfError(error));
  }
  const normalized = events
    .map(event => {
      const start = event?.start?.dateTime ?? event?.start?.date ?? null;
      const end = event?.end?.dateTime ?? event?.end?.date ?? null;
      const allDay = Boolean(event?.start?.date && !event?.start?.dateTime);
      const minutes = start && end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60000)) : null;
      return { id: event?.id ?? null, start, end, allDay, minutes, hasSummary: Boolean(event?.summary) };
    })
    .filter(event => event.start);

  const dayKeys = [...new Set(normalized.map(event => String(event.start).slice(0, 10)))].sort();
  const timedMinutes = normalized.reduce((sum, event) => sum + (event.allDay ? 0 : event.minutes ?? 0), 0);

  return {
    id: 'google_calendar',
    status: CONNECTION_STATUS.CONNECTED,
    reason: REASON.OK,
    collectedAt,
    observedAt: collectedAt,
    counts: { events: normalized.length, daysWithEvents: dayKeys.length, timedMinutes, allDayEvents: normalized.filter(e => e.allDay).length },
    issues: [],
    boundary: [],
    inputs: {},
    detail: {
      windowDays: days,
      nextEventDay: dayKeys[0] ?? null,
      busiestDay: dayKeys
        .map(day => ({ day, count: normalized.filter(event => String(event.start).startsWith(day)).length }))
        .sort((a, b) => b.count - a.count)[0] ?? null
    }
  };
}

/** 대상 7 | AI Learning Hub — 정적 허브만 확인합니다. 학습 세션 원천은 없습니다. */
export async function readLearning({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  const hub = config.learning.hubPage;
  if (!hub) return emptyResult('learning_hub', collectedAt, REASON.SOURCE_NOT_CONFIGURED);
  const issues = [];
  let hubState = null;
  try {
    if (hub.includes('/') && !hub.startsWith('http') && !/[0-9a-f]{32}/.test(hub)) {
      const result = await provider.githubRepo(hub);
      hubState = { provider: 'github', visibility: result.repo?.visibility ?? null, pushedAt: result.repo?.pushedAt ?? null };
    } else {
      const result = await provider.notionPage(hub);
      hubState = { provider: 'notion', hasPage: Boolean(result.page) };
    }
  } catch (error) {
    issues.push({ code: reasonOfError(error), hub });
  }
  issues.push({ code: REASON.PRIVATE_TRANSPORT_PENDING, field: 'learning_sessions', note: '학습 세션·독서 기록 원천이 아직 없습니다.' });
  return {
    id: 'learning_hub',
    status: hubState ? CONNECTION_STATUS.PARTIAL : CONNECTION_STATUS.ERROR,
    reason: hubState ? REASON.PRIVATE_TRANSPORT_PENDING : reasonOfError(issues[0] ?? new Error()),
    collectedAt,
    observedAt: hubState?.pushedAt ?? null,
    counts: { hubChecked: hubState ? 1 : 0, sessions: null, books: null },
    issues,
    boundary: [],
    inputs: {},
    detail: { hub: hubState }
  };
}

/** 대상 9 | 업무 원본 링크 — 읽기 가능 여부만 확인합니다(공유 설정은 바꾸지 않습니다). */
export async function readResources({ provider, config, clock = Date.now() }) {
  const collectedAt = nowIso(clock);
  const list = config.resources ?? [];
  if (list.length === 0) return emptyResult('work_resources', collectedAt, REASON.SOURCE_NOT_CONFIGURED);
  const results = [];
  for (const item of list) {
    let state = 'unavailable';
    let code = null;
    try {
      if (item.provider === 'notion') {
        await provider.notionPage(item.ref);
      } else if (item.provider === 'github') {
        await provider.githubRepo(item.ref);
      } else {
        await provider.fileMeta(item.ref);
      }
      state = 'readable';
    } catch (error) {
      code = reasonOfError(error);
    }
    results.push({ label: item.label, provider: item.provider, scope: item.scope, state, code });
  }
  const readable = results.filter(item => item.state === 'readable').length;
  return {
    id: 'work_resources',
    status: readable === 0 ? CONNECTION_STATUS.ERROR : readable === results.length ? CONNECTION_STATUS.CONNECTED : CONNECTION_STATUS.PARTIAL,
    reason: readable === results.length ? REASON.OK : REASON.PARTIAL_TABS,
    collectedAt,
    observedAt: collectedAt,
    counts: { checked: results.length, readable },
    issues: results.filter(item => item.code).map(item => ({ code: item.code, provider: item.provider })),
    boundary: [],
    inputs: {},
    detail: { results, policy: 'shareable:false 유지 · 공유 설정 변경 없음' }
  };
}

function errorResult(id, collectedAt, reason) {
  return {
    id,
    status: CONNECTION_STATUS.ERROR,
    reason,
    collectedAt,
    observedAt: null,
    counts: {},
    issues: [{ code: reason }],
    boundary: [],
    inputs: {},
    detail: {}
  };
}

function emptyResult(id, collectedAt, reason) {
  return {
    id,
    status: CONNECTION_STATUS.NOT_CONNECTED,
    reason,
    collectedAt,
    observedAt: null,
    counts: {},
    issues: [],
    boundary: [],
    inputs: {},
    detail: {}
  };
}

export { LEDGER_HEADERS, reasonOfError };
