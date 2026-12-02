/**
 * FINAL-K01 | 규칙안 정합성
 *  - 생성기와 JSON 파일이 같다(드리프트 없음)
 *  - 기존 `.read`/`.write` 표현식은 콘솔 값과 같다(약화 없음)
 *  - `/messages` 는 필드별 `.validate` 만 추가(노드 전체 validate 없음 → 삭제 호환)
 *  - `/officeData`·`/syncState` 브라우저 쓰기 차단, 예외는 `weeklyScheduleHidden` 하나
 *  - `/village` 읽기 전용, `/private` 소유자 1명
 *  - 공개 저장소에 이메일 원문이 없다
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildRulesProposal,
  buildMessagesFragment,
  buildVillageFragment,
  buildPrivateFragment,
  buildOfficeDataFragment,
  buildSyncStateFragment,
  MESSAGE_FIELD_SPECS,
  DEFAULT_ALLOWED_EMAILS
} from '../../integration/live-readiness/rules.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const proposalPath = path.join(repo, 'integration/live-readiness/rules/live-readiness-rules.proposal.json');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const current = JSON.parse(fs.readFileSync(path.join(repo, 'docs/rtdb-rules.json'), 'utf8')).rules;
const proposal = JSON.parse(fs.readFileSync(proposalPath, 'utf8'));

test('R-01 규칙안 JSON 은 생성기 결과와 같다', () => {
  const generated = `${JSON.stringify(buildRulesProposal(), null, 2)}\n`;
  assert.equal(fs.readFileSync(proposalPath, 'utf8'), generated, '파일이 낡았습니다 — build-rules-proposal.mjs 실행');
  assert.equal(proposal._상태.includes('반영하지 않았습니다'), true);
});

test('R-02 /messages 읽기·쓰기 권한은 현행과 같은 문자열이다', () => {
  assert.equal(proposal.rules.messages['.read'], current.messages['.read']);
  assert.equal(proposal.rules.messages['.write'], current.messages['.write']);
  assert.deepEqual(proposal.rules.messages['.indexOn'], current.messages['.indexOn']);
  assert.equal(proposal.rules.messages['.write'], buildMessagesFragment()['.write']);
});

test('R-03 /messages 는 필드별 validate 만 추가한다(삭제·PATCH 호환)', () => {
  const msg = proposal.rules.messages;
  assert.equal('$msgId' in msg, true);
  assert.equal('.validate' in msg.$msgId, false, '노드 전체 validate 는 두지 않는다');
  assert.equal('$other' in msg.$msgId, false, '모르는 필드 차단 규칙 없음');
  for (const spec of MESSAGE_FIELD_SPECS) {
    assert.equal(typeof msg.$msgId[spec.path]?.['.validate'], 'string', `${spec.path} validate`);
    assert.ok(!msg.$msgId[spec.path]['.validate'].includes('false'), `${spec.path} 에 validate:false 없음`);
  }
  assert.equal(typeof msg.$msgId.mentions.$m['.validate'], 'string');
  assert.equal(typeof msg.$msgId.attachments.$i.dataUrl['.validate'], 'string');
  // 본문 5,000자·상태 어휘·이름/ID 짝이 실제 문자열에 들어 있다
  assert.match(msg.$msgId.text['.validate'], /5000/);
  assert.match(msg.$msgId.status['.validate'], /pending\|received\|working/);
  assert.match(msg.$msgId.sender['.validate'], /대표님.*boss/);
});

test('R-04 officeData·syncState 는 브라우저 쓰기를 닫고 화면이 쓰는 한 경로만 연다', () => {
  assert.equal(proposal.rules.officeData['.read'], current.officeData['.read']);
  assert.equal(proposal.rules.officeData['.write'], false, '현행 true → 변경 false');
  assert.equal(proposal.rules.officeData.weeklyScheduleHidden['.write'], current.officeData['.read']);
  assert.equal(proposal.rules.syncState['.read'], current.syncState['.read']);
  assert.equal(proposal.rules.syncState['.write'], false);
  assert.equal(buildOfficeDataFragment()['.write'], false);
  assert.equal(buildSyncStateFragment()['.write'], false);
});

test('R-05 village 는 허용 3계정 읽기 전용, private 는 소유자 1명이다', () => {
  assert.equal(proposal.rules.village['.write'], false);
  assert.equal(proposal.rules.village['.read'], current.messages['.read']);
  assert.equal(proposal.rules.village.design['.write'], false);
  assert.equal(proposal.rules.private['.write'], false);
  assert.match(proposal.rules.private['.read'], /auth\.uid === '<OWNER_UID>'/);
  assert.equal(proposal.rules.private.mandalart['.write'], false);
  assert.deepEqual(buildVillageFragment()['.read'], current.messages['.read']);
  assert.equal(buildPrivateFragment()['.write'], false);
});

test('R-06 손대지 않는 노드는 규칙안에 넣지 않는다(덮어쓰기 방지)', () => {
  for (const untouched of ['meta', 'learningHub', 'syncRequests']) {
    assert.equal(untouched in proposal.rules, false, `${untouched} 는 현행 유지`);
  }
  assert.deepEqual(Object.keys(proposal.rules).sort(), ['messages', 'officeData', 'private', 'syncState', 'village']);
});

test('R-07 공개 저장소에 이메일 원문이 없다', () => {
  const text = fs.readFileSync(proposalPath, 'utf8');
  assert.equal(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text), false, '이메일 원문 금지');
  for (const placeholder of DEFAULT_ALLOWED_EMAILS) assert.ok(text.includes(placeholder));
  assert.ok(text.includes('<OWNER_UID>'));
});

test('R-08 허용 계정 수를 바꾸면 표현식도 함께 바뀐다(2·3·4계정)', () => {
  const two = buildRulesProposal({ emails: ['<A1>', '<A2>'] });
  assert.ok(!two.rules.messages['.read'].includes('<A3>'));
  assert.ok(two.rules.messages['.read'].includes('<A2>'));
  const four = buildRulesProposal({ emails: ['<A1>', '<A2>', '<A3>', '<A4>'] });
  assert.ok(four.rules.messages['.write'].includes('<A4>'), '허용 계정 추가 시 자리만 늘리면 된다');
  assert.ok(four.rules.messages.$msgId.senderId['.validate'].includes('<A4>'), 'boss 발신도 같은 목록');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K01 RULES: ALL ${count} TEST GROUPS PASSED`);
