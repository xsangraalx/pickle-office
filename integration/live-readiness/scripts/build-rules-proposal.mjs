#!/usr/bin/env node
/**
 * FINAL-K01 · FINAL-K02 | RTDB 규칙안(추가·교체 조각) 생성
 *
 *   node integration/live-readiness/scripts/build-rules-proposal.mjs [--check]
 *   node integration/live-readiness/scripts/build-rules-proposal.mjs --write-scope [--check]
 *
 * - `--write-scope` 없이: `rules/live-readiness-rules.proposal.json` (FINAL-K01 추가 조각)
 * - `--write-scope`: `rules/messages-write-scope.proposal.json` (FINAL-K02 — 부모 `.write` 제거·작성자 기준)
 * - `--check` 는 파일이 생성 결과와 같은지만 확인합니다(드리프트 검사, 테스트에서 사용).
 * - 이 스크립트는 Firebase 를 호출하지 않습니다. 규칙 적용은 승인 후 콘솔에서만 합니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildRulesProposal, buildMessagesWriteScopeProposal } from '../rules.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const writeScope = process.argv.includes('--write-scope');
const check = process.argv.includes('--check');

const target = path.join(
  repo,
  writeScope
    ? 'integration/live-readiness/rules/messages-write-scope.proposal.json'
    : 'integration/live-readiness/rules/live-readiness-rules.proposal.json'
);
const text = `${JSON.stringify(writeScope ? buildMessagesWriteScopeProposal() : buildRulesProposal(), null, 2)}\n`;
const label = writeScope ? 'MESSAGES WRITE SCOPE PROPOSAL (FINAL-K02)' : 'RULES PROPOSAL (FINAL-K01)';

if (check) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (current !== text) {
    console.error(`${label} DRIFT — run: node integration/live-readiness/scripts/build-rules-proposal.mjs${writeScope ? ' --write-scope' : ''}`);
    process.exit(1);
  }
  console.log(`${label}: IN SYNC`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, text);
console.log(`${label} WROTE ${path.relative(repo, target)} (${Buffer.byteLength(text)} bytes)`);
