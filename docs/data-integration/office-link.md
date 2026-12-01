# Data → Office 연결 계층 (DATA-TO-OFFICE / DATA-RC-FINAL)

기준: `feature/village-data-integration` `6e90d99` + `TASK: DATA-RC-FINAL` 수정 ·
Office 기준: `feature/village-office-system` `8dc3ce1` (OFFICE-RC-FINAL) ·
기존 호환 기준: 같은 브랜치 `3db726a` (OFFICE-INTEGRATION)

Data 브리지(`modules/data/village-bridge.mjs`, 꼬미)의 읽기 전용 결과를 Office 통합 어댑터
(`modules/office/data-bridge.mjs`, 곰뎅)가 받는 **스냅샷 한 장**으로 옮기는 최소 연결 계층입니다.

- 코드: `modules/data/office-link.mjs` (v1.2.0)
- 단위 테스트: `tests/data/office-link.test.mjs` (27그룹)
- DATA-RC-FINAL 검증: `tests/data/office-gap.test.mjs` (27그룹, 어댑터 두 세대 실사본)
- 통합 테스트: `tests/data/office-integration.test.mjs` (17그룹, 기존 호환 경로)
- Office 참조 사본: `tests/fixtures/office-ref-rc/` (`8dc3ce1`, 무수정·sha256 검사),
  `tests/fixtures/office-ref/` (`3db726a`, 무수정·sha256 검사)

원칙: 다시 계산하지 않음 · 네트워크·저장·DOM 없음 · 이벤트 등록 없음 · Office·계약·Village 파일 무수정 ·
합성 데이터만 · 추가 비용 0원 · `#chat` RTDB 쓰기 없음.

## 1. 사용법

```js
import { createVillageDataBridge } from "./modules/data/village-bridge.mjs";
import { pushToOffice, toOfficeSnapshot } from "./modules/data/office-link.mjs";
import { createDataBridgeAdapter } from "./modules/office/data-bridge.mjs";

const bridge = createVillageDataBridge({ /* 승인된 데이터셋·리포트 */ });
const adapter = createDataBridgeAdapter({ clock: () => Date.now() });

const pushed = pushToOffice(adapter, bridge, { clock: () => Date.now(), audience: "private" });
// pushed: { accepted, code, compatibility, form, downgraded, downgradeReasons,
//           attempts, stage, snapshot, result }

// 계약 값 그대로를 보고 싶을 때(어댑터가 전부 받을 수 있을 때만 적용됨)
const faithful = toOfficeSnapshot(bridge, { clock: () => Date.now(), audience: "private", compatibility: "contract" });

adapter.getViewModel({ includePrivate: false });   // 3D 화면이 읽는 `data` 블록
```

- `toOfficeSnapshot(bridge, { clock, audience, compatibility })` — 스냅샷만 만듭니다.
  `audience` 기본값 `public`, `compatibility` 기본값 `adapter`(구 어댑터 호환 형태).
- `pushToOffice(adapter, bridge, options)` — 만들고 적용합니다. 브리지·어댑터 상태 문제로는 **예외를 던지지 않고**
  고정 코드만 돌려줍니다. `compatibility` 기본값 `auto`.
- `officeAdapterBlockers(snapshot, profile)` — 어댑터 세대별로 받지 못하는 부분을 적용 전에 찾습니다.
  기본 `profile` 은 현 어댑터(`ADAPTER_LIMITS`), 구 사본은 `REFERENCE_ADAPTER_LIMITS`.
- `compatibilityReport()` — 양쪽 인터페이스 대조표, 어댑터 세대, 건물 매핑, GAP1~4 처리 상태(값 없음, 규칙만).

### 전달 형태 (`compatibility`)

| 값 | 뜻 |
| --- | --- |
| `contract` | 공통 계약 값 그대로. 오류 상태 `error`, 금액 음수, 미확인 기간 `null` 포함. 어댑터가 전부 받을 수 있을 때만 적용됩니다. |
| `adapter` | 구 어댑터(`3db726a`)가 받는 형태. 오류 상태 → `partial`, 모든 음수 → `null`+진단, 기간 → 표식. |
| `auto` | 기본값. **가장 충실한 형태부터** 넣어 보고, 어댑터가 거부할 때만 한 단계 내려갑니다. |

`auto` 의 순서:

1. 미확인 기간이 하나도 없으면 **계약 스냅샷**을 그대로 적용합니다.
2. 기간이 미확인이면(어댑터는 기간 문자열 필수) **기간 표식 형태** — `period` 만 `"unknown"`,
   `connection.status`·음수 금액은 **계약 값 그대로** — 를 적용합니다.
3. 어댑터가 `error` 상태나 금액 음수를 거부하면(`INVALID_CONNECTION_STATUS`·`INVALID_METRIC_VALUE`)
   **구 어댑터 호환 형태**로 한 번 더 적용합니다.

거부된 적용은 어댑터의 **마지막 정상 상태를 덮지 않습니다**(어댑터 계약). 그래서 이 순서는 안전하며,
현 어댑터(`8dc3ce1`)에서는 2단계에서 바로 수용되어 `error`·음수가 잘리지 않습니다.
`attempts` 로 실제 적용 시도 횟수를, `downgradeReasons` 로 무엇을 잃었는지 알립니다.

## 2. 출력 형식 (Office `applySnapshot` 입력)

```json
{
  "interfaceVersion": "1.0.0",
  "connection": {
    "status": "error",
    "contractStatus": "error",
    "checkedAt": "2027-06-15T03:00:00.000Z",
    "compatibility": "adapter",
    "form": { "period": "marker", "connection": "contract", "value": "money" },
    "errorSources": ["kpi", "learning"]
  },
  "metrics": [{
    "scope": "business",
    "sourceId": "revenue",
    "sourceRecordId": "summary",
    "metric": "observed_balance",
    "period": "2027-05",
    "value": -200000,
    "unit": "krw",
    "sourceObservedAt": "2027-06-15T02:00:00.000Z",
    "collectedAt": "2027-06-15T03:00:00.000Z",
    "evidenceRef": null
  }]
}
```

- `interfaceVersion` 는 Office 가 요구하는 `1.x` 입니다.
- `connection.status` 는 어댑터가 받는 값, `connection.contractStatus` 는 **계약 정본 상태**입니다.
  두 값이 다르면 `linkNotes` 에 `CONNECTION_STATUS_TRANSLATED` 가 남습니다(GAP1).
- `connection.form` 은 이 스냅샷이 어떤 형태인지(`period`·`connection`·`value`)를 남깁니다.
- `connection.errorSources` 는 오류 상태인 출처 ID 목록입니다(값·오류 원문 없음).
- `period` 는 **원본이 밝힌 집계 대상 기간**입니다(GAP3). 예: 2027년 5월 원장을 6/15에 조회하면
  `period: "2027-05"`, `sourceObservedAt: 2027-06-15T02:00Z`, `collectedAt: 2027-06-15T03:00Z`.
- `sourceRecordId` 는 `summary` 고정입니다. 브리지가 요약값만 주므로 레코드 단위 ID 가 없습니다.
- `linkNotes`(비파괴 진단)는 스냅샷에 **직렬화되지 않습니다**(`enumerable: false`).

## 3. 지표 대응표 (`OFFICE_METRIC_MAP`)

| scope | sourceId | metric | 브리지 필드 | unit |
| --- | --- | --- | --- | --- |
| business | `blog` | `published` | `businessMetrics().blogPublished` | count |
| business | `crm` | `channel_count` | `businessMetrics().crmChannels` | count |
| business | `kpi` | `tasks_done` | `businessMetrics().tasksDone` | count |
| business | `kpi` | `tasks_verified` | `businessMetrics().tasksVerified` | count |
| business | `revenue` | `observed_balance` | `businessMetrics().observedBalance` | krw |
| personal | `mandalart` | `goals` · `measured_goals` · `overall_progress` | `personalMetrics()` | count · count · score |
| personal | `learning` | `reading_finished` · `study_minutes` | `personalMetrics()` | count · minute |
| personal | `kpi` | `plans` · `evidence` | `personalMetrics()` | count |

새 지표를 만들지 않습니다. 브리지가 이미 내보내는 필드만 옮깁니다.

## 4. 규칙

### 값과 단위 (`value` · `unit`) — GAP2

- 음수 허용은 **단위로만** 판정합니다(`classifyAmount(raw, unit)`).
  허용 목록은 `MONEY_UNITS = ["krw", "원", "usd"]` 이고, 대소문자·앞뒤 공백만 정규화합니다.
- 금액 단위: 유한 음수를 **실측값 그대로** 보냅니다. 예: 적자 잔액 `-200000`. 0 으로 자르지 않습니다.
- 그 밖의 단위(`count`, `min`·`hour`·`sec`, `percent`·`%`, `minute`, `score`, 미등록·누락):
  음수는 값으로 세우지 않고 `value: null` + 진단
  `VALUE_NOT_REPRESENTABLE(reason: "NEGATIVE_NOT_MONEY_UNIT", observedValue)` 로 남깁니다.
- **지표 이름(metric)으로 금액 여부를 추정하지 않습니다.** 판정 함수는 이름을 인자로도 받지 않습니다.
- `null` = 모름, `0` = 실측 0, 음수 = 실제 손실. 셋을 서로 바꾸지 않습니다(`classifyValue`).
- 구 어댑터 호환 형태에서는 금액 음수도 `value: null` + `reason: "ADAPTER_VALUE_RANGE"` 입니다.
- 숫자가 아닌 값은 `null` + `reason: "NOT_A_NUMBER"` 입니다.

### 연결 상태 (`connection.status`) — GAP1

| 브리지 `dataStatus()` | 계약 정본 `contractStatus` | 현 어댑터(`8dc3ce1`) | 구 어댑터(`3db726a`) |
| --- | --- | --- | --- |
| `CONNECTED` | `connected` | `connected` | `connected` |
| `PARTIAL` | `partial` | `partial` | `partial` |
| `DEGRADED` | **`error`** | **`error` 그대로** | `partial` (번역 사실 기록) |
| `NOT_CONNECTED` | `not_connected` | `not_connected` | `not_connected` |

- 현 어댑터는 `error` 를 받고, 장애 중에는 마지막 정상 지표 배열과 각 지표의 `sourceObservedAt` 을
  보존하되 **전체 최신성을 `stale`/`unknown` 으로 낮춥니다**. 그래서 유지된 값이 최신 확정값으로
  노출되지 않습니다. 이 계산은 Office 담당이며 연결 계층은 최신성 필드를 만들지 않습니다.
- 구 어댑터로 내려갈 때만 `partial` 로 옮기고 `contractStatus`·`errorSources`·진단에 원본을 보존합니다.

### 집계 기간 (`period`) — GAP3

- `period` 는 **원본 데이터의 실제 집계 대상 기간**만 씁니다.
  - 출처 행이 집계 기간을 보고하면(`aggregationPeriod`/`period`) 그 라벨.
  - 수익 `observed_balance` 는 그 값이 합산한 원장의 월 라벨. 한 달이면 그 달(`"2027-05"`),
    여러 달이면 단일 기간으로 표현할 수 없으므로 `null`(`reason: "MULTIPLE_SOURCE_PERIODS"`).
  - 그 밖의 요약값(건수·달성률·총계)은 원본이 집계 기간을 밝히지 않으므로 `null`
    (`reason: "SOURCE_PERIOD_NOT_REPORTED"`).
- **`sourceObservedAt`(관측 시각)·`collectedAt`(조회·수집 시각)·`checkedAt`(연결 확인 시각)으로
  기간을 만들지 않습니다.** 관측일·조회일을 집계 기간으로 대체하지 않습니다.
- 확인 불가 시 `null`(미확인)입니다. 어댑터는 기간 문자열이 필요하므로 전달할 때만 고정 표식
  `UNKNOWN_PERIOD("unknown")` 를 식별자 자리에 씁니다. 이 표식은 **집계 기간이 아닙니다**
  (`periodCoverage()` 가 기간으로 세지 않고 `periods` 배열에도 넣지 않습니다).
- `checkedAt`·`collectedAt`·`sourceObservedAt`·`period` 는 서로 다른 사실이며 서로를 대신하지 않습니다.

### 건물 ID (BUILD) — 확정

- 공통 계약 ID 10개: `hq`, `meeting`, `poniq`, `automation`, `revenue`, `learning`, `investment`,
  `cafe`, `residence`, `lifehouse` (`CONTRACT_BUILDING_IDS`).
- 3D(`village.html` BUILDINGS) ID 는 **바꾸지 않습니다.** 경계에서만 옮깁니다:
  `life` → `lifehouse`, 나머지 9개는 같은 ID (`BUILDING_ID_MAP`, `toContractBuildingId()`,
  `toSceneBuildingId()`).
- `cafe`·`residence` 는 별도 실적 연결이 없어 `NO_PERFORMANCE_LINK` 를 유지합니다
  (`buildingPerformanceLink()`). 값 행을 만들지 않습니다.
- 공통 계약 파일의 `buildingMappingStatus` 는 원본이라 여전히 `"pending"` 입니다(수정 금지).
  Data 쪽 매핑표는 `compatibilityReport().buildings.status: "confirmed"` 로 확정 사실을 밝힙니다.

### 미연결·오류 출처

데이터를 실제로 제공하는 출처(`connected`·`manual`)에만 지표 행을 만듭니다.
`not_connected` 출처는 행을 만들지 않고(값 0 과 구분), `error` 출처도 행을 만들지 않으며
`SOURCE_ERROR` 진단과 `errorSources` 에 남깁니다. 전부 미연결이면 `status: "not_connected"` + 빈 목록입니다.

### 최신성 (`freshness`)

Office 어댑터가 `sourceObservedAt` 으로 직접 계산합니다(24시간 기준). 수집 시각으로 만들지 않습니다.
장애(`error`) 중에는 `stale` 이 우선이고, 아니면 `fresh` 대신 `unknown` 입니다(Office `8dc3ce1`).

### 중복 제거

식별자는 `sourceId|sourceRecordId|metric|period` 이고, 같은 식별자는 **가장 최근 `sourceObservedAt`** 이 이깁니다.
`period` 가 원본 집계 기간에서 나오므로, 같은 데이터를 다른 날 다시 조회해도 기간이 흔들리지 않아
행이 늘어나지 않습니다(GAP3-04 회귀 테스트).

### 공개·비공개 경계

- `audience: "public"`(기본)에는 실제 값을 넣지 않습니다. 행은 있어도 `value` 와 `sourceObservedAt` 이 모두 `null` 입니다.
- personal 지표는 `audience: "private"` 이고 브리지 `authorize()` 가 true 일 때만 만들어집니다.
- 수익 월 라벨도 비공개 열람이 허용될 때만 읽습니다(공개 경로에서는 `buildingData` 를 호출하지 않습니다).
- Office 뷰는 `getViewModel({ includePrivate: false })` 가 기본이라 personal 지표는 다시 한 번 제외됩니다(이중 경계).
- 공개 데모는 `PUBLIC_DEMO_FIXTURE` 만 쓰는 조건(F18)을 그대로 따르며, 연결 계층은 `demoData` 를 받지 않습니다.

### 오류 코드 (GAP4)

`pushToOffice` 는 **원시 예외 메시지를 절대 돌려주지 않습니다.**

| 상황 | 코드 |
| --- | --- |
| 어댑터 없음 | `OFFICE_ADAPTER_REQUIRED` |
| 브리지 아님 | `DATA_BRIDGE_INVALID` |
| 브리지 dispose | `DATA_BRIDGE_DISPOSED` |
| 어댑터 dispose 이후 예외 | `DATA_ADAPTER_DISPOSED` |
| 그 밖의 예외·알 수 없는 실패 | `OFFICE_PUSH_FAILED` |
| 어댑터가 고정 코드가 아닌 값을 반환/비객체 반환 | `OFFICE_ADAPTER_INVALID` |
| 잘못된 `compatibility` 값 | `INVALID_COMPATIBILITY` |

어댑터가 돌려준 코드는 `^[A-Z][A-Z0-9_]{2,63}$` 형태일 때만 그대로 전달하고, 아니면 정규화합니다.
`stage`(`options`·`adapter`·`snapshot`·`apply`)로 어느 단계에서 끝났는지 알 수 있습니다.

### 예약 이벤트

`data_integration/source.checked` 는 **예약(비활성)** 그대로입니다. 연결 계층은 이벤트를 등록하지 않고
`subscribe` 도 쓰지 않습니다(`listenerCount()` 0).

## 5. 어댑터 세대와 GAP 처리 상태

| 세대 | 커밋 | `error` 상태 | 음수 | `period` |
| --- | --- | --- | --- | --- |
| reference | `3db726a` | 거부 (`INVALID_CONNECTION_STATUS`) | 전부 거부 (`INVALID_METRIC_VALUE`) | 문자열 필수 |
| current | `8dc3ce1` | **수용**, 장애 중 최신성 하향 | **금액 단위만** 수용 | 문자열 필수 |

| GAP | Data 측 | 근거 | 남은 병목 |
| --- | --- | --- | --- |
| GAP1 연결 오류 상태 | **수정 완료** | `auto` 가 `error` 를 그대로 전달(`8dc3ce1`), 장애 중 마지막 정상 지표·관측 시각 보존은 어댑터가 수행 | 구 사본 `3db726a` 만 `partial` 호환 경로 |
| GAP2 단위 기준 음수 | **수정 완료** | `classifyAmount` + `MONEY_UNITS(krw·원·usd)`, 비금액·미등록 단위 음수는 값으로 세우지 않음 | 구 사본은 금액 음수도 거부 |
| GAP3 집계 기간 | **수정 완료** | 원본 집계 기간만 사용, 미확인 `null`, 표식은 집계 제외 | 어댑터가 기간 문자열 필수 → 전달 시 `unknown` 표식 |
| GAP4 고정 오류 코드 | **수정 완료** | `OFFICE_PUSH_FAILED`·`OFFICE_ADAPTER_INVALID` 등 고정 코드만 반환 | 없음 |
| BUILD 건물 ID | **확정** | 3D `life` → `lifehouse`, 나머지 동일, `cafe`·`residence` `NO_PERFORMANCE_LINK` | 공통 계약 파일 필드는 `pending`(원본 수정 금지) |

## 6. 남은 것 (정직하게)

> 2026-12-01 통합 단계에서 공통 계약은 `integration/docs/SHARED-CONTRACT-FINAL.md` 로 확정되었습니다
> (`buildingMappingStatus: "confirmed"`, `life → lifehouse`). 이 문서의 `pending` 표기는 **Data 모듈 12608d3 동결 상태**를
> 설명하는 것입니다. 동결 해제 시 `SHARED_CONTRACT` 미러를 계약 값으로 함께 갱슰합니다.

| 항목 | 상태 | 이유 |
| --- | --- | --- |
| `period` 미확인 전달 | 어댑터 제약 | 어댑터가 기간 문자열을 요구 → `unknown` 표식. 실제 `null` 전달은 어댑터 확장 필요 |
| 공통 계약 `buildingMappingStatus` | 원본 `pending` | 계약 파일은 채티·곰뎅 원본이라 Data 가 고치지 않음. Data 매핑표는 확정 |
| 출처별 미연결 목록 | 미전달 | Office 스냅샷에 출처 배열이 없음. Data `contractView().buildings[]` 가 담당 |
| 실제 인증·전송 | PENDING | `authorize` 콜백은 프로토타입. 실제 서버 인증은 채티 담당(개발 금지) |
| Office 전체 스택 | 로컬 확인 | `createIntegratedOffice().getVillageView()` 의 `data` 블록까지 추출본으로 확인(커밋된 테스트는 `data` 뷰까지) |

## 7. 실행

```bash
node tests/data/office-link.test.mjs
node tests/data/office-gap.test.mjs
node tests/data/office-integration.test.mjs

# 전체 데이터 회귀(16파일)
for f in tests/data/*.test.mjs; do node "$f" || exit 1; done

# 노드 테스트 러너로 파일 단위 확인
node --test tests/data
```

Office 참조 사본의 출처·blob·sha256 은 `tests/fixtures/office-ref-rc/README.md`(현 어댑터)와
`tests/fixtures/office-ref/README.md`(구 어댑터)에 있습니다. 사본을 손대면 `RC-00`·`FIXTURE-01` 이
실패합니다. 원본이 바뀌면 같은 커밋에서 다시 복사합니다.

Office 전체 스택까지 보려면(커밋하지 않는 로컬 확인):

```bash
mkdir -p /tmp/office-ref && git archive origin/feature/village-office-system | tar -x -C /tmp/office-ref
# /tmp/office-ref/modules/office/integration.mjs 의 createIntegratedOffice 로 시스템을 만들고
# pushToOffice(system.dataBridge, bridge, { audience: 'private' }) → system.getVillageView().data 확인
```

2027-06-15 합성 데이터로 확인한 결과(구 어댑터 기준): `data.status: "partial"`, `freshness: "fresh"`,
`counts.personal: null`, `flags.buildingMappingStatus: "pending"`, `synthetic: true`.
Office 자체 회귀(`tests/contracts/*` + `tests/office/*` 18파일)도 같은 추출본에서 전부 통과했습니다.
현 어댑터(`8dc3ce1`) 기준으로는 `error` 상태가 `status: "error"`·`freshness: "unknown"` 으로 전달되고,
금액 음수가 그대로 남는 것을 `tests/data/office-gap.test.mjs` 가 실사본으로 확인합니다.
