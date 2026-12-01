
import assert from "node:assert/strict";

import {
  ACCOUNT_CONFIG,
  normalizeBlogAccount,
  createBlogService
} from "../../modules/data/blog.mjs";

const now = Date.parse(
  "2026-12-01T00:00:00.000Z"
);

const headers = [
  "ID",
  "상태",
  "발행일",
  "메인키워드",
  "최종제목",
  "이미지수",
  "이미지상태",
  "이미지 드라이브 URL",
  "자동체크",
  "CRM추천제품",
  "CRM추천URL",
  "본문",
  "AI원고지시문"
];

function row(overrides = {}) {
  const values = {
    "ID": "TEST-001",
    "상태": "원고완료",
    "발행일": "",
    "메인키워드": "TEST keyword",
    "최종제목": "TEST title",
    "이미지수": 6,
    "이미지상태": "준비완료",
    "이미지 드라이브 URL":
      "https://drive.google.com/test-only",
    "자동체크": "",
    "CRM추천제품": "TEST product",
    "CRM추천URL":
      "https://example.com/test-crm",
    "본문": "TEST-PRIVATE-BODY",
    "AI원고지시문": "TEST-PRIVATE-PROMPT",
    ...overrides
  };

  return headers.map(
    header => values[header] ?? ""
  );
}

function tabs(accountId, rows = []) {
  const config = ACCOUNT_CONFIG[accountId];

  return {
    [config.content]: [headers, ...rows],

    [config.review]: [
      ["검수일시", "원고ID", "판정"]
    ],

    [config.candidates]: [
      ["추천일", "원고ID", "우선순위"]
    ],

    [config.ranking]: [
      ["키워드", "현재 순위", "키워드 ID"]
    ],

    [config.recommendation]: [
      [
        "키워드",
        "현재순위",
        "이전순위",
        "추천점수"
      ],
      ["TEST declining", 15, 5, 80],
      ["TEST improving", 3, 9, 20],
      ["TEST unknown", "", 5, 10]
    ],

    [config.performance]: [
      ["원고ID", "발행전순위", "추적순위"]
    ]
  };
}

function normalize(rows, accountId = "beauty") {
  return normalizeBlogAccount({
    accountId,
    tabs: tabs(accountId, rows),
    now
  });
}

// 1. Exact account configuration.
assert.equal(
  ACCOUNT_CONFIG.beauty.crmSales,
  "CRM 판매 실적_뷰티"
);

assert.equal(
  ACCOUNT_CONFIG.living.crmHeaderRow,
  3
);

// 2. Empty content table.
const empty = normalize([]);

assert.equal(empty.summary.validContentCount, 0);
assert.equal(empty.summary.publicationRate, null);

// 3. Image readiness.
const ready = normalize([row()]);

assert.equal(ready.records[0].imageReady, true);
assert.equal(
  ready.records[0].publicationCandidate,
  true
);

// 4. Insufficient image count.
assert.equal(
  normalize([
    row({ "이미지수": 5 })
  ]).records[0].imageReady,
  false
);

// 5. Legacy image status is not ready.
assert.equal(
  normalize([
    row({ "이미지상태": "업로드완료" })
  ]).records[0].imageReady,
  false
);

// 6. Missing folder URL.
assert.equal(
  normalize([
    row({ "이미지 드라이브 URL": "" })
  ]).records[0].imageReady,
  false
);

// 7. Reject lookalike Drive hostname.
assert.equal(
  normalize([
    row({
      "이미지 드라이브 URL":
        "https://drive.google.com.example.com/test"
    })
  ]).records[0].imageReady,
  false
);

// 8. CRM configuration.
assert.equal(
  ready.records[0].crmConfigured,
  true
);

assert.equal(
  normalize([
    row({ "CRM추천URL": "" })
  ]).records[0].crmConfigured,
  false
);

// 9. Publication record gap.
const published = normalize([
  row({
    "상태": "발행완료",
    "발행일": "2026-11-13"
  })
]);

assert.equal(
  published.summary.daysSincePublication,
  18
);

assert.ok(
  published.issues.some(
    item => item.code === "PUBLICATION_RECORD_GAP"
  )
);

// 10. Published content is not a candidate.
assert.equal(
  published.records[0].publicationCandidate,
  false
);

// 11. Unknown status is not unpublished.
const unknown = normalize([
  row({ "상태": "TEST unknown" })
]);

assert.equal(unknown.summary.byStatus.unknown, 1);
assert.equal(unknown.summary.unpublishedCount, 0);
assert.equal(unknown.summary.publicationRate, null);

// 12. Blank row exclusion.
assert.equal(
  normalize([
    row(),
    headers.map(() => "")
  ]).summary.validContentCount,
  1
);

// 13. Missing content ID.
const missing = normalize([
  row({ "ID": "" })
]);

assert.equal(missing.summary.missingIdRows, 1);

// 14. Duplicate ID exclusion.
const duplicate = normalize([
  row(),
  row()
]);

assert.equal(duplicate.summary.duplicateIdCount, 1);
assert.equal(duplicate.summary.duplicateRows, 2);
assert.equal(duplicate.summary.validContentCount, 0);

// 15. Preserve nonstandard ID formats.
const formats = normalize([
  row({ "ID": "20261201-H01" }),
  row({ "ID": "CR-20261201-BE01" }),
  row({ "ID": "261201-01" })
]);

assert.equal(formats.summary.validContentCount, 3);

// 16. Missing header protection.
assert.throws(
  () => normalizeBlogAccount({
    accountId: "beauty",
    tabs: {
      "콘텐츠관리": [["ID"]]
    },
    now
  }),
  /MISSING_HEADER/
);

// 17. Empty recommendation candidate warning.
assert.ok(
  ready.issues.some(
    item =>
      item.code === "PUBLICATION_CANDIDATES_EMPTY"
  )
);

// 18. Missing tab differs from empty tab.
const incompleteTabs = tabs("beauty", [row()]);

delete incompleteTabs["오늘 발행 후보"];

const incomplete = normalizeBlogAccount({
  accountId: "beauty",
  tabs: incompleteTabs,
  now
});

assert.equal(
  incomplete.tables.candidates.status,
  "not_loaded"
);

assert.equal(
  incomplete.summary.todayCandidateCount,
  null
);

// 19. Rank decline calculation.
assert.equal(ready.decliningKeywords.length, 1);
assert.equal(
  ready.decliningKeywords[0].rankDecline,
  10
);

// 20. Living account tab mapping.
const living = normalize(
  [row({ "ID": "TEST-LIVING-001" })],
  "living"
);

assert.equal(living.accountId, "living");
assert.equal(living.tables.ranking.status, "loaded");

// 21. Orphan content reference.
const orphanTabs = tabs("beauty", [row()]);

orphanTabs["운영 검수"].push([
  "2026-12-01",
  "TEST-MISSING-ID",
  "검수필요"
]);

const orphan = normalizeBlogAccount({
  accountId: "beauty",
  tabs: orphanTabs,
  now
});

assert.equal(
  orphan.tables.review.orphanReferences,
  1
);

// 22. Today candidate matching.
const todayTabs = tabs("beauty", [row()]);

todayTabs["오늘 발행 후보"].push([
  "2026-12-01",
  "TEST-001",
  1
]);

const todayResult = normalizeBlogAccount({
  accountId: "beauty",
  tabs: todayTabs,
  now
});

assert.equal(
  todayResult.summary.todayCandidateCount,
  1
);

// 23. No raw private fields in output.
const serialized = JSON.stringify(ready);

for (const prohibited of [
  "TEST-PRIVATE-BODY",
  "TEST-PRIVATE-PROMPT",
  "https://drive.google.com/",
  "https://example.com/test-crm"
]) {
  assert.ok(!serialized.includes(prohibited));
}

// 24. Invalid calendar date.
const invalidDate = normalize([
  row({
    "상태": "발행완료",
    "발행일": "2026-02-30"
  })
]);

assert.equal(
  invalidDate.records[0].publishedDate,
  null
);

// 25. Connector is required.
assert.throws(
  () => createBlogService(),
  /CONNECTOR_REQUIRED/
);

let source = {
  ok: true,
  status: "available",
  fetchedAt: new Date(now).toISOString(),
  dataAsOf: new Date(now).toISOString(),
  isStale: false,
  errorCode: null,
  data: {
    accounts: {
      beauty: {
        tabs: tabs("beauty", [row()])
      },
      living: {
        tabs: tabs("living", [
          row({
            "ID": "TEST-LIVING-001",
            "상태": "발행완료",
            "발행일": "2026-11-30"
          })
        ])
      }
    }
  }
};

const service = createBlogService({
  connector: {
    async read(sourceId) {
      assert.equal(
        sourceId,
        "blog_automation"
      );

      return structuredClone(source);
    }
  },
  clock: () => now
});

// 26. Combined account totals.
const combined = await service.read();

assert.equal(combined.ok, true);
assert.equal(combined.totals.totalContent, 2);
assert.equal(combined.totals.published, 1);
assert.equal(combined.totals.unpublished, 1);
assert.equal(combined.totals.publicationRate, 0.5);

// 27. Stale source is preserved.
source.status = "stale";
source.isStale = true;

const stale = await service.read();

assert.equal(stale.status, "stale");
assert.equal(stale.isStale, true);

// 28. Missing account must not produce totals.
const livingAccount =
  source.data.accounts.living;

delete source.data.accounts.living;

const partial = await service.read();

assert.equal(partial.ok, false);
assert.equal(partial.status, "partial");
assert.equal(partial.totals, null);

source.data.accounts.living = livingAccount;

// 29. Cross-account duplicate protection.
source.data.accounts.living.tabs =
  tabs("living", [row()]);

const crossDuplicate = await service.read();

assert.equal(crossDuplicate.totals, null);

assert.ok(
  crossDuplicate.issues.some(
    item =>
      item.code === "CROSS_ACCOUNT_DUPLICATE_ID"
  )
);

// 30. Connector error is preserved.
source = {
  ok: false,
  status: "error",
  errorCode: "ACCESS_DENIED",
  data: null
};

const failed = await service.read();

assert.equal(failed.ok, false);
assert.equal(failed.totals, null);
assert.equal(failed.errorCode, "ACCESS_DENIED");

console.log("DATA-03: ALL TESTS PASSED");
