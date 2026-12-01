
import assert from "node:assert/strict";

import {
  CRM_TABS,
  LINK_HEADERS,
  SALES_HEADERS,
  normalizeAmount,
  normalizeRate,
  normalizeLinks,
  normalizeSales,
  detectDuplicateCandidates,
  aggregateSales,
  matchProducts,
  createCrmSnapshotStore
} from "../../modules/data/crm.mjs";

let currentTime =
  Date.parse("2026-12-01T03:00:00Z");

const clock = () => currentTime;

const sourceTime =
  "2026-12-01T02:00:00Z";

function link(name, overrides = {}) {
  const row = [
    "사용",
    "TEST",
    name,
    "https://example.invalid/private",
    "TEST-KEYWORD",
    "",
    1,
    100000,
    0.1,
    10000,
    999999,
    999,
    "S",
    45
  ];

  for (const [index, value] of
    Object.entries(overrides)) {
    row[Number(index)] = value;
  }

  return row;
}

function sale({
  name = "TEST-A",
  status = "결제완료",
  orderedAt = "2026-11-30 12:00:00",
  cancelledAt = "-",
  quantity = 1,
  amount = 100000,
  reward = 10000,
  performance = "직접 실적"
} = {}) {
  return [
    "",
    orderedAt,
    cancelledAt,
    status,
    "TEST-STORE",
    name,
    "단일상품",
    "TEST-OPTION",
    quantity,
    amount,
    reward,
    performance
  ];
}

function salesTable(account, rows) {
  const prefix = account === "beauty"
    ? [[]]
    : [[], []];

  return [
    ...prefix,
    ["", ...SALES_HEADERS],
    ...rows
  ];
}

const payment = sale();

const cancelled = sale({
  status: "취소완료",
  orderedAt: "-",
  cancelledAt: "2026-12-01 09:00:00",
  quantity: -1,
  amount: -100000,
  reward: -10000
});

const partial = sale({
  status: "부분취소",
  orderedAt: "-",
  cancelledAt: "2026-12-01 10:00:00",
  quantity: -1,
  amount: -20000,
  reward: -2000
});

const indirect = sale({
  name: "TEST-B",
  performance: "간접 실적",
  amount: 50000,
  reward: 5000
});

const links = [
  LINK_HEADERS,
  link("TEST-A"),
  link("TEST-B"),
  link("TEST-C"),
  link("TEST-C", { 0: "" })
];

const sales = salesTable(
  "beauty",
  [
    payment,
    [...payment],
    cancelled,
    partial,
    indirect
  ]
);

const input = {
  fullSnapshot: true,
  status: "available",
  dataAsOf: sourceTime,
  linkRows: links,
  salesRows: sales
};

// 1. Exact tab mapping.
assert.equal(
  CRM_TABS.beauty.sales,
  "CRM 판매 실적_뷰티"
);

assert.equal(
  CRM_TABS.living.salesHeaderRow,
  3
);

// 2. Numeric amount normalization.
assert.equal(
  normalizeAmount("89,000"),
  89000
);

assert.equal(
  normalizeAmount("-20,000"),
  -20000
);

// 3. Missing amount is null.
assert.equal(normalizeAmount(""), null);

// 4. Invalid amount rejection.
assert.throws(
  () => normalizeAmount("89,00"),
  /INVALID_AMOUNT/
);

// 5. Rate normalization.
assert.equal(normalizeRate(0.48), 0.48);
assert.equal(normalizeRate("48%"), 0.48);

// 6. Ambiguous and negative rates.
assert.throws(
  () => normalizeRate(48),
  /INVALID_RATE/
);

assert.throws(
  () => normalizeRate(-0.1),
  /INVALID_RATE/
);

// 7. CRM link normalization.
const normalizedLinks =
  normalizeLinks("beauty", links);

assert.equal(
  normalizedLinks.products.length,
  4
);

assert.equal(
  normalizedLinks.issues.length,
  0
);

// 8. Per-unit reward calculation.
assert.equal(
  normalizedLinks.products[0]
    .expectedRewardPerUnit,
  10000
);

// 9. Legacy score retained.
assert.equal(
  normalizedLinks.products[0].legacyScore,
  45
);

// 10. Inactive product preserved.
assert.equal(
  normalizedLinks.products[3].active,
  false
);

// 11. Header mismatch rejection.
assert.throws(
  () => normalizeLinks(
    "beauty",
    [["INVALID"]]
  ),
  /HEADER_MISMATCH/
);

// 12. Sales normalization.
const normalizedSales =
  normalizeSales("beauty", sales);

assert.equal(
  normalizedSales.transactions.length,
  5
);

assert.equal(
  normalizedSales.issues.length,
  0
);

// 13. Living header offset.
assert.equal(
  normalizeSales(
    "living",
    salesTable("living", [payment])
  ).transactions.length,
  1
);

// 14. Duplicate candidates retained.
const duplicates =
  detectDuplicateCandidates(
    normalizedSales.transactions
  );

assert.equal(
  duplicates.candidateGroupCount,
  1
);

assert.equal(
  duplicates.candidateRowCount,
  2
);

assert.equal(
  duplicates.removedRowCount,
  0
);

// 15. Cancellation month.
assert.equal(
  normalizedSales.transactions[2]
    .transactionMonth,
  "2026-12"
);

// 16. Gross sales and cancellations.
const aggregated = aggregateSales(
  normalizedSales.transactions
);

assert.equal(
  aggregated.totals.grossSalesAmount,
  250000
);

assert.equal(
  aggregated.totals.cancellationAmount,
  -100000
);

assert.equal(
  aggregated.totals.partialCancellationAmount,
  -20000
);

// 17. Net sales.
assert.equal(
  aggregated.totals.netSalesAmount,
  130000
);

// 18. Net estimated reward.
assert.equal(
  aggregated.totals.netEstimatedReward,
  13000
);

// 19. Monthly occurrence accounting.
assert.equal(
  aggregated.monthly[0].netSalesAmount,
  250000
);

assert.equal(
  aggregated.monthly[1].netSalesAmount,
  -120000
);

// 20. Direct and indirect separation.
assert.equal(
  aggregated.direct.netEstimatedReward,
  8000
);

assert.equal(
  aggregated.indirect.netEstimatedReward,
  5000
);

// 21. Unknown settlement.
assert.equal(
  aggregated.totals.confirmedSettlement,
  null
);

assert.equal(
  aggregated.totals.verifiedDeposit,
  null
);

// 22. Unique product matching.
const matched = matchProducts(
  normalizedLinks.products,
  normalizedSales.transactions
);

assert.equal(
  matched.products[0].productMatchStatus,
  "unique_match"
);

assert.equal(
  matched.products[0].historicalDirectReward,
  8000
);

// 23. Indirect sales not attributed
// as direct product revenue.
assert.equal(
  matched.products[1].historicalDirectReward,
  null
);

// 24. Ambiguous product names.
assert.equal(
  matched.products[2].productMatchStatus,
  "ambiguous_match"
);

assert.equal(
  matched.products[3].historicalDirectReward,
  null
);

// 25. Ambiguous group revenue counted once.
const ambiguousSales = normalizeSales(
  "beauty",
  salesTable("beauty", [
    sale({ name: "TEST-C" })
  ])
);

const ambiguous = matchProducts(
  normalizedLinks.products,
  ambiguousSales.transactions
);

assert.equal(
  ambiguous.groups.find(
    item => item.productName === "TEST-C"
  ).directReward,
  10000
);

assert.equal(
  ambiguous.products[2].historicalDirectReward,
  null
);

assert.equal(
  ambiguous.products[3].historicalDirectReward,
  null
);

// 26. Invalid cancellation sign.
const invalidCancel = normalizeSales(
  "beauty",
  salesTable("beauty", [
    sale({
      status: "취소완료",
      cancelledAt: "2026-12-01 09:00:00"
    })
  ])
);

assert.equal(
  invalidCancel.issues[0].code,
  "INVALID_CANCELLATION_SIGN"
);

// 27. Missing cancellation date.
const missingDate = normalizeSales(
  "beauty",
  salesTable("beauty", [
    sale({
      status: "취소완료",
      orderedAt: "-",
      quantity: -1,
      amount: -10000,
      reward: -1000
    })
  ])
);

assert.equal(
  missingDate.issues[0].code,
  "TRANSACTION_DATE_REQUIRED"
);

// 28. Invalid calendar date.
const invalidDate = normalizeSales(
  "beauty",
  salesTable("beauty", [
    sale({
      orderedAt: "2026-02-30 12:00:00"
    })
  ])
);

assert.equal(
  invalidDate.issues[0].code,
  "INVALID_TRANSACTION_DATE"
);

// 29. KST month boundary.
const boundary = normalizeSales(
  "beauty",
  salesTable("beauty", [
    sale({
      orderedAt: "2026-11-30T14:59:59Z"
    }),
    sale({
      orderedAt: "2026-11-30T15:00:00Z"
    })
  ])
);

assert.equal(
  boundary.transactions[0].transactionMonth,
  "2026-11"
);

assert.equal(
  boundary.transactions[1].transactionMonth,
  "2026-12"
);

// 30. Initial snapshot state.
const store = createCrmSnapshotStore({
  clock
});

assert.equal(
  store.get("beauty").data,
  null
);

// 31. Complete snapshot accepted.
assert.equal(
  store.replace("beauty", input).ok,
  true
);

// 32. Repeated batch does not accumulate.
store.replace("beauty", input);

assert.equal(
  store.get("beauty").data.transactionCount,
  5
);

// 33. Missing account prevents total.
assert.equal(
  store.summary().totals,
  null
);

// 34. Partial batch rejected.
const rejected = store.replace(
  "beauty",
  {
    ...input,
    fullSnapshot: false
  }
);

assert.equal(rejected.ok, false);

assert.equal(
  rejected.retainedPreviousSnapshot,
  true
);

// 35. Previous data retained and stale.
assert.equal(
  store.get("beauty").data.transactionCount,
  5
);

assert.equal(
  store.get("beauty").status,
  "stale"
);

// 36. Invalid row rejects whole batch.
const badBatch = store.replace(
  "beauty",
  {
    ...input,
    salesRows: salesTable(
      "beauty",
      [payment, ["", "INVALID"]]
    )
  }
);

assert.equal(
  badBatch.errorCode,
  "ROW_VALIDATION_FAILED"
);

assert.equal(
  store.get("beauty").data.transactionCount,
  5
);

// 37. Older batch rejected.
assert.equal(
  store.replace("beauty", {
    ...input,
    dataAsOf: "2026-11-30T00:00:00Z"
  }).errorCode,
  "OLDER_SNAPSHOT"
);

// 38. Future source timestamp rejected.
assert.equal(
  store.replace("beauty", {
    ...input,
    dataAsOf: "2026-12-02T00:00:00Z"
  }).errorCode,
  "INVALID_SOURCE_TIMESTAMP"
);

// 39. Recovery after successful read.
store.replace("beauty", input);

assert.equal(
  store.get("beauty").status,
  "available"
);

// 40. Cross-account aggregation.
store.replace("living", {
  ...input,
  salesRows: salesTable(
    "living",
    [payment]
  )
});

assert.equal(
  store.summary().totals.netSalesAmount,
  230000
);

// 41. No cross-account product attribution.
assert.equal(
  store.get("living").data.products[0]
    .historicalDirectReward,
  10000
);

// 42. Snapshot isolation.
const snapshot = store.get("beauty");

snapshot.data.transactionCount = 999;

assert.equal(
  store.get("beauty").data.transactionCount,
  5
);

// 43. Raw URLs and legacy revenue excluded.
const serialized = JSON.stringify(
  store.summary()
);

assert.ok(
  !serialized.includes(
    "example.invalid"
  )
);

assert.ok(
  !serialized.includes("999999")
);

// 44. Source stale state preserved.
store.replace("beauty", {
  ...input,
  status: "stale"
});

assert.equal(
  store.get("beauty").status,
  "stale"
);

assert.equal(
  store.summary().totals,
  null
);

// 45. Different source times
// prevent combined totals.
store.replace("beauty", {
  ...input,
  dataAsOf: "2026-12-01T02:30:00Z"
});

assert.equal(
  store.summary().sameSourceTime,
  false
);

assert.equal(
  store.summary().totals,
  null
);

// 46. Automatic freshness check on read.
currentTime += 25 * 60 * 60 * 1000;

assert.equal(
  store.get("beauty").status,
  "stale"
);

// 47. No write or persistence API.
assert.equal(store.write, undefined);
assert.equal(store.save, undefined);

assert.equal(
  store.summary().persistentStorage,
  false
);

console.log(
  "DATA-04-A: ALL 47 TEST GROUPS PASSED"
);
