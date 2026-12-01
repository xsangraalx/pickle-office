# SHARED-CONTRACT 최종본 (V1.0.0 · Revision FINAL)

기준: Office `feature/village-office-system` `8dc3ce1` + Data `feature/village-data-integration` `12608d3`
작성: 꼬미 피클 · 2026-12-01 · 브랜치 `feature/master-integration`

이 문서는 `contracts/shared-contract.mjs`(정본)와 `contracts/shared-schema.json`(같은 내용)을 설명합니다.
두 파일은 항상 같아야 하며 `node integration/scripts/sync-schema.mjs --check` 로 확인합니다.

## 1. 왜 버전을 1.1.0 으로 올리지 않았나

| 이유 | 내용 |
| --- | --- |
| 동결된 소비자 | Data 모듈(`12608d3`)의 미러와 Office 통합 진입점이 `contractVersion: "1.0.0"` 을 그대로 요구합니다. |
| 파괴적 변경 없음 | 이번 확정은 **필드 추가**뿐입니다. 이벤트 카탈로그(17/1/4, 22종)·업무 전이표·기존 함수(validateEvent·validateGoal·approvalResolved·quotaResolved·freshness)의 동작은 바뀌지 않았습니다. |
| 확정 표시 | `contractRevision: "FINAL"`, `finalizedOn: "2026-12-01"` 로 확정 사실을 남깁니다. |

Office 계약 단위 테스트(`tests/contracts/shared-contract.test.mjs`)는 수정 없이 통과합니다.

## 2. 확정된 값

### 2-1. 건물 ID — 10개, `life` → `lifehouse`

| 계약 ID | 3D ID(`village.html`) | 구역 | 실적 연결 |
| --- | --- | --- | --- |
| `hq` | `hq` | mgmt | CONNECTED |
| `meeting` | `meeting` | mgmt | CONNECTED |
| `poniq` | `poniq` | biz | CONNECTED |
| `automation` | `automation` | biz | CONNECTED |
| `revenue` | `revenue` | biz | CONNECTED |
| `learning` | `learning` | growth | CONNECTED |
| `investment` | `investment` | growth | CONNECTED |
| `cafe` | `cafe` | life | `NO_PERFORMANCE_LINK` |
| `residence` | `residence` | life | `NO_PERFORMANCE_LINK` |
| `lifehouse` | **`life`** | life | CONNECTED |

- 3D 파일의 ID 는 **바꾸지 않습니다**(포로리 담당 화면). 경계에서만 옮깁니다.
- `buildingMappingStatus: "confirmed"`.
- 함수: `toContractBuildingId('life') → 'lifehouse'`, `toSceneBuildingId('lifehouse') → 'life'`, `validateBuildingId`, `buildingPerformanceLink`.

### 2-2. 직원 ID — 실행 4 · 화면 전용 1 · 예약 1

| 계약 ID | 화면 ID | 채팅 senderId | 이름 | 역할 | 구분 |
| --- | --- | --- | --- | --- | --- |
| `gomdeng` | `gomdeng` | `gomdeng` | 곰뎅 | CEO | staff |
| `chatty` | **`chati`** | `chati` | 채티 | CSO | staff |
| `kkomi` | **`kkoomi`** | `kkoomi` | 꼬미 | CMO | staff |
| `porori` | `porori` | `porori` | 포로리 | 팀장 | staff |
| `mungchi` | `mungchi` | `mungchi` | 뭉치 | COO | **scene_only** |
| `buffett` | `buffett` | `buffett` | 버핏 | CIO | **reserved** |

- 계약 V1.0 은 `chatty`·`kkomi` 표기를 쓰고 화면·채팅은 `chati`·`kkoomi` 를 씁니다. **이름을 바꾸지 않고 별칭으로 흡수**합니다(`staffAliases`).
- `mungchi` 는 3D 화면과 채팅에는 있으나 Office 업무 스토어(`STAFF_IDS`)에 아직 없습니다. 그래서 `sceneOnlyStaffIds` 로 두고 **업무 배정 대상에서 제외**합니다(`staffCanExecute('mungchi') === false`). Office 스토어에 추가되면 `staffIds` 로 옮기면 됩니다.
- `buffett` 은 예약 직원입니다. 조회·자문만 하고 업무 실행·배정 권한이 없습니다(`staffCanExecute === false`).
- `staffMappingStatus: "confirmed"`, 함수: `staffKind`, `toContractStaffId`, `toSceneStaffId`, `staffCanExecute`.

### 2-3. 목표·버킷 ID

| 항목 | 규칙 |
| --- | --- |
| 목표 ID | `M{YY}-{영역2}-{슬롯2}` — 예 `M27-01-01` (2027년) |
| 영역 | `A01`~`A08` (8개, 영역 라벨은 목표로 집계하지 않음) |
| 슬롯 | `01`~`08` (영역마다 8개) |
| 개수 | 8 × 8 = **64개/년** |
| 연도 | 2자리 접미사. `M28-…` 는 2028년 데이터, 연도가 데이터와 다르면 오류 |
| 버킷 | `B01`~`B40` (**40개**), 목표↔버킷 양방향 링크가 맞아야 함 |

- 이 규격은 `modules/data/mandalart.mjs`(12608d3 동결)의 검증 규칙과 같습니다: 목표 64·영역 8·버킷 40, `BUCKET_ID_PATTERN = /^B\d{2}$/`.
- 비공개 값(제목·목표값·실적)은 계약·문서·테스트에 넣지 않았습니다. 규격만 있습니다.
- 함수: `parseGoalId`, `validateGoal`, `validateBucketId`, `enumerateGoalIds(2027)`, `enumerateBucketIds()`.

### 2-4. 단위·기간

| 규칙 | 값 |
| --- | --- |
| 금액 단위(음수 허용) | `krw` · `원` · `usd` (대소문자·공백 정규화) |
| 건수 | `count` · `건` |
| 시간 | `minute` · `min` · `hour` · `sec` |
| 비율·점수 | `percent` · `%` · `score` |
| 음수 | **금액 단위만** 실측값으로 인정. 그 밖의 단위 음수는 `value: null` + `NEGATIVE_NOT_MONEY_UNIT` |
| `null` / `0` | 모름 / 실측 0 — 서로 바꾸지 않음 |
| 기간 | `YYYY-MM` 만 기간. `unknown` 은 **전달용 표식이며 집계 기간이 아님** |
| 시각 | `sourceObservedAt`(원본 관측) · `collectedAt`(수집) · `checkedAt`(연결 확인) 은 서로 대체하지 않음 |

Data 쪽 `classifyAmount`·`classifyValue` 와 같은 결론입니다. 계약은 그 판정을 표현할 어휘만 정합니다.

### 2-5. GAP4 오류 코드 — 허용 목록

채티 판정(2026-12-01): 정규식에 맞는 문자열이라도 비공개 정보가 들어 있을 수 있으므로 **등록 코드 허용 목록**으로 검증한다.

- 등록 코드 **52개** (링크 7 · Office 어댑터 10 · 브리지 14 · 인증 15 · 실행 5 · 일반 1). 정본은 `contracts/shared-schema.json > errorCodes.codes`.
- `isRegisteredErrorCode(code)` — 등록 여부
- `normalizeErrorCode(code)` — 미등록이면 `INTERNAL_ERROR` (원문은 버림)
- 통합 경계에서는 `guardedPush` 가 이 함수로 코드를 정리합니다([`../link/office-push-guard.mjs`](../link/office-push-guard.mjs)).

### 2-6. 비공개 인증 상태 — 정직한 표기

| 필드 | 값 | 뜻 |
| --- | --- | --- |
| `privateTransport` | `pending` | 실제 서버 인증·전송은 **아직 배포 전** |
| `privateAuth.status` | `designed_not_deployed` | 설계·검증 코드는 완료, 배포는 승인 후 |
| `privateAuth.serverSideRequired` | `true` | 서버 측 검증 필수 |
| `privateAuth.uiHidingIsNotAuth` | `true` | 화면 숨김을 인증으로 쓰지 않음 |
| `privateAuth.allowlist` | `email_sha256` | 허용 계정은 이메일 해시로 비교 |
| `privateAuth.transport` | `firebase_rtdb+appsscript` | 선택한 무료 경로 |

## 3. 적합성 검사 결과 (실제 코드·파일 기준)

`node tests/integration/conformance.test.mjs` — **PASS 19 / KNOWN 2 / FAIL 0 / SKIP 0**

| 상태 | 항목 | 내용 |
| --- | --- | --- |
| KNOWN | C11 | Data 미러(`12608d3` 동결)가 `buildingMappingStatus: "pending"` — 계약은 `confirmed`. 경계에서 매핑하고, Data 동결 해제 시 미러를 함께 갱신 |
| KNOWN | C16 | Office 3D 뷰(`village-view.mjs`)가 플래그를 `"pending"` 으로 **하드코딩** — 패치 `0001` 로 계약 값을 읽게 하면 해소(적용·동작 확인 완료, Office 소유자 몫이라 이 브랜치에는 적용하지 않음) |
| PASS | C01~C10, C12~C21 | 이벤트 카탈로그·목표·버킷·건물·직원·단위·기간·오류 코드·Data 미러 건물 ID·연결 상태·Office 버전/플래그·화면 ID·실행 상태 기계 |

KNOWN 을 PASS 로 올리지 않았습니다. 해소 경로가 있는 것과 해소된 것은 다릅니다.

## 4. 적용 순서 (권장)

1. Data 동결 유지 → 이 브랜치의 `contracts/` 를 기준으로 Office 브랜치에 패치 `0001` 적용(Office 소유자).
2. Office 브랜치 재빌드 후 `node tests/contracts/*.test.mjs` + `node tests/office/*.test.mjs` 통과 확인.
3. Data 미러 갱신(동결 해제 시): `modules/data/village-bridge.mjs` 의 `SHARED_CONTRACT` 를 계약 값으로.
4. 화면(`village.html`)은 ID 를 바꾸지 않고, 경계 변환 함수만 씁니다.

## 5. 검증 명령

```bash
node tests/integration/contract.test.mjs      # 계약 정본 (12그룹)
node tests/integration/conformance.test.mjs   # 통합 적합성 (8그룹, PASS/KNOWN 표)
node integration/scripts/sync-schema.mjs --check
node integration/scripts/verify-patch.mjs     # 패치 적용·플래그 전환 확인
```
