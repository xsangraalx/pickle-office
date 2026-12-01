# 만다라트 2027 (DATA-06) 데이터 계층

Life Planner 2027 만다라트 v3.0 확정 데이터를 AI Village가 읽을 수 있는 형태로
다루는 **데이터 계층**입니다. 화면(포로리 3D·곰뎅 Office)은 건드리지 않고,
공통 계약을 통해 넘길 수 있는 뷰만 만듭니다.

- 코드: `modules/data/mandalart.mjs`
- 테스트: `tests/data/mandalart.test.mjs`, `tests/data/mandalart-privacy.test.mjs`
- 검증 도우미: `scripts/mandalart/validate-private.mjs`
- 기준 데이터: 사용자 승인본 JSON(**저장소에 넣지 않음**)

## 1. 데이터는 저장소 밖에 둡니다

이 저장소는 **공개**입니다. 개인 자산·건강·가족 목표와 사업 손익, 원본 시트 ID가
들어 있는 JSON은 절대 커밋하지 않습니다. 커밋되는 것은 코드와 **합성 테스트 데이터**뿐입니다.

```
승인본 JSON (로컬/비공개 저장소)
        │  node scripts/mandalart/validate-private.mjs <path>
        ▼
validateDataset()  ──  구조·참조 무결성 검사 (합성/실데이터 공통)
        │
        ▼
buildLifePlannerView()  ──  인증된 대시보드용 (제목·목표값 포함)
        │
        └─ createPublicView()  ──  공개 3D/마을용 (ID·개수·반올림 달성률만)
```

- `.gitignore`에 `private-data/`, `mandalart_*private*.json`이 등록되어 있습니다.
- `modules/data/mandalart.mjs`에는 어떤 제목·목표값·시트 ID도 들어 있지 않습니다.
- 공개 테스트는 `tests/data/mandalart.test.mjs`의 합성 데이터만 사용합니다.

## 2. 무엇을 검사하나 (참조 무결성)

| 항목 | 기준 |
| --- | --- |
| 영역 | 정확히 8개, `A01`–`A08`, 중복 없음 |
| 목표 | 정확히 64개, 8영역 × 8슬롯 전부 채움, `M{YY}-{영역}-{슬롯}` 고유 ID |
| 목표 필드 | 제목·목표값·방법·출처·입력방식·담당·실행·기한·완료조건·계산식·단위·가중치 |
| 버킷 | 정확히 40개, `B01`–`B40`, 목표↔버킷 **양방향 링크 일치** |
| 비교 이력 | `old_audit` 64행, `new_audit` 64행, 참조 목표가 모두 실존 |
| 출처 | 목표의 `source`가 `sources`에 존재, 상태값이 규약 안 |
| 역할 | `rules.roles`에 채티·꼬미·피클·사용자 존재 |
| 초기값 | `actual`·`progress`·`baseline`은 `null` 유지 (값이 있으면 경고) |

검사는 예외를 던지지 않고 `{ ok, errors, warnings, stats }`를 돌려줍니다.
`assertValidDataset()`은 첫 오류 코드로 예외를 던집니다.

## 3. 9×9 만다라트

`buildGrid()`는 전통 9×9 격자를 만듭니다.

- 가운데 3×3 블록: 중심 칸 = 중심 목표, 주변 8칸 = 8대 영역 이름(라벨)
- 나머지 8개 블록: 가운데 칸 = 영역 이름, 주변 8칸 = 그 영역의 8개 목표
- **라벨은 목표로 집계하지 않습니다** (중복 집계 방지)

## 4. 달성률 계산

데이터의 `formula`는 **자연어 명세**이며 실행 코드가 아닙니다. 그래서 다음 원칙을 지킵니다.

- 검증된(`verification_status: verified`) 이벤트만 사용하고, 지나지 않은 기간은 계산하지 않습니다.
- 중복 제거 키: `source_id + source_record_id + metric + period`.
  한 기록이 여러 목표에 연결되어도 각 목표에서 한 번만 세고, 금액은 원장에서 한 번만 합산합니다.
- 실적이 없으면 `progress: null` + 이유(`no_verified_data` / `not_connected` / `evidence_required` / `formula_needs_review`).
  **추정값으로 채우지 않습니다.**
- 0~100%로 자릅니다. 백분율 결과를 다시 100배 하지 않습니다.

| 방법 | 계산 | 비고 |
| --- | --- | --- |
| `sum` / `stretch` | 검증 이벤트 합계 / 목표 | `stretch`는 가중치 0, 종합에서 제외 |
| `active` | 마지막 마감 기간 값 / 목표 | 반복계약 수 등 |
| `verified_count` | 검증 이벤트 수 / 목표 | |
| `streak3` | 최장 연속 충족 개월 / 3 | |
| `q4_monthly_min` | 4분기 마감 월 최솟값 / 목표 | 3개월 전에는 `provisional` |
| `lower` | 목표 / 실측 중앙값 | 0이면 100 |
| `ratio` | (분자/분모×100) / 목표×100 | `component`·`total`·`verified:true` 필요. 분모 0 이하·미검증이면 null |
| `reserve_months` | (유동 비상자금/월 필수생활비) / 목표 | 비공개 수동 입력. 분모 0 이하이면 null |
| `monthly` | 로드맵 승인 50% + 기록 개월/12×50% | |
| `quarterly` | 로드맵 승인 50% + 완료 분기/4×50% | |
| `weekly_count` / `weekly_hours` | 충족 주 / 관측 대상 마감 주 | `target`은 **주당 충족 기준**(주 3회·주 3시간) |
| `daily_hours` | 기준 충족 일 / 마감 일 | |
| `milestone` | 증빙 검증+완료 100, 검증됐지만 미완 0, 미확인 null | |
| `validation` | 검증 승인 100, 아니면 null | |

### 확정된 KPI 기준 (채티 교차검증)

- **ratio**: 분자와 분모는 같은 기간의 검증된 값입니다(예: 확정 반복계약·반복 판매 순이익 / 전체 사업 순이익).
  분류·비용 배분이 검증되지 않았으면(`verified: true` 없음) `null`입니다. 단순 반복 구매나 예상 수익을
  확정 반복수익으로 자동 분류하지 않습니다.
- **reserve_months**: 유동 비상자금과 월 필수생활비 모두 비공개 수동 입력입니다. 미입력이거나 분모가 0 이하이면 `null`입니다.
- **주간 계열**: `target`은 연간 필요 주수가 아니라 한 주에 충족해야 하는 기준입니다.
  달성률 = 충족한 마감 주 / 관측 대상 마감 주 × 100이며, 주간 경계는 **Asia/Seoul 월요일~일요일**입니다.
  진행 중인 주·미래 주·연도를 넘는 주는 관측 대상에서 빠지고, 기록이 없는 주를 실패로 단정하지 않습니다
  (측정률·검증률을 따로 표시). 달성률만 0~100으로 자릅니다.

`ratio`·`reserve_months`는 원본 값이 연결되기 전까지 `formula_needs_review`로
`null`을 돌려줍니다. 자연어 수식의 실행 정확성은 아직 검증되지 않았기 때문입니다.

종합 달성률은 **가중치 0(도전 목표)을 제외한 동일 가중 평균**이고,
`null`은 평균에서 빼되 `coverage`(측정률)를 함께 표시합니다. 전 목표가 검증·달성되기
전에는 `complete: false`입니다.

### 누가 달성할 수 있는가 (QA-51)

검증된 실적이라도 **목표의 성격**에 따라 인정 주체가 다릅니다.

| 구분 | 출처 | 인정되는 기록 |
| --- | --- | --- |
| `user_action` | `manual` · `timelog` · `learning` · `private_finance` | 사용자 본인의 검증 기록만. AI 업무는 제외 |
| `ai_contributable` | 그 외(원장·CRM·실행 로그·릴리스 등) | AI가 수행한 검증된 업무 결과도 기여로 인정 |

독서·운동·수면처럼 사용자가 직접 해야 하는 목표는 AI가 대신 달성할 수 없고,
자동화 구축·사업 성과처럼 AI의 검증된 업무 결과가 목표 그 자체인 경우는 정상 반영합니다.
이벤트에 `actor`를 적으면 `user_action` 목표에서 `ai` 기록은 계산에서 빠지고
`actorExcluded`로 몇 건이 제외됐는지 표시됩니다.

### 공개 뷰의 개인 실적

`createPublicView()`는 기본적으로 **개인 달성률·측정률을 숨깁니다**(`progressExposed: false`).
공개 환경에서는 합성 데이터나 미연동 상태를 기본으로 두고, 공개가 승인된 경우에만
`{ exposeProgress: true }`를 넘깁니다.

## 5. 연결 상태

`dataIntegration`은 `NOT_CONNECTED` / `PARTIAL` / `CONNECTED` 세 가지입니다.

- 지금 원본 11개 중 `connected`는 0개이므로 **`NOT_CONNECTED`**이고 64개 목표 전부 `unmeasured`입니다.
- `candidate_verified`는 "원본 후보를 확인했다"는 뜻이며 연동 완료가 아닙니다.
- 인증 환경이 준비되지 않았으므로 가짜 실적·달성률을 만들지 않습니다.

기존 DATA-01 소스 레지스트리와 연결할 때는 `connectionFromRegistryStatus()`로
상태를 변환해 `buildLifePlannerView(..., { registryStatuses })`에 넘깁니다.
소스별 목표 목록은 `sourceGoalIndex()`로 얻어 `register({ goalIds })`에 그대로 쓸 수 있습니다.

## 6. 연도 확장 (2028+)

`createYearRegistry()`에 연도별 승인본을 등록합니다. 새 연도는 **데이터만 추가**하면 됩니다.

```js
const registry = createYearRegistry();
registry.register(dataset2027, { revision: 'r1' });
registry.register(dataset2028, { revision: 'r1' }); // 2028 데이터만 추가
registry.years();        // [2027, 2028]
registry.get(2028);
registry.history(2027);  // 리비전 이력 (승인 상태 포함)
```

- 같은 연도·리비전에 다른 내용을 넣으면 `MANDALART_REVISION_CONFLICT`로 거부합니다.
- 승인본은 동결(`Object.freeze`)되어 이후 수정되지 않습니다. 수정은 새 리비전으로만 가능합니다.
- `goal ID`의 연도 접미사(`M27-…`, `M28-…`)가 데이터 연도와 다르면 오류입니다.

## 7. 공개 뷰

`createPublicView()`는 다음만 내보냅니다.

- 연도, 영역 수, 목표 수
- 영역 ID와 반올림한 달성률, 측정된 목표 수
- 종합 점수(반올림)·측정률·검증률·완료 여부
- 연결 상태, 성장 레벨

제목·목표값·실적·버킷 제목·출처·로드맵 수치는 포함하지 않습니다.
테스트가 이 경계를 확인합니다.

성장 레벨은 검증된 실적만으로 올라갑니다(작업량·토큰 사용량 제외).
1 구조 검증 → 2 운영 검증 → 3 자동화 검증 → 4 성과 검증 → 5 지속 운영.

## 8. 실행

```bash
node tests/data/mandalart.test.mjs           # DATA-06 단위 테스트 (합성 데이터)
node tests/data/mandalart-privacy.test.mjs   # 공개 저장소 유출 가드
node scripts/mandalart/validate-private.mjs /path/to/private.json
node scripts/mandalart/validate-private.mjs /path/to/private.json --public
```

`validate-private.mjs`는 개수·상태만 출력하고 제목·금액은 출력하지 않습니다.

## 9. 아직 하지 않은 것

- 실제 원본(구글시트·CRM·주식수익률 등) **연동**: 인증·권한 환경이 없어 `NOT_CONNECTED`로 둡니다.
- 화면(9×9 만다라트 UI, CEO실 대시보드, 통합 검색): `village.html`은 포로리 담당 3D 화면이라
  이번 범위에서 수정하지 않았습니다. `buildGrid()`·`buildLifePlannerView()` 결과를 그대로 쓰면 됩니다.
- 자연어 수식의 실행 코드화: `ratio`·`reserve_months`는 입력값이 정해진 뒤 별도 검증이 필요합니다.
