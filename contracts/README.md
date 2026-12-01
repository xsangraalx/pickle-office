# Shared Contract V1.0 — core baseline + FINAL 확정 (2026-12-01)

Run `node tests/contracts/shared-contract.test.mjs`. No dependencies. JSON and embedded browser-compatible schema must stay identical; regenerate embedded literal when editing (`node integration/scripts/sync-schema.mjs`). This is a core contract, not a production integration or patch to Office.

## FINAL 확정 요약 (V1.0.0 · Revision FINAL)

| 항목 | V1.0 baseline | FINAL |
| --- | --- | --- |
| `contractRevision` | 없음 | `"FINAL"` (버전은 1.0.0 유지 — 추가 필드뿐, 소비자 호환) |
| `buildingMappingStatus` | `"pending"` | **`"confirmed"`** + `buildingAliases: { life: "lifehouse" }` |
| 직원 | `staffIds` 4 + `reservedStaffIds: [buffett]` | + `sceneOnlyStaffIds: [mungchi]` + `staffAliases: { chati: chatty, kkoomi: kkomi }` + `staffMappingStatus: "confirmed"` |
| 목표·버킷 | 정규식만 | + `goalId`(8영역×8슬롯=64)·`bucketId`(B01~B40) 규격 |
| 단위·기간 | 없음 | + `units`(금액 krw·원·usd 등)·`period`(YYYY-MM, `unknown` 표식은 기간 아님) |
| 오류 코드 | 없음 | + `errorCodes` **허용 목록 52개**, `normalizeErrorCode` (GAP4) |
| 비공개 인증 | `privateTransport: "pending"` | 그대로 + `privateAuth`(설계 완료·배포 전, 서버 검증 필수, 화면 숨김 금지) |

추가된 함수: `contractSchema`, `toContractBuildingId`, `toSceneBuildingId`, `validateBuildingId`, `buildingPerformanceLink`, `staffKind`, `toContractStaffId`, `toSceneStaffId`, `staffCanExecute`, `parseGoalId`, `validateBucketId`, `normalizeUnit`, `isMoneyUnit`, `isKnownUnit`, `valueRule`, `isPeriodFormat`, `isPeriodLabel`, `isPeriod`, `isRegisteredErrorCode`, `normalizeErrorCode`, `safeMessage`(integration 쪽).

기존 함수(`catalog`·`validateEvent`·`validateGoal`·`publicSnapshot`·`approvalResolved`·`quotaResolved`·`freshness`)는 **동작이 바뀌지 않았습니다.** `validateGoal` 은 같은 정규식을 씁니다.

Office: preserve existing transitions and approval authorization. Use goal registry injected from approved private dataset, reject unknown IDs explicitly; legacy IDs require explicit migration, never silently discard. New goal IDs use year prefix; registry membership mandatory. Existing project ai-village remains only active project. owner/system are actors, not staff. Approval completion only through existing authorized approval path. Resolve only matching approvalId after authoritative store state changes; quota only matching staffId after fresh confirmed recovery. Reconcile after events and tick, including retry. Resolved alerts may recur once. Invalid events record fixed codes without raw payload; no retry for invalid contract. Reserved types inactive until adapter contract tests pass. Test injection via stub stores only.

Data: connection and freshness separate; collectedAt is not sourceObservedAt. Null unknown, zero observed only; negative values are real only for money units (explicit allowlist krw/원/usd; cancellation, deduction, loss), never clamped to zero, while negative counts, durations, rates and unlisted units are rejected. Metric name alone never decides money-ness. Producer-reported connection error is preserved and surfaced, never overwritten by a normal status; during that error the last good metrics keep their observation times and are not presented as fresh. No tax/net estimates invented. Dedup metric evidence by source_id/source_record_id/metric/period. Private data and goal registry never committed. Public snapshot is fixed, no actual metrics. Server-side authorization and transport pending; callback alone not production auth. No private browser data before verified transport. Office and Data event adapters pending exact interface comparison.

Village: canonical building IDs are provisional mapping targets; verify actual 3D IDs before adapter. Unknown location stays null. Animation is not evidence. UI scheduler proposed 60 seconds plus visibility refresh, single timer, unsubscribe on teardown; no background execution guarantee. Office stop restartable; Data dispose terminal. Persistent dedup/storage and real auth pending. No main merge or paid services.

Acceptance: run core test and existing module regressions; integration tests must cover matching alert resolution, recurrence, event count, source mismatch, authorization revocation, stale data, year extension and no duplicate KPI. Core test does not establish integration PASS.

## FINAL 이후 남은 것 (KNOWN)

- Data 미러(`modules/data/village-bridge.mjs` `SHARED_CONTRACT`)는 동결(`12608d3`)이라 아직 `pending` — 동결 해제 시 함께 갱신.
- Office 3D 뷰(`modules/office/village-view.mjs`)의 플래그 하드코딩 — 패치 `integration/patches/0001-office-mapping-flag.patch` 로 해소(적용은 Office 소유자).
- `privateTransport` 는 **여전히 `pending`** 입니다. 설계·검증 코드는 `integration/auth/` 에 있고, 배포는 사용자 승인 후입니다.
