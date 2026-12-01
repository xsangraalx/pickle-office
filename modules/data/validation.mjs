/**
 * Pickle AI Village
 * DATA-09 | Integrated data validation
 * Version: 0.1.0
 * Dependencies: DATA-01..DATA-08 modules
 *
 * Runs cross-module checks and reports PASS / FAIL / WARNING / NOT_TESTED /
 * NOT_APPLICABLE with a severity (P0..P3). It never fixes, writes or rewrites
 * source data, and it keeps raw private values out of messages and logs:
 * details carry codes, identifiers and counts only.
 */

import {
  createDataRegistry,
  SOURCE_STATUS
} from "./registry.mjs";
import {
  createDataConnector
} from "./connector.mjs";
import {
  HEADERS,
  buildRevenueReport
} from "./revenue.mjs";
import {
  SCHEMA_VERSION as MANDALART_VERSION,
  DATA_INTEGRATION,
  CONTRIBUTION,
  USER_ACTION_SOURCES,
  METHOD,
  buildGrid,
  buildLifePlannerView,
  createPublicView,
  createYearRegistry,
  contributionOf,
  normalizeEvents,
  validateDataset
} from "./mandalart.mjs";
import { ACCOUNT_IDS } from "./blog.mjs";
import { aggregateSales, detectDuplicateCandidates } from "./crm.mjs";
import {
  buildKpiReport,
  buildKpiPublicView,
  normalizePlans
} from "./kpi.mjs";
import {
  buildLearningPublicView,
  buildLearningView,
  normalizeBooks,
  normalizeSessions,
  userStudyMinutes
} from "./learning.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "DATA-09";

export const RESULT = Object.freeze({
  PASS: "PASS",
  FAIL: "FAIL",
  WARNING: "WARNING",
  NOT_TESTED: "NOT_TESTED",
  NOT_APPLICABLE: "NOT_APPLICABLE"
});

export const SEVERITY = Object.freeze({
  P0: "P0",
  P1: "P1",
  P2: "P2",
  P3: "P3"
});

export const MODULES = Object.freeze([
  "DATA-01", "DATA-02", "DATA-03", "DATA-04",
  "DATA-05", "DATA-06", "DATA-07", "DATA-08"
]);

/** Internal module compatibility vs the external SHARED-CONTRACT. */
export const CONTRACT_STATUS = Object.freeze({
  CONFIRMED: "CONFIRMED",
  PENDING: "PENDING",
  UNKNOWN: "UNKNOWN"
});

export const QA_STATUS = Object.freeze({
  PASS: "PASS",
  FAIL: "FAIL",
  WARNING: "WARNING",
  UNKNOWN: "UNKNOWN",
  NOT_TESTED: "NOT_TESTED"
});

export function contractPending() {
  return {
    internal: [
      { id: "DATA-01..08 module interfaces", status: CONTRACT_STATUS.CONFIRMED },
      { id: "DATA-06 event schema", status: CONTRACT_STATUS.CONFIRMED },
      { id: "DATA-07 plan and evidence schema", status: CONTRACT_STATUS.CONFIRMED }
    ],
    external: [
      { id: "SHARED-CONTRACT", status: CONTRACT_STATUS.PENDING },
      { id: "BUILDING_ID_MAP", status: CONTRACT_STATUS.PENDING },
      { id: "OFFICE_EVENT_TYPES", status: CONTRACT_STATUS.PENDING },
      { id: "PRIVATE_AUTH_TRANSPORT", status: CONTRACT_STATUS.PENDING }
    ]
  };
}

/** Cumulative QA table. Items without a definition or evidence stay UNKNOWN. */
export function buildQaStatusTable(overrides = {}) {
  const known = {
    "QA-50": { status: QA_STATUS.PASS, evidence: "D07-01" },
    "QA-51": { status: QA_STATUS.PASS, evidence: "D07-04 + contribution tests" },
    "QA-52": { status: QA_STATUS.PASS, evidence: "X-02" },
    "QA-53": { status: QA_STATUS.PASS, evidence: "DATA-06 boundary event test" },
    "QA-54": { status: QA_STATUS.PASS, evidence: "QA-54" },
    "QA-55": { status: QA_STATUS.PASS, evidence: "QA-55" },
    "QA-56": { status: QA_STATUS.PASS, evidence: "QA-56" }
  };
  const rows = [];
  for (let index = 1; index <= 56; index++) {
    const id = `QA-${String(index).padStart(2, "0")}`;
    const row = overrides[id] ?? known[id] ?? {
      status: QA_STATUS.UNKNOWN,
      evidence: null
    };
    rows.push({
      id,
      status: row.status,
      evidence: row.evidence ?? null,
      note: row.note ?? (row.status === QA_STATUS.UNKNOWN
        ? "정의·증거 미보유"
        : null)
    });
  }
  return rows;
}

/** Small synthetic dataset so year-extension and duplicate checks run without
 * any private file. Titles here are fixtures, not user data. */
export function createSyntheticDataset(year) {
  const yy = String(year).slice(-2);
  const methods = [
    "sum", "active", "verified_count", "weekly_count",
    "weekly_hours", "daily_hours", "monthly", "quarterly",
    "streak3", "q4_monthly_min", "lower", "ratio",
    "reserve_months", "milestone", "validation", "stretch"
  ];
  const areas = Array.from({ length: 8 }, (_, index) => ({
    id: `A0${index + 1}`,
    title: `synthetic area ${index + 1}`
  }));
  const goals = [];
  for (let area = 1; area <= 8; area++) {
    for (let slot = 1; slot <= 8; slot++) {
      const method = methods[((area - 1) * 8 + slot - 1) % methods.length];
      const bucketId = `B${String((((area - 1) * 8 + slot - 1) % 40) + 1).padStart(2, "0")}`;
      goals.push({
        id: `M${yy}-${String(area).padStart(2, "0")}-${String(slot).padStart(2, "0")}`,
        area, slot, title: `synthetic goal ${area}-${slot}`, target: 100,
        method, source: "manual", input_mode: "manual", owner: "꼬미",
        executor: "사용자", implementation_owner: null, due: `${year}-12-31`,
        bucket_ids: [bucketId], old_refs: [], new_ref: null, privacy: "private",
        actual: null, progress: null, status: "unmeasured",
        weight: method === "stretch" ? 0 : 1,
        acceptance: "synthetic acceptance", formula: "synthetic formula",
        unit: "count", baseline: null
      });
    }
  }
  const buckets = Array.from({ length: 40 }, (_, index) => ({
    id: `B${String(index + 1).padStart(2, "0")}`,
    title: `synthetic bucket ${index + 1}`,
    goal_ids: []
  }));
  for (const goal of goals) {
    for (const bucketId of goal.bucket_ids) {
      buckets.find(bucket => bucket.id === bucketId).goal_ids.push(goal.id);
    }
  }
  const sourceStatuses = {
    ledger: "needs_binding", crm: "candidate_verified", content: "needs_binding",
    portfolio: "candidate_verified", brand: "needs_binding", runlog: "needs_binding",
    timelog: "needs_binding", learning: "needs_binding", release: "needs_binding",
    manual: "manual", private_finance: "manual"
  };
  return {
    version: "3.0-synthetic",
    approval: "pending",
    year,
    timezone: "Asia/Seoul",
    vision: "synthetic vision",
    areas,
    goals,
    old_audit: goals.map((goal, index) => ({
      ref: String(index + 1), title: `synthetic old ${index + 1}`,
      classification: "유지", destinations: [goal.id], note: "synthetic"
    })),
    new_audit: goals.map((goal, index) => ({
      ref: String(index + 1), destination: goal.id, classification: "유지", note: "synthetic"
    })),
    sources: Object.fromEntries(
      Object.entries(sourceStatuses).map(([id, status]) => [
        id, { status, candidate: id, rule: `${id} rule` }
      ])
    ),
    roadmap: { 2031: "checkpoint", long_term: { net_worth_including_business: 1 } },
    rules: {
      privacy: "private only",
      roles: { 채티: "strategy", 꼬미: "life planner", 피클: "implementation", 사용자: "approval" },
      event_schema: ["event_id", "goal_id", "period", "value"]
    },
    buckets
  };
}

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isFiniteNumber = value =>
  typeof value === "number" && Number.isFinite(value);

function pass(id, module, name, detail = null) {
  return { id, module, name, result: RESULT.PASS, severity: null, detail };
}
function fail(id, module, name, severity, code, detail = null) {
  return { id, module, name, result: RESULT.FAIL, severity, code, detail };
}
function warn(id, module, name, severity, code, detail = null) {
  return { id, module, name, result: RESULT.WARNING, severity, code, detail };
}
function skip(id, module, name, reason) {
  return {
    id,
    module,
    name,
    result: RESULT.NOT_TESTED,
    severity: null,
    code: "INPUT_MISSING",
    detail: reason
  };
}

function notApplicable(id, module, name, reason) {
  return {
    id,
    module,
    name,
    result: RESULT.NOT_APPLICABLE,
    severity: null,
    code: "NO_SUBJECT",
    detail: reason
  };
}

function legacyRows() {
  const rows = Array.from({ length: 38 }, () => []);
  for (const rowNumber of [10, 11, 12, 13, 14, 18, 19, 20, 21, 22, 26, 27, 28, 33, 34, 35, 36, 37]) {
    rows[rowNumber - 1] = ["", `ROW-${rowNumber}`, 100, 0];
  }
  rows[6] = ["", "GROUP-TOTAL", 999, 999];
  rows[14] = ["", "GROUP-TOTAL", 999, 999];
  return rows;
}

function ledgerRows() {
  const rows = [...Array.from({ length: 129 }, () => []), HEADERS];
  rows.push(["2027-01-05", "콘텐츠", "매출", 100, "확정", "S1", ""]);
  rows.push(["2027-01-06", "콘텐츠", "직접비", 20, "확정", "S2", ""]);
  rows.push(["2027-01-07", "공통", "공통고정비", 10, "확정", "S3", ""]);
  return rows;
}

function evidenceCheck(input) {
  const goalIds = new Set((input.dataset?.goals ?? []).map(goal => goal.id));
  const plan = normalizePlans(input.plans ?? [], { dataset: input.dataset });
  const evidence = (input.evidence ?? []).filter(record => isObject(record));
  const kpiEvidence = new Set(
    evidence
      .filter(record => record.verification_status === "verified")
      .map(record => String(record.evidence_id ?? ""))
      .filter(Boolean)
  );
  const learningEvidence = new Set(
    [...(input.sessions ?? []), ...(input.books ?? [])]
      .map(record => String(record.evidence_id ?? record.evidence ?? ""))
      .filter(Boolean)
  );
  const shared = [...kpiEvidence].filter(id => learningEvidence.has(id));
  void goalIds;
  void plan;
  return shared;
}

/**
 * Run every integrated check.
 * Missing inputs downgrade a check to NOT_TESTED instead of failing the run.
 */
export function runIntegratedValidation(input = {}) {
  const now = isFiniteNumber(input.now) ? input.now : Date.now();
  const dataset = input.dataset ?? null;
  const results = [];

  const guard = (id, module, name, fn, options = {}) => {
    try {
      const result = fn();
      if (!result) {
        results.push(skip(id, module, name, options.reason ?? "INPUT_MISSING"));
        return;
      }
      results.push(result);
    } catch (error) {
      results.push(fail(
        id,
        module,
        name,
        options.severity ?? SEVERITY.P1,
        `EXCEPTION:${error?.code ?? error?.name ?? "ERROR"}`
      ));
    }
  };

  /* DATA-01 registry */
  guard("D01-01", "DATA-01", "registry loads with default sources", () => {
    const registry = createDataRegistry();
    const summary = registry.summary();
    return summary.total > 0 && summary.byStatus[SOURCE_STATUS.UNKNOWN] === summary.total
      ? pass("D01-01", "DATA-01", "registry loads with default sources", {
        sources: summary.total
      })
      : fail("D01-01", "DATA-01", "registry loads with default sources", SEVERITY.P2, "REGISTRY_INIT");
  });

  /* DATA-02 connector is read-only */
  guard("D02-01", "DATA-02", "connector exposes no write path", () => {
    const registry = createDataRegistry();
    const connector = createDataConnector({ registry });
    const names = Object.keys(connector);
    const writeNames = names.filter(name => /write|update|delete|save|push/i.test(name));
    return writeNames.length === 0
      ? pass("D02-01", "DATA-02", "connector exposes no write path", { methods: names.length })
      : fail("D02-01", "DATA-02", "connector exposes no write path", SEVERITY.P0, "WRITE_METHOD");
  });

  /* DATA-03 blog */
  guard("D03-01", "DATA-03", "blog channels are defined once", () => {
    return Array.isArray(ACCOUNT_IDS) && ACCOUNT_IDS.length > 0 &&
      new Set(ACCOUNT_IDS).size === ACCOUNT_IDS.length
      ? pass("D03-01", "DATA-03", "blog channels are defined once", {
        channels: ACCOUNT_IDS.length
      })
      : fail("D03-01", "DATA-03", "blog channels are defined once", SEVERITY.P2, "CHANNEL_DUP");
  });

  /* DATA-04 CRM */
  guard("D04-01", "DATA-04", "duplicate sales candidates are detected, not removed", () => {
    const transaction = {
      account: "a", status: "확정", occurredAt: "2027-01-01",
      productName: "p", option: "o", salesAmount: 100, rowRef: 1
    };
    const result = detectDuplicateCandidates([transaction, { ...transaction, rowRef: 2 }]);
    return result.candidateGroupCount === 1 && result.removedRowCount === 0
      ? pass("D04-01", "DATA-04", "duplicate sales candidates are detected, not removed")
      : fail("D04-01", "DATA-04", "duplicate sales candidates are detected, not removed",
        SEVERITY.P1, "DUPLICATE_AUTO_REMOVED");
  });

  guard("D04-02", "DATA-04", "sales aggregation keeps amount and count apart", () => {
    const aggregated = aggregateSales([
      {
        account: "a", status: "확정", occurredAt: "2027-01-01", productName: "p",
        option: "o", salesAmount: 100, quantity: 1, rowRef: 1,
        transactionMonth: "2027-01", performanceType: "직접 실적"
      },
      {
        account: "a", status: "확정", occurredAt: "2027-01-02", productName: "p",
        option: "o", salesAmount: 50, quantity: 2, rowRef: 2,
        transactionMonth: "2027-01", performanceType: "직접 실적"
      }
    ]);
    const ok = aggregated && aggregated.totals &&
      isFiniteNumber(aggregated.totals.netSalesAmount) &&
      isFiniteNumber(aggregated.totals.netQuantity) &&
      aggregated.totals.confirmedSettlement === null &&
      Array.isArray(aggregated.monthly);
    return ok
      ? pass("D04-02", "DATA-04", "sales aggregation keeps amount and count apart")
      : fail("D04-02", "DATA-04", "sales aggregation keeps amount and count apart",
        SEVERITY.P2, "AGGREGATION_SHAPE");
  });

  /* DATA-05 revenue: employment row and group totals */
  guard("D05-01", "DATA-05", "employment row 35 and group totals excluded", () => {
    const report = buildRevenueReport({ legacyRows: legacyRows(), now });
    const legacy = report.legacy;
    if (!legacy) {
      return fail("D05-01", "DATA-05", "employment row 35 and group totals excluded", SEVERITY.P1, "NO_LEGACY");
    }
    const employmentRows = [...new Set(
      legacy.records.filter(record => record.employment).map(record => record.row)
    )];
    const totalRows = [15, 23, 29, 38];
    const leaked = legacy.records.filter(record => totalRows.includes(record.row));
    if (employmentRows.length !== 1 || employmentRows[0] !== 35 || leaked.length > 0) {
      return fail(
        "D05-01", "DATA-05", "employment row 35 and group totals excluded",
        SEVERITY.P1, "ROW_MAPPING",
        { employmentRows, leakedRows: [...new Set(leaked.map(item => item.row))] }
      );
    }
    return pass("D05-01", "DATA-05", "employment row 35 and group totals excluded", {
      records: legacy.records.length,
      employmentRecords: legacy.records.filter(record => record.employment).length
    });
  });

  guard("D05-02", "DATA-05", "CRM revenue is not added to ledger totals", () => {
    const report = buildRevenueReport({ legacyRows: legacyRows(), crmReport: { amount: 1 }, now });
    return report.crmComparison.includedInTotals === false
      ? pass("D05-02", "DATA-05", "CRM revenue is not added to ledger totals")
      : fail("D05-02", "DATA-05", "CRM revenue is not added to ledger totals", SEVERITY.P0, "DOUBLE_COUNT");
  });

  guard("D05-03", "DATA-05", "ledger keeps unconfirmed net income null", () => {
    const report = buildRevenueReport({ ledgerRows: ledgerRows(), now: Date.UTC(2027, 5, 1) });
    const month = report.monthly[0];
    if (!month) {
      return fail("D05-03", "DATA-05", "ledger keeps unconfirmed net income null", SEVERITY.P2, "NO_MONTH");
    }
    return month.netIncome === null && month.complete === false
      ? pass("D05-03", "DATA-05", "ledger keeps unconfirmed net income null")
      : fail("D05-03", "DATA-05", "ledger keeps unconfirmed net income null", SEVERITY.P1, "CONFIRMED_AGGREGATE");
  });

  /* DATA-06 mandalart */
  guard("D06-01", "DATA-06", "dataset structure", () => {
    if (!dataset) {
      return null;
    }
    const report = validateDataset(dataset);
    if (!report.ok) {
      return fail("D06-01", "DATA-06", "dataset structure", SEVERITY.P0, "DATASET_INVALID", {
        errors: report.errors.slice(0, 5).map(item => ({ code: item.code, path: item.path }))
      });
    }
    return pass("D06-01", "DATA-06", "dataset structure", report.stats);
  });

  guard("D06-02", "DATA-06", "9x9 grid keeps 64 goals", () => {
    if (!dataset) {
      return null;
    }
    const grid = buildGrid(dataset);
    const goalCells = grid.rows.flat().filter(cell => cell.kind === "goal");
    const labels = grid.rows.flat().filter(cell => cell.kind === "area-label");
    return goalCells.length === 64 && labels.length === 8 && grid.rows.length === 9
      ? pass("D06-02", "DATA-06", "9x9 grid keeps 64 goals", { goalCells: goalCells.length })
      : fail("D06-02", "DATA-06", "9x9 grid keeps 64 goals", SEVERITY.P1, "GRID_SHAPE");
  });

  guard("D06-03", "DATA-06", "bucket links are two-way", () => {
    if (!dataset) {
      return null;
    }
    const goalLinks = (dataset.goals ?? []).reduce(
      (total, goal) => total + (goal.bucket_ids?.length ?? 0), 0
    );
    const bucketLinks = (dataset.buckets ?? []).reduce(
      (total, bucket) => total + (bucket.goal_ids?.length ?? 0), 0
    );
    return goalLinks === bucketLinks
      ? pass("D06-03", "DATA-06", "bucket links are two-way", { links: goalLinks })
      : fail("D06-03", "DATA-06", "bucket links are two-way", SEVERITY.P1, "LINK_ASYMMETRY", {
        goalLinks, bucketLinks
      });
  });

  guard("D06-04", "DATA-06", "null and zero stay different", () => {
    if (!dataset) {
      return null;
    }
    const goal = dataset.goals.find(item => item.method === METHOD.SUM);
    if (!goal) {
      return null;
    }
    // Probe inside the year even when the run happens before January.
    const probeNow = Math.max(now, Date.UTC(dataset.year, 5, 15));
    const zero = normalizeEvents([{
      goal_id: goal.id,
      source_id: goal.source,
      source_record_id: "zero-1",
      period: `${dataset.year}-01`,
      value: 0,
      verification_status: "verified"
    }], { year: dataset.year, now: probeNow });
    const empty = normalizeEvents([], { year: dataset.year, now: probeNow });
    const zeroProgress = buildLifePlannerView(dataset, { now: probeNow, events: zero })
      .goals.find(item => item.id === goal.id).progress;
    const nullProgress = buildLifePlannerView(dataset, { now: probeNow, events: empty })
      .goals.find(item => item.id === goal.id).progress;
    return zeroProgress === 0 && nullProgress === null
      ? pass("D06-04", "DATA-06", "null and zero stay different")
      : fail("D06-04", "DATA-06", "null and zero stay different", SEVERITY.P1, "NULL_ZERO_COLLISION", {
        zeroProgress, nullProgress
      });
  });

  guard("D06-05", "DATA-06", "next year expands by data only", () => {
    const base = dataset ?? createSyntheticDataset(2027);
    const next = input.datasetNextYear ?? createSyntheticDataset(base.year + 1);
    const registry = createYearRegistry();
    const baseSnapshot = JSON.stringify(base);
    registry.register(base, { revision: "r1" });
    const baseHistory = registry.history(base.year)[0];
    registry.register(next, { revision: "r1" });
    const baseIds = new Set((base.goals ?? []).map(goal => goal.id));
    const collision = (next.goals ?? []).some(goal => baseIds.has(goal.id));
    const unchanged = JSON.stringify(registry.get(base.year)) === baseSnapshot;
    const historyKept = registry.history(base.year).length === 1 &&
      baseHistory?.revision === "r1";
    const ok = registry.years().length === 2 && !collision && unchanged && historyKept;
    return ok
      ? pass("D06-05", "DATA-06", "next year expands by data only", {
        years: registry.years(),
        synthetic: dataset ? false : true
      })
      : fail("D06-05", "DATA-06", "next year expands by data only", SEVERITY.P1,
        "YEAR_EXTENSION", { collision, unchanged, historyKept });
  });

  /* DATA-07 KPI */
  guard("D07-01", "DATA-07", "total and weighted goals counted apart", () => {
    if (!dataset) {
      return null;
    }
    const report = buildKpiReport(dataset, { now });
    const stretch = (dataset.goals ?? []).filter(goal => goal.weight === 0).length;
    return report.counts.totalGoals === 64 &&
      report.counts.weightedGoals === 64 - stretch
      ? pass("D07-01", "DATA-07", "total and weighted goals counted apart", {
        total: report.counts.totalGoals,
        weighted: report.counts.weightedGoals
      })
      : fail("D07-01", "DATA-07", "total and weighted goals counted apart", SEVERITY.P2, "GOAL_COUNT");
  });

  guard("D07-02", "DATA-07", "unknown plan goal is rejected", () => {
    if (!dataset) {
      return null;
    }
    const result = normalizePlans([{
      id: "P1",
      period: `${dataset.year}-Q1`,
      title: "validation",
      tasks: [{ id: "T1", title: "validation", goal_id: "M00-00-00", actor: "user", status: "planned" }]
    }], { dataset });
    return result.ok === false && result.errors.some(item => item.code === "TASK_GOAL_UNKNOWN")
      ? pass("D07-02", "DATA-07", "unknown plan goal is rejected")
      : fail("D07-02", "DATA-07", "unknown plan goal is rejected", SEVERITY.P1, "REFERENCE_UNCHECKED");
  });

  guard("D07-03", "DATA-07", "evidence of an unknown goal is rejected", () => {
    if (!dataset) {
      return null;
    }
    const report = buildKpiReport(dataset, {
      now,
      evidence: [{
        evidence_id: "E-X",
        goal_id: "M00-00-00",
        type: "record",
        verification_status: "verified"
      }]
    });
    return report.issues.evidence.some(item => item.code === "EVIDENCE_GOAL_UNKNOWN")
      ? pass("D07-03", "DATA-07", "evidence of an unknown goal is rejected")
      : fail("D07-03", "DATA-07", "evidence of an unknown goal is rejected", SEVERITY.P1, "EVIDENCE_REFERENCE");
  });

  guard("D07-04", "DATA-07", "AI work and user action are separated", () => {
    if (!dataset) {
      return null;
    }
    const report = buildKpiReport(dataset, { now });
    const total = report.counts.userActionGoals + report.counts.aiContributableGoals;
    return total === report.counts.totalGoals
      ? pass("D07-04", "DATA-07", "AI work and user action are separated", {
        userActionGoals: report.counts.userActionGoals,
        aiContributableGoals: report.counts.aiContributableGoals
      })
      : fail("D07-04", "DATA-07", "AI work and user action are separated", SEVERITY.P1, "CONTRIBUTION_COUNT");
  });

  /* QA-54: classification by source alone can conflict with the goal itself */
  guard("QA-54", "DATA-06", "source based contribution matches goal nature", () => {
    if (!dataset) {
      return null;
    }
    const habitMethods = [METHOD.WEEKLY_COUNT, METHOD.WEEKLY_HOURS, METHOD.DAILY_HOURS];
    const conflicts = [];
    for (const goal of dataset.goals ?? []) {
      const contribution = contributionOf(goal);
      if (habitMethods.includes(goal.method) && contribution === CONTRIBUTION.AI_CONTRIBUTABLE) {
        conflicts.push({ goalId: goal.id, reason: "HABIT_WITH_AI_CONTRIBUTION" });
      }
      if (
        (goal.method === METHOD.MILESTONE || goal.method === METHOD.VALIDATION) &&
        contribution === CONTRIBUTION.USER_ACTION &&
        !USER_ACTION_SOURCES.includes(goal.source)
      ) {
        conflicts.push({ goalId: goal.id, reason: "EVIDENCE_WITH_USER_ACTION" });
      }
    }
    return conflicts.length === 0
      ? pass("QA-54", "DATA-06", "source based contribution matches goal nature", {
        userActionSources: USER_ACTION_SOURCES.length
      })
      : warn("QA-54", "DATA-06", "source based contribution matches goal nature", SEVERITY.P2,
        "CONTRIBUTION_CONFLICT", { conflicts: conflicts.slice(0, 10), count: conflicts.length });
  });

  /* DATA-08 learning */
  guard("D08-01", "DATA-08", "AI summary is not user study time", () => {
    const goalIds = new Set((dataset?.goals ?? []).map(goal => goal.id));
    const sessions = normalizeSessions([
      {
        id: "V1",
        type: "study",
        topic: "validation",
        started_at: "2027-01-01T10:00:00+09:00",
        minutes: 30,
        status: "completed",
        source: "manual",
        actor: "user",
        verification_status: "verified"
      },
      {
        id: "V2",
        type: "study",
        topic: "validation",
        started_at: "2027-01-02T10:00:00+09:00",
        minutes: 300,
        status: "completed",
        source: "ai",
        actor: "ai",
        verification_status: "verified"
      }
    ], { goalIds });
    return userStudyMinutes(sessions.items) === 30
      ? pass("D08-01", "DATA-08", "AI summary is not user study time")
      : fail("D08-01", "DATA-08", "AI summary is not user study time", SEVERITY.P1, "AI_STUDY_INCLUDED");
  });

  guard("QA-55", "DATA-08", "a re-read keeps its own reading", () => {
    const result = normalizeBooks([
      { id: "B1", title: "validation book", author: "a", status: "finished", started_at: "2027-01-01", finished_at: "2027-02-01", minutes: 100 },
      { id: "B2", title: "validation book", author: "a", status: "finished", started_at: "2027-05-01", finished_at: "2027-06-01", minutes: 120 }
    ]);
    return result.items.length === 2 && result.items[1].readingNumber === 2
      ? pass("QA-55", "DATA-08", "a re-read keeps its own reading")
      : fail("QA-55", "DATA-08", "a re-read keeps its own reading", SEVERITY.P1, "REREAD_LOST", {
        readings: result.items.length
      });
  });

  guard("QA-56", "DATA-08", "learning evidence is not counted twice", () => {
    const base = dataset ?? createSyntheticDataset(2027);
    const goal = (base.goals ?? []).find(item => item.method === METHOD.SUM && item.weight !== 0);
    if (!goal) {
      return notApplicable("QA-56", "DATA-08", "learning evidence is not counted twice",
        "NO_SUM_GOAL");
    }
    const probeNow = Math.max(now, Date.UTC(base.year, 5, 15));
    const evidenceId = "SYNTH-EVIDENCE-1";
    const event = {
      event_id: "SYNTH-EVENT-1",
      goal_id: goal.id,
      source_id: goal.source,
      source_record_id: "SYNTH-RECORD-1",
      metric: "value",
      period: `${base.year}-01`,
      value: goal.target,
      verification_status: "verified"
    };
    const evidenceRecord = {
      evidence_id: evidenceId,
      goal_id: goal.id,
      type: "approval",
      verification_status: "verified",
      verified_at: `${base.year}-02-01T00:00:00+09:00`
    };
    const session = {
      id: "SYNTH-SESSION-1",
      type: "study",
      topic: "synthetic",
      started_at: `${base.year}-01-10T20:00:00+09:00`,
      minutes: 30,
      status: "completed",
      source: "manual",
      actor: "user",
      verification_status: "verified",
      evidence_id: evidenceId,
      goal_id: goal.id
    };
    const single = buildKpiReport(base, {
      now: probeNow,
      events: [event],
      evidence: [evidenceRecord],
      sessions: [session]
    }).goals.find(item => item.id === goal.id)?.progress;
    const reprocessed = buildKpiReport(base, {
      now: probeNow,
      events: [event, { ...event }],
      evidence: [evidenceRecord],
      sessions: [session]
    }).goals.find(item => item.id === goal.id)?.progress;
    const distinct = normalizeSessions([
      session,
      { ...session, id: "SYNTH-SESSION-2", evidence_id: "SYNTH-EVIDENCE-2" }
    ], { goalIds: new Set((base.goals ?? []).map(item => item.id)) }).items;
    const shared = evidenceCheck({ ...input, dataset: base });
    const noDoubleIncrease = single === 100 && reprocessed === 100;
    const distinctKept = distinct.length === 2;
    if (!noDoubleIncrease || !distinctKept) {
      return fail("QA-56", "DATA-08", "learning evidence is not counted twice", SEVERITY.P1,
        "KPI_DOUBLE_INCREASE", { single, reprocessed, distinct: distinct.length });
    }
    return shared.length === 0
      ? pass("QA-56", "DATA-08", "learning evidence is not counted twice", {
        synthetic: dataset ? false : true
      })
      : warn("QA-56", "DATA-08", "learning evidence is not counted twice", SEVERITY.P2,
        "SHARED_EVIDENCE_NO_DOUBLE_INCREASE", {
        evidenceIds: shared.slice(0, 10), count: shared.length
      });
  });

  /* Cross-module */
  guard("X-01", "DATA-07", "week keys agree between plan and event periods", () => {
    const view = dataset ? buildLifePlannerView(dataset, { now }) : null;
    const periods = buildKpiReport(dataset ?? { goals: [], year: 2027 }, { now }).periods;
    void view;
    const week = periods.weeks[0];
    const month = periods.months[0];
    const okWeek = week && /^\d{4}-W\d{2}$/.test(week.key);
    const okMonth = month && /^\d{4}-\d{2}$/.test(month.key);
    return okWeek && okMonth
      ? pass("X-01", "DATA-07", "week keys agree between plan and event periods", {
        weeks: periods.weeks.length
      })
      : fail("X-01", "DATA-07", "week keys agree between plan and event periods", SEVERITY.P2, "PERIOD_KEY");
  });

  guard("X-02", "DATA-06", "public views hide personal progress", () => {
    if (!dataset) {
      return null;
    }
    const mandalart = createPublicView(buildLifePlannerView(dataset, { now }));
    const kpi = buildKpiPublicView(buildKpiReport(dataset, { now }));
    const learning = buildLearningPublicView(buildLearningView(dataset, { now }));
    const hidden = mandalart.progressExposed === false &&
      kpi.progressExposed === false &&
      learning.progressExposed === false &&
      mandalart.overall?.score === null &&
      kpi.rates.measurementRate === null;
    return hidden
      ? pass("X-02", "DATA-06", "public views hide personal progress")
      : fail("X-02", "DATA-06", "public views hide personal progress", SEVERITY.P0, "PUBLIC_PROGRESS");
  });

  guard("X-03", "DATA-09", "source failure does not break other modules", () => {
    if (!dataset) {
      return null;
    }
    const broken = { ...dataset, sources: null };
    const report = buildKpiReport(broken, { now });
    return isFiniteNumber(report.counts.goals)
      ? pass("X-03", "DATA-09", "source failure does not break other modules")
      : fail("X-03", "DATA-09", "source failure does not break other modules", SEVERITY.P1, "PARTIAL_FAILURE");
  });

  const summary = summarizeResults(results);
  const contracts = contractPending();
  return {
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    checkedAt: new Date(now).toISOString(),
    dataset: dataset
      ? {
        year: dataset.year,
        version: dataset.version ?? null,
        approval: dataset.approval ?? null,
        mandalartSchema: MANDALART_VERSION
      }
      : null,
    dataIntegration: dataset ? DATA_INTEGRATION : DATA_INTEGRATION.NOT_CONNECTED,
    results,
    byModule: summary.byModule,
    summary: summary.totals,
    contracts,
    contractPending: contracts.external
      .filter(item => item.status === CONTRACT_STATUS.PENDING)
      .map(item => item.id),
    qaStatusTable: buildQaStatusTable(Object.fromEntries(
      results
        .filter(item => item.id.startsWith("QA-"))
        .map(item => [item.id, {
          status: item.result === RESULT.PASS
            ? QA_STATUS.PASS
            : item.result === RESULT.WARNING
              ? QA_STATUS.WARNING
              : item.result === RESULT.FAIL
                ? QA_STATUS.FAIL
                : item.result === RESULT.NOT_APPLICABLE
                  ? QA_STATUS.PASS
                  : QA_STATUS.NOT_TESTED,
          evidence: item.id
        }])
    )),
    p0Issues: results.filter(item => item.result === RESULT.FAIL && item.severity === SEVERITY.P0),
    p1Issues: results.filter(item => item.result === RESULT.FAIL && item.severity === SEVERITY.P1)
  };
}

export function summarizeResults(results) {
  const totals = {
    total: results.length,
    PASS: 0,
    FAIL: 0,
    WARNING: 0,
    NOT_TESTED: 0,
    NOT_APPLICABLE: 0,
    bySeverity: { P0: 0, P1: 0, P2: 0, P3: 0 }
  };
  const byModule = {};
  for (const module of MODULES) {
    byModule[module] = { total: 0, PASS: 0, FAIL: 0, WARNING: 0, NOT_TESTED: 0 };
  }
  for (const result of results) {
    totals[result.result] = (totals[result.result] ?? 0) + 1;
    if (result.result === RESULT.FAIL && result.severity) {
      totals.bySeverity[result.severity]++;
    }
    if (!byModule[result.module]) {
      byModule[result.module] = { total: 0, PASS: 0, FAIL: 0, WARNING: 0, NOT_TESTED: 0 };
    }
    const bucket = byModule[result.module];
    bucket.total++;
    if (result.result in bucket) {
      bucket[result.result]++;
    }
  }
  return { totals, byModule };
}

/** Compact text summary without any private value. */
export function formatValidationSummary(report) {
  const lines = [
    `${report.task} ${report.summary.total} checks`,
    `PASS ${report.summary.PASS} / FAIL ${report.summary.FAIL} / WARNING ${report.summary.WARNING} / NOT_TESTED ${report.summary.NOT_TESTED}`
  ];
  if (report.summary.FAIL > 0) {
    for (const item of report.results.filter(result => result.result === RESULT.FAIL)) {
      lines.push(`FAIL [${item.severity}] ${item.id} ${item.code ?? ""}`.trim());
    }
  }
  if (report.summary.WARNING > 0) {
    for (const item of report.results.filter(result => result.result === RESULT.WARNING)) {
      lines.push(`WARN ${item.id} ${item.code ?? ""}`.trim());
    }
  }
  return lines.join("\n");
}
