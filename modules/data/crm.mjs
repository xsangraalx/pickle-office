
/**
 * Pickle AI Village
 * DATA-04-A | CRM normalization and aggregation
 * Version: 0.1.0
 *
 * Read-only, in-memory processing.
 * No network, persistence or external dependencies.
 */

export const SCHEMA_VERSION = "0.1.0";

export const ACCOUNTS = Object.freeze([
  "beauty",
  "living"
]);

export const CRM_TABS = Object.freeze({
  beauty: Object.freeze({
    links: "CRM링크",
    sales: "CRM 판매 실적_뷰티",
    salesHeaderRow: 2
  }),
  living: Object.freeze({
    links: "CRM링크",
    sales: "CRM 판매 실적_리빙",
    salesHeaderRow: 3
  })
});

export const LINK_HEADERS = Object.freeze([
  "사용여부",
  "카테고리",
  "제품명",
  "URL",
  "연관키워드",
  "수동확정 키워드",
  "우선순위",
  "판매가",
  "추정 리워드율",
  "1건당 리워드",
  "과거 직접수익",
  "직접 판매수량",
  "성과등급",
  "CRM 성과점수"
]);

export const SALES_HEADERS = Object.freeze([
  "주문일시",
  "취소일시",
  "주문상태",
  "스토어명",
  "상품명",
  "상품 유형",
  "옵션정보",
  "판매수량",
  "판매금액",
  "예상 수익",
  "실적 유형"
]);

const ORDER_STATUS = [
  "결제완료",
  "취소완료",
  "부분취소"
];

const PERFORMANCE_TYPES = [
  "직접 실적",
  "간접 실적"
];

const copy = value =>
  JSON.parse(JSON.stringify(value));

const text = value =>
  String(value ?? "").trim();

const nullableText = value =>
  text(value) || null;

function empty(value) {
  return value == null || text(value) === "";
}

function blankRow(row) {
  return row.every(empty);
}

export function normalizeAmount(value) {
  if (empty(value)) return null;

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("INVALID_AMOUNT");
    }
    return value;
  }

  if (typeof value !== "string") {
    throw new Error("INVALID_AMOUNT");
  }

  const raw = value.trim();

  if (
    !/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/
      .test(raw)
  ) {
    throw new Error("INVALID_AMOUNT");
  }

  const result = Number(
    raw.replace(/,/g, "")
  );

  if (!Number.isFinite(result)) {
    throw new Error("INVALID_AMOUNT");
  }

  return result;
}

export function normalizeRate(value) {
  if (empty(value)) return null;

  let result;

  if (typeof value === "number") {
    result = value;
  } else if (
    typeof value === "string" &&
    /^\d+(?:\.\d+)?%$/.test(value.trim())
  ) {
    result = Number(
      value.trim().slice(0, -1)
    ) / 100;
  } else if (
    typeof value === "string" &&
    /^\d+(?:\.\d+)?$/.test(value.trim())
  ) {
    result = Number(value);
  } else {
    throw new Error("INVALID_RATE");
  }

  if (
    !Number.isFinite(result) ||
    result < 0 ||
    result > 1
  ) {
    throw new Error("INVALID_RATE");
  }

  return result;
}

function requireAccount(account) {
  if (!ACCOUNTS.includes(account)) {
    throw new Error("INVALID_ACCOUNT");
  }
}

function parseDate(value) {
  if (
    empty(value) ||
    text(value) === "-"
  ) {
    return null;
  }

  if (typeof value !== "string") {
    throw new Error("INVALID_TRANSACTION_DATE");
  }

  const raw = value.trim();

  // Explicit timezone timestamps.
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/
      .test(raw)
  ) {
    const time = Date.parse(raw);

    if (!Number.isFinite(time)) {
      throw new Error("INVALID_TRANSACTION_DATE");
    }

    return new Date(time).toISOString();
  }

  // Unzoned sheet dates are interpreted as KST.
  const match = raw.match(
    /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );

  if (!match) {
    throw new Error("INVALID_TRANSACTION_DATE");
  }

  const [
    , year, month, day,
    hour = "0",
    minute = "0",
    second = "0"
  ] = match;

  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const h = Number(hour);
  const min = Number(minute);
  const sec = Number(second);

  const utc = Date.UTC(
    y, m - 1, d, h, min, sec
  );

  const check = new Date(utc);

  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d ||
    check.getUTCHours() !== h ||
    check.getUTCMinutes() !== min ||
    check.getUTCSeconds() !== sec
  ) {
    throw new Error("INVALID_TRANSACTION_DATE");
  }

  return new Date(
    utc - 9 * 60 * 60 * 1000
  ).toISOString();
}

function monthKST(iso) {
  const date = new Date(
    Date.parse(iso) + 9 * 60 * 60 * 1000
  );

  return date.toISOString().slice(0, 7);
}

function verifyHeaders(
  rows,
  headerRow,
  startColumn,
  expected
) {
  if (!Array.isArray(rows)) {
    throw new Error("INVALID_TABLE");
  }

  const actual = rows[headerRow - 1];

  if (!Array.isArray(actual)) {
    throw new Error("HEADER_NOT_FOUND");
  }

  expected.forEach((header, index) => {
    if (
      text(actual[startColumn + index]) !==
      header
    ) {
      throw new Error("HEADER_MISMATCH");
    }
  });
}

function issue(code, rowNumber) {
  return {
    code,
    rowNumber
  };
}

export function normalizeLinks(
  account,
  rows
) {
  requireAccount(account);

  verifyHeaders(
    rows, 1, 0, LINK_HEADERS
  );

  const products = [];
  const issues = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];

    if (!Array.isArray(row)) {
      issues.push(
        issue("INVALID_ROW", i + 1)
      );
      continue;
    }

    if (blankRow(row)) continue;

    try {
      const name = text(row[2]);

      if (!name) {
        throw new Error("PRODUCT_NAME_REQUIRED");
      }

      const price = normalizeAmount(row[7]);
      const rate = normalizeRate(row[8]);

      const legacyScore =
        normalizeAmount(row[13]);

      if (price !== null && price < 0) {
        throw new Error("INVALID_PRICE");
      }

      if (
        legacyScore !== null &&
        (legacyScore < 0 || legacyScore > 60)
      ) {
        throw new Error("INVALID_LEGACY_SCORE");
      }

      const usage = text(row[0]);

      if (usage !== "" && usage !== "사용") {
        throw new Error("INVALID_USAGE");
      }

      products.push({
        account,

        // Snapshot-local row reference.
        // Not a permanent product ID.
        rowRef: `${account}:link:${i + 1}`,

        active: usage === "사용",
        category: nullableText(row[1]),
        productName: name,
        price,
        rate,

        expectedRewardPerUnit:
          price === null || rate === null
            ? null
            : price * rate,

        legacyGrade: nullableText(row[12]),
        legacyScore,

        // Recomputed from transaction rows.
        historicalDirectReward: null,
        historicalDirectQuantity: null,
        hasDirectSalesEvidence: null,
        productMatchStatus: "unknown"
      });

    } catch (error) {
      issues.push(
        issue(error.message, i + 1)
      );
    }
  }

  return {
    products,
    issues
  };
}

export function normalizeSales(
  account,
  rows
) {
  requireAccount(account);

  const headerRow =
    CRM_TABS[account].salesHeaderRow;

  verifyHeaders(
    rows,
    headerRow,
    1,
    SALES_HEADERS
  );

  const transactions = [];
  const issues = [];

  for (
    let i = headerRow;
    i < rows.length;
    i++
  ) {
    const row = rows[i];

    if (!Array.isArray(row)) {
      issues.push(
        issue("INVALID_ROW", i + 1)
      );
      continue;
    }

    if (blankRow(row)) continue;

    try {
      const status = text(row[3]);
      const productName = text(row[5]);
      const performanceType = text(row[11]);

      if (!ORDER_STATUS.includes(status)) {
        throw new Error("INVALID_ORDER_STATUS");
      }

      if (
        !PERFORMANCE_TYPES
          .includes(performanceType)
      ) {
        throw new Error("INVALID_PERFORMANCE_TYPE");
      }

      if (!productName) {
        throw new Error("PRODUCT_NAME_REQUIRED");
      }

      const quantity =
        normalizeAmount(row[8]);

      const salesAmount =
        normalizeAmount(row[9]);

      const estimatedReward =
        normalizeAmount(row[10]);

      if (
        quantity === null ||
        salesAmount === null ||
        estimatedReward === null
      ) {
        throw new Error("MISSING_TRANSACTION_AMOUNT");
      }

      if (!Number.isInteger(quantity)) {
        throw new Error("INVALID_QUANTITY");
      }

      const cancellation =
        status !== "결제완료";

      if (
        cancellation &&
        (
          quantity >= 0 ||
          salesAmount > 0 ||
          estimatedReward > 0
        )
      ) {
        throw new Error("INVALID_CANCELLATION_SIGN");
      }

      if (
        !cancellation &&
        (
          quantity <= 0 ||
          salesAmount < 0 ||
          estimatedReward < 0
        )
      ) {
        throw new Error("INVALID_PAYMENT_SIGN");
      }

      const orderedAt = parseDate(row[1]);
      const cancelledAt = parseDate(row[2]);

      const occurredAt = cancellation
        ? cancelledAt
        : orderedAt;

      if (!occurredAt) {
        throw new Error("TRANSACTION_DATE_REQUIRED");
      }

      transactions.push({
        account,
        rowRef: `${account}:sale:${i + 1}`,
        productName,
        storeName: nullableText(row[4]),
        productType: nullableText(row[6]),
        option: nullableText(row[7]),
        status,
        performanceType,
        orderedAt,
        cancelledAt,
        occurredAt,
        transactionMonth: monthKST(occurredAt),
        quantity,
        salesAmount,
        estimatedReward
      });

    } catch (error) {
      issues.push(
        issue(error.message, i + 1)
      );
    }
  }

  return {
    transactions,
    issues
  };
}

/**
 * Detect suspicious repetitions.
 * Never remove any transaction.
 */
export function detectDuplicateCandidates(
  transactions
) {
  const groups = new Map();

  for (const item of transactions) {
    const key = JSON.stringify([
      item.account,
      item.status,
      item.occurredAt,
      item.productName,
      item.option,
      item.salesAmount
    ]);

    if (!groups.has(key)) {
      groups.set(key, []);
    }

    groups.get(key).push(item.rowRef);
  }

  const candidates = [...groups.values()]
    .filter(group => group.length > 1);

  return {
    candidateGroupCount: candidates.length,

    candidateRowCount: candidates.reduce(
      (sum, group) => sum + group.length,
      0
    ),

    removedRowCount: 0,

    groups: candidates.map(rowRefs => ({
      rowRefs: [...rowRefs],
      count: rowRefs.length,
      status: "unverified"
    }))
  };
}

function emptyTotals() {
  return {
    paymentRows: 0,
    cancellationRows: 0,
    partialCancellationRows: 0,

    grossSalesAmount: 0,
    cancellationAmount: 0,
    partialCancellationAmount: 0,
    netSalesAmount: 0,

    grossEstimatedReward: 0,
    cancellationReward: 0,
    netEstimatedReward: 0,

    grossQuantity: 0,
    cancelledQuantity: 0,
    netQuantity: 0,

    confirmedSettlement: null,
    verifiedDeposit: null
  };
}

function addTransaction(totals, item) {
  if (item.status === "결제완료") {
    totals.paymentRows++;
    totals.grossSalesAmount +=
      item.salesAmount;

    totals.grossEstimatedReward +=
      item.estimatedReward;

    totals.grossQuantity += item.quantity;

  } else {
    if (item.status === "취소완료") {
      totals.cancellationRows++;
      totals.cancellationAmount +=
        item.salesAmount;
    } else {
      totals.partialCancellationRows++;
      totals.partialCancellationAmount +=
        item.salesAmount;
    }

    totals.cancellationReward +=
      item.estimatedReward;

    totals.cancelledQuantity +=
      item.quantity;
  }

  totals.netSalesAmount += item.salesAmount;

  totals.netEstimatedReward +=
    item.estimatedReward;

  totals.netQuantity += item.quantity;
}

export function aggregateSales(transactions) {
  const totals = emptyTotals();
  const months = new Map();

  const direct = emptyTotals();
  const indirect = emptyTotals();

  for (const item of transactions) {
    addTransaction(totals, item);

    if (!months.has(item.transactionMonth)) {
      months.set(
        item.transactionMonth,
        emptyTotals()
      );
    }

    addTransaction(
      months.get(item.transactionMonth),
      item
    );

    addTransaction(
      item.performanceType === "직접 실적"
        ? direct
        : indirect,
      item
    );
  }

  return {
    basis: "transaction_occurrence_month",
    totals,

    direct,
    indirect,

    monthly: [...months.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, values]) => ({
        month,
        ...values
      }))
  };
}

/**
 * Match within each account only.
 * Include inactive CRM rows in ambiguity checks.
 */
export function matchProducts(
  products,
  transactions
) {
  const groups = new Map();

  function key(account, name) {
    return JSON.stringify([account, name]);
  }

  function ensure(account, productName) {
    const id = key(account, productName);

    if (!groups.has(id)) {
      groups.set(id, {
        account,
        productName,
        productRows: [],
        directReward: 0,
        directQuantity: 0,
        directPaymentRows: 0,
        directTransactionRows: 0
      });
    }

    return groups.get(id);
  }

  for (const product of products) {
    ensure(
      product.account,
      product.productName
    ).productRows.push(product.rowRef);
  }

  for (const item of transactions) {
    const group = ensure(
      item.account,
      item.productName
    );

    if (
      item.performanceType !== "직접 실적"
    ) {
      continue;
    }

    group.directReward +=
      item.estimatedReward;

    group.directQuantity += item.quantity;

    group.directTransactionRows++;

    if (item.status === "결제완료") {
      group.directPaymentRows++;
    }
  }

  const matchedProducts = products.map(
    product => {
      const group = groups.get(
        key(
          product.account,
          product.productName
        )
      );

      const ambiguous =
        group.productRows.length > 1;

      const observed =
        group.directTransactionRows > 0;

      return {
        ...product,

        productMatchStatus: ambiguous
          ? "ambiguous_match"
          : observed
            ? "unique_match"
            : "unmatched",

        historicalDirectReward:
          ambiguous || !observed
            ? null
            : group.directReward,

        historicalDirectQuantity:
          ambiguous || !observed
            ? null
            : group.directQuantity,

        hasDirectSalesEvidence:
          ambiguous
            ? null
            : group.directPaymentRows > 0
      };
    }
  );

  return {
    products: matchedProducts,

    groups: [...groups.values()].map(
      group => ({
        ...group,

        productMatchStatus:
          group.productRows.length > 1
            ? "ambiguous_match"
            : group.productRows.length === 1 &&
                group.directTransactionRows > 0
              ? "unique_match"
              : "unmatched",

        directReward:
          group.directTransactionRows > 0
            ? group.directReward
            : null,

        directQuantity:
          group.directTransactionRows > 0
            ? group.directQuantity
            : null
      })
    )
  };
}

/**
 * Whole-account snapshots only.
 * Caller must provide complete table reads.
 *
 * fullSnapshot is a caller assertion,
 * not independent proof of completeness.
 */
export function createCrmSnapshotStore({
  clock = () => Date.now(),
  staleAfterMs = 86400000
} = {}) {
  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  if (
    !Number.isFinite(staleAfterMs) ||
    staleAfterMs <= 0
  ) {
    throw new Error("INVALID_STALE_THRESHOLD");
  }

  const snapshots = new Map();
  const attempts = new Map();

  function now() {
    const time = clock();

    if (!Number.isFinite(time)) {
      throw new Error("INVALID_CLOCK_VALUE");
    }

    return time;
  }

  function reject(account, code, issues = []) {
    attempts.set(account, {
      ok: false,
      errorCode: code,
      attemptedAt: new Date(now()).toISOString(),
      issues: copy(issues)
    });

    return {
      ok: false,
      account,
      errorCode: code,
      retainedPreviousSnapshot:
        snapshots.has(account),
      issues: copy(issues)
    };
  }

  function replace(account, input = {}) {
    requireAccount(account);

    if (input.fullSnapshot !== true) {
      return reject(
        account,
        "INCOMPLETE_SNAPSHOT"
      );
    }

    if (
      !["available", "stale"]
        .includes(input.status)
    ) {
      return reject(
        account,
        "SOURCE_NOT_AVAILABLE"
      );
    }

    const sourceTime =
      Date.parse(input.dataAsOf);

    const currentTime = now();

    if (
      !Number.isFinite(sourceTime) ||
      sourceTime > currentTime
    ) {
      return reject(
        account,
        "INVALID_SOURCE_TIMESTAMP"
      );
    }

    const previous = snapshots.get(account);

    if (
      previous &&
      sourceTime < Date.parse(previous.dataAsOf)
    ) {
      return reject(
        account,
        "OLDER_SNAPSHOT"
      );
    }

    try {
      const links = normalizeLinks(
        account,
        input.linkRows
      );

      const sales = normalizeSales(
        account,
        input.salesRows
      );

      const issues = [
        ...links.issues.map(item => ({
          ...item,
          table: "links"
        })),

        ...sales.issues.map(item => ({
          ...item,
          table: "sales"
        }))
      ];

      // Reject the whole batch if any
      // nonblank row fails validation.
      if (issues.length) {
        return reject(
          account,
          "ROW_VALIDATION_FAILED",
          issues
        );
      }

      const matching = matchProducts(
        links.products,
        sales.transactions
      );

      const snapshot = {
        schemaVersion: SCHEMA_VERSION,
        account,

        dataAsOf:
          new Date(sourceTime).toISOString(),

        fetchedAt:
          new Date(currentTime).toISOString(),

        sourceStatus: input.status,

        productCount:
          links.products.length,

        transactionCount:
          sales.transactions.length,

        products: matching.products,
        productGroups: matching.groups,

        duplicates:
          detectDuplicateCandidates(
            sales.transactions
          ),

        sales: aggregateSales(
          sales.transactions
        )
      };

      snapshots.set(
        account,
        copy(snapshot)
      );

      attempts.set(account, {
        ok: true,
        errorCode: null,
        attemptedAt: snapshot.fetchedAt,
        issues: []
      });

      return {
        ok: true,
        account,
        productCount: snapshot.productCount,
        transactionCount:
          snapshot.transactionCount
      };

    } catch {
      return reject(
        account,
        "TABLE_VALIDATION_FAILED"
      );
    }
  }

  function get(account) {
    requireAccount(account);

    const snapshot = snapshots.get(account);

    const lastAttempt =
      attempts.get(account) ?? null;

    if (!snapshot) {
      return {
        account,
        status: "unknown",
        data: null,
        lastAttempt: copy(lastAttempt)
      };
    }

    const isStale =
      snapshot.sourceStatus === "stale" ||
      now() - Date.parse(snapshot.dataAsOf)
        >= staleAfterMs ||
      lastAttempt?.ok === false;

    return copy({
      account,
      status: isStale
        ? "stale"
        : "available",

      data: snapshot,
      lastAttempt
    });
  }

  function summary() {
    const accounts = ACCOUNTS.map(get);

    const complete = accounts.every(
      item => item.data !== null
    );

    const fresh = accounts.every(
      item => item.status === "available"
    );

    const sameSourceTime =
      complete &&
      accounts[0].data.dataAsOf ===
        accounts[1].data.dataAsOf;

    // No consolidated amount when
    // coverage or freshness is insufficient.
    let totals = null;

    if (complete && fresh && sameSourceTime) {
      totals = emptyTotals();

      for (const account of accounts) {
        const values =
          account.data.sales.totals;

        for (const field of Object.keys(totals)) {
          if (
            typeof totals[field] === "number"
          ) {
            totals[field] += values[field];
          }
        }
      }
    }

    return copy({
      schemaVersion: SCHEMA_VERSION,
      mode: "local_prototype",
      complete,
      fresh,
      sameSourceTime,
      totals,
      accounts,
      persistentStorage: false,
      orderDeduplicationGuaranteed: false
    });
  }

  return Object.freeze({
    replace,
    get,
    summary
  });
}
