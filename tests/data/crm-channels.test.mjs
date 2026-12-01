
import assert from "node:assert/strict";

import {
  COUPANG_HEADERS,
  SPEAK_HEADERS,
  MISO_HEADERS,
  DASHBOARD_HEADERS,
  CONDITION_POLICY,

  normalizeShoppingChannel,
  normalizeCoupang,
  normalizeSpeak,
  normalizeMiso,
  normalizeDashboard,
  reconcileDashboard,
  buildCrmChannelReport
} from "../../modules/data/crm-channels.mjs";

const NOW = Date.parse(
  "2026-12-01T03:00:00Z"
);

const SOURCE_TIME =
  "2026-12-01T02:00:00Z";

const opts = {
  now: NOW,
  currencyVerified: true
};

let passed = 0;

function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

function table(
  headerRow,
  columnOffset,
  headers,
  data
) {
  return [
    ...Array.from(
      { length: headerRow - 1 },
      () => []
    ),

    [
      ...Array(columnOffset).fill(""),
      ...headers
    ],

    ...data
  ];
}

function shopping(
  account = "beauty",
  reward = 13000,
  sales = 130000
) {
  return {
    status: "available",

    data: {
      account,
      sourceStatus: "available",
      dataAsOf: SOURCE_TIME,

      sales: {
        monthly: {
          "2026-11": {
            netEstimatedReward: reward,
            netSalesAmount: sales
          }
        }
      }
    }
  };
}

function coupangRow({
  month = "2026-11",
  member = "PRIVATE-MEMBER-ID",
  supply = 100000,
  tax = 3300,
  payout = 96700,
  date = "2026-11-30",
  status = "지급 완료"
} = {}) {
  return [
    "",
    month,
    member,
    supply,
    tax,
    payout,
    date,
    status,
    "",
    "https://example.invalid/PRIVATE-COUPANG"
  ];
}

function coupangTable(
  data = [coupangRow()]
) {
  return table(
    3, 1, COUPANG_HEADERS, data
  );
}

function speakRow({
  month = "2026-11",
  reward = 30000,
  sales = 300000,
  clicks = 100,
  signups = 10,
  conversions = 3,
  checked = "2026-11-30",
  collected = "2026-11-30",
  partner = "스픽",
  platform = "Tolt"
} = {}) {
  return [
    month,
    "PRIVATE-PARTNER-ID",
    partner,
    platform,
    "PRIVATE-ACCOUNT",
    clicks,
    signups,
    conversions,
    sales,
    reward,
    0.03,
    300,
    "",
    checked,
    collected,
    "COVERED"
  ];
}

function speakTable(
  data = [speakRow()]
) {
  return table(
    7, 0, SPEAK_HEADERS, data
  );
}

function misoRow({
  number = 1,
  deposit = 50000,
  date = "2025-06-20",
  balance = "",
  commission = ""
} = {}) {
  return [
    "",
    number,
    "TEST-CHANNEL",
    "TEST-TYPE",
    "PRIVATE-COMPANY",
    "2025-06-10",
    "6/10 예정",
    "",
    "PRIVATE-PRODUCT",
    "PRIVATE-KEYWORD",
    "https://example.invalid/PRIVATE-MISO",
    date,
    "PRIVATE-DEPOSITOR",
    "PRIVATE-BANK",
    deposit,
    balance,
    commission
  ];
}

function misoTable(
  data = [misoRow()]
) {
  return table(
    4, 2, MISO_HEADERS, data
  );
}

const channelMap = {
  [JSON.stringify([
    "쇼핑커넥트", "뷰티"
  ])]: "shopping_beauty",

  [JSON.stringify([
    "쇼핑커넥트", "리빙"
  ])]: "shopping_living",

  [JSON.stringify([
    "쿠팡", ""
  ])]: "coupang",

  [JSON.stringify([
    "스픽", ""
  ])]: "speak"
};

function dashboardRow({
  month = "2026-11",
  channel = "쇼핑커넥트",
  account = "뷰티",
  expected = 13000,
  confirmed = "",
  deposit = "",
  state = "COVERED"
} = {}) {
  return [
    month,
    channel,
    account,
    "",
    "",
    "",
    expected,
    confirmed,
    deposit,
    "",
    state,
    "",
    "PRIVATE-SOURCE-REF",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    ""
  ];
}

function dashboardTable(data) {
  return table(
    7, 0, DASHBOARD_HEADERS, data
  );
}

const fullInput = {
  beauty: shopping("beauty"),

  living: shopping(
    "living", 10000, 100000
  ),

  coupangRows: coupangTable(),
  speakRows: speakTable(),

  misoYearTables: {
    "2025": misoTable(),
    "2026": misoTable([])
  },

  verifiedCurrencies: [
    "shopping_beauty",
    "shopping_living",
    "coupang",
    "speak",
    "miso"
  ],

  now: NOW
};

test("01 shopping net reward", () => {
  const result =
    normalizeShoppingChannel(
      "beauty", shopping(), opts
    );

  assert.equal(
    result.records[0].accruedReward,
    13000
  );

  assert.equal(
    result.records[0].grossAmount,
    130000
  );
});

test("02 shopping negative adjustment", () => {
  const result =
    normalizeShoppingChannel(
      "beauty",
      shopping("beauty", -2000, -20000),
      opts
    );

  assert.equal(
    result.records[0].accruedReward,
    -2000
  );
});

test("03 shopping account isolation", () => {
  assert.throws(
    () => normalizeShoppingChannel(
      "living", shopping(), opts
    ),
    /ACCOUNT_MISMATCH/
  );
});

test("04 shopping missing snapshot", () => {
  const result =
    normalizeShoppingChannel(
      "beauty", null, opts
    );

  assert.equal(
    result.coverage,
    "not_loaded"
  );

  assert.equal(result.records.length, 0);
});

test("05 shopping stale source", () => {
  const input = shopping();

  input.status = "stale";

  const result =
    normalizeShoppingChannel(
      "beauty", input, opts
    );

  assert.equal(result.coverage, "stale");

  assert.equal(
    result.records[0].dataStatus,
    "stale"
  );
});

test("06 shopping age validation", () => {
  const input = shopping();

  input.data.dataAsOf =
    "2026-11-28T00:00:00Z";

  const result =
    normalizeShoppingChannel(
      "beauty", input, opts
    );

  assert.equal(result.sourceStale, true);
});

test("07 shopping future timestamp", () => {
  const input = shopping();

  input.data.dataAsOf =
    "2026-12-02T00:00:00Z";

  assert.throws(
    () => normalizeShoppingChannel(
      "beauty", input, opts
    ),
    /INVALID_SOURCE_TIMESTAMP/
  );
});

test("08 coupang payout fields", () => {
  const result =
    normalizeCoupang(
      coupangTable(), opts
    );

  const record = result.records[0];

  assert.equal(record.grossAmount, 100000);
  assert.equal(record.withholdingTax, 3300);
  assert.equal(record.scheduledPayout, 96700);

  assert.equal(
    record.platformReportedPayout,
    96700
  );
});

test("09 payout is not bank deposit", () => {
  const record =
    normalizeCoupang(
      coupangTable(), opts
    ).records[0];

  assert.equal(
    record.verifiedBankDeposit,
    null
  );

  assert.equal(record.recordedDeposit, null);
  assert.equal(record.confirmedSettlement, null);
  assert.equal(record.accruedReward, null);
});

test("10 settlement month retained", () => {
  const record =
    normalizeCoupang(
      coupangTable(), opts
    ).records[0];

  assert.equal(
    record.periodBasis,
    "settlement_month"
  );
});

test("11 incomplete paid record", () => {
  const result =
    normalizeCoupang(
      coupangTable([
        coupangRow({ date: "" })
      ]),
      opts
    );

  assert.equal(
    result.records[0].platformReportedPayout,
    null
  );

  assert.equal(
    result.coverage,
    "partial"
  );
});

test("12 future payout date", () => {
  const result =
    normalizeCoupang(
      coupangTable([
        coupangRow({
          date: "2026-12-20"
        })
      ]),
      opts
    );

  assert.equal(
    result.records[0].platformReportedPayout,
    null
  );
});

test("13 unknown payout status", () => {
  const result =
    normalizeCoupang(
      coupangTable([
        coupangRow({
          status: "UNRECOGNIZED"
        })
      ]),
      opts
    );

  assert.equal(
    result.records[0].platformReportedPayout,
    null
  );

  assert.ok(result.issues.some(
    item =>
      item.code === "UNKNOWN_PAYOUT_STATUS"
  ));
});

test("14 payout arithmetic check", () => {
  const result =
    normalizeCoupang(
      coupangTable([
        coupangRow({ payout: 90000 })
      ]),
      opts
    );

  assert.equal(
    result.records[0].arithmeticConsistent,
    false
  );
});

test("15 ambiguous coupang group", () => {
  const result =
    normalizeCoupang(
      coupangTable([
        coupangRow(),
        coupangRow()
      ]),
      opts
    );

  assert.equal(result.records.length, 0);

  assert.equal(
    result.duplicateCandidates[0].count,
    2
  );
});

test("16 speak accrued fee", () => {
  const record =
    normalizeSpeak(
      speakTable(), opts
    ).records[0];

  assert.equal(record.accruedReward, 30000);

  assert.equal(
    record.periodBasis,
    "accrual_month"
  );
});

test("17 speak settlement unknown", () => {
  const record =
    normalizeSpeak(
      speakTable(), opts
    ).records[0];

  assert.equal(record.confirmedSettlement, null);
  assert.equal(record.scheduledPayout, null);
  assert.equal(record.verifiedBankDeposit, null);
});

test("18 speak and Tolt single channel", () => {
  const result =
    normalizeSpeak(
      speakTable(), opts
    );

  assert.equal(result.channelId, "speak");
  assert.equal(result.records.length, 1);
});

test("19 future blank month", () => {
  const result =
    normalizeSpeak(
      speakTable([
        speakRow({
          month: "2027-01",
          reward: "",
          sales: "",
          clicks: "",
          signups: "",
          conversions: "",
          checked: "",
          collected: ""
        })
      ]),
      opts
    );

  assert.equal(result.records.length, 0);

  assert.equal(
    result.placeholders[0].status,
    "future_placeholder"
  );
});

test("20 future zero placeholder", () => {
  const result =
    normalizeSpeak(
      speakTable([
        speakRow({
          month: "2027-01",
          reward: 0,
          sales: 0,
          clicks: 0,
          signups: 0,
          conversions: 0,
          checked: "",
          collected: ""
        })
      ]),
      opts
    );

  assert.equal(result.records.length, 0);
});

test("21 observed zero remains zero", () => {
  const result =
    normalizeSpeak(
      speakTable([
        speakRow({ reward: 0 })
      ]),
      opts
    );

  assert.equal(
    result.records[0].accruedReward,
    0
  );
});

test("22 missing fee remains null", () => {
  const result =
    normalizeSpeak(
      speakTable([
        speakRow({ reward: "" })
      ]),
      opts
    );

  assert.equal(
    result.records[0].accruedReward,
    null
  );
});

test("23 duplicate speak month", () => {
  const result =
    normalizeSpeak(
      speakTable([
        speakRow(),
        speakRow()
      ]),
      opts
    );

  assert.equal(result.records.length, 0);

  assert.equal(
    result.duplicateCandidates.length,
    1
  );
});

test("24 extra conversion ledger ignored", () => {
  const row = speakRow();

  row[69] = 99999999;
  row[70] = "TOTAL";

  const result =
    normalizeSpeak(
      speakTable([row]), opts
    );

  assert.equal(
    result.records[0].accruedReward,
    30000
  );
});

test("25 miso recorded deposit", () => {
  const result =
    normalizeMiso({
      "2025": misoTable(),
      "2026": misoTable([])
    }, opts);

  const record = result.records[0];

  assert.equal(record.recordedDeposit, 50000);
  assert.equal(record.period, "2025-06");

  assert.equal(
    record.periodBasis,
    "recorded_deposit_month"
  );
});

test("26 miso bank verification unknown", () => {
  const record =
    normalizeMiso({
      "2025": misoTable()
    }, opts).records[0];

  assert.equal(
    record.verifiedBankDeposit,
    null
  );

  assert.equal(record.accruedReward, null);
  assert.equal(record.confirmedSettlement, null);
});

test("27 copied empty skeleton ignored", () => {
  const result =
    normalizeMiso({
      "2025": misoTable(),

      "2026": misoTable([
        ["", 1, "TEST-CHANNEL"],
        ["", 2, "TEST-CHANNEL"]
      ])
    }, opts);

  assert.equal(result.records.length, 1);
});

test("28 cross-year duplicate quarantine", () => {
  const result =
    normalizeMiso({
      "2025": misoTable([
        misoRow({ number: 1 })
      ]),

      "2026": misoTable([
        misoRow({ number: 999 })
      ])
    }, opts);

  assert.equal(result.records.length, 0);

  assert.equal(
    result.duplicateCandidates[0].count,
    2
  );
});

test("29 miso missing deposit date", () => {
  const result =
    normalizeMiso({
      "2025": misoTable([
        misoRow({ date: "" })
      ])
    }, opts);

  assert.equal(result.records.length, 0);

  assert.equal(
    result.undatedRecords.length,
    1
  );
});

test("30 miso planned date not inferred", () => {
  const result =
    normalizeMiso({
      "2025": misoTable([
        misoRow({
          date: "6/10 예정"
        })
      ])
    }, opts);

  assert.equal(result.records.length, 0);

  assert.ok(result.issues.some(
    item =>
      item.code === "INVALID_DEPOSIT_DATE"
  ));
});

test("31 blank balance not zero", () => {
  const record =
    normalizeMiso({
      "2025": misoTable()
    }, opts).records[0];

  assert.equal(record.outstandingBalance, null);
  assert.equal(record.commission, null);
});

test("32 missing year partial coverage", () => {
  const result =
    normalizeMiso({
      "2025": misoTable()
    }, opts);

  assert.equal(result.coverage, "partial");
});

test("33 exact header validation", () => {
  assert.throws(
    () => normalizeCoupang(
      [[], [], ["INVALID"]], opts
    ),
    /HEADER_MISMATCH/
  );
});

test("34 dashboard comparison only", () => {
  const result =
    normalizeDashboard(
      dashboardTable([
        dashboardRow()
      ]),
      { channelMap }
    );

  assert.equal(result.comparisonOnly, true);

  assert.equal(
    result.includedInRevenueTotals,
    false
  );
});

test("35 dashboard unknown channel", () => {
  const result =
    normalizeDashboard(
      dashboardTable([
        dashboardRow({
          channel: "UNKNOWN"
        })
      ]),
      { channelMap }
    );

  assert.equal(result.records.length, 0);

  assert.equal(
    result.issues[0].code,
    "UNMAPPED_DASHBOARD_CHANNEL"
  );
});

test("36 dashboard matching value", () => {
  const source =
    normalizeShoppingChannel(
      "beauty", shopping(), opts
    );

  const dashboard =
    normalizeDashboard(
      dashboardTable([
        dashboardRow()
      ]),
      { channelMap }
    );

  const result =
    reconcileDashboard(
      source.records,
      dashboard
    );

  assert.equal(result[0].status, "MATCH");
  assert.equal(result[0].difference, 0);
});

test("37 dashboard difference", () => {
  const source =
    normalizeShoppingChannel(
      "beauty", shopping(), opts
    );

  const dashboard =
    normalizeDashboard(
      dashboardTable([
        dashboardRow({
          expected: 15000
        })
      ]),
      { channelMap }
    );

  const result =
    reconcileDashboard(
      source.records,
      dashboard
    );

  assert.equal(
    result[0].status,
    "DIFFERENCE"
  );

  assert.equal(result[0].difference, -2000);

  assert.equal(
    result[0].automaticCorrectionApplied,
    false
  );
});

test("38 coupang dashboard semantic warning", () => {
  const source =
    normalizeCoupang(
      coupangTable(), opts
    );

  const dashboard =
    normalizeDashboard(
      dashboardTable([
        dashboardRow({
          channel: "쿠팡",
          account: "",
          expected: "",
          deposit: 96700
        })
      ]),
      { channelMap }
    );

  const result =
    reconcileDashboard(
      source.records,
      dashboard
    );

  assert.equal(result[0].status, "MATCH");

  assert.equal(
    result[0].semanticWarning,
    "PLATFORM_PAYOUT_IS_NOT_BANK_DEPOSIT"
  );
});

test("39 complete channel report", () => {
  const report =
    buildCrmChannelReport(fullInput);

  assert.equal(report.channels.length, 5);
  assert.equal(report.coverage.loadedChannels, 5);
});

test("40 miso excluded from affiliate", () => {
  const report =
    buildCrmChannelReport(fullInput);

  assert.equal(
    report.affiliateRecords.length,
    4
  );

  assert.equal(
    report.legacyServiceRecords.length,
    1
  );

  assert.ok(
    report.affiliateRecords.every(
      item => item.channelId !== "miso"
    )
  );
});

test("41 no mixed revenue grand total", () => {
  const report =
    buildCrmChannelReport(fullInput);

  assert.equal(report.totalRevenue, null);

  assert.equal(
    report.policy.settlementStageSummation,
    false
  );

  assert.equal(
    report.policy.mixedPeriodBasisSummation,
    false
  );
});

test("42 no verified bank total", () => {
  const report =
    buildCrmChannelReport(fullInput);

  assert.equal(
    report.totalVerifiedBankDeposit,
    null
  );

  assert.ok(
    report.monthly.every(item =>
      item.stages.verifiedBankDeposit
        .completeTotal === null
    )
  );
});

test("43 unverified currency blocks total", () => {
  const report =
    buildCrmChannelReport({
      ...fullInput,
      verifiedCurrencies: []
    });

  const item = report.monthly.find(
    item =>
      item.channelId === "shopping_beauty"
  );

  assert.equal(
    item.stages.accruedReward.observedSubtotal,
    13000
  );

  assert.equal(
    item.stages.accruedReward.completeTotal,
    null
  );
});

test("44 verified currency known subtotal", () => {
  const report =
    buildCrmChannelReport(fullInput);

  const item = report.monthly.find(
    item =>
      item.channelId === "shopping_beauty"
  );

  assert.equal(
    item.stages.accruedReward.completeTotal,
    13000
  );
});

test("45 stale source blocks complete total", () => {
  const beauty = shopping();

  beauty.status = "stale";

  const report =
    buildCrmChannelReport({
      ...fullInput,
      beauty
    });

  const item = report.monthly.find(
    item =>
      item.channelId === "shopping_beauty"
  );

  assert.equal(
    item.stages.accruedReward.completeTotal,
    null
  );
});

test("46 missing sources not zero", () => {
  const report =
    buildCrmChannelReport({
      now: NOW
    });

  assert.equal(
    report.coverage.missingChannels,
    5
  );

  assert.equal(report.monthly.length, 0);
  assert.equal(report.totalRevenue, null);
});

test("47 dashboard does not add revenue", () => {
  const report =
    buildCrmChannelReport({
      ...fullInput,
      channelMap,

      dashboardRows: dashboardTable([
        dashboardRow()
      ])
    });

  assert.equal(
    report.affiliateRecords.length,
    4
  );

  assert.equal(
    report.dashboardComparison
      .includedInRevenueTotals,
    false
  );
});

test("48 private source fields excluded", () => {
  const report =
    buildCrmChannelReport({
      ...fullInput,
      channelMap,

      dashboardRows: dashboardTable([
        dashboardRow()
      ])
    });

  const serialized =
    JSON.stringify(report);

  assert.ok(
    !serialized.includes("PRIVATE-")
  );

  assert.ok(
    !serialized.includes("example.invalid")
  );
});

test("49 condition verification unavailable", () => {
  assert.deepEqual(
    CONDITION_POLICY.verifiedStatuses,
    []
  );

  assert.equal(
    CONDITION_POLICY.verificationAvailable,
    false
  );

  const report =
    buildCrmChannelReport(fullInput);

  assert.equal(
    report.policy.conditionVerificationAvailable,
    false
  );
});

test("50 no source mutation", () => {
  const before =
    JSON.stringify(fullInput);

  buildCrmChannelReport(fullInput);

  assert.equal(
    JSON.stringify(fullInput),
    before
  );
});

test("51 repeated calls do not accumulate", () => {
  const first =
    buildCrmChannelReport(fullInput);

  const second =
    buildCrmChannelReport(fullInput);

  assert.deepEqual(first, second);
});

test("52 no public export or Temu", () => {
  const report =
    buildCrmChannelReport(fullInput);

  assert.equal(
    report.publicExportAuthorized,
    false
  );

  assert.equal(
    report.policy.temuIncluded,
    false
  );

  assert.equal(
    report.persistentStorage,
    false
  );
});

assert.equal(passed, 52);

console.log(
  `DATA-04-C: ALL ${passed} TEST GROUPS PASSED`
);
