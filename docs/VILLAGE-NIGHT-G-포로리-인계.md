# VILLAGE-NIGHT-G → 포로리 인계 문서

작성: 곰뎅 피클 (`@gomdeng3`) · 2026-12-03
대상: 포로리 피클 (`@pololi6`) — V1.2 통합본 담당
브랜치: `feature/village-strategy-management` (분기 `origin/feature/village-final-integration` @ `ceabad5`)

---

## 0. 한 줄 요약

`modules/strategy/index.mjs` 하나만 import 해서 `buildStrategyView(dataset, context)` 를 부르면
**사업 기회·의사결정·AI 자문·경제적 자유** 4개 화면 데이터가 한 번에 나옵니다.
포로리 V1.2 파일은 **한 줄도 수정하지 않았습니다.** 붙이는 일만 남았습니다.

```js
import { buildStrategyView } from "../strategy/index.mjs";

const view = buildStrategyView(dataset, {
  now: Date.now(),
  scope: "owner",          // 소유자 화면. "viewer" 면 금액·비율이 숨습니다.
  briefing: existingBriefingResult,  // 이미 만든 브리핑 결과(다시 만들지 않음)
});
```

---

## 1. 붙는 자리

| 화면 | 건물 ID | 쓸 섹션 |
| --- | --- | --- |
| 본사 오피스 | `hq` | `view.opportunities` (기회 목록·순위·큐) + `view.advisory.sections.owner_must_do_today` 요약 |
| CEO 집무실 | `hq` (CEO 화면) | `view.decisions` (기록장·회고·적중률) + `view.advisory` (9개 항목 전문) |
| 수익관리센터 | `revenue` | `view.freedom` (6지표 + 3시나리오) |

`view.mount` 에 같은 정보가 `MOUNT_MAP` 으로 들어 있습니다. **새 건물·새 대시보드는 만들지 않았습니다.**

---

## 2. P1 과의 관계 (중요)

P1(`modules/p1/office-ceo.mjs`, `revenue-freedom.mjs`)에 비슷한 화면이 이미 있습니다. 이 모듈은 **대체가 아니라 보강**입니다.

| 항목 | P1 | VILLAGE-NIGHT-G |
| --- | --- | --- |
| 기회 분류 | 4종(광고·공구·대행·신규) | **5종**(제휴·협업 추가) |
| 실제/AI 구분 | 없음 | `origin` 필수, 실제는 근거 없으면 거부 |
| 결정 기록 | 결과·회고 | **대안·근거·연결·AI 제안 구분** 추가 |
| 자문 | 규칙 신호 | 9개 항목 고정 + 브리핑 중복 실행 방지 |
| 자유 | 60개월 1개 시나리오 | **3시나리오** + `revenue-freedom.json` 검증 |

권장 순서:

1. 먼저 `buildStrategyView` 를 **데이터 소스**로 붙이고, 기존 P1 화면은 그대로 둡니다(회귀 위험 0).
2. 화면이 안정되면 P1 `office-ceo.mjs` 의 기회/결정 섹션을 이 모듈 출력으로 바꿉니다.
3. P1 `revenue-freedom.mjs` 는 그대로 두어도 됩니다. 이 모듈은 P1 을 import 하지 않으므로 충돌하지 않습니다.

P1 파일을 고칠 때 지켜야 할 것:

- `buildOfficeCeoPublicView`·`buildFreedomPublicView` 의 **금액 미노출** 원칙을 유지하세요.
- P1 테스트(`tests/p1/*.mjs`)가 기대하는 필드 이름을 바꾸지 마세요.

---

## 3. API

### 3-1. `buildStrategyView(dataset, context)`

`dataset` (모두 선택, 없으면 `미연동`):

```js
{
  opportunities: [ /* 원본 레코드 — 아래 3-2 */ ],
  decisions:     [ /* 원본 레코드 — 아래 3-3 */ ],
  months: [ { period: "2026-11", state: "confirmed", revenue: 0, directCost: 0, commonCost: 0,
              recurringRevenue: 0, employmentIncome: 0 } ],
  revenueCurrent: { status: "connected", netProfit: 0, actualAmount: 0, recurringRevenue: 0 }, // 선택
  mandalartGoals: [ { target: 0 } ],
  livingExpenseMonthly: 0, targetSalaryMonthly: 0, hoursWorkedMonthly: 0, weeklyCoreHours: 0,
  simulatedBusinessNet: 0,
  revenueFreedom: { /* revenue-freedom.json 원문 */ },
  scenarios: { base: { monthlyGrowthPct: 2.5 } },
  briefing: existingBriefingResult,           // 브리핑 빌더를 다시 부르지 않음
  schedule: { today: [], upcoming: [], committedHours: 0 },
  staff: [ { staffId: "kkomi", effectiveStatus: "quota_exhausted", activeTaskCount: 3 } ],
  tasks: [ { id, title, status, assigneeId, dueAt, waitingDays, repetitive, minutesPerRun, runsPerWeek } ],
  bottlenecks: [ { title, waitingDays, taskId } ],
  goals: [ { goalId: "M27-01-01", title, progress, dueAt, blocker } ],
  campaigns: [], keywordChallengeRanks: [], existingAutomations: [ { key, title } ]
}
```

`context`: `{ now, today, scope: "owner"|"viewer", connection, advisoryService }`

반환(요약):

```
{
  status: { level, label },
  opportunities: { items, actual, aiRecommended, ranked, queue, summary, errors, warnings },
  decisions:     { items, actual, aiProposals, dueReviews, accuracy, errors, warnings },
  advisory:      { summary, sections(9), items, topActions, kSignals, briefing, aiAdvisor, dataBasis },
  freedom:       { metrics(7), scenarios(3), dataBasis, dataBasisLabel, targets, notice },
  separation:    { opportunities, decisions, advisory, note },
  mount, dataIntegration, generatedAt, today, scope
}
```

### 3-2. 기회 레코드 (원본 → 정규화)

원본:

```js
{
  id, title,
  category: "group_buy" | "ad_sponsorship" | "marketing_agency" | "new_business_idea" | "partnership",
  status: "inbox" | "reviewing" | "proposed" | "accepted" | "in_progress" | "done" | "declined" | "expired",
  origin: "actual" | "ai_recommended",
  expected_revenue: number|null, initial_cost: number|null, estimated_hours: number|null,
  recurring_potential: "none"|"low"|"medium"|"high"|null,
  probability: 0..1|null, due: "YYYY-MM-DD"|null, owner: "kkomi"|"porori"|"chatty"|"gomdeng"|"owner",
  source_link: string|null, source_ref: string|null, evidence: [{ kind, ref }],
  memo, linked_goal_id: "M27-01-01"|null
}
```

정규화 결과 필드: `netProfit`, `hourlyYield`, `roi`, `daysLeft`, `overdue`, `ownerStaffId`, `dataState`, `score`, `categoryLabel`, `statusLabel`, `originLabel`, `reasons`(순위에서).

**거부 조건**: `actual` 인데 `source_link`·`evidence` 둘 다 없음 / `ai_recommended` 인데 `source_link` 있음 / 분류·상태·금액·시간·확률·날짜·목표 ID 형식 오류. 거부된 레코드는 `items` 에 들어가지 않고 `errors` 에 남습니다.

### 3-3. 결정 레코드

```js
{
  id, title,
  origin: "actual" | "ai_proposal",
  decided_at: "YYYY-MM-DD",           // actual 필수, ai_proposal 은 금지
  decided_by: "owner",
  background: string|null,
  evidence: [{ kind: "episode"|"sheet"|"email"|"calendar"|"task"|"commit"|"document"|"user_message"|"memory", ref }],
  alternatives: [ { option, pros, cons, rejected_because } | "문자열" ],
  expected_result, actual_result,                 // ai_proposal 은 actual_result 금지
  outcome: "pending"|"success"|"mixed"|"fail"|"unknown",
  review_30: { note, recorded_at }, review_90: { note, recorded_at },
  task_ids: [], opportunity_id, linked_goal_id, material_refs: []
}
```

### 3-4. 자유 시뮬레이터 단독 호출

```js
import {
  buildFreedomSimulation,
  detectRevenueFreedomFormat,
  validateRevenueFreedomDocument
} from "../strategy/freedom.mjs";

const format = detectRevenueFreedomFormat(json);          // "night_g_1_0" | "kkomi_v1_2" | null
const parsed = validateRevenueFreedomDocument(json);      // { ok, format, errors, warnings, data }
const freedom = buildFreedomSimulation({ revenueFreedom: json, scope: "owner" });
```

`validateRevenueFreedomDocument` 는 두 형식을 모두 받습니다(아래 3-6).

### 3-5. 자문 단독 호출(브리핑과 같이 쓸 때)

```js
import { createAdvisoryService, fromBriefing } from "../strategy/advisory.mjs";

const advisoryService = createAdvisoryService({ now: () => Date.now(), ttlMs: 6 * 3600 * 1000 });
const mapped = fromBriefing(briefingResult);   // 브리핑을 다시 만들지 않음
const advisory = advisoryService.run({ briefing: briefingResult, opportunities, decisions, goals, staff, tasks });
// 두 번째 호출: advisory.execution.mode === "reused"
```

`advisoryService` 를 `buildStrategyView` 의 `context.advisoryService` 로 넘기면 뷰와 단독 호출이 같은 캐시를 씁니다.

### 3-6. `revenue-freedom.json` — 두 형식 자동 인식

| 형식 | 알아보는 법 | 처리 |
| --- | --- | --- |
| `night_g_1_0` | 기본 | `{ actual: { months }, assumptions, scenarios, targets }` 그대로 계산 |
| `kkomi_v1_2` | `year2026` 또는 `freedom2027Base` 객체가 있음 | 아래 규칙으로 정규화 후 **같은 계산 경로** |

V1.2 → 표준 매핑 (실제값/가정값 분리 유지)

| V1.2 | 정규화 결과 | 이유 |
| --- | --- | --- |
| `freedom2027Base.livingPlusFixed` | `assumptions.livingExpenseMonthly` | 생활비 충당률의 분모(2027 생활비+고정비 **기준값**) |
| `freedom2027Base.baseBusinessNetGoal` | `reference.freedom2027Base.baseBusinessNetGoal`, `basis: "goal"` | 2027 기준 **목표값**. 현재 순이익·시나리오 기준값으로 쓰지 않음 |
| `year2026.actual` | `reference.year2026.actual` 만 | 근로+금융+사업 **총액** — 순이익 아님 |
| `year2026.novActual`·`decActual` | `reference` 만 (`actual.months` 합성 안 함) | 소득 구분·비용이 없어 월별 순이익을 만들 수 없음 |
| `year2026.earnedIncome`·`investmentIncome` | `reference` + `businessRevenueRemainder`(차액, `derived`) | 차액도 순이익 아님(참고용) |
| `expectedRevenue`·`confirmedRevenue`·`actualDeposit` | `reference` 만 | 월별 매출로 옮기지 않음 |
| `coverageRateExcludingBrand`·`recent3mCoverageRate` | `fileMetrics` 로 그대로 | 파일이 계산한 값 — 정의가 달라 `livingCoverage` 에 섞지 않음 |
| 비용·반복 수익 | `null` 유지 | 파일에 없음 |

결과에 더해지는 필드:

```
view.freedom.revenueFreedom.format        "kkomi_v1_2" | "night_g_1_0" | null
view.freedom.revenueFreedom.warnings      [{ code, path, detail }] — null 인 이유
view.freedom.revenueFreedom.mapping       필드별 처리·적용 여부·이유
view.freedom.reference                    V1.2 원문 값(연간 누계·2027 기준)
view.freedom.fileMetrics                  파일이 계산한 비율(연간 달성률·브랜드 제외 충당률·최근 3개월)
view.freedom.gaps                         null 인 지표와 이유
```

- V1.2 파일만 있으면 `dataIntegration: "partial"`(파일은 있지만 월별 실제값 없음)이고, 월 사업 순이익·월급 대체율·생활비 충당률·시간당 수익·반복 수익 비중·시나리오는 **null / NOT_CONNECTED** 로 남습니다.
- V1.2 파일 + 월별 원장(`months`)을 함께 주면 `livingPlusFixed` 를 분모로 생활비 충당률까지 **실제값으로 계산**됩니다.
- `viewer` 에게는 `fileMetrics` 의 충당률 두 개가 `restricted: true` + null 입니다.

---

## 4. 화면에 그릴 때

- 목록이 길면 `view.opportunities.recent`(열린 것 + 120일 내 닫힌 것)를 쓰세요. `items` 는 전체 이력입니다.
- **실제/AI 추천은 항상 나눠 그리세요.** `view.opportunities.actual` / `view.opportunities.aiRecommended` 를 각각 다른 목록으로. 합계를 하나로 더하지 마세요(`summary.actual`·`summary.aiRecommended` 가 따로 있습니다).
- 값이 `null` 이면 `0` 대신 `미연동` 또는 `미입력` 을 쓰세요. `dataState`(`OK`/`partial`)로 구분할 수 있습니다.
- `origin === "ai_recommended"` 항목에는 `AI 추천` 배지를, `executable === false` 이면 실행 버튼을 만들지 마세요.
- 시나리오에는 `view.freedom.notice`("시나리오 수치는 계산을 위한 가정값입니다…")를 **항상** 함께 표시하세요.
- `view.freedom.fileMetrics` 는 **파일이 계산한 값**입니다. `생활비 충당률(브랜드 제외)` 처럼 정의가 달라 `livingCoverage` 와 합치지 말고, `(파일 제공)` 라벨로 따로 그리세요. `restricted: true` 면 소유자 전용입니다.
- `view.freedom.gaps` 는 null 인 지표의 이유입니다. 화면에서 `0` 대신 이 문장을 쓰세요.
- 소유자가 아니면 `view.freedom.privacy.amountsVisible === false` 입니다. 이때 금액을 그리지 마세요.
- 공개 미리보기에는 `buildStrategyPublicView(view)` 만 쓰세요. 제목·금액·결정 내용이 없습니다.

---

## 5. 테스트

```bash
export PATH=/workspace/.tmp-node/ext/nodejs/bin:$PATH
node tests/strategy/opportunities.test.mjs
node tests/strategy/decisions.test.mjs
node tests/strategy/advisory.test.mjs
node tests/strategy/freedom.test.mjs
node tests/strategy/source-map.test.mjs
node tests/strategy/view.test.mjs
node tests/strategy/privacy.test.mjs

node integration/scripts/run-tests.mjs --all
```

- 신규 7파일 **83그룹 통과**(`freedom.test.mjs` 23그룹 — V1.2 호환 10그룹 추가).
- 전체 회귀: 기준 커밋에서 이미 실패하던 4개(`functional-upgrade/chat`, `functional-upgrade/directives`, `message-security/execution-path`, `daily-ops/privacy`) 외 **신규 실패 0건**.
- `integration/scripts/run-tests.mjs` 의 `functional` 목록에 `...listDir('tests/strategy')` 한 줄을 추가했습니다. 병합 시 충돌나면 그 한 줄만 다시 넣으면 됩니다.

---

## 6. 데이터는 어디서 오나

| 원본 | 이 모듈이 하는 일 | 남은 일(포로리/수집기) |
| --- | --- | --- |
| `2026 블로그 운영 현황` › `3. 공동구매`·`4. 기자단`·`2. 방문` | `source-map.mjs` 의 `opportunitiesFromRows()` 로 행→레코드 변환. 실제 헤더는 2026-12-03 읽기 전용으로 확인해 테스트에 고정 | 읽기 전용 수집기 연결만 |
| 다원 손해사정 대행 | 위와 같음(`reporter_dawon`) | 회차·금액 열 이름 확인 |
| `pickle-ops` `campaigns/latest.json` | `opportunitiesFromCampaigns()` | 없음(바로 사용 가능) |
| 지메일 제안 메일 | 제목·링크만 받는 자리 | 수집기에서 `gmail_offers` 로 넘기기 |
| 결정 기록 | 직접 입력만. 자동 생성 없음 | 실제 결정은 사용자 확인 + 근거와 함께 입력 |
| 월별 수익 | `months` 또는 `revenue-freedom.json`(표준·V1.2 모두) | `revenue-freedom.json` 을 비공개 경로에서 읽어 넘기기 |
| 브리핑 | `fromBriefing(이미 만든 결과)` | 없음 |
| 만다라트 목표 | `goals` 배열 | `/private/mandalart` 읽기 연결 |

수집기를 새로 만들지 않아도 됩니다. `integration/real-data/collect.mjs` 가 이미 읽은 값을 `dataset` 모양으로 넘기면 됩니다.

### `revenue-freedom.json` — 형식 확인 완료(V1.2 호환)

- 꼬미 V1.2 형식은 `{ year2026, freedom2027Base }` 이며, 이 모듈이 **자동 인식·정규화**합니다(3-6).
- 실제 파일은 비공개 수익 데이터라 저장소에 커밋하지 않습니다. 런타임에는 저장소 밖 `private-data/village-v1.2/revenue-freedom.json`(`.gitignore`)에서 읽어 `context.revenueFreedom` 으로 넘기세요.
- 파일 모양이 또 바뀌면 `validateRevenueFreedomDocument` 의 `errors`/`warnings` 가 어느 필드가 다른지 알려줍니다.
- 실제 값이 없는 테스트·예시는 합성 숫자만 씁니다.
  - 스키마: `modules/strategy/revenue-freedom.schema.json`
  - 예시(표준): `modules/strategy/revenue-freedom.example.json`
  - 예시(V1.2): `modules/strategy/revenue-freedom.v12.example.json`

---

## 7. 하지 않은 것 / 하면 안 되는 것

- 포로리 V1.2 파일 수정 — **하지 않았습니다.**
- 캐릭터 디자인 — 지시대로 재개하지 않았습니다.
- 수익 데이터 세부 감사·기존 수식 수정·원본 시트 개편 — 하지 않았습니다.
- 외부 발송·계약·결제·투자 실행·권한 변경 — 0건.
- 실제 값 커밋 — 0건. 테스트·예시·문서의 숫자는 합성입니다.

---

## 8. 남은 병목 (인계 후 할 일)

1. **`revenue-freedom.json` 연결** — 형식 확인·정규화 완료. 포로리는 비공개 경로의 파일을 읽어 `context.revenueFreedom` 으로 넘기기만 하면 됩니다. 월별 사업 손익 원장이 함께 오면 6지표·시나리오가 실제값으로 채워집니다.
2. **`3. 공동구매` 헤더 대조 — 완료(2026-12-03, 읽기 전용).** 실제 75행 매핑 오류 0건. `4. 기자단` 헤더도 함께 확인했습니다. 남은 것은 수집기 연결뿐입니다.
3. **화면 렌더** — 데이터는 준비됨. P1 패널 안쪽 HTML 렌더는 포로리 몫.
4. **소유자 인증** — 금액 숨김은 화면 규칙일 뿐. 실제 차단은 RTDB/서버 규칙(공통 계약 `privateTransport: "pending"`).
5. **자문 문장 생성** — 유료 AI 없이 요청서만. 필요하면 연결된 AI에 `aiAdvisor.request` 를 넘기세요.

문의는 곰뎅 피클(`@gomdeng3`)로 주세요. 이 브랜치는 포로리 병합 전까지 독립으로 유지됩니다.
