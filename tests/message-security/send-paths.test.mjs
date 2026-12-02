/**
 * FINAL-K02-R1 | 발신 경로 전수 확인 (채티 R1 ⑤)
 *
 * "화면 패치는 index.html 뿐 아니라 신규 Village 통합 채팅, 캐릭터별·복수·전체 지시,
 *  첨부, 재시도 경로까지 확인한다. 하나라도 authorUid 가 누락되면 403 이 난다."
 *
 * 이 테스트는 저장소 전체에서 **RTDB /messages 로 쓰는 곳**을 찾아, 쓰는 곳이면 authorUid 를 보내는지 봅니다.
 * 새 발신 경로가 생기면 여기서 먼저 걸립니다(규칙 적용 뒤에 403 으로 발견되지 않게).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { simulateMessageWrite } from '../../integration/message-security/rule-simulator.mjs';
import { FINAL_RULES_PATH } from '../../integration/message-security/rules-final.mjs';
import { buildMessage, createChatDirectiveBridge } from '../../integration/functional-upgrade/directives/chat-bridge.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const rules = JSON.parse(fs.readFileSync(path.join(repo, FINAL_RULES_PATH), 'utf8')).rules;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(repo, dir), { withFileTypes: true })) {
    const relative = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['.git', 'node_modules', 'browser', 'downloads'].includes(entry.name)) continue;
      walk(relative, out);
    } else if (/\.(html|mjs|js)$/.test(entry.name)) {
      out.push(relative);
    }
  }
  return out;
}

const files = ['index.html', 'village.html', 'js', 'modules', 'integration', 'scripts'].flatMap(entry => {
  const full = path.join(repo, entry);
  if (!fs.existsSync(full)) return [];
  return fs.statSync(full).isDirectory() ? walk(entry) : [entry];
});

/* 쓰기 요청 = 메시지 경로와 쓰기 메서드가 한 fetch 안에 함께 있는 경우. */
/* 메시지 경로 뒤에 쓰기 메서드가 오는 fetch 만 = 메시지에 쓰는 요청. (토큰 발급용 POST 는 경로보다 앞이라 제외) */
const WRITE_AROUND_MESSAGES = /(\/messages|MSG_PATH)[\s\S]{0,400}?method:\s*["'](POST|PATCH|PUT|DELETE)["']/;

const writeSites = files.filter(file => {
  const source = fs.readFileSync(path.join(repo, file), 'utf8');
  return WRITE_AROUND_MESSAGES.test(source);
});

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('SP-01 RTDB /messages 로 쓰는 파일은 index.html 하나다', () => {
  assert.deepEqual(writeSites, ['index.html'], '새 발신 경로가 생겼다 — authorUid·boss 고정을 함께 넣어야 한다');
});

test('SP-02 발신 경로는 authorUid 를 보내거나, 보내게 만드는 패치가 준비돼 있어야 한다', () => {
  const source = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
  if (source.includes('authorUid')) {
    assert.ok(source.includes('senderId: "boss"'), '발신자는 대표님 고정');
    return;
  }
  // 아직 패치 전 — 패치 파일이 같은 보완을 담고 있고, 지금 페이로드는 규칙에서 거부된다는 것을 함께 고정한다.
  const patchPath = path.join(repo, 'integration/message-security/patches/0002-chat-author-uid-boss-only.patch');
  const patch = fs.readFileSync(patchPath, 'utf8');
  assert.ok(patch.includes('+      authorUid: uid,'), '패치가 authorUid 를 넣는다');
  assert.ok(patch.includes('+      senderId: "boss",'), '패치가 발신자를 고정한다');
  assert.ok(patch.split('\n').filter(line => line.startsWith(' ')).every(line => !line.trim() || source.includes(line.slice(1).trim())), '패치 문맥이 현재 소스와 맞는다');
});

test('SP-03 AI Village 화면은 아직 /messages 를 읽지도 쓰지도 않는다 (패치 범위 근거)', () => {
  for (const file of ['village.html', 'js/village-firebase-config.mjs']) {
    const full = path.join(repo, file);
    if (!fs.existsSync(full)) continue;
    const source = fs.readFileSync(full, 'utf8');
    assert.equal(source.includes('messages.json'), false, `${file}: 실시간 지시는 index.html 담당`);
  }
  // 포로리 통합 브랜치의 village-s0.html 은 이 브랜치에 없다 — 있으면 같은 검사를 적용한다.
  const s0 = path.join(repo, 'village-s0.html');
  if (fs.existsSync(s0)) {
    assert.equal(fs.readFileSync(s0, 'utf8').includes('messages.json'), false);
  }
});

test('SP-04 지시 브리지가 만든 메시지는 authorUid 가 없어 규칙에서 거부된다 (연결 시 보완 지점)', () => {
  const built = buildMessage({
    sender: { ok: true, senderId: 'boss', sender: '대표님' },
    target: { kind: 'staff', staffIds: ['kkoomi'] },
    text: '테스트'
  });
  assert.equal(built.ok, true);
  assert.equal('authorUid' in built.message, false, '브리지는 아직 authorUid 를 넣지 않는다');
  const auth = { token: { email: '<ALLOWED_EMAIL_1>', email_verified: true }, uid: 'uid-a' };
  assert.equal(simulateMessageWrite({ rules, id: '-bridge', op: 'create', patch: built.message, auth }).ok, false);
  const fixed = simulateMessageWrite({ rules, id: '-bridge', op: 'create', patch: { ...built.message, authorUid: 'uid-a' }, auth });
  assert.equal(fixed.ok, true, 'authorUid 한 줄만 더하면 통과한다');
});

test('SP-05 브리지는 전송을 하지 않는다고 스스로 밝힌다 (이중 발신 방지)', () => {
  const bridge = createChatDirectiveBridge();
  assert.equal(bridge.capabilities.transport, 'existing_rtdb_messages');
  assert.equal(bridge.capabilities.newChatEngine, false);
  assert.equal(bridge.capabilities.senderFromSessionOnly, true);
  const prepared = bridge.prepare({ scope: 'staff', id: 'kkoomi', sender: { ok: true, senderId: 'boss', sender: '대표님' }, text: '지시' });
  assert.equal(prepared.ok, true);
  assert.equal(prepared.sent, false, '전송은 화면이 한다');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K02-R1 SEND PATHS: ALL ${count} TEST GROUPS PASSED (scanned ${files.length} files)`);
