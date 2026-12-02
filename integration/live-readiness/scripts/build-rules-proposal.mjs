#!/usr/bin/env node
/**
 * FINAL-K01 | RTDB 규칙안(추가 조각) 생성
 *
 *   node integration/live-readiness/scripts/build-rules-proposal.mjs [--check]
 *
 * - `rules/live-readiness-rules.proposal.json` 을 **생성**합니다(파일이 곧 콘솔에 추가할 조각).
 * - `--check` 는 파일이 생성 결과와 같은지만 확인합니다(드리프트 검사, 테스트에서 사용).
 * - 이 스크립트는 Firebase 를 호출하지 않습니다. 규칙 적용은 승인 후 콘솔에서만 합니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildRulesProposal } from '../rules.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const target = path.join(repo, 'integration/live-readiness/rules/live-readiness-rules.proposal.json');
const text = `${JSON.stringify(buildRulesProposal(), null, 2)}\n`;

if (process.argv.includes('--check')) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (current !== text) {
    console.error('RULES PROPOSAL DRIFT — run: node integration/live-readiness/scripts/build-rules-proposal.mjs');
    process.exit(1);
  }
  console.log('RULES PROPOSAL: IN SYNC');
  process.exit(0);
}

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, text);
console.log(`RULES PROPOSAL WROTE ${path.relative(repo, target)} (${Buffer.byteLength(text)} bytes)`);
