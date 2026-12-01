# 포로리 적용 가이드 (MASTER-INTEGRATION 패키지)

이 패키지는 **포로리(3D·Life Planner 담당)** 가 바로 적용할 수 있게 만든 통합 산출물입니다.
받는 사람: 포로리 피클 · 작성: 꼬미 피클 · 2026-12-01 · 브랜치 `feature/master-integration`

## 0. 먼저 알아 둘 것

| 규칙 | 내용 |
| --- | --- |
| **전제** | 패키지는 **자체 완결**입니다(계약·통합·Office/Data 모듈·테스트·`village.html`·`index.html` 포함). 기준 커밋 `bfab72b` 의 트리에 그대로 풀면 됩니다. 다른 기반에 풀 때는 덮어쓰는 파일이 많은지 먼저 확인하세요. |
| main 수정 금지 | 이 패키지는 `feature/master-integration` 기준입니다. main 병합·운영 배포는 사용자 승인 후 |
| Data 동결 | `modules/data/**` 는 `12608d3` 그대로. **고치지 마세요.** |
| 3D ID 고정 | `village.html` 의 건물 `life`·직원 `chati`/`kkoomi` ID 는 그대로. 경계에서 변환만 |
| Office 파일 | `modules/office/**` 는 곰뎅 담당. 패치 `0001` 은 **Office 소유자 확인 후** 적용 |
| 비공개 데이터 | 시트 ID·실적·개인정보·키를 커밋하지 마세요 |
| 추가 비용 | 0원. 새 패키지·유료 API 없음(`package.json` 없음) |

## 1. 패키지 구성

> 포로리에게는 **공개·합성 데모 패키지**(`pickle-integration-public-v1.0.0.zip`)를 먼저 전달합니다.
> 인증 폴더(`integration/auth/**`)를 뺀 것으로, 공개 구조·합성 데이터 연결을 승인 없이 바로 진행할 수 있습니다.
> 비공개 인증·시트 연결은 **전체 패키지**(`pickle-integration-package-v1.0.0.zip`)와 사용자 승인 후 단계입니다.

```
contracts/
  shared-contract.mjs            ← 최종 계약 V1.0.0 FINAL (건물·직원·목표·단위·기간·오류 코드)
  shared-schema.json             ← 같은 내용의 JSON (항상 동일해야 함)
integration/
  conformance.mjs                ← 통합 적합성 검사 (PASS/KNOWN/FAIL/SKIP)
  contract/mapping.mjs           ← 건물 10 · 직원 6 · 목표 64 · 버킷 40 확정표
  contract/scene-scan.mjs        ← village.html 실제 ID 읽기
  link/office-push-guard.mjs     ← GAP4 오류 코드 허용 목록 가드
  auth/id-token.mjs              ← 서버 측 Firebase ID 토큰 검증 ($0)
  auth/private-gate.mjs          ← 인증된 세션에만 비공개 스냅샷
  auth/appsscript/Code.gs        ← 시트 읽기 전용 웹앱 (배포는 승인 후)
  auth/rules.proposal.json       ← RTDB 규칙 변경 제안 (미적용)
  execution/task-flow.mjs        ← 지시→실행→결과 상태 기계·감사
  patches/0001-office-mapping-flag.patch
  scripts/ …                     ← sync-schema · verify-patch · check-gs · run-tests
  docs/ …                        ← 계약·인증·데이터·실행·보안 문서
tests/integration/               ← 7파일, 전부 exit 0
```

## 2. 적용 순서 (5단계)

### 2-1. 파일 넣기

```bash
git checkout -b feature/master-integration <your-base>   # 또는 이 브랜치를 그대로 사용
# zip 을 풀었다면 저장소 루트에 덮어쓰기 (기존 파일은 contracts/ 2개뿐)
unzip pickle-integration-package-v1.0.0.zip -d .

# 전제 확인 — 둘 다 있어야 통합 테스트가 돌아갑니다
ls modules/office/integration.mjs modules/data/village-bridge.mjs
```

> 덮어쓰는 기존 파일은 `contracts/shared-contract.mjs` · `contracts/shared-schema.json` 두 개뿐입니다.
> 나머지는 모두 **새 경로**(`integration/`, `tests/integration/`)입니다.

### 2-2. 테스트

```bash
node --version          # v20.18.1 기준
node integration/scripts/run-tests.mjs --all
```

기대 결과: `--all` 로 41개 파일 전부 `exit 0`, 마지막 줄 `MASTER-INTEGRATION TESTS: OK`.

### 2-3. Office 패치(선택, Office 소유자 확인 후)

```bash
node integration/scripts/verify-patch.mjs
# PATCH-CHECK OK → PATCH-APPLIED OK → VIEW-FLAG OK (flags.buildingMappingStatus = confirmed)

git apply integration/patches/0001-office-mapping-flag.patch
node tests/contracts/shared-contract.test.mjs
node tests/office/*.test.mjs      # 곰뎅 테스트 18파일
```

- 패치 내용: `modules/office/village-view.mjs` 의 하드코딩 `"pending"` → 계약 값 `BUILDING_MAPPING_STATUS`.
- 적용하면 `tests/office/office-integration.test.mjs` 의 `buildingMappingStatus === "pending"` 기대값을 `"confirmed"` 로 함께 고쳐야 합니다(Office 소유자 판단).

### 2-4. 화면 연결 (village.html)

화면은 **읽기만** 합니다. 새 전역·새 라이브러리 없이 기존 스크립트 안에서:

```js
import { createVillageDataBridge } from './modules/data/village-bridge.mjs';
import { createIntegratedOffice } from './modules/office/integration.mjs';
import { guardedPush } from './integration/link/office-push-guard.mjs';

const office = createIntegratedOffice({
  authorizeDecision: () => false,   // 실제 승인은 사용자만
  authorizeAction: () => false,
  clock: () => Date.now()
});

const bridge = createVillageDataBridge({
  dataset: null,                    // 비공개 데이터셋은 인증 경로로만
  now: Date.now(),
  authorize: () => false            // 인증 전에는 항상 false (값을 만들지 않음)
});

guardedPush(office.dataBridge, bridge, { clock: () => Date.now(), audience: 'public' });
const view = office.getVillageView();
```

읽을 필드(변경 없음, `docs/office-integration.md` 2절):

| 필드 | 화면 사용 |
| --- | --- |
| `view.characters[].staffId` | 캐릭터 매칭 — **계약 ID**(`chatty`·`kkomi`)이므로 화면 ID 로 바꿀 때 `toSceneStaffId()` |
| `view.characters[].buildingId` | 건물 위치 — 보고된 값 그대로, 모르면 `null` |
| `view.characters[].effectiveStatus` · `animationHint` | 상태 라벨·동작. **애니메이션은 증거가 아님** |
| `view.data.status` · `freshness` · `counts` | 데이터 연결 표시. `personal` 은 항상 `null`(비공개) |
| `view.flags.*` | `synthetic`·`buildingMappingStatus`·`liveAgentConnection` 등 정직한 상태 |
| `view.briefing` | `private: true` — 공개 화면에 그대로 그리지 말 것 |

- `view` 는 **매 호출 새 복사본**입니다. 쓰기는 스토어 API 로만.
- 화면에서 `buildingId` 가 `lifehouse` 로 오면 3D 에서는 `toSceneBuildingId()` → `life`.
- 개인 지표는 `includePrivate: false` 기본이라 화면에 오지 않습니다. 필요하면 인증 게이트를 통과한 뒤 별도 경로로.

### 2-5. 비공개 인증 켜기 (사용자 승인 후에만)

`integration/docs/PRIVATE-AUTH-SPEC.md` §8 의 5개 항목이 모두 승인된 뒤:

1. RTDB 규칙에 `/private` 추가(제안 파일)
2. Apps Script 배포 → 주소를 화면 설정에
3. 서버 검증기에 허용 계정 해시 등록
4. 비로그인 `GET /private/mandalart.json` → **401** 확인
5. 허용 계정으로 로그인 → 200 확인

**승인 전에는 위 1~5를 하지 않습니다.** 화면에서 잠금판을 숨기는 것으로 대신하지 않습니다.

## 3. 되돌리기

| 변경 | 되돌리기 |
| --- | --- |
| 계약 파일 덮어쓰기 | `git checkout -- contracts/` |
| Office 패치 | `git apply -R integration/patches/0001-office-mapping-flag.patch` |
| RTDB 규칙 | Firebase 콘솔 기록에서 이전 규칙 복원 |
| Apps Script | 배포 취소 또는 스크립트 삭제 |

## 4. 자주 나는 문제

| 증상 | 원인 | 해결 |
| --- | --- | --- |
| `SCHEMA_MISMATCH` | 스키마 JSON 과 모듈이 다름 | `node integration/scripts/sync-schema.mjs` |
| `Cannot find module …/modules/office/…` | Office 모듈 미포함 | 이 패키지는 Office 파일을 포함하지 않습니다. Office 브랜치에서 가져오세요 |
| `data.counts.personal` 이 `null` 이 아님 | 비공개 뷰를 화면에 넘김 | `getViewModel({ includePrivate: false })` 확인 |
| `AUTH_REQUIRED` | 인증 전 | 정상입니다. 값을 만들지 않는 것이 설계입니다 |
| 적합성 검사 `KNOWN 2` | Data 미러·Office 플래그 | 고장이 아닙니다. 패치·동결 해제 시 줄어듭니다 |
