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

## 5. 공개·비공개 경계

- 공개 스냅샷은 **명시적 허용 필드만 새 객체로 다시 만들어** 담습니다.
  외부 모듈의 `public` 객체를 그대로 넘기지 않습니다.
- 비공개 읽기는 `authorize()` 콜백이 `true`를 돌려줄 때만 열립니다.
  `authenticated: true` 같은 boolean은 인증으로 보지 않습니다.
- `authorize`가 없으면 `goalReferences()`는 빈 배열, `businessMetrics()`·`personalMetrics()`는
  `AUTH_REQUIRED`, `subscribe()`는 예외, `pushEvent()`는 `false`입니다.
- UI에서 숨기는 것은 접근 제어가 아닙니다. 신뢰할 수 있는 인증 경계가 없으면
  실제 비공개 데이터 연결은 비활성입니다.

## 5-1. 최신성과 연결 상태

- 최신성은 **원본 기준 시각**(`sourceObservedAt`)으로 판단합니다.
  최근에 수집했다는 이유로 오래된 원본을 `fresh`로 표시하지 않습니다.
- 원본 기준 시각이 없거나 잘못됐거나 미래면 `unknown`입니다.
- 데이터 객체가 있다고 `connected`가 아닙니다. 외부 데이터(블로그·CRM·수익)는
  `connections`에 상태를 명시해야 하며, 명시가 없으면 `manual`입니다.
- `refresh()`로 장시간 실행 중에도 최신성·연결 상태를 다시 계산합니다.

## 5-2. 이벤트 안전장치

- `pushEvent()`는 확정된 6개 타입만 받습니다(미확정 타입은 `pendingEventTypes`).
- 문자열 필드는 64자로 자르고, 코드는 `^[A-Z][A-Z0-9_]{0,40}$`만 통과시킵니다.
- 중복 저장소는 최대 500건이며 오래된 것부터 버립니다.

## 6. 실행

```bash
node tests/data/village-bridge.test.mjs
```
