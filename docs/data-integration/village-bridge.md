# AI Village 데이터 브리지 (DATA-10)

DATA-01~09 모듈을 **다시 계산하지 않고** 3D Village(포로리)와 Office(곰뎅)에
연결해 주는 읽기 전용 인터페이스입니다.

- 코드: `modules/data/village-bridge.mjs`
- 테스트: `tests/data/village-bridge.test.mjs`

## 1. 한 번 만들고, 화면별로 꺼내 씁니다

```js
const bridge = createVillageDataBridge({
  dataset,                    // 승인된 만다라트 (없으면 NOT_CONNECTED)
  now: Date.now(),
  authorize: () => session.isTrusted(),   // 비공개 읽기의 유일한 통로
  connections: { blog: 'connected', crm: 'not_connected' },
  kpiContext: { events, plans, evidence },
  learningContext: { sessions, books },
  revenueInput: { ledgerRows },
  blogReport, crmReport,      // 각 모듈이 이미 만든 결과
  staleAfterMs: 24 * 60 * 60 * 1000
});

bridge.snapshot({ audience: 'public' });      // 공개 마을
bridge.snapshot({ audience: 'private' });     // 인증된 대시보드
bridge.buildingData('hq', { audience: 'private' });
```

브리지는 `buildLifePlannerView`·`buildKpiReport`·`buildLearningView`·
`runIntegratedValidation`·`buildRevenueReport`를 **호출만** 합니다.
같은 계산을 브리지에서 다시 구현하지 않습니다.

## 2. 건물별 연결 (잠정 ID)

| 건물 | 데이터 |
| --- | --- |
| `hq` | CEO 브리핑 지표, 전체 운영 현황, 검증 요약 |
| `meeting` | 실행 계획·경고, 검증 요약 |
| `poniq` | 사업 목표·KPI 참조만 (전용 대시보드 없음) |
| `automation` | 블로그 운영 현황 |
| `revenue` | CRM·수익·정산 |
| `learning` | 학습·독서·실무 적용 |
| `investment` | 읽기 전용 인터페이스만, 자동매매 없음 |
| `cafe` · `residence` | 별도 실적 연결 없음 (`NO_PERFORMANCE_LINK`) |
| `lifehouse` | 만다라트·버킷리스트·개인 목표 |

건물 ID는 `SHARED-CONTRACT` 확정 전까지 잠정값입니다(`CONTRACT_PENDING`).

## 3. Office 연동 준비

이벤트 타입: `source.checked` · `data.error` · `data.freshness_expired` ·
`data.validation_failed` · `data.duplicate_suspected` · `goal.reference`

- `pushEvent()`는 `type + sourceId + goalId + code`로 중복을 막습니다(재처리해도 한 번만).
- `subscribe()` / 해제 함수 / `dispose()`로 수신자를 정리합니다(누수 없음).
- `businessMetrics()` / `personalMetrics()`는 CEO 브리핑 어댑터입니다.
- Office가 기대하지만 아직 규격이 없는 이벤트(`briefing.ready` 등)는
  `pendingEventTypes`에 **PENDING**으로만 노출합니다. Office 파일은 수정하지 않습니다.

## 4. 상태 구분

- `dataStatus`: `CONNECTED` / `PARTIAL` / `DEGRADED`(오류 있음) / `NOT_CONNECTED`
- 데이터 소스 기준으로 판정합니다(레지스트리·검증기는 데이터가 아님).
- `freshness`: `fresh` / `stale` / `unknown` / `not_connected`
- `collectedAt`(수집 시각)과 `sourceObservedAt`(원본 기준 시각)을 따로 둡니다.
- `stale` 데이터는 최신 실적으로 표시하지 않습니다.
- 값이 없는 것(`null`)과 0, 미연동(`not_connected`)을 구분합니다.
- 모듈 하나가 실패해도 나머지 데이터는 그대로 남고, 전체 상태만 `DEGRADED`가 됩니다.

## 5. 공개·비공개 경계 (구조적 분리)

공개 인터페이스와 비공개 인터페이스는 **반환 구조 자체가 다릅니다.**

- 공개 응답(`snapshot({audience:'public'})`, `buildingData(id)`)에는 실제 값이 없습니다.
  건물별 `connection`(연결 상태·최신성·신뢰도)만 담고 `data`는 항상 `null`입니다.
  블로그 발행 수, CRM 집계, 수익, 목표, 학습 실적은 어떤 경우에도 공개로 나가지 않습니다.
- `authorize()`가 true여도 공개 audience 요청에는 비공개 데이터를 넣지 않습니다.
- 데모 값은 `demoData`로만 넣을 수 있고 `{ synthetic: true, values }`로 표시됩니다.
  실제 데이터에서 만들어내지 않습니다.
- 데모 값은 **고정 공개 스키마**(`PUBLIC_DEMO_SCHEMA`)를 통과한 필드만 남습니다.
  필드 이름·타입·범위를 스키마가 정하고, 문자열·중첩 객체·배열·범위 밖 숫자는 버립니다.
- 통합 경로는 `demoData: PUBLIC_DEMO_FIXTURE`(또는 `'fixture'`)만 받습니다. 그 밖의
  `demoData` 객체는 받지 않고 `demo`를 `null`로 둡니다(F18 판정 조건).
- 비공개 응답은 `authorize()` 콜백이 `true`일 때만 열립니다. `authenticated: true` boolean은
  인증으로 보지 않습니다. `authorize`가 없으면 `goalReferences()`는 빈 배열,
  `businessMetrics()`·`personalMetrics()`는 `AUTH_REQUIRED`, `subscribe()`는 예외입니다.
- UI 숨김은 접근 제어가 아닙니다. `PRIVATE_AUTH_TRANSPORT`가 확정되기 전까지
  실제 비공개 데이터 연결은 `NOT_CONNECTED`입니다.

## 5-1. 연결 상태와 최신성

| 값 | 뜻 |
| --- | --- |
| `status` | `connected` · `partial` · `manual` · `not_connected` · `error` |
| `freshness` | `fresh` · `stale` · `unknown` · `not_connected` |
| `confidence` | `confirmed` · `stale` · `unknown` · `not_connected` |

- `connected`는 연결 상태이고 `fresh`는 데이터 최신성입니다. 둘은 다른 값입니다.
- 건물 응답은 `connection: { state, freshness, confidence }`로 셋을 함께 줍니다.
- 원본 기준 시각(`sourceObservedAt`)이 오래되면 `stale`, 없거나 잘못됐거나 미래면 `unknown`입니다.
  최근에 수집했다는 이유만으로 `fresh`가 되지 않습니다.
- `confidence`가 `confirmed`가 아니면 최신 실적으로 확정하지 않습니다.
- 데이터 객체가 있다고 `connected`가 아닙니다. 외부 데이터(블로그·CRM·수익)는
  `connections`에 상태를 명시해야 하며, 없으면 `manual`입니다.
- 수익 원장이 없으면 `revenueConnected: false`이고, 관측값이 모두 null이면 합계 0을 만들지 않고 `null`입니다.
- `refresh(at)`로 장시간 실행 중에도 다시 계산합니다.

## 5-2. 이벤트 보호

- `pushEvent()`는 확정된 6개 타입만 받고, `sourceId`는 등록된 출처 ID만,
  `code`는 정의된 오류 코드 목록만 통과시킵니다. 그 밖의 문자열은 버리거나 `null`입니다.
- 오류 메시지 원문을 코드로 변환하지 않습니다. 정의된 코드가 아니면 `UNKNOWN_ERROR`입니다.
- 비공개 이벤트는 비인증 호출과 공개 스냅샷에서 반환되지 않습니다.
- 인증이 해제되면 기존 구독자에게도 더 이상 이벤트가 전달되지 않습니다.
- 중복 저장소는 최대 500건입니다.

## 5-3. 수명주기

`dispose()`는 **그 인스턴스의 영구 종료**입니다.

- 이후 `subscribe()`는 `DISPOSED` 예외, `pushEvent()`는 `false`,
  `refresh()`는 `{ status: 'DISPOSED' }`, `snapshot()`·`buildingData()`는 `DISPOSED`입니다.
- `dispose()`를 여러 번 호출해도 안전합니다.
- 다시 쓰려면 **새 브리지 인스턴스**를 만듭니다.

## 5-4. 공개 데모 스키마 (DATA-FIX-04 · F18)

공개 데모는 **미리 정한 스키마에 있는 필드만** 나갑니다. 호출자가 준 객체는 복사하지 않고
스키마 기준으로 다시 만듭니다.

- 필드 이름: `PUBLIC_DEMO_SCHEMA[건물]`에 정의된 것만 (그 밖의 키는 무시)
- 값 타입: `count`(정수, min~max) 또는 `flag`(불리언)뿐 — **자유 문자열 없음**
- 버려지는 것: 중첩 객체·배열·소수·범위 밖 정수·불리언이 아닌 값·목록에 없는 필드
- 허용 필드가 하나도 없으면 `demo`는 `null`입니다(빈 `{ synthetic: true }`를 만들지 않습니다).
- `PUBLIC_DEMO_FIXTURE`는 스키마를 그대로 통과하는 고정 합성값으로, 실제 데이터 객체와
  연결되지 않습니다.
- **통합 경로에서는 `demoData`로 `PUBLIC_DEMO_FIXTURE`(또는 `'fixture'`)만 받습니다.**
  그 밖의 객체는 통째로 거부하고 `demo`를 `null`로 둡니다(F18 판정 조건).

```js
createVillageDataBridge({
  demoData: { hq: { privateAmount: 12345678, privateNote: 'PRIVATE_SENTINEL' } }
}).snapshot().buildings.find(b => b.buildingId === 'hq').demo;  // null (객체 자체 거부)

createVillageDataBridge({ demoData: PUBLIC_DEMO_FIXTURE })
  .snapshot().buildings.find(b => b.buildingId === 'hq').demo;
// { synthetic: true, values: { dataSourcesConnected: 6, tasksOpen: 4, tasksDone: 12 } }
```

값을 직접 투영해 보려면 `projectPublicDemo(buildingId, value)`를 씁니다(위 규칙 그대로, 실패 시 `null`).

## 5-5. SHARED-CONTRACT V1.0 연결 (DATA-INTEGRATION)

> 2026-12-01 통합 단계(`integration/`)에서 계약이 **V1.0.0 FINAL** 로 확정되었습니다
> (`buildingMappingStatus: "confirmed"`, `life → lifehouse`, 직원 별칭·목표 64·버킥 40·오류 코드 허용 목록).
> 이 절은 Data 모듈 `12608d3` 동결 상태의 미러를 설명합니다. 미러 갱습은 동결 해제 시 함께 합니다.

`contractView()`는 연결 상태를 **계약 용어**로 돌려줍니다. 값·시각·목표는 담지 않습니다.

- `contractVersion: '1.0.0'`, `mode: 'local_prototype'`
- `buildingMappingStatus: 'pending'` — 3D 실제 ID 확인 전 잠정 매핑
- `privateTransport: 'pending'` — 실제 서버 인증·전송은 아직 없음(`authorize` 콜백은 프로토타입)
- `buildings[].buildingId`는 계약의 `buildingIds`와 같은 10개
- `connectionStatus`: `not_connected` · `connected` · `partial` · `error`
- `freshness`: `unknown` · `fresh` · `stale` (계약에 `not_connected`가 없어 연결 상태가 이를 담당)
- `dataStatus`도 같은 연결 용어로 내려줍니다.
- 공개·비공개 스냅샷 모두 `contract` 필드로 같은 뷰를 포함합니다.

이벤트는 `contractEventTypes()`로 계약에 맞춥니다. `direct`는 활성, `reserved`는 어댑터 계약
테스트 전까지 비활성입니다.

| 브리지 이벤트 | 계약 출처 | 계약 타입 | 상태 |
| --- | --- | --- | --- |
| `source.checked` | data_integration | `source.checked` | reserved |
| `data.error` | system_monitor | `system.error` | reserved |
| `briefing.ready` | office_05 | `briefing.generated` | reserved |
| `approval.requested` | office_03 | `approval.requested` | direct |
| 그 밖(`data.freshness_expired`·`goal.reference` 등) | — | 없음(local-only) | — |

계약 파일 원본은 Office 브랜치 `contracts/shared-contract.mjs`이며, 데이터 쪽은 소비하는
필드만 `SHARED_CONTRACT`로 미러링합니다. 계약이 바뀌면 양쪽을 함께 고칩니다.

## 6. 실행

```bash
node tests/data/village-bridge.test.mjs
```
