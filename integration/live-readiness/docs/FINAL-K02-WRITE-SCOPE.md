# FINAL-K02 — `/messages` 쓰기 권한을 메시지 단위로 내리는 규칙안

기준: `feature/village-final-integration` (FINAL-K01 `65309c9` 통합 위) · 2026-12-02 · 포로리
협업: 꼬미 피클 `[FINAL-K02]` 회신 (브라우저 `authorUid` · 부모 `.write` 제거 · 전체 삭제 영향)
**상태: 제안(PROPOSAL). Firebase 콘솔에 반영하지 않았습니다. 반영은 대표님 승인 후 단일 담당자(포로리)가 합니다.**

규칙안 원본: [`../rules/messages-write-scope.proposal.json`](../rules/messages-write-scope.proposal.json)
생성기·검사기: [`../rules.mjs`](../rules.mjs) (`buildMessagesWriteScopeFragment`, `checkWriteScope`)

---

## 0. 한 줄

지금 `/messages` 는 **부모 노드에 허용 3계정 `.write`** 가 있어 자식에서 취소할 수 없습니다(규칙 상속).
그래서 허용 계정끼리 서로의 메시지를 고치고 지울 수 있습니다. 이 안은 `.write` 를 **`/messages/$msgId` 하나로 내리고**,
작성자(`authorUid`) 기준으로 신규·수정·삭제를 나눕니다.

## 1. 현행(2026-12-02 10:37 KST 콘솔 실측) vs 제안

| 경로 | 현행 | 제안 | 영향 |
| --- | --- | --- | --- |
| `/messages/.read` | 허용 3계정 · `email_verified` | **같은 문자열 그대로** | 없음 |
| `/messages/.write` | 허용 3계정 — **부모에 있어 자식 취소 불가** | **없앰** | 자식 규칙이 유효해짐 |
| `/messages/$msgId/.write` | 없음 | 신규: 허용 3계정 + `!data.exists()` 면 `senderId:'boss'` + `authorUid === auth.uid`, 있으면 `data.authorUid === auth.uid` | 작성자 본인만 수정·삭제 |
| `/messages/$msgId/.validate` | 1차 적용분: `hasChildren(['sender','senderId','createdAt'])` + 이름/ID 길이·`text` 5,000자 | 필드별 `.validate` 16종(+`authorUid`) | 잘못된 값 403, 정상 값 그대로 |
| `/messages/$msgId/authorUid` | 없음(라이브 364건 전부 없음) | `auth.uid` 와 대조, 생성 후 불변 | 신규 작성만 기록, 기존 자료는 보존 |
| `/messages/$msgId/{sender,senderId,createdAt}` | 제약 없음 | 생성 후 **불변** | 발신자·시각 바꿔치기 차단 |
| `/messages/.indexOn` | `["createdAt"]` | 그대로 | 없음 |
| 그 밖(`meta`·`officeData`·`syncState`·`syncRequests`·`learningHub`·`village`·`private`) | 1차 적용분 | **이 안에서 건드리지 않음** | 없음 |

### 규칙 전문 (`$msgId/.write`)

```
auth != null && auth.token.email_verified === true && (<ALLOWED_EMAIL_1..3>) && (
  !data.exists()
    ? (newData.child('senderId').val() === 'boss'
       && newData.child('createdAt').isNumber()
       && newData.child('authorUid').val() === auth.uid)
    : data.child('authorUid').val() === auth.uid
)
```

## 2. 라이브 데이터 영향 (읽기 전용 실측)

| 항목 | 값 | 의미 |
| --- | --- | --- |
| `/messages` 전체 | **364건** (2026-12-02 10:38 KST) | 1차 적용 뒤에도 늘고 있음 |
| `authorUid` 있는 메시지 | **0건** | 기존 364건은 **어떤 브라우저 계정도 수정·삭제 불가**(보존) |
| `senderId` 분포 | boss 165 · gomdeng 56 · mungchi 55 · porori 48 · kkoomi 39 · 없음 1 | 대표님 지시 165, 직원·답장 199 |
| 상태 | sent 194 · answered 136 · done 30 · working 3 · pending 1 | 진행 중 지시 1건 |
| 답장(`replyTo`) | 184건 | 이력 보존 대상 |
| 첨부 포함 | 14건 | 규칙은 개수·용량 상한을 검사하지 않음(화면 계약) |

## 3. 화면·워커 호환성

### 3-1. `index.html` (운영 대시보드) — **규칙 적용 전 함께 손봐야 함**

| 동작 | 현행 payload | 규칙 적용 후 |
| --- | --- | --- |
| 보내기 `POST /messages.json` | `authorUid` 없음 | **403** — `authorUid` 를 보내야 통과 |
| 재시도 `PATCH {status:'pending',retryCount,...}` | 자기 메시지 | 통과(작성자) · **레거시 364건은 403** |
| 수정 `PATCH {text,...,editedAt}` | 자기 메시지 | 통과(작성자) · 레거시 403 |
| 한 건 삭제 `DELETE /messages/{id}` | — | 자기 메시지만 · 레거시·직원 답장 403 |
| 대화 전체 삭제 `DELETE /messages.json` | 부모 쓰기로 통과 | **403** — 부모 `.write` 제거 |
| `말하는 사람` 선택(`senderId` = 직원) | 가능 | **403** — 브라우저는 `boss` 만 |

- 최소 패치 [`../patches/0002-index-authorUid.patch`](../patches/0002-index-authorUid.patch) (2줄, `git apply --check` 통과) 로 **보내기**는 살릴 수 있습니다.
- `말하는 사람` 선택과 대화 전체 삭제는 **규칙 적용과 같은 창에서 정리**해야 합니다(둘 다 운영 화면 변경이라 별도 승인).

### 3-2. AI Village (`village-s0.html` → `js/village-final.js`) — **이번 통합에서 반영**

- `buildLiveDirective()` 가 `authorUid` 를 붙이고, 계약 검사를 통과해야 POST 합니다(UID 없으면 전송 중단).
- 재시도는 계약 전이표(`error|failed → pending`) 안에서만.
- 브라우저에서 `senderId` 가 `boss` 가 아니면 거부(`BROWSER_SENDER_MUST_BE_BOSS`).
- 대화 전체 삭제(`clearAll`)는 규칙 적용 후 403 — 설정 안내 문구 교체 필요(별도 승인).

### 3-3. 워커(서비스 계정) — 영향 없음

- `rtdb.py`·`sync_worker.py`·감시 스크립트는 관리자 토큰이라 규칙을 우회합니다.
- 직원 답장은 `authorUid` 없이 만들어집니다(`chat-bridge-live.mjs` → `reply()`), 그래서 **브라우저에서 수정·삭제되지 않습니다**(이력 보존).
- 다만 워커가 만드는 값도 계약 어휘 안에 있어야 합니다 — 규칙이 잡아 주지 못하므로 `chat-bridge-live.mjs` 가 `sent`/`done`/`error`·`target:''`·`mentions:[]` 를 강제합니다.

## 4. `sender`↔`senderId` 짝은 인증이 아니다

- 규칙의 짝 검사는 **스키마 정합성**(저장 형태가 어긋나지 않게)만 합니다.
- 직원 발신자 인증은 규칙이 아니라 **경로 분리**로 보장합니다: 브라우저는 `boss` 만 쓰고, 직원 발신·회신·상태 전이는 서비스 계정 워커만 합니다.
- 계정 자체가 뚫리면 작성자 구분도 뚫립니다(2단계 인증·계정 관리가 최종 경계).

## 5. 적용 순서 (승인 후)

1. `patches/0002-index-authorUid.patch` 적용 → `index.html` 배포 전 검수(같은 창).
2. 콘솔 규칙 전체 백업(`secrets/` 또는 `downloads/`, 저장소 커밋 금지).
3. 콘솔 `rules.messages` 노드를 `rules/messages-write-scope.proposal.json` 의 `rules.messages` 로 교체.
4. `<ALLOWED_EMAIL_1..3>` 을 콘솔에서만 실제 값으로.
5. 게시 → 아래 6항 확인 → 문제 시 백업 JSON 붙여넣기(1분 복구).

### 적용 직후 확인 (허용 계정 · `[TEST]` 메시지)

| # | 확인 | 기대 |
| --- | --- | --- |
| 1 | `POST` 새 지시(`authorUid` 포함, `senderId:'boss'`, `mentions:[]` + `[TEST]`) | 200 |
| 2 | 같은 메시지 `PATCH {status:'received'}` → `working` → `error` → `pending(retryCount:1)` | 모두 200 |
| 3 | `DELETE /messages/{내 메시지}` | 200 |
| 4 | `PATCH /messages/{남의 메시지}` · `DELETE /messages/{남의 메시지}` | 403 |
| 5 | `POST {senderId:'kkoomi'}` (브라우저) · `POST` without `authorUid` | 403 |
| 6 | `DELETE /messages.json` | 403 (의도) |
| 7 | 비로그인 `GET /messages.json` | 401 |

## 6. 한계 (문서화)

- `authorUid` 는 **브라우저가 스스로 적는 값**입니다. 규칙이 `auth.uid` 와 대조하므로 남의 UID 를 적을 수는 없지만, 계정 탈취에는 무력합니다.
- 첨부 개수(3)·합계 용량(1.5MB)은 RTDB 배열 길이를 셀 수 없어 화면·로컬 검사에서만 막습니다.
- 기존 364건은 영구히 브라우저 수정·삭제 불가입니다(보존이 목적). 정리가 필요하면 워커(서비스 계정)로만 가능합니다.
- 전체 삭제 기능은 없어집니다(부모 쓰기 제거). 필요하면 워커 경로로 대체해야 합니다.
