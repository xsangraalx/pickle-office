#!/usr/bin/env node
/**
 * FINAL-G02-R1 | A5 배포 사전 점검 (배포하지 않음)
 *
 * 이 스크립트는 **아무것도 배포하지 않습니다.** 네트워크 호출도 하지 않습니다.
 * 승인 전에 "배포하면 무엇이 바뀌고, 무엇이 준비돼 있고, 무엇이 빠졌는지"만 확인합니다.
 *
 *   node integration/real-data/deploy/preflight.mjs
 *   node integration/real-data/deploy/preflight.mjs --json
 *
 * 종료 코드
 *   0  구조 점검 통과(배포 가능한 상태. 배포는 승인 뒤 별도로)
 *   1  점검 실패(배포하면 안 되는 상태)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contractSchema } from '../../../contracts/shared-contract.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');

const APPSScript_DIR = path.join(repo, 'integration/auth/appsscript');
const RULES_DRAFT = path.join(here, 'rtdb-private.rules.draft.json');
const RULES_PROPOSAL = path.join(repo, 'integration/auth/rules.proposal.json');

const WRITE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.currentonly',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file'
];
const FORBIDDEN_CALLS = ['setValue', 'setValues', 'appendRow', 'deleteRow', 'clearContent', 'insertRow', 'Logger.log'];

const checks = [];
const add = (id, ok, detail = null) => checks.push({ id, ok, detail });

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/* 1. Apps Script 매니페스트 */
const manifest = readJson(path.join(APPSScript_DIR, 'appsscript.json'));
add('APPS_SCRIPT_MANIFEST_PARSES', Boolean(manifest));
if (manifest) {
  const scopes = Array.isArray(manifest.oauthScopes) ? manifest.oauthScopes : [];
  add('APPS_SCRIPT_SCOPES_READ_ONLY', scopes.length > 0 && scopes.every(scope => !WRITE_SCOPES.includes(scope)), { scopes });
  add('APPS_SCRIPT_RUNS_AS_DEPLOYER', manifest.webapp?.executeAs === 'USER_DEPLOYING', { executeAs: manifest.webapp?.executeAs ?? null });
  add('APPS_SCRIPT_ACCESS_DECLARED', Boolean(manifest.webapp?.access), { access: manifest.webapp?.access ?? null });
  add('APPS_SCRIPT_RUNTIME_V8', manifest.runtimeVersion === 'V8');
}

/* 2. Code.gs — 읽기 전용·인증·로그 금지 */
let code = '';
try {
  code = fs.readFileSync(path.join(APPSScript_DIR, 'Code.gs'), 'utf8');
} catch {
  code = '';
}
add('CODE_GS_PRESENT', code.includes('function doGet'));
add('CODE_GS_TOKEN_VERIFIED', code.includes('verifyIdToken') && code.includes('tokeninfo'));
add('CODE_GS_ALLOWLIST_CHECKED', code.includes('isAllowed') && code.includes('ALLOWED_EMAIL_SHA256'));
add('CODE_GS_FAIL_CLOSED', /if \(list\.length === 0\) return false/.test(code));
const forbidden = FORBIDDEN_CALLS.filter(name => {
  const pattern = new RegExp(`${name.replace('.', '\\.')}\\s*\\(`);
  // 주석 안의 언급은 호출이 아닙니다.
  return code
    .split('\n')
    .filter(line => !line.trim().startsWith('*') && !line.trim().startsWith('//'))
    .some(line => pattern.test(line));
});
add('CODE_GS_NO_WRITE_OR_LOG', forbidden.length === 0, { forbidden });

/* 3. /private 규칙 초안 */
const draft = readJson(RULES_DRAFT);
add('RTDB_DRAFT_PARSES', Boolean(draft?.private));
if (draft?.private) {
  add('RTDB_PRIVATE_READ_REQUIRES_UID', typeof draft.private['.read'] === 'string' && draft.private['.read'].includes('auth.uid'));
  add('RTDB_PRIVATE_WRITE_DENIED', draft.private['.write'] === false);
  const children = ['mandalart', 'metrics', 'meta'].filter(key => draft.private[key]);
  add('RTDB_PRIVATE_CHILD_PATHS', children.length === 3, { children });
  add('RTDB_PRIVATE_OWNER_PLACEHOLDER_KEPT', typeof draft.private['.read'] === 'string' && draft.private['.read'].includes('<OWNER_UID>'));
}

/* 4. 계약 상태와 일치 */
const contract = contractSchema();
add('CONTRACT_PRIVATE_TRANSPORT_PENDING', contract.privateTransport === 'pending', { privateTransport: contract.privateTransport });
add('CONTRACT_PRIVATE_AUTH_NOT_DEPLOYED', contract.privateAuth?.status === 'designed_not_deployed', { status: contract.privateAuth?.status ?? null });
add('CONTRACT_UI_HIDING_IS_NOT_AUTH', contract.privateAuth?.uiHidingIsNotAuth === true);

/* 5. 기존 운영 규칙 제안 파일과의 관계 */
const proposal = readJson(RULES_PROPOSAL);
add('RULES_PROPOSAL_CONSISTENT', Boolean(proposal?.private) && JSON.stringify(proposal.private) === JSON.stringify(draft?.private), {
  sameAsProposal: Boolean(proposal?.private) && JSON.stringify(proposal.private) === JSON.stringify(draft?.private)
});

const failed = checks.filter(check => !check.ok);
const report = {
  task: 'FINAL-G02-R1',
  step: 'A5',
  mode: 'preflight_only_no_deploy',
  deployable: failed.length === 0,
  checks,
  notices: [
    '이 점검은 배포하지 않습니다. 실제 배포는 사용자 승인(A5-1) 뒤에 합니다.',
    'Apps Script 배포 시 Script properties(SHEET_ID·FIREBASE_PROJECT_ID·ALLOWED_EMAIL_SHA256)는 콘솔에서만 넣습니다.',
    'RTDB 규칙은 전체 교체가 아니라 private 노드 추가입니다. 적용 전 현재 JSON을 백업하세요.',
    '무료 한도 안에서 동작합니다(Apps Script 무료 할당, RTDB 무료 플랜).'
  ]
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const check of checks) {
    console.log(`${check.ok ? 'PASS' : 'FAIL'}  ${check.id}${check.detail ? `  ${JSON.stringify(check.detail)}` : ''}`);
  }
  console.log(`\nA5 PREFLIGHT: ${failed.length === 0 ? 'READY (배포는 승인 후)' : `${failed.length} FAILED`}`);
  for (const notice of report.notices) console.log(`- ${notice}`);
}

process.exit(failed.length === 0 ? 0 : 1);
