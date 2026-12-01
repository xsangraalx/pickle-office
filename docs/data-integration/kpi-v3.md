# KPI 관리 계층 (DATA-07)

2027 만다라트 목표를 **분기·월·주간 실행 계획, 업무, 증빙**과 연결하고
실적·달성률·측정률·검증률을 한 화면에서 관리하는 데이터 계층입니다.

- 코드: `modules/data/kpi.mjs` (의존: `modules/data/mandalart.mjs` = DATA-06)
- 테스트: `tests/data/kpi.test.mjs`
- 원본 시트는 **읽기 전용**입니다. 이 모듈은 어떤 원본도 쓰지 않습니다.

## 1. 계산은 DATA-06 것을 그대로 씁니다

달성률·측정률·검증률은 `buildLifePlannerView()`(DATA-06) 결과를 재사용합니다.
DATA-07은 그 위에 **계획·업무·증빙·변경 이력**만 얹습니다. 같은 계산을 두 번 구현하지 않습니다.

## 2. 연결 구조

```
목표(M27-aa-ss)
  ├─ 실행 계획(분기/월/주)  ── plan.period = 2027-Q1 | 2027-03 | 2027-W09
  │     └─ 업무(task)  ── goal_id, actor(user|ai|external), status, due
  ├─ 증빙(evidence)  ── evidence_id, goal_id, task_id?, type, verification_status
  └─ 변경 이력(change log)  ── field, before, after, changedBy, reason, at
```

- 업무는 **반드시 목표 ID를 가집니다**(`goal_id`). 없으면 `TASK_GOAL_MISSING` 오류입니다.
- 증빙은 목표 ID와(선택) 업무 ID에 연결됩니다. 없는 목표·업무를 가리키면 오류입니다.
- 연결 상태: `direct`(실행 계획 있음) / `indirect`(버킷만 연결) / `unmapped`(둘 다 없음).

## 3. 사용자 행동과 AI 업무를 구분합니다

`actor`는 `user` · `ai` · `external` 셋 중 하나입니다.

- 업무 수, 완료 수, 검증 수를 **actor별로 따로** 셉니다.
- AI가 수행한 업무 수가 목표 달성률을 올리지 않습니다. 달성률은 DATA-06의 **검증된 실적**으로만 계산합니다.
- 보고에는 항상 `tasks.user`와 `tasks.ai`를 나란히 표시합니다.

## 4. 상태와 기간

- 업무 상태: `planned` · `in_progress` · `done` · `verified` · `blocked` · `cancelled`
- 계획 기간: 분기(`2027-Q1`) · 월(`2027-03`) · 주(`2027-W09`, Asia/Seoul 월~일)
- `listPeriods(year, now)`가 연간 분기·월·주 목록과 마감 여부를 돌려줍니다.

## 5. 비율

| 항목 | 계산 |
| --- | --- |
| 측정률 `measurementRate` | 실적이 있는 목표 / 가중치 0이 아닌 목표 |
| 검증률 `verificationRate` | 검증된 목표 / 가중치 0이 아닌 목표 |
| 계획률 `planCoverage` | 실행 계획이 붙은 목표 / 가중치 0이 아닌 목표 |
| 증빙률 `evidenceCoverage` | 검증 증빙이 있는 목표 / 가중치 0이 아닌 목표 |
| 종합 달성률 `overallProgress` | DATA-06 종합 달성률(미측정이면 null) |
| 기간 검증률 `verifiedPeriodCoverage` | DATA-06 검증된 기간 / 관측 대상 기간 |

## 6. 경고

`buildKpiAlerts()`가 다음을 짚습니다.

- `GOAL_UNMAPPED` 목표에 버킷도 계획도 없음
- `NO_ACTION_PLAN` 버킷만 있고 실행 계획이 없음
- `SOURCE_NOT_CONNECTED` 원본 미연동으로 실적 없음
- `EVIDENCE_REQUIRED` 증빙이 필요한 목표
- `TASK_WITHOUT_EVIDENCE` 업무는 있는데 증빙이 없음

## 7. 공개 경계

`buildKpiPublicView()`는 구조 개수만 내보냅니다. 기본값에서는 개인 달성률·측정률·달성 개수도
숨기고(`progressExposed: false`), 합성 데이터나 공개 승인 데이터에만 `{ exposeProgress: true }`를 씁니다.
목표 제목, 업무 제목, 금액, 증빙 내용은 어떤 경우에도 포함하지 않습니다.

## 7-1. 목표 분류

`counts.totalGoals`(64)와 `counts.weightedGoals`(62)를 나란히 두고,
`counts.userActionGoals` · `counts.aiContributableGoals`로 달성 인정 주체를 구분합니다.
(AI 업무 기여 규칙은 DATA-06 문서의 QA-51 참고.)

## 8. 실행

```bash
node tests/data/kpi.test.mjs
```

현재 원본 연동이 없으므로 실제 데이터 보고서는 `dataIntegration: NOT_CONNECTED`,
측정률 0, 종합 달성률 `null`입니다. 추정값으로 채우지 않습니다.
