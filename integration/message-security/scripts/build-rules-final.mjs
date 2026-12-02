#!/usr/bin/env node
/**
 * FINAL-K02 | 단일 규칙안 생성기
 *
 *   node integration/message-security/scripts/build-rules-final.mjs            # docs/rtdb-rules-village-final.json 갱신
 *   node integration/message-security/scripts/build-rules-final.mjs --check    # 파일이 낡았으면 exit 1
 *   node integration/message-security/scripts/build-rules-final.mjs --legacy=read_only --author-uid=optional
 *
 * 값은 자리표시자입니다. 실제 이메일·UID 는 콘솔에서만 넣습니다(저장소 금지).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildFinalDocument,
  FINAL_RULES_PATH,
  AUTHOR_UID_POLICIES,
  LEGACY_POLICIES
} from '../rules-final.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const target = path.join(repo, FINAL_RULES_PATH);

const args = process.argv.slice(2);
const flag = name => args.find(arg => arg.startsWith(`--${name}=`))?.split('=')[1];

const legacyPolicy = flag('legacy') ?? LEGACY_POLICIES.BROWSER_BOSS;
const authorUidPolicy = flag('author-uid') ?? AUTHOR_UID_POLICIES.REQUIRED;
if (!Object.values(LEGACY_POLICIES).includes(legacyPolicy)) {
  console.error(`unknown --legacy=${legacyPolicy} (${Object.values(LEGACY_POLICIES).join('|')})`);
  process.exit(2);
}
if (!Object.values(AUTHOR_UID_POLICIES).includes(authorUidPolicy)) {
  console.error(`unknown --author-uid=${authorUidPolicy} (${Object.values(AUTHOR_UID_POLICIES).join('|')})`);
  process.exit(2);
}

const document = buildFinalDocument({ legacyPolicy, authorUidPolicy });
const text = `${JSON.stringify(document, null, 2)}\n`;

if (args.includes('--check')) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (current !== text) {
    console.error(`${FINAL_RULES_PATH} 이 생성기와 다릅니다 — 스크립트를 다시 실행하세요.`);
    process.exit(1);
  }
  console.log(`${FINAL_RULES_PATH}: OK (생성기와 일치)`);
  process.exit(0);
}

fs.writeFileSync(target, text, 'utf8');
console.log(`${FINAL_RULES_PATH}: ${text.length} bytes · legacy=${legacyPolicy} · authorUid=${authorUidPolicy}`);
