# 러닝센터 학습 데이터 (DATA-08)

AI 강의실·실습실·독서 라운지·지식 아카이브·실무 적용 연구실·성장 기록실의
**데이터 계층**입니다. 3D 러닝센터 화면은 포로리 담당이라 이 모듈은 건드리지 않습니다.

- 코드: `modules/data/learning.mjs` (의존: DATA-06 `mandalart.mjs`, DATA-07 `kpi.mjs`)
- 테스트: `tests/data/learning.test.mjs`

## 1. 학습 기록

| 필드 | 설명 |
| --- | --- |
| `id` | 고유 학습 ID |
| `type` | `course` · `reading` · `practice` · `study` · `video` · `workshop` · `other` |
| `topic` | 주제 |
| `started_at` · `minutes` | 학습 일시와 실제 시간(분) |
| `status` | `planned` · `in_progress` · `completed` · `dropped` |
| `source` | `manual` · `learning_hub` · `millie` · `screenshot` · `ai` |
| `actor` | `user` · `ai` |
| `verification_status` | `unverified` · `verified` · `rejected` |
| `evidence_id` | 증빙 참조 (원문은 저장하지 않음) |
| `goal_id` | v3.0 목표 ID (`M27-aa-ss`) |
| `applied_to_work` | 학습 내용의 실제 업무 적용 여부 |

## 2. 활동 4구분

`ACTIVITY`로 네 가지를 **항상 따로** 셉니다.

- `ai_recommendation` AI 추천
- `ai_summary` AI 요약·생성 자료
- `user_study` 사용자 실제 학습
- `work_application` 실제 업무 적용

사용자 학습 시간(`userVerifiedMinutes`)은 **사용자 주체 + 완료 + 검증됨** 기록만 합산합니다.
AI가 만든 자료만으로 학습 KPI를 달성 처리하지 않습니다.

## 3. 독서

- 고유 도서 ID, 제목·저자, 상태(`to_read` · `reading` · `finished` · `paused`)
- 독서 시작일·완독일, 실제 독서 시간(분), 노트·핵심 인사이트
- **중복 방지**: 제목·저자를 공백·괄호만 정리한 키(`bookKey`)로 같은 책을 하나로 묶습니다.
  스크린샷을 다시 가져와도 사본이 생기지 않습니다.
- `ai_summary`는 사용자 노트·인사이트와 분리해 저장합니다.

## 4. 밀리의 서재

공식 API가 없으므로 **수동 입력과 스크린샷 추출 결과를 받는 정규화 인터페이스**만 둡니다.

```js
const millie = createMillieAdapter();
millie.status;                        // NOT_CONNECTED
millie.normalizeImport({ mode: 'screenshot', records: [...] });
millie.capabilities;                  // officialApi:false, loginAutomation:false,
                                      // credentialStorage:false, paidApi:false
```

- 비공식 로그인 자동화, 인증정보 저장, 유료 API 사용은 하지 않습니다.
- 스크린샷 추출값은 사용자 확인 전까지 `unverified`입니다.

## 5. 기존 AI Learning Hub

`createLearningHubAdapter({ pageAvailable, records })`는 **읽기 전용** 어댑터입니다.

- `pageAccess`: `available` / `unverified`
- `dataConnection`: `read_only` / `NOT_CONNECTED`

페이지가 열린다고 데이터가 연결된 것은 아닙니다. 두 값을 따로 보고합니다.
기존 HTML과 포로리 담당 파일은 수정하지 않습니다.

## 6. 만다라트 연계

- 승인된 v3.0 JSON의 목표 ID만 사용합니다. 과거 `M01–M08` 체계는 쓰지 않습니다.
- 달성률은 DATA-06 계산 엔진 결과를 그대로 보여 줍니다(중복 계산 없음).
- `learningGoalIds`는 `source: "learning"` 목표 목록입니다(현재 승인본 2개).
- 학습 추천·AI 요약·실제 학습·업무 적용은 위 4구분으로 따로 집계합니다.

## 7. 보안

- 개인 독서 목록·노트·목표·증빙 원문은 이 모듈에 넣지 않습니다.
- `buildLearningPublicView()`는 기본적으로 **분 단위 시간을 숨깁니다**(`minutes: null`).
  `exposeProgress: true`는 합성 데이터나 공개가 승인된 경우에만 씁니다.
- 실제 연결이 없으면 `NOT_CONNECTED`이고, 추정치를 만들지 않습니다.

## 8. 경고

`buildLearningAlerts()`:

- `AI_ONLY_NO_USER_STUDY` AI 요약만 있고 사용자 학습 기록이 없음
- `MILLIE_NOT_CONNECTED` 밀리의 서재 미연동
- `LEARNING_HUB_DATA_NOT_CONNECTED` 학습 허브 데이터 미연동
- `PAGE_OPEN_WITHOUT_DATA` 페이지는 열리는데 데이터는 미연동

## 9. 실행

```bash
node tests/data/learning.test.mjs
```
