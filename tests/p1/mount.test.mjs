/**
 * VILLAGE-V1.2-P1 | 마운트 어댑터·정보 구조 회귀 검사
 * 사용: node tests/p1/mount.test.mjs
 *
 * 지키려는 것
 *  - 건물 10개·하단 메뉴 4개를 그대로 쓰고 새 건물/대시보드를 만들지 않는다.
 *  - 소유자 전용 섹션은 소유자가 아니면 아예 만들지 않는다.
 *  - 업무지시는 초안 이벤트로만 나가고, 전송은 화면의 기존 지시 창이 한다.
 *  - 공개 투영·공개 HTML 어디에도 개인 값이 섞이지 않는다.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MOUNT_POINTS, P1_MODULES, listMountPoints, sectionsFor, moduleById, buildP1View, buildP1Summary } from "../../modules/p1/index.mjs";
import { RENDERERS, renderSection } from "../../modules/p1/render.mjs";
import { createP1PanelAdapter, visibleSections, mountInto } from "../../modules/p1/mount.mjs";
import { bootstrapP1 } from "../../modules/p1/bootstrap.mjs";
import { buildOfficeCeoPublicView } from "../../modules/p1/office-ceo.mjs";
import { buildFreedomPublicView } from "../../modules/p1/revenue-freedom.mjs";
import { buildLearningCenterPublicView } from "../../modules/p1/learning-center.mjs";
import { buildTrendPublicView } from "../../modules/p1/trend-radar.mjs";
import { buildTimePublicView } from "../../modules/p1/time-ledger.mjs";
import { buildVisionPublicView } from "../../modules/p1/vision-board.mjs";
import { buildRoutinePublicView } from "../../modules/p1/life-routines.mjs";
import { buildSajuPublicView } from "../../modules/p1/saju/fortune.mjs";
import { syntheticBundle } from "./fixtures.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");

let count = 0;
const pending = [];
function test(name, fn) {
  const result = fn();
  if (result && typeof result.then === "function") {
    pending.push(result.then(() => {
      count += 1;
      console.log("PASS", name);
    }));
    return;
  }
  count += 1;
  console.log("PASS", name);
}

/** 아주 작은 DOM 스텁 — 어댑터가 쓰는 만큼만. */
function fakeElement(tag = "div") {
  return {
    tagName: tag,
    id: "",
    className: "",
    hidden: false,
    innerHTML: "",
    children: [],
    attributes: {},
    removed: false,
    setAttribute(name, value) { this.attributes[name] = String(value); },
    getAttribute(name) { return this.attributes[name] ?? null; },
    appendChild(child) { this.children.push(child); },
    remove() { this.removed = true; },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
}

function fakeDocument() {
  const events = [];
  return {
    events,
    createElement(tag) { return fakeElement(tag); },
    querySelector() { return null; },
    dispatchEvent(event) { events.push(event); return true; }
  };
}

function actionTarget(action, attributes = {}) {
  const element = {
    getAttribute(name) {
      if (name === "data-p1-action") return action;
      return attributes[name] ?? null;
    }
  };
  return { closest: selector => (selector === "[data-p1-action]" ? element : null), ...element };
}

const EXISTING_BUILDINGS = ["hq", "meeting", "poniq", "automation", "revenue", "learning", "investment", "cafe", "residence", "lifehouse"];
const EXISTING_DOCK = ["brief", "staff", "sns", "life"];

test("건물은 기존 10개 그대로, 새 건물 없음", () => {
  assert.deepEqual(Object.keys(MOUNT_POINTS.buildings).sort(), [...EXISTING_BUILDINGS].sort());
  assert.equal(Object.keys(MOUNT_POINTS.buildings).length, 10);
});

test("하단 메뉴는 기존 4개 그대로", () => {
  assert.deepEqual(Object.keys(MOUNT_POINTS.dock).sort(), [...EXISTING_DOCK].sort());
  assert.equal(Object.keys(MOUNT_POINTS.dock).length, 4);
});

test("모든 섹션의 모듈·렌더러가 존재한다", () => {
  for (const point of listMountPoints()) {
    for (const section of point.sections) {
      assert.ok(moduleById(section.module), `${point.id}/${section.id} 모듈`);
      assert.ok(RENDERERS[section.render], `${point.id}/${section.id} 렌더러 ${section.render}`);
    }
  }
});

test("P1 은 건물 5곳·메뉴 3곳에만 붙는다 (확장 범위 고정)", () => {
  const used = new Set(Object.entries(MOUNT_POINTS.buildings).filter(([, sections]) => sections.length > 0).map(([id]) => id));
  assert.deepEqual([...used].sort(), ["automation", "hq", "learning", "lifehouse", "revenue"]);
  assert.equal(sectionsFor("building", "invest").length, 0);
  assert.equal(sectionsFor("building", "cafe").length, 0);
  assert.equal(sectionsFor("dock", "nope").length, 0);
});

test("소유자 전용 섹션은 소유자가 아니면 만들지 않는다", () => {
  const guest = visibleSections("building", "lifehouse", { owner: false });
  const owner = visibleSections("building", "lifehouse", { owner: true });
  assert.equal(guest.some(section => section.ownerOnly), false);
  assert.ok(owner.some(section => section.ownerOnly));
  assert.ok(guest.length < owner.length);
});

test("어댑터 — 탭 렌더·전환·본문", () => {
  const doc = fakeDocument();
  const { dataset, context } = syntheticBundle();
  const view = buildP1View(dataset, context);
  const adapter = createP1PanelAdapter({
    document: doc,
    p1View: view,
    owner: true,
    surfaceKind: "building",
    surfaceId: "hq"
  });
  assert.match(adapter.html, /data-p1-action="tab"/);
  assert.match(adapter.html, /사업 기회/);
  const before = adapter.current().id;
  adapter.handleClick({ target: actionTarget("tab", { "data-p1-section": "decisions" }), preventDefault() {} });
  assert.notEqual(adapter.current().id, before);
  assert.match(adapter.html, /의사결정 기록장/);
  adapter.setSurface("dock", "sns");
  assert.match(adapter.html, /발행 후보/);
  adapter.refresh(buildP1View(dataset, context));
  assert.ok(adapter.html.length > 0);
});

test("검색 창 — 주제·기간·편수 입력", () => {
  const view = buildP1View({}, { now: Date.parse("2026-12-03T00:00:00+09:00") });
  const html = renderSection("learning-search", view);
  assert.match(html, /data-p1-field="topic"/);
  assert.match(html, /<select data-p1-field="periodDays">/);
  assert.match(html, /data-p1-field="videoCount"/);
  assert.match(html, /data-p1-action="search"/);
});

test("어댑터 — 소유자 아니면 사주 탭이 없다", () => {
  const doc = fakeDocument();
  const adapter = createP1PanelAdapter({
    document: doc,
    p1View: buildP1View({}, {}),
    owner: false,
    surfaceKind: "dock",
    surfaceId: "life"
  });
  assert.ok(!adapter.html.includes("사주"));
  assert.match(adapter.html, /시간 가계부/);
});

test("어댑터 — 업무지시는 초안 이벤트로만", () => {
  const doc = fakeDocument();
  const received = [];
  const adapter = createP1PanelAdapter({
    document: doc,
    p1View: buildP1View({}, {}),
    owner: true,
    surfaceKind: "dock",
    surfaceId: "staff",
    onDirective: detail => received.push(detail)
  });
  const result = adapter.handleClick({
    target: actionTarget("directive", { "data-p1-payload": "합성 지시 초안" }),
    preventDefault() {}
  });
  assert.equal(result.action, "directive");
  assert.equal(result.detail.dispatch, "draft");
  assert.equal(doc.events.length, 1, "pav:directive 이벤트 1건");
  assert.equal(received[0].text, "합성 지시 초안");
});

test("mountInto — 컨테이너에 붙이고 떼어 낸다", () => {
  const doc = fakeDocument();
  const adapter = createP1PanelAdapter({ document: doc, p1View: buildP1View({}, {}), owner: true, surfaceId: "revenue" });
  const container = fakeElement();
  const mounted = mountInto(container, adapter);
  assert.equal(mounted.ok, true);
  assert.equal(container.children.length, 1);
  mounted.detach();
  assert.equal(adapter.root.removed, true);
  assert.equal(mountInto(null, adapter).ok, false);
});

test("렌더 — 들어온 값은 escape 한다", () => {
  const view = buildP1View({}, {
    now: Date.parse("2026-12-03T00:00:00+09:00"),
    opportunities: [{ id: "X", title: "<script>alert(1)</script>", kind: "ad", expected_revenue: 1, estimated_hours: 1 }]
  });
  const html = renderSection("opportunities", view);
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});

test("부팅 — 비공개 원본을 그때 한 번 읽어 비전보드를 채운다", async () => {
  // 합성 페이로드(실제 개인 목표 아님)
  const goals = Array.from({ length: 64 }, (_, index) => ({
    id: `M27-01-${String(index + 1).padStart(2, "0")}`, area: 1 + Math.floor(index / 8), slot: (index % 8) + 1,
    title: "합성 목표", method: "sum", status: "unmeasured", progress: null, bucket_ids: []
  }));
  const buckets = Array.from({ length: 40 }, (_, index) => ({ id: `B${String(index + 1).padStart(2, "0")}`, title: `합성 버킷 ${index + 1}`, goal_ids: [] }));
  const payload = {
    version: "3.0-synthetic", approval: "pending", year: 2027,
    areas: Array.from({ length: 8 }, (_, index) => ({ id: `A0${index + 1}`, title: "합성 영역" })),
    goals, buckets, old_audit: [], new_audit: []
  };
  const doc = fakeDocument();
  const booted = await bootstrapP1({
    document: doc,
    owner: true,
    readMandalart: async () => payload,
    context: { now: Date.parse("2026-12-03T00:00:00+09:00") },
    surfaceKind: "building",
    surfaceId: "lifehouse"
  });
  assert.equal(booted.connection.privateMandalart, "read_only");
  assert.equal(booted.mandalart.approvalPending, true);
  assert.equal(booted.view.views.vision.bucketsPresent, 40);
  // NIGHT-M 에서 탭 이름이 짧아졌다(인생 비전보드 → 비전). 데이터가 비전보드 본문에 실제로 들어갔는지는 렌더로 확인한다.
  assert.ok(booted.adapter.html.includes("비전"));
  assert.ok(renderSection("vision-grid", booted.view).includes("인생 비전보드"));
});

test("부팅 — 리더가 없으면 미연동, 그래도 화면은 뜬다", async () => {
  const doc = fakeDocument();
  const booted = await bootstrapP1({ document: doc, owner: false, surfaceKind: "dock", surfaceId: "brief" });
  assert.equal(booted.connection.privateMandalart, "NOT_CONNECTED");
  assert.equal(booted.mandalart.status, "NOT_CONNECTED");
  assert.equal(booted.view.views.vision.dataIntegration, "NOT_CONNECTED");
  assert.match(booted.adapter.html, /전략 자문/);
});

test("공개 투영 — 개인 값이 어디에도 없다", () => {
  const { dataset, context } = syntheticBundle();
  const view = buildP1View(dataset, context);
  const published = [
    buildOfficeCeoPublicView(view.views["office-ceo"]),
    buildFreedomPublicView(view.views.freedom),
    buildLearningCenterPublicView(view.views.learning),
    buildTrendPublicView(view.views.trend),
    buildTimePublicView(view.views.time),
    buildVisionPublicView(view.views.vision),
    buildRoutinePublicView(view.views.routines),
    buildSajuPublicView()
  ];
  const text = JSON.stringify(published);
  for (const secret of ["1990-03-15", "합성 버킷", "합성 공동구매", "3200000", "합성 걷기", "합성 키워드", "합성 목표"]) {
    assert.ok(!text.includes(secret), `${secret} 노출 금지`);
  }
  assert.ok(published.every(item => item.valuesExposed === false));
});

test("CEO 브리핑 요약 — 3개 이하, 소유자 브리핑 표시", () => {
  const { dataset, context } = syntheticBundle();
  const summary = buildP1Summary(buildP1View(dataset, context), { channel: "owner_briefing" });
  assert.ok(summary.items.length <= 3);
  assert.equal(summary.ownerBriefing, true);
  assert.ok(summary.items.some(item => item.kind === "advisory"));
});

test("화면 파일·운영 HTML 을 건드리지 않았다", () => {
  /* P1 단독 범위: 화면 HTML 에 P1 마크업·스크립트를 심지 않는다.
     VILLAGE-V1.2-P 통합(포로리)에서 화면에 붙는 것은 **스타일시트 링크 1줄**과
     번들(`js/village-final.js` → `bootstrapP1`)뿐이다.
     2026-12-03 P0 승격으로 공식 `village.html` 은 `village-s0.html` 사본이 되었으므로
     (main d50ea27) 스타일 링크 1줄은 공식 화면에도 있다 — 마크업·직접 스크립트가 없으면 된다. */
  const official = fs.readFileSync(path.join(repo, "village.html"), "utf8");
  assert.ok(!official.includes("p1-root"), "village.html 에 P1 마크업 없음");
  assert.ok(!/<script[^>]*modules\/p1/.test(official), "village.html 이 P1 모듈을 직접 부르지 않는다");
  assert.ok(!official.includes("bootstrapP1"), "village.html 연결은 번들이 한다");
  const officialLinks = official.match(/<link[^>]*modules\/p1[^>]*>/g) || [];
  assert.ok(officialLinks.length <= 1, "village.html 의 P1 참조는 스타일 링크뿐");
  const screen = fs.readFileSync(path.join(repo, "village-s0.html"), "utf8");
  assert.ok(!screen.includes("p1-root"), "village-s0.html 에 P1 마크업 없음");
  assert.ok(!/<script[^>]*modules\/p1/.test(screen), "village-s0.html 이 P1 모듈을 직접 부르지 않는다");
  assert.ok(!screen.includes("bootstrapP1"), "연결은 번들(js/village-final.js)이 한다");
  const p1Links = screen.match(/<link[^>]*modules\/p1[^>]*>/g) || [];
  assert.equal(p1Links.length, 1, "화면에는 P1 스타일 링크만 1개");
  const preview = path.join(repo, "preview-rc1/modules/p1");
  if (fs.existsSync(preview)) {
    const files = fs.readdirSync(preview);
    assert.ok(!files.some(name => name.endsWith(".mjs") || name.endsWith(".js")), "preview-rc1 에 P1 코드가 없다");
    assert.ok(!files.some(name => /\.json$/i.test(name)), "preview-rc1 에 P1 JSON 이 없다");
  }
});

test("공개 저장소에 비공개 만다라트 원본이 없다", () => {
  const gitignore = fs.readFileSync(path.join(repo, ".gitignore"), "utf8");
  assert.match(gitignore, /private-data\//);
  const candidates = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "private-data") continue;
        walk(full);
      } else if (/mandalart.*private.*\.json$/i.test(entry.name)) {
        candidates.push(full);
      }
    }
  };
  walk(repo);
  assert.deepEqual(candidates, [], "원본 JSON 파일이 저장소에 없다");
});

Promise.all(pending).then(() => {
  console.log(`mount: ALL ${count} TEST GROUPS PASSED`);
}).catch(error => {
  console.error(error);
  process.exit(1);
});
