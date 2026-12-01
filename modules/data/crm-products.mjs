
/**
 * Pickle AI Village
 * DATA-04-B | CRM product intelligence
 * Version: 0.1.0
 *
 * Read-only product analysis.
 * No network, persistence or external dependencies.
 * Private URLs are used internally for matching only.
 */

import {
  normalizeAmount,
  normalizeRate,
  normalizeLinks
} from "./crm.mjs";

export const SCHEMA_VERSION = "0.1.0";

export const CONDITION_HEADERS = Object.freeze([
  "확인일시",
  "상품·옵션",
  "CRM URL",
  "판매가",
  "요율",
  "건당예상리워드",
  "자료기준일시",
  "출처",
  "확인상태",
  "변경내용"
]);

export const KEYWORD_HEADERS = Object.freeze([
  "사용여부",
  "카테고리",
  "제품명",
  "CRM URL",
  "유관키워드",
  "키워드유형",
  "매칭강도",
  "메모"
]);

export const ELIGIBILITY = Object.freeze({
  ELIGIBLE: "eligible",
  REVIEW_REQUIRED: "review_required",
  EXCLUDED: "excluded"
});

export const SORT_MODES = Object.freeze([
  "expected_reward",
  "historical_reward",
  "historical_quantity",
  "legacy_score"
]);

const ACCOUNTS = ["beauty", "living"];

const text = value =>
  String(value ?? "").trim();

const optional = value =>
  text(value) || null;

const copy = value =>
  JSON.parse(JSON.stringify(value));

const DAY_MS = 86400000;

function requireAccount(account) {
  if (!ACCOUNTS.includes(account)) {
    throw new Error("INVALID_ACCOUNT");
  }
}

function verifyHeaders(rows, expected) {
  if (
    !Array.isArray(rows) ||
    !Array.isArray(rows[0])
  ) {
    throw new Error("INVALID_TABLE");
  }

  expected.forEach((header, index) => {
    if (text(rows[0][index]) !== header) {
      throw new Error("HEADER_MISMATCH");
    }
  });
}

function blankRow(row) {
  return row.every(value =>
    value == null || text(value) === ""
  );
}

/**
 * Strict date parsing.
 * Sheet dates without timezone use KST.
 * Numeric Sheets serials are not supported here.
 */
function parseTimestamp(value) {
  const raw = text(value);

  if (!raw || raw === "-") return null;

  const match = raw.match(
    /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?(Z|[+-]\d{2}:\d{2})?$/
  );

  if (!match) {
    throw new Error("INVALID_TIMESTAMP");
  }

  const [
    , year, month, day,
    hour = "0",
    minute = "0",
    second = "0",
    fraction = "0",
    zone
  ] = match;

  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const h = Number(hour);
  const min = Number(minute);
  const sec = Number(second);

  const ms = Number(
    fraction.padEnd(3, "0")
  );

  const local = Date.UTC(
    y, m - 1, d, h, min, sec, ms
  );

  const check = new Date(local);

  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d ||
    check.getUTCHours() !== h ||
    check.getUTCMinutes() !== min ||
    check.getUTCSeconds() !== sec
  ) {
    throw new Error("INVALID_TIMESTAMP");
  }

  let offsetMinutes = 540;

  if (zone === "Z") {
    offsetMinutes = 0;
  } else if (zone) {
    const zh = Number(zone.slice(1, 3));
    const zm = Number(zone.slice(4, 6));

    if (zh > 23 || zm > 59) {
      throw new Error("INVALID_TIMESTAMP");
    }

    offsetMinutes =
      (zone[0] === "-" ? -1 : 1) *
      (zh * 60 + zm);
  }

  return new Date(
    local - offsetMinutes * 60000
  ).toISOString();
}

/**
 * Exact URL identity.
 * Do not strip query parameters or
 * merge different affiliate links.
 */
function urlKey(value) {
  const raw = text(value);

  if (!raw) return null;

  try {
    const url = new URL(raw);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password
    ) {
      return null;
    }

    return raw;

  } catch {
    return null;
  }
}

function keywordKey(value) {
  return text(value)
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s+/g, "");
}

function splitKeywords(value) {
  return [...new Set(
    text(value)
      .split(/[,;|\n]+/)
      .map(item => item.trim())
      .filter(Boolean)
  )];
}

function addIssue(issues, code, rowNumber) {
  issues.push({ code, rowNumber });
}

function rewardFor(price, rate) {
  return price === null || rate === null
    ? null
    : price * rate;
}

function amountEqual(a, b) {
  return (
    a !== null &&
    b !== null &&
    Math.abs(a - b) < 0.000001
  );
}

/**
 * Internal parser.
 * URL identity never leaves the public
 * analysis result.
 */
function parseConditions(
  rows,
  now,
  verifiedStatuses
) {
  verifyHeaders(
    rows,
    CONDITION_HEADERS
  );

  const records = [];
  const issues = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];

    if (!Array.isArray(row)) {
      addIssue(
        issues,
        "INVALID_ROW",
        i + 1
      );
      continue;
    }

    if (blankRow(row)) continue;

    try {
      const checkedAt =
        parseTimestamp(row[0]);

      const dataAsOf =
        parseTimestamp(row[6]);

      const url = urlKey(row[2]);

      const price =
        normalizeAmount(row[3]);

      const rate =
        normalizeRate(row[4]);

      const reportedReward =
        normalizeAmount(row[5]);

      if (!checkedAt) {
        throw new Error(
          "CHECK_TIMESTAMP_REQUIRED"
        );
      }

      if (
        Date.parse(checkedAt) > now ||
        (
          dataAsOf &&
          Date.parse(dataAsOf) > now
        )
      ) {
        throw new Error(
          "FUTURE_CONDITION_TIMESTAMP"
        );
      }

      if (
        dataAsOf &&
        Date.parse(dataAsOf) >
          Date.parse(checkedAt)
      ) {
        throw new Error(
          "SOURCE_AFTER_CHECK_TIMESTAMP"
        );
      }

      if (!url) {
        throw new Error(
          "INVALID_CONDITION_URL"
        );
      }

      if (price !== null && price < 0) {
        throw new Error("INVALID_PRICE");
      }

      if (
        reportedReward !== null &&
        reportedReward < 0
      ) {
        throw new Error(
          "INVALID_REPORTED_REWARD"
        );
      }

      const expectedReward =
        rewardFor(price, rate);

      const verificationStatus =
        text(row[8]);

      const rewardConsistent =
        reportedReward === null ||
        expectedReward === null
          ? null
          : amountEqual(
              reportedReward,
              expectedReward
            );

      records.push({
        rowNumber: i + 1,
        url,
        productLabel: optional(row[1]),
        checkedAt,
        dataAsOf,
        price,
        rate,
        expectedReward,
        reportedReward,
        rewardConsistent,

        verified:
          verifiedStatuses.includes(
            verificationStatus
          ),

        verificationStatus
      });

    } catch (error) {
      addIssue(
        issues,
        error.message,
        i + 1
      );
    }
  }

  return { records, issues };
}

/**
 * Public condition history normalizer.
 * Raw URL, source and free-text notes
 * are excluded from returned records.
 */
export function normalizeConditionHistory(
  rows,
  {
    now = Date.now(),
    verifiedStatuses = []
  } = {}
) {
  const parsed = parseConditions(
    rows,
    now,
    verifiedStatuses
  );

  return {
    records: parsed.records.map(
      ({ url, ...record }) => record
    ),
    issues: parsed.issues
  };
}

function parseKeywordRows(rows) {
  verifyHeaders(rows, KEYWORD_HEADERS);

  const records = [];
  const issues = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];

    if (!Array.isArray(row)) {
      addIssue(
        issues,
        "INVALID_ROW",
        i + 1
      );
      continue;
    }

    if (blankRow(row)) continue;

    const url = urlKey(row[3]);
    const keyword = text(row[4]);
    const productName = text(row[2]);

    if (!url || !keyword || !productName) {
      addIssue(
        issues,
        "INVALID_KEYWORD_ROW",
        i + 1
      );
      continue;
    }

    const usage = text(row[0]);

    if (usage !== "사용" && usage !== "") {
      addIssue(
        issues,
        "INVALID_KEYWORD_USAGE",
        i + 1
      );
      continue;
    }

    records.push({
      rowNumber: i + 1,
      url,
      productName,
      keyword,
      active: usage === "사용",
      keywordType: optional(row[5]),

      matchStrength:
        ["상", "중"].includes(text(row[6]))
          ? text(row[6])
          : null
    });
  }

  return { records, issues };
}

function publicCondition(record) {
  if (!record) return null;

  return {
    rowNumber: record.rowNumber,
    checkedAt: record.checkedAt,
    dataAsOf: record.dataAsOf,
    price: record.price,
    rate: record.rate,
    expectedReward: record.expectedReward,
    rewardConsistent:
      record.rewardConsistent,
    verified: record.verified
  };
}

function compareConditions(
  current,
  previous
) {
  if (!current || !previous) {
    return {
      comparable: false,
      priceChange: null,
      rateChangePercentagePoints: null,
      rewardChange: null,
      changed: null
    };
  }

  const difference = (a, b) =>
    a === null || b === null
      ? null
      : a - b;

  const priceChange = difference(
    current.price,
    previous.price
  );

  const rateChange = difference(
    current.rate,
    previous.rate
  );

  const rewardChange = difference(
    current.expectedReward,
    previous.expectedReward
  );

  const values = [
    priceChange,
    rateChange,
    rewardChange
  ];

  return {
    comparable: values.every(
      value => value !== null
    ),

    priceChange,

    rateChangePercentagePoints:
      rateChange === null
        ? null
        : Number(
            (rateChange * 100).toFixed(8)
          ),

    rewardChange,

    changed:
      values.some(value =>
        value !== null &&
        Math.abs(value) > 0.000001
      )
        ? true
        : values.some(value => value === null)
          ? null
          : false
  };
}

function conditionFreshness(
  record,
  now,
  staleAfterMs
) {
  if (!record || !record.dataAsOf) {
    return "unknown";
  }

  if (!record.verified) {
    return "unverified";
  }

  const age =
    now - Date.parse(record.dataAsOf);

  return age >= staleAfterMs
    ? "stale"
    : "fresh";
}

function buildKeywords(
  rawLink,
  keywordRows
) {
  const result = new Map();

  function add(
    keyword,
    source,
    matchStrength = null,
    keywordType = null
  ) {
    const key = keywordKey(keyword);

    if (!key) return;

    if (!result.has(key)) {
      result.set(key, {
        keyword,
        sources: [],
        matchStrength: null,
        keywordType: null
      });
    }

    const item = result.get(key);

    if (!item.sources.includes(source)) {
      item.sources.push(source);
    }

    if (
      matchStrength === "상" ||
      (
        matchStrength === "중" &&
        item.matchStrength === null
      )
    ) {
      item.matchStrength = matchStrength;
    }

    if (
      keywordType &&
      item.keywordType === null
    ) {
      item.keywordType = keywordType;
    }
  }

  for (const keyword of
    splitKeywords(rawLink[5])) {
    add(keyword, "manual_confirmed");
  }

  for (const keyword of
    splitKeywords(rawLink[4])) {
    add(keyword, "related");
  }

  for (const row of keywordRows) {
    if (!row.active) continue;

    add(
      row.keyword,
      "derived",
      row.matchStrength,
      row.keywordType
    );
  }

  return [...result.values()];
}

function classifyEligibility(product) {
  const excluded = [];
  const review = [];

  if (!product.active) {
    excluded.push("INACTIVE_PRODUCT");
  }

  if (!product.hasValidLink) {
    excluded.push("INVALID_LINK");
  }

  if (
    product.price === null ||
    product.rate === null
  ) {
    excluded.push("MISSING_PRICE_OR_RATE");
  } else if (
    product.price <= 0 ||
    product.rate <= 0
  ) {
    excluded.push("NO_POSITIVE_REWARD");
  }

  if (
    product.productMatchStatus ===
      "ambiguous_match"
  ) {
    review.push("AMBIGUOUS_PRODUCT_NAME");
  }

  if (
    product.productMatchStatus ===
      "unknown"
  ) {
    review.push("SALES_EVIDENCE_UNKNOWN");
  }

  if (
    product.conditionMatchStatus ===
      "ambiguous_match"
  ) {
    review.push("AMBIGUOUS_CONDITION_LINK");
  }

  if (
    product.conditionFreshness !== "fresh"
  ) {
    review.push(
      "CONDITION_" +
      product.conditionFreshness.toUpperCase()
    );
  }

  if (
    product.conditionMatchesCurrent !== true
  ) {
    review.push(
      "CURRENT_CONDITION_NOT_CONFIRMED"
    );
  }

  if (
    product.latestCondition
      ?.rewardConsistent === false
  ) {
    review.push(
      "CONDITION_REWARD_MISMATCH"
    );
  }

  if (product.keywords.length === 0) {
    review.push("NO_KEYWORD_EVIDENCE");
  }

  if (excluded.length) {
    return {
      status: "excluded",
      reasons: [...excluded, ...review]
    };
  }

  if (review.length) {
    return {
      status: "review_required",
      reasons: review
    };
  }

  return {
    status: "eligible",
    reasons: []
  };
}

/**
 * Analyze one account from the same
 * source batch as DATA-04-A.
 *
 * verifiedStatuses must be configured
 * using confirmed source vocabulary.
 */
export function analyzeCrmProducts({
  account,
  linkRows,
  conditionRows,
  keywordRows,
  snapshot,
  now = Date.now(),
  staleAfterMs = DAY_MS,
  verifiedStatuses = []
} = {}) {
  requireAccount(account);

  if (
    !Number.isFinite(now) ||
    !Number.isFinite(staleAfterMs) ||
    staleAfterMs <= 0
  ) {
    throw new Error("INVALID_TIME_CONFIG");
  }

  if (
    !Array.isArray(verifiedStatuses) ||
    verifiedStatuses.some(value =>
      typeof value !== "string" ||
      !value.trim()
    )
  ) {
    throw new Error(
      "INVALID_VERIFICATION_CONFIG"
    );
  }

  if (
    !snapshot ||
    snapshot.account !== account ||
    !Array.isArray(snapshot.products)
  ) {
    throw new Error(
      "ACCOUNT_SNAPSHOT_REQUIRED"
    );
  }

  const normalized = normalizeLinks(
    account,
    linkRows
  );

  if (normalized.issues.length) {
    throw new Error(
      "LINK_VALIDATION_FAILED"
    );
  }

  const snapshotMap = new Map(
    snapshot.products.map(product => [
      product.rowRef,
      product
    ])
  );

  if (
    snapshotMap.size !==
      normalized.products.length ||
    snapshot.products.length !==
      normalized.products.length
  ) {
    throw new Error(
      "SNAPSHOT_LINK_MISMATCH"
    );
  }

  // Guard against changed or reordered
  // CRM rows since the DATA-04-A snapshot.
  for (const product of
    normalized.products) {
    const previous =
      snapshotMap.get(product.rowRef);

    if (
      !previous ||
      previous.account !== account ||
      previous.productName !==
        product.productName ||
      previous.price !== product.price ||
      previous.rate !== product.rate ||
      previous.active !== product.active ||
      previous.legacyScore !==
        product.legacyScore
    ) {
      throw new Error(
        "SNAPSHOT_LINK_MISMATCH"
      );
    }
  }

  const conditions = conditionRows == null
    ? {
        records: [],
        issues: [],
        coverage: "not_loaded"
      }
    : {
        ...parseConditions(
          conditionRows,
          now,
          verifiedStatuses
        ),
        coverage: "loaded"
      };

  const keywords = keywordRows == null
    ? {
        records: [],
        issues: [],
        coverage: "not_loaded"
      }
    : {
        ...parseKeywordRows(keywordRows),
        coverage: "loaded"
      };

  const linkCounts = new Map();
  const rawLinks = new Map();

  for (const product of
    normalized.products) {
    const rowNumber = Number(
      product.rowRef.split(":").at(-1)
    );

    const row = linkRows[rowNumber - 1];
    const url = urlKey(row[3]);

    rawLinks.set(product.rowRef, {
      row,
      url
    });

    if (url) {
      linkCounts.set(
        url,
        (linkCounts.get(url) ?? 0) + 1
      );
    }
  }

  const conditionIndex = new Map();
  const keywordIndex = new Map();

  for (const record of
    conditions.records) {
    if (!conditionIndex.has(record.url)) {
      conditionIndex.set(record.url, []);
    }

    conditionIndex.get(record.url)
      .push(record);
  }

  for (const record of keywords.records) {
    if (!keywordIndex.has(record.url)) {
      keywordIndex.set(record.url, []);
    }

    keywordIndex.get(record.url)
      .push(record);
  }

  const products = normalized.products.map(
    base => {
      const historical =
        snapshotMap.get(base.rowRef);

      const raw = rawLinks.get(base.rowRef);

      const ambiguousUrl =
        raw.url !== null &&
        linkCounts.get(raw.url) > 1;

      const history = ambiguousUrl
        ? []
        : [...(
            conditionIndex.get(raw.url) ?? []
          )].sort((a, b) =>
            Date.parse(b.checkedAt) -
            Date.parse(a.checkedAt) ||
            b.rowNumber - a.rowNumber
          );

      const latest = history[0] ?? null;

      // Compare distinct check timestamps.
      const previous = latest
        ? history.find(record =>
            record.checkedAt !==
              latest.checkedAt
          ) ?? null
        : null;

      const latestGroup = latest
        ? history.filter(record =>
            record.checkedAt ===
              latest.checkedAt
          )
        : [];

      const conflictingLatest =
        latestGroup.some(record =>
          record.price !== latest.price ||
          record.rate !== latest.rate ||
          record.dataAsOf !== latest.dataAsOf ||
          record.verified !== latest.verified ||
          record.reportedReward !==
            latest.reportedReward
        );

      const latestUsable =
        conflictingLatest ? null : latest;

      const derivedKeywords =
        ambiguousUrl
          ? []
          : (
              keywordIndex.get(raw.url) ?? []
            ).filter(record =>
              record.productName ===
                base.productName
            );

      const conditionMatchesCurrent =
        latestUsable &&
        base.price !== null &&
        base.rate !== null
          ? amountEqual(
              latestUsable.price,
              base.price
            ) &&
            amountEqual(
              latestUsable.rate,
              base.rate
            )
          : null;

      const product = {
        account,
        rowRef: base.rowRef,
        productName: base.productName,
        category: base.category,
        active: base.active,
        hasValidLink: raw.url !== null,

        price: base.price,
        rate: base.rate,

        expectedRewardPerUnit:
          base.expectedRewardPerUnit,

        legacyScore: base.legacyScore,
        legacyGrade: base.legacyGrade,

        historicalDirectReward:
          historical.historicalDirectReward
            ?? null,

        historicalDirectQuantity:
          historical.historicalDirectQuantity
            ?? null,

        hasDirectSalesEvidence:
          historical.hasDirectSalesEvidence
            ?? null,

        productMatchStatus:
          historical.productMatchStatus
            ?? "unknown",

        conditionMatchStatus:
          ambiguousUrl || conflictingLatest
            ? "ambiguous_match"
            : latestUsable
              ? "unique_match"
              : "unmatched",

        conditionFreshness:
          conditionFreshness(
            latestUsable,
            now,
            staleAfterMs
          ),

        conditionMatchesCurrent,

        latestCondition:
          publicCondition(latestUsable),

        previousCondition:
          conflictingLatest
            ? null
            : publicCondition(previous),

        conditionChanges:
          compareConditions(
            latestUsable,
            conflictingLatest
              ? null
              : previous
          ),

        keywords: buildKeywords(
          raw.row,
          derivedKeywords
        ),

        // No unvalidated composite score.
        recommendationScore: null
      };

      product.eligibility =
        classifyEligibility(product);

      return product;
    }
  );

  const counts = {
    eligible: 0,
    review_required: 0,
    excluded: 0
  };

  for (const product of products) {
    counts[product.eligibility.status]++;
  }

  return copy({
    schemaVersion: SCHEMA_VERSION,
    account,
    generatedAt: new Date(now).toISOString(),
    sourceDataAsOf: snapshot.dataAsOf ?? null,

    coverage: {
      conditions: conditions.coverage,
      keywords: keywords.coverage,

      conditionVerificationConfigured:
        verifiedStatuses.length > 0,

      batchIdentityVerified: false
    },

    summary: {
      totalProducts: products.length,

      activeProducts:
        products.filter(item =>
          item.active
        ).length,

      eligibility: counts,

      productsWithDirectSalesEvidence:
        products.filter(item =>
          item.hasDirectSalesEvidence === true
        ).length,

      staleConditions:
        products.filter(item =>
          item.conditionFreshness === "stale"
        ).length,

      changedConditions:
        products.filter(item =>
          item.conditionChanges.changed === true
        ).length
    },

    products,

    issues: [
      ...conditions.issues.map(issue => ({
        ...issue,
        table: "conditions"
      })),

      ...keywords.issues.map(issue => ({
        ...issue,
        table: "keywords"
      }))
    ],

    compositeScoreApplied: false
  });
}

/**
 * Exact normalized keyword match.
 * No inferred semantic relevance.
 */
export function matchProductKeyword(
  product,
  keyword
) {
  const key = keywordKey(keyword);

  if (!key) {
    return {
      matched: false,
      sources: [],
      matchStrength: null
    };
  }

  const matched = (
    product.keywords ?? []
  ).find(item =>
    keywordKey(item.keyword) === key
  );

  return {
    matched: Boolean(matched),
    sources: matched?.sources ?? [],
    matchStrength:
      matched?.matchStrength ?? null
  };
}

/**
 * Sort by one explicit metric.
 * Unknown values are placed last.
 * No hidden weights or invented CVR.
 */
export function rankCrmProducts(
  analysis,
  {
    keyword = null,
    sortBy = "expected_reward",
    includeReviewRequired = false,
    requireDirectSalesEvidence = false,
    limit = 20
  } = {}
) {
  if (
    !analysis ||
    !Array.isArray(analysis.products)
  ) {
    throw new Error("INVALID_ANALYSIS");
  }

  if (!SORT_MODES.includes(sortBy)) {
    throw new Error("INVALID_SORT_MODE");
  }

  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 1000
  ) {
    throw new Error("INVALID_LIMIT");
  }

  const fields = {
    expected_reward:
      "expectedRewardPerUnit",

    historical_reward:
      "historicalDirectReward",

    historical_quantity:
      "historicalDirectQuantity",

    legacy_score:
      "legacyScore"
  };

  const field = fields[sortBy];

  const candidates = analysis.products
    .filter(product => {
      const status =
        product.eligibility.status;

      if (status === "excluded") {
        return false;
      }

      if (
        status === "review_required" &&
        !includeReviewRequired
      ) {
        return false;
      }

      if (
        requireDirectSalesEvidence &&
        product.hasDirectSalesEvidence !== true
      ) {
        return false;
      }

      if (
        keyword !== null &&
        !matchProductKeyword(
          product,
          keyword
        ).matched
      ) {
        return false;
      }

      return true;
    })
    .map(product => ({
      ...product,

      keywordMatch: keyword === null
        ? null
        : matchProductKeyword(
            product,
            keyword
          )
    }));

  candidates.sort((a, b) => {
    const av = a[field];
    const bv = b[field];

    if (av === null && bv !== null) return 1;
    if (av !== null && bv === null) return -1;

    if (
      av !== null &&
      bv !== null &&
      av !== bv
    ) {
      return bv - av;
    }

    return a.rowRef.localeCompare(b.rowRef);
  });

  return copy({
    account: analysis.account,
    sortBy,
    keyword,
    candidateCount: candidates.length,
    returnedCount: Math.min(
      candidates.length,
      limit
    ),

    products: candidates.slice(0, limit),

    compositeScoreApplied: false,
    conversionRateEstimated: false
  });
}
