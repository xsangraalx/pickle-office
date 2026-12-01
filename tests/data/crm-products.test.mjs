
import assert from "node:assert/strict";

import {
  LINK_HEADERS,
  SALES_HEADERS,
  createCrmSnapshotStore
} from "../../modules/data/crm.mjs";

import {
  CONDITION_HEADERS,
  KEYWORD_HEADERS,
  normalizeConditionHistory,
  analyzeCrmProducts,
  matchProductKeyword,
  rankCrmProducts
} from "../../modules/data/crm-products.mjs";

const NOW = Date.parse(
  "2026-12-01T03:00:00Z"
);

const SOURCE_TIME =
  "2026-12-01T02:00:00Z";

const URL_A =
  "https://example.invalid/PRIVATE-A";

const URL_B =
  "https://example.invalid/PRIVATE-B";

const URL_C =
  "https://example.invalid/PRIVATE-C";

const URL_D =
  "https://example.invalid/PRIVATE-D";

const URL_E =
  "https://example.invalid/PRIVATE-E";

function link({
  name = "TEST-A",
  url = URL_A,
  active = "사용",
  price = 100000,
  rate = 0.2,
  related = "토너패드, 피부관리",
  manual = "토너패드추천",
  score = 45
} = {}) {
  return [
    active,
    "TEST",
    name,
    url,
    related,
    manual,
    1,
    price,
    rate,
    price * rate,
    999999,
    999,
    "S",
    score
  ];
}

function condition({
  name = "TEST-A",
  url = URL_A,
  checkedAt = "2026-12-01 11:00:00",
  dataAsOf = "2026-12-01 10:00:00",
  price = "100,000",
  rate = "20%",
  reward = "20,000",
  status = "TEST_VERIFIED"
} = {}) {
  return [
    checkedAt,
    name,
    url,
    price,
    rate,
    reward,
    dataAsOf,
    "PRIVATE-SOURCE",
    status,
    "PRIVATE-NOTE"
  ];
}

function keyword({
  name = "TEST-A",
  url = URL_A,
  value = "토너패드추천",
  strength = "상",
  active = "사용"
} = {}) {
  return [
    active,
    "TEST",
    name,
    url,
    value,
    "제품",
    strength,
    "PRIVATE-KEYWORD-NOTE"
  ];
}

function sale({
  name = "TEST-A",
  amount = 100000,
  reward = 20000,
  quantity = 1
} = {}) {
  return [
    "",
    "2026-11-30 12:00:00",
    "-",
    "결제완료",
    "TEST-STORE",
    name,
    "단일상품",
    "TEST-OPTION",
    quantity,
    amount,
    reward,
    "직접 실적"
  ];
}

const linkRows = [
  LINK_HEADERS,

  link(),

  link({
    name: "TEST-B",
    url: URL_B,
    price: 300000,
    rate: 0.1,
    score: 25
  }),

  link({
    name: "TEST-C",
    url: URL_C,
    active: ""
  }),

  link({
    name: "TEST-D",
    url: URL_D,
    price: 50000,
    rate: 0.1
  }),

  link({
    name: "TEST-E",
    url: URL_E,
    price: 200000,
    rate: 0.2
  })
];

const salesRows = [
  [],
  ["", ...SALES_HEADERS],
  sale(),
  sale({
    name: "TEST-B",
    amount: 300000,
    reward: 30000
  })
];

function makeSnapshot(
  links = linkRows,
  sales = salesRows
) {
  const store = createCrmSnapshotStore({
    clock: () => NOW
  });

  const result = store.replace(
    "beauty",
    {
      fullSnapshot: true,
      status: "available",
      dataAsOf: SOURCE_TIME,
      linkRows: links,
      salesRows: sales
    }
  );

  assert.equal(result.ok, true);

  return store.get("beauty").data;
}

const snapshot = makeSnapshot();

const conditionRows = [
  CONDITION_HEADERS,

  condition({
    checkedAt: "2026-11-29 11:00:00",
    dataAsOf: "2026-11-29 10:00:00",
    price: "90,000",
    rate: "10%",
    reward: "9,000"
  }),

  condition(),

  condition({
    name: "TEST-B",
    url: URL_B,
    price: "300,000",
    rate: "10%",
    reward: "30,000"
  }),

  condition({
    name: "TEST-C",
    url: URL_C
  }),

  condition({
    name: "TEST-D",
    url: URL_D,
    checkedAt: "2026-11-28 11:00:00",
    dataAsOf: "2026-11-28 10:00:00",
    price: "50,000",
    rate: "10%",
    reward: "5,000"
  }),

  condition({
    name: "TEST-E",
    url: URL_E,
    price: "200,000",
    rate: "20%",
    reward: "40,000"
  })
];

const keywordRows = [
  KEYWORD_HEADERS,
  keyword(),

  keyword({
    name: "TEST-B",
    url: URL_B
  }),

  keyword({
    name: "TEST-E",
    url: URL_E,
    strength: "중"
  })
];

const input = {
  account: "beauty",
  linkRows,
  conditionRows,
  keywordRows,
  snapshot,
  now: NOW,

  verifiedStatuses: [
    "TEST_VERIFIED"
  ]
};

const analysis =
  analyzeCrmProducts(input);

const find = (name, result = analysis) =>
  result.products.find(
    product => product.productName === name
  );

// 1. Condition normalization.
const normalized =
  normalizeConditionHistory(
    conditionRows,
    {
      now: NOW,
      verifiedStatuses: [
        "TEST_VERIFIED"
      ]
    }
  );

assert.equal(
  normalized.records.length,
  6
);

assert.equal(
  normalized.issues.length,
  0
);

// 2. Currency and percentage format.
assert.equal(
  normalized.records[1].price,
  100000
);

assert.equal(
  normalized.records[1].rate,
  0.2
);

// 3. Reward calculation.
assert.equal(
  normalized.records[1].expectedReward,
  20000
);

// 4. KST timestamp.
assert.equal(
  normalized.records[1].checkedAt,
  "2026-12-01T02:00:00.000Z"
);

// 5. Exact header validation.
assert.throws(
  () => normalizeConditionHistory(
    [["INVALID"]]
  ),
  /HEADER_MISMATCH/
);

// 6. No raw URL in public history.
assert.ok(
  !JSON.stringify(normalized)
    .includes("example.invalid")
);

// 7. Product count.
assert.equal(
  analysis.summary.totalProducts,
  5
);

// 8. Active count.
assert.equal(
  analysis.summary.activeProducts,
  4
);

// 9. Current expected reward.
assert.equal(
  find("TEST-A").expectedRewardPerUnit,
  20000
);

// 10. Existing score preserved.
assert.equal(
  find("TEST-A").legacyScore,
  45
);

// 11. Direct sales evidence.
assert.equal(
  find("TEST-A").hasDirectSalesEvidence,
  true
);

assert.equal(
  find("TEST-A").historicalDirectReward,
  20000
);

// 12. No sales is not fabricated.
assert.equal(
  find("TEST-E").hasDirectSalesEvidence,
  false
);

assert.equal(
  find("TEST-E").historicalDirectReward,
  null
);

// 13. Fresh condition.
assert.equal(
  find("TEST-A").conditionFreshness,
  "fresh"
);

// 14. Stale condition.
assert.equal(
  find("TEST-D").conditionFreshness,
  "stale"
);

// 15. Current condition matches.
assert.equal(
  find("TEST-A").conditionMatchesCurrent,
  true
);

// 16. Price change.
assert.equal(
  find("TEST-A")
    .conditionChanges.priceChange,
  10000
);

// 17. Rate change in percentage points.
assert.equal(
  find("TEST-A")
    .conditionChanges
    .rateChangePercentagePoints,
  10
);

// 18. Reward change.
assert.equal(
  find("TEST-A")
    .conditionChanges.rewardChange,
  11000
);

// 19. Missing previous condition.
assert.equal(
  find("TEST-B")
    .conditionChanges.comparable,
  false
);

// 20. Manual and derived keyword sources.
const match = matchProductKeyword(
  find("TEST-A"),
  "토너패드 추천"
);

assert.equal(match.matched, true);

assert.ok(
  match.sources.includes(
    "manual_confirmed"
  )
);

assert.ok(
  match.sources.includes("derived")
);

assert.equal(match.matchStrength, "상");

// 21. Related keyword source.
assert.ok(
  matchProductKeyword(
    find("TEST-A"),
    "피부관리"
  ).sources.includes("related")
);

// 22. No inferred keyword match.
assert.equal(
  matchProductKeyword(
    find("TEST-A"),
    "가습기"
  ).matched,
  false
);

// 23. Inactive product excluded.
assert.equal(
  find("TEST-C").eligibility.status,
  "excluded"
);

// 24. Stale product requires review.
assert.equal(
  find("TEST-D").eligibility.status,
  "review_required"
);

// 25. Valid product eligible.
assert.equal(
  find("TEST-A").eligibility.status,
  "eligible"
);

// 26. New product can be eligible.
assert.equal(
  find("TEST-E").eligibility.status,
  "eligible"
);

// 27. Expected reward sorting.
const ranked = rankCrmProducts(
  analysis
);

assert.deepEqual(
  ranked.products.map(
    item => item.productName
  ),
  ["TEST-E", "TEST-B", "TEST-A"]
);

// 28. Direct evidence filter.
const proven = rankCrmProducts(
  analysis,
  {
    requireDirectSalesEvidence: true
  }
);

assert.deepEqual(
  proven.products.map(
    item => item.productName
  ),
  ["TEST-B", "TEST-A"]
);

// 29. Historical reward sorting.
const historical = rankCrmProducts(
  analysis,
  {
    sortBy: "historical_reward"
  }
);

assert.deepEqual(
  historical.products.map(
    item => item.productName
  ),
  ["TEST-B", "TEST-A", "TEST-E"]
);

// 30. Keyword filtering.
assert.equal(
  rankCrmProducts(
    analysis,
    {
      keyword: "토너패드추천"
    }
  ).candidateCount,
  3
);

// 31. Review products opt-in.
assert.equal(
  rankCrmProducts(
    analysis,
    {
      includeReviewRequired: true
    }
  ).candidateCount,
  4
);

// 32. Ranking limit.
assert.equal(
  rankCrmProducts(
    analysis,
    { limit: 1 }
  ).returnedCount,
  1
);

// 33. Invalid sort rejected.
assert.throws(
  () => rankCrmProducts(
    analysis,
    { sortBy: "invented_score" }
  ),
  /INVALID_SORT_MODE/
);

// 34. No composite score.
assert.equal(
  analysis.compositeScoreApplied,
  false
);

assert.ok(
  analysis.products.every(item =>
    item.recommendationScore === null
  )
);

// 35. Missing optional tables.
const missing = analyzeCrmProducts({
  ...input,
  conditionRows: null,
  keywordRows: null
});

assert.equal(
  missing.coverage.conditions,
  "not_loaded"
);

assert.equal(
  find("TEST-A", missing)
    .conditionFreshness,
  "unknown"
);

// 36. Unconfigured verification vocabulary.
const unverified = analyzeCrmProducts({
  ...input,
  verifiedStatuses: []
});

assert.equal(
  find("TEST-A", unverified)
    .conditionFreshness,
  "unverified"
);

assert.equal(
  rankCrmProducts(unverified)
    .candidateCount,
  0
);

// 37. Future timestamp rejection.
const future = normalizeConditionHistory(
  [
    CONDITION_HEADERS,
    condition({
      checkedAt: "2026-12-02 10:00:00"
    })
  ],
  { now: NOW }
);

assert.equal(
  future.issues[0].code,
  "FUTURE_CONDITION_TIMESTAMP"
);

// 38. Invalid calendar date.
const invalidDate =
  normalizeConditionHistory(
    [
      CONDITION_HEADERS,
      condition({
        checkedAt: "2026-02-30 10:00:00"
      })
    ],
    { now: NOW }
  );

assert.equal(
  invalidDate.issues[0].code,
  "INVALID_TIMESTAMP"
);

// 39. Reward inconsistency.
const mismatch = analyzeCrmProducts({
  ...input,

  conditionRows: [
    CONDITION_HEADERS,
    condition({
      reward: "99,999"
    })
  ]
});

assert.equal(
  find("TEST-A", mismatch)
    .latestCondition.rewardConsistent,
  false
);

assert.equal(
  find("TEST-A", mismatch)
    .eligibility.status,
  "review_required"
);

// 40. Current price mismatch.
const changed = analyzeCrmProducts({
  ...input,

  conditionRows: [
    CONDITION_HEADERS,
    condition({
      price: "110,000",
      reward: "22,000"
    })
  ]
});

assert.equal(
  find("TEST-A", changed)
    .conditionMatchesCurrent,
  false
);

// 41. Conflicting latest records.
const conflict = analyzeCrmProducts({
  ...input,

  conditionRows: [
    CONDITION_HEADERS,
    condition(),
    condition({
      price: "120,000",
      reward: "24,000"
    })
  ]
});

assert.equal(
  find("TEST-A", conflict)
    .conditionMatchStatus,
  "ambiguous_match"
);

assert.equal(
  find("TEST-A", conflict)
    .latestCondition,
  null
);

// 42. Duplicate URL identity.
const duplicateLinks = [
  ...linkRows,

  link({
    name: "TEST-F",
    url: URL_A
  })
];

const duplicate = analyzeCrmProducts({
  ...input,
  linkRows: duplicateLinks,

  snapshot: makeSnapshot(
    duplicateLinks
  )
});

assert.equal(
  find("TEST-A", duplicate)
    .conditionMatchStatus,
  "ambiguous_match"
);

// 43. Snapshot mismatch rejected.
const modifiedLinks = linkRows.map(
  row => [...row]
);

modifiedLinks[1][7] = 999000;

assert.throws(
  () => analyzeCrmProducts({
    ...input,
    linkRows: modifiedLinks
  }),
  /SNAPSHOT_LINK_MISMATCH/
);

// 44. Account isolation.
assert.throws(
  () => analyzeCrmProducts({
    ...input,
    account: "living"
  }),
  /ACCOUNT_SNAPSHOT_REQUIRED/
);

// 45. Private URL and notes excluded.
const serialized =
  JSON.stringify(analysis);

assert.ok(
  !serialized.includes("example.invalid")
);

assert.ok(
  !serialized.includes("PRIVATE-SOURCE")
);

assert.ok(
  !serialized.includes("PRIVATE-NOTE")
);

assert.ok(
  !serialized.includes(
    "PRIVATE-KEYWORD-NOTE"
  )
);

// 46. Input snapshot remains unchanged.
assert.equal(
  snapshot.products[0].productName,
  "TEST-A"
);

assert.equal(
  snapshot.products[0]
    .recommendationScore,
  undefined
);

// 47. Ranking snapshot isolation.
ranked.products[0].price = 999;

assert.equal(
  find("TEST-E").price,
  200000
);

// 48. Exact affiliate URL matching.
const otherLink = analyzeCrmProducts({
  ...input,

  conditionRows: [
    CONDITION_HEADERS,

    condition({
      url: URL_A + "?different=1"
    })
  ]
});

assert.equal(
  find("TEST-A", otherLink)
    .conditionMatchStatus,
  "unmatched"
);

// 49. Invalid rate format.
const invalidRate =
  normalizeConditionHistory(
    [
      CONDITION_HEADERS,
      condition({ rate: "20" })
    ],
    { now: NOW }
  );

assert.equal(
  invalidRate.issues[0].code,
  "INVALID_RATE"
);

// 50. Data coverage is explicit.
assert.equal(
  analysis.coverage.batchIdentityVerified,
  false
);

assert.equal(
  ranked.conversionRateEstimated,
  false
);

console.log(
  "DATA-04-B: ALL 50 TEST GROUPS PASSED"
);
