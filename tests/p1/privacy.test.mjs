/**
 * VILLAGE-V1.2-P1 | 개인정보 경계 검사
 * 사용: node tests/p1/privacy.test.mjs
 */
import assert from "node:assert/strict";
import {
  PRIVATE_DOMAIN,
  PRIVATE_ROOT,
  guardPrivate,
  privateBlocked,
  ownerBriefingGate,
  checkStoragePath,
  checkExportTarget,
  projectPublic,
  stripSensitive,
  ephemeral
} from "../../modules/p1/privacy.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

test("소유자 확인 — 소유자만 통과", () => {
  assert.equal(guardPrivate(PRIVATE_DOMAIN.BIRTH, { viewer: "owner", channel: "owner_briefing" }).ok, true);
  assert.equal(guardPrivate(PRIVATE_DOMAIN.HEALTH, { viewer: "owner" }).ok, true);
  assert.equal(guardPrivate(PRIVATE_DOMAIN.ASSET, { viewer: "guest" }).code, "OWNER_ONLY");
  assert.equal(guardPrivate(PRIVATE_DOMAIN.ASSET, { viewer: null }).code, "OWNER_ONLY");
  assert.equal(guardPrivate("unknown", { viewer: "owner" }).code, "DOMAIN_UNKNOWN");
});

test("소유자 전용 차단 블록 — 값 없이 상태만", () => {
  const blocked = privateBlocked(PRIVATE_DOMAIN.HEALTH);
  assert.equal(blocked.values, null);
  assert.equal(blocked.label, "소유자 전용");
  assert.equal(JSON.stringify(blocked).includes("128"), false);
});

test("오늘의 운세 — 소유자 브리핑 채널에서만", () => {
  assert.equal(ownerBriefingGate({ viewer: "owner", channel: "owner_briefing" }).ok, true);
  assert.equal(ownerBriefingGate({ viewer: "owner", channel: "owner_private_panel" }).ok, false);
  assert.equal(ownerBriefingGate({ viewer: null, channel: "owner_briefing" }).ok, false);
});

test("저장 경로 — /private 아래만", () => {
  assert.equal(PRIVATE_ROOT, "/private");
  assert.equal(checkStoragePath("/private/mandalart", PRIVATE_DOMAIN.PERSONAL).ok, true);
  assert.equal(checkStoragePath("/private", PRIVATE_DOMAIN.PERSONAL).ok, true);
  assert.equal(checkStoragePath("/village/health", PRIVATE_DOMAIN.HEALTH).code, "PATH_OUTSIDE_PRIVATE");
  assert.equal(checkStoragePath("https://github.com/x/y", PRIVATE_DOMAIN.ASSET).code, "PATH_OUTSIDE_PRIVATE");
});

test("공개 내보내기 금지 — GitHub·공용 시트", () => {
  assert.equal(checkExportTarget("github").ok, false);
  assert.equal(checkExportTarget("https://docs.google.com/spreadsheets/d/abc").ok, false);
  assert.equal(checkExportTarget("shared_sheet").ok, false);
  assert.equal(checkExportTarget("private_rtdb").ok, true);
});

test("화이트리스트 투영 — 목록 밖 필드는 null", () => {
  const projected = projectPublic({ id: "G01", title: "비밀 목표", progress: 40 }, ["id", "progress"]);
  assert.equal(projected.id, "G01");
  assert.equal(projected.progress, 40);
  assert.equal(projected.title, null);
});

test("민감 키 정리 — 값은 지우고 키는 남긴다", () => {
  const cleaned = stripSensitive({
    id: "X",
    birthDate: "1990-03-15",
    nested: { bloodPressure: 128, note: "메모" },
    list: [{ income: 1000 }]
  });
  assert.equal(cleaned.id, "X");
  assert.equal(cleaned.birthDate, null);
  assert.equal(cleaned.nested.bloodPressure, null);
  assert.equal(cleaned.nested.note, "메모");
  assert.equal(cleaned.list[0].income, null);
});

test("한 번 쓰고 버리는 결과 표시", () => {
  const result = ephemeral({ ok: true, value: 1 });
  assert.equal(result.persisted, false);
  assert.equal(result.storagePath, null);
  assert.equal(result.ok, true);
});

console.log(`privacy: ALL ${count} TEST GROUPS PASSED`);
