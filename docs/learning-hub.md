# AI Learning Hub — 개인 AI 학습 관리

`index.html` 상단 탭 **`📚 AI Learning Hub`** (`https://xsangraalx.github.io/pickle-office/#learning`) 의 저장소 계약입니다.
AI 관련 지식·기술·서비스·자동화 방법을 모아 두고 자투리 시간에 학습·적용까지 관리하는 개인 학습 공간입니다.

```
원본(유일)   노션 `AI 자동화 참고` 페이지 하위 `AI Learning Hub` DB (페이지 ID 는 공개 저장소에 적지 않음)
             └ 피클이 등록·수정할 때 요약 데이터만 아래 RTDB 로 동기화
조회·편집     Firebase RTDB /learningHub          (승인된 Google 계정만 — 규칙이 최종 차단)
화면          index.html `#learning` 탭           (공개 저장소에 학습 데이터·개인 메모 없음)
요약 위젯     index.html `#board` 의 `AI 역량 개발` 카드 (같은 /learningHub 데이터 · 요약 지표만)
```

- **운영 총괄 — 채티(CSO·전략기획실).** 모든 피클이 업무 효율화·자동화·사업 성장에 도움이 되는 자료를 등록·추천합니다.
  단순 AI 뉴스보다 실제 업무에 바로 쓰는 자료를 먼저 올립니다. 화면(`#learning`)과 `/learningHub/meta/operatingLead` 에 함께 적혀 있습니다.
- 예전 공개 학습 페이지 `ai-study.html` 은 이 탭으로 통합되었습니다(11건 병합, 주소는 `#learning` 으로 자동 이동).
  자료 목록은 `docs/ai-learning-guide.md`.

- **공개 저장소·GitHub Pages 에는 학습 데이터를 두지 않습니다.** `data/*.json` 도, `index.html` 안의 임베드 데이터도 없습니다.
  화면은 로그인한 허용 계정의 ID 토큰으로 `/learningHub` 를 읽어 그립니다.
- 개인 메모·학습 완료 상태는 RTDB 에 있으므로 PC·모바일이 같은 값을 봅니다(화면 15초 폴링 + 저장 즉시 반영).

## 1. 스키마

```
/learningHub
  /items/{id}                  학습 항목 한 건 (항목마다 따로 씀 — 동시 등록에도 서로 덮어쓰지 않음)
  /meta                        { updatedAt, schemaVersion, operatingLead, merge }  마지막 갱신·운영 담당 표시용
```

### `/learningHub/items/{id}` — 기본 7개 컬럼 (꼬미 확정 노션 기준)

| 필드 | 노션 컬럼 | 값·형식 | 필수 |
| --- | --- | --- | --- |
| `id` | (고유 ID) | 등록 시 URL 해시 `lh_` + sha256 앞 16자 — 같은 URL 이면 같은 id | ✔ |
| `title` | 제목 | 문자열 | ✔ |
| `category` | 분야 | `숏폼` · `블로그` · `자동화` · `도구` (다른 값도 저장·표시 가능) | ✔ |
| `url` | 링크 | http/https 주소 — **등록 전 중복 확인** | ✔ |
| `status` | 상태 | `미시청` · `학습중` · `적용완료` | ✔ |
| `owner` | 등록자 | `대표님` · `채티` · `꼬미` · `곰뎅` · `포로리` · `뭉치` | ✔ |
| `createdAt` | 등록일 | `YYYY-MM-DD` | ✔ |
| `memo` | 핵심 메모 | 문자열 — 화면에서 바로 편집·저장하는 개인 메모 | |

### 선택 필드 (있으면 상세 보기에 표시, 없으면 깔끔히 빈칸)

| 필드 | 뜻 | 형식 |
| --- | --- | --- |
| `favorite` | 즐겨찾기 | boolean |
| `recommended` | 피클 추천 (오늘의 추천 후보) | boolean |
| `summary` | 핵심 요약 | 문자열 |
| `reason` | 학습 필요성(학습이 필요한 이유). `necessity` 로 들어와도 같은 값으로 읽습니다 | 문자열 |
| `applyPlan` | 내 업무에 적용할 방법 | 문자열 |
| `practiceTask` | 실습 과제 | 문자열 |
| `durationMin` | 예상 학습 소요 시간 | 숫자(분) |
| `difficulty` | 난이도 | `입문` · `중급` · `고급` 등 문자열 |
| `priority` | 우선순위 | `높음` · `보통` · `낮음` (없으면 `미지정` 으로 표시) |
| `applied` | **학습 완료 후 실무 적용 여부** — `status` 와 별도 기록 | boolean (없으면 `미기록`) |
| `appliedNote` | 적용 메모 — 어디에 어떻게 적용했는지 | 문자열 |
| `appliedAt` | 적용 기록일 | `YYYY-MM-DD` |
| `completedAt` | 학습 완료일 | `YYYY-MM-DD` (상태가 `적용완료` 가 될 때 채움) |
| `updatedAt` | 마지막 수정 시각 | ISO 8601 |
| `source` | 등록 경로 | `Pickle Office 웹` · `ai-study.html 통합 …` 등 |

`status`(학습 상태)와 `applied`(실무 적용)는 다른 축입니다 — 학습을 마쳤어도 업무 적용은 아직일 수 있고,
그 반대도 있습니다. 화면은 상태 배지 옆에 `업무 적용 ✓` 를 따로 보여 주고, 상세 패널에서 토글·메모를 기록합니다.

### 값이 다를 때 (안전 표시)

- `status` 는 아래 표기들을 **3단계로 읽습니다**(쓰기는 항상 `미시청`·`학습중`·`적용완료`).
  `학습 대기`·`대기` → `미시청` / `학습 중`·`진행 중` → `학습중` /
  `학습 완료`·`실습 완료`·`업무 적용 완료`·`완료` → `적용완료`
- `category` 가 4개 밖의 값이면 그 값을 그대로 배지로 보여 주고 필터 칩에도 넣습니다. 버리지 않습니다.
- 모르는 상태·필드는 무시하고 기본값으로 그립니다. 없는 값을 0이나 추정값으로 채우지 않습니다.

## 2. 등록 공통 규칙 — "AI 학습노트에 추가해 줘"

곰뎅·꼬미·포로리·뭉치 누구에게 요청해도 **같은 저장소(`/learningHub/items`)·같은 스키마**를 씁니다.

1. **URL 정규화** — 소문자 호스트, `www.` 제거, 끝 `/` 제거, `utm_*`·`fbclid`·`gclid`·`si`·`feature` 등 추적 파라미터 제거.
2. **중복 확인** — `/learningHub/items.json` 을 읽어 같은 정규화 URL(또는 같은 `id`)이 있으면 **새로 만들지 않고**
   기존 항목의 제목을 알려 줍니다. 있으면 `memo`·`status` 같은 필드만 필요하면 PATCH.
   **제목도 함께 봅니다** — 기호·공백·괄호를 뺀 제목이 같으면 같은 주제로 보고 막고, 2글자 묶음 유사도가 80% 이상이면
   (예: `GitHub Skills — Introduction to GitHub` / `GitHub Learn — Introduction to GitHub` 같은 표기 차이) 한 번 더 확인합니다.
3. **id 계산** — 정규화 URL 의 `sha256` 앞 16자 → `lh_xxxxxxxxxxxxxxxx`. 같은 URL 은 항상 같은 키라
   동시에 두 곳에서 등록해도 항목이 두 개로 갈라지지 않습니다.
4. **쓰기** — 새 항목은 `PUT /learningHub/items/{id}.json`(없을 때만), 상태·메모 변경은
   `PATCH /learningHub/items/{id}.json`(`{status, memo, completedAt, updatedAt}`).
   `POST /learningHub/items.json` 으로 통째로 밀어 넣지 않습니다(다른 항목을 덮어쓸 수 있음).
5. `owner` 는 등록한 피클 이름, `createdAt` 은 `Asia/Seoul` 오늘 날짜, `status` 는 `미시청` 으로 시작합니다.
6. **추측 금지** — 원문에서 확인하지 못한 요약·이유·적용 방법·소요 시간은 비워 둡니다. 지어내지 않습니다.
7. 피클이 업무 중 발견한 추천 주제는 `recommended: true` 로 넣어 "오늘의 추천 학습 3개" 후보가 되게 합니다.

### 데이터가 유실되지 않는 이유

- 저장 단위가 **항목 하나**입니다. 여러 피클이 동시에 등록해도 각자 다른 키에 쓰므로 서로 덮어쓰지 않습니다.
- 상태·메모 변경은 `PATCH`(부분 갱신)이라 동시에 눌러도 마지막 값만 남고 다른 필드는 그대로입니다.
- `id` 가 URL 해시라 같은 링크를 두 번 등록해도 한 건으로 모입니다.
- 같은 항목의 같은 필드를 두 사람이 동시에 고치는 경우만 마지막 저장이 이깁니다(충돌 알림 없음 — 화면 15초 폴링으로 곧 맞춰짐).

## 3. 화면 기능 (`#learning`)

| 기능 | 동작 |
| --- | --- |
| 로그인 잠금 | 허용 Google 계정이 아니면 목록·메모 대신 `🔒 지정된 계정만 볼 수 있는 학습 노트입니다` 안내만 표시 |
| 운영 담당 | 목록 위에 `운영 총괄 — 채티 · CSO·전략기획실` 과 “모든 피클이 업무 효율화·자동화·사업 성장 자료를 등록·추천” 안내 |
| 요약 카운트 | 전체 학습 · `미시청` · `학습중` · `적용완료` · ★ 즐겨찾기 |
| 달성률 | `적용완료 / 전체` 백분율 + 프로그레스바(전체가 0건이면 `—`) |
| 오늘의 추천 학습 3개 | `recommended` 우선, 그다음 `미시청` 최신 — 상단 카드 3개(적용완료 제외) |
| 필터 | 분야(`전체` + `숏폼`·`블로그`·`자동화`·`도구` + 들어온 다른 분야), 상태, ★ 즐겨찾기만, 예상 시간(5·10·20분 이하, 30분 이상 — 시간이 있는 항목이 있을 때만 노출) |
| 검색 | 제목·메모·링크·요약·이유·적용 방법·실습 과제 |
| 정렬 | 최신순 · 상태순 · 즐겨찾기 우선 · 우선순위순 |
| 카드 | 상태 전환(`미시청` → `학습중` → `적용완료`), 즐겨찾기 토글, 원문 새 창, 상세 |
| 상세 패널 | 요약·필요성·적용 방법·실습·원문·등록 정보 + **핵심 메모 편집·저장**, **실무 적용 여부 토글 + 적용 메모 저장**(`applied`·`appliedNote`·`appliedAt`), 상태 변경, 즐겨찾기, 수정, 삭제 |
| 직접 추가 | `＋ 학습 추가` — URL 정규화 중복 + 같은/비슷한 제목 검사 후 저장(같은 URL·같은 제목이면 기존 항목을 열어 줌) |

### 비서현황의 `AI 역량 개발` 위젯 (`#board`)

로그인한 상태에서 비서현황 맨 위에 실제 `/learningHub/items` 만으로 그리는 요약 카드입니다. 임의 샘플 수치는 쓰지 않습니다.

| 항목 | 내용 |
| --- | --- |
| 지표 | 전체 학습자료 수, 학습 대기(`미시청`), 진행 중(`학습중`), 완료(`적용완료`) |
| 달성률 | `완료 / 전체` % + 프로그레스바(`comp-bar`) |
| 우선순위 목록 | 미완료 항목 중 `priority` 높은 순 → 최신순 최대 3개(제목·우선순위 배지). 누르면 `#learning` 으로 이동해 상세를 엽니다 |
| 바로가기 | `학습하러 가기 →` = `#learning` |
| 안내 | 운영 총괄(채티) · 업무 적용 기록 건수 · 상세 목록·편집은 AI Learning Hub 탭에서 |

같은 데이터를 15초마다(화면이 보일 때만) 다시 읽으므로, AI Learning Hub 에서 바꾸면 위젯도 같이 바뀝니다.
로그아웃하면 위젯은 숨김(비서현황 잠금)됩니다.

## 4. 보안 — 승인 계정만

`docs/rtdb-rules.json` 의 `learningHub` 노드가 원본입니다. `messages`·`officeData` 와 같은 조건입니다.

```json
"learningHub": {
  ".read": "auth != null && auth.token.email_verified === true && (auth.token.email === '<ALLOWED_EMAIL_1>' || auth.token.email === '<ALLOWED_EMAIL_2>' || auth.token.email === '<ALLOWED_EMAIL_3>')",
  ".write": "auth != null && auth.token.email_verified === true && (auth.token.email === '<ALLOWED_EMAIL_1>' || auth.token.email === '<ALLOWED_EMAIL_2>' || auth.token.email === '<ALLOWED_EMAIL_3>')",
  "items": { ".indexOn": ["createdAt", "status", "category", "owner"] }
}
```

- 허용 계정 이메일은 공개 저장소에 적지 않습니다. 콘솔의 실제 규칙에만 넣고, `index.html` 은 같은 계정의 SHA-256 앞 32자(`ALLOWED_EMAIL_SHA256`)만 듭니다.
- 루트는 `.read:false`·`.write:false` 라서, 규칙에 `learningHub` 를 넣기 전에는 **승인 계정도 읽지 못합니다**(비로그인 GET 401).
  그래서 규칙 반영 전에도 데이터가 새지 않지만, 탭을 쓰려면 반드시 콘솔에 위 노드를 추가해야 합니다.
- 점검 (자격 증명 없이):

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app/learningHub.json
# 401 이면 차단 정상
```

## 5. 지금 상태

- 2026-11-29: 탭·화면·`/learningHub` 스키마·규칙 사본을 추가했습니다(규칙 `learningHub` 노드는 콘솔에 게시되어 라이브 적용 확인).
- 2026-11-29: 별도 페이지 `ai-study.html` 의 무료 학습자료 **11건을 `/learningHub/items` 로 병합**(중복 0, 기존 2건 보존).
  `schemaVersion` 2.0.0, `meta.operatingLead` = 채티. `ai-study.html` 은 `#learning` 으로 자동 이동하는 안내 페이지만 남겼습니다.
- 같은 날 비서현황 `AI 역량 개발` 위젯, 학습 달성률, 실무 적용 여부 기록(`applied`/`appliedNote`/`appliedAt`),
  같은/비슷한 제목 중복 검사를 추가했습니다.
- 노션 `AI Learning Hub` DB 가 원본입니다(2026-11-29 꼬미 측 확인). 초기 2건(`lh_8882596fb8fb2db9`, `lh_bc64dbd527eeb5b7`)은
  링크·분야 값이 전달되지 않은 채 제목만 있어, 확인된 값만 남기고 **삭제하지 않고 그대로 보존**했습니다.
  노션 DB·데이터 소스 ID 는 공개 저장소에 적지 않고 워크스페이스 내부 지침과 `/learningHub/meta/notion` 에만 둡니다.
- 이 워크스페이스의 노션 연결에는 이 DB 가 공유되어 있지 않아 자동 대조는 아직 없습니다.
  등록·수정은 피클이 노션을 읽어 위 스키마로 `/learningHub` 에 쓰는 방식입니다.
