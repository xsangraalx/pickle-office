/**
 * VILLAGE-NIGHT-G | 승인된 원본 → 기회 레코드 매핑 검사
 * 사용: node tests/strategy/source-map.test.mjs
 *
 * 실제 시트 값은 쓰지 않습니다. 헤더 이름과 형식만 실제와 같게 만든 합성 행입니다.
 */
import assert from "node:assert/strict";
import {
  HEADER_ALIASES,
  SOURCES,
  combineOpportunitySources,
  opportunitiesFromCampaigns,
  opportunitiesFromRows,
  parseAmount,
  parseDeadline,
  parseRate,
  resolveHeaderMap
} from "../../modules/strategy/source-map.mjs";
import { OPPORTUNITY_CATEGORY, OPPORTUNITY_STATUS, ORIGIN } from "../../modules/strategy/constants.mjs";
import { normalizeOpportunities } from "../../modules/strategy/opportunities.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

test("승인된 원본 6곳을 이름으로 고정한다", () => {
  assert.equal(SOURCES.length, 6);
  const ids = SOURCES.map(source => source.id);
  for (const id of ["blog_ops_group_buy", "blog_ops_reporter", "reporter_dawon", "campaigns_latest", "gmail_offers"]) {
    assert.ok(ids.includes(id), id);
  }
  assert.ok(SOURCES.every(source => source.configKey));
});

test("금액·비율·마감일 파싱", () => {
  assert.equal(parseAmount("66,360원"), 66_360);
  assert.equal(parseAmount("₩ 117,000"), 117_000);
  assert.equal(parseAmount(""), null);
  assert.equal(parseRate("30%"), 0.3);
  assert.equal(parseRate("0.18"), 0.18);
  assert.equal(parseRate(10), 0.1);
  assert.equal(parseRate("확인불가"), null);
  assert.equal(parseDeadline("12/15"), "2026-12-15");
  assert.equal(parseDeadline("2026-12-01 ~ 2026-12-14"), "2026-12-14");
  assert.equal(parseDeadline("마감 미정"), null);
});

test("헤더 별칭으로 열을 찾는다", () => {
  const map = resolveHeaderMap(["상품명", "브랜드", "진행가", "수수료", "마감일", "상태", "담당", "공구링크"]);
  assert.equal(map.title, 0);
  assert.equal(map.brand, 1);
  assert.equal(map.price, 2);
  assert.equal(map.commissionRate, 3);
  assert.equal(map.due, 4);
  assert.equal(map.status, 5);
  assert.equal(map.owner, 6);
  assert.equal(map.link, 7);
  assert.equal(HEADER_ALIASES.title.includes("상품명"), true);
});

test("실제 시트 헤더(2026-12-03 읽기 전용 확인)로 열을 찾는다", () => {
  /* `2026 블로그 운영 현황` › `3. 공동구매` 3행 / `4. 기자단` 4행의 실제 헤더 순서. */
  const groupBuyHeaders = ["", "번호", "채널", "수락", "시작", "종료", "수령", "작성", "유형", "제품명", "가이드 링크", "판매 링크", "CRM링크(공구 후)", "키워드", "공구혜택", "제공내역", "제품가격", "수수료율", "광고비", "판매가격", "판매수량", "정산금액"];
  const gb = resolveHeaderMap(groupBuyHeaders);
  assert.equal(gb.title, 9, "제품명");
  assert.equal(gb.due, 5, "종료");
  assert.equal(gb.start, 4, "시작");
  assert.equal(gb.link, 11, "판매 링크 — 가이드 링크가 아니라");
  assert.equal(gb.commissionRate, 17);
  assert.equal(gb.settled, 21);
  assert.equal(gb.revenue, -1, "정산금액을 예상 수익으로 부르지 않는다");
  assert.equal(gb.owner, -1);

  const reporterHeaders = ["", "번호", "채널", "의뢰일", "작성일", "보고일", "키워드", "원고 제공", "키챌", "타이틀", "URL", "담당자", "입금자명", "금액", "입금일", "비고"];
  const rp = resolveHeaderMap(reporterHeaders);
  assert.equal(rp.title, 9, "타이틀");
  assert.equal(rp.owner, 11, "담당자");
  assert.equal(rp.link, 10, "URL");
  assert.equal(rp.revenue, 13, "금액 = 원고료");
  assert.equal(rp.due, -1, "마감 열이 없다 — 날짜를 지어내지 않는다");
});

test("공동구매 행 → 실제 기회 레코드", () => {
  const { records, warnings, headerMap } = opportunitiesFromRows({
    sourceId: "blog_ops_group_buy",
    headers: ["상품명", "브랜드", "진행가", "수수료", "마감일", "상태", "담당", "공구링크"],
    rows: [
      ["합성 퍼프 세트", "합성브랜드", "66,360원", "30%", "12/15", "진행", "kkoomi", "https://example.test/gb/1"],
      ["", "", "", "", "", "", "", ""]
    ]
  });
  assert.equal(records.length, 1, "빈 행은 만들지 않는다");
  const record = records[0];
  assert.equal(record.origin, ORIGIN.ACTUAL);
  assert.equal(record.category, OPPORTUNITY_CATEGORY.GROUP_BUY);
  assert.equal(record.status, OPPORTUNITY_STATUS.IN_PROGRESS);
  assert.equal(record.due, "2026-12-15");
  assert.equal(record.expected_revenue, null, "수익 열이 없으면 0 이 아니라 null");
  assert.ok(record.memo.includes("수수료 30%"));
  assert.ok(record.evidence[0].ref.startsWith("sheet:blog_ops_sheet"));
  assert.equal(headerMap.revenue, -1);
  assert.ok(warnings.some(warning => warning.code === "HEADER_MISSING" && warning.field === "revenue"));

  const normalized = normalizeOpportunities(records, { today: "2026-12-03", now: Date.parse("2026-12-03T00:00:00Z") });
  assert.equal(normalized.ok, true, JSON.stringify(normalized.errors));
  assert.equal(normalized.items[0].dataState, "partial");
});

test("취소·보류 행은 거절 상태로 옮긴다 (실제 취소 사례 형식)", () => {
  const { records } = opportunitiesFromRows({
    sourceId: "blog_ops_group_buy",
    headers: ["상품명", "상태", "마감일"],
    rows: [["합성 세럼", "취소/보류", "12/4"]]
  });
  assert.equal(records[0].status, OPPORTUNITY_STATUS.DECLINED);
});

test("캠페인 목록 — 포인트 보상은 원화로 바꾸지 않는다", () => {
  const { records, warnings } = opportunitiesFromCampaigns([
    { id: "revu-1", platform: "레뷰", title: "합성 캠페인", reward: "20,000P", deadline: "2026-12-06", url: "https://example.test/c/1", target_blog: "xsangraalx" }
  ]);
  assert.equal(records.length, 1);
  assert.equal(records[0].origin, ORIGIN.ACTUAL);
  assert.equal(records[0].expected_revenue, null);
  assert.ok(records[0].memo.includes("보상 20,000P"));
  assert.ok(records[0].source_link.startsWith("https://example.test"));
  assert.ok(warnings.some(warning => warning.code === "REWARD_NOT_CONVERTED"));
});

test("합치면 실제/AI 추천이 한 배열에 있어도 origin 은 유지된다", () => {
  const combined = combineOpportunitySources({
    fromRows: [{ id: "a", title: "합성 실제", category: "group_buy", origin: ORIGIN.ACTUAL, source_ref: "sheet:x" }],
    aiRecommended: [{ id: "b", title: "합성 AI", rationale: "제안", source_link: "https://should-be-removed.test" }]
  });
  assert.equal(combined.length, 2);
  assert.equal(combined[0].origin, ORIGIN.ACTUAL);
  assert.equal(combined[1].origin, ORIGIN.AI_RECOMMENDED);
  assert.equal(combined[1].source_link, null, "AI 추천의 외부 링크는 지운다");
});

console.log(`strategy/source-map: ALL ${count} TEST GROUPS PASSED`);
