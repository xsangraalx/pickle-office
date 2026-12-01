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
  authenticated: false,       // 비공개 스냅샷은 true일 때만
  kpiContext: { events, plans, evidence },
  learningContext: { sessions, books },
  revenueInput: { ledgerRows },
  blogReport, crmReport,      // 각 모듈이 이미 만든 결과
  registryStatuses,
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

- 공개 스냅샷은 공개 뷰(개수·비율·상태)만 담습니다. 제목·금액·달성률은 없습니다.
- 비공개 스냅샷은 `authenticated: true`가 없으면 `AUTH_REQUIRED`를 돌려줍니다.
- UI에서 숨기는 것은 접근 제어가 아닙니다. 인증 경로가 없으면 비공개 운영 연결은 비활성입니다.

## 6. 실행

```bash
node tests/data/village-bridge.test.mjs
```
