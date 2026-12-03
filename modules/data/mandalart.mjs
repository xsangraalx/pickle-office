/**
 * Pickle AI Village
 * DATA-06 | Life Planner 2027 Mandalart (v3.0 data layer)
 * Version: 0.1.0
 * Dependencies: None
 *
 * Pure functions only.
 * - No credentials, spreadsheet ids, URLs, network or storage access.
 * - No private goal text, target or actual value is embedded here.
 *   The approved private dataset is supplied by the caller at run time.
 * - Natural-language formulas in the dataset are policy notes, not code.
 *   Only the methods listed in METHOD_POLICY are evaluated automatically;
 *   everything else returns null with a reason instead of a guessed number.
 */

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "DATA-06";
export const SUPPORTED_DATASET_VERSION = "3.0";
export const DEFAULT_YEAR = 2027;

export const AREA_COUNT = 8;
export const SLOTS_PER_AREA = 8;
export const GOAL_COUNT = AREA_COUNT * SLOTS_PER_AREA;
export const BUCKET_COUNT = 40;
export const AUDIT_ROW_COUNT = 64;

export const CONNECTION_STATUS = Object.freeze({
  NOT_CONNECTED: "not_connected",
  NEEDS_BINDING: "needs_binding",
  CANDIDATE_VERIFIED: "candidate_verified",
  CONNECTED: "connected",
  MANUAL: "manual"
});

export const DATA_INTEGRATION = Object.freeze({
  NOT_CONNECTED: "NOT_CONNECTED",
  PARTIAL: "PARTIAL",
  CONNECTED: "CONNECTED"
});

export const VERIFICATION_STATUS = Object.freeze({
  UNVERIFIED: "unverified",
  VERIFIED: "verified",
  REJECTED: "rejected"
});

export const GOAL_STATUS = Object.freeze({
  UNMEASURED: "unmeasured",
  IN_PROGRESS: "in_progress",
  ACHIEVED: "achieved",
  VERIFIED_INCOMPLETE: "verified_incomplete"
});

export const PROGRESS_REASON = Object.freeze({
  OK: "ok",
  NOT_CONNECTED: "not_connected",
  NO_VERIFIED_DATA: "no_verified_data",
  EVIDENCE_REQUIRED: "evidence_required",
  FORMULA_NEEDS_REVIEW: "formula_needs_review",
  INVALID_INPUT: "invalid_input",
  NOT_STARTED: "not_started"
});

export const UNIT = Object.freeze({
  KRW: "KRW",
  COUNT: "count",
  HOURS: "hours",
  PERCENT: "percent",
  MONTHS: "months",
  MINUTES: "minutes"
});

export const INPUT_MODE = Object.freeze({
  MANUAL: "manual",
  HYBRID: "hybrid",
  AUTO_CANDIDATE: "auto_candidate"
});

export const PRIVACY = Object.freeze({
  PRIVATE: "private",
  PUBLIC: "public"
});

/**
 * Who may contribute verified progress to a goal.
 * - USER_ACTION: only the user's own verified records count (reading, exercise,
 *   sleep, household money). AI work never substitutes for them.
 * - AI_CONTRIBUTABLE: verified AI work outcomes may count (automation run logs,
 *   releases, business results), because the work itself is the goal.
 */
export const CONTRIBUTION = Object.freeze({
  USER_ACTION: "user_action",
  AI_CONTRIBUTABLE: "ai_contributable"
});

/** Sources that describe the user's own behaviour, not AI output. */
export const USER_ACTION_SOURCES = Object.freeze([
  "manual",
  "timelog",
  "learning",
  "private_finance"
]);

export function contributionOf(goal) {
  if (Object.values(CONTRIBUTION).includes(goal?.contribution)) {
    return goal.contribution;
  }
  return USER_ACTION_SOURCES.includes(goal?.source)
    ? CONTRIBUTION.USER_ACTION
    : CONTRIBUTION.AI_CONTRIBUTABLE;
}

export const METHOD = Object.freeze({
  SUM: "sum",
  ACTIVE: "active",
  VERIFIED_COUNT: "verified_count",
  WEEKLY_COUNT: "weekly_count",
  WEEKLY_HOURS: "weekly_hours",
  DAILY_HOURS: "daily_hours",
  MONTHLY: "monthly",
  QUARTERLY: "quarterly",
  STREAK3: "streak3",
  Q4_MONTHLY_MIN: "q4_monthly_min",
  LOWER: "lower",
  RATIO: "ratio",
  RESERVE_MONTHS: "reserve_months",
  MILESTONE: "milestone",
  VALIDATION: "validation",
  STRETCH: "stretch"
});

/**
 * How each method is evaluated.
 * period  - the event period granularity the method reads
 * mode    - automatic | evidence | needs_input
 * inputs  - extra input keys the caller must supply when mode is needs_input
 */
export const METHOD_POLICY = Object.freeze({
  sum: { period: "month", mode: "automatic", inputs: [] },
  active: { period: "month", mode: "automatic", inputs: [] },
  verified_count: { period: "month", mode: "automatic", inputs: [] },
  weekly_count: { period: "week", mode: "automatic", inputs: [] },
  weekly_hours: { period: "week", mode: "automatic", inputs: [] },
  daily_hours: { period: "day", mode: "automatic", inputs: [] },
  monthly: { period: "month", mode: "automatic", inputs: ["roadmapApproved"] },
  quarterly: { period: "quarter", mode: "automatic", inputs: ["roadmapApproved"] },
  streak3: { period: "month", mode: "automatic", inputs: [] },
  q4_monthly_min: { period: "month", mode: "automatic", inputs: [] },
  lower: { period: "month", mode: "automatic", inputs: [] },
  ratio: {
    period: "year",
    mode: "needs_input",
    inputs: ["component", "total"],
    note: "분자와 분모는 같은 기간의 검증된 값. verified:true가 없으면 null"
  },
  reserve_months: {
    period: "year",
    mode: "needs_input",
    inputs: ["liquidAssets", "monthlyEssentialCost"],
    note: "비공개 수동 입력. 분모 0 이하이면 null"
  },
  milestone: { period: "year", mode: "evidence", inputs: ["verified", "complete"] },
  validation: { period: "year", mode: "evidence", inputs: ["verified"] },
  stretch: { period: "month", mode: "automatic", inputs: [] }
});

export const ROLE_FALLBACK = Object.freeze(["사용자"]);

/** 3x3 block ring order, used for both the center ring and each area block. */
export const SLOT_POSITIONS = Object.freeze([
  [0, 0], [0, 1], [0, 2],
  [1, 0], [1, 2],
  [2, 0], [2, 1], [2, 2]
]);

const GOAL_ID_PATTERN = /^M\d{2}-\d{2}-\d{2}$/;
const AREA_ID_PATTERN = /^A\d{2}$/;
const BUCKET_ID_PATTERN = /^B\d{2}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PERIOD_PATTERNS = [
  [/^(\d{4})-(\d{2})$/, "month"],
  [/^(\d{4})-W(\d{2})$/, "week"],
  [/^(\d{4})-(\d{2})-(\d{2})$/, "day"],
  [/^(\d{4})-Q([1-4])$/, "quarter"],
  [/^(\d{4})$/, "year"]
];
const DAY = 86400000;
/** Asia/Seoul has no DST, so a fixed offset keeps periods deterministic. */
export const TIMEZONE_OFFSET_MS = 9 * 3600000;

/** UTC ms for a Seoul local midnight. */
function localStart(year, month, day) {
  return Date.UTC(year, month, day) - TIMEZONE_OFFSET_MS;
}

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

function clampPercent(value) {
  if (!isFiniteNumber(value)) {
    return null;
  }
  return Math.min(100, Math.max(0, value));
}

function roundTo(value, digits = 2) {
  if (!isFiniteNumber(value)) {
    return null;
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function sortedUnique(values, compare) {
  return [...new Set(values)].sort(compare);
}

function median(values) {
  if (!values.length) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function mean(values) {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;
}

/* ---------------------------------------------------------------------------
 * Periods (all calculations use UTC so results do not depend on the host zone)
 * ------------------------------------------------------------------------- */

function isoWeekStart(year, week) {
  const januaryFourth = Date.UTC(year, 0, 4);
  const weekday = new Date(januaryFourth).getUTCDay() || 7;
  const firstMonday = januaryFourth - (weekday - 1) * DAY;
  return firstMonday + (week - 1) * 7 * DAY;
}

/** Parse a dataset period string into { kind, year, start, end }. */
export function parsePeriod(period) {
  const text = String(period ?? "").trim();
  for (const [pattern, kind] of PERIOD_PATTERNS) {
    const match = text.match(pattern);
    if (!match) {
      continue;
    }
    const year = Number(match[1]);
    if (kind === "month") {
      const month = Number(match[2]);
      if (month < 1 || month > 12) {
        return null;
      }
      return {
        kind,
        year,
        month,
        start: localStart(year, month - 1, 1),
        end: localStart(year, month, 1)
      };
    }
    if (kind === "week") {
      const week = Number(match[2]);
      if (week < 1 || week > 53) {
        return null;
      }
      const start = isoWeekStart(year, week) - TIMEZONE_OFFSET_MS;
      return { kind, year, week, start, end: start + 7 * DAY };
    }
    if (kind === "day") {
      const month = Number(match[2]);
      const day = Number(match[3]);
      const start = localStart(year, month - 1, day);
      const probe = new Date(Date.UTC(year, month - 1, day));
      if (
        probe.getUTCFullYear() !== year ||
        probe.getUTCMonth() !== month - 1 ||
        probe.getUTCDate() !== day
      ) {
        return null;
      }
      return { kind, year, month, day, start, end: start + DAY };
    }
    if (kind === "quarter") {
      const quarter = Number(match[2]);
      return {
        kind,
        year,
        quarter,
        start: localStart(year, (quarter - 1) * 3, 1),
        end: localStart(year, quarter * 3, 1)
      };
    }
    return {
      kind,
      year,
      start: localStart(year, 0, 1),
      end: localStart(year + 1, 0, 1)
    };
  }
  return null;
}

function yearStart(year) {
  return localStart(year, 0, 1);
}

function yearEnd(year) {
  return localStart(year + 1, 0, 1);
}

/** A week is observed only when Monday to Sunday lies inside the year. */
function weekInsideYear(period, year) {
  return period.start >= yearStart(year) && period.end <= yearEnd(year);
}

/** Closed windows that have already elapsed inside the year (Asia/Seoul). */
function elapsedPeriods(kind, year, now) {
  if (!["month", "week", "day", "quarter", "year"].includes(kind)) {
    return 0;
  }
  if (!isFiniteNumber(now) || now <= yearStart(year)) {
    return 0;
  }
  const limit = Math.min(now, yearEnd(year));
  if (kind === "month") {
    let count = 0;
    for (let month = 1; month <= 12; month++) {
      const start = localStart(year, month - 1, 1);
      const end = localStart(year, month, 1);
      if (start >= yearStart(year) && end <= limit) {
        count++;
      }
    }
    return count;
  }
  if (kind === "quarter") {
    let count = 0;
    for (let quarter = 1; quarter <= 4; quarter++) {
      const start = localStart(year, (quarter - 1) * 3, 1);
      const end = localStart(year, quarter * 3, 1);
      if (start >= yearStart(year) && end <= limit) {
        count++;
      }
    }
    return count;
  }
  if (kind === "week") {
    let count = 0;
    for (let week = 1; week <= 53; week++) {
      const start = isoWeekStart(year, week) - TIMEZONE_OFFSET_MS;
      const end = start + 7 * DAY;
      // A week counts only when Monday to Sunday lies inside the year.
      if (start < yearStart(year) || end > yearEnd(year)) {
        continue;
      }
      if (end <= limit) {
        count++;
      }
    }
    return count;
  }
  if (kind === "day") {
    const firstDay = yearStart(year);
    return Math.max(0, Math.floor((limit - firstDay) / DAY));
  }
  return limit >= yearEnd(year) ? 1 : 0;
}

/* ---------------------------------------------------------------------------
 * Dataset validation
 * ------------------------------------------------------------------------- */

/**
 * Validate an approved Mandalart dataset.
 * Returns { ok, errors, warnings, stats }. Never throws for bad data.
 */
export function validateDataset(dataset, options = {}) {
  const errors = [];
  const warnings = [];
  const error = (code, path, detail = null) =>
    errors.push({ code, path, detail });
  const warn = (code, path, detail = null) =>
    warnings.push({ code, path, detail });

  if (!isObject(dataset)) {
    error("DATASET_NOT_OBJECT", "$");
    return {
      ok: false,
      errors,
      warnings,
      stats: null
    };
  }

  const year = Number.isInteger(options.year) ? options.year : dataset.year;
  const roles = isObject(dataset.rules?.roles)
    ? Object.keys(dataset.rules.roles)
    : [];
  const roleNames = new Set([...roles, ...ROLE_FALLBACK]);

  if (!isText(dataset.version)) {
    error("VERSION_REQUIRED", "$.version");
  } else if (!String(dataset.version).startsWith(SUPPORTED_DATASET_VERSION)) {
    warn("VERSION_UNSUPPORTED", "$.version", dataset.version);
  }
  if (!Number.isInteger(dataset.year) || dataset.year < 2020 || dataset.year > 2100) {
    error("YEAR_INVALID", "$.year");
  } else if (Number.isInteger(options.year) && options.year !== dataset.year) {
    error("YEAR_MISMATCH", "$.year", dataset.year);
  }
  if (!isText(dataset.timezone)) {
    error("TIMEZONE_REQUIRED", "$.timezone");
  }
  if (!isText(dataset.vision)) {
    error("VISION_REQUIRED", "$.vision");
  }
  if (!["pending", "approved", "rejected"].includes(dataset.approval)) {
    error("APPROVAL_INVALID", "$.approval", dataset.approval ?? null);
  }

  /* Areas */
  const areas = Array.isArray(dataset.areas) ? dataset.areas : [];
  if (areas.length !== AREA_COUNT) {
    error("AREA_COUNT", "$.areas", areas.length);
  }
  const areaIds = [];
  const areaTitles = new Map();
  areas.forEach((area, index) => {
    const path = `$.areas[${index}]`;
    if (!isObject(area)) {
      error("AREA_INVALID", path);
      return;
    }
    if (!AREA_ID_PATTERN.test(String(area.id ?? ""))) {
      error("AREA_ID_INVALID", `${path}.id`, area.id ?? null);
      return;
    }
    if (areaIds.includes(area.id)) {
      error("AREA_ID_DUPLICATE", `${path}.id`, area.id);
      return;
    }
    areaIds.push(area.id);
    if (!isText(area.title)) {
      error("AREA_TITLE_REQUIRED", `${path}.title`);
    } else {
      areaTitles.set(area.id, area.title);
    }
  });
  const expectedAreaIds = Array.from(
    { length: AREA_COUNT },
    (_, index) => `A${String(index + 1).padStart(2, "0")}`
  );
  for (const expected of expectedAreaIds) {
    if (!areaIds.includes(expected)) {
      error("AREA_ID_MISSING", "$.areas", expected);
    }
  }

  /* Goals */
  const goals = Array.isArray(dataset.goals) ? dataset.goals : [];
  if (goals.length !== GOAL_COUNT) {
    error("GOAL_COUNT", "$.goals", goals.length);
  }
  const requiredFields = [
    "id", "area", "slot", "title", "target", "method", "source",
    "input_mode", "owner", "executor", "due", "bucket_ids", "privacy",
    "actual", "progress", "status", "weight", "acceptance", "formula", "unit"
  ];
  const goalIds = [];
  const goalById = new Map();
  const slotKeys = new Set();
  const yearSuffix = String(year).slice(-2);

  goals.forEach((goal, index) => {
    const path = `$.goals[${index}]`;
    if (!isObject(goal)) {
      error("GOAL_INVALID", path);
      return;
    }
    for (const field of requiredFields) {
      if (!(field in goal)) {
        error("GOAL_FIELD_MISSING", `${path}.${field}`, field);
      }
    }
    const id = String(goal.id ?? "");
    if (!GOAL_ID_PATTERN.test(id)) {
      error("GOAL_ID_INVALID", `${path}.id`, goal.id ?? null);
    } else {
      if (id.slice(1, 3) !== yearSuffix) {
        error("GOAL_ID_YEAR_MISMATCH", `${path}.id`, id);
      }
      if (goalIds.includes(id)) {
        error("GOAL_ID_DUPLICATE", `${path}.id`, id);
      }
      goalIds.push(id);
      goalById.set(id, goal);
    }
    if (!Number.isInteger(goal.area) || goal.area < 1 || goal.area > AREA_COUNT) {
      error("GOAL_AREA_INVALID", `${path}.area`, goal.area ?? null);
    }
    if (!Number.isInteger(goal.slot) || goal.slot < 1 || goal.slot > SLOTS_PER_AREA) {
      error("GOAL_SLOT_INVALID", `${path}.slot`, goal.slot ?? null);
    }
    if (Number.isInteger(goal.area) && Number.isInteger(goal.slot)) {
      const key = `${goal.area}-${goal.slot}`;
      if (slotKeys.has(key)) {
        error("GOAL_SLOT_DUPLICATE", `${path}.slot`, key);
      }
      slotKeys.add(key);
    }
    if (!isText(goal.title)) {
      error("GOAL_TITLE_REQUIRED", `${path}.title`);
    }
    if (!isFiniteNumber(goal.target)) {
      error("GOAL_TARGET_INVALID", `${path}.target`, goal.target ?? null);
    }
    if (!Object.values(METHOD).includes(goal.method)) {
      error("GOAL_METHOD_INVALID", `${path}.method`, goal.method ?? null);
    }
    if (!Object.values(UNIT).includes(goal.unit)) {
      error("GOAL_UNIT_INVALID", `${path}.unit`, goal.unit ?? null);
    }
    if (!Object.values(INPUT_MODE).includes(goal.input_mode)) {
      error("GOAL_INPUT_MODE_INVALID", `${path}.input_mode`, goal.input_mode ?? null);
    }
    if (!Object.values(PRIVACY).includes(goal.privacy)) {
      error("GOAL_PRIVACY_INVALID", `${path}.privacy`, goal.privacy ?? null);
    } else if (goal.privacy === PRIVACY.PUBLIC) {
      warn("GOAL_MARKED_PUBLIC", `${path}.privacy`, id);
    }
    if (!roleNames.has(goal.owner)) {
      error("GOAL_OWNER_UNKNOWN", `${path}.owner`, goal.owner ?? null);
    }
    if (!roleNames.has(goal.executor)) {
      error("GOAL_EXECUTOR_UNKNOWN", `${path}.executor`, goal.executor ?? null);
    }
    if (
      goal.implementation_owner !== null &&
      goal.implementation_owner !== undefined &&
      !roleNames.has(goal.implementation_owner)
    ) {
      error("GOAL_IMPLEMENTATION_OWNER_UNKNOWN", `${path}.implementation_owner`, goal.implementation_owner);
    }
    if (!DATE_PATTERN.test(String(goal.due ?? "")) ||
      String(goal.due).slice(0, 4) !== String(year)) {
      error("GOAL_DUE_INVALID", `${path}.due`, goal.due ?? null);
    }
    if (!isFiniteNumber(goal.weight) || goal.weight < 0) {
      error("GOAL_WEIGHT_INVALID", `${path}.weight`, goal.weight ?? null);
    } else if (goal.method === METHOD.STRETCH && goal.weight !== 0) {
      warn("STRETCH_WEIGHT_NOT_ZERO", `${path}.weight`, goal.weight);
    } else if (goal.method !== METHOD.STRETCH && goal.weight === 0) {
      warn("NON_STRETCH_WEIGHT_ZERO", `${path}.weight`, id);
    }
    if (!Array.isArray(goal.bucket_ids)) {
      error("GOAL_BUCKETS_INVALID", `${path}.bucket_ids`);
    } else {
      if (!goal.bucket_ids.length) {
        warn("GOAL_UNMAPPED", `${path}.bucket_ids`, id);
      }
      for (const bucketId of goal.bucket_ids) {
        if (!BUCKET_ID_PATTERN.test(String(bucketId))) {
          error("BUCKET_ID_INVALID", `${path}.bucket_ids`, bucketId);
        }
      }
    }
    if (!(goal.source in (dataset.sources ?? {}))) {
      error("GOAL_SOURCE_UNKNOWN", `${path}.source`, goal.source ?? null);
    }
    if (!isText(goal.acceptance)) {
      error("GOAL_ACCEPTANCE_REQUIRED", `${path}.acceptance`);
    }
    if (!isText(goal.formula)) {
      error("GOAL_FORMULA_REQUIRED", `${path}.formula`);
    }
    if (!Object.values(GOAL_STATUS).includes(goal.status)) {
      error("GOAL_STATUS_INVALID", `${path}.status`, goal.status ?? null);
    }
    if (goal.actual !== null && goal.actual !== undefined) {
      warn("INITIAL_ACTUAL_NOT_NULL", `${path}.actual`, id);
    }
    if (goal.progress !== null && goal.progress !== undefined) {
      warn("INITIAL_PROGRESS_NOT_NULL", `${path}.progress`, id);
    }
    if (goal.baseline !== undefined && goal.baseline !== null) {
      warn("INITIAL_BASELINE_NOT_NULL", `${path}.baseline`, id);
    }
  });

  for (let area = 1; area <= AREA_COUNT; area++) {
    for (let slot = 1; slot <= SLOTS_PER_AREA; slot++) {
      if (!slotKeys.has(`${area}-${slot}`)) {
        error("GOAL_SLOT_MISSING", "$.goals", `area ${area} slot ${slot}`);
      }
    }
  }

  /* Buckets and two-way links */
  const buckets = Array.isArray(dataset.buckets) ? dataset.buckets : [];
  if (buckets.length !== BUCKET_COUNT) {
    error("BUCKET_COUNT", "$.buckets", buckets.length);
  }
  const bucketById = new Map();
  buckets.forEach((bucket, index) => {
    const path = `$.buckets[${index}]`;
    if (!isObject(bucket)) {
      error("BUCKET_INVALID", path);
      return;
    }
    if (!BUCKET_ID_PATTERN.test(String(bucket.id ?? ""))) {
      error("BUCKET_ID_INVALID", `${path}.id`, bucket.id ?? null);
      return;
    }
    if (bucketById.has(bucket.id)) {
      error("BUCKET_ID_DUPLICATE", `${path}.id`, bucket.id);
      return;
    }
    if (!isText(bucket.title)) {
      error("BUCKET_TITLE_REQUIRED", `${path}.title`);
    }
    if (!Array.isArray(bucket.goal_ids)) {
      error("BUCKET_GOALS_INVALID", `${path}.goal_ids`);
      bucketById.set(bucket.id, bucket);
      return;
    }
    for (const goalId of bucket.goal_ids) {
      if (!goalById.has(goalId)) {
        error("BUCKET_GOAL_UNKNOWN", `${path}.goal_ids`, goalId);
        continue;
      }
      const goal = goalById.get(goalId);
      if (!Array.isArray(goal.bucket_ids) || !goal.bucket_ids.includes(bucket.id)) {
        error("LINK_ONE_WAY", `${path}.goal_ids`, `${bucket.id} -> ${goalId}`);
      }
    }
    bucketById.set(bucket.id, bucket);
  });
  for (const goal of goals) {
    if (!Array.isArray(goal?.bucket_ids)) {
      continue;
    }
    for (const bucketId of goal.bucket_ids) {
      if (!bucketById.has(bucketId)) {
        error("GOAL_BUCKET_UNKNOWN", `$.goals.${goal.id}.bucket_ids`, bucketId);
      }
    }
  }

  /* Audit rows */
  const auditChecks = [
    ["old_audit", "destinations"],
    ["new_audit", "destination"]
  ];
  for (const [key, linkField] of auditChecks) {
    const rows = Array.isArray(dataset[key]) ? dataset[key] : [];
    if (rows.length !== AUDIT_ROW_COUNT) {
      error("AUDIT_ROW_COUNT", `$.${key}`, rows.length);
    }
    const refs = new Set();
    rows.forEach((row, index) => {
      const path = `$.${key}[${index}]`;
      if (!isObject(row)) {
        error("AUDIT_ROW_INVALID", path);
        return;
      }
      if (!isText(String(row.ref ?? ""))) {
        error("AUDIT_REF_REQUIRED", `${path}.ref`);
      } else if (refs.has(String(row.ref))) {
        error("AUDIT_REF_DUPLICATE", `${path}.ref`, row.ref);
      } else {
        refs.add(String(row.ref));
      }
      const links = linkField === "destinations"
        ? (Array.isArray(row.destinations) ? row.destinations : [])
        : [row.destination];
      for (const goalId of links) {
        if (!goalById.has(goalId)) {
          error("AUDIT_GOAL_UNKNOWN", `${path}.${linkField}`, goalId ?? null);
        }
      }
    });
  }

  /* Sources */
  const sources = isObject(dataset.sources) ? dataset.sources : {};
  const allowedConnections = Object.values(CONNECTION_STATUS);
  for (const [id, source] of Object.entries(sources)) {
    const path = `$.sources.${id}`;
    if (!isObject(source)) {
      error("SOURCE_INVALID", path);
      continue;
    }
    if (!allowedConnections.includes(source.status)) {
      error("SOURCE_STATUS_INVALID", `${path}.status`, source.status ?? null);
    }
    if (!isText(source.candidate)) {
      error("SOURCE_CANDIDATE_REQUIRED", `${path}.candidate`);
    }
    if (!isText(source.rule)) {
      error("SOURCE_RULE_REQUIRED", `${path}.rule`);
    }
  }
  if (!Object.keys(sources).length) {
    error("SOURCES_REQUIRED", "$.sources");
  }

  /* Roadmap and rules */
  if (!isObject(dataset.roadmap) || !isObject(dataset.roadmap.long_term)) {
    error("ROADMAP_INVALID", "$.roadmap");
  }
  if (!isObject(dataset.rules)) {
    error("RULES_REQUIRED", "$.rules");
  } else {
    for (const role of ["채티", "꼬미", "피클", "사용자"]) {
      if (!isObject(dataset.rules.roles) || !(role in dataset.rules.roles)) {
        error("RULE_ROLE_MISSING", "$.rules.roles", role);
      }
    }
    if (!Array.isArray(dataset.rules.event_schema)) {
      error("EVENT_SCHEMA_REQUIRED", "$.rules.event_schema");
    }
  }

  return {
    ok: errors.length === 0,
    year,
    version: dataset.version ?? null,
    approval: dataset.approval ?? null,
    errors,
    warnings,
    stats: {
      areas: areas.length,
      goals: goals.length,
      buckets: buckets.length,
      goalBucketLinks: goals.reduce(
        (total, goal) => total + (Array.isArray(goal?.bucket_ids) ? goal.bucket_ids.length : 0),
        0
      ),
      bucketGoalLinks: buckets.reduce(
        (total, bucket) => total + (Array.isArray(bucket?.goal_ids) ? bucket.goal_ids.length : 0),
        0
      ),
      oldAuditRows: Array.isArray(dataset.old_audit) ? dataset.old_audit.length : 0,
      newAuditRows: Array.isArray(dataset.new_audit) ? dataset.new_audit.length : 0,
      sources: Object.keys(sources).length,
      roles: roles.length
    }
  };
}

export function assertValidDataset(dataset, options = {}) {
  const report = validateDataset(dataset, options);
  if (!report.ok) {
    const first = report.errors[0];
    const error = new Error(`MANDALART_INVALID:${first.code}`);
    error.code = first.code;
    error.path = first.path;
    error.report = report;
    throw error;
  }
  return report;
}

/* ---------------------------------------------------------------------------
 * Indexes and 9x9 grid
 * ------------------------------------------------------------------------- */

export function buildIndexes(dataset) {
  const goalById = new Map();
  const goalsByArea = new Map();
  const bucketById = new Map();
  const bucketsByGoal = new Map();
  const goalsByBucket = new Map();

  for (const goal of dataset.goals ?? []) {
    goalById.set(goal.id, goal);
    if (!goalsByArea.has(goal.area)) {
      goalsByArea.set(goal.area, []);
    }
    goalsByArea.get(goal.area).push(goal);
  }
  for (const areaGoals of goalsByArea.values()) {
    areaGoals.sort((a, b) => a.slot - b.slot);
  }
  for (const bucket of dataset.buckets ?? []) {
    bucketById.set(bucket.id, bucket);
    goalsByBucket.set(bucket.id, [...(bucket.goal_ids ?? [])]);
  }
  for (const goal of dataset.goals ?? []) {
    bucketsByGoal.set(goal.id, [...(goal.bucket_ids ?? [])]);
  }
  return { goalById, goalsByArea, bucketById, bucketsByGoal, goalsByBucket };
}

/**
 * Traditional 9x9 mandalart grid.
 * - center block (1,1) carries the center goal in its middle cell and the
 *   8 area titles around it; those labels are NOT goals.
 * - the other 8 blocks each carry one area title in the middle and that
 *   area's 8 goals around it (slot order = SLOT_POSITIONS).
 */
export function buildGrid(dataset) {
  const { goalsByArea } = buildIndexes(dataset);
  const areas = dataset.areas ?? [];
  const rows = Array.from({ length: 9 }, () =>
    Array.from({ length: 9 }, () => ({ kind: "empty", text: null }))
  );
  const blocks = [];

  const outerPositions = [
    [0, 0], [0, 1], [0, 2],
    [1, 0], [1, 2],
    [2, 0], [2, 1], [2, 2]
  ];

  areas.forEach((area, index) => {
    const [blockRow, blockCol] = outerPositions[index];
    const areaGoals = goalsByArea.get(index + 1) ?? [];
    blocks.push({
      areaId: area.id,
      areaTitle: area.title,
      row: blockRow,
      col: blockCol,
      goals: areaGoals.map(goal => ({
        id: goal.id,
        slot: goal.slot,
        title: goal.title
      }))
    });
    rows[blockRow * 3 + 1][blockCol * 3 + 1] = {
      kind: "area-title",
      areaId: area.id,
      text: area.title
    };
    SLOT_POSITIONS.forEach(([r, c], slotIndex) => {
      const goal = areaGoals[slotIndex] ?? null;
      rows[blockRow * 3 + r][blockCol * 3 + c] = goal
        ? {
          kind: "goal",
          areaId: area.id,
          goalId: goal.id,
          slot: goal.slot,
          text: goal.title
        }
        : { kind: "empty", areaId: area.id, slot: slotIndex + 1, text: null };
    });
  });

  /* Center block: ring labels follow area order, middle cell is the vision. */
  SLOT_POSITIONS.forEach(([r, c], index) => {
    const area = areas[index] ?? null;
    rows[3 + r][3 + c] = area
      ? { kind: "area-label", areaId: area.id, text: area.title }
      : { kind: "empty", text: null };
  });
  rows[4][4] = { kind: "center", text: dataset.vision ?? null };

  return {
    year: dataset.year,
    vision: dataset.vision ?? null,
    areas: areas.map((area, index) => ({
      id: area.id,
      title: area.title,
      blockRow: outerPositions[index][0],
      blockCol: outerPositions[index][1]
    })),
    blocks,
    rows
  };
}

/* ---------------------------------------------------------------------------
 * Verified events
 * ------------------------------------------------------------------------- */

/**
 * Normalize metric events.
 * - keeps verified events only
 * - drops events outside the year and events whose period has not started
 * - de-duplicates by source_id + source_record_id + metric + period
 *   (an event may be linked to several goals without being counted twice)
 */
export function normalizeEvents(events, options = {}) {
  const year = Number.isInteger(options.year) ? options.year : DEFAULT_YEAR;
  const now = isFiniteNumber(options.now) ? options.now : Date.now();
  const items = [];
  const rejected = [];

  if (!Array.isArray(events)) {
    return { year, items, rejected };
  }

  const canonical = new Map();

  events.forEach((event, index) => {
    if (!isObject(event)) {
      rejected.push({ index, code: "INVALID_EVENT" });
      return;
    }
    if (event.verification_status !== VERIFICATION_STATUS.VERIFIED) {
      rejected.push({ index, code: "NOT_VERIFIED" });
      return;
    }
    if (!isText(event.goal_id) || !isText(event.source_id) ||
      !isText(String(event.source_record_id ?? ""))) {
      rejected.push({ index, code: "INVALID_EVENT" });
      return;
    }
    if (!isFiniteNumber(event.value)) {
      rejected.push({ index, code: "INVALID_VALUE" });
      return;
    }
    const period = parsePeriod(event.period);
    if (!period) {
      rejected.push({ index, code: "INVALID_PERIOD" });
      return;
    }
    if (period.year !== year) {
      rejected.push({ index, code: "OUT_OF_YEAR" });
      return;
    }
    if (period.start > now) {
      rejected.push({ index, code: "FUTURE_PERIOD" });
      return;
    }
    const metric = isText(event.metric) ? String(event.metric) : "value";
    const key = [
      event.source_id,
      String(event.source_record_id),
      metric,
      String(event.period)
    ].join("|");
    const record = canonical.get(key);
    if (!record) {
      canonical.set(key, {
        eventId: isText(event.event_id) ? event.event_id : null,
        sourceId: event.source_id,
        sourceRecordId: String(event.source_record_id),
        metric,
        period: String(event.period),
        periodInfo: period,
        value: event.value,
        unit: isText(event.unit) ? event.unit : null,
        actor: isText(event.actor) ? String(event.actor) : null,
        observedAt: isText(event.observed_at) ? event.observed_at : null,
        verifiedAt: isText(event.verified_at) ? event.verified_at : null,
        goalIds: [event.goal_id]
      });
      return;
    }
    if (!record.goalIds.includes(event.goal_id)) {
      record.goalIds.push(event.goal_id);
    }
  });

  for (const record of canonical.values()) {
    items.push({
      ...record,
      closed: record.periodInfo.end <= now,
      boundary: record.periodInfo.kind === "week"
        ? !weekInsideYear(record.periodInfo, year)
        : false
    });
  }
  return { year, items, rejected };
}

function eventsForGoal(normalized, goalId) {
  return normalized.items
    .filter(item => item.goalIds.includes(goalId))
    .sort((a, b) => a.periodInfo.start - b.periodInfo.start);
}

function closedOnly(items) {
  return items.filter(item => item.closed);
}

function periodKey(item) {
  return item.period;
}

/* ---------------------------------------------------------------------------
 * Progress
 * ------------------------------------------------------------------------- */

function statusFor(goal, progress, evidence) {
  if (progress === null || progress === undefined) {
    return GOAL_STATUS.UNMEASURED;
  }
  if (progress >= 100) {
    return GOAL_STATUS.ACHIEVED;
  }
  if (
    (goal.method === METHOD.MILESTONE || goal.method === METHOD.VALIDATION) &&
    progress === 0 &&
    evidence?.verified === true
  ) {
    return GOAL_STATUS.VERIFIED_INCOMPLETE;
  }
  return GOAL_STATUS.IN_PROGRESS;
}

function progressResult(goal, patch) {
  return {
    goalId: goal.id,
    method: goal.method,
    unit: goal.unit,
    target: goal.target,
    weight: goal.weight,
    progress: null,
    actual: null,
    status: GOAL_STATUS.UNMEASURED,
    reason: PROGRESS_REASON.NO_VERIFIED_DATA,
    coverage: null,
    expectedPeriods: 0,
    verifiedPeriods: 0,
    provisional: false,
    detail: {},
    ...patch
  };
}

/**
 * Progress for one goal.
 * context = {
 *   events: normalized events (normalizeEvents result) or raw array,
 *   now, year, approvals: { roadmapApproved }, evidence: { [goalId]: {...} },
 *   inputs: { [goalId]: {...} }, connected: boolean
 * }
 */
export function computeGoalProgress(goal, context = {}) {
  const year = Number.isInteger(context.year) ? context.year : DEFAULT_YEAR;
  const now = isFiniteNumber(context.now) ? context.now : Date.now();
  const policy = METHOD_POLICY[goal.method];
  if (!policy) {
    return progressResult(goal, {
      reason: PROGRESS_REASON.FORMULA_NEEDS_REVIEW,
      detail: { unsupportedMethod: goal.method }
    });
  }

  const normalized = context.events && Array.isArray(context.events.items)
    ? context.events
    : normalizeEvents(context.events ?? [], { year, now });
  const goalEvents = eventsForGoal(normalized, goal.id);
  const contribution = contributionOf(goal);
  const allowedEvents = contribution === CONTRIBUTION.USER_ACTION
    ? goalEvents.filter(item => item.actor === null || item.actor === "user")
    : goalEvents;
  const actorExcluded = goalEvents.length - allowedEvents.length;
  const closedEvents = closedOnly(allowedEvents);
  const verifiedPeriods = new Set(closedEvents.map(periodKey)).size;
  const expectedPeriods = policy.mode === "evidence" || policy.period === "year"
    ? elapsedPeriods("year", year, now)
    : elapsedPeriods(policy.period, year, now);
  const coverage = expectedPeriods > 0
    ? roundTo(Math.min(1, verifiedPeriods / expectedPeriods), 4)
    : null;

  const base = { expectedPeriods, verifiedPeriods, coverage, contribution, actorExcluded };

  if (context.connected === false && goalEvents.length === 0) {
    return progressResult(goal, {
      ...base,
      reason: PROGRESS_REASON.NOT_CONNECTED
    });
  }

  if (policy.mode === "evidence") {
    const evidence = context.evidence?.[goal.id] ?? null;
    if (!evidence || evidence.verified !== true) {
      return progressResult(goal, {
        ...base,
        reason: PROGRESS_REASON.EVIDENCE_REQUIRED,
        detail: { required: policy.inputs }
      });
    }
    if (goal.method === METHOD.VALIDATION) {
      const progress = 100;
      return progressResult(goal, {
        ...base,
        progress,
        actual: 1,
        status: statusFor(goal, progress, evidence),
        reason: PROGRESS_REASON.OK
      });
    }
    const complete = evidence.complete === true;
    const progress = complete ? 100 : 0;
    return progressResult(goal, {
      ...base,
      progress,
      actual: complete ? 1 : 0,
      status: statusFor(goal, progress, evidence),
      reason: PROGRESS_REASON.OK
    });
  }

  if (policy.mode === "needs_input") {
    const input = context.inputs?.[goal.id] ?? null;
    if (!input || policy.inputs.some(key => !isFiniteNumber(input[key]))) {
      return progressResult(goal, {
        ...base,
        reason: PROGRESS_REASON.FORMULA_NEEDS_REVIEW,
        detail: { required: policy.inputs }
      });
    }
    if (goal.method === METHOD.RATIO) {
      // The confirmed criterion: ratio needs verified component and total for
      // the same period. An unverified classification or cost allocation stays
      // null instead of producing a plausible number.
      if (input.verified !== true) {
        return progressResult(goal, {
          ...base,
          reason: PROGRESS_REASON.EVIDENCE_REQUIRED,
          detail: { required: [...policy.inputs, "verified"] }
        });
      }
      if (!(input.total > 0) || input.component < 0) {
        return progressResult(goal, {
          ...base,
          reason: PROGRESS_REASON.INVALID_INPUT,
          detail: { note: "total_not_positive" }
        });
      }
      const ratioPercent = (input.component / input.total) * 100;
      const achieved = goal.target > 0 ? (ratioPercent / goal.target) * 100 : null;
      const progress = clampPercent(achieved);
      return progressResult(goal, {
        ...base,
        progress,
        actual: roundTo(ratioPercent, 2),
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        detail: { percentAlreadyScaled: true }
      });
    }
    if (input.monthlyEssentialCost <= 0 || input.liquidAssets < 0) {
      return progressResult(goal, {
        ...base,
        reason: PROGRESS_REASON.INVALID_INPUT,
        detail: { note: "essential_cost_not_positive" }
      });
    }
    const months = input.liquidAssets / input.monthlyEssentialCost;
    const progress = clampPercent(goal.target > 0 ? (months / goal.target) * 100 : null);
    return progressResult(goal, {
      ...base,
      progress,
      actual: roundTo(months, 2),
      status: statusFor(goal, progress),
      reason: PROGRESS_REASON.OK
    });
  }

  if (allowedEvents.length === 0) {
    return progressResult(goal, base);
  }

  const amount = roundTo(
    closedEvents.reduce((total, item) => total + item.value, 0),
    6
  );

  switch (goal.method) {
    case METHOD.SUM:
    case METHOD.STRETCH: {
      const progress = goal.target > 0
        ? clampPercent((amount / goal.target) * 100)
        : null;
      return progressResult(goal, {
        ...base,
        progress,
        actual: amount,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        detail: { events: closedEvents.length }
      });
    }
    case METHOD.VERIFIED_COUNT: {
      const count = closedEvents.length;
      const progress = goal.target > 0
        ? clampPercent((count / goal.target) * 100)
        : null;
      return progressResult(goal, {
        ...base,
        progress,
        actual: count,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK
      });
    }
    case METHOD.ACTIVE: {
      const latest = closedEvents[closedEvents.length - 1];
      const progress = goal.target > 0
        ? clampPercent((latest.value / goal.target) * 100)
        : null;
      return progressResult(goal, {
        ...base,
        progress,
        actual: latest.value,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        detail: { period: latest.period }
      });
    }
    case METHOD.STREAK3: {
      const months = closedEvents.map(item => ({ period: item.period, value: item.value }));
      let longest = 0;
      let current = 0;
      for (const month of months) {
        if (month.value >= goal.target) {
          current++;
          longest = Math.max(longest, current);
        } else {
          current = 0;
        }
      }
      const required = 3;
      const progress = clampPercent((Math.min(longest, required) / required) * 100);
      return progressResult(goal, {
        ...base,
        progress,
        actual: longest,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        detail: { longestStreakMonths: longest, requiredMonths: required }
      });
    }
    case METHOD.Q4_MONTHLY_MIN: {
      const q4Months = closedEvents.filter(item => {
        const month = item.periodInfo.month;
        return month >= 10 && month <= 12;
      });
      if (!q4Months.length) {
        return progressResult(goal, base);
      }
      const minimum = Math.min(...q4Months.map(item => item.value));
      const progress = goal.target > 0
        ? clampPercent((minimum / goal.target) * 100)
        : null;
      return progressResult(goal, {
        ...base,
        progress,
        actual: minimum,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        provisional: q4Months.length < 3,
        detail: { q4ClosedMonths: q4Months.length }
      });
    }
    case METHOD.LOWER: {
      const observed = median(closedEvents.map(item => item.value));
      if (observed === null) {
        return progressResult(goal, base);
      }
      let progress;
      if (observed <= 0) {
        progress = 100;
      } else {
        progress = clampPercent((goal.target / observed) * 100);
      }
      return progressResult(goal, {
        ...base,
        progress,
        actual: observed,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        detail: { samples: closedEvents.length, median: observed }
      });
    }
    case METHOD.MILESTONE:
    case METHOD.VALIDATION:
      return progressResult(goal, {
        ...base,
        reason: PROGRESS_REASON.EVIDENCE_REQUIRED
      });
    case METHOD.RATIO:
    case METHOD.RESERVE_MONTHS:
      return progressResult(goal, {
        ...base,
        reason: PROGRESS_REASON.FORMULA_NEEDS_REVIEW,
        detail: { required: policy.inputs }
      });
    case METHOD.MONTHLY: {
      const approved = context.approvals?.roadmapApproved === true;
      const months = new Set(closedEvents.map(item => item.periodInfo.month)).size;
      const progress = clampPercent((approved ? 50 : 0) + (Math.min(months, 12) / 12) * 50);
      return progressResult(goal, {
        ...base,
        progress,
        actual: months,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        provisional: !approved || months < 12,
        detail: { roadmapApproved: approved, recordedMonths: months }
      });
    }
    case METHOD.QUARTERLY: {
      const approved = context.approvals?.roadmapApproved === true;
      const quarters = new Set(
        closedEvents
          .filter(item => item.periodInfo.end <= now)
          .map(item => item.periodInfo.quarter
            ?? Math.floor((item.periodInfo.month - 1) / 3) + 1)
      ).size;
      const progress = clampPercent((approved ? 50 : 0) + (Math.min(quarters, 4) / 4) * 50);
      return progressResult(goal, {
        ...base,
        progress,
        actual: quarters,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        provisional: !approved || quarters < 4,
        detail: { roadmapApproved: approved, completedQuarters: quarters }
      });
    }
    case METHOD.WEEKLY_COUNT:
    case METHOD.WEEKLY_HOURS: {
      // Confirmed criterion: target is the weekly threshold (hours or count per
      // week), and progress is met weeks over observed closed weeks.
      const observedWeeks = expectedPeriods;
      if (!observedWeeks) {
        return progressResult(goal, base);
      }
      const threshold = goal.target;
      const metWeeks = new Set(
        closedEvents
          .filter(item => !item.boundary && item.value >= threshold)
          .map(item => item.period)
      ).size;
      const progress = clampPercent((metWeeks / observedWeeks) * 100);
      return progressResult(goal, {
        ...base,
        progress,
        actual: metWeeks,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        provisional: metWeeks < observedWeeks,
        detail: {
          metWeeks,
          observedWeeks,
          weeklyThreshold: threshold,
          targetSemantics: "per_week_threshold"
        }
      });
    }
    case METHOD.DAILY_HOURS: {
      const observedDays = expectedPeriods;
      if (!observedDays) {
        return progressResult(goal, base);
      }
      const metDays = new Set(
        closedEvents
          .filter(item => item.value >= goal.target)
          .map(item => item.period)
      ).size;
      const progress = clampPercent((metDays / observedDays) * 100);
      return progressResult(goal, {
        ...base,
        progress,
        actual: metDays,
        status: statusFor(goal, progress),
        reason: PROGRESS_REASON.OK,
        detail: { metDays, observedDays }
      });
    }
    default:
      return progressResult(goal, {
        ...base,
        reason: PROGRESS_REASON.FORMULA_NEEDS_REVIEW
      });
  }
}

export function aggregateProgress(results) {
  const eligible = results.filter(result => result.weight !== 0);
  const measured = eligible.filter(result => result.progress !== null);
  const score = mean(measured.map(result => result.progress));
  const coverage = eligible.length ? measured.length / eligible.length : null;
  const expectedPeriods = eligible.reduce(
    (total, result) => total + (result.expectedPeriods ?? 0),
    0
  );
  const verifiedPeriods = eligible.reduce(
    (total, result) => total + (result.verifiedPeriods ?? 0),
    0
  );
  const verifiedCoverage = expectedPeriods
    ? Math.min(1, verifiedPeriods / expectedPeriods)
    : 0;
  return {
    score: score === null ? null : roundTo(score, 2),
    coverage: coverage === null ? null : roundTo(coverage, 4),
    verifiedCoverage: roundTo(verifiedCoverage, 4),
    measuredGoals: measured.length,
    eligibleGoals: eligible.length,
    excludedStretchGoals: results.length - eligible.length,
    verifiedPeriods,
    expectedPeriods,
    provisional: measured.length !== eligible.length,
    complete: eligible.length > 0 &&
      measured.length === eligible.length &&
      eligible.every(result => result.progress >= 100)
  };
}

/* ---------------------------------------------------------------------------
 * DATA-01 registry bridge
 * The village already keeps a source registry (DATA-01). Instead of creating a
 * second source list, the Mandalart dataset maps its own sources onto it.
 * ------------------------------------------------------------------------- */

/** Map a DATA-01 SOURCE_STATUS value onto a connection status. */
export function connectionFromRegistryStatus(status) {
  switch (status) {
    case "available":
      return CONNECTION_STATUS.CONNECTED;
    case "stale":
      return CONNECTION_STATUS.CANDIDATE_VERIFIED;
    case "unknown":
      return CONNECTION_STATUS.NEEDS_BINDING;
    case "error":
    case "disabled":
      return CONNECTION_STATUS.NOT_CONNECTED;
    default:
      return CONNECTION_STATUS.NEEDS_BINDING;
  }
}

/** Which goals read from each source, for DATA-01 register({ goalIds }). */
export function sourceGoalIndex(dataset) {
  const index = {};
  for (const goal of dataset.goals ?? []) {
    if (!isText(goal?.source)) {
      continue;
    }
    if (!index[goal.source]) {
      index[goal.source] = [];
    }
    index[goal.source].push(goal.id);
  }
  return index;
}

/** Overlay live DATA-01 registry statuses without mutating the dataset. */
export function withRegistryStatuses(dataset, statuses) {
  if (!isObject(statuses)) {
    return dataset;
  }
  const sources = {};
  for (const [id, source] of Object.entries(dataset.sources ?? {})) {
    const status = statuses[id];
    sources[id] = status
      ? { ...source, status: connectionFromRegistryStatus(status) }
      : source;
  }
  return { ...dataset, sources };
}

/* ---------------------------------------------------------------------------
 * Views
 * ------------------------------------------------------------------------- */

function connectionOf(dataset) {
  const sources = Object.values(dataset.sources ?? {});
  const required = sources.filter(source => source.status !== CONNECTION_STATUS.MANUAL);
  const connected = required.filter(source => source.status === CONNECTION_STATUS.CONNECTED);
  let dataIntegration = DATA_INTEGRATION.NOT_CONNECTED;
  if (connected.length === required.length && required.length > 0) {
    dataIntegration = DATA_INTEGRATION.CONNECTED;
  } else if (connected.length > 0) {
    dataIntegration = DATA_INTEGRATION.PARTIAL;
  }
  return {
    dataIntegration,
    sources: Object.entries(dataset.sources ?? {}).map(([id, source]) => ({
      id,
      status: source.status
    }))
  };
}

/**
 * Private view for the authenticated dashboard.
 * Contains goal titles and targets, so it must never be published.
 */
export function buildLifePlannerView(dataset, context = {}) {
  const source = withRegistryStatuses(dataset, context.registryStatuses);
  const now = isFiniteNumber(context.now) ? context.now : Date.now();
  const year = Number.isInteger(context.year) ? context.year : source.year;
  const events = context.events && Array.isArray(context.events.items)
    ? context.events
    : normalizeEvents(context.events ?? [], { year, now });
  const connection = connectionOf(source);
  const connected = connection.dataIntegration !== DATA_INTEGRATION.NOT_CONNECTED;

  const results = (dataset.goals ?? []).map(goal =>
    computeGoalProgress(goal, {
      ...context,
      events,
      now,
      year,
      connected
    })
  );
  const resultById = new Map(results.map(result => [result.goalId, result]));
  const { goalsByArea } = buildIndexes(dataset);

  const areas = (dataset.areas ?? []).map((area, index) => {
    const areaResults = (goalsByArea.get(index + 1) ?? [])
      .map(goal => resultById.get(goal.id))
      .filter(Boolean);
    return {
      id: area.id,
      title: area.title,
      ...aggregateProgress(areaResults),
      goals: areaResults.map(result => result.goalId)
    };
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    year,
    datasetVersion: dataset.version ?? null,
    approval: dataset.approval ?? null,
    vision: dataset.vision ?? null,
    timezone: dataset.timezone ?? null,
    grid: buildGrid(dataset),
    areas,
    goals: (dataset.goals ?? []).map(goal => {
      const result = resultById.get(goal.id);
      return {
        id: goal.id,
        area: goal.area,
        slot: goal.slot,
        title: goal.title,
        target: goal.target,
        unit: goal.unit,
        method: goal.method,
        owner: goal.owner,
        executor: goal.executor,
        implementationOwner: goal.implementation_owner ?? null,
        due: goal.due,
        privacy: goal.privacy,
        weight: goal.weight,
        bucketIds: [...(goal.bucket_ids ?? [])],
        status: result.status,
        progress: result.progress,
        actual: result.actual,
        coverage: result.coverage,
        reason: result.reason,
        provisional: result.provisional,
        contribution: result.contribution ?? null,
        actorExcluded: result.actorExcluded ?? 0
      };
    }),
    buckets: (dataset.buckets ?? []).map(bucket => ({
      id: bucket.id,
      title: bucket.title,
      goalIds: [...(bucket.goal_ids ?? [])]
    })),
    roadmap: copy(dataset.roadmap ?? {}),
    sources: connection.sources,
    dataIntegration: connection.dataIntegration,
    overall: aggregateProgress(results),
    eventSummary: {
      accepted: events.items.length,
      rejected: events.rejected.length,
      boundaryExcluded: events.items.filter(item => item.boundary).length
    }
  };
}

/**
 * Public projection.
 * Only identifiers, counts and rounded progress are exposed: no goal titles,
 * targets, actuals, bucket titles, sources or roadmap figures.
 * Personal achievement aggregates stay hidden unless the caller explicitly
 * passes exposeProgress: true for a synthetic or approved-public dataset.
 */
export function createPublicView(view, options = {}) {
  const exposeProgress = options.exposeProgress === true;
  const overall = view.overall ?? null;
  return {
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    year: view.year,
    areaCount: (view.areas ?? []).length,
    goalCount: (view.goals ?? []).length,
    progressExposed: exposeProgress,
    areas: (view.areas ?? []).map(area => ({
      id: area.id,
      progress: exposeProgress && area.score !== null
        ? Math.round(area.score)
        : null,
      measuredGoals: exposeProgress ? area.measuredGoals : null,
      goalCount: area.goals.length
    })),
    overall: overall
      ? {
        score: exposeProgress && overall.score !== null
          ? Math.round(overall.score)
          : null,
        coverage: exposeProgress ? overall.coverage : null,
        verifiedCoverage: overall.verifiedCoverage,
        complete: overall.complete
      }
      : null,
    dataIntegration: view.dataIntegration ?? DATA_INTEGRATION.NOT_CONNECTED,
    growth: computeGrowthLevel(overall)
  };
}

/**
 * AI Village growth from verified progress only (spec 6).
 * Task volume or token usage never raises the level.
 */
export function computeGrowthLevel(overall, options = {}) {
  if (!overall || overall.verifiedCoverage === 0 || overall.verifiedCoverage === null) {
    return { level: 1, basis: "structure_only", verified: false, proposed: true };
  }
  const verified = (overall.verifiedCoverage ?? 0) > 0;
  if ((overall.verifiedCoverage ?? 0) < 0.5) {
    return { level: 2, basis: "operating_verified", verified, proposed: true };
  }
  if ((overall.verifiedCoverage ?? 0) < 1) {
    return { level: 3, basis: "automation_verified", verified, proposed: true };
  }
  if ((overall.score ?? 0) >= 80) {
    const previous = options.previousYearScore;
    if (isFiniteNumber(previous) && previous >= 80) {
      return { level: 5, basis: "sustained_operation", verified, proposed: true };
    }
    return { level: 4, basis: "outcome_verified", verified, proposed: true };
  }
  return { level: 3, basis: "automation_verified", verified, proposed: true };
}

/* ---------------------------------------------------------------------------
 * Approval record (private governance file, never committed)
 * ------------------------------------------------------------------------- */

const SHA256_PATTERN = /^[0-9a-f]{64}$/;

/**
 * Build an immutable approval record: the approval message plus the SHA-256 of
 * the exact dataset file that was approved. Store it outside this repository.
 */
export function createApprovalRecord(input = {}) {
  const datasetVersion = String(input.datasetVersion ?? "").trim();
  const datasetHash = String(input.datasetHash ?? "").trim().toLowerCase();
  const approvalMessage = String(input.approvalMessage ?? "").trim();
  const approvedAt = String(input.approvedAt ?? "").trim();
  if (!datasetVersion) {
    throw new Error("APPROVAL_VERSION_REQUIRED");
  }
  if (!SHA256_PATTERN.test(datasetHash)) {
    throw new Error("APPROVAL_HASH_INVALID");
  }
  if (!approvalMessage) {
    throw new Error("APPROVAL_MESSAGE_REQUIRED");
  }
  if (!approvedAt || !Number.isFinite(Date.parse(approvedAt))) {
    throw new Error("APPROVAL_TIME_INVALID");
  }
  const approval = input.approval ?? "pending";
  if (!["pending", "approved", "rejected"].includes(approval)) {
    throw new Error("APPROVAL_STATE_INVALID");
  }
  return deepFreeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    datasetVersion,
    datasetHash,
    approval,
    approver: String(input.approver ?? "사용자"),
    approvedAt,
    approvalMessage
  });
}

/** Check that an approval record belongs to this exact dataset file. */
export function verifyApprovalRecord(record, datasetHash) {
  if (!isObject(record) || !SHA256_PATTERN.test(String(datasetHash ?? "").toLowerCase())) {
    return false;
  }
  return String(record.datasetHash).toLowerCase() === String(datasetHash).toLowerCase();
}

/* ---------------------------------------------------------------------------
 * Year registry (2028+ expands by adding a yearly dataset only)
 * ------------------------------------------------------------------------- */

export function createYearRegistry() {
  const store = new Map();
  const approvals = new Map();

  function register(dataset, options = {}) {
    const report = validateDataset(dataset);
    if (!report.ok) {
      const first = report.errors[0];
      const error = new Error(`MANDALART_INVALID:${first.code}`);
      error.code = first.code;
      error.report = report;
      throw error;
    }
    const year = dataset.year;
    const revision = isText(options.revision)
      ? options.revision
      : `r${(store.get(year)?.length ?? 0) + 1}`;
    const revisions = store.get(year) ?? [];
    const existing = revisions.find(entry => entry.revision === revision);
    if (existing) {
      if (JSON.stringify(existing.dataset) !== JSON.stringify(dataset)) {
        throw new Error("MANDALART_REVISION_CONFLICT");
      }
      return existing;
    }
    const entry = {
      year,
      revision,
      dataset: deepFreeze(copy(dataset)),
      registeredAt: isFiniteNumber(options.now)
        ? new Date(options.now).toISOString()
        : new Date().toISOString()
    };
    revisions.push(entry);
    store.set(year, revisions);
    return entry;
  }

  function get(year) {
    const revisions = store.get(year);
    return revisions?.length ? revisions[revisions.length - 1].dataset : null;
  }

  function history(year) {
    return (store.get(year) ?? []).map(entry => {
      const approval = approvals.get(`${year}:${entry.revision}`);
      return {
        year: entry.year,
        revision: entry.revision,
        registeredAt: entry.registeredAt,
        approval: approval?.state ?? entry.dataset.approval,
        datasetHash: approval?.datasetHash ?? null,
        approvalMessage: approval?.approvalMessage ?? null,
        approvedAt: approval?.approvedAt ?? null
      };
    });
  }

  function setApproval(year, revision, state, details = {}) {
    const entry = (store.get(year) ?? []).find(item => item.revision === revision);
    if (!entry) {
      throw new Error("MANDALART_REVISION_NOT_FOUND");
    }
    if (!["pending", "approved", "rejected"].includes(state)) {
      throw new Error("MANDALART_APPROVAL_INVALID");
    }
    const datasetHash = details.datasetHash === undefined
      ? null
      : String(details.datasetHash).toLowerCase();
    if (datasetHash !== null && !SHA256_PATTERN.test(datasetHash)) {
      throw new Error("APPROVAL_HASH_INVALID");
    }
    approvals.set(`${year}:${revision}`, {
      state,
      datasetHash,
      approvalMessage: details.approvalMessage ?? null,
      approvedAt: details.approvedAt ?? null
    });
    return history(year);
  }

  return Object.freeze({
    register,
    get,
    history,
    setApproval,
    years: () => sortedUnique([...store.keys()], (a, b) => a - b),
    latest: () => {
      const years = sortedUnique([...store.keys()], (a, b) => a - b);
      return years.length ? get(years[years.length - 1]) : null;
    }
  });
}
