/**
 * Pickle AI Village
 * DATA-07 | KPI management layer
 * Version: 0.1.0
 * Dependencies: DATA-06 (mandalart.mjs)
 *
 * Connects goals to quarterly / monthly / weekly action plans, tasks and
 * evidence, and aggregates achievement, measurement and verification rates.
 *
 * - No private text, spreadsheet ids or credentials are embedded here.
 * - Reuses the DATA-06 progress engine instead of recalculating it.
 * - Nothing is written back to the source sheets: this module is read-only.
 */

import {
  SCHEMA_VERSION as MANDALART_SCHEMA_VERSION,
  DATA_INTEGRATION,
  GOAL_STATUS,
  PROGRESS_REASON,
  buildLifePlannerView,
  parsePeriod
} from "./mandalart.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "DATA-07";
export const MANDALART_DEPENDENCY = MANDALART_SCHEMA_VERSION;

export const PLAN_PERIOD = Object.freeze({
  QUARTER: "quarter",
  MONTH: "month",
  WEEK: "week"
});

export const TASK_STATUS = Object.freeze({
  PLANNED: "planned",
  IN_PROGRESS: "in_progress",
  DONE: "done",
  VERIFIED: "verified",
  BLOCKED: "blocked",
  CANCELLED: "cancelled"
});

/** User action and AI work are counted separately and never merged. */
export const ACTOR = Object.freeze({
  USER: "user",
  AI: "ai",
  EXTERNAL: "external"
});

export const EVIDENCE_TYPE = Object.freeze({
  RECORD: "record",
  FILE: "file",
  NOTE: "note",
  APPROVAL: "approval"
});

export const VERIFICATION = Object.freeze({
  UNVERIFIED: "unverified",
  VERIFIED: "verified",
  REJECTED: "rejected"
});

export const LINK_STATUS = Object.freeze({
  DIRECT: "direct",
  INDIRECT: "indirect",
  UNMAPPED: "unmapped"
});

export const KPI_ERROR = Object.freeze({
  PLAN_INVALID: "PLAN_INVALID",
  PLAN_ID_DUPLICATE: "PLAN_ID_DUPLICATE",
  PLAN_PERIOD_INVALID: "PLAN_PERIOD_INVALID",
  PLAN_PERIOD_OUT_OF_YEAR: "PLAN_PERIOD_OUT_OF_YEAR",
  TASK_INVALID: "TASK_INVALID",
  TASK_ID_DUPLICATE: "TASK_ID_DUPLICATE",
  TASK_GOAL_UNKNOWN: "TASK_GOAL_UNKNOWN",
  TASK_GOAL_MISSING: "TASK_GOAL_MISSING",
  TASK_STATUS_INVALID: "TASK_STATUS_INVALID",
  TASK_ACTOR_INVALID: "TASK_ACTOR_INVALID",
  EVIDENCE_INVALID: "EVIDENCE_INVALID",
  EVIDENCE_GOAL_UNKNOWN: "EVIDENCE_GOAL_UNKNOWN",
  EVIDENCE_TASK_UNKNOWN: "EVIDENCE_TASK_UNKNOWN",
  EVIDENCE_DUPLICATE: "EVIDENCE_DUPLICATE",
  CHANGE_INVALID: "CHANGE_INVALID"
});

const CLOSED_STATUSES = new Set([TASK_STATUS.DONE, TASK_STATUS.VERIFIED]);
const ACTIVE_STATUSES = new Set([
  TASK_STATUS.PLANNED,
  TASK_STATUS.IN_PROGRESS,
  TASK_STATUS.BLOCKED,
  TASK_STATUS.DONE,
  TASK_STATUS.VERIFIED
]);

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.trim() !== "";
const isFiniteNumber = value =>
  typeof value === "number" && Number.isFinite(value);
const copy = value => JSON.parse(JSON.stringify(value));

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze(value[key]);
    }
  }
  return value;
}

function ratio(part, total) {
  if (!isFiniteNumber(part) || !isFiniteNumber(total) || total <= 0) {
    return null;
  }
  return Math.round((part / total) * 10000) / 10000;
}

/* ---------------------------------------------------------------------------
 * Periods
 * ------------------------------------------------------------------------- */

/** Period key for a plan, aligned with the DATA-06 period format. */
export function planPeriodKey(type, at) {
  const date = at instanceof Date ? at : new Date(at);
  if (!["quarter", "month", "week"].includes(type) || Number.isNaN(date.getTime())) {
    return null;
  }
  // Seoul local calendar date.
  const local = new Date(date.getTime() + 9 * 3600000);
  const year = local.getUTCFullYear();
  if (type === "month") {
    return `${year}-${String(local.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  if (type === "quarter") {
    return `${year}-Q${Math.floor(local.getUTCMonth() / 3) + 1}`;
  }
  const thursday = new Date(local.getTime());
  const weekday = (thursday.getUTCDay() + 6) % 7;
  thursday.setUTCDate(thursday.getUTCDate() - weekday + 3);
  const isoYear = thursday.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(isoYear, 0, 4));
  const firstWeekday = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstWeekday + 3);
  const week = 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * 86400000));
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

/** Quarter / month / week keys of the year, marked open or closed at `now`. */
export function listPeriods(year, now = Date.now()) {
  const quarters = Array.from({ length: 4 }, (_, index) => {
    const start = Date.UTC(year, index * 3, 1) - 9 * 3600000;
    const end = Date.UTC(year, index * 3 + 3, 1) - 9 * 3600000;
    return {
      type: PLAN_PERIOD.QUARTER,
      key: `${year}-Q${index + 1}`,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      closed: end <= now
    };
  });
  const months = Array.from({ length: 12 }, (_, index) => {
    const start = Date.UTC(year, index, 1) - 9 * 3600000;
    const end = Date.UTC(year, index + 1, 1) - 9 * 3600000;
    return {
      type: PLAN_PERIOD.MONTH,
      key: `${year}-${String(index + 1).padStart(2, "0")}`,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      closed: end <= now
    };
  });
  const weeks = [];
  const januaryFourth = Date.UTC(year, 0, 4) - 9 * 3600000;
  const januaryWeekday = (new Date(januaryFourth + 9 * 3600000).getUTCDay() + 6) % 7;
  let cursor = januaryFourth - januaryWeekday * 86400000;
  const lastDay = Date.UTC(year + 1, 0, 1) - 9 * 3600000;
  while (cursor < lastDay) {
    const end = cursor + 7 * 86400000;
    const key = planPeriodKey(PLAN_PERIOD.WEEK, new Date(cursor + 12 * 3600000));
    if (cursor >= Date.UTC(year, 0, 1) - 9 * 3600000 && end <= lastDay) {
      weeks.push({
        type: PLAN_PERIOD.WEEK,
        key,
        start: new Date(cursor).toISOString(),
        end: new Date(end).toISOString(),
        closed: end <= now
      });
    }
    cursor = end;
  }
  return { year, quarters, months, weeks };
}

/* ---------------------------------------------------------------------------
 * Action plans
 * ------------------------------------------------------------------------- */

/**
 * Validate quarterly / monthly / weekly plans against the approved dataset.
 * Returns { ok, errors, warnings, items, index } and never throws.
 */
export function normalizePlans(plans, options = {}) {
  const errors = [];
  const warnings = [];
  const items = [];
  const index = new Map();
  const push = (code, path, detail = null) => errors.push({ code, path, detail });
  const goalIds = options.goalIds instanceof Set
    ? options.goalIds
    : new Set((options.dataset?.goals ?? []).map(goal => goal.id));
  const year = Number.isInteger(options.year)
    ? options.year
    : options.dataset?.year;

  if (plans === undefined || plans === null) {
    return { ok: true, errors, warnings, items, index };
  }
  if (!Array.isArray(plans)) {
    push(KPI_ERROR.PLAN_INVALID, "$.plans");
    return { ok: false, errors, warnings, items, index };
  }

  plans.forEach((plan, planIndex) => {
    const planPath = `$.plans[${planIndex}]`;
    if (!isObject(plan)) {
      push(KPI_ERROR.PLAN_INVALID, planPath);
      return;
    }
    const id = String(plan.id ?? "").trim();
    if (!id) {
      push(KPI_ERROR.PLAN_INVALID, `${planPath}.id`);
    } else if (index.has(id)) {
      push(KPI_ERROR.PLAN_ID_DUPLICATE, `${planPath}.id`, id);
    }
    const period = parsePeriod(plan.period);
    const allowedType = [PLAN_PERIOD.QUARTER, PLAN_PERIOD.MONTH, PLAN_PERIOD.WEEK];
    if (!period || !allowedType.includes(period.kind)) {
      push(KPI_ERROR.PLAN_PERIOD_INVALID, `${planPath}.period`, plan.period ?? null);
    } else if (Number.isInteger(year) && period.year !== year) {
      push(KPI_ERROR.PLAN_PERIOD_OUT_OF_YEAR, `${planPath}.period`, plan.period);
    }
    if (!isText(plan.title)) {
      push(KPI_ERROR.PLAN_INVALID, `${planPath}.title`);
    }
    const tasks = Array.isArray(plan.tasks) ? plan.tasks : [];
    if (plan.tasks !== undefined && !Array.isArray(plan.tasks)) {
      push(KPI_ERROR.TASK_INVALID, `${planPath}.tasks`);
    }
    const normalizedTasks = [];
    const taskIndex = new Map();
    tasks.forEach((task, taskIndexInPlan) => {
      const taskPath = `${planPath}.tasks[${taskIndexInPlan}]`;
      if (!isObject(task)) {
        push(KPI_ERROR.TASK_INVALID, taskPath);
        return;
      }
      const taskId = String(task.id ?? "").trim();
      if (!taskId) {
        push(KPI_ERROR.TASK_INVALID, `${taskPath}.id`);
      } else if (taskIndex.has(taskId) || index.has(taskId)) {
        push(KPI_ERROR.TASK_ID_DUPLICATE, `${taskPath}.id`, taskId);
      }
      if (!isText(task.title)) {
        push(KPI_ERROR.TASK_INVALID, `${taskPath}.title`);
      }
      if (!Object.values(TASK_STATUS).includes(task.status)) {
        push(KPI_ERROR.TASK_STATUS_INVALID, `${taskPath}.status`, task.status ?? null);
      }
      if (!Object.values(ACTOR).includes(task.actor)) {
        push(KPI_ERROR.TASK_ACTOR_INVALID, `${taskPath}.actor`, task.actor ?? null);
      }
      const goalId = task.goal_id === undefined || task.goal_id === null
        ? null
        : String(task.goal_id);
      if (goalId === null) {
        push(KPI_ERROR.TASK_GOAL_MISSING, `${taskPath}.goal_id`);
      } else if (!goalIds.has(goalId)) {
        push(KPI_ERROR.TASK_GOAL_UNKNOWN, `${taskPath}.goal_id`, goalId);
      }
      const normalized = {
        id: taskId,
        planId: id || null,
        goalId,
        title: String(task.title ?? ""),
        actor: task.actor,
        status: task.status,
        owner: isText(task.owner) ? task.owner : null,
        due: isText(task.due) ? task.due : null,
        evidenceId: isText(task.evidence_id) ? task.evidence_id : null
      };
      normalizedTasks.push(normalized);
      if (taskId) {
        taskIndex.set(taskId, normalized);
      }
    });
    const normalizedPlan = {
      id,
      period: String(plan.period ?? ""),
      periodKind: period?.kind ?? null,
      title: String(plan.title ?? ""),
      goalIds: [...new Set(
        (Array.isArray(plan.goal_ids) ? plan.goal_ids : [])
          .concat(normalizedTasks.map(task => task.goalId).filter(Boolean))
          .map(String)
      )],
      tasks: normalizedTasks
    };
    for (const goalId of normalizedPlan.goalIds) {
      if (!goalIds.has(goalId)) {
        push(KPI_ERROR.TASK_GOAL_UNKNOWN, `${planPath}.goal_ids`, goalId);
      }
    }
    items.push(normalizedPlan);
    if (id) {
      index.set(id, normalizedPlan);
    }
  });

  return { ok: errors.length === 0, errors, warnings, items, index };
}

/* ---------------------------------------------------------------------------
 * Evidence and change history
 * ------------------------------------------------------------------------- */

export function normalizeEvidence(evidence, options = {}) {
  const errors = [];
  const warnings = [];
  const items = [];
  const push = (code, path, detail = null) => errors.push({ code, path, detail });
  const goalIds = options.goalIds instanceof Set
    ? options.goalIds
    : new Set((options.dataset?.goals ?? []).map(goal => goal.id));
  const taskIds = options.taskIds instanceof Set ? options.taskIds : new Set();
  const knownTasks = taskIds.size > 0;

  if (evidence === undefined || evidence === null) {
    return { ok: true, errors, warnings, items };
  }
  if (!Array.isArray(evidence)) {
    push(KPI_ERROR.EVIDENCE_INVALID, "$.evidence");
    return { ok: false, errors, warnings, items };
  }

  const seen = new Set();
  evidence.forEach((record, index) => {
    const path = `$.evidence[${index}]`;
    if (!isObject(record)) {
      push(KPI_ERROR.EVIDENCE_INVALID, path);
      return;
    }
    const id = String(record.evidence_id ?? "").trim();
    if (!id) {
      push(KPI_ERROR.EVIDENCE_INVALID, `${path}.evidence_id`);
    } else if (seen.has(id)) {
      push(KPI_ERROR.EVIDENCE_DUPLICATE, `${path}.evidence_id`, id);
    } else {
      seen.add(id);
    }
    const goalId = String(record.goal_id ?? "");
    if (!goalIds.has(goalId)) {
      push(KPI_ERROR.EVIDENCE_GOAL_UNKNOWN, `${path}.goal_id`, goalId || null);
    }
    if (record.task_id && knownTasks && !taskIds.has(String(record.task_id))) {
      push(KPI_ERROR.EVIDENCE_TASK_UNKNOWN, `${path}.task_id`, record.task_id);
    }
    if (!Object.values(EVIDENCE_TYPE).includes(record.type)) {
      push(KPI_ERROR.EVIDENCE_INVALID, `${path}.type`, record.type ?? null);
    }
    if (!Object.values(VERIFICATION).includes(record.verification_status)) {
      push(KPI_ERROR.EVIDENCE_INVALID, `${path}.verification_status`, record.verification_status ?? null);
    }
    if (
      record.verification_status === VERIFICATION.VERIFIED &&
      !isText(record.verified_at)
    ) {
      warnings.push({
        code: "EVIDENCE_VERIFIED_WITHOUT_TIME",
        path: `${path}.verified_at`
      });
    }
    items.push({
      evidenceId: id || null,
      goalId,
      taskId: isText(record.task_id) ? String(record.task_id) : null,
      type: record.type,
      reference: isText(record.reference) ? String(record.reference) : null,
      verification: record.verification_status,
      verifiedAt: isText(record.verified_at) ? record.verified_at : null
    });
  });

  return { ok: errors.length === 0, errors, warnings, items };
}

export function summarizeEvidence(items) {
  const byGoal = new Map();
  for (const item of items) {
    if (!byGoal.has(item.goalId)) {
      byGoal.set(item.goalId, {
        total: 0,
        verified: 0,
        rejected: 0,
        unverified: 0,
        lastVerifiedAt: null
      });
    }
    const summary = byGoal.get(item.goalId);
    summary.total++;
    if (item.verification === VERIFICATION.VERIFIED) {
      summary.verified++;
      if (
        item.verifiedAt &&
        (!summary.lastVerifiedAt || item.verifiedAt > summary.lastVerifiedAt)
      ) {
        summary.lastVerifiedAt = item.verifiedAt;
      }
    } else if (item.verification === VERIFICATION.REJECTED) {
      summary.rejected++;
    } else {
      summary.unverified++;
    }
  }
  return byGoal;
}

/** Immutable change log for goal fields. Edits are appended, never rewritten. */
export function createChangeLog(initial = []) {
  const entries = [];
  function record(change) {
    if (!isObject(change) || !isText(change.goalId) || !isText(change.field)) {
      throw new Error(KPI_ERROR.CHANGE_INVALID);
    }
    if (!isText(change.changedBy)) {
      throw new Error(KPI_ERROR.CHANGE_INVALID);
    }
    const at = isText(change.at) ? change.at : new Date().toISOString();
    if (!Number.isFinite(Date.parse(at))) {
      throw new Error(KPI_ERROR.CHANGE_INVALID);
    }
    const entry = deepFreeze({
      goalId: change.goalId,
      field: change.field,
      before: change.before ?? null,
      after: change.after ?? null,
      changedBy: change.changedBy,
      reason: isText(change.reason) ? change.reason : null,
      at
    });
    entries.push(entry);
    return entry;
  }
  if (Array.isArray(initial)) {
    initial.forEach(record);
  }
  return Object.freeze({
    record,
    count: () => entries.length,
    list: goalId => entries
      .filter(entry => !goalId || entry.goalId === goalId)
      .map(copy),
    fields: goalId => [...new Set(
      entries.filter(entry => entry.goalId === goalId).map(entry => entry.field)
    )]
  });
}

/* ---------------------------------------------------------------------------
 * KPI report
 * ------------------------------------------------------------------------- */

/**
 * Build the KPI report for the authenticated dashboard.
 * Reuses the DATA-06 view, so progress semantics stay in one place.
 */
export function buildKpiReport(dataset, context = {}) {
  const now = isFiniteNumber(context.now) ? context.now : Date.now();
  const year = Number.isInteger(context.year) ? context.year : dataset.year;
  const view = buildLifePlannerView(dataset, { ...context, now, year });
  const goalIds = new Set(view.goals.map(goal => goal.id));

  const plans = normalizePlans(context.plans ?? [], { dataset, year });
  const taskIds = new Set(
    plans.items.flatMap(plan => plan.tasks.map(task => task.id)).filter(Boolean)
  );
  const evidence = normalizeEvidence(context.evidence ?? [], { goalIds, taskIds });
  const evidenceByGoal = summarizeEvidence(evidence.items);
  const changeLog = context.changeLog ?? null;

  const plansByGoal = new Map();
  for (const plan of plans.items) {
    for (const goalId of plan.goalIds) {
      if (!plansByGoal.has(goalId)) {
        plansByGoal.set(goalId, []);
      }
      plansByGoal.get(goalId).push(plan);
    }
  }
  const tasksByGoal = new Map();
  for (const plan of plans.items) {
    for (const task of plan.tasks) {
      if (!task.goalId) {
        continue;
      }
      if (!tasksByGoal.has(task.goalId)) {
        tasksByGoal.set(task.goalId, []);
      }
      tasksByGoal.get(task.goalId).push(task);
    }
  }

  const goals = view.goals.map(goal => {
    const goalPlans = plansByGoal.get(goal.id) ?? [];
    const tasks = tasksByGoal.get(goal.id) ?? [];
    const userTasks = tasks.filter(task => task.actor === ACTOR.USER);
    const aiTasks = tasks.filter(task => task.actor === ACTOR.AI);
    const externalTasks = tasks.filter(task => task.actor === ACTOR.EXTERNAL);
    const done = tasks.filter(task => CLOSED_STATUSES.has(task.status));
    const verifiedTasks = tasks.filter(task => task.status === TASK_STATUS.VERIFIED);
    const active = tasks.filter(task => ACTIVE_STATUSES.has(task.status));
    const evidenceSummary = evidenceByGoal.get(goal.id) ?? {
      total: 0,
      verified: 0,
      rejected: 0,
      unverified: 0,
      lastVerifiedAt: null
    };
    let link = LINK_STATUS.UNMAPPED;
    if (goalPlans.length > 0) {
      link = LINK_STATUS.DIRECT;
    } else if (goal.bucketIds.length > 0) {
      link = LINK_STATUS.INDIRECT;
    }
    return {
      id: goal.id,
      area: goal.area,
      slot: goal.slot,
      title: goal.title,
      method: goal.method,
      unit: goal.unit,
      owner: goal.owner,
      executor: goal.executor,
      due: goal.due,
      weight: goal.weight,
      actual: goal.actual,
      progress: goal.progress,
      coverage: goal.coverage,
      status: goal.status,
      reason: goal.reason,
      provisional: goal.provisional,
      contribution: goal.contribution,
      actorExcluded: goal.actorExcluded,
      link,
      plans: goalPlans.map(plan => ({
        id: plan.id,
        period: plan.period,
        periodKind: plan.periodKind,
        tasks: plan.tasks.length,
        done: plan.tasks.filter(task => CLOSED_STATUSES.has(task.status)).length,
        verified: plan.tasks.filter(task => task.status === TASK_STATUS.VERIFIED).length
      })),
      tasks: {
        total: tasks.length,
        active: active.length,
        done: done.length,
        verified: verifiedTasks.length,
        blocked: tasks.filter(task => task.status === TASK_STATUS.BLOCKED).length,
        cancelled: tasks.filter(task => task.status === TASK_STATUS.CANCELLED).length,
        user: userTasks.length,
        ai: aiTasks.length,
        external: externalTasks.length
      },
      evidence: evidenceSummary,
      changeCount: changeLog ? changeLog.list(goal.id).length : 0
    };
  });

  const eligible = goals.filter(goal => goal.weight !== 0);
  const measured = eligible.filter(goal => goal.progress !== null);
  const verified = eligible.filter(
    goal => goal.status === GOAL_STATUS.ACHIEVED || goal.status === GOAL_STATUS.VERIFIED_INCOMPLETE
  );
  const planned = eligible.filter(goal => goal.link === LINK_STATUS.DIRECT);
  const withEvidence = eligible.filter(goal => goal.evidence.verified > 0);
  const taskTotals = goals.reduce((tally, goal) => {
    tally.total += goal.tasks.total;
    tally.done += goal.tasks.done;
    tally.verified += goal.tasks.verified;
    tally.user += goal.tasks.user;
    tally.ai += goal.tasks.ai;
    return tally;
  }, { total: 0, done: 0, verified: 0, user: 0, ai: 0 });

  return {
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    year,
    vision: view.vision,
    dataIntegration: view.dataIntegration,
    periods: listPeriods(year, now),
    goals,
    areas: view.areas.map(area => ({
      id: area.id,
      title: area.title,
      score: area.score,
      coverage: area.coverage,
      measuredGoals: area.measuredGoals,
      goalCount: area.goals.length,
      plannedGoals: goals.filter(
        goal => goal.area === Number(area.id.slice(1)) && goal.link === LINK_STATUS.DIRECT
      ).length
    })),
    plans: plans.items,
    evidence: evidence.items,
    issues: {
      plans: plans.errors,
      evidence: evidence.errors,
      warnings: [...plans.warnings, ...evidence.warnings]
    },
    rates: {
      measurementRate: ratio(measured.length, eligible.length),
      verificationRate: ratio(verified.length, eligible.length),
      planCoverage: ratio(planned.length, eligible.length),
      evidenceCoverage: ratio(withEvidence.length, eligible.length),
      overallProgress: view.overall.score,
      verifiedPeriodCoverage: view.overall.verifiedCoverage
    },
    tasks: taskTotals,
    counts: {
      goals: goals.length,
      totalGoals: goals.length,
      weightedGoals: eligible.length,
      eligible: eligible.length,
      measured: measured.length,
      unmeasured: eligible.length - measured.length,
      achieved: goals.filter(goal => goal.status === GOAL_STATUS.ACHIEVED).length,
      inProgress: goals.filter(goal => goal.status === GOAL_STATUS.IN_PROGRESS).length,
      userActionGoals: goals.filter(goal => goal.contribution === 'user_action').length,
      aiContributableGoals: goals.filter(goal => goal.contribution === 'ai_contributable').length,
      direct: goals.filter(goal => goal.link === LINK_STATUS.DIRECT).length,
      indirect: goals.filter(goal => goal.link === LINK_STATUS.INDIRECT).length,
      unmapped: goals.filter(goal => goal.link === LINK_STATUS.UNMAPPED).length,
      plans: plans.items.length,
      evidence: evidence.items.length,
      changes: changeLog ? changeLog.count() : 0
    }
  };
}

/**
 * Public projection: structure counts only, never titles or figures.
 * Personal achievement and measurement aggregates stay hidden unless the caller
 * explicitly passes exposeProgress: true for a synthetic or approved dataset.
 */
export function buildKpiPublicView(report, options = {}) {
  const exposeProgress = options.exposeProgress === true;
  const notConnected = report.dataIntegration === DATA_INTEGRATION.NOT_CONNECTED;
  return {
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    year: report.year,
    dataIntegration: report.dataIntegration,
    progressExposed: exposeProgress,
    rates: {
      measurementRate: exposeProgress ? report.rates.measurementRate : null,
      verificationRate: exposeProgress ? report.rates.verificationRate : null,
      planCoverage: exposeProgress ? report.rates.planCoverage : null,
      overallProgress: exposeProgress && report.rates.overallProgress !== null
        ? Math.round(report.rates.overallProgress)
        : null
    },
    counts: {
      goals: report.counts.goals,
      totalGoals: report.counts.totalGoals,
      weightedGoals: report.counts.weightedGoals,
      userActionGoals: report.counts.userActionGoals,
      aiContributableGoals: report.counts.aiContributableGoals,
      measured: exposeProgress ? report.counts.measured : null,
      achieved: exposeProgress ? report.counts.achieved : null,
      direct: report.counts.direct,
      indirect: report.counts.indirect,
      unmapped: report.counts.unmapped,
      plans: report.counts.plans,
      evidence: report.counts.evidence,
      changes: report.counts.changes
    },
    tasks: {
      total: report.tasks.total,
      done: report.tasks.done,
      verified: report.tasks.verified,
      user: report.tasks.user,
      ai: report.tasks.ai
    },
    areas: report.areas.map(area => ({
      id: area.id,
      score: exposeProgress && area.score !== null ? Math.round(area.score) : null,
      goalCount: area.goalCount
    })),
    notConnected
  };
}

/** Goals that need attention: linked goals without verified progress or plans. */
export function buildKpiAlerts(report) {
  const alerts = [];
  for (const goal of report.goals) {
    if (goal.weight === 0) {
      continue;
    }
    if (goal.link === LINK_STATUS.UNMAPPED) {
      alerts.push({ goalId: goal.id, code: "GOAL_UNMAPPED" });
    } else if (goal.link === LINK_STATUS.INDIRECT) {
      alerts.push({ goalId: goal.id, code: "NO_ACTION_PLAN" });
    }
    if (goal.progress === null && goal.reason === PROGRESS_REASON.NOT_CONNECTED) {
      alerts.push({ goalId: goal.id, code: "SOURCE_NOT_CONNECTED" });
    }
    if (goal.reason === PROGRESS_REASON.EVIDENCE_REQUIRED) {
      alerts.push({ goalId: goal.id, code: "EVIDENCE_REQUIRED" });
    }
    if (goal.tasks.total > 0 && goal.evidence.total === 0) {
      alerts.push({ goalId: goal.id, code: "TASK_WITHOUT_EVIDENCE" });
    }
  }
  return alerts;
}

export function goalsByActor(plans) {
  const totals = { user: 0, ai: 0, external: 0 };
  for (const plan of plans) {
    for (const task of plan.tasks) {
      if (task.actor in totals) {
        totals[task.actor]++;
      }
    }
  }
  return totals;
}
