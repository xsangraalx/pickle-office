
/**
 * Pickle AI Village
 * DATA-04-C | CRM channel aggregation
 * Version: 0.1.0
 *
 * Read-only, dependency-free.
 * No network, persistence or source mutation.
 *
 * Private financial data.
 * Not intended for public GitHub Pages payloads.
 */

import {
  normalizeAmount
} from "./crm.mjs";

export const SCHEMA_VERSION = "0.1.0";

export const CHANNEL_IDS = Object.freeze([
  "shopping_beauty",
  "shopping_living",
  "coupang",
  "speak",
  "miso"
]);

export const AFFILIATE_CHANNELS = Object.freeze([
  "shopping_beauty",
  "shopping_living",
  "coupang",
  "speak"
]);

export const REVENUE_FIELDS = Object.freeze([
  "accruedReward",
  "confirmedSettlement",
  "scheduledPayout",
  "platformReportedPayout",
  "recordedDeposit",
  "verifiedBankDeposit"
]);

export const COUPANG_HEADERS = Object.freeze([
  "정산월",
  "회원 ID",
  "공급가액",
  "원천세",
  "지급예정금액",
  "지급일자",
  "지급상태"
]);

export const SPEAK_HEADERS = Object.freeze([
  "발생월",
  "제휴사 ID",
  "제휴사",
  "플랫폼",
  "운영계정",
  "클릭수",
  "가입수",
  "유료 전환수",
  "판매금액",
  "발생 수수료",
  "구매 전환율",
  "EPC",
  "마지막 전환일",
  "최종 성과 확인일",
  "수집 완료 기준일",
  "데이터 상태"
]);

export const MISO_HEADERS = Object.freeze([
  "채널",
  "유형",
  "업체",
  "작성",
  "마감일",
  "보고",
  "제품명",
  "키워드",
  "랜딩 URL",
  "입금일",
  "입금자명",
  "은행명",
  "실입금액",
  "잔액(미입금액+세금)",
  "수수료"
]);

export const DASHBOARD_HEADERS = Object.freeze([
  "기준월",
  "채널",
  "운영계정",
  "실적 행수",
  "판매수량",
  "판매금액(직접)",
  "예상 수익",
  "확정 수익",
  "실제 입금액",
  "최신 주문·전환일",
  "데이터 상태",
  "수익 귀속 기준",
  "원본 참조",
  "클릭수",
  "유료 전환수",
  "구매 전환율",
  "EPC",
  "마지막 성과 확인일",
  "마지막 지급 확인일",
  "전체 판매금액",
  "가입수"
]);

export const CONDITION_POLICY = Object.freeze({
  verifiedStatuses: Object.freeze([]),
  verificationAvailable: false,
  sourceFreshnessVerified: false
});

const DAY_MS = 86400000;

const text = value =>
  String(value ?? "").trim();

const copy = value =>
  JSON.parse(JSON.stringify(value));

const blank = value =>
  value == null || text(value) === "";

function issue(code, rowRef = null) {
  return { code, rowRef };
}

function validateHeaders(
  rows,
  rowIndex,
  columnIndex,
  headers
) {
  if (
    !Array.isArray(rows) ||
    !Array.isArray(rows[rowIndex])
  ) {
    throw new Error("INVALID_TABLE");
  }

  headers.forEach((header, i) => {
    if (
      text(
        rows[rowIndex][columnIndex + i]
      ) !== header
    ) {
      throw new Error("HEADER_MISMATCH");
    }
  });
}

function parseMonth(value) {
  const raw = text(value);

  const match = raw.match(
    /^(\d{4})\s*[-./년]\s*(\d{1,2})\s*월?$/
  );

  if (!match) {
    throw new Error("INVALID_MONTH");
  }

  const year = Number(match[1]);
  const month = Number(match[2]);

  if (
    year < 1900 ||
    year > 9999 ||
    month < 1 ||
    month > 12
  ) {
    throw new Error("INVALID_MONTH");
  }

  return `${year}-${String(month).padStart(2, "0")}`;
}

function parseDate(value) {
  if (
    blank(value) ||
    text(value) === "-"
  ) {
    return null;
  }

  const match = text(value).match(
    /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/
  );

  if (!match) {
    throw new Error("INVALID_DATE");
  }

  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);

  const date = new Date(
    Date.UTC(y, m - 1, d)
  );

  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  ) {
    throw new Error("INVALID_DATE");
  }

  return [
    String(y),
    String(m).padStart(2, "0"),
    String(d).padStart(2, "0")
  ].join("-");
}

function kstDate(now) {
  return new Date(
    now + 9 * 3600000
  ).toISOString().slice(0, 10);
}

function nonnegativeAmount(value) {
  const amount = normalizeAmount(value);

  if (
    amount !== null &&
    (
      !Number.isFinite(amount) ||
      amount < 0
    )
  ) {
    throw new Error("INVALID_AMOUNT");
  }

  return amount;
}

function nonnegativeCount(value) {
  const amount =
    nonnegativeAmount(value);

  if (
    amount !== null &&
    !Number.isInteger(amount)
  ) {
    throw new Error("INVALID_COUNT");
  }

  return amount;
}

function nullableSum(values) {
  const known = values.filter(value =>
    typeof value === "number" &&
    Number.isFinite(value)
  );

  return known.length
    ? known.reduce((a, b) => a + b, 0)
    : null;
}

function completeSum(values) {
  if (
    !values.length ||
    values.some(value =>
      typeof value !== "number" ||
      !Number.isFinite(value)
    )
  ) {
    return null;
  }

  return values.reduce((a, b) => a + b, 0);
}

function currencyInfo(verified = false) {
  return {
    currency: "KRW",
    currencyVerified: verified === true
  };
}

function makeRecord({
  channelId,
  period,
  periodBasis,
  rowRef,
  currencyVerified = false,
  ...fields
}) {
  return {
    schemaVersion: SCHEMA_VERSION,
    channelId,
    period,
    periodBasis,
    rowRef,

    ...currencyInfo(currencyVerified),

    accruedReward: null,
    confirmedSettlement: null,
    scheduledPayout: null,
    platformReportedPayout: null,
    recordedDeposit: null,
    verifiedBankDeposit: null,

    grossAmount: null,
    withholdingTax: null,
    outstandingBalance: null,
    commission: null,

    payoutStatus: "unknown",
    payoutDate: null,
    dataAsOf: null,
    dataStatus: "unknown",

    ...fields
  };
}

function groupBy(items, keyFn) {
  const groups = new Map();

  for (const item of items) {
    const key = keyFn(item);

    if (!groups.has(key)) {
      groups.set(key, []);
    }

    groups.get(key).push(item);
  }

  return groups;
}

function sourceResult(
  channelId,
  records,
  issues,
  extra = {}
) {
  return {
    schemaVersion: SCHEMA_VERSION,
    channelId,

    coverage: issues.length
      ? "partial"
      : "loaded",

    records,
    issues,
    ...extra
  };
}

/**
 * Shopping Connect.
 *
 * Input is store.get(account) from DATA-04-A,
 * not a raw sheet or dashboard mirror.
 */
export function normalizeShoppingChannel(
  account,
  envelope,
  {
    now = Date.now(),
    staleAfterMs = DAY_MS,
    currencyVerified = false
  } = {}
) {
  if (!["beauty", "living"].includes(account)) {
    throw new Error("INVALID_ACCOUNT");
  }

  const channelId =
    `shopping_${account}`;

  if (
    !envelope ||
    !envelope.data
  ) {
    return {
      channelId,
      coverage: "not_loaded",
      records: [],
      issues: []
    };
  }

  const snapshot = envelope.data;

  if (snapshot.account !== account) {
    throw new Error("ACCOUNT_MISMATCH");
  }

  const timestamp =
    Date.parse(snapshot.dataAsOf);

  if (
    !Number.isFinite(timestamp) ||
    timestamp > now
  ) {
    throw new Error("INVALID_SOURCE_TIMESTAMP");
  }

  const stale =
    envelope.status !== "available" ||
    snapshot.sourceStatus !== "available" ||
    now - timestamp >= staleAfterMs;

  const monthly = snapshot.sales?.monthly;

  if (
    !monthly ||
    typeof monthly !== "object"
  ) {
    throw new Error("INVALID_MONTHLY_SALES");
  }

  // Accept monthly map or monthly array.
  // No totals or account mirrors are added.
  const entries = Array.isArray(monthly)
    ? monthly.map(item => [
        item.month ?? item.period,
        item
      ])
    : Object.entries(monthly);

  const records = [];
  const issues = [];
  const seen = new Set();

  for (const [rawMonth, item] of entries) {
    const ref =
      `${channelId}:month:${rawMonth}`;

    try {
      const period = parseMonth(rawMonth);

      if (seen.has(period)) {
        throw new Error("DUPLICATE_MONTH");
      }

      const reward =
        item?.netEstimatedReward ??
        item?.totals?.netEstimatedReward;

      const sales =
        item?.netSalesAmount ??
        item?.totals?.netSalesAmount;

      if (
        typeof reward !== "number" ||
        !Number.isFinite(reward)
      ) {
        throw new Error(
          "INVALID_NET_REWARD"
        );
      }

      if (
        typeof sales !== "number" ||
        !Number.isFinite(sales)
      ) {
        throw new Error(
          "INVALID_NET_SALES"
        );
      }

      seen.add(period);

      records.push(makeRecord({
        channelId,
        period,
        periodBasis:
          "transaction_occurrence_month",

        rowRef: ref,
        currencyVerified,

        accruedReward: reward,
        grossAmount: sales,

        dataAsOf: snapshot.dataAsOf,

        dataStatus:
          stale ? "stale" : "observed"
      }));

    } catch (error) {
      issues.push(
        issue(error.message, ref)
      );
    }
  }

  return sourceResult(
    channelId,
    records,
    issues,
    {
      sourceStale: stale,

      coverage: stale
        ? "stale"
        : issues.length
          ? "partial"
          : "loaded"
    }
  );
}

/**
 * CRM_쿠팡
 * Header row 3, columns B:H.
 */
export function normalizeCoupang(
  rows,
  {
    now = Date.now(),
    currencyVerified = false
  } = {}
) {
  validateHeaders(
    rows, 2, 1, COUPANG_HEADERS
  );

  const records = [];
  const issues = [];
  const candidates = [];

  for (let i = 3; i < rows.length; i++) {
    const row = rows[i];

    const ref = `coupang:row:${i + 1}`;

    if (!Array.isArray(row)) {
      issues.push(issue("INVALID_ROW", ref));
      continue;
    }

    const values = row.slice(1, 8);

    if (values.every(blank)) continue;

    try {
      const [
        month,
        memberId,
        supply,
        tax,
        payout,
        date,
        status
      ] = values;

      const period = parseMonth(month);

      const grossAmount =
        nonnegativeAmount(supply);

      const withholdingTax =
        nonnegativeAmount(tax);

      const scheduledPayout =
        nonnegativeAmount(payout);

      const payoutDate = parseDate(date);

      const paid =
        text(status) === "지급 완료";

      if (
        !blank(status) &&
        !paid
      ) {
        issues.push(
          issue(
            "UNKNOWN_PAYOUT_STATUS",
            ref
          )
        );
      }

      if (
        paid &&
        (
          payoutDate === null ||
          payoutDate > kstDate(now) ||
          scheduledPayout === null
        )
      ) {
        issues.push(
          issue(
            "INCOMPLETE_PAID_RECORD",
            ref
          )
        );
      }

      const paidRecordValid =
        paid &&
        payoutDate !== null &&
        payoutDate <= kstDate(now) &&
        scheduledPayout !== null;

      const arithmeticConsistent =
        grossAmount !== null &&
        withholdingTax !== null &&
        scheduledPayout !== null
          ? Math.abs(
              grossAmount -
              withholdingTax -
              scheduledPayout
            ) < 0.000001
          : null;

      if (arithmeticConsistent === false) {
        issues.push(
          issue(
            "PAYOUT_ARITHMETIC_MISMATCH",
            ref
          )
        );
      }

      candidates.push({
        // Internal identity only.
        key: JSON.stringify([
          period,
          text(memberId)
        ]),

        record: makeRecord({
          channelId: "coupang",
          period,
          periodBasis: "settlement_month",
          rowRef: ref,
          currencyVerified,

          grossAmount,
          withholdingTax,
          scheduledPayout,

          platformReportedPayout:
            paidRecordValid
              ? scheduledPayout
              : null,

          payoutStatus:
            paidRecordValid
              ? "platform_reported_paid"
              : paid
                ? "review_required"
                : "unknown",

          payoutDate,
          arithmeticConsistent,

          dataStatus:
            paidRecordValid
              ? "observed"
              : "unverified"
        })
      });

    } catch (error) {
      issues.push(
        issue(error.message, ref)
      );
    }
  }

  const groups = groupBy(
    candidates,
    item => item.key
  );

  const duplicateCandidates = [];

  for (const group of groups.values()) {
    if (group.length > 1) {
      duplicateCandidates.push({
        rowRefs: group.map(
          item => item.record.rowRef
        ),
        count: group.length
      });

      issues.push(
        issue(
          "AMBIGUOUS_SETTLEMENT_GROUP"
        )
      );

      // Do not select or sum ambiguous rows.
      continue;
    }

    records.push(group[0].record);
  }

  return sourceResult(
    "coupang",
    records,
    issues,
    {
      duplicateCandidates,
      bankVerificationAvailable: false
    }
  );
}

/**
 * CRM_제휴성과
 * Header row 7, columns A:P only.
 *
 * Campaign terms and conversion ledger
 * are never added to monthly revenue.
 */
export function normalizeSpeak(
  rows,
  {
    now = Date.now(),
    currencyVerified = false
  } = {}
) {
  validateHeaders(
    rows, 6, 0, SPEAK_HEADERS
  );

  const records = [];
  const issues = [];
  const candidates = [];
  const placeholders = [];

  const currentMonth =
    kstDate(now).slice(0, 7);

  for (let i = 7; i < rows.length; i++) {
    const row = rows[i];
    const ref = `speak:row:${i + 1}`;

    if (!Array.isArray(row)) {
      issues.push(issue("INVALID_ROW", ref));
      continue;
    }

    const values = row.slice(0, 16);

    if (values.every(blank)) continue;

    try {
      const period = parseMonth(row[0]);

      const hasMetrics = [
        row[5], row[6], row[7],
        row[8], row[9]
      ].some(value => !blank(value));

      const hasCollectionEvidence =
        !blank(row[13]) ||
        !blank(row[14]);

      if (
        !hasMetrics ||
        (
          period > currentMonth &&
          !hasCollectionEvidence
        )
      ) {
        placeholders.push({
          period,
          rowRef: ref,

          status:
            period > currentMonth
              ? "future_placeholder"
              : "not_collected"
        });

        continue;
      }

      if (
        text(row[2]) !== "스픽" ||
        text(row[3]).toLowerCase() !== "tolt"
      ) {
        throw new Error(
          "UNSUPPORTED_PARTNER_PLATFORM"
        );
      }

      const clicks =
        nonnegativeCount(row[5]);

      const signups =
        nonnegativeCount(row[6]);

      const paidConversions =
        nonnegativeCount(row[7]);

      const grossAmount =
        nonnegativeAmount(row[8]);

      // Accrued fees may contain adjustments.
      const accruedReward =
        normalizeAmount(row[9]);

      let dataAsOf = null;

      try {
        dataAsOf = parseDate(row[14]);
      } catch {
        issues.push(
          issue(
            "INVALID_COLLECTION_DATE",
            ref
          )
        );
      }

      if (
        dataAsOf !== null &&
        dataAsOf > kstDate(now)
      ) {
        issues.push(
          issue(
            "FUTURE_COLLECTION_DATE",
            ref
          )
        );

        dataAsOf = null;
      }

      const observed =
        accruedReward !== null &&
        dataAsOf !== null &&
        period <= currentMonth;

      candidates.push({
        key: JSON.stringify([
          period,
          text(row[1]),
          text(row[4])
        ]),

        record: makeRecord({
          channelId: "speak",
          period,
          periodBasis: "accrual_month",
          rowRef: ref,
          currencyVerified,

          accruedReward,
          grossAmount,

          clicks,
          signups,
          paidConversions,
          dataAsOf,

          dataStatus:
            observed
              ? "observed"
              : "unverified"
        })
      });

    } catch (error) {
      issues.push(
        issue(error.message, ref)
      );
    }
  }

  const groups = groupBy(
    candidates,
    item => item.key
  );

  const duplicateCandidates = [];

  for (const group of groups.values()) {
    if (group.length > 1) {
      duplicateCandidates.push({
        rowRefs: group.map(
          item => item.record.rowRef
        ),
        count: group.length
      });

      issues.push(
        issue("AMBIGUOUS_ACCRUAL_GROUP")
      );

      continue;
    }

    records.push(group[0].record);
  }

  return sourceResult(
    "speak",
    records,
    issues,
    {
      placeholders,
      duplicateCandidates,
      partnerCountAssumed: false,
      settlementLedgerAvailable: false,
      payoutLedgerAvailable: false
    }
  );
}

/**
 * CRM_미소 2025년 / 2026년.
 * Header row 4, columns C:Q.
 *
 * Auto numbering is never a transaction ID.
 * Empty copied template rows are ignored.
 */
export function normalizeMiso(
  yearTables,
  {
    now = Date.now(),
    currencyVerified = false
  } = {}
) {
  const records = [];
  const issues = [];
  const candidates = [];
  const undatedRecords = [];

  const years = ["2025", "2026"];

  const loadedYears = [];

  for (const year of years) {
    const rows = yearTables?.[year];

    if (rows == null) continue;

    validateHeaders(
      rows, 3, 2, MISO_HEADERS
    );

    loadedYears.push(year);

    for (let i = 4; i < rows.length; i++) {
      const row = rows[i];

      const ref =
        `miso:${year}:row:${i + 1}`;

      if (!Array.isArray(row)) {
        issues.push(
          issue("INVALID_ROW", ref)
        );
        continue;
      }

      // Ignore auto number and channel-only
      // template rows.
      if (row.slice(3, 17).every(blank)) {
        continue;
      }

      try {
        const recordedDeposit =
          nonnegativeAmount(row[14]);

        const outstandingBalance =
          nonnegativeAmount(row[15]);

        const commission =
          nonnegativeAmount(row[16]);

        let depositDate = null;

        try {
          depositDate =
            parseDate(row[11]);

        } catch {
          issues.push(
            issue(
              "INVALID_DEPOSIT_DATE",
              ref
            )
          );
        }

        if (
          depositDate &&
          depositDate > kstDate(now)
        ) {
          issues.push(
            issue(
              "FUTURE_DEPOSIT_DATE",
              ref
            )
          );

          depositDate = null;
        }

        if (
          recordedDeposit !== null &&
          depositDate === null
        ) {
          undatedRecords.push({
            rowRef: ref,
            recordedDeposit,

            reason:
              "DEPOSIT_MONTH_UNCONFIRMED"
          });

          issues.push(
            issue(
              "DEPOSIT_DATE_REQUIRED",
              ref
            )
          );

          continue;
        }

        if (recordedDeposit === null) {
          // No income amount is fabricated.
          continue;
        }

        const period =
          depositDate.slice(0, 7);

        // Internal fingerprint only.
        // Do not include auto-generated ID.
        const key = JSON.stringify([
          text(row[2]),
          text(row[3]),
          text(row[4]),
          text(row[5]),
          text(row[8]),
          text(row[9]),
          text(row[10]),
          depositDate,
          recordedDeposit,
          text(row[12]),
          text(row[13])
        ]);

        candidates.push({
          key,

          record: makeRecord({
            channelId: "miso",
            period,
            periodBasis: "recorded_deposit_month",
            rowRef: ref,
            currencyVerified,

            recordedDeposit,
            outstandingBalance,
            commission,

            payoutDate: depositDate,

            payoutStatus:
              "manual_deposit_recorded",

            dataStatus: "observed",

            sourceYear: year
          })
        });

      } catch (error) {
        issues.push(
          issue(error.message, ref)
        );
      }
    }
  }

  const groups = groupBy(
    candidates,
    item => item.key
  );

  const duplicateCandidates = [];

  for (const group of groups.values()) {
    if (group.length > 1) {
      duplicateCandidates.push({
        rowRefs: group.map(
          item => item.record.rowRef
        ),

        count: group.length
      });

      issues.push(
        issue(
          "AMBIGUOUS_MISO_DEPOSIT_GROUP"
        )
      );

      continue;
    }

    records.push(group[0].record);
  }

  return sourceResult(
    "miso",
    records,
    issues,
    {
      coverage:
        loadedYears.length === 0
          ? "not_loaded"
          : loadedYears.length !== years.length ||
            issues.length
            ? "partial"
            : "loaded",

      loadedYears,
      undatedRecords,
      duplicateCandidates,

      includedInAffiliateTotals: false,
      bankVerificationAvailable: false
    }
  );
}

/**
 * Normalize CRM_현황 for comparison only.
 *
 * Caller must provide verified exact
 * channel/account labels from the source.
 */
export function normalizeDashboard(
  rows,
  { channelMap = {} } = {}
) {
  validateHeaders(
    rows, 6, 0, DASHBOARD_HEADERS
  );

  const records = [];
  const issues = [];

  for (let i = 7; i < rows.length; i++) {
    const row = rows[i];
    const ref = `dashboard:row:${i + 1}`;

    if (!Array.isArray(row)) {
      issues.push(issue("INVALID_ROW", ref));
      continue;
    }

    if (row.slice(0, 21).every(blank)) {
      continue;
    }

    try {
      const period = parseMonth(row[0]);

      const key = JSON.stringify([
        text(row[1]),
        text(row[2])
      ]);

      const channelId = channelMap[key];

      if (
        !AFFILIATE_CHANNELS.includes(channelId)
      ) {
        issues.push(
          issue(
            "UNMAPPED_DASHBOARD_CHANNEL",
            ref
          )
        );

        continue;
      }

      const expectedReward =
        normalizeAmount(row[6]);

      const confirmedReward =
        normalizeAmount(row[7]);

      const reportedActualDeposit =
        normalizeAmount(row[8]);

      const allowedStates = [
        "COVERED",
        "NO_RECORD",
        "PARTIAL",
        "PAID",
        "UNVERIFIED"
      ];

      const state = text(row[10]);

      records.push({
        channelId,
        period,
        rowRef: ref,

        expectedReward,
        confirmedReward,

        // This is a dashboard label,
        // not a verified bank deposit.
        reportedActualDeposit,

        dataStatus:
          allowedStates.includes(state)
            ? state
            : "UNKNOWN",

        comparisonOnly: true
      });

    } catch (error) {
      issues.push(
        issue(error.message, ref)
      );
    }
  }

  return {
    records,
    issues,
    comparisonOnly: true,
    includedInRevenueTotals: false
  };
}

/**
 * Group records without mixing
 * settlement stages or period bases.
 */
function summarizeGroup(records) {
  const stages = {};

  for (const field of REVENUE_FIELDS) {
    const values = records.map(
      record => record[field]
    );

    const knownCount = values.filter(
      value =>
        typeof value === "number" &&
        Number.isFinite(value)
    ).length;

    const currencyVerified =
      records.every(record =>
        record.currency === "KRW" &&
        record.currencyVerified === true
      );

    stages[field] = {
      observedSubtotal:
        nullableSum(values),

      completeTotal:
        currencyVerified
          ? completeSum(values)
          : null,

      knownCount,
      unknownCount:
        records.length - knownCount,

      currencyVerified
    };
  }

  return {
    channelId: records[0].channelId,
    period: records[0].period,
    periodBasis: records[0].periodBasis,
    recordCount: records.length,

    stages,

    sourceRecordsVerified:
      records.every(record =>
        record.dataStatus === "observed"
      )
  };
}

/**
 * Reconcile only comparable source metrics.
 *
 * Differences are diagnostic, not automatic
 * corrections to the original dashboard.
 */
export function reconcileDashboard(
  records,
  dashboard
) {
  const sourceGroups = groupBy(
    records,
    item => JSON.stringify([
      item.channelId,
      item.period
    ])
  );

  const dashboardGroups = groupBy(
    dashboard?.records ?? [],
    item => JSON.stringify([
      item.channelId,
      item.period
    ])
  );

  const results = [];

  for (
    const [key, mirrorRows]
    of dashboardGroups
  ) {
    const mirror = mirrorRows[0];

    const original =
      sourceGroups.get(key) ?? [];

    if (mirrorRows.length > 1) {
      results.push({
        channelId: mirror.channelId,
        period: mirror.period,

        status:
          "AMBIGUOUS_DASHBOARD_GROUP"
      });

      continue;
    }

    if (!original.length) {
      results.push({
        channelId: mirror.channelId,
        period: mirror.period,

        status:
          "SOURCE_RECORD_NOT_AVAILABLE"
      });

      continue;
    }

    const coupang =
      mirror.channelId === "coupang";

    const field = coupang
      ? "platformReportedPayout"
      : "accruedReward";

    const originalAmount = completeSum(
      original.map(item => item[field])
    );

    const dashboardAmount = coupang
      ? mirror.reportedActualDeposit
      : mirror.expectedReward;

    const comparable =
      originalAmount !== null &&
      dashboardAmount !== null;

    const difference = comparable
      ? originalAmount - dashboardAmount
      : null;

    results.push({
      channelId: mirror.channelId,
      period: mirror.period,
      sourceField: field,

      sourceAmount: originalAmount,
      dashboardAmount,
      difference,

      status:
        !comparable
          ? "NOT_COMPARABLE"
          : Math.abs(difference) < 0.000001
            ? "MATCH"
            : "DIFFERENCE",

      semanticWarning:
        coupang
          ? "PLATFORM_PAYOUT_IS_NOT_BANK_DEPOSIT"
          : null,

      // Shopping dashboard may exclude
      // cancellation rows.
      cancellationBasisVerified: false,

      automaticCorrectionApplied: false
    });
  }

  return results;
}

/**
 * Unified channel report.
 *
 * Do not create a grand total combining
 * accrual, settlement and deposit months.
 */
export function buildCrmChannelReport({
  beauty = null,
  living = null,
  coupangRows = null,
  speakRows = null,
  misoYearTables = null,
  dashboardRows = null,

  channelMap = {},
  verifiedCurrencies = [],

  now = Date.now(),
  staleAfterMs = DAY_MS
} = {}) {
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(staleAfterMs) ||
    staleAfterMs <= 0
  ) {
    throw new Error("INVALID_TIME_CONFIG");
  }

  if (
    !Array.isArray(verifiedCurrencies) ||
    verifiedCurrencies.some(id =>
      !CHANNEL_IDS.includes(id)
    )
  ) {
    throw new Error(
      "INVALID_CURRENCY_CONFIG"
    );
  }

  const options = channelId => ({
    now,
    staleAfterMs,

    currencyVerified:
      verifiedCurrencies.includes(channelId)
  });

  const unloaded = channelId => ({
    channelId,
    coverage: "not_loaded",
    records: [],
    issues: []
  });

  const channels = [
    normalizeShoppingChannel(
      "beauty",
      beauty,
      options("shopping_beauty")
    ),

    normalizeShoppingChannel(
      "living",
      living,
      options("shopping_living")
    ),

    coupangRows === null
      ? unloaded("coupang")
      : normalizeCoupang(
          coupangRows,
          options("coupang")
        ),

    speakRows === null
      ? unloaded("speak")
      : normalizeSpeak(
          speakRows,
          options("speak")
        ),

    misoYearTables === null
      ? unloaded("miso")
      : normalizeMiso(
          misoYearTables,
          options("miso")
        )
  ];

  const records = channels.flatMap(
    channel => channel.records
  );

  const affiliateRecords = records.filter(
    item =>
      AFFILIATE_CHANNELS.includes(
        item.channelId
      )
  );

  const legacyServiceRecords = records.filter(
    item => item.channelId === "miso"
  );

  const groups = groupBy(
    records,
    item => JSON.stringify([
      item.channelId,
      item.period,
      item.periodBasis
    ])
  );

  const monthly = [];

  for (const group of groups.values()) {
    const summary = summarizeGroup(group);

    const channel = channels.find(
      item =>
        item.channelId === summary.channelId
    );

    summary.sourceCoverage =
      channel.coverage;

    // A partial or stale source cannot
    // provide a complete total.
    if (
      channel.coverage !== "loaded" ||
      !summary.sourceRecordsVerified
    ) {
      for (
        const stage
        of Object.values(summary.stages)
      ) {
        stage.completeTotal = null;
      }
    }

    monthly.push(summary);
  }

  monthly.sort((a, b) =>
    a.period.localeCompare(b.period) ||
    a.channelId.localeCompare(b.channelId)
  );

  const dashboard =
    dashboardRows === null
      ? null
      : normalizeDashboard(
          dashboardRows,
          { channelMap }
        );

  const reconciliation =
    dashboard === null
      ? []
      : reconcileDashboard(
          affiliateRecords,
          dashboard
        );

  return copy({
    schemaVersion: SCHEMA_VERSION,

    generatedAt:
      new Date(now).toISOString(),

    mode: "local_prototype",

    channels,
    monthly,

    affiliateRecords,
    legacyServiceRecords,

    dashboardComparison: {
      loaded: dashboard !== null,
      issues: dashboard?.issues ?? [],
      results: reconciliation,

      includedInRevenueTotals: false
    },

    coverage: {
      loadedChannels:
        channels.filter(item =>
          item.coverage === "loaded"
        ).length,

      partialChannels:
        channels.filter(item =>
          item.coverage === "partial"
        ).length,

      staleChannels:
        channels.filter(item =>
          item.coverage === "stale"
        ).length,

      missingChannels:
        channels.filter(item =>
          item.coverage === "not_loaded"
        ).length
    },

    policy: {
      sourceMutation: false,
      dashboardDoubleCounting: false,
      misoIncludedInAffiliateTotals: false,
      temuIncluded: false,

      verifiedBankConnection: false,
      settlementStageSummation: false,
      mixedPeriodBasisSummation: false,

      conditionVerificationAvailable:
        false,

      verifiedConditionStatuses: []
    },

    // Deliberately unavailable.
    // Mixed accounting periods and stages
    // must not become a single total.
    totalRevenue: null,
    totalVerifiedBankDeposit: null,

    publicExportAuthorized: false,
    persistentStorage: false
  });
}
