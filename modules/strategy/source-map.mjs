/**
 * Pickle AI Village — VILLAGE-NIGHT-G | 승인된 원본 → 기회·결정 레코드 매핑
 *
 * 실제 제안은 새로 만들지 않고, **이미 승인된 접근 범위의 원본**에서 옮깁니다.
 *   - `2026 블로그 운영 현황` 시트의 `3. 공동구매`·`4. 기자단`·`다원` 관련 행
 *   - `pickle-ops` 의 `campaigns/latest.json` (체험단 모집 목록)
 *   - 지메일 확인 내역(제안 메일)은 수집기가 넘긴 제목·링크만 받습니다.
 *
 * 이 파일은 **순수 매핑**입니다. 시트를 읽지 않고, 네트워크를 쓰지 않고, 파일을 쓰지 않습니다.
 * 실제 시트 ID·계정·금액은 저장소에 두지 않습니다(수집기가 런타임에 넘깁니다).
 *
 * 헤더 이름은 시트마다 조금씩 다를 수 있어 **별칭 목록**으로 찾습니다.
 * 헤더를 못 찾으면 값을 0 으로 채우지 않고 `HEADER_MISSING` 경고를 남깁니다.
 */

import { ORIGIN, OPPORTUNITY_CATEGORY, OPPORTUNITY_STATUS, parseDateKey, textOrNull } from "./constants.mjs";

export const SCHEMA_VERSION = "1.0.0";

/** 승인된 원본 목록 — 화면·인계 문서가 같은 이름을 씁니다. */
export const SOURCES = Object.freeze([
  Object.freeze({
    id: "blog_ops_group_buy",
    label: "2026 블로그 운영 현황 › 3. 공동구매",
    provider: "sheets",
    configKey: "blog_ops_sheet",
    tab: "3. 공동구매",
    scope: "hq",
    category: OPPORTUNITY_CATEGORY.GROUP_BUY,
    verified: true,
    note: "진행·취소 공구 행. 2026-11-29~12-02 기록으로 구조 확인."
  }),
  Object.freeze({
    id: "blog_ops_reporter",
    label: "2026 블로그 운영 현황 › 4. 기자단",
    provider: "sheets",
    configKey: "blog_ops_sheet",
    tab: "4. 기자단",
    scope: "hq",
    category: OPPORTUNITY_CATEGORY.AD_SPONSORSHIP,
    verified: true,
    note: "기자단 원고 의뢰 — 건당 원고료가 있는 실제 제안."
  }),
  Object.freeze({
    id: "blog_ops_visit",
    label: "2026 블로그 운영 현황 › 2. 방문",
    provider: "sheets",
    configKey: "blog_ops_sheet",
    tab: "2. 방문",
    scope: "hq",
    category: OPPORTUNITY_CATEGORY.AD_SPONSORSHIP,
    verified: true,
    note: "방문형 체험단 — 식사·서비스 제공형."
  }),
  Object.freeze({
    id: "reporter_dawon",
    label: "다원 손해사정 블로그 대행",
    provider: "sheets",
    configKey: "dawon_sheet",
    tab: null,
    scope: "hq",
    category: OPPORTUNITY_CATEGORY.MARKETING_AGENCY,
    verified: true,
    note: "회차별 발행·청구 — 대행 매출. 원고료 단가 협상 여지가 있는 실제 계약."
  }),
  Object.freeze({
    id: "campaigns_latest",
    label: "pickle-ops › campaigns/latest.json",
    provider: "github",
    configKey: "pickle_ops_repo",
    tab: null,
    scope: "hq",
    category: OPPORTUNITY_CATEGORY.AD_SPONSORSHIP,
    verified: true,
    note: "레뷰·리뷰플레이스 등 모집 중 캠페인. 보상이 포인트면 원화로 환산하지 않습니다."
  }),
  Object.freeze({
    id: "gmail_offers",
    label: "지메일 제안 메일(확인 내역)",
    provider: "gmail",
    configKey: "gmail_account",
    tab: null,
    scope: "hq",
    category: null,
    verified: false,
    note: "광고·협찬·대행 문의. 수집기가 제목·발신·링크만 넘기고 본문 금액은 확인된 것만 씁니다."
  })
]);

/** 헤더 별칭 — 왼쪽이 표준 필드, 오른쪽이 시트에서 쓰는 이름 후보. */
export const HEADER_ALIASES = Object.freeze({
  title: ["제품명", "상품명", "타이틀", "제목", "캠페인명", "건명", "업체명"],
  brand: ["브랜드", "업체", "광고주", "의뢰처"],
  channel: ["채널", "분야", "계정"],
  category: ["구분", "분류"],
  price: ["판매가격", "제품가격", "진행가", "공구가", "판매가", "가격", "정가"],
  commissionRate: ["수수료율", "수수료", "요율"],
  revenue: ["금액", "원고료", "수익", "리워드", "입금액"],
  settled: ["정산금액", "입금액"],
  quantity: ["판매수량", "수량"],
  adCost: ["광고비"],
  cost: ["비용", "원가"],
  hours: ["소요시간", "작업시간", "투입시간"],
  due: ["마감일", "마감", "종료", "판매종료", "제출기간"],
  start: ["시작일", "시작", "판매시작", "오픈"],
  status: ["진행상태", "상태", "진행"],
  owner: ["담당자", "담당", "작성자"],
  link: ["판매링크", "공구링크", "게시글", "URL", "주소", "링크"],
  memo: ["비고", "메모", "참고", "공구혜택", "제공내역"]
});

/* 금액·날짜처럼 정확한 열을 골라야 하는 필드는 부분 일치를 쓰지 않습니다. */
const EXACT_ONLY = new Set(["revenue", "settled", "price", "quantity", "adCost", "commissionRate", "due", "start", "cost"]);

/**
 * 헤더 행에서 표준 필드 위치를 찾습니다. 못 찾은 필드는 -1.
 * 1) 모든 필드의 정확 일치를 먼저 찾고, 2) 남은 필드만 부분 일치로 넓힙니다.
 * 이 순서가 없으면 '금액'이 '정산금액'을 먼저 잡아 정산액을 예상 수익으로 부르게 됩니다.
 */
export function resolveHeaderMap(headers) {
  const normalized = headers.map(header => String(header ?? "").replace(/\s+/g, "").toLowerCase());
  const map = {};
  for (const [field, names] of Object.entries(HEADER_ALIASES)) {
    let found = -1;
    for (const name of names) {
      const target = String(name).replace(/\s+/g, "").toLowerCase();
      found = normalized.findIndex(header => header === target);
      if (found >= 0) break;
    }
    map[field] = found;
  }
  for (const [field, names] of Object.entries(HEADER_ALIASES)) {
    if (map[field] >= 0 || EXACT_ONLY.has(field)) continue;
    for (const name of names) {
      const target = String(name).replace(/\s+/g, "").toLowerCase();
      const partial = normalized.findIndex(header => header.includes(target));
      if (partial >= 0) {
        map[field] = partial;
        break;
      }
    }
  }
  return Object.freeze(map);
}

/** "30%" · "0.3" · 30 을 비율(0.3)로. 확인할 수 없으면 null. */
export function parseRate(value) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  if (text.endsWith("%")) {
    const number = Number(text.slice(0, -1).replace(/,/g, ""));
    return Number.isFinite(number) ? number / 100 : null;
  }
  const number = Number(text.replace(/,/g, ""));
  if (!Number.isFinite(number)) return null;
  return number > 1 ? number / 100 : number;
}

/** "66,360원" · 66360 → 66360. 금액이 아니면 null (0 으로 채우지 않음). */
export function parseAmount(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value ?? "").replace(/[,\s원₩]/g, "");
  if (text === "") return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/** "12/15" · "2026-12-15" · "12/1~12/15" → 마지막 날짜 키. 확인 불가면 null. */
export function parseDeadline(value, { year = 2026 } = {}) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const full = text.match(/(\d{4})-(\d{2})-(\d{2})/g);
  if (full && full.length > 0) {
    const last = full[full.length - 1];
    return parseDateKey(last) === null ? null : last;
  }
  const short = [...text.matchAll(/(\d{1,2})\s*\/\s*(\d{1,2})/g)];
  if (short.length === 0) return null;
  const [, month, day] = short[short.length - 1];
  const key = `${year}-${String(Number(month)).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`;
  return parseDateKey(key) === null ? null : key;
}

function normalizeStatus(value, fallback = OPPORTUNITY_STATUS.INBOX) {
  const text = String(value ?? "");
  if (/취소|보류|중단/.test(text)) return OPPORTUNITY_STATUS.DECLINED;
  if (/완료|종료|마감됨/.test(text)) return OPPORTUNITY_STATUS.DONE;
  if (/진행|판매중|오픈/.test(text)) return OPPORTUNITY_STATUS.IN_PROGRESS;
  if (/대기|예정/.test(text)) return OPPORTUNITY_STATUS.ACCEPTED;
  if (/거절/.test(text)) return OPPORTUNITY_STATUS.DECLINED;
  if (/검토/.test(text)) return OPPORTUNITY_STATUS.REVIEWING;
  return fallback;
}

/**
 * 시트 행 → 기회 원본 레코드.
 * @returns {{records: Array, warnings: Array, headerMap: object}}
 */
export function opportunitiesFromRows({ sourceId, headers = [], rows = [], today = null, year = 2026 } = {}) {
  const source = SOURCES.find(item => item.id === sourceId);
  const warnings = [];
  if (!source) {
    return { records: [], warnings: [{ code: "SOURCE_UNKNOWN", sourceId }], headerMap: {} };
  }
  const headerMap = resolveHeaderMap(headers);
  for (const required of ["title"]) {
    if (headerMap[required] < 0) warnings.push({ code: "HEADER_MISSING", field: required, sourceId });
  }
  if (headerMap.due < 0) warnings.push({ code: "HEADER_MISSING", field: "due", sourceId });
  if (headerMap.revenue < 0) warnings.push({ code: "HEADER_MISSING", field: "revenue", sourceId });

  const records = [];
  rows.forEach((row, index) => {
    if (!Array.isArray(row)) return;
    const cell = field => (headerMap[field] >= 0 && headerMap[field] < row.length ? row[headerMap[field]] : null);
    const title = textOrNull(cell("title"));
    if (title === null) return;
    const revenue = parseAmount(cell("revenue"));
    const settled = parseAmount(cell("settled"));
    const quantity = parseAmount(cell("quantity"));
    const adCost = parseAmount(cell("adCost"));
    const cost = parseAmount(cell("cost"));
    const hours = parseAmount(cell("hours"));
    const rate = parseRate(cell("commissionRate"));
    const price = parseAmount(cell("price"));
    const due = parseDeadline(cell("due"), { year });
    const link = textOrNull(cell("link"));
    const owner = textOrNull(cell("owner"));
    const memoParts = [];
    const brand = textOrNull(cell("brand"));
    const channel = textOrNull(cell("channel"));
    if (brand) memoParts.push(brand);
    if (channel) memoParts.push(channel);
    if (rate !== null) memoParts.push(`수수료 ${Math.round(rate * 1000) / 10}%`);
    if (price !== null) memoParts.push(`판매가 ${price.toLocaleString("ko-KR")}원`);
    if (adCost !== null) memoParts.push(`광고비 ${adCost.toLocaleString("ko-KR")}원`);
    if (settled !== null) memoParts.push(`정산 ${settled.toLocaleString("ko-KR")}원`);
    if (quantity !== null) memoParts.push(`판매 ${quantity}건`);
    const ownMemo = textOrNull(cell("memo"));
    const memo = [ownMemo, ...memoParts].filter(Boolean).join(" · ") || null;

    /* 공구 시트는 상태 열 대신 시작/종료/수령/작성 칸에 '취소·보류'를 적습니다(실제 관행). */
    const statusCells = [cell("status"), cell("start"), cell("due"), cell("settled")];
    const statusText = statusCells.map(value => String(value ?? "")).join(" ");
    const cancelled = /취소|보류|중단/.test(statusText);

    const start = parseDeadline(cell("start"), { year });
    let status = cancelled ? OPPORTUNITY_STATUS.DECLINED : normalizeStatus(cell("status"));
    if (!cancelled && headerMap.status < 0) {
      if (due !== null && today !== null && due < today) status = OPPORTUNITY_STATUS.EXPIRED;
      else if (start !== null && today !== null && start <= today && (due === null || today <= due)) status = OPPORTUNITY_STATUS.IN_PROGRESS;
    }

    records.push(Object.freeze({
      id: `${sourceId}-${index + 2}`,
      title,
      category: source.category ?? OPPORTUNITY_CATEGORY.GROUP_BUY,
      status,
      origin: ORIGIN.ACTUAL,
      expected_revenue: revenue,
      settled_revenue: settled,
      initial_cost: cost ?? adCost,
      estimated_hours: hours,
      recurring_potential: null,
      probability: null,
      due,
      start,
      owner,
      source_link: link,
      source_ref: `sheet:${source.configKey}#${source.tab ?? "-"}!${index + 2}`,
      memo,
      evidence: [{ kind: "sheet", ref: `sheet:${source.configKey}#${source.tab ?? "-"}!${index + 2}` }]
    }));
  });

  return { records, warnings, headerMap };
}

/**
 * `pickle-ops` campaigns/latest.json → 기회 레코드.
 * 보상이 `20,000P` 같은 포인트면 원화 수익으로 바꾸지 않습니다(확인 불가).
 */
export function opportunitiesFromCampaigns(campaigns, { today = null } = {}) {
  const records = [];
  const warnings = [];
  const list = Array.isArray(campaigns) ? campaigns : [];
  list.forEach((item, index) => {
    if (item === null || typeof item !== "object") return;
    const title = textOrNull(item.title);
    if (title === null) return;
    const reward = textOrNull(item.reward);
    const rewardWon = reward !== null && /원|₩/.test(reward) && !/P$/.test(reward) ? parseAmount(reward) : null;
    records.push(Object.freeze({
      id: textOrNull(item.id) ?? `campaign-${index + 1}`,
      title,
      category: OPPORTUNITY_CATEGORY.AD_SPONSORSHIP,
      status: OPPORTUNITY_STATUS.REVIEWING,
      origin: ORIGIN.ACTUAL,
      expected_revenue: rewardWon,
      initial_cost: 0,
      estimated_hours: null,
      recurring_potential: null,
      probability: null,
      due: parseDeadline(item.deadline),
      owner: textOrNull(item.target_blog),
      source_link: textOrNull(item.url),
      source_ref: `pickle-ops:campaigns/latest.json#${textOrNull(item.id) ?? index + 1}`,
      memo: [textOrNull(item.platform), textOrNull(item.type), reward !== null ? `보상 ${reward}` : null, textOrNull(item.note)]
        .filter(Boolean).join(" · "),
      evidence: [{ kind: "document", ref: "github:pickle-ops/campaigns/latest.json" }]
    }));
  });
  if (records.some(record => record.expected_revenue === null)) {
    warnings.push({ code: "REWARD_NOT_CONVERTED", detail: "포인트·상품 보상은 원화 수익으로 환산하지 않았습니다." });
  }
  return { records, warnings };
}

/**
 * 실제 제안과 AI 추천을 한 번에 합치는 유일한 함수.
 * 합친 뒤에도 `origin` 은 바뀌지 않으며, 화면은 반드시 나눠 그립니다.
 */
export function combineOpportunitySources({ fromRows = [], fromCampaigns = [], aiRecommended = [] } = {}) {
  return Object.freeze([
    ...fromRows,
    ...fromCampaigns,
    ...aiRecommended.map((item, index) => Object.freeze({
      id: textOrNull(item.id) ?? `ai-${index + 1}`,
      category: item.category ?? OPPORTUNITY_CATEGORY.NEW_BUSINESS_IDEA,
      status: OPPORTUNITY_STATUS.REVIEWING,
      origin: ORIGIN.AI_RECOMMENDED,
      expected_revenue: null,
      initial_cost: null,
      estimated_hours: null,
      recurring_potential: null,
      probability: null,
      due: null,
      owner: null,
      source_link: null,
      source_ref: null,
      memo: textOrNull(item.rationale) ?? null,
      evidence: [],
      ...item,
      origin: ORIGIN.AI_RECOMMENDED,
      source_link: null
    }))
  ]);
}
