# OFFICE-INTEGRATION — 통합 진입점과 3D 인터페이스

기준: `feature/village-office-system` · `6a4a436` (Office 통합 기반 동결) · 공통 계약 V1.0 (`contracts/`)
목적: 12/2 "핵심 시스템 통합" 목표 중 **Office 측 통합**을 한 진입점으로 묶고, 3D 화면이 읽을 업무·직원 상태 인터페이스를 고정한다.

원칙(변경 없음): 추가 비용 0원 · main 병합/운영 배포 없음 · 다른 팀 파일 무수정 · 개인정보·인증정보 업로드 없음.

---

## 1. 한 번에 묶기 — `createIntegratedOffice`

```js
import { createIntegratedOffice } from "./modules/office/integration.mjs";

const system = createIntegratedOffice({
  authorizeDecision,          // 승인 결정 권한 어댑터(필수)
  authorizeAction,            // 인수인계 등 행위 권한 어댑터(필수)
  clock: () => Date.now(),    // 선택
  goalRegistry,               // 선택 — 승인된 목표 레지스트리(비공개 데이터셋)
  villageBridgeOptions,       // 선택
  dataBridgeOptions           // 선택
});

system.start();
```

묶이는 모듈:

| 모듈 | 역할 | 노출 |
| --- | --- | --- |
| `tasks.mjs` (OFFICE-01) | 업무 | `taskStore` |
| `staff-status.mjs` (OFFICE-02) | 직원 상태·애니메이션 힌트 | `staffStore` |
| `approvals.mjs` (OFFICE-03) | 승인 | `approvalStore` |
| `notifications.mjs` (OFFICE-04) | 알림 | `notificationStore` |
| `briefing.mjs` (OFFICE-05) | CEO 브리핑 | `briefingService`, `getBriefing()` |
| `handoff.mjs` (OFFICE-06) | 인수인계 | `handoffStore` |
| `activity-log.mjs` (OFFICE-07) | 활동·KPI | `activityLog` |
| `village-bridge.mjs` (OFFICE-08) | 이벤트 조정·스냅샷 | `bridge`, `getSnapshot()` |
| `data-bridge.mjs` (신규) | Data 연결 최소 어댑터 | `dataBridge`, `getDataStatus()` |
| `village-view.mjs` (신규) | 3D 화면용 뷰모델 | `view`, `getVillageView()` |

`integrationStatus` 는 숨기지 않고 그대로 노출한다.

```json
{ "contractVersion": "1.0.0", "dataTransport": "pending",
  "productionAuthorization": false, "persistentStorage": false, "liveAgentConnection": false }
```

---

## 2. 3D 화면 인터페이스 — `getVillageView()`

`system.getVillageView()` 는 **매 호출마다 새 복사본**을 준다(직렬화 가능, 함수 없음). 화면은 이 객체만 읽고, 쓰기는 기존 스토어 API 로만 한다.

합성 예시: [`office-view.sample.json`](./office-view.sample.json) — `node scripts/make-office-view-sample.mjs` 로 재생성(시각 고정).

```json
{
  "schemaVersion": "0.1.0",
  "contractVersion": "1.0.0",
  "mode": "local_prototype",
  "label": "합성 데이터 · 로컬 프로토타입",
  "synthetic": true,
  "generatedAt": "2026-12-01T09:00:00.000Z",
  "revision": 14,
  "characters": [ { "staffId": "gomdeng", "name": "곰뎅 피클", "department": "ceo",
                    "effectiveStatus": "working", "statusLabel": "업무 중",
                    "animationHint": "desk_work", "currentTaskId": null,
                    "buildingId": "hq", "lastReportedAt": "…" } ],
  "offices": [ { "buildingId": "hq", "staffIds": ["gomdeng"], "activeTaskCount": 1 } ],
  "work": { "summary": {}, "tasks": [], "approvals": [], "handoffs": [] },
  "alerts": { "unread": 0, "unresolved": 1, "items": [] },
  "briefing": { "available": true, "private": true, "generatedAt": "…",
                "summary": {}, "topPriorities": [], "additionalPriorityCount": 0 },
  "data": { "status": "connected", "freshness": "fresh", "counts": {}, "metrics": [], "flags": {} },
  "flags": { "mode": "local_prototype", "synthetic": true, "liveAgentConnection": false,
             "persistentStorage": false, "productionAuthorization": false,
             "buildingMappingStatus": "pending" }
}
```

### 필드 규칙

| 필드 | 규칙 |
| --- | --- |
| `characters[].effectiveStatus` | 계약 `staffStatuses` 값만. 보고가 없거나 오래되면 `unknown` |
| `characters[].animationHint` | 상태 → 동작 매핑(`desk_work`·`reading`·`meeting`·`waiting`·`idle_activity`·`blocked`·`rest`·`return_home`·`offline`·`neutral`). **애니메이션 자체는 증거가 아니다** |
| `characters[].buildingId` | 보고된 값 그대로. 형식(`^[a-z][a-z0-9_]{0,31}$`)이 어긋나면 `null`. **추측 금지** |
| `offices` | `buildingId` 로 묶은 직원·진행 업무 수. 보고된 건물만 나타난다 |
| `work.tasks` | 진행·종료 포함 최대 200건. `title` 은 넣지 않는다(화면에 필요하면 스토어에서 직접) |
| `alerts.items` | 미해소 알림 최대 10건. `id`·`type`·`priority`·`taskId`·`staffId`·`createdAt` 만 |
| `briefing` | 요약과 상위 항목 제목까지. `private: true` — 공개 저장소·공개 RTDB 에 저장 금지 |
| `data` | Data 어댑터의 public 뷰(개인 지표 제외) |
| `flags.synthetic` | 항상 `true`. 화면은 `label` 을 함께 표시해 실제 업무로 오인되지 않게 한다 |

구독: `system.view.subscribe(view => …)` — 브리지 이벤트마다 새 뷰를 받는다. 타이머는 하나만 두고, 화면을 닫을 때 해제한다(계약: 60초 + 가시성 갱신, 백그라운드 실행 보장 없음).

---

## 3. Data 어댑터 — `data-bridge.mjs`

Data(꼬미 담당) → Office 로 넘어오는 **스냅샷 한 장**을 검증해 보관한다. 네트워크·저장·DOM 없음.

```js
system.dataBridge.applySnapshot({
  interfaceVersion: "1.0.0",                       // 1.x 필수
  connection: { status: "connected", checkedAt: "2026-12-01T08:55:00.000Z" },
  metrics: [{
    scope: "business",                            // business | personal
    sourceId: "naver_blog", sourceRecordId: "r1",  // 식별자(영숫자 . _ : -)
    metric: "visitors", period: "2026-11-30",
    value: 120,                                    // 유한한 수 또는 null(모름) · 금액 단위(krw·원·USD)만 음수 허용
    unit: "count",
    sourceObservedAt: "2026-12-01T08:30:00.000Z",  // 원천 관측 시각
    collectedAt: "2026-12-01T08:55:00.000Z",       // 수집 시각(관측 시각과 별개)
    evidenceRef: null
  }]
});
```

### 검증 규칙 (실패 시 이전 정상 스냅샷 유지)

| 규칙 | 코드 |
| --- | --- |
| 스냅샷 객체 아님 | `DATA_SNAPSHOT_REQUIRED` |
| `interfaceVersion` 이 `1.x` 아님 | `INTERFACE_VERSION_MISMATCH` |
| 연결 상태가 `not_connected`·`connected`·`partial`·`error` 아님 | `INVALID_CONNECTION_STATUS` |
| `checkedAt` 형식 오류 | `INVALID_CHECKED_AT` |
| 스코프가 `business`·`personal` 아님 | `INVALID_METRIC_SCOPE` |
| `sourceId`·`sourceRecordId`·`metric`·`period` 누락/형식 오류 | `INVALID_METRIC_IDENTITY` |
| `value` 가 null·유한한 수 아님(문자열·NaN·Infinity) 이거나, 금액 단위가 아닌데 음수 | `INVALID_METRIC_VALUE` |
| 관측·수집 시각 형식 오류 | `INVALID_METRIC_TIMESTAMP` |
| `net`·`tax` 계열인데 증거·실측값·관측시각 없음 | `ESTIMATE_REQUIRES_EVIDENCE` |
| 지표 500건 초과 | `METRIC_LIMIT_EXCEEDED` |
| `dispose()` 이후 호출 | `DATA_ADAPTER_DISPOSED` |

그 외 계약 준수:

- **null 은 모름, 0 은 실측 0** — 서로 바꾸지 않는다.
- **GAP2 — 음수는 금액 단위에서만 실측값이다** — 단위 기준 허용 목록(`MONEY_UNITS`: `krw`·`원`·`usd`, 대소문자·앞뒤 공백 무시)의 금액 지표는 취소·차감·손실 같은 음수를 0 으로 자르거나 거부하지 않는다. `count`·`min`·`hour`·`sec`·`percent`·`%` 와 미등록 단위의 음수는 `INVALID_METRIC_VALUE` 로 거부하며, 지표 이름(`metric`)만으로 금액 여부를 추정하지 않는다. `null`(모름)과 `0`(실측 0) 구분은 그대로다. 다만 `net`·`tax` 계열의 증거 요구 원칙은 유지한다(증거·실측값·관측시각 없으면 `ESTIMATE_REQUIRES_EVIDENCE`).
- **GAP1 — 장애 중 지표** — 생산자가 `error` 를 보고하고 지표를 싣지 않으면 마지막 정상 지표를 유지하되, 각 지표의 `sourceObservedAt` 과 지표별 최신성은 그대로 보존한다(`appliedAt` 만 갱신). 장애 중 전체 최신성은 `fresh` 로 표시하지 않고 `unknown`(미확인)으로 낮추며, 과거 값을 새로운 실적으로 집계하지 않는다. 정상 보고가 오면 `CONNECTION_ERROR` 표시가 해제된다.
- **GAP1 — error 연결 상태는 보존된다** — 생산자가 보고한 `error` 는 적용되어 뷰(`data.status`)·브리핑(`businessMetrics.status`)에 그대로 드러나고, 정상 보고가 오기 전까지 다른 상태로 덮이지 않는다. 장애 보고에 지표가 없으면 마지막 정상 지표를 지우지 않고 `notes` 에 `CONNECTION_ERROR` 를 남긴다.
- 중복은 `sourceId|sourceRecordId|metric|period` 로 제거하고, **가장 최근 `sourceObservedAt` 이 이긴다**.
- 연결(`status`)과 신선도(`freshness`)는 별개다. 신선도 기준 24시간(`freshnessLimitMs`).
- 개인 스코프는 `getViewModel()` 기본값에서 제외(`counts.personal: null`). `includePrivate: true` 는 로컬 전용.
- 진단은 고정 코드만 남기고 원문 payload 를 보관하지 않는다(`getDiagnostics()`).
- `dispose()` 는 종결 — 재사용하지 않는다.
- 계약의 `data_integration/source.checked` 는 **예약(비활성)** 상태 그대로다. 어댑터는 이벤트를 등록하지 않고 `applySnapshot` 호출로만 동작한다.

브리핑 연결: `businessMetrics.status` / `freshness` / `metricCount` / `lastUpdatedAt` 에 어댑터 상태가 반영된다. **금액은 추정하지 않는다**(`monthlyRevenue` 등은 `null` 유지).

---

## 4. 테스트

```bash
# 신규
node tests/office/data-bridge.test.mjs
node tests/office/office-integration.test.mjs

# 기존 회귀 전체(18개)
for f in tests/contracts/*.mjs tests/office/*.mjs; do node "$f" || echo "FAIL $f"; done
```

`office-integration.test.mjs` 가 확인하는 것:
INT-01 업무→승인→알림→브리핑→뷰 한 흐름 · INT-02 승인 결정 후 알림 해소·중복 없음 ·
INT-03 Data 연결이 브리핑·뷰·진단에 동일 반영 · INT-04 건물 ID 추측 금지 ·
INT-05 public 뷰 경계(상태 unknown, 업무·알림 미노출) · INT-06 뷰 복사본 · INT-07 예약 이벤트 비활성.

---

## 5. 아직 남은 것 (정직하게)

- **실제 인증·전송**: 서버 측 권한·Data 전송은 `pending`. 콜백만으로 운영 인증이 되지 않는다.
- **영속 저장**: 메모리 스토어만. 새로고침하면 초기화된다.
- **건물 ID**: 계약 `buildingIds` 는 잠정 매핑 대상. 실제 3D ID 확인 전까지 `buildingMappingStatus: "pending"`.
- **Data 인터페이스 확정**: 꼬미 모듈의 최종 필드와 1:1 대조는 아직. 위 스냅샷 형식이 잠정 기준이며, 차이가 확인되면 어댑터에서 흡수한다.
