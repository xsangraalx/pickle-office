# VILLAGE-NIGHT-G — AI Village 경영·전략 시스템

- 브랜치: `feature/village-strategy-management`
- 분기 기준: `origin/feature/village-final-integration` @ `ceabad5` (VILLAGE-V1.2-P P1 통합본의 원본 트리)
- 성격: **독립 모듈**. 포로리 V1.2 통합 파일(`modules/p1/*`, `js/village-final*`, `preview-rc1/*`)을 수정하지 않았습니다.
- 비용: 0원. 외부 발송·계약·결제·투자 실행·권한 변경 0건.
- 범위 제외(지시대로 재개하지 않음): 캐릭터 디자인, 수익 데이터 세부 정합성 감사, 기존 수식 수정, 원본 시트 개편.

## 1. 4개 모듈

| 모듈 | 파일 | 붙는 자리 | 핵심 |
| --- | --- | --- | --- |
| 사업 기회 관리센터 | `modules/strategy/opportunities.mjs` | 본사 오피스 `hq` | 5분류·8필드·비교 점수, 실제/AI 추천 분리 |
| 의사결정 기록장 | `modules/strategy/decisions.mjs` | CEO 집무실 `hq` CEO 화면 | 배경·대안·예상/실제 결과·30/90일 회고·연결, 과거 결정 생성 금지 |
| AI CEO 전략 자문 | `modules/strategy/advisory.mjs` | `hq` 요약 + CEO 화면 전체 | 9개 항목, 꼬미 K3 신호 재사용, 브리핑 중복 실행 없음 |
| 경제적 자유 시뮬레이터 | `modules/strategy/freedom.mjs` | 수익관리센터 `revenue` | 꼬미 K3 계산 위임, 6지표 + 3시나리오, 실제/가정 분리, 꼬미 V1.2 형식 호환 |

조립은 `modules/strategy/view.mjs` 의 `buildStrategyView(dataset, context)` 하나로 끝납니다.

## 2. 가장 중요한 계약 — 실제값과 AI 제안을 섞지 않는다

모든 레코드는 `origin` 을 답니다.

| origin | 뜻 | 규칙 |
| --- | --- | --- |
| `actual` | 실제 기록(시트·메일·업무 기록·사용자 결정) | 근거 참조(`source_link` 또는 `evidence[]`) **필수**. 없으면 오류로 보고 화면에 올리지 않음 |
| `derived` | 실제 기록을 규칙으로 계산 | 값이 아니라 계산 결과임을 표시 |
| `ai_recommended` | 규칙 엔진·AI 제안 | 외부 원본 링크를 가질 수 없음. `executable: false` — 승인 전 실행 금지 |
| `assumption` | 시뮬레이션 가정값 | 실제값과 같은 합계로 더하지 않음 |

- `revenue-freedom.json` 처럼 숫자가 오가는 입력은 **최상위 맨 숫자를 거부**합니다(`REVENUE_FREEDOM_BASIS_UNDECLARED`). 숫자는 `actual`·`assumptions`·`scenarios` 중 한 구역에만.
- 의사결정 기록장은 `actual` 에 결정일과 근거가 없으면 거부합니다(`DECISION_DATE_REQUIRED`·`DECISION_EVIDENCE_REQUIRED`). AI 제안은 결정일·실제 결과를 가질 수 없습니다(`DECISION_PROPOSAL_HAS_DATE`·`DECISION_PROPOSAL_HAS_RESULT`).
- 자문의 "보류·중단 제안"은 결정 기록장에 자동으로 들어가지 않습니다. `proposalFromAdvice()` 로도 `ai_proposal` 로만 남습니다.

## 3. 재사용한 것 (중복 구현 금지)

| 재사용 대상 | 경로 | 쓰는 곳 |
| --- | --- | --- |
| 꼬미 K3 자유 계산 | `integration/daily-ops/freedom-simulator.mjs#calculateFreedomMetrics` | 경제적 자유 6지표(월급 대체율·생활비 충당률·시간당 수익·실제/가정 구분) |
| 꼬미 K3 전략 신호 | 같은 파일 `#buildCeoAdvisorySignals` | 수익 감소·마감 임박·키워드 순위 하락 신호 |
| 공통 계약 | `contracts/shared-contract.mjs` | 직원 ID(별칭 흡수)·상태 어휘·목표 ID 패턴·`parseGoalId` |
| 기존 브리핑 **결과** | `integration/daily-ops/briefing.mjs` / `modules/office/briefing.mjs` 의 출력 | `fromBriefing(briefing)` 로 소비. **import 하지 않음** |

브리핑 중복 실행 방지 방식:

1. 이 모듈은 브리핑 빌더를 import 하지 않습니다(테스트가 소스에서 확인).
2. 브리핑은 이미 만들어진 결과만 `input.briefing` 으로 받습니다. `view.briefing.builderCalled === false`.
3. 같은 입력이면 `createAdvisoryService` 가 마지막 결과를 재사용합니다(`execution.mode: "reused"`, `stats().computations` 증가 없음). 입력 서명은 키 순서에 흔들리지 않는 정규화 문자열의 djb2 해시입니다.

## 4. 사업 기회 관리센터

- 분류 5종: 공동구매 제안 / 광고·협찬 제안 / 마케팅 대행 문의 / 신규 사업 아이디어 / 제휴·협업 기회
- 필드: 예상 수익(`expected_revenue`) · 투입 시간(`estimated_hours`) · 초기 비용(`initial_cost`) · 반복 수익 가능성(`recurring_potential`) · 진행 상태(`status`) · 마감일(`due`) · 담당자(`owner`) · 원본 링크(`source_link`)
- 파생: 순이익·시간당 이익·ROI·D-day·비교 점수. 금액·시간이 없으면 **null** 이고 점수에서 빠집니다(0으로 깎지 않음).
- 담당자는 공통 계약 직원 ID 로 정규화합니다(`kkoomi` → `kkomi`). 모르는 이름은 경고만 남기고 원문을 보존합니다.
- 실제 원본 매핑: `source-map.mjs`
  - `2026 블로그 운영 현황` › `3. 공동구매`·`4. 기자단`·`2. 방문`
  - 다원 손해사정 대행
  - `pickle-ops` `campaigns/latest.json`
  - 지메일 제안 메일(제목·링크만)
  - 헤더 이름은 별칭 목록으로 찾고, 못 찾으면 `HEADER_MISSING` 경고를 남깁니다. 시트 ID는 코드에 없습니다(수집기가 런타임에 넘김).
  - **실제 헤더 확인(2026-12-03, 읽기 전용)**: `3. 공동구매` 3행은 `B 번호 · C 채널 · D 수락 · E 시작 · F 종료 · G 수령 · H 작성 · I 유형 · J 제품명 · K 가이드 링크 · L 판매 링크 · M CRM링크 · N 키워드 · O 공구혜택 · P 제공내역 · Q 제품가격 · R 수수료율 · S 광고비 · T 판매가격 · U 판매수량 · V 정산금액` 이고, `4. 기자단` 4행은 `… J 타이틀 · K URL · L 담당자 · M 입금자명 · N 금액 · O 입금일 · P 비고` 입니다. 이 순서로 매핑을 검증했고 테스트에 고정했습니다.
  - 정산금액(V)은 **정산 결과**이므로 `expected_revenue` 로 쓰지 않습니다(`settled_revenue` 로 보관, 메모에 표시). `3. 공동구매` 에는 마감 열이 `종료`(F)이고 상태 열이 없어, 시작/종료 날짜로 `in_progress`·`expired` 를 계산합니다.
  - 실제 75행을 읽어 매핑한 결과 오류 0건(2026-12-03, 읽기 전용). 화면에는 `opportunities.recent`(열린 것 + 120일 내 닫힌 것)를 쓰면 이력 75행이 전부 쏟아지지 않습니다.

## 5. 의사결정 기록장

- 필드: 결정 내용 · 결정 배경/근거 · 검토한 대안(장단점·기각 사유) · 예상 결과 · 실제 결과 · 30/90일 후 회고(예정일·기록일·밀린 일수) · 관련 업무/자료/목표 연결
- 적중률은 **결과가 기록된 실제 결정만** 분모로 셉니다. AI 제안·미기록은 분모에서 빠집니다.
- 30일·90일 회고는 결정일 + 30/90일로 계산하고, 오늘 기준으로 밀린 일수를 셉니다.

## 6. AI CEO 전략 자문

9개 항목(사용자 지시 순서):

1. 오늘 사용자가 직접 해야 하는 일 — 브리핑의 오늘 할 일·승인 대기·검수 필요 + 오늘 일정
2. AI 직원에게 위임할 업무 — 담당 직원이 있는 미완료 업무
3. 마감 임박 업무 — 브리핑·일정·기회(D-3 이내)·회고 밀림
4. 수익화 기회 — 기회 순위(실제/AI 추천 라벨) + 목표 미달·반복 수익 부족
5. 반복 업무·자동화 후보 — `repetitive: true` 업무. 소요 시간·횟수가 없으면 절감 시간을 **계산하지 않음**
6. 업무 병목 — 입력 병목 + `blocked`/`waiting_approval`/3일 이상 대기
7. 토큰 소진·업무 재배정 — `quota_exhausted` 직원의 대기 업무를 여유 직원에게 넘기는 **제안**. 실행하지 않음
8. 만다라트 다음 행동 — 목표 ID 검증, 측정 없음/막힘/마감 임박/달성에 따라 다른 행동
9. 보류·중단 제안 — 마감 7일 이상 지난 열린 기회, 시간당 이익 1만 원 미만 실제 제안, 30일 이상 회고 미기록

AI 문장 생성은 하지 않습니다. `aiAdvisor.status = "not_connected"` + 요청서(`CEO_STRATEGY_ADVISORY`)만 남깁니다.

## 7. 경제적 자유 시뮬레이터

지표 6개 + 주 20시간:

| 지표 | 계산 | 비고 |
| --- | --- | --- |
| 월 사업 순이익 | 꼬미 K3 (실제 `netProfit`, 없으면 `simulatedBusinessNet` 가정) | `basis` 로 실제/가정 표시 |
| 월급 대체율 | 사업 순이익 ÷ 목표 월급 | 소유자 전용 |
| 생활비 충당률 | 사업 순이익 ÷ 월 생활비 | 소유자 전용 |
| 반복 수익 비중 | 반복 수익 ÷ 매출 | 값 없으면 null |
| 시간당 수익 | 사업 순이익 ÷ 월 투입 시간 | 시간 없으면 null |
| 2031 목표 달성률 | 사업 순이익 ÷ 10,000,000원 | 목표는 사용자 확정값 |
| 주 핵심 업무 시간 | 월 시간 ÷ 4.345 | 목표 20시간 |

시나리오 3개(보수 1%·기본 2.5%·성장 4% 월 성장, 성장은 시간 −1%/월)는 **가정값**이며 화면·문서에 그 문구를 함께 냅니다. 60개월 선형 모델:

`net(t) = net0 × (1 + growth/100)^t − costIncrease × t`

- 비용이 확인되지 않은 매출은 **순이익으로 부르지 않습니다**(매출만 있으면 `netProfit = null`).
- 실제값이 없으면 모든 지표가 null + `미연동` 이고 시나리오는 `NOT_CONNECTED` 입니다.
- `revenue-freedom.json` 검증기(`validateRevenueFreedomDocument`)와 JSON Schema(`modules/strategy/revenue-freedom.schema.json`), 합성 예시(`revenue-freedom.example.json`)를 함께 넣었습니다.

### 7-1. 입력 형식 두 가지 (자동 인식)

`validateRevenueFreedomDocument` 는 문서 모양으로 형식을 알아냅니다(`detectRevenueFreedomFormat`).

| 형식 | 모양 | 처리 |
| --- | --- | --- |
| `night_g_1_0` | `{ actual: { months }, assumptions, scenarios, targets }` | 월별 원장으로 6지표·시나리오 계산 |
| `kkomi_v1_2` | `{ year2026, freedom2027Base }` | 아래 규칙으로 정규화 후 **같은 계산 경로** |

V1.2 정규화 규칙 — 실제값과 가정값을 섞지 않는 선에서만 매핑합니다.

| V1.2 필드 | 처리 | 근거 |
| --- | --- | --- |
| `freedom2027Base.livingPlusFixed` | `assumptions.livingExpenseMonthly` 로 매핑 (생활비 충당률의 분모) | 2027 생활비+고정비 **기준값** |
| `freedom2027Base.baseBusinessNetGoal` | `reference` 에 **목표값**(`basis: "goal"`)으로만 보관. `simulatedBusinessNet`·시나리오 기준값으로 쓰지 않음 | 2027 기준 목표 ≠ 현재 순이익 |
| `year2026.actual` | `reference.year2026` 에만 보관. **월 순이익·사업 매출로 변환하지 않음** | 근로+금융+사업 **총액**(순이익 아님) |
| `year2026.novActual`·`decActual` | `reference` 에만. `actual.months` 를 합성하지 않음 | 소득 구분·비용이 없어 월별 순이익을 만들 수 없음 |
| `year2026.earnedIncome`·`investmentIncome` | `reference` 에 보관. 총액과 함께 있으면 **차액(참고)** 만 계산(`basis: "derived"`) | 차액도 순이익 아님 |
| `year2026.expectedRevenue`·`confirmedRevenue`·`actualDeposit` | `reference` 에만 보관 | 월별 매출로 옮기지 않음 |
| `coverageRateExcludingBrand`·`recent3mCoverageRate` | `fileMetrics` 로 그대로 전달. 이 모듈의 `livingCoverage` 에 넣지 않음 | 파일이 계산한 값, 브랜드 제외 등 **정의가 다를 수 있음** |
| 비용·반복 수익 | `null` 유지 | 파일에 없음 |

출력에 더해지는 필드: `view.revenueFreedom.format`·`warnings`·`mapping`(필드별 처리와 이유), `view.reference`, `view.fileMetrics`, `view.gaps`(null 인 지표의 이유).
어떤 값도 0으로 채우지 않으며, `view.dataIntegration` 은 파일만 있고 월별 실제값이 없으면 `partial` 입니다.

## 8. 파일 목록

```
modules/strategy/
  constants.mjs                 값·규칙(5분류·9항목·3시나리오·2031 목표)
  opportunities.mjs             사업 기회 정규화·순위·큐·파이프라인
  decisions.mjs                 의사결정 정규화·회고·적중률·제안 승격
  advisory.mjs                  9항목 자문·브리핑 어댑터·중복 실행 방지
  freedom.mjs                   자유 시뮬레이션·문서 검증·3시나리오
  source-map.mjs                승인 원본 → 기회 레코드 매핑(순수)
  view.mjs                      4모듈 조립·마운트 지도·공개 투영
  index.mjs                     진입점
  revenue-freedom.schema.json   입력 스키마(표준·V1.2)
  revenue-freedom.example.json  합성 예시(표준 형식, 실제 값 없음)
  revenue-freedom.v12.example.json  합성 예시(꼬미 V1.2 형식, 실제 값 없음)
  scripts/preview.mjs           데이터 파일로 미리보기(저장 없음)
tests/strategy/
  opportunities · decisions · advisory · freedom · source-map · view · privacy
docs/
  village-night-g.md            이 문서
  VILLAGE-NIGHT-G-포로리-인계.md  인계 문서
```

`integration/scripts/run-tests.mjs` 의 테스트 목록에 `tests/strategy` 한 줄을 **추가**했습니다(기존 동작 변경 없음).

## 9. 검증

```
export PATH=/workspace/.tmp-node/ext/nodejs/bin:$PATH
node integration/scripts/run-tests.mjs --all
```

- 기준 커밋(`ceabad5`)에서 이미 실패하던 4개 파일은 그대로입니다: `tests/functional-upgrade/chat.test.mjs`, `tests/functional-upgrade/directives.test.mjs`, `tests/message-security/execution-path.test.mjs`, `tests/daily-ops/privacy.test.mjs`. 이번 작업으로 생긴 실패는 0건입니다.
- 신규 7개 파일 **83개 그룹** 통과(status: `freedom.test.mjs` 23그룹 포함 — V1.2 호환 10그룹 추가).
- 비공개 값 검사(`tests/strategy/privacy.test.mjs`): 이메일·전화·시트 ID·긴 금액·`node:fs`·`fetch`·P1 import 없음.

## 10. 남은 병목 (값이 아니라 사람·연결이 필요한 것)

1. **`revenue-freedom.json` 형식 확인 완료·파일은 비공개 경로** — 꼬미 V1.2(`year2026`·`freedom2027Base`) 형식을 자동 인식·정규화합니다. 실제 파일은 저장소 밖 `private-data/village-v1.2/revenue-freedom.json`(gitignore)에 두고 런타임에 넘깁니다. 월별 사업 손익 원장이 함께 오면 6지표·시나리오가 실제값으로 채워집니다.
2. **`3. 공동구매` 실제 헤더 미검증** — 별칭 표는 실제 행 구조를 2026-11-29~12-02 기록으로 재구성한 것입니다. 라이브 시트 헤더와 1회 대조가 필요합니다(읽기 전용).
3. **화면(HTML) 미구현** — 이번 산출물은 데이터·규칙·뷰입니다. P1 패널에 그리는 `render` 는 포로리 몫입니다(인계 문서에 필드 매핑 제공).
4. **소유자 인증** — 뷰어 범위에서 금액·비율을 숨기지만, 실제 차단은 RTDB/서버 규칙에서 해야 합니다(공통 계약 `privateTransport: "pending"`).
5. **AI 문장 생성** — 규칙 신호까지만. 유료 API 없이 요청서만 남깁니다.
