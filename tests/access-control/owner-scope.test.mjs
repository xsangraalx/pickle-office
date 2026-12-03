/**
 * VILLAGE-ACCESS-CONTROL | 소유자 스코프(UID) 회귀 검사
 * 사용: node tests/access-control/owner-scope.test.mjs
 *
 * 지키려는 것
 *  - 소유자 확정은 **UID 일치**로만 한다(이메일 원문·해시 단독 허용 금지).
 *  - 저장소 소스에는 UID 를 두지 않는다(자리표시자 null). 값이 비면 fail-closed.
 *  - 그래도 배포 산출물은 소유자를 알아본다 —
 *    `prepare-pages-preview.sh` 가 `OWNER_UID` 로 `preview-rc1` 의 config 만 채우고,
 *    화면 부트(`js/village-access-boot.js`)가 그 값을 접근제어에 넘긴다.
 *    (넘기지 않으면 RTDB 규칙을 열어도 `policy` 가 개인 영역을 막는다)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OWNER_SCOPE,
  OWNER_SCOPE_PLACEHOLDER,
  PRIVATE_AREA_IDS
} from '../../integration/access-control/config.mjs';
import { ACCESS_STATE, canAccessArea, createOwnerScope } from '../../integration/access-control/policy.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

/* 테스트 전용 합성 UID — 실제 소유자 UID 는 저장소에 없다. */
const SAMPLE_UID = 'uid_sample_owner_000000000000';

let n = 0;
function check(name, ok, detail) {
  n += 1;
  if (!ok) { console.error(`FAIL ${name}${detail ? ' — ' + detail : ''}`); process.exit(1); }
  console.log(`ok ${String(n).padStart(2, '0')} ${name}`);
}

/* 1. 저장소 소스는 비어 있다(값은 배포 산출물에만) — 소유자는 UID 단일 기준 */
check('소스 OWNER_SCOPE 는 자리표시자(null) · UID 단일', OWNER_SCOPE.uid === null && !('emailHashPrefix' in OWNER_SCOPE));
check('정책 기본값도 자리표시자(null) · UID 단일', OWNER_SCOPE_PLACEHOLDER.uid === null && !('emailHashPrefix' in OWNER_SCOPE_PLACEHOLDER));

/* 2. 판정 규칙 — 같은 UID 만 통과, 이메일만으로는 통과하지 않는다 */
const scope = createOwnerScope({ uid: SAMPLE_UID });
check('소유자 스코프가 설정됨으로 보고된다', scope.configured === true && scope.hasUid === true && scope.hasEmailHash === false);
check('같은 UID 는 통과', scope.allows({ uid: SAMPLE_UID, emailHashPrefix: null }) === true);
check('다른 UID 는 거부', scope.allows({ uid: 'someone-else-uid' }) === false);
check('이메일 해시만 있는 계정은 거부', scope.allows({ uid: 'x', emailHashPrefix: '04e7e8131c42126215258331e1b50860' }) === false);
const hashOnly = createOwnerScope({ emailHashPrefix: '04e7e8131c42126215258331e1b50860' });
check('이메일 해시만으로는 소유자 스코프가 설정되지 않는다', hashOnly.configured === false && hashOnly.hasUid === false && hashOnly.hasEmailHash === false);
check('이메일 해시만으로는 아무도 통과하지 않는다', hashOnly.allows({ uid: 'x', emailHashPrefix: '04e7e8131c42126215258331e1b50860' }) === false);
check('UID 가 설정돼도 이메일 해시 일치만으로는 통과하지 않는다', scope.allows({ uid: 'other-uid', emailHashPrefix: '04e7e8131c42126215258331e1b50860' }) === false);
for (const area of PRIVATE_AREA_IDS) {
  const allowed = canAccessArea(area, { principal: { uid: SAMPLE_UID }, ownerScope: scope, state: ACCESS_STATE.SIGNED_IN });
  const denied = canAccessArea(area, { principal: { uid: 'other' }, ownerScope: scope, state: ACCESS_STATE.SIGNED_IN });
  check(`개인 영역 ${area} — 소유자만`, allowed.allowed === true && denied.allowed === false);
}
const unconfigured = canAccessArea('mandalart', { principal: { uid: SAMPLE_UID }, ownerScope: createOwnerScope(), state: ACCESS_STATE.SIGNED_IN });
check('설정이 비면 아무에게도 열리지 않는다', unconfigured.allowed === false && unconfigured.code === 'OWNER_SCOPE_UNCONFIGURED');

/* 3. 화면 부트가 실제로 넘기는가 */
const boot = fs.readFileSync(path.join(repo, 'js/village-access-boot.js'), 'utf8');
check('부트가 createVillageAccessControl 에 owner 를 넘긴다', /createVillageAccessControl\(\{[\s\S]{0,600}owner:\s*config\.OWNER_SCOPE/.test(boot));

/* 4. 배포 산출물 주입 경로 */
const prepare = fs.readFileSync(path.join(repo, 'integration/live-readiness/scripts/prepare-pages-preview.sh'), 'utf8');
check('preview 준비 스크립트가 OWNER_UID 로 소유자만 채운다', /OWNER_UID/.test(prepare) && /OWNER_SCOPE/.test(prepare) && /replace|re\.subn/.test(prepare));
check('주입은 OWNER_SCOPE.uid 한 곳만 바꾼다', /uid: \)/.test(prepare) && /count=1/.test(prepare));

console.log(`\nowner-scope: ALL ${n} TEST GROUPS PASSED`);
