# 메시지 보안 최종안 — 부모 상속 차단 · `authorUid` 소유권 · 레거시 호환 (FINAL-K02)

기준: `feature/village-message-security-final` (부모 `65309c9`) · 2026-12-02 · 꼬미 피클 · 포로리 합의 반영
**상태: 제안(PROPOSAL). Firebase 콘솔에 반영하지 않았습니다. 실제 반영은 승인 후 단일 담당자(포로리)만 합니다.**

| 산출물 | 경로 |
| --- | --- |
| 단일 규칙안(전체 규칙) | [`docs/rtdb-rules-village-final.json`](rtdb-rules-village-final.json) |
| 생성기 + 같은 규칙의 로컬 판정기 | [`integration/message-security/rules-final.mjs`](../integration/message-security/rules-final.mjs) |
| 실행 경로(수신·중복 방지) 고정 | [`integration/message-security/execution-path.mjs`](../integration/message-security/execution-path.mjs) |
| 화면 패치(적용 안 함) | [`integration/message-security/patches/0002-chat-author-uid-boss-only.patch`](../integration/message-security/patches/0002-chat-author-uid-boss-only.patch) |
| 검증 테스트 | `tests/message-security/*.test.mjs` (5파일 54그룹) |
| 데이터 연결 준비 | [`docs/data-connection-readiness.md`](data-connection-readiness.md) |

---

## 0. 한 줄 결론

지금 규칙은 `/messages` 의 **부모 `.write`(허용 3계정)** 가 모든 자식에 상속되어, 자식에 무엇을 걸어도 무효입니다.
그래서 K02 는 ① 부모 쓰기를 **닫고** ② 쓰기를 `$msgId` 로 내려 **작성자(`authorUid`)** 에 묶고 ③ 브라우저 작성은
**대표님 1인칭**만 허용하고 ④ **업무 상태 필드만** 작성자와 무관하게 엽니다.
대가는 두 가지입니다 — **대화 전체 삭제가 막히고**, 규칙보다 **먼저 화면 패치가 배포**되어야 `#chat` 이 계속 동작합니다.

---

## 1. 위협 모델 — 무엇을 막고, 무엇을 못 막나

| # | 위협 | 지금 | K02 | 비고 |
| --- | --- | --- | --- | --- |
| T1 | 비로그인 접근 | 401 | 401 | 변화 없음 |
| T2 | 허용 목록 밖 계정 | 401 | 401 | 변화 없음 |
| T3 | 허용 계정이 **AI 직원 이름으로 발신**(사칭) | 가능 | **거부** | 브라우저 작성은 `senderId:"boss"` 만 |
| T4 | 허용 계정이 **남의 글 본문 변조** | 가능 | **거부** | `authorUid` 불일치 → 403 |
| T5 | 허용 계정이 **남의 글 삭제** | 가능 | **거부** | 위와 같음 |
| T6 | AI 직원 답장을 브라우저에서 변조·삭제 | 가능 | **거부** | 직원 글은 `senderId != boss` → 본문·삭제 불가(상태만) |
| T7 | 처리 중·완료된 지시의 **본문 사후 수정** | 가능 | **거부** | 본문은 `pending·received·error` 에서만 |
| T8 | 신원 필드(`senderId`·`createdAt`·`replyTo`) 바꿔치기 | 가능 | **거부** | 만든 뒤 불변 |
| T9 | 상태를 엉뚱한 값·전이로 바꾸기 | 가능 | **거부** | 어휘 + 전이표 |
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

## 5. 업무 상태 vs 본문 — 권한 분리

| 필드 묶음 | 필드 | 누가 | 언제 |
| --- | --- | --- | --- |
| 업무 상태 | `status`·`retryCount`·`retriedAt`·`errorReason`·`assignedTo`·`completedAtISO` | **허용 3계정 누구나**(작성자 무관) | 언제나(어휘·전이표 통과 시) |
| 본문 | `text`·`target`·`mentions`·`editedAt`·`editedAtISO` | **작성자만** | `pending`·`received`·`error` 일 때만 |
| 신원 | `sender`·`senderId`·`authorUid`·`createdAt`·`createdAtISO`·`room`·`v`·`replyTo`·`attachmentsV` | 아무도 못 바꿈 | — |

- **상태 전이표**(브라우저 경로): `pending→received|working|done|error` · `received→working|done|error` ·
  `working→done|answered|error` · `error→pending` · `done|answered→pending`(재실행) · `sent→sent`.
  같은 값 유지(no-op)는 항상 허용. 계약(`contract.mjs` `canTransition`)이 허용하는 전이는 전부 포함합니다(테스트 S-11).
- 전이 검사를 규칙에 넣은 이유: 재시도가 `error→pending` 하나뿐이라 화면을 깨지 않고, 완료된 지시를 다시 열어
  결과를 맞추는 조작을 막을 수 있습니다. 워커는 규칙을 우회하므로 영향이 없습니다.

---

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

**레거시 정책 선택지** (기본 = `browser_boss`)

| 정책 | 대표님 글 | 직원 글 | 전체 삭제 | 평가 |
| --- | --- | --- | --- | --- |
| `browser_boss`(기본) | 수정·삭제 | 상태만 | 불가 | **권고** — 화면이 쓰는 범위와 일치 |
| `allowlist` | 수정·삭제 | 수정·삭제 | 불가 | 계정 간 사칭 여지 |
| `owner_only` | 소유자만 | 소유자만 | 불가 | UID 확정 필요 |
| `read_only` | 상태만 | 상태만 | 불가 | 가장 안전, 오래된 글 손 못 봄 |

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
| 재시도 | `PATCH {status,retryCount,retriedAt,errorReason}` | 통과 | — |
| 수정 | `PATCH {text,target,mentions,editedAt,editedAtISO}` | 작성자 + `pending/received/error` 에서만 | 통과(화면도 같은 상태에서만 버튼 노출) |
| 삭제(한 건) | `DELETE /messages/{id}` | 작성자 | 레거시 직원 글은 삭제 불가 |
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
6. 허용 3계정 각각 로그인 → 보내기·수정·재시도·개별 삭제·직원 글 수정 거부(403)·전체 삭제 버튼 없음
7. 문제 시 2의 JSON 을 붙여 넣고 게시(1분 내 복구). 판정 기준은 5의 네 줄

---

## 9. 적용 후 검증 시나리오 (포로리 실측용)

`[TEST]` 본문 + `mentions: []` 로 만들면 어떤 피클도 집지 않습니다(감시 조건: `pending` + `@꼬미|@전체`).

| # | 쓰기 | 기대 |
| --- | --- | --- |
| V1 | `POST` 대표님 1인칭 + 자기 `authorUid` | **성공** |
| V2 | 같은 글 `PATCH {text}` | 성공(작성자·pending) |
| V3 | 같은 글 `PATCH {status:"error"}` → `{status:"pending",retryCount:1}` | 성공(전이·재시도) |
| V4 | 같은 글 `DELETE` | 성공(작성자) |
| V5 | 계정 B 로 A 의 글 `PATCH {text}` | **거부** |
| V6 | 계정 B 로 A 의 글 `DELETE` | **거부** |
| V7 | `POST {senderId:"kkoomi"}` | **거부** |
| V8 | `POST` 에 `authorUid` 없음 | **거부** |
| V9 | `POST` 에 남의 `authorUid` | **거부** |
| V10 | 직원이 쓴 글(워커 작성) `PATCH {text}` | **거부** |
| V11 | 직원 글 `PATCH {status:"error"}` | 성공(업무 상태) |
| V12 | `working` 글 `PATCH {text}` | **거부**(본문 잠금) |
| V13 | `PATCH {senderId:"kkoomi"}` | **거부**(불변) |
| V14 | `POST {text: 5,001자}` / `{target:"@엉뚱"}` / `{status:"hacked"}` | **거부** |
| V15 | `DELETE /messages.json` | **거부** |
| V16 | `PATCH /officeData/weeklyScheduleHidden` | 성공(화면 토글) |

- V5~V14 는 실패해야 정상이므로 아무 것도 남지 않습니다. V1~V4 는 `[TEST]` 로 만들고 끝나면 지웁니다.

---

## 10. 남는 위험과 한계 (숨기지 않음)

1. **AI 직원 간 변조·사칭은 규칙으로 막을 수 없습니다.** 워커(서비스 계정)가 규칙을 우회하기 때문입니다.
   대신 ① 워커 키는 비공개 파일 하나(`secrets/pickle-office-rtdb.json`) ② 각 피클 실행 경로는 자기 저장소 규칙으로 통제
   ③ 답장은 `status:"sent"`·`mentions:[]`·`target:""` 계약 고정 — 이 셋으로 관리합니다.
2. **`authorUid` 없는 361건은 작성자를 증명하지 못합니다.** 새 글부터 적용됩니다.
3. **알 수 없는 필드는 검사하지 않습니다**(RTDB 에 스키마 강제가 없음). 화면이 읽지 않는 필드라 영향은 없지만, 화면이 새 필드를 읽게 되면 그때 검사를 추가해야 합니다.
4. **첨부 개수·합계 용량**은 규칙으로 배열 길이를 셀 수 없어 화면·워커 검사로만 막습니다(3건·1.5MB).
5. **`data.parent()` 사용**: 본문 잠금 규칙이 `data.parent().child('status')` 를 씁니다. RTDB 문서상 지원되지만,
   콘솔 저장 전에 **포로리가 한 번 실측**해야 합니다(거부되면 저장 자체가 실패해 아무 것도 바뀌지 않음).
6. **전체 삭제 기능 상실**: 오래된 대화를 한 번에 지우려면 콘솔(관리자) 또는 개별 삭제를 써야 합니다.

---

## 11. 결정이 필요한 것

| # | 결정 | 선택지 | 꼬미 권고 |
| --- | --- | --- | --- |
| D1 | `boss` 발신 계정 | 3계정 모두(각자의 `authorUid`) / 1계정 | **3계정 유지** — 계정을 좁히면 편의만 줄고 인증은 `authorUid` 가 이미 한다 |
| D2 | 화면 패치 배포 | 지금 배포 / 보류 | **배포** — 안 하면 규칙 적용 후 채팅이 멈춘다 |
| D3 | 레거시 정책 | `browser_boss` / `read_only` | **`browser_boss`** — 화면이 쓰는 범위와 일치, 되돌리기 쉬움 |
| D4 | 전체 삭제 | 끄기 / 소유자 1계정에 허용 | **끄기** — 허용하면 그 계정이 모든 자식 제한을 우회한다 |
| D5 | `<OWNER_UID>` | 확정 / 보류 | 보류 가능 — `/private` 는 지금 `false` 로 안전 |
