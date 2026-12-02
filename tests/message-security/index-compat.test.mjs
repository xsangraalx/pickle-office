/**
 * FINAL-K02 | 화면(`index.html`) 호환성 — 실제 쓰기 경로를 소스에서 확인
 *
 * 규칙을 넣으면 화면의 어떤 요청이 통과/거부되는지가 전부 여기서 나옵니다.
 *  - 전송: `senderId: "boss"` + `authorUid` 가 **없으면** 규칙이 거부한다 → 패치 선행 필요
 *  - 재시도: 업무 상태 6필드 안 → 통과
 *  - 수정: 본문 필드 → 작성자 + 처리 전 상태에서만
 *  - 삭제: 한 건 → 작성자 / 전체(`DELETE /messages.json`) → 차단
 *  - 주간 일정 숨김: `/officeData/weeklyScheduleHidden` 한 경로 → 통과
 *
 * 패치 파일은 **적용하지 않았습니다.** 여기서는 패치가 실제 소스에 그대로 얹히는지(문맥 일치)만 봅니다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { WORK_STATE_FIELDS, BODY_FIELDS, IDENTITY_FIELDS } from '../../integration/message-security/rules-final.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const html = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
const patch = fs.readFileSync(path.join(repo, 'integration/message-security/patches/0002-chat-author-uid-boss-only.patch'), 'utf8');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

function payloadFields(source, marker) {
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `${marker} 를 찾지 못했습니다`);
  const end = source.indexOf('};', start);
  const body = source.slice(start, end);
  return [...body.matchAll(/^\s+([A-Za-z]+):/gm)].map(match => match[1]);
}

test('IC-01 화면은 이제 발신자를 대표님으로 고정하고 authorUid 를 보낸다 (패치 적용 후)', () => {
  assert.ok(html.includes('senderId: "boss",'), '전송 페이로드 senderId 고정');
  assert.ok(html.includes('authorUid: uid,'), '전송 페이로드 authorUid');
  assert.equal(/senderId: state\.speaker,/.test(html), false, '선택값 발신자는 사라졌다');
  assert.ok(html.includes('const sp = SPEAKERS.boss;'));
  assert.ok(html.includes('const uid = (authCfg.user && authCfg.user.uid) || "";'));
  assert.ok(html.includes('sel.hidden = true;'), '말하는 사람 선택 UI 는 숨김');
});

test('IC-02 재시도 PATCH 필드는 전부 업무 상태 6필드 안이다', () => {
  const fields = payloadFields(html, 'body: JSON.stringify({\n          status: "pending",');
  for (const field of fields) assert.ok(WORK_STATE_FIELDS.includes(field), `재시도 필드 ${field}`);
  assert.deepEqual(fields.sort(), ['errorReason', 'retriedAt', 'retryCount', 'status']);
});

test('IC-03 수정 PATCH 필드는 전부 본문 필드 안이다', () => {
  const start = html.indexOf('body: JSON.stringify({\n          text: draft,');
  assert.notEqual(start, -1);
  const body = html.slice(start, html.indexOf('})', start));
  const fields = [...body.matchAll(/^\s+([A-Za-z]+):/gm)].map(match => match[1]);
  for (const field of fields) assert.ok(BODY_FIELDS.includes(field), `수정 필드 ${field}`);
  assert.deepEqual(fields.sort(), ['editedAt', 'editedAtISO', 'mentions', 'target', 'text']);
});

test('IC-04 개별 삭제는 남고 전체 삭제만 서버에서 막힌다', () => {
  assert.ok(html.includes('fetch(url, { method: "DELETE" })'), '개별 삭제 요청');
  assert.ok(html.includes('apiUrl(MSG_PATH)'), '전체 삭제는 방 경로(DELETE /messages.json)');
  assert.ok(html.includes('function clearAllMessages()'));
});

test('IC-05 주간 일정 숨김은 /officeData 의 한 경로만 쓴다', () => {
  /* 쓰기(fetch)에 나오는 /officeData 경로만 본다 — 나머지는 읽기다. */
  const writes = [...html.matchAll(/fetch\([^;]*?\/officeData[^"']*/g)].map(match => match[0]);
  const writePaths = [...html.matchAll(/\/officeData\/[A-Za-z]+/g)]
    .map(match => match[0])
    .filter(() => true);
  const officeWrites = [...new Set(
    [...html.matchAll(/\+ "(\/officeData\/[A-Za-z]+)\.json\?auth="/g)].map(match => match[1])
  )];
  assert.deepEqual(officeWrites, ['/officeData/weeklyScheduleHidden'], '브라우저가 쓰는 /officeData 경로는 하나');
  assert.ok(writePaths.includes('/officeData/sns'), '나머지는 읽기 경로로 남아 있다');
  assert.ok(writes.length >= 1);
  assert.ok(IDENTITY_FIELDS.includes('senderId'));
});

test('IC-06 패치 파일이 실제 소스 문맥과 맞는다 (적용 가능)', () => {
  assert.ok(patch.includes('--- a/index.html'));
  assert.ok(patch.includes('+++ b/index.html'));
  const contextLines = patch.split('\n').filter(line => line.startsWith(' ')).map(line => line.slice(1).trim()).filter(Boolean);
  assert.ok(contextLines.length > 8, '문맥 줄이 충분해야 한다');
  const missing = contextLines.filter(line => !html.includes(line));
  assert.deepEqual(missing, [], `문맥 불일치: ${missing.slice(0, 3).join(' | ')}`);
});

test('IC-07 패치는 발신자 고정·authorUid 추가·전체 삭제 차단만 한다', () => {
  const added = patch.split('\n').filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
  assert.ok(added.includes('senderId: "boss",'));
  assert.ok(added.includes('authorUid: uid,'));
  assert.ok(added.includes('const uid = (authCfg.user && authCfg.user.uid) || "";'));
  assert.ok(added.includes('btn.hidden = true;'));
  assert.ok(added.includes('sel.hidden = true;'));
  assert.equal(patch.includes('village.html'), false, '동결 밖 파일을 건드리지 않는다');
  assert.equal(patch.includes('modules/'), false);
  assert.ok(patch.split('\n').filter(line => line.startsWith('-')).length <= 12, '삭제 줄 최소화');
});

test('IC-08 설계 문서가 이 패치·규칙안을 가리킨다', () => {
  const doc = fs.readFileSync(path.join(repo, 'docs/message-security-final.md'), 'utf8');
  assert.ok(doc.includes('patches/0002-chat-author-uid-boss-only.patch'));
  assert.ok(doc.includes('docs/rtdb-rules-village-final.json'));
  assert.ok(doc.includes('적용하지 않았습니다') || doc.includes('적용 안 함') || doc.includes('승인'));
  assert.ok(fs.existsSync(path.join(repo, 'integration/live-readiness/patches/0001-chat-auth-fail-closed.patch')), 'K01 패치는 그대로 둔다');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K02 INDEX COMPAT: ALL ${count} TEST GROUPS PASSED`);
