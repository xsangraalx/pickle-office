# RTDB 규칙 변경 계획 — 현행 vs 변경 (포로리 공동 제출 5항목)

기준: `feature/village-live-readiness` (부모 `55aae5c`) · 2026-12-02 · 꼬미 피클
**상태: 제안(PROPOSAL). Firebase 콘솔에 아직 반영하지 않았습니다. 반영은 대표님 승인 후에만 합니다.**

규칙안 원본: [`../rules/live-readiness-rules.proposal.json`](../rules/live-readiness-rules.proposal.json)
(생성기 [`../rules.mjs`](../rules.mjs) · `scripts/build-rules-proposal.mjs`)

---

## 0. 한 줄 요약

지금 콘솔 규칙은 `messages` 에 **길이·어휘·발신자 검사가 없고**, `officeData`·`syncState` 는 브라우저에
**쓰기 권한이 열려 있습니다**(현재 화면은 쓰지 않음). 이번 변경은 세 가지입니다.

1. `/messages` 에 **필드별 `.validate`** 를 추가한다 — 발신자 어휘·이름 짝, 상태 어휘, 본문 5,000자,
   멘션·target 어휘, 재시도·오류 사유 길이. `.read`·`.write` 는 **현행 그대로**.
2. `/officeData`·`/syncState` 의 브라우저 쓰기를 닫는다 — 쓰기는 서비스 계정 워커만.
   예외: 화면이 실제로 쓰는 `/officeData/weeklyScheduleHidden` 한 경로만 허용.
3. `/village`(허용 3계정 읽기 전용)·`/private`(소유자 1명 읽기, 쓰기 없음) 조각을 추가한다.

`/meta`·`/learningHub`·`/syncRequests` 는 **건드리지 않습니다**(현행 유지).

---

## 1. 현행 vs 변경 비교

| 경로 | 현행(콘솔·`docs/rtdb-rules.json` 기준) | 변경(추가 조각) | 영향 | 되돌리기 |
| --- | --- | --- | --- | --- |
| `/messages` `.read`/`.write` | 허용 3계정 · `email_verified` | **같은 문자열 그대로** | 없음 | — |
| `/messages/$id` 필드 | `.validate` 없음(무엇이든 저장) | `sender`·`senderId`·`text`·`status`·`target`·`mentions[]`·`replyTo`·`createdAt`·`editedAt`·`retryCount`·`retriedAt`·`errorReason`·`assignedTo`·`room`·`v`·`attachments[]` 길이·어휘 검사 | 잘못된 값 저장이 **거부**됨(403). 정상 값은 그대로 | 조각 제거 후 저장 |
| `/messages/$id/senderId` | 없음 | `boss` 는 **허용 3계정 중 어느 계정이든** 가능, 그 밖의 값은 거부. 어휘 6개만 | 대표님 3계정 모두 종전대로 발신 | 조각 제거 |
| `/messages/$id/sender` | 없음 | 이름과 `senderId` **짝** 검사(`대표님`↔`boss` …) | `대표님`+`kkoomi` 같은 어긋난 조합 거부 | 조각 제거 |
| `/officeData` | 읽기·쓰기 허용 3계정 | 읽기 허용 3계정, **쓰기 false** + `weeklyScheduleHidden` 만 쓰기 허용 | 화면의 주간 일정 숨김 토글 유지, 그 밖의 브라우저 쓰기 차단 | 조각 제거(현행 복귀) |
| `/syncState` | 읽기·쓰기 허용 3계정 | 읽기 허용 3계정, **쓰기 false** | 화면은 읽기만 하므로 영향 없음. 워커는 서비스 계정(규칙 우회) | 조각 제거 |
| `/syncRequests` | 읽기·쓰기 허용 3계정 | **변경 없음** | 화면의 동기화 버튼 그대로 | — |
| `/meta` | 읽기 공개(시각만), 쓰기 허용 3계정 | **변경 없음** | 감시용 신호 그대로 | — |
| `/learningHub` | 허용 3계정(콘솔 반영 여부는 별도 확인) | **변경 없음** | 학습 탭 그대로 | — |
| `/village` | 없음(루트 차단) | 읽기 허용 3계정, 쓰기 false | AI Village 화면이 승인 계정에서 열림 | 조각 제거(다시 401) |
| `/private` | 없음(루트 차단) | `auth.uid === '<OWNER_UID>'` 읽기, 쓰기 false | 소유자 1명만 개인 영역 | 조각 제거(다시 401) |
| 루트 `.read`/`.write` | `false` | **변경 없음** | — | — |

- 허용 계정 표기는 저장소에 원문을 두지 않습니다. 콘솔에서 `<ALLOWED_EMAIL_1..3>` 을 실제 이메일로,
  `<OWNER_UID>` 를 대표님 본인 계정 UID 로 바꿔 넣습니다. 화면 코드(`index.html`·`config.mjs`)의
  `ALLOWED_EMAIL_SHA256` 3개와 **같은 계정**입니다.
- 업무용 계정(해시 `24c3e5d5…`)은 이미 화면 허용 목록에 있습니다. **동결 코드 수정 불필요** —
  콘솔 규칙의 이메일 3개에 이 계정이 들어 있는지만 확인하면 됩니다(§5 사전 점검 0번).

---

## 2. 경로별 권한 범위 (변경 후)

| 경로 | 비로그인 | 허용 3계정(브라우저) | 소유자 | 서비스 계정 워커(`rtdb.py`) |
| --- | --- | --- | --- | --- |
| `/messages` | 401 | 읽기·쓰기(값 검사 통과 시) | 같음 | 읽기·쓰기(규칙 우회 — 기존과 동일) |
| `/meta/lastMessageAt` | 200(시각만) | 읽기 / `/meta` 쓰기 | 같음 | 쓰기 |
| `/officeData` | 401 | **읽기만** (+`weeklyScheduleHidden` 쓰기) | 읽기만 | 쓰기 |
| `/syncState` | 401 | **읽기만** | 읽기만 | 쓰기 |
| `/syncRequests` | 401 | 읽기·쓰기(현행) | 같음 | 읽기·쓰기 |
| `/learningHub` | 401 | 읽기·쓰기(현행) | 같음 | 읽기·쓰기 |
| `/village` | 401 | 읽기만 | 읽기만 | 쓰기 |
| `/private` | 401 | 401 | **읽기만** | 쓰기 |
| 그 밖(루트) | 401 | 401 | 401 | 전체(관리자) |

워커가 규칙을 우회하는 근거: `rtdb.py` 는 서비스 계정(`firebase-adminsdk-…`)의 OAuth 토큰으로
`?access_token=` 을 붙입니다. 2026-12-02 읽기 전용 조회에서 `/messages.json?orderBy="createdAt"&limitToLast=20` 이
200 으로 응답하는 것을 확인했습니다(규칙과 무관하게 관리자 권한).

---

## 3. `#chat` · `index.html` · 워커 영향 분석

### 3-1. `index.html` 이 실제로 보내는 요청 (전수 확인)

| 요청 | 쓰는 값 | 변경 후 |
| --- | --- | --- |
| `POST /messages.json` | `sender`, `senderId`, `target`, `mentions`, `text`, `createdAt`, `createdAtISO`, `status:"pending"`, `room`, `v`, (첨부 시 `attachments`, `attachmentsV`) | 통과 — 어휘·길이 검사 모두 충족. **첨부 전용 `text:""` 허용** |
| `PATCH /messages/{id}` (재시도) | `status:"pending"`, `retryCount`+1, `retriedAt`, `errorReason:""` | 통과 |
| `PATCH /messages/{id}` (수정) | `text`, `target`, `mentions`, `editedAt`, `editedAtISO` | 통과(멘션은 본문에서 다시 계산, `target` 은 `""`/`@대상`/`@전체`) |
| `DELETE /messages/{id}.json` | — | 통과 — 삭제는 `.write` 로만 판정, `.validate` 는 값이 있을 때만 평가 |
| `DELETE /messages.json` (대화 전체 삭제) | — | 통과(같은 이유). **승인 후 §5 사후 10번으로 실측 확인** |
| `PATCH /meta.json` | `lastMessageAt`, `lastSenderId`, `updatedAtISO` | 통과(변경 없음) |
| `PATCH /officeData/weeklyScheduleHidden.json` | 숨김 토글 patch | 통과(이 한 경로만 쓰기 허용) |
| `POST /syncRequests.json` | `section`, `label`, `requestedBy`, `requestedAt`, `status` | 통과(변경 없음) |
| `GET /syncState.json`·`/officeData/...`·`/learningHub`·`/messages.json` | — | 통과(읽기) |

- 발신자: 화면의 `말하는 사람` 선택값이 `senderId` 가 됩니다. **대표님이 3계정 중 어느 계정으로
  로그인해도 `boss` 발신이 허용**됩니다(협의 사항). 허용 목록 밖 계정은 `.write` 에서 이미 차단됩니다.
- 화면 코드의 `allowed()` 는 SHA-256 계산이 실패하면 **통과 쪽으로 기울는**(`catch(() => true)`) 구현입니다.
  실제 차단은 서버 규칙이 하므로 보안 구멍은 아니지만, fail-closed 로 바꾸는 패치를
  [`../patches/0001-chat-auth-fail-closed.patch`](../patches/0001-chat-auth-fail-closed.patch) 로 준비했습니다
  (**적용하지 않음**, 승인 후 선택).

### 3-2. 워커(`💬-실시간-지시-감시`)

- `check.sh` → `GET /messages.json`, `GET /syncRequests.json` (서비스 계정) — 영향 없음.
- `sync_worker.py` → `PATCH /messages/{id}`, `POST /messages.json`(답장), `PATCH /meta.json`,
  `PATCH /officeData`, `PATCH /syncState` (서비스 계정) — 규칙 우회로 영향 없음.
- 다만 **워커가 만드는 답장·상태 값도 계약 어휘 안에 있어야** 합니다(서버 검사를 우회하므로 규칙이 잡아 주지 못함).
  `chat-bridge-live.mjs` 의 `reply()`·`finish()` 가 `sent`/`done`/`error`·`target:""`·`mentions:[]` 를 강제합니다.

### 3-3. AI Village(`village.html`·`js/village-access-boot.js`)

- `/village` 는 지금 루트 차단으로 401 입니다. 조각을 넣으면 허용 3계정에서 읽기만 열립니다(쓰기 없음).
- `/private` 는 소유자 1명만. 개인 영역(만다라트·수익·투자·Life House)은 화면 게이트와 별개로 **규칙이 최종 차단**합니다.
- 화면 숨김은 인증이 아닙니다. 로그아웃·만료 시 메모리 정리(`clearPrivateState`)는 기존 접근제어 모듈이 담당하고,
  `#chat` 화면은 잠금 시 `state.messages=[]`·폴링 중단·본문 숨김을 이미 수행합니다(정적 검사로 확인 — `scripts/check-index-auth.mjs`).

---

## 4. 1분 내 콘솔 JSON 복구 절차

> 목표: 문제 발견 → **60초 안에 현행 규칙으로 복귀**. 규칙 저장은 부분 적용이 없어(저장 실패 시 아무 것도 안 바뀜)
> “붙여 넣기 → 저장” 한 번이면 원상복구됩니다.

**사전(승인 직후, 변경 전 5분)**
1. Firebase 콘솔 → Realtime Database → 규칙 → 현재 JSON **전체 복사**.
2. 워크스페이스 비공개 파일로 저장: `secrets/rtdb-rules-before-YYYYMMDD-HHMM.json` (저장소·공개 금지).
3. `node scripts/live-readiness/verify-live-gate.mjs` → `401/401/200` 기준선 기록.

**복구(문제 발생 시)**
1. 콘솔 규칙 편집창에 3번에서 저장한 JSON **전체**를 붙여 넣는다.
2. `게시` 클릭. (실측상 저장은 수 초 내 반영)
3. 같은 창에서 `curl -s -o /dev/null -w "%{http_code}" <DB>/messages.json` → **401**,
   `<DB>/meta/lastMessageAt.json` → **200** 확인.
4. `verify-live-gate.mjs` 재실행 → 세 줄이 기준선과 같으면 복구 완료.
5. #chat 화면 새로고침 → 로그인 계정에서 읽기·보내기 1회 확인.

**복구 판정 기준**: 위 3·4가 통과하면 1분 안에 복구된 것입니다. 통과하지 않으면 콘솔의 `규칙 기록`(배포 이력)에서
직전 버전을 다시 게시합니다.

---

## 5. `[TEST]` 태그 격리 테스트 시나리오

원칙: **감시기가 집지 않는 메시지로만** 검사합니다. 감시 조건은 `status === "pending"` + `replyTo` 없음 +
`mentions` 에 `@꼬미`/`@전체` 포함이므로, `[TEST]` 메시지는 **멘션을 비우고**(`mentions: []`) 본문 앞에 `[TEST]` 를 붙입니다.
→ 어떤 피클도 실행하지 않습니다. 끝나면 전부 삭제합니다.

### 사전 점검(규칙 적용 전, 1분)
0. 콘솔 규칙의 이메일 3개에 업무용 계정(해시 `24c3e5d5…`) 이 있는지 확인. 없으면 **이메일만** 추가(코드 수정 없음).

### 적용 직후 검증(브라우저 #chat 로그인 상태 콘솔 또는 `[TEST]` 스크립트)

| # | 쓰기 | 기대 |
| --- | --- | --- |
| 1 | `POST /messages` `[TEST]` 본문 + `mentions: []`, `status:"pending"` | **성공**(저장) · 감시기 미수집 |
| 2 | 같은 메시지 `PATCH` `{status:"received", assignedTo:"kkoomi"}` | 성공 |
| 3 | 같은 메시지 `PATCH` `{status:"working"}` | 성공 |
| 4 | 같은 메시지 `PATCH` `{status:"error", errorReason:"[TEST] 확인"}` | 성공 |
| 5 | 같은 메시지 `PATCH` `{status:"pending", retryCount:1, retriedAt:<now>, errorReason:""}` | 성공(재시도 호환) |
| 6 | 같은 메시지 `PATCH` `{text:"[TEST] 수정", target:"", mentions:[], editedAt:<now>, editedAtISO:"…"}` | 성공(수정 호환) |
| 7 | `DELETE /messages/{id}.json` | 성공(한 건 삭제 호환) |
| 8 | 첨부 전용 `POST` `{text:"", attachments:[1건]}` | 성공(`text:""` 허용) |
| 9 | `POST` `{sender:"대표님", senderId:"kkoomi", …}` | **거부(PERMISSION_DENIED)** — 이름·ID 짝 |
| 10 | `POST` `{senderId:"boss"}` 을 허용 3계정 각각에서 | **3계정 모두 성공** |
| 11 | `POST` `{senderId:"hacker"}` / `{text:"x".repeat(5001)}` / `{target:"@엉뚱"}` / `{mentions:["@엉뚱"]}` / `{status:"hacked"}` | **모두 거부** |
| 12 | `DELETE /messages.json` (대화 전체 삭제) | 성공 — **실데이터 백업 후** 마지막에 1회(또는 `[TEST]`만 남긴 상태에서) |

- 9·11 은 실패해야 정상이므로 아무 것도 남지 않습니다.
- 12 는 되돌릴 수 없으므로, 실행 전 대화 내보내기(화면 캡처 또는 `GET /messages.json` 백업)를 한 뒤
  `[TEST]` 만 남은 상태에서 확인하거나, 운영 중에는 7번(한 건 삭제)으로 대체합니다.
- 정리: `[TEST]` 로 시작하는 메시지를 모두 삭제하고 `GET /messages.json` 에 `[TEST]` 가 0건인지 확인.

### 실패 시
- 콘솔 저장 자체가 실패하면(표현식 오류) **아무 것도 바뀌지 않았습니다** — 오류 문구를 기록하고 중단.
- 저장은 됐는데 정상 요청이 거부되면 §4 로 즉시 복구하고, 거부된 요청·값·시각을 기록합니다.
