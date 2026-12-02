# 메시지 보안 최종안 — 부모 상속 차단 · `authorUid` 소유권 · 레거시 호환 (FINAL-K02)

기준: `feature/village-message-security-final` (부모 `65309c9`) · 2026-12-02 · 꼬미 피클 · 포로리 합의 + **채티 R1 판정(조건부 PASS) 반영**
**상태: 제안(PROPOSAL). Firebase 콘솔에 반영하지 않았습니다. 실제 반영은 승인 후 단일 담당자(포로리)만 합니다.**

> **읽는 순서** — 본문 §3·§6 의 "업무 상태 6필드" 서술은 K02 초안이고, **부록 R1·R2(맨 아래)가 그것을 대체**합니다.
> 최종 기준: 브라우저 상태 쓰기는 **재시도(`error→pending`) + `retryCount`·`retriedAt`·`errorReason`**, 실행 상태·`assignedTo`·`completedAtISO` 는 워커 전용,
> 레거시는 `read_only`, 개별 삭제는 작성자 + 미선점 `pending`/`error` 만. 실제 규칙 문자열은 `docs/rtdb-rules-village-final.json` 이 정본입니다.

| 산출물 | 경로 |
| --- | --- |
| 단일 규칙안(전체 규칙) | [`docs/rtdb-rules-village-final.json`](rtdb-rules-village-final.json) |
| 생성기 + 같은 규칙의 로컬 판정기 | [`integration/message-security/rules-final.mjs`](../integration/message-security/rules-final.mjs) |
| 실행 경로(수신·중복 방지) 고정 | [`integration/message-security/execution-path.mjs`](../integration/message-security/execution-path.mjs) |
| 화면 패치(적용 안 함) | [`integration/message-security/patches/0002-chat-author-uid-boss-only.patch`](../integration/message-security/patches/0002-chat-author-uid-boss-only.patch) |
| 규칙 시뮬레이터 | [`integration/message-security/rule-simulator.mjs`](../integration/message-security/rule-simulator.mjs) — 생성된 규칙 문자열을 그대로 평가 |
| 검증 테스트 | `tests/message-security/*.test.mjs` (6파일 70그룹) |
| 데이터 연결 준비 | [`docs/data-connection-readiness.md`](data-connection-readiness.md) |

---

## 0. 한 줄 결론

지금 규칙은 `/messages` 의 **부모 `.write`(허용 3계정)** 가 모든 자식에 상속되어, 자식에 무엇을 걸어도 무효입니다.
그래서 K02 는 ① 부모 쓰기를 **닫고** ② 쓰기를 `$msgId` 로 내려 **작성자(`authorUid`)** 에 묶고 ③ 브라우저 작성은
**대표님 1인칭**만 허용하고 ④ 브라우저에는 **재시도 요청 하나**만 열어 둡니다(실행 상태는 워커 전용).
대가는 두 가지입니다 — **대화 전체 삭제가 막히고**, 규칙보다 **먼저 화면 패치가 배포**되어야 `#chat` 이 계속 동작합니다.

---

## 1. 위협 모델 — 무엇을 막고, 무엇을 못 막나

| # | 위협 | 지금 | K02 | 비고 |
| --- | --- | --- | --- | --- |
| T1 | 비로그인 접근 | 401 | 401 | 변화 없음 |
| T2 | 허용 목록 밖 계정 | 401 | 401 | 변화 없음 |
| T3 | 허용 계정이 **AI 직원 이름으로 발신**(사칭) | 가능 | **거부** | 브라우저 작성은 `senderId:"boss"` 만 |
| T4 | 허용 계정이 **남의 글 본문 변조** | 가능 | **거부** | `authorUid` 불일치 → 403 |
| T5 | 허용 계정이 **남의 글 삭제** | 가능 | **거부** | 작성자 + 안전한 상태에서만 |
| T6 | AI 직원 답장을 브라우저에서 변조·삭제 | 가능 | **거부** | 직원 글은 `senderId != boss` → 본문·삭제 불가(상태만) |
| T7 | 처리 중·완료된 지시의 **본문 사후 수정** | 가능 | **거부** | 본문은 `pending·received·error` 에서만 |
| T8 | 신원 필드(`senderId`·`createdAt`·`replyTo`) 바꿔치기 | 가능 | **거부** | 만든 뒤 불변 |
| T9 | 상태를 엉뚱한 값으로 바꾸기(완료 처리·중단 위장·중복 실행 유도) | 가능 | **거부** | 브라우저는 **재시도 요청**(error→pending)만 |
| T10 | 대화 전체 삭제(`DELETE /messages.json`) | 가능 | **거부** | 부모 `.write` 를 닫은 결과 |
| T11 | **AI 직원끼리** 서로의 글 변조 | 가능 | **규칙으로 못 막음** | 서비스 계정 워커가 규칙을 우회한다 — §7 |
| T12 | 워커 키 탈취 후 임의 쓰기 | 가능 | **규칙으로 못 막음** | 키 관리·실행 경로 통제의 몫 |
| T13 | 이름↔ID 짝만 맞춘 위조 | 가능 | 거부(스키마) | 짝 검사는 **스키마 검증**이지 인증이 아니다 |

- **인증 축은 `authorUid` 하나입니다.** 이름↔ID 짝은 오타·화면 버그를 잡는 스키마 검사로만 남깁니다(포로리 합의).

---

## 2. 인증 주체 구분 — 브라우저 vs 서비스 계정

| 주체 | 무엇으로 인증되나 | 규칙이 보나 | 쓸 수 있는 것 | 쓸 수 없는 것 |
| --- | --- | --- | --- | --- |
| 브라우저(대표님 3계정) | Firebase ID 토큰(`auth.uid`·`auth.token.email`) | **본다** | 대표님 1인칭 글 생성, 자기 글 수정·삭제, 모든 글의 업무 상태 6필드 | AI 직원 이름 발신, 남의 글 본문·삭제, 전체 삭제 |
| 서비스 계정 워커(`rtdb.py`·각 피클 실행) | Google 서비스 계정 OAuth(`?access_token=`) | **안 본다(우회)** | 전부(관리자) | — |

- 그래서 "AI 직원 발신"은 **규칙이 아니라 경로**로 구분됩니다. 브라우저에서 직원 이름을 고르는 UI(`말하는 사람`)는
  이제 규칙에 거부되므로, 패치에서 **선택기를 감추고 발신자를 `boss` 로 고정**합니다.
- 반대로 직원 글은 **워커가 만든 것만** 존재할 수 있습니다. 이 점이 T3·T6 를 성립시킵니다.

---

## 3. 부모 `/messages` 쓰기 상속 — 왜 지금까지 무효였나

```
현행:  messages: { ".read": <허용3>, ".write": <허용3> }        ← 부모가 열려 있음
       └ 어떤 자식에 ".write": false 를 걸어도, 부모의 true 가 이긴다 (권한은 위에서 아래로 상속)
```

RTDB 규칙은 **쓰기 경로와 그 조상**을 평가하고, **하나라도 허용하면 통과**합니다. 그래서 자식에 제한을 걸어도
부모가 열려 있으면 제한이 사라집니다(포로리 1차의 `$msgId .write` 시도가 무효였던 이유 — 양쪽 문서가 같은 결론).

K02 는 반대로 합니다.

```
K02:   messages: {
         ".read": <허용3>,          ← 유지
         ".write": false,           ← 부모를 닫는다 (전체 삭제 차단)
         "$msgId": {
           ".write": <작성자·레거시 규칙>,     ← 생성·수정·삭제는 여기서만
           "status": { ".write": <허용3>, ".validate": ... },   ← 업무 상태는 따로 연다
           ...
         }
       }
```

- **새 메시지**: 부모가 닫혀 있어도 `$msgId/.write` 가 true 면 push 생성이 됩니다(공식 패턴: `$post_id` 단위 쓰기).
- **부분 수정**: `$msgId/status` 에 `.write` 를 따로 주면, 작성자가 아닌 계정도 그 필드만 쓸 수 있습니다.
- **검증(`.validate`)은 쓰는 경로와 조상에만 평가**되므로, `status` 만 패치할 때 `sender`/`text` 검사는 돌지 않습니다(K01 과 동일).
- **삭제**는 `.validate` 가 평가되지 않고 `.write` 로만 판정됩니다 → `$msgId/.write` 가 작성자면 작성자만 삭제.

### 3-1. 규칙 문자열 (요지)

```
$msgId .write =
  <허용 3계정 · email_verified> && (
    ( !data.exists() && newData.child('senderId').val() === 'boss'
                     && newData.child('sender').val() === '대표님'
                     && newData.child('authorUid').val() === auth.uid )        // 새 글
    || ( data.exists() && data.child('authorUid').exists()
                       && data.child('authorUid').val() === auth.uid )         // 내 글 수정·삭제
    || ( data.exists() && !data.child('authorUid').exists()
                       && data.child('senderId').val() === 'boss' )            // 레거시 대표님 글
  )
```

- 전체 문자열은 `docs/rtdb-rules-village-final.json` → `rules.messages.$msgId['.write']`.
- 규칙 문자열과 테스트 판정기는 **같은 상수·같은 표**에서 나옵니다(`tests/message-security/rules-final.test.mjs` RF-03).

---

## 4. `authorUid` 소유권 — 만들고, 지키고, 읽는 법

| 항목 | 규칙 | 효과 |
| --- | --- | --- |
| 생성 | `newData.child('authorUid').val() === auth.uid` | 자기 UID 만 쓸 수 있다(위조 불가) |
| 불변 | `(!data.exists() \|\| newData.val() === data.val())` | 만든 뒤 바꿀 수 없다 |
| 수정·삭제 | `data.child('authorUid').val() === auth.uid` | 작성자만 |
| 레거시 | `!data.child('authorUid').exists()` → 정책 분기 | §6 |

- 값이 없던 시절 글은 작성자를 **증명할 수 없습니다**. 그래서 레거시는 "작성자"가 아니라 "정책"으로 다룹니다.
- **화면이 아직 `authorUid` 를 보내지 않습니다** → 패치가 선행되지 않으면 새 글은 전부 `AUTHOR_UID_REQUIRED` 로 거부됩니다(의도된 fail-closed).

---

## 5. 업무 상태 vs 본문 — 권한 분리 (채티 R1 ① 반영)

**브라우저가 상태를 직접 바꾸지 않습니다.** 실행 상태는 서비스 계정 워커만 바꾸고(규칙 우회),
브라우저에는 **재시도 요청 하나**만 열어 둡니다.

| 묶음 | 필드 | 브라우저(허용 3계정) | 워커 |
| --- | --- | --- | --- |
| 재시도 요청 | `status`(error→pending 만)·`retryCount`·`retriedAt`·`errorReason` | **가능** (값이 바뀔 때 기존 상태가 `error` 일 때만) | 가능 |
| 실행 상태 | `received`·`working`·`done`·`answered` | **불가** | 가능 |
| 배정·완료 | `assignedTo`·`completedAtISO` | **불가**(값이 바뀌면 검증에서 거부) | 가능 |
| 본문 | `text`·`target`·`mentions`·`editedAt`·`editedAtISO` | 작성자만, `pending`/`received`/`error` 에서만 | 가능 |
| 삭제 | 메시지 한 건 | 작성자 + **`pending`(미선점)·`error`** 만 — `received`·`working`·끝난 기록 불가 | 가능 |
| 신원 | `sender`·`senderId`·`authorUid`·`createdAt`… | 불변 | (신규 글에서만) |

규칙 문자열(요지):

```
status   .write    = <허용3> && newData === 'pending' && data === 'error'      # 재시도 한 방향
status   .validate = 어휘 && (생성: pending|sent / 기존: 값 유지 또는 error→pending)
retryCount·retriedAt·errorReason .validate = (값 유지) || data.parent().child('status') === 'error'
assignedTo·completedAtISO .validate = newData.val() === data.val()            # 값 변경 차단
```

- 이렇게 하면 채티가 지적한 **pending→done(실행 없이 완료 처리)**, **working→error(정상 업무 중단 위장)**,
  **answered→pending(완료 업무 중복 실행)** 이 브라우저에서 모두 막힙니다(시뮬레이터 SIM-05).
- 왜 `.write` 가 아니라 `.validate` 로 막나: `$msgId/.write`(작성자)가 자식에게 상속되므로,
  필드 단위 `.write` 만으로는 작성자가 쓴 필드를 막을 수 없습니다. **검증은 값마다 평가**되므로 값 규칙으로 막습니다.
- 상태 전이표(`STATUS_TRANSITIONS`)는 워커·문서용으로 남겨 두고, 규칙은 위의 두 줄만 씁니다.

## 6. 레거시 361건 호환성 (2026-12-02 읽기 전용 실측)

`GET /messages.json` 을 **읽기만** 해서 센 값입니다(본문은 저장·출력하지 않음).

| 구분 | 건수 | K02 에서 |
| --- | --- | --- |
| 전체 | **361** | — |
| `authorUid` 있음 | **0** | 새 규칙 이후 생성분부터 채워짐 |
| 대표님 발신(`boss`) | 164 | 수정·삭제 허용(레거시 정책 기본값 `browser_boss`) |
| AI 직원 발신 | 196 | **본문·삭제 불가**, 업무 상태 6필드만 |
| `senderId` 없음 | 1 | 위와 같음(상태만) |
| `replyTo` 있음 | 182 | 답장 — 본문 잠금(`sent`) |
| `mentions` 없음 | 194 | 수신 판정과 무관(감시기는 이미 안 집음) |
| 본문 5,000자 초과 | 1 | 수정 시 거부(화면도 5,000자까지만 허용 → 실사용 영향 없음) |
| 상태 분포 | `sent` 192 · `answered` 136 · `done` 30 · `pending` 2 · `working` 1 | 모두 어휘 안 |

**레거시 정책** (기본 = **`read_only`**, 2026-12-02 채티 R1 ③ 확정)

| 정책 | 대표님 글 | 직원 글 | 전체 삭제 | 평가 |
| --- | --- | --- | --- | --- |
| **`read_only`(확정)** | 재시도만 | 재시도만 | 불가 | **기존 361건 원본 보존**. 본문·삭제 불가 |
| `browser_boss` | 수정·삭제(안전 상태) | 재시도만 | 불가 | 화면 편의 우선, 원본 변조 여지 |
| `allowlist` | 수정·삭제 | 수정·삭제 | 불가 | 계정 간 사칭 여지 |
| `owner_only` | 소유자만 | 소유자만 | 불가 | UID 확정 필요 |

**read_only 가 기존 기능과 충돌하는 지점 (명시)**

| 기능 | read_only 에서 | 비고 |
| --- | --- | --- |
| 새 지시 보내기 | 정상 | 새 메시지부터 적용 |
| 재시도 | **정상** | 상태 필드(재시도 요청)는 레거시에도 열려 있음 |
| 오래된 지시 수정(화면 ✏) | **불가** — 레거시는 화면에서 수정해도 403 | 레거시 `pending` 2건(그중 1건 `@뭉치` 단독)이 해당 |
| 오래된 글 개별 삭제 | **불가** | 대화 전체 삭제도 이미 차단 |
| 주간 일정 숨김·동기화·읽기 | 정상 | `/officeData`·`/syncState` 예외 경로 |
| 새 메시지 수정·삭제(작성자) | 정상 | 안전 상태에서만

- **본문 잠금은 정책과 별개**입니다. 이미 전달된(`sent`) 직원 답장은 어떤 정책에서도 본문을 못 고칩니다(테스트 S-15).
  그래서 레거시 정책은 실질적으로 **삭제 권한**과 **미처리(`pending`·`error`) 글의 수정**에만 영향을 줍니다.
- 361건 중 `pending` 은 2건이고 그중 1건은 `@뭉치` 단독입니다 → 지금 화면에서 수정 가능한 레거시 글은 사실상 이 몇 건뿐입니다.

---

## 7. 화면(`index.html`) 호환성 — 무엇이 깨지고 무엇이 남나

`tests/message-security/index-compat.test.mjs` 가 실제 소스를 읽어 확인합니다.

| 화면 기능 | 요청 | K02 후 | 대응 |
| --- | --- | --- | --- |
| 새 지시 보내기 | `POST /messages.json` | **패치 전이면 거부**(`authorUid` 없음) → 패치 후 통과 | 패치 선행 **필수** |
| `말하는 사람` 선택 | `senderId: state.speaker` | 직원 이름 선택 시 **거부** | 패치에서 선택기 감춤·`boss` 고정 |
| 재시도 | `PATCH {status,retryCount,retriedAt,errorReason}` | 통과(기존 상태가 `error` 일 때) | 화면 버튼도 `error` 에서만 노출 |
| 수정 | `PATCH {text,target,mentions,editedAt,editedAtISO}` | 작성자 + `pending/received/error` 에서만 | 통과(화면도 같은 상태에서만 버튼 노출) |
| 삭제(한 건) | `DELETE /messages/{id}` | 작성자 + `pending`(미선점)/`error` | `received`·끝난 기록·레거시는 삭제 불가 |
| **대화 전체 삭제** | `DELETE /messages.json` | **거부(403)** | 버튼 감춤 — `clearAllMessages()` 는 안내 문구만 남김 |
| 첨부 전용(`text:""`) | `POST` + `attachments` | 통과 | — |
| 주간 일정 숨김 | `PATCH /officeData/weeklyScheduleHidden` | 통과 | 예외 1경로 유지 |
| 동기화 요청·학습·시각 | `/syncRequests`·`/learningHub`·`/meta` | 변화 없음 | — |

- **전체 삭제가 막히는 이유**: 부모 `.write` 를 닫았기 때문입니다. 소유자 1계정에 부모 쓰기를 다시 열면
  그 계정은 자식 제한도 함께 우회하므로 **T4·T5·T6 이 다시 열립니다.** 그래서 권고는 "전체 삭제 끄고 개별 삭제 유지"입니다.
- 패치는 **삭제 12줄·추가 22줄**이고 `index.html` 하나만 건드립니다(`village.html`·`modules/**` 무접촉). 적용 여부는 대표님 승인 사항입니다.

---

## 8. 적용 순서 (순서를 바꾸면 채팅이 멈춥니다)

1. **(선행) 화면 패치 배포** — `patches/0002-chat-author-uid-boss-only.patch`. 이 단계만으로는 지금 규칙에서도 정상 동작합니다(필드 추가는 무해).
2. 콘솔 규칙 JSON **전체 백업** → `secrets/rtdb-rules-before-YYYYMMDD-HHMM.json`
3. `node integration/message-security/scripts/compare-rules.mjs <백업>` — 규칙안에 없는 최상위 노드가 있으면 합친 뒤 진행
4. 콘솔에 `docs/rtdb-rules-village-final.json` 의 `rules` **안쪽만** 붙여 넣고 `<ALLOWED_EMAIL_1..3>` 을 실제 이메일로 교체
5. 게시 → 비로그인 `GET /messages.json` **401** · `/meta/lastMessageAt` **200** · `/village.json` **401** · `/private/mandalart.json` **401**
6. 허용 3계정 각각 로그인 → 보내기·수정·재시도·개별 삭제·직원 글 수정 거부(403)·상태 수동 변경 거부(403)·전체 삭제 버튼 없음
7. 문제 시 2의 JSON 을 붙여 넣고 게시(1분 내 복구). 판정 기준은 5의 네 줄

---

## 9. 적용 후 검증 시나리오 (포로리 실측용)

`[TEST]` 본문 + `mentions: []` 로 만들면 어떤 피클도 집지 않습니다(감시 조건: `pending` + `@꼬미|@전체`).

| # | 쓰기 | 기대 |
| --- | --- | --- |
| V1 | `POST` 대표님 1인칭 + 자기 `authorUid` | **성공** |
| V2 | 같은 글 `PATCH {text}` | 성공(작성자·pending) |
| V3 | 같은 글 `PATCH {status:"error"}` | **거부** — 실행 상태는 워커만 |
| V4 | `error` 상태 글 `PATCH {status:"pending",retryCount:1,retriedAt,errorReason:""}` | **성공**(재시도) |
| V5 | `pending` 글 `PATCH {status:"done"}` | **거부** |
| V6 | `working` 글 `PATCH {status:"error"}` | **거부** |
| V7 | `answered` 글 `PATCH {status:"pending"}` | **거부** |
| V8 | `PATCH {assignedTo:"kkoomi"}` / `{completedAtISO}` | **거부**(워커 전용) |
| V9 | 계정 B 로 A 의 글 `PATCH {text}` / `DELETE` | **거부** |
| V10 | `POST {senderId:"kkoomi"}` | **거부** |
| V11 | `POST` 에 `authorUid` 없음 / 남의 `authorUid` | **거부** |
| V12 | 직원이 쓴 글(워커 작성) `PATCH {text}` / `DELETE` | **거부** |
| V13 | `working` 글 `PATCH {text}` | **거부**(본문 잠금) |
| V14 | `PATCH {senderId:"kkoomi"}` / `{createdAt}` | **거부**(불변) |
| V15 | `POST {text: 5,001자}` / `{target:"@엉뚱"}` / `{status:"hacked"}` | **거부** |
| V16 | `DELETE /messages.json` | **거부** |
| V16-1 | `received` 상태 글 `DELETE /messages/{id}` | **거부** |
| V16-2 | `pending` 이지만 `assignedTo` 있는 글 `DELETE` | **거부**(선점됨) |
| V16-3 | `error` 상태 글 `DELETE` | 성공(작성자) |
| V17 | `PATCH /officeData/weeklyScheduleHidden` | 성공(화면 토글) |

- V1·V2·V4 는 `[TEST]` 로 만들고 끝나면 지웁니다. 나머지는 실패해야 정상이므로 아무 것도 남지 않습니다.

## 10. 워커 검증 — 실행 권한이 곧 업무 무결성 (채티 R1 ②)

브라우저가 상태를 못 바꾸므로, **상태 변경의 정당성은 전부 워커 쪽에 있습니다.** 이번 회차에 확인한 것:

| 확인 항목 | 근거(실측) | 판정 |
| --- | --- | --- |
| 수신 대상 일치 | `chat-bridge-live.mjs` `claim()` — `recipients.staff.includes(me)` 아니면 거부 · `check.sh` 는 `@꼬미|@전체` 만 전달 | 있음 |
| 담당 직원 일치 | `start()` — `assignedTo` 가 다른 직원이면 `ASSIGNED_TO_OTHER` 거부 | 있음 |
| 허용 상태 전이 | `claim()` pending→received, `start()` received→working, `finish()` →done/error (`canTransition`) | 있음(모듈) |
| 중복 실행(같은 회차) | `claimed` 키(`id@ea…@rc…`) + `watch.json` `{rc, at}` 커서 | 있음 |
| 중복 회신 | `reply()` — 원문에 답장이 이미 있으면 만들지 않음 · `action.md` "답장 전에 확인" | 있음 |
| 다른 직원 명의 발신 | 답장은 `sender`/`senderId` 를 `staffId` 로 고정 | 있음 |
| **원자적 선점** | REST PATCH 는 조건부가 아님(마지막 쓰기 승리) — 동시 실행이면 둘 다 `received` 로 쓸 수 있음 | **없음** |
| **15분 재인계 창** | `check.sh` 는 `now - at > 15분` 이고 아직 `pending` 이면 다시 넘김. 실행이 시작되면 즉시 `received` 로 바뀌므로 정상 경로에서는 중복 없음. 실행이 **죽어 pending 으로 남은 경우**의 복구 장치 | 있음(복구 목적) |

**남는 위험과 제안(적용 안 함, 승인 필요)**

1. **원자적 선점**: RTDB REST 는 `If-Match: <etag>` 조건부 쓰기를 지원합니다. 선점 PATCH 에 ETag 를 붙이면
   두 실행 중 하나만 성공합니다. → `check.sh`/실행 경로 변경이므로 **별도 승인** 후 적용.
2. **assignedTo 를 선점 표식으로**: 현재 `assignedTo` 는 참고 값입니다. 다른 직원이 이미 선점했으면
   `pending` 이어도 집지 않도록 `check.sh` 조건에 한 줄 추가하는 안(승인 후).
3. **중복 회신 경쟁**: 두 실행이 동시에 답장을 만들 수 있는 창은 "동시에 시작한 경우"뿐입니다.
   1·2 를 적용하면 함께 닫힙니다.

- 이 항목들은 **규칙으로 닫을 수 없습니다**(워커가 규칙을 우회). 그래서 설계 문서에 남기고 포로리·대표님 판단으로 넘깁니다.

## 10-1. 남는 위험과 한계 (숨기지 않음)

1. **AI 직원 간 변조·사칭은 규칙으로 막을 수 없습니다.** 워커(서비스 계정)가 규칙을 우회하기 때문입니다.
   대신 ① 워커 키는 비공개 파일 하나(`secrets/pickle-office-rtdb.json`) ② 각 피클 실행 경로는 자기 저장소 규칙으로 통제
   ③ 답장은 `status:"sent"`·`mentions:[]`·`target:""` 계약 고정 — 이 셋으로 관리합니다.
2. **`authorUid` 없는 361건은 작성자를 증명하지 못합니다.** read_only 로 동결(재시도만).
3. **알 수 없는 필드는 검사하지 않습니다**(RTDB 에 스키마 강제가 없음).
4. **첨부 개수·합계 용량**은 규칙으로 배열 길이를 셀 수 없어 화면·워커 검사로만 막습니다(3건·1.5MB).
5. **`data.parent()`**: 이 저장소의 규칙 시뮬레이터(`rule-simulator.mjs`)로 검증했고, 그 시뮬레이터는
   `docs/rtdb-rules-village-final.json` 의 **실제 문자열**을 평가합니다(테스트 SIM-12·SIM-13).
   다만 **Firebase 벤더 에뮬레이터가 아니므로** 서버 동작 인증은 아닙니다 — 콘솔 저장 전 포로리 또는 에뮬레이터에서 한 번 더 확인합니다.
6. **전체 삭제 기능 상실**: 오래된 대화를 한 번에 지우려면 콘솔(관리자) 또는 개별 삭제를 써야 합니다.

## 11. 결정 상태

| # | 항목 | 상태 | 근거 |
| --- | --- | --- | --- |
| D1 | `boss` 발신 계정 | **3계정 유지**(각자의 `authorUid`) | 인증은 `authorUid` 가 한다 |
| D2 | 화면 패치 선행 배포 | **채티 승인** — 순서 확정 | R1 판정 "승인" |
| D3 | 레거시 정책 | **`read_only` 확정** | R1 판정 ③ |
| D4 | 대화 전체 삭제 | **비활성화 확정** | R1 판정 ④ |
| D5 | `<OWNER_UID>` | **보류**(`/private` 는 `false` 로 안전) | 개인 영역 실사용 시점 |
| D6 | 워커 원자적 선점(ETag) | **제안** — 승인 필요 | §10 |
| D7 | `data.parent()` 벤더 검증 | **포로리 실측 대기** | §10-1 5 |
| D8 | 개별 삭제 상태 | **`pending`(미선점)·`error` 만** — `received` 제외 | 채티 CLOSE ③ |
| D9 | Village 전체 삭제 | **비활성화 확정**(기존 비서실과 같은 정책) | 채티 CLOSE ② |

이 문서의 설계·검증 방향은 채티 **조건부 PASS** 판정을 받았습니다(2026-12-02).
실제 운영 배포·Firebase 규칙 변경은 여전히 **대표님 승인 + 포로리 단일 실행**입니다.

---

## 12. 적용 기록 (FINAL-P07 2단계, 2026-12-02 20:1x KST)

- **선행 화면 패치** `patches/0002-chat-author-uid-boss-only.patch` → `main` `c129833` 배포 완료(운영 `index.html`, 22줄 추가/9줄 변경).
  배포 후 실접속 확인: 콘솔 에러 0, 대화 본문은 잠금 상태에서 숨김, 말하는 사람 선택기·대화 전체 삭제 버튼 숨김.
- **규칙 적용** — `docs/rtdb-rules-village-final.json` 의 `rules` 객체에 허용 3계정 이메일을 넣어
  `PUT /.settings/rules.json` (관리자 서비스 계정). 적용 직후 GET 결과가 제출 JSON 과 **완전 일치**.
- **백업/복구** — 적용 전 규칙 전체를 `/workspace/downloads/rtdb-rules-backup-pre-r2-20261202T111809Z.clean.json` 에 보관.
  복구는 같은 JSON 을 다시 PUT 하는 한 번(부분 적용 없음).
- **적용 후 실측** — 비로그인 GET/POST/PATCH/DELETE 401(10건), `/meta/lastMessageAt` 200 유지,
  메시지 437건 키 집합·상태 분포 동일(보존), 관리자 경로 읽기(`check.sh`)·쓰기(PUT/PATCH/DELETE 왕복) 정상.
  규칙 문자열 시뮬레이터 35건(발신자 위조·권한 없는 상태 변경·레거시 재시도 한정·중복 실행 방지) 전부 기대값 일치.
- **남은 확인** — 승인 계정의 실제 Google 로그인 왕복(보내기·수정·재시도·개별 삭제)은 대표님 손에서 확인.
