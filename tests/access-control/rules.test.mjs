/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 규칙 제안 조각 검증
 *
 * 규칙은 적용하지 않습니다. **콘솔에 넣을 조각**이 안전한지만 확인합니다.
 *  - `/village` 는 허용 계정만 읽기, 쓰기 금지(워커만)
 *  - `/private` 는 소유자 UID 만 읽기, 쓰기 금지(`integration/auth/rules.proposal.json` 정본)
 *  - 기존 운영 규칙을 **덮어쓰지 않는** 병합인가
 *  - 공개 저장소에 이메일·UID 원문이 없는가
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  VILLAGE_RULES_FRAGMENT,
  collectPlaceholders,
  composeFragment,
  mergeRulesFragment,
  readPrivateRulesProposal,
  readVillageRulesProposal,
  ruleFragmentsMatchJson,
  validateFragment
} from '../../integration/access-control/rules.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('RL-01 `/village` 조각은 허용 계정만 읽고 쓰기는 닫혀 있다', () => {
  const village = VILLAGE_RULES_FRAGMENT.village;
  assert.match(village['.read'], /auth != null/);
  assert.match(village['.read'], /email_verified === true/);
  assert.equal((village['.read'].match(/<ALLOWED_EMAIL_\d>/g) || []).length, 3);
  assert.equal(village['.write'], false, '쓰기는 워커(서비스 계정)만 합니다');
  assert.equal(village.design['.write'], false);
  assert.equal(village.meta['.write'], false);
});

test('RL-02 JSON 사본과 코드가 같은 값이다(문서·코드 불일치 방지)', () => {
  assert.equal(ruleFragmentsMatchJson(), true);
  const proposal = readVillageRulesProposal();
  assert.match(proposal._상태, /제안/);
  assert.match(proposal._주의, /전체 규칙/);
});

test('RL-03 `/private` 는 소유자 UID 만 읽고, 이메일로 열지 않는다', () => {
  const proposal = readPrivateRulesProposal();
  const privateNode = proposal.private;
  assert.match(privateNode['.read'], /auth\.uid === '<OWNER_UID>'/);
  assert.equal(privateNode['.write'], false);
  for (const name of ['mandalart', 'metrics', 'meta']) {
    assert.match(privateNode[name]['.read'], /auth\.uid === '<OWNER_UID>'/);
    assert.equal(privateNode[name]['.write'], false);
  }
  assert.equal(/auth\.token\.email/.test(JSON.stringify(privateNode)), false, '개인 영역을 이메일로 열지 않습니다');
});

test('RL-04 합친 조각은 자리표시자 4종을 남기고 열린 규칙이 없다', () => {
  const fragment = composeFragment();
  const report = validateFragment(fragment);
  assert.equal(report.ok, true, JSON.stringify(report));
  assert.equal(report.hasOwnerPlaceholder, true);
  assert.equal(report.hasEmailPlaceholders, true);
  const placeholders = collectPlaceholders(fragment);
  assert.deepEqual(placeholders, ['<ALLOWED_EMAIL_1>', '<ALLOWED_EMAIL_2>', '<ALLOWED_EMAIL_3>', '<OWNER_UID>']);
});

test('RL-05 조각에 이메일·UID·토큰·열린 규칙이 없다', () => {
  const fragment = composeFragment();
  const report = validateFragment(fragment);
  assert.deepEqual([...report.problems], []);
  assert.deepEqual([...report.openRules], []);
  // 잘못된 조각은 잡아낸다(테스트가 검사를 실제로 하는지 확인)
  const bad = { x: { '.read': true, '.write': 'someone@example.test' } };
  const badReport = validateFragment(bad);
  assert.equal(badReport.ok, false);
  assert.ok(badReport.problems.some((problem) => problem.code === 'EMAIL_LITERAL'));
  assert.ok(badReport.openRules.length > 0);
});

test('RL-06 기존 운영 규칙을 덮어쓰지 않고 추가만 한다', () => {
  const current = JSON.parse(fs.readFileSync(path.join(repo, 'docs/rtdb-rules.json'), 'utf8')).rules;
  const merged = mergeRulesFragment(current, composeFragment());
  for (const key of ['messages', 'meta', 'learningHub', 'officeData', 'syncRequests', 'syncState']) {
    assert.deepEqual(merged[key], current[key], `${key} 는 그대로여야 합니다`);
  }
  assert.equal(merged['.read'], false, '루트 차단 유지');
  assert.ok(merged.village, '/village 가 추가됩니다');
  assert.ok(merged.private, '/private 가 추가됩니다');
  assert.match(merged.private.mandalart['.read'], /<OWNER_UID>/);
  // 원본은 변하지 않는다
  assert.equal('village' in current, false);
});

test('RL-07 같은 조각을 두 번 병합해도 결과가 같다(멱등)', () => {
  const current = { village: { '.read': 'same' } };
  const once = mergeRulesFragment({}, VILLAGE_RULES_FRAGMENT);
  const twice = mergeRulesFragment(once, VILLAGE_RULES_FRAGMENT);
  assert.deepEqual(twice, once);
  assert.ok(current);
});

test('RL-08 충돌은 조용히 넘기지 않고 예외로 알린다', () => {
  const current = { messages: { '.read': 'auth != null' } };
  assert.throws(
    () => mergeRulesFragment(current, { messages: { '.read': 'true' } }),
    /RULE_CONFLICT:rules\.messages\.\.read/
  );
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-RULES: ALL ${count} TEST GROUPS PASSED`);
