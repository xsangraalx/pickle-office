/**
 * 포로리 적용 패치 검증 — 실제로 적용해서 결과가 바뀌는지 확인합니다.
 *
 *   node integration/scripts/verify-patch.mjs
 *
 * 하는 일
 *  1) 저장소를 임시 폴더로 복사합니다(.git 제외).
 *  2) `integration/patches/0001-office-mapping-flag.patch` 를 `git apply --check` 로 검사합니다.
 *  3) 실제로 적용한 뒤 Office 3D 뷰의 `flags.buildingMappingStatus` 가 confirmed 로 바뀌는지 봅니다.
 *  4) 확인 후 임시 폴더를 지웁니다. 저장소 파일은 건드리지 않습니다.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const patch = path.join(repo, 'integration/patches/0001-office-mapping-flag.patch');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pickle-patch-'));
const target = path.join(tmp, 'tree');
fs.cpSync(repo, target, {
  recursive: true,
  filter: source => {
    const rel = path.relative(repo, source);
    if (rel === '') return true;
    return !rel.startsWith('.git') && !rel.startsWith('tmp') && !rel.startsWith('private-data') && !rel.endsWith('.zip');
  }
});

function git(args) {
  return execFileSync('git', args, { cwd: target, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

let code = 0;
try {
  /* 이미 적용된 트리(포로리 통합 브랜치)에서는 그 상태를 확인하고 끝낸다. */
  const live = fs.readFileSync(path.join(repo, 'modules/office/village-view.mjs'), 'utf8');
  if (live.includes('buildingMappingStatus: BUILDING_MAPPING_STATUS')) {
    console.log('PATCH-ALREADY-APPLIED OK: 이 트리는 패치 0001이 적용된 상태입니다(계약 값을 읽음).');
    process.exit(0);
  }
  git(['apply', '--check', patch]);
  console.log('PATCH-CHECK OK: 패치가 현재 Office 소스에 그대로 적용됩니다.');

  git(['apply', patch]);
  console.log('PATCH-APPLIED OK: 패치를 적용했습니다.');

  const before = fs.readFileSync(path.join(target, 'modules/office/village-view.mjs'), 'utf8');
  if (!before.includes('buildingMappingStatus: BUILDING_MAPPING_STATUS')) {
    throw new Error('패치 후 소스에 계약 값 참조가 없습니다');
  }

  const modulePath = path.join(target, 'modules/office/integration.mjs');
  const { createIntegratedOffice } = await import(`file://${modulePath}`);
  const system = createIntegratedOffice({ authorizeDecision: () => true, authorizeAction: () => true });
  const flag = system.getVillageView().flags.buildingMappingStatus;
  if (flag !== 'confirmed') throw new Error(`플래그가 ${flag} 입니다(기대: confirmed)`);
  console.log(`VIEW-FLAG OK: 적용 후 flags.buildingMappingStatus = ${flag}`);
} catch (error) {
  code = 1;
  console.error('PATCH-VERIFY FAILED:', error.stderr?.toString?.() || error.message);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

process.exit(code);
