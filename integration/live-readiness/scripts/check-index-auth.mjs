#!/usr/bin/env node
/**
 * FINAL-K01 | 기존 Google 로그인·#chat 잠금 구조 정적 검사 (수정 없음)
 *
 *   node integration/live-readiness/scripts/check-index-auth.mjs
 *
 * 확인하는 것
 *  1) `index.html` 의 `ALLOWED_EMAIL_SHA256` 3개가 `integration/access-control/config.mjs` 와 **같은가**
 *  2) 로그아웃·만료(잠금) 시 대화 상태를 지우고(state.messages=[]) 폴링을 멈추고(stopPoll) 본문을 숨기는가
 *  3) 로그인 전에는 API URL 을 만들지 않는가(`signed-out` 거부)
 *  4) 화면이 쓰는 RTDB 경로 목록(최소 권한 산정 근거)
 *  + 발견 사항(차단 아님): fail-open 해시 검사, 말하는 사람 선택 UI 잔존
 *
 * 이 스크립트는 파일을 읽기만 합니다. 코드를 고치지 않습니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ALLOWED_EMAIL_SHA256_PREFIX } from '../../access-control/config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const index = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');

const results = [];
const findings = [];
const check = (name, ok, detail = '') => results.push({ name, ok, detail });

// 1) 허용 계정 해시 3개
const hashBlock = index.match(/const ALLOWED_EMAIL_SHA256 = \[([\s\S]*?)\];/);
const hashes = hashBlock ? [...hashBlock[1].matchAll(/"([0-9a-f]{32})"/g)].map(match => match[1]) : [];
check('허용 계정 해시 3개', hashes.length === 3, `${hashes.length}개`);
check('config.mjs 와 같은 목록', JSON.stringify(hashes) === JSON.stringify([...ALLOWED_EMAIL_SHA256_PREFIX]), hashes.join(','));

// 2) 잠금 시 비공개 상태 제거
const lockBlock = index.match(/if \(locked\) \{([\s\S]*?)\n    \}/);
const lockBody = lockBlock ? lockBlock[1] : '';
check('잠금 시 state.messages 비움', /state\.messages\s*=\s*\[\]/.test(lockBody));
check('잠금 시 폴링 중단', /stopPoll\(\)/.test(lockBody));
check('잠금 시 본문 숨김', /body\.hidden\s*=\s*locked/.test(index));
check('잠금 시 실시간 표시 해제', /setLive\("locked"\)/.test(lockBody));

// 3) 로그인 전 API 거부
check('로그인 전 API URL 거부', /if \(!authCfg\.user \|\| !authCfg\.user\.raw\) return Promise\.reject\(new Error\("signed-out"\)\)/.test(index));

// 4) 화면이 쓰는 RTDB 경로 — 경로 줄 뒤 4줄 안에 쓰기 method 가 있는 경우만
const lines = index.split('\n');
const writes = [];
for (let i = 0; i < lines.length; i += 1) {
  const match = lines[i].match(/\/officeData\/[A-Za-z]+/);
  if (!match) continue;
  const window = lines.slice(i, i + 5).join('\n');
  if (/method:\s*"(PATCH|POST|PUT|DELETE)"/.test(window)) writes.push(match[0]);
}
const uniqueWrites = [...new Set(writes)].sort();
check('화면이 /officeData 에 쓰는 경로 1개(weeklyScheduleHidden)', uniqueWrites.length === 1 && uniqueWrites[0] === '/officeData/weeklyScheduleHidden', uniqueWrites.join(', '));
check('동기화 요청 POST 경로', index.includes('/syncRequests.json'));
check('동기화 상태 읽기 경로', index.includes('/syncState.json'));

// 발견 사항
if (/\.catch\(\(\) => true\)/.test(index)) {
  findings.push('화면 허용 계정 검사가 SHA-256 실패 시 통과로 기울는 fail-open 입니다(최종 차단은 서버 규칙). 패치: patches/0001-chat-auth-fail-closed.patch');
}
if (/const SPEAKERS = \{/.test(index) && /id="chat-speaker"|querySelector\("#chat-speaker"\)|말하는 사람/.test(index)) {
  findings.push('운영 화면에 `말하는 사람` 선택 UI 가 남아 있습니다 — 허용 계정이면 대표님으로 보낼 수 있습니다. 서버 .validate 가 이름·ID 짝과 허용 3계정을 검사합니다.');
}
if (!/status:\s*"sent"/.test(index)) {
  findings.push('화면 코드에는 답장 생성 경로가 없습니다(답장은 피클의 rtdb.py 가 담당) — 규칙 검사는 워커에 적용되지 않습니다.');
}

let failed = 0;
for (const item of results) {
  if (!item.ok) failed += 1;
  console.log(`${item.ok ? 'PASS' : 'FAIL'} ${item.name}${item.detail ? ` — ${item.detail}` : ''}`);
}
for (const finding of findings) console.log(`WARN ${finding}`);
console.log(failed === 0 ? `INDEX AUTH: OK (${results.length} checks, ${findings.length} findings)` : `INDEX AUTH: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
