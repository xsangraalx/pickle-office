/**
 * VILLAGE-NIGHT-G | 미리보기 스크립트
 *
 *   node modules/strategy/scripts/preview.mjs --data <dataset.json> [--owner] [--public] [--json]
 *
 * `dataset.json` 은 이미 수집한 값입니다(시트·메일·캠페인). 이 스크립트는 파일을 읽기만 하고
 * 아무것도 저장하지 않습니다. 실제 데이터 파일은 저장소 밖에 두세요(.gitignore).
 *
 * 출력 기본값은 소유자 화면이므로 금액이 보입니다. `--public` 은 공개 투영만,
 * `--json` 은 전체 뷰 JSON 을 출력합니다(민감 값 포함 가능 — 공유 금지).
 */

import { readFileSync } from "node:fs";
import { buildStrategyPublicView, buildStrategyView } from "../view.mjs";

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const file = arg("data");
const owner = process.argv.includes("--owner");
const publicOnly = process.argv.includes("--public");
const asJson = process.argv.includes("--json");

let dataset = {};
if (file) {
  dataset = JSON.parse(readFileSync(file, "utf8"));
}

const now = Date.parse(arg("now", "2026-12-03T00:00:00Z"));
const today = arg("today", "2026-12-03");
const view = buildStrategyView(dataset, { now, today, scope: owner ? "owner" : "viewer" });

if (asJson) {
  console.log(JSON.stringify(publicOnly ? buildStrategyPublicView(view) : view, null, 2));
  process.exit(0);
}

const mask = value => (owner ? value : value === null ? null : "소유자 전용");

console.log(`# VILLAGE-NIGHT-G 미리보기 (${today})`);
console.log(`상태: ${view.status.level} — ${view.status.label}`);
console.log("");
console.log("## 사업 기회");
console.log(`- 전체 ${view.opportunities.items.length}건 (실제 ${view.opportunities.actual.length} / AI 추천 ${view.opportunities.aiRecommended.length})`);
console.log(`- 열린 기회 ${view.opportunities.summary.openCount}건 · 마감 지남 ${view.opportunities.summary.total.overdue}건`);
console.log(`- 실제 제안 예상 수익 합계: ${mask(view.opportunities.summary.actual.expectedRevenueKnown > 0 ? view.opportunities.summary.actual.expectedRevenueSum : null)}`);
for (const item of view.opportunities.ranked.slice(0, 5)) {
  console.log(`  ${item.rank}. [${item.originLabel}] ${item.title} — ${item.categoryLabel ?? "-"} · ${item.statusLabel}`);
}
console.log("");
console.log("## 의사결정 기록");
console.log(`- 전체 ${view.decisions.accuracy.total}건 중 실제 결정 ${view.decisions.accuracy.actual} / AI 제안 ${view.decisions.accuracy.aiProposal}`);
console.log(`- 회고 밀림 ${view.decisions.dueReviews.length}건 · 적중률 ${view.decisions.accuracy.successRate ?? "미기록"}`);
console.log("");
console.log("## AI CEO 전략 자문");
console.log(`- ${view.advisory.summary.total}건 (위험 ${view.advisory.summary.risk} / 주의 ${view.advisory.summary.warn} / 정보 ${view.advisory.summary.info})`);
for (const item of view.advisory.topActions) {
  console.log(`  [${item.severity}] ${item.title}`);
}
console.log("");
console.log("## 경제적 자유");
console.log(`- 데이터 기준: ${view.freedom.dataBasis} (${view.freedom.dataBasisLabel})`);
console.log(`- 입력 형식: ${view.freedom.revenueFreedom.formatLabel ?? "없음"}`);
for (const [key, metric] of Object.entries(view.freedom.metrics)) {
  console.log(`- ${metric.label}: ${mask(metric.value)}`);
}
for (const [key, metric] of Object.entries(view.freedom.fileMetrics)) {
  if (metric.state === "OK") console.log(`- ${metric.label} (파일 제공): ${mask(metric.value)}`);
}
for (const gap of view.freedom.gaps) {
  console.log(`- ${gap.label}: 미연동 — ${gap.reason}`);
}
for (const key of view.freedom.scenarioOrder) {
  const projection = view.freedom.scenarios[key].projection;
  console.log(`- ${view.freedom.scenarios[key].label} 시나리오 도달: ${projection.reachedMonth === null ? "60개월 내 미도달" : `${projection.reachedMonth}개월`}`);
}
console.log("");
console.log(`※ ${view.freedom.notice}`);
