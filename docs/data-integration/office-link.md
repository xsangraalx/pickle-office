# Data → Office 연결 계층 (DATA-TO-OFFICE / INTEGRATION-QA)

기준 커밋: `e2dbb24` (`feature/village-data-integration`) · Office 기준: `feature/village-office-system` `3db726a` (OFFICE-INTEGRATION)

Data 브리지(`modules/data/village-bridge.mjs`, 꼬미)의 읽기 전용 결과를 Office 통합 어댑터
(`modules/office/data-bridge.mjs`, 곰뎅)가 받는 **스냅샷 한 장**으로 옮기는 최소 연결 계층입니다.

- 코드: `modules/data/office-link.mjs`
- 단위 테스트: `tests/data/office-link.test.mjs` (20그룹)
- 통합 테스트: `tests/data/office-integration.test.mjs` (17그룹)
- Office 참조 사본: `tests/fixtures/office-ref/` (무수정, sha256 검사)

원칙: 다시 계산하지 않음 · 네트워크·저장·DOM 없음 · 이벤트 등록 없음 · Office·계약·Village 파일 무수정 ·
합성 데이터만 · 추가 비용 0원.

## 1. 사용법

```js
import { createVillageDataBridge } from "./modules/data/village-bridge.mjs";
import { pushToOffice } from "./modules/data/office-link.mjs";
import { createDataBridgeAdapter } from "./modules/office/data-bridge.mjs";

const bridge = createVillageDataBridge({ /* 승인된 데이터셋·리포트 */ });
const adapter = createDataBridgeAdapter({ clock: () => Date.now() });

const pushed = pushToOffice(adapter, bridge, { clock: () => Date.now(), audience: "private" });
// pushed: { accepted, code, snapshot, result }

adapter.getViewModel({ includePrivate: false });   // 3D 화면이 읽는 `data` 블록
```

- `toOfficeSnapshot(bridge, { clock, audience })` — 스냅샷만 만듭니다. `audience` 기본값은 `public`.
- `pushToOffice(adapter, bridge, options)` — 만들고 적용합니다. 브리지·어댑터 상태 문제로는 **예외를 던지지 않고**
  `{ accepted: false, code }` 를 돌려줍니다.
- `compatibilityReport()` — 양쪽 인터페이스 대조표(값 없음, 규칙만).

## 2. 출력 형식 (Office `applySnapshot` 입력)

```json
{
  "interfaceVersion": "1.0.0",
  "connection": { "status": "partial", "checkedAt": "2027-06-15T03:00:00.000Z" },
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
- `period` 는 **Asia/Seoul 달력 날짜**(검사 시각 기준)입니다. 같은 날 다시 보내면 같은 식별자가 되어 중복으로 합쳐집니다.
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

### 값 (`value`)
- `null` = 모름, `0` = 실측 0. 서로 바꾸지 않습니다.
- Office 어댑터는 `null` 또는 **0 이상의 유한한 수**만 받습니다.
- 음수(예: 수익 잔액 마이너스)는 옮길 수 없으므로 `null` 로 두고 `VALUE_NOT_REPRESENTABLE` 진단을 남깁니다.
  **0 으로 바꾸지 않습니다.**

### 연결 상태 (`connection.status`)
| 브리지 `dataStatus()` | Office `connection.status` |
| --- | --- |
| `CONNECTED` | `connected` |
| `PARTIAL` | `partial` |
| `DEGRADED` | `partial` |
| `NOT_CONNECTED` | `not_connected` |

Office 어댑터의 허용값은 `not_connected`·`connected`·`partial` 세 가지뿐입니다.
공통 계약의 `error` 는 받지 않으므로 `DEGRADED` 를 `partial` 로 옮깁니다(`CONNECTION_STATUS_GAP`).

### 미연결 출처
데이터를 실제로 제공하는 출처(`connected`·`manual`)에만 지표 행을 만듭니다.
`not_connected`·`error` 출처는 **행을 만들지 않습니다**(값 0 과 구분). 전부 미연결이면
`connection.status: "not_connected"` + 빈 목록입니다.

### 최신성 (`freshness`)
Office 어댑터가 `sourceObservedAt` 으로 직접 계산합니다(24시간 기준).
브리지의 출처별 관측 시각을 그대로 넘기므로, 오래된 관측은 Office 에서도 `stale` 이 됩니다.
관측 시각이 없으면 `unknown` 입니다. 수집 시각(`collectedAt`)으로 최신성을 만들지 않습니다.

### 중복 제거
식별자는 `sourceId|sourceRecordId|metric|period` 이고, 같은 식별자는 **가장 최근 `sourceObservedAt`** 이 이깁니다.
한 스냅샷 안에서는 연결 계층이 먼저 합치고, Office 어댑터가 같은 규칙으로 한 번 더 확인합니다.

### 공개·비공개 경계
- `audience: "public"`(기본)에는 실제 값을 넣지 않습니다. 행은 있어도 `value` 와 `sourceObservedAt` 이 모두 `null` 입니다.
- personal 지표는 `audience: "private"` 이고 브리지 `authorize()` 가 true 일 때만 만들어집니다.
- Office 뷰는 `getViewModel({ includePrivate: false })` 가 기본이라 personal 지표는 다시 한 번 제외됩니다(이중 경계).
- 공개 데모는 `PUBLIC_DEMO_FIXTURE` 만 쓰는 조건(F18)을 그대로 따르며, 연결 계층은 `demoData` 를 받지 않습니다.

### 예약 이벤트·건물 ID
- `data_integration/source.checked` 는 **예약(비활성)** 그대로입니다. 연결 계층은 이벤트를 등록하지 않고
  `subscribe` 도 쓰지 않습니다(`listenerCount()` 0).
- 3D 건물 ID 매핑은 포로리 확정 전까지 **PENDING** 입니다. 스냅샷·뷰에 `buildingId` 를 만들지 않습니다.

## 5. 남은 것 (정직하게)

| 항목 | 상태 | 이유 |
| --- | --- | --- |
| Office 연결 상태 `error` | GAP | Office 어댑터 허용값 아님 → `partial` 로 대체. 계약·어댑터 양쪽 확정 필요 |
| 음수 값(수익 잔액 등) | GAP | 어댑터 규칙(`value >= 0`)에 없음 → `null` + 진단 |
| 출처별 미연결 목록 | 미전달 | Office 스냅샷에 출처 배열이 없음. Data `contractView().buildings[]` 가 담당 |
| 지표 기간 | 일 단위 | 브리지가 월·일 구분 값만 주고, 요약 지표는 "검사일 기준"이 가장 정직함 |
| 실제 3D 건물 ID | PENDING | 포로리 확정 ID 대기 |
| 실제 인증·전송 | PENDING | `authorize` 콜백은 프로토타입. 서버 인증 없음 |
| Office 전체 스택 | 로컬 확인 | `createIntegratedOffice().getVillageView()` 의 `data` 블록까지 원본 브랜치 추출본으로 확인함(커밋된 테스트는 `data` 뷰까지). 사본에는 스토어가 없어 상시 재현 대상은 아님 |

## 6. 실행

```bash
node tests/data/office-link.test.mjs
node tests/data/office-integration.test.mjs

# 전체 데이터 회귀(15파일)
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
