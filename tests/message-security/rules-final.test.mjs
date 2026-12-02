/**
 * FINAL-K02 | 단일 규칙안 정합성
 *  - 생성기와 `docs/rtdb-rules-village-final.json` 이 같다(드리프트 없음)
 *  - 부모 `/messages` 쓰기가 닫혀 있고, 쓰기는 `$msgId` 로만 내려간다
 *  - K01 필드 검사가 하나도 빠지지 않는다(같은 표에서 나옴)
 *  - 업무 상태 6필드만 작성자와 무관하게 열려 있다
 *  - 손대지 않는 노드는 현행(`docs/rtdb-rules.json`) 그대로다
 *  - 공개 저장소에 이메일 원문·UID 가 없다
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildFinalDocument,
  buildFinalRules,
  buildMessagesNode,
  messageWriteRule,
  FINAL_RULES_PATH,
  BASE_RULES_PATH,
  RETRY_REQUEST_FIELDS,
  WORKER_ONLY_FIELDS,
  IDENTITY_FIELDS,
  AUTHOR_UID_POLICIES,
  LEGACY_POLICIES,
  EDITABLE_STATUSES
} from '../../integration/message-security/rules-final.mjs';
import { MESSAGE_FIELD_SPECS, allowlistExpression } from '../../integration/live-readiness/rules.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const finalPath = path.join(repo, FINAL_RULES_PATH);

const file = JSON.parse(fs.readFileSync(finalPath, 'utf8'));
const rules = file.rules;
const base = JSON.parse(fs.readFileSync(path.join(repo, BASE_RULES_PATH), 'utf8')).rules;
const ALLOW = allowlistExpression();

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('RF-01 규칙안 JSON 은 생성기 결과와 같다', () => {
  const generated = `${JSON.stringify(buildFinalDocument(), null, 2)}\n`;
  assert.equal(fs.readFileSync(finalPath, 'utf8'), generated, '파일이 낡았습니다 — build-rules-final.mjs 실행');
  assert.ok(file._상태.includes('반영하지 않았습니다'));
  assert.equal(file._버전, 'FINAL-K02/1.0.0');
});

test('RF-02 단일 규칙안이다 — 최상위 노드가 전부 있고 중복 파일을 대체한다고 적혀 있다', () => {
  assert.deepEqual(Object.keys(rules), ['.read', '.write', 'messages', 'meta', 'learningHub', 'officeData', 'syncRequests', 'syncState', 'village', 'private']);
  assert.equal(rules['.read'], false);
  assert.equal(rules['.write'], false);
  const superseded = file._대체.join('\n');
  assert.ok(superseded.includes('live-readiness-rules.proposal.json'));
  assert.ok(superseded.includes('village-rules.proposal.json'));
});

test('RF-03 부모 /messages 쓰기를 닫고 $msgId 로만 내린다 (상속 차단)', () => {
  assert.equal(rules.messages['.write'], false, '부모 write 가 열려 있으면 자식 제한이 무효');
  assert.equal(rules.messages['.read'], base.messages['.read'], '읽기는 현행 그대로');
  assert.deepEqual(rules.messages['.indexOn'], base.messages['.indexOn']);
  const write = rules.messages.$msgId['.write'];
  assert.equal(typeof write, 'string');
  assert.ok(write.includes("!data.exists()"), '새 메시지 분기');
  assert.ok(write.includes("newData.child('authorUid').val() === auth.uid"), '작성 UID 결속');
  assert.ok(write.includes("newData.child('senderId').val() === 'boss'"), '브라우저는 대표님만');
  assert.ok(write.includes("data.child('authorUid').val() === auth.uid"), '수정·삭제는 작성자');
  assert.ok(write.includes("data.child('status').val() === 'pending'"), '수정·삭제는 안전한 상태에서만');
  assert.ok(write.startsWith(ALLOW), '허용 3계정 검사가 앞에 있다');
});

test('RF-04 K01 필드 검사가 하나도 빠지지 않는다', () => {
  const msgId = rules.messages.$msgId;
  for (const spec of MESSAGE_FIELD_SPECS) {
    assert.equal(typeof msgId[spec.path]?.['.validate'], 'string', `${spec.path} validate`);
  }
  assert.equal(typeof msgId.mentions.$m['.validate'], 'string');
  assert.equal(typeof msgId.attachments.$i.dataUrl['.validate'], 'string');
  assert.equal('.validate' in msgId, false, '노드 전체 validate 는 두지 않는다(부분 PATCH 호환)');
});

test('RF-05 브라우저 상태 쓰기는 재시도 요청뿐, 실행 상태·배정 필드는 워커 전용', () => {
  const msgId = rules.messages.$msgId;
  assert.ok(msgId.status['.write'].endsWith("newData.val() === 'pending' && data.val() === 'error'"));
  // 삭제는 쓰기와 다른 상태 집합을 쓴다(채티 CLOSE ③)
  const write = msgId['.write'];
  assert.ok(write.includes('newData.exists()'), '쓰기/삭제 분기');
  assert.ok(write.includes("!newData.exists() && (data.child('status').val() === 'error' || (data.child('status').val() === 'pending' && !data.child('assignedTo').exists()))"));
  assert.ok(!write.includes("!newData.exists() && (data.child('status').val() === 'received'"), 'received 는 삭제 불가');
  for (const field of ['retryCount', 'retriedAt', 'errorReason']) {
    assert.ok(msgId[field]['.write'].includes("data.parent().child('status').val() === 'error'"), field);
    assert.ok(msgId[field]['.validate'].includes("data.parent().child('status').val() === 'error'"), `${field} validate`);
  }
  for (const field of WORKER_ONLY_FIELDS) {
    assert.equal(msgId[field]['.write'], undefined, `${field} 브라우저 쓰기 없음`);
    assert.ok(msgId[field]['.validate'].includes('newData.val() === data.val()'), `${field} 값 변경 차단`);
  }
  for (const field of ['text', 'target', 'sender', 'senderId', 'authorUid']) {
    assert.equal(msgId[field]['.write'], undefined, `${field} 는 $msgId 작성자 규칙으로만`);
  }
  assert.deepEqual([...RETRY_REQUEST_FIELDS], ['status', 'retryCount', 'retriedAt', 'errorReason']);
  assert.deepEqual([...WORKER_ONLY_FIELDS], ['assignedTo', 'completedAtISO']);
});

test('RF-06 신원 필드는 만든 뒤 바꿀 수 없다', () => {
  for (const field of IDENTITY_FIELDS) {
    assert.ok(rules.messages.$msgId[field]['.validate'].includes('!data.exists() || newData.val() === data.val()'), field);
  }
  assert.ok(rules.messages.$msgId.authorUid['.validate'].includes('newData.val() === auth.uid'));
  assert.ok(rules.messages.$msgId.senderId['.validate'].includes("newData.val() === 'boss'"));
});

test('RF-07 본문은 처리 전 상태에서만 바뀌고 5,000자 제한이 남아 있다', () => {
  const text = rules.messages.$msgId.text['.validate'];
  assert.ok(text.includes('5000'));
  for (const status of EDITABLE_STATUSES) assert.ok(text.includes(`'${status}'`), status);
  for (const locked of ['working', 'done', 'answered', 'sent']) assert.ok(!text.includes(`=== '${locked}'`), locked);
});

test('RF-08 상태 규칙은 생성(pending|sent) + 재시도(error→pending)만 허용한다', () => {
  const status = rules.messages.$msgId.status['.validate'];
  assert.ok(status.includes("!data.exists() ? (newData.val() === 'pending' || newData.val() === 'sent')"));
  assert.ok(status.includes("newData.val() === data.val() || (data.val() === 'error' && newData.val() === 'pending')"));
  for (const forbidden of ["data.val() === 'pending' && (newData.val() === 'pending' || newData.val() === 'received'", "data.val() === 'working' &&"]) {
    assert.equal(status.includes(forbidden), false, forbidden);
  }
});

test('RF-09 손대지 않는 노드는 현행과 같다', () => {
  assert.deepEqual(rules.meta, base.meta);
  assert.deepEqual(rules.learningHub, base.learningHub);
  assert.deepEqual(rules.syncRequests, base.syncRequests);
});

test('RF-10 officeData·syncState·village·private 는 K01 2차안 그대로다', () => {
  assert.equal(rules.officeData['.write'], false);
  assert.equal(rules.officeData.weeklyScheduleHidden['.write'], ALLOW);
  assert.equal(rules.syncState['.write'], false);
  assert.equal(rules.village['.write'], false);
  assert.equal(rules.village['.read'], ALLOW);
  assert.deepEqual(rules.private, {
    '.read': false,
    '.write': false,
    mandalart: { '.read': false, '.write': false },
    metrics: { '.read': false, '.write': false },
    meta: { '.read': false, '.write': false }
  }, '/private 는 소유자 UID 확정 전까지 fail-closed');
});

test('RF-11 공개 저장소에 이메일 원문·UID 가 없다', () => {
  const text = fs.readFileSync(finalPath, 'utf8');
  assert.equal(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text), false, '이메일 원문 금지');
  assert.equal(/[0-9a-f]{28}/i.test(text.replace(/[0-9a-f]{32}/gi, '')), false, 'UID 로 보이는 28자 hex 금지');
  for (let index = 1; index <= 3; index += 1) assert.ok(text.includes(`<ALLOWED_EMAIL_${index}>`));
});

test('RF-12 정책을 바꾸면 규칙 문자열도 함께 바뀐다', () => {
  const permissive = messageWriteRule({ authorUidPolicy: AUTHOR_UID_POLICIES.OPTIONAL, legacyPolicy: LEGACY_POLICIES.ALLOWLIST });
  assert.ok(permissive.includes("!newData.child('authorUid').exists()"));
  assert.ok(permissive.includes("(data.exists() && !data.child('authorUid').exists())"));
  const frozen = messageWriteRule({ legacyPolicy: LEGACY_POLICIES.READ_ONLY });
  const legacyOn = messageWriteRule({ legacyPolicy: LEGACY_POLICIES.BROWSER_BOSS });
  const branches = rule => (rule.match(/\(data\.exists\(\)/g) ?? []).length;
  assert.equal(branches(frozen), branches(legacyOn) - 1, 'read_only 는 레거시 분기가 하나 적다');
  assert.ok(!frozen.includes("!data.child('authorUid').exists()"));
  assert.equal(messageWriteRule(), frozen, '기본값은 read_only (채티 R1 확정)');
});

test('RF-13 메시지 노드 모양은 문서·테스트가 기대하는 키와 같다', () => {
  const node = buildMessagesNode();
  assert.deepEqual(Object.keys(node), ['.read', '.write', '.indexOn', '$msgId']);
  assert.equal(buildFinalRules().messages.$msgId['.write'], node.$msgId['.write']);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K02 RULES FINAL: ALL ${count} TEST GROUPS PASSED`);
