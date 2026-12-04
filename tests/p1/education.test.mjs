/**
 * 러닝센터 | 정부 교육혜택·무료·국비 강의 카탈로그 검사
 * 사용: node tests/p1/education.test.mjs
 */
import assert from "node:assert/strict";

import {
  buildEducationCatalog,
  filterCourses,
  normalizeCourse,
  normalizeProgram,
  buildEducationPublicView,
  EDUCATION_PROGRAMS,
  VERIFIED_AT,
  EDU_COST,
  EDU_PLATFORM,
  EDU_CATEGORY
} from "../../modules/p1/education-catalog.mjs";
import { buildLearningCenterView, buildLearningCenterPublicView } from "../../modules/p1/learning-center.mjs";
import { renderLearningBenefits, renderLearningCourses } from "../../modules/p1/render.mjs";
import { sectionsFor } from "../../modules/p1/index.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

test("카탈로그 — 기본 목록이 전부 정규화된다", () => {
  const catalog = buildEducationCatalog();
  assert.equal(catalog.errors.length, 0, JSON.stringify(catalog.errors));
  assert.equal(catalog.verifiedAt, VERIFIED_AT);
  assert.equal(catalog.courses.length, 30);
  assert.equal(catalog.programs.length, EDUCATION_PROGRAMS.length);
  assert.equal(catalog.totals.free + catalog.totals.gov, catalog.totals.courses);
  assert.equal(catalog.totals.free, 19);
  assert.equal(catalog.totals.gov, 11);
  for (const course of catalog.courses) {
    assert.match(course.url, /^https:\/\//);
    assert.ok(course.title && course.org !== undefined);
    assert.ok(Object.values(EDU_COST).includes(course.cost));
    assert.ok(Object.values(EDU_PLATFORM).includes(course.platform));
    assert.ok(Object.values(EDU_CATEGORY).includes(course.category));
    if (course.cost === EDU_COST.FREE) {
      assert.equal(course.price, 0);
      assert.equal(course.selfPay, 0);
    } else {
      assert.ok(course.selfPay <= course.price);
    }
  }
});

test("카탈로그 — 분야·플랫폼별 개수가 맞는다", () => {
  const catalog = buildEducationCatalog();
  const byCategory = catalog.totals.byCategory;
  const sum = Object.values(byCategory).reduce((total, value) => total + value, 0);
  assert.equal(sum, catalog.totals.courses);
  assert.equal(catalog.totals.byPlatform[EDU_PLATFORM.KMOOC], 14);
  assert.equal(catalog.totals.byPlatform[EDU_PLATFORM.GSEEK], 5);
  assert.equal(catalog.totals.byPlatform[EDU_PLATFORM.WORK24], 11);
  assert.ok(byCategory[EDU_CATEGORY.BEAUTY] >= 2, "뷰티 강좌(사업 연결)가 있어야 합니다");
  assert.ok(byCategory[EDU_CATEGORY.COMMERCE] >= 2);
});

test("정규화 — 잘못된 강좌는 버린다", () => {
  assert.equal(normalizeCourse({ title: "x", platform: "kmooc", category: "데이터·AI", cost: "무료", url: "http://insecure.example" }), null);
  assert.equal(normalizeCourse({ title: "x", platform: "kmooc", category: "데이터·AI", cost: "무료", url: "https://example.com", price: 1000 }), null);
  assert.equal(normalizeCourse({ title: "x", platform: "kmooc", category: "데이터·AI", cost: "국비", url: "https://example.com", price: 1000, selfPay: 2000 }), null);
  assert.equal(normalizeCourse({ title: "", platform: "kmooc", category: "데이터·AI", cost: "무료", url: "https://example.com" }), null);
  const ok = normalizeCourse({ title: "정상", platform: "gseek", category: "마케팅", cost: "무료", url: "https://www.gseek.kr/" });
  assert.equal(ok.costLabel, "완전 무료");
  assert.equal(ok.checkedAt, VERIFIED_AT);
});

test("정규화 — 제도 링크는 https 만", () => {
  assert.equal(normalizeProgram({ name: "x", url: "javascript:alert(1)" }), null);
  assert.equal(normalizeProgram({ name: "x", url: "https://www.work24.go.kr/" }).name, "x");
});

test("중복 id 는 한 번만 담고 오류로 남긴다", () => {
  const raw = { id: "same", title: "A", platform: "kmooc", category: "데이터·AI", cost: "무료", url: "https://a.example" };
  const catalog = buildEducationCatalog({ courses: [raw, raw], programs: [] });
  assert.equal(catalog.courses.length, 1);
  assert.ok(catalog.errors.some(error => error.code === "COURSE_DUPLICATE"));
});

test("필터 — 분야·비용·검색어", () => {
  const catalog = buildEducationCatalog();
  const beauty = filterCourses(catalog, { category: EDU_CATEGORY.BEAUTY });
  assert.ok(beauty.length >= 2);
  assert.ok(beauty.every(course => course.category === EDU_CATEGORY.BEAUTY));
  const free = filterCourses(catalog, { cost: EDU_COST.FREE });
  assert.equal(free.length, catalog.totals.free);
  const search = filterCourses(catalog, { query: "쇼핑몰" });
  assert.ok(search.some(course => /쇼핑몰/.test(course.title)));
  assert.equal(filterCourses(catalog, { query: "없는검색어zzz" }).length, 0);
});

test("공개 투영 — 개수만, 제목은 없다", () => {
  const catalog = buildEducationCatalog();
  const view = buildEducationPublicView(catalog);
  assert.equal(view.valuesExposed, false);
  assert.equal(view.totals.courses, catalog.totals.courses);
  assert.equal(JSON.stringify(view).includes("데이터 분석 기초"), false);
});

test("러닝센터 뷰 — 카탈로그가 연결되고 영상 파이프라인은 그대로 미연동", () => {
  const view = buildLearningCenterView({}, { nowIso: "2026-12-04T00:00:00Z" });
  assert.equal(view.dataIntegration, "NOT_CONNECTED");
  assert.equal(view.connections.educationCatalog, "imported");
  assert.equal(view.connections.youtubeSearch, "NOT_CONNECTED");
  assert.equal(view.education.integration, "imported");
  assert.equal(view.education.totals.courses, 30);
  assert.equal(view.education.visibleCourses.length, 30);
});

test("러닝센터 공개 뷰 — 카탈로그 개수는 남고 영상 상태는 미연동", () => {
  const view = buildLearningCenterView({}, { nowIso: "2026-12-04T00:00:00Z" });
  const pub = buildLearningCenterPublicView(view);
  assert.equal(pub.state, "partial");
  assert.equal(pub.statusCounts, null);
  assert.equal(pub.education.courses, 30);
  assert.equal(pub.valuesExposed, false);
  assert.equal(JSON.stringify(pub).includes("고려대학교"), false);
});

test("러닝센터 mount — 국비 혜택·무료 강의 탭이 추가된다", () => {
  const sections = sectionsFor("building", "learning").map(section => section.id);
  assert.deepEqual(sections, ["benefits", "courses", "search", "videos", "archive"]);
});

test("렌더 — 제도·강좌가 링크와 비용 배지로 나온다", () => {
  const view = buildLearningCenterView({}, { nowIso: "2026-12-04T00:00:00Z" });
  const benefits = renderLearningBenefits(view);
  assert.match(benefits, /국민내일배움카드/);
  assert.match(benefits, /K-디지털 트레이닝/);
  assert.match(benefits, /https:\/\/m\.work24\.go\.kr/);
  const courses = renderLearningCourses(view);
  assert.match(courses, /데이터 분석 기초/);
  assert.match(courses, /완전 무료/);
  assert.match(courses, /국비지원/);
  assert.match(courses, /target="_blank"/);
});

test("렌더 — 제목에 들어온 태그는 escape 된다", () => {
  const view = buildLearningCenterView({}, {
    nowIso: "2026-12-04T00:00:00Z",
    education: {
      courses: [{ title: "<script>alert(1)</script>", platform: "kmooc", category: "데이터·AI", cost: "무료", url: "https://example.com" }],
      programs: []
    }
  });
  const html = renderLearningCourses(view);
  assert.equal(html.includes("<script>alert(1)</script>"), false);
  assert.match(html, /&lt;script&gt;/);
});

test("개인 정보 문구가 카탈로그에 없다", () => {
  const catalog = buildEducationCatalog();
  const text = JSON.stringify(catalog);
  assert.equal(/무직/.test(text), false, "개인 상태 표현이 들어가면 안 됩니다");
  assert.equal(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text), false, "이메일 형태 문자열");
  assert.equal(/\b01[016789]-?\d{3,4}-?\d{4}\b/.test(text), false, "휴대전화 형태 문자열");
});

console.log(`\neducation: ALL ${count} TEST GROUPS PASSED`);
