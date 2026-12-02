/**
 * VILLAGE-NIGHT-G | 비공개 데이터·경계 검사
 * 사용: node tests/strategy/privacy.test.mjs
 *
 * 확인하는 것
 *  - 모듈 디렉터리에 이메일·전화·시트 ID·긴 금액 같은 비공개 값이 없다
 *  - 모듈이 파일을 쓰거나 네트워크를 부르지 않는다(입력은 이미 읽은 값)
 *  - 포로리 V1.2 통합 파일을 import 하지 않는다(독립 모듈)
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const moduleDir = path.resolve(here, "../../modules/strategy");
const files = readdirSync(moduleDir).filter(name => name.endsWith(".mjs"));

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

const sources = new Map(files.map(name => [name, readFileSync(path.join(moduleDir, name), "utf8")]));

test("모듈 파일이 있다", () => {
  assert.ok(files.length >= 6, files.join(","));
  for (const required of ["index.mjs", "view.mjs", "opportunities.mjs", "decisions.mjs", "advisory.mjs", "freedom.mjs", "source-map.mjs"]) {
    assert.ok(files.includes(required), required);
  }
});

test("이메일·전화번호가 없다", () => {
  const email = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const phone = /01[0-9]-?\d{3,4}-?\d{4}/g;
  for (const [name, text] of sources) {
    const emails = [...text.matchAll(email)].map(match => match[0]).filter(value => !value.endsWith("example.test"));
    assert.deepEqual(emails, [], `${name}: ${emails.join(",")}`);
    assert.deepEqual([...text.matchAll(phone)].map(match => match[0]), [], name);
  }
});

test("구글 시트 ID·드라이브 ID 가 없다", () => {
  const spreadsheetId = /\b1[A-Za-z0-9_-]{30,}\b/g;
  for (const [name, text] of sources) {
    assert.deepEqual([...text.matchAll(spreadsheetId)].map(match => match[0]), [], name);
  }
});

test("긴 실제 금액으로 보이는 숫자가 없다", () => {
  /* 예시·테스트용 10,000,000(2031 목표)은 공개 값이므로 허용합니다. 그 밖의 8자리 이상은 검토 대상. */
  const allowed = new Set(["3600000", "86400000", "604800000", "21600000", "10000000", "6500000", "5000000", "4000000", "2700000", "2500000", "2000000", "1500000", "1200000", "1170000", "1000000"]);
  const longNumbers = /\b\d{7,}\b/g;
  for (const [name, text] of sources) {
    const found = [...text.matchAll(longNumbers)].map(match => match[0]).filter(value => !allowed.has(value));
    assert.deepEqual(found, [], `${name}: ${found.join(",")}`);
  }
});

test("모듈은 파일을 쓰지 않고 네트워크를 부르지 않는다", () => {
  for (const [name, text] of sources) {
    assert.equal(/from\s+["']node:fs["']/.test(text), false, `${name}: fs`);
    assert.equal(/\bfetch\s*\(/.test(text), false, `${name}: fetch`);
    assert.equal(/XMLHttpRequest|WebSocket/.test(text), false, `${name}: network`);
  }
});

test("포로리 V1.2 통합 파일을 import 하지 않는다", () => {
  for (const [name, text] of sources) {
    assert.equal(/(?:from|import)\s*\(?\s*["'][^"']*modules\/p1\//.test(text), false, `${name}: P1 import`);
    assert.equal(/(?:from|import)\s*\(?\s*["'][^"']*js\/village-final/.test(text), false, `${name}: 통합 산출물 import`);
  }
});

test("허용된 공통 인터페이스만 재사용한다", () => {
  const index = sources.get("index.mjs");
  assert.ok(index.includes("./opportunities.mjs"));
  const advisory = sources.get("advisory.mjs");
  assert.ok(advisory.includes("integration/daily-ops/freedom-simulator.mjs"), "꼬미 신호 모듈 재사용");
  assert.ok(advisory.includes("contracts/shared-contract.mjs"), "직원·목표 ID 계약 재사용");
  const freedom = sources.get("freedom.mjs");
  assert.ok(freedom.includes("integration/daily-ops/freedom-simulator.mjs"), "꼬미 자유 계산 재사용");
});

console.log(`strategy/privacy: ALL ${count} TEST GROUPS PASSED`);
