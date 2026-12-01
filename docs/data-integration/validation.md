# 통합 데이터 검증 (DATA-09)

DATA-01~08 모듈을 한 번에 돌려 **모듈 사이 연결에서 생기는 오류**를 찾습니다.
단위 테스트를 대신하지 않고, 경계면(참조 ID·기간·집계·공개 범위)을 확인합니다.

- 코드: `modules/data/validation.mjs`
- 테스트: `tests/data/validation.test.mjs`

## 1. 결과 구분

| 결과 | 뜻 |
| --- | --- |
| `PASS` | 확인했고 정상 |
| `FAIL` | 확인했고 결함 |
| `WARNING` | 확인했고 주의(설계상 의심) |
| `NOT_TESTED` | 입력이 없어 확인하지 못함 |
| `NOT_APPLICABLE` | 검증 대상 자체가 없음 |

결함 심각도는 `P0`(보안·중복 집계) · `P1`(참조·집계 오류) · `P2`(표시·분류) · `P3`(경미)입니다.
`NOT_TESTED`와 `NOT_APPLICABLE`을 `PASS`로 올리지 않습니다.

## 2. 검사 항목 (24개)

| ID | 모듈 | 확인 |
| --- | --- | --- |
| D01-01 | DATA-01 | 레지스트리 기본 소스 로드 |
| D02-01 | DATA-02 | 커넥터에 쓰기 경로가 없음 |
| D03-01 | DATA-03 | 블로그 채널 ID 중복 없음 |
| D04-01 | DATA-04 | 중복 판매 후보를 탐지하되 자동 삭제하지 않음 |
| D04-02 | DATA-04 | 매출 집계가 금액·수량·확정 정산을 섞지 않음 |
| D05-01 | DATA-05 | 근로소득 35행 매핑, 그룹 합계행(15·23·29·38) 제외 |
| D05-02 | DATA-05 | CRM 수익을 원장 합계에 더하지 않음 |
| D05-03 | DATA-05 | 미확정 월의 순이익은 null |
| D06-01 | DATA-06 | 8영역·64목표·40버킷 구조 |
| D06-02 | DATA-06 | 9×9 격자에 목표 64칸, 라벨 8칸 |
| D06-03 | DATA-06 | 목표↔버킷 양방향 링크 수 일치 |
| D06-04 | DATA-06 | 0과 null을 구분 |
| D06-05 | DATA-06 | 다음 연도는 데이터만 추가(입력 있을 때) |
| D07-01 | DATA-07 | 전체 64 / 가중치 62 분리 |
| D07-02 | DATA-07 | 없는 목표를 가리키는 계획 거부 |
| D07-03 | DATA-07 | 없는 목표를 가리키는 증빙 거부 |
| D07-04 | DATA-07 | 사용자 행동형·AI 기여형 합이 전체와 일치 |
| D08-01 | DATA-08 | AI 요약을 사용자 학습 시간으로 세지 않음 |
| QA-54 | DATA-06 | 출처 기반 수행 주체 분류가 목표 성격과 충돌하지 않음 |
| QA-55 | DATA-08 | 같은 책 재독을 중복 제거하지 않음 |
| QA-56 | DATA-08 | 같은 증빙이 두 모듈에서 중복 집계되지 않음 |
| X-01 | DATA-07 | 계획 기간 키와 실적 기간 키 형식 일치 |
| X-02 | DATA-06 | 공개 뷰가 개인 달성률을 숨김 |
| X-03 | DATA-09 | 출처 정보가 깨져도 다른 모듈이 계속 동작 |

## 3. 누적 QA

- **QA-01~53**: 개별 모듈 구현·수정 단계에서 처리했습니다. 이 검증기는 그중 회귀 위험이 큰 항목
  (D05-01 근로소득 35행, D05-02 중복 합산, D06-04 null/0)을 매번 다시 확인합니다.
- **QA-54**: `manual`·`timelog`·`learning`·`private_finance`는 사용자 행동형, 나머지는 AI 기여형으로
  자동 분류합니다. 습관형 방법(`weekly_count`·`weekly_hours`·`daily_hours`)이 AI 기여형으로 분류되면
  `CONTRIBUTION_CONFLICT` 경고를 냅니다. 목표 단위 예외는 `goal.contribution`으로 지정합니다.
- **QA-55**: 독서 중복 키가 `제목|저자`가 아니라 `제목|저자#시작일→완독일`입니다.
  같은 책을 다시 읽으면 별도 기록(`readingNumber: 2`)으로 남습니다.
- **QA-56**: KPI 증빙 ID와 학습 기록의 증빙 ID가 겹치면 `SHARED_EVIDENCE` 경고를 냅니다.
  증빙·학습 입력이 아예 없으면 `NOT_APPLICABLE`입니다.

## 4. 안전 원칙

- 검증은 **읽기만** 합니다. 원본 데이터·시트·모듈을 고치지 않습니다.
- 오류 메시지와 상세에는 **코드·ID·개수만** 담습니다. 목표 문구·금액·노트 원문은 넣지 않습니다.
- 일부 입력이 깨져도 전체를 버리지 않습니다. 해당 검사만 `FAIL`/`NOT_TESTED`가 됩니다.
- 불완전한 집계를 확정 실적으로 표시하지 않습니다.

## 5. 실행

```bash
node tests/data/validation.test.mjs
```

비공개 승인본으로 돌릴 때는 아래처럼 데이터셋만 넘깁니다(파일은 저장소 밖).

```js
import { runIntegratedValidation, formatValidationSummary } from './modules/data/validation.mjs';
const report = runIntegratedValidation({ dataset, now: Date.now() });
console.log(formatValidationSummary(report));
```

민감정보가 없는 요약만 출력됩니다.
