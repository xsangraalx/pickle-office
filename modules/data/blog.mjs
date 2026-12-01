
/**
 * Pickle AI Village
 * DATA-03 | Blog Automation Data
 * Version: 0.1.0
 *
 * Read-only normalization.
 * No direct Google Sheets requests.
 * No private URLs or article bodies in output.
 */

export const SCHEMA_VERSION = "0.1.0";

export const ACCOUNT_IDS = Object.freeze([
  "beauty",
  "living"
]);

export const CONTENT_STATUS = Object.freeze({
  "발행완료": "published",
  "발행대기": "publish_pending",
  "원고완료": "draft_ready",
  "검수필요": "review_required",
  "보류": "on_hold",
  "초안": "draft"
});

export const ACCOUNT_CONFIG = Object.freeze({
  beauty: Object.freeze({
    name: "뷰티",
    content: "콘텐츠관리",
    review: "운영 검수",
    candidates: "오늘 발행 후보",
    ranking: "키워드챌린지 순위",
    recommendation: "발행 추천",
    performance: "발행 성과 추적",
    crmSales: "CRM 판매 실적_뷰티",
    crmHeaderRow: 2
  }),

  living: Object.freeze({
    name: "리빙",
    content: "콘텐츠관리",
    review: "운영 검수",
    candidates: "오늘 발행 후보",
    ranking: "리빙키챌 순위",
    recommendation: "리빙키챌 발행추천",
    performance: "발행 성과 추적",
    crmSales: "CRM 판매 실적_리빙",
    crmHeaderRow: 3
  })
});

const REQUIRED_CONTENT_HEADERS = [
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
  "CRM추천URL"
];

const copy = value =>
  JSON.parse(JSON.stringify(value));

const text = value =>
  String(value ?? "").trim();

function numberOrNull(value) {
  if (
    value == null ||
    text(value) === "" ||
    typeof value === "boolean"
  ) return null;

  const result = Number(
    text(value).replace(/,/g, "")
  );

  return Number.isFinite(result)
    ? result : null;
}

function dateOnly(value) {
  const raw = text(value);

  const match = raw.match(
    /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/
  );

  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const date = new Date(
    Date.UTC(year, month - 1, day)
  );

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;

  return date.toISOString().slice(0, 10);
}

function koreanDate(value) {
  const parts = new Intl.DateTimeFormat(
    "en-CA",
    {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }
  ).formatToParts(new Date(value));

  const get = type =>
    parts.find(item => item.type === type).value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function daysBetween(from, to) {
  return Math.floor(
    (Date.parse(to) - Date.parse(from)) /
      86400000
  );
}

function isDriveUrl(value) {
  try {
    const url = new URL(text(value));

    return (
      url.protocol === "https:" &&
      url.hostname === "drive.google.com" &&
      !url.username &&
      !url.password &&
      !url.port
    );
  } catch {
    return false;
  }
}

function isHttpsUrl(value) {
  try {
    const url = new URL(text(value));

    return (
      url.protocol === "https:" &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function readTable(rows, requiredHeaders) {
  if (
    !Array.isArray(rows) ||
    !Array.isArray(rows[0])
  ) {
    throw new Error("INVALID_TABLE");
  }

  const headers = rows[0].map(text);
  const nonempty = headers.filter(Boolean);

  if (
    new Set(nonempty).size !== nonempty.length
  ) {
    throw new Error("DUPLICATE_HEADER");
  }

  for (const header of requiredHeaders) {
    if (!headers.includes(header)) {
      throw new Error(`MISSING_HEADER:${header}`);
    }
  }

  const records = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];

    if (!Array.isArray(row)) {
      throw new Error("INVALID_TABLE_ROW");
    }

    if (row.every(value => text(value) === "")) {
      continue;
    }

    const record = {};

    headers.forEach((header, index) => {
      if (header) {
        Object.defineProperty(record, header, {
          value: row[index] ?? "",
          enumerable: true
        });
      }
    });

    records.push({
      rowNumber: i + 1,
      record
    });
  }

  return records;
}

function normalizeContent(record, accountId) {
  const id = text(record["ID"]);

  const rawStatus = text(record["상태"]);

  const status = Object.hasOwn(
    CONTENT_STATUS, rawStatus
  )
    ? CONTENT_STATUS[rawStatus]
    : "unknown";

  const rawImageCount = numberOrNull(
    record["이미지수"]
  );

  const imageCount =
    rawImageCount !== null &&
    Number.isInteger(rawImageCount) &&
    rawImageCount >= 0
      ? rawImageCount
      : null;

  const imageStatus = text(
    record["이미지상태"]
  );

  const hasImageFolder = isDriveUrl(
    record["이미지 드라이브 URL"]
  );

  const imageReady =
    imageCount !== null &&
    imageCount >= 6 &&
    imageStatus === "준비완료" &&
    hasImageFolder;

  const hasCrmProduct = Boolean(
    text(record["CRM추천제품"])
  );

  const hasCrmLink = isHttpsUrl(
    record["CRM추천URL"]
  );

  return {
    id,
    accountId,
    status,
    publishedDate: dateOnly(
      record["발행일"]
    ),
    keyword: text(record["메인키워드"]),
    title: text(record["최종제목"]),
    imageCount,
    imageStatus,
    hasImageFolder,
    imageReady,
    hasCrmProduct,
    hasCrmLink,
    crmConfigured:
      hasCrmProduct && hasCrmLink,
    hasAutomaticCheckMessage:
      Boolean(text(record["자동체크"])),

    // This is not final publication approval.
    publicationCandidate:
      ["publish_pending", "draft_ready"]
        .includes(status) &&
      imageReady
  };
}

export function normalizeBlogAccount({
  accountId,
  tabs,
  now = Date.now(),
  publicationGapDays = 7
} = {}) {

  if (!ACCOUNT_IDS.includes(accountId)) {
    throw new Error("INVALID_ACCOUNT_ID");
  }

  if (
    !Number.isInteger(publicationGapDays) ||
    publicationGapDays < 1
  ) {
    throw new Error("INVALID_GAP_THRESHOLD");
  }

  if (!Number.isFinite(now)) {
    throw new Error("INVALID_CLOCK_VALUE");
  }

  if (!tabs || typeof tabs !== "object") {
    throw new Error("INVALID_ACCOUNT_TABS");
  }

  const config = ACCOUNT_CONFIG[accountId];
  const today = koreanDate(now);

  const contentRows = readTable(
    tabs[config.content],
    REQUIRED_CONTENT_HEADERS
  );

  const issues = [];
  const groups = new Map();
  let missingIdRows = 0;

  function issue(code, details = {}) {
    issues.push({
      code,
      accountId,
      ...details
    });
  }

  for (const { record, rowNumber }
    of contentRows) {

    const id = text(record["ID"]);

    if (!id) {
      missingIdRows++;

      issue("MISSING_CONTENT_ID", {
        rowNumber
      });

      continue;
    }

    if (!groups.has(id)) {
      groups.set(id, []);
    }

    groups.get(id).push({
      record,
      rowNumber
    });
  }

  const records = [];
  let duplicateIdCount = 0;
  let duplicateRows = 0;

  for (const [id, group] of groups) {
    if (group.length > 1) {
      duplicateIdCount++;
      duplicateRows += group.length;

      issue("DUPLICATE_CONTENT_ID", {
        contentId: id,
        count: group.length
      });

      // Exclude all ambiguous records.
      continue;
    }

    const item = normalizeContent(
      group[0].record,
      accountId
    );

    if (item.status === "unknown") {
      issue("UNKNOWN_CONTENT_STATUS", {
        contentId: id
      });
    }

    if (
      item.status === "published" &&
      !item.publishedDate
    ) {
      issue("MISSING_PUBLICATION_DATE", {
        contentId: id
      });
    }

    if (
      item.publishedDate &&
      item.publishedDate > today &&
      item.status === "published"
    ) {
      issue("FUTURE_PUBLICATION_DATE", {
        contentId: id
      });
    }

    records.push(item);
  }

  const byStatus = {
    published: 0,
    publish_pending: 0,
    draft_ready: 0,
    review_required: 0,
    on_hold: 0,
    draft: 0,
    unknown: 0
  };

  for (const item of records) {
    byStatus[item.status]++;
  }

  const validPublicationDates = records
    .filter(item =>
      item.status === "published" &&
      item.publishedDate &&
      item.publishedDate <= today
    )
    .map(item => item.publishedDate)
    .sort();

  const lastPublishedDate =
    validPublicationDates.at(-1) ?? null;

  const daysSincePublication =
    lastPublishedDate === null
      ? null
      : daysBetween(
          lastPublishedDate,
          today
        );

  if (daysSincePublication === null) {
    issue("PUBLICATION_DATE_UNKNOWN");
  } else if (
    daysSincePublication >= publicationGapDays
  ) {
    issue("PUBLICATION_RECORD_GAP", {
      days: daysSincePublication
    });
  }

  const contentIds = new Set(
    records.map(item => item.id)
  );

  function optionalTable(
    tabName,
    requiredHeaders,
    referenceColumn = null
  ) {
    if (!Object.hasOwn(tabs, tabName)) {
      issue("TAB_NOT_LOADED", {
        tabName
      });

      return {
        status: "not_loaded",
        count: null,
        orphanReferences: null,
        rows: []
      };
    }

    try {
      const rows = readTable(
        tabs[tabName],
        requiredHeaders
      );

      let orphanReferences = 0;

      if (referenceColumn) {
        for (const { record } of rows) {
          const id = text(
            record[referenceColumn]
          );

          if (!id || !contentIds.has(id)) {
            orphanReferences++;

            issue("UNMATCHED_CONTENT_REFERENCE", {
              tabName,
              contentId: id || null
            });
          }
        }
      }

      return {
        status: "loaded",
        count: rows.length,
        orphanReferences,
        rows
      };

    } catch {
      issue("INVALID_TAB_SCHEMA", {
        tabName
      });

      return {
        status: "error",
        count: null,
        orphanReferences: null,
        rows: []
      };
    }
  }

  const review = optionalTable(
    config.review,
    ["검수일시", "원고ID", "판정"],
    "원고ID"
  );

  const candidates = optionalTable(
    config.candidates,
    ["추천일", "원고ID", "우선순위"],
    "원고ID"
  );

  const ranking = optionalTable(
    config.ranking,
    ["키워드", "현재 순위", "키워드 ID"]
  );

  const recommendation = optionalTable(
    config.recommendation,
    [
      "키워드",
      "현재순위",
      "이전순위",
      "추천점수"
    ]
  );

  const performance = optionalTable(
    config.performance,
    ["원고ID", "발행전순위", "추적순위"],
    "원고ID"
  );

  if (
    candidates.status === "loaded" &&
    candidates.count === 0
  ) {
    issue("PUBLICATION_CANDIDATES_EMPTY");
  }

  const todayCandidateIds = [...new Set(
    candidates.rows
      .filter(({ record }) =>
        dateOnly(record["추천일"]) === today
      )
      .map(({ record }) =>
        text(record["원고ID"])
      )
      .filter(id => contentIds.has(id))
  )];

  if (
    candidates.status === "loaded" &&
    candidates.count > 0 &&
    todayCandidateIds.length === 0
  ) {
    issue("NO_TODAY_PUBLICATION_CANDIDATES");
  }

  const decliningKeywords =
    recommendation.rows
      .map(({ record }) => {
        const current = numberOrNull(
          record["현재순위"]
        );

        const previous = numberOrNull(
          record["이전순위"]
        );

        if (
          !Number.isInteger(current) ||
          !Number.isInteger(previous) ||
          current < 1 ||
          previous < 1 ||
          current <= previous
        ) return null;

        return {
          keyword: text(record["키워드"]),
          currentRank: current,
          previousRank: previous,
          rankDecline: current - previous,
          recommendationScore: numberOrNull(
            record["추천점수"]
          )
        };
      })
      .filter(item =>
        item !== null && item.keyword
      )
      .sort((a, b) =>
        b.rankDecline - a.rankDecline
      );

  const unpublished = records.filter(
    item => item.status !== "published" &&
      item.status !== "unknown"
  );

  const tableSummary = table => ({
    status: table.status,
    count: table.count,
    orphanReferences: table.orphanReferences
  });

  return copy({
    schemaVersion: SCHEMA_VERSION,
    accountId,
    accountName: config.name,
    generatedAt: new Date(now).toISOString(),

    summary: {
      sourceRows: contentRows.length,
      validContentCount: records.length,
      missingIdRows,
      duplicateIdCount,
      duplicateRows,
      byStatus,

      publicationRate:
        records.length > 0 &&
        byStatus.unknown === 0
          ? byStatus.published / records.length
          : null,

      unpublishedCount: unpublished.length,

      imageReadyUnpublished:
        unpublished.filter(
          item => item.imageReady
        ).length,

      imageNotReadyUnpublished:
        unpublished.filter(
          item => !item.imageReady
        ).length,

      publicationCandidateCount:
        records.filter(
          item => item.publicationCandidate
        ).length,

      crmConfiguredUnpublished:
        unpublished.filter(
          item => item.crmConfigured
        ).length,

      lastPublishedDate,
      daysSincePublication,

      todayCandidateCount:
        candidates.status === "loaded"
          ? todayCandidateIds.length
          : null,

      decliningKeywordRows:
        recommendation.status === "loaded"
          ? decliningKeywords.length
          : null
    },

    tables: {
      review: tableSummary(review),
      candidates: tableSummary(candidates),
      ranking: tableSummary(ranking),
      recommendation: tableSummary(
        recommendation
      ),
      performance: tableSummary(performance)
    },

    records,
    todayCandidateIds,
    decliningKeywords,
    issues
  });
}

export function createBlogService({
  connector,
  clock = () => Date.now(),
  publicationGapDays = 7
} = {}) {

  if (
    !connector ||
    typeof connector.read !== "function"
  ) {
    throw new Error("CONNECTOR_REQUIRED");
  }

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  async function read() {
    const source = await connector.read(
      "blog_automation"
    );

    const result = {
      schemaVersion: SCHEMA_VERSION,
      sourceId: "blog_automation",
      ok: false,
      status: source.status ?? "unknown",
      fetchedAt: source.fetchedAt ?? null,
      dataAsOf: source.dataAsOf ?? null,
      isStale: source.isStale ?? null,
      errorCode: source.errorCode ?? null,
      accounts: {},
      totals: null,
      issues: []
    };

    if (
      source.ok !== true ||
      !["available", "stale"]
        .includes(source.status)
    ) {
      return result;
    }

    const now = clock();

    for (const accountId of ACCOUNT_IDS) {
      const account = source.data
        ?.accounts?.[accountId];

      if (!account) {
        result.issues.push({
          code: "ACCOUNT_NOT_LOADED",
          accountId
        });

        continue;
      }

      try {
        result.accounts[accountId] =
          normalizeBlogAccount({
            accountId,
            tabs: account.tabs,
            now,
            publicationGapDays
          });

      } catch {
        result.issues.push({
          code: "ACCOUNT_SCHEMA_ERROR",
          accountId
        });
      }
    }

    const accounts = Object.values(
      result.accounts
    );

    for (const account of accounts) {
      result.issues.push(...account.issues);
    }

    if (accounts.length !== ACCOUNT_IDS.length) {
      result.status = accounts.length
        ? "partial" : "error";

      result.errorCode =
        "BLOG_ACCOUNT_DATA_INCOMPLETE";

      return copy(result);
    }

    const ids = new Map();

    for (const account of accounts) {
      for (const record of account.records) {
        if (ids.has(record.id)) {
          result.issues.push({
            code: "CROSS_ACCOUNT_DUPLICATE_ID",
            contentId: record.id
          });
        } else {
          ids.set(
            record.id,
            record.accountId
          );
        }
      }
    }

    const integrityError = result.issues.some(
      item => [
        "CROSS_ACCOUNT_DUPLICATE_ID",
        "DUPLICATE_CONTENT_ID",
        "MISSING_CONTENT_ID",
        "UNKNOWN_CONTENT_STATUS"
      ].includes(item.code)
    );

    if (integrityError) {
      result.status = "partial";
      result.errorCode =
        "BLOG_CONTENT_INTEGRITY_ERROR";

      return copy(result);
    }

    const sum = key => accounts.reduce(
      (total, account) =>
        total + account.summary[key],
      0
    );

    const totalContent = sum(
      "validContentCount"
    );

    const published = accounts.reduce(
      (total, account) =>
        total + account.summary.byStatus.published,
      0
    );

    result.totals = {
      totalContent,
      published,
      unpublished: sum("unpublishedCount"),
      publicationRate: totalContent
        ? published / totalContent
        : null,

      imageReadyUnpublished:
        sum("imageReadyUnpublished"),

      publicationCandidateCount:
        sum("publicationCandidateCount")
    };

    result.ok = true;

    return copy(result);
  }

  return Object.freeze({ read });
}
