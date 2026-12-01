/**
 * Apps Script(`.gs`) 문법 검사 — Node 는 `.gs` 확장자를 모르므로 임시 `.js` 로 복사해 검사합니다.
 * 실행 환경(Apps Script 전역)은 없으므로 **문법만** 확인합니다. 배포·실행 검증이 아닙니다.
 *
 *   node integration/scripts/check-gs.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const source = path.join(repo, 'integration/auth/appsscript/Code.gs');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pickle-gs-'));
const target = path.join(tmpDir, 'Code.js');

let code = 0;
try {
  fs.copyFileSync(source, target);
  execFileSync(process.execPath, ['--check', target], { stdio: 'pipe' });
  console.log('GS-SYNTAX OK: Code.gs 문법 검사 통과(배포·실행 검증 아님)');
} catch (error) {
  code = 1;
  console.error('GS-SYNTAX FAILED:', error.stderr?.toString?.() || error.message);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

process.exit(code);
