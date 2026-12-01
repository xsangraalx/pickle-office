# Data → Office 연결 계층 (DATA-TO-OFFICE / GAP1~4)

기준 커밋: `dca8047` + GAP1~4 수정 (`feature/village-data-integration`) · Office 기준: `feature/village-office-system` `3db726a` (OFFICE-INTEGRATION)

Data 브리지(`modules/data/village-bridge.mjs`, 꼬미)의 읽기 전용 결과를 Office 통합 어댑터
(`modules/office/data-bridge.mjs`, 곰뎅)가 받는 **스냅샷 한 장**으로 옮기는 최소 연결 계층입니다.

- 코드: `modules/data/office-link.mjs` (v1.1.0)
- 단위 테스트: `tests/data/office-link.test.mjs` (20그룹)
- GAP1~4 검증: `tests/data/office-gap.test.mjs` (23그룹)
- 통합 테스트: `tests/data/office-integration.test.mjs` (17그룹)
- Office 참조 사본: `tests/fixtures/office-ref/` (무수정, sha256 검사)

원칙: 다시 계산하지 않음 · 네트워크·저장·DOM 없음 · 이벤트 등록 없음 · Office·계약·Village 파일 무수정 ·
합성 데이터만 · 추가 비용 0원.

## 1. 사용법

```js
import { createVillageDataBridge } from "./modules/data/village-bridge.mjs";
import { pushToOffice, toOfficeSnapshot } from "./modules/data/office-link.mjs";
import { createDataBridgeAdapter } from "./modules/office/data-bridge.mjs";

const bridge = createVillageDataBridge({ /* 승인된 데이터셋·리포트 */ });
const adapter = createDataBridgeAdapter({ clock: () => Date.now() });

const pushed = pushToOffice(adapter, bridge, { clock: () => Date.now(), audience: "private" });
// pushed: { accepted, code, compatibility, downgraded, downgradeReasons, stage, snapshot, result }

// 계약 값 그대로를 보고 싶을 때(어댑터 준비 전에는 적용되지 않는 형태)
const faithful = toOfficeSnapshot(bridge, { clock: () => Date.now(), audience: "private", compatibility: "contract" });

adapter.getViewModel({ includePrivate: false });   // 3D 화면이 읽는 `data` 블록
```

- `toOfficeSnapshot(bridge, { clock, audience, compatibility })` — 스냅샷만 만듭니다.
  `audience` 기본값 `public`, `compatibility` 기본값 `adapter`(현 어댑터가 받는 형태).
- `pushToOffice(adapter, bridge, options)` — 만들고 적용합니다. 브리지·어댑터 상태 문제로는 **예외를 던지지 않고**
  고정 코드만 돌려줍니다. `compatibility` 기본값 `auto`.
- `officeAdapterBlockers(snapshot)` — 현 어댑터가 받지 못하는 부분을 적용 전에 찾습니다.
- `compatibilityReport()` — 양쪽 인터페이스 대조표와 GAP1~4 처리 상태(값 없음, 규칙만).

### 전달 형태 3가지 (`compatibility`)

| 값 | 뜻 |
| --- | --- |
| `contract` | 공통 계약 값 그대로. 오류 상태 `error`, 실제 음수, 미확인 기간 `null` 포함. **현 어댑터는 적용을 거부합니다.** |
| `adapter` | 현 Office 어댑터가 받는 형태로만 옮깁니다. 옮긴 사실은 `connection.contractStatus`·`linkNotes` 에 남습니다. |
| `auto` | `pushToOffice` 기본값. 계약 스냅샷을 그대로 넣을 수 있으면 그대로, 거부될 부분이 있으면 `adapter` 형태로 옮겨 넣고 `downgraded: true` + `downgradeReasons` 로 알립니다. |

`auto` 는 **계약 스냅샷을 먼저 만들고** `officeAdapterBlockers()` 로 미리 점검합니다.
실패할 적용을 일부러 시도하지 않으므로 어댑터의 `rejectedCount` 를 오염시키지 않습니다.

## 2. 출력 형식 (Office `applySnapshot` 입력)

```json
{
  "interfaceVersion": "1.0.0",
  "connection": {
    "status": "partial",
    "contractStatus": "error",
    "checkedAt": "2027-06-15T03:00:00.000Z",
    "compatibility": "adapter",
    "errorSources": ["kpi", "learning"]
  },
  "metrics": [{
    "scope": "business",
    "sourceId": "blog",
    "sourceRecordId": "summary",
    "metric": "published",
    "period": "2027-06-15",
    "value": 12,
    "unit": "count",
    "sourceObservedAt": "2027-06-15T02:00:00.000Z",
    "collectedAt": "2027-06-15T03:00:00.000Z",
    "evidenceRef": null
  }]
}
```

- `interfaceVersion` 는 Office 가 요구하는 `1.x` 입니다.
- `connection.status` 는 어댑터가 받는 값, `connection.contractStatus` 는 **계약 정본 상태**입니다.
  두 값이 다르면 `linkNotes` 에 `CONNECTION_STATUS_TRANSLATED` 가 남습니다(GAP1).
- `connection.errorSources` 는 오류 상태인 출처 ID 목록입니다(값·오류 원문 없음).
- `period` 는 **그 값이 가리키는 관측 시점의 Asia/Seoul 날짜**입니다. 조회 시각으로 만들지 않습니다(GAP3).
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

### 값 (`value`) — GAP2
- `null` = 모름, `0` = 실측 0, **음수 = 실제 손실**. 셋을 서로 바꾸지 않습니다(`classifyValue`).
- `compatibility: "contract"` 는 음수를 **그대로** 보냅니다. 예: 적자 잔액 `-200000`.
- `compatibility: "adapter"` 는 현 어댑터가 음수를 받지 않으므로 `value: null` 로 두되,
  진단에 `VALUE_NOT_REPRESENTABLE` + `observedValue: -200000` + `observedKind: "negative"` 를 남깁니다.
  **0 으로 바꾸지 않고, 손실을 숨기지도 않습니다.**
- 숫자가 아닌 값은 `null` + `observedKind: "not_a_number"` 입니다.

### 연결 상태 (`connection.status`) — GAP1
| 브리지 `dataStatus()` | 계약 정본 `contractStatus` | 현 어댑터 `status` |
| --- | --- | --- |
| `CONNECTED` | `connected` | `connected` |
| `PARTIAL` | `partial` | `partial` |
| `DEGRADED` | **`error`** | `partial` (어댑터 병목, 번역 사실 기록) |
| `NOT_CONNECTED` | `not_connected` | `not_connected` |

공통 계약의 연결 상태는 `not_connected`·`connected`·`partial`·`error` 네 가지이고,
브리지 `DEGRADED` 는 계약에서 `error` 입니다. 현 Office 어댑터는 `error` 를 받지 않으므로
`adapter` 형태에서는 `partial` 로 전달하되, `contractStatus`·`errorSources`·진단에 원본을 보존합니다.
어댑터가 `error` 를 받게 되면 `ADAPTER_LIMITS` 를 갱신하는 것으로 `auto` 가 계약 스냅샷을 그대로 보냅니다.

### 집계 기간 (`period`) — GAP3
- `period` = `sourceObservedAt` 의 서울 날짜. **`checkedAt`(조회 시각)으로 만들지 않습니다.**
- 관측 시각이 없으면 확인 불가이므로 `null` 입니다. 어댑터는 `period` 가 문자열이어야 하므로
  `adapter` 형태에서만 고정 표식 `UNKNOWN_PERIOD("unknown")` 를 식별자 자리에 씁니다. 날짜를 만들지 않습니다.
- `checkedAt`(연결 확인 시각)·`collectedAt`(수집 시각)·`sourceObservedAt`(출처 관측 시각)·`period`(집계 기간)는
  서로 다른 사실이며 서로를 대신하지 않습니다.

### 미연결·오류 출처
데이터를 실제로 제공하는 출처(`connected`·`manual`)에만 지표 행을 만듭니다.
`not_connected` 출처는 행을 만들지 않고(값 0 과 구분), `error` 출처도 행을 만들지 않으며
`SOURCE_ERROR` 진단과 `errorSources` 에 남깁니다. 전부 미연결이면 `status: "not_connected"` + 빈 목록입니다.

### 최신성 (`freshness`)
Office 어댑터가 `sourceObservedAt` 으로 직접 계산합니다(24시간 기준). 수집 시각으로 만들지 않습니다.

### 중복 제거
식별자는 `sourceId|sourceRecordId|metric|period` 이고, 같은 식별자는 **가장 최근 `sourceObservedAt`** 이 이깁니다.
`period` 가 관측 시점에서 나오므로, 같은 데이터를 다음 날 다시 조회해도 기간이 흔들리지 않아
행이 늘어나지 않습니다(GAP3 회귀 테스트 `GAP3-04`).

### 공개·비공개 경계
- `audience: "public"`(기본)에는 실제 값을 넣지 않습니다. 행은 있어도 `value` 와 `sourceObservedAt` 이 모두 `null` 입니다.
- personal 지표는 `audience: "private"` 이고 브리지 `authorize()` 가 true 일 때만 만들어집니다.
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

### 예약 이벤트·건물 ID
- `data_integration/source.checked` 는 **예약(비활성)** 그대로입니다. 연결 계층은 이벤트를 등록하지 않고
  `subscribe` 도 쓰지 않습니다(`listenerCount()` 0).
- 3D 건물 ID 매핑은 포로리 확정 전까지 **PENDING** 입니다. 스냅샷·뷰에 `buildingId` 를 만들지 않습니다.

## 5. GAP1~4 처리 상태

| GAP | Data 측 | 근거 | 남은 병목(어댑터) |
| --- | --- | --- | --- |
| GAP1 연결 오류 상태 | **수정 완료** | `contractStatus`·`errorSources`·`CONNECTION_STATUS_TRANSLATED` 로 원본 보존, `compatibility: "contract"` 는 `error` 그대로 | 어댑터가 `error` 거부 → `DATA_ERROR.INVALID_CONNECTION_STATUS` |
| GAP2 음수 금액 | **수정 완료** | 계약 형태는 음수 그대로, 어댑터 형태는 `null` + `VALUE_NOT_REPRESENTABLE(observedValue)` 로 손실 보존 | 어댑터 `value >= 0` 규칙 → `DATA_ERROR.INVALID_METRIC_VALUE` |
| GAP3 집계 기간 | **수정 완료** | `period`=관측 시점의 서울 날짜, 미확인은 `null`, 조회 시각 미사용 | 어댑터가 `period` 문자열 필수 → 전달 시 `unknown` 표식 |
| GAP4 고정 오류 코드 | **수정 완료** | `OFFICE_PUSH_FAILED`·`OFFICE_ADAPTER_INVALID` 등 고정 코드만 반환 | 없음 |

곰뎅(Office) 쪽 할 일: `error` 상태 수용, 금액 지표 음수 허용 범위 정의(건수·시간·달성률은 기존 기준 유지).
어댑터가 준비되면 `ADAPTER_LIMITS` 를 갱신하면 `auto` 가 자동으로 계약 스냅샷을 그대로 보냅니다.

## 6. 남은 것 (정직하게)

| 항목 | 상태 | 이유 |
| --- | --- | --- |
| Office 연결 상태 `error` 수용 | 어댑터 병목 | 계약·어댑터 양쪽 확정 필요. Data 는 보존·전달 준비 완료 |
| 음수 값 수용 | 어댑터 병목 | 어댑터 규칙(`value >= 0`) 확장 필요. Data 는 보존·전달 준비 완료 |
| `period` 미확인 전달 | 어댑터 병목 | 어댑터가 기간 문자열을 요구 → `unknown` 표식. `null` 전달은 어댑터 확장 후 |
| 출처별 미연결 목록 | 미전달 | Office 스냅샷에 출처 배열이 없음. Data `contractView().buildings[]` 가 담당 |
| 실제 3D 건물 ID | PENDING | 포로리 확정 ID 대기 |
| 실제 인증·전송 | PENDING | `authorize` 콜백은 프로토타입. 서버 인증 없음 |
| Office 전체 스택 | 로컬 확인 | `createIntegratedOffice().getVillageView()` 의 `data` 블록까지 원본 브랜치 추출본으로 확인함(커밋된 테스트는 `data` 뷰까지) |

## 7. 실행

```bash
node tests/data/office-link.test.mjs
node tests/data/office-gap.test.mjs
node tests/data/office-integration.test.mjs

# 전체 데이터 회귀(16파일)
for f in tests/data/*.test.mjs; do node "$f" || exit 1; done
```

Office 참조 사본은 `tests/fixtures/office-ref/README.md` 에 출처 커밋·blob·sha256 이 있습니다.
사본을 손대면 `FIXTURE-01` 이 실패합니다. 원본이 바뀌면 같은 커밋에서 다시 복사합니다.

Office 전체 스택까지 보려면(커밋하지 않는 로컬 확인):

```bash
mkdir -p /tmp/office-ref && git archive origin/feature/village-office-system | tar -x -C /tmp/office-ref
# /tmp/office-ref/modules/office/integration.mjs 의 createIntegratedOffice 로 시스템을 만들고
# pushToOffice(system.dataBridge, bridge, { audience: 'private' }) → system.getVillageView().data 확인
```

2027-06-15 합성 데이터로 확인한 결과: `data.status: "partial"`, `freshness: "fresh"`,
`counts.personal: null`, `flags.buildingMappingStatus: "pending"`, `synthetic: true`.
Office 자체 회귀(`tests/contracts/*` + `tests/office/*` 18파일)도 같은 추출본에서 전부 통과했습니다.
