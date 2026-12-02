# FINAL-K02 공동검증 보고서 — 메시지 보안 최종 보완 및 교차검증

기준 시각: 2026-12-02 10:41 KST · 꼬미 담당분 실측 완료 · 단일 규칙안·테스트 커밋 완료
지시 원문: `#chat` `-P7oM7c9zWn7ceLeNn5r` (`@꼬미 [FINAL-K02] 메시지 보안 최종 보완 및 교차검증`)
협의: 포로리 비서(`#chat` `-P7oM9mcQ4QR5KVv-UkN` 후속 3건 — 인증 주체 구분 · 부모 `.write` 분리 · `clearAllMessages` 호환)

---

## 0. 한 줄 결론

`/messages` 의 **부모 `.write` 상속**을 끊고 쓰기를 `$msgId` 로 내려 **`authorUid` 작성자**에 묶는 단일 규칙안을 만들었습니다.
브라우저는 **대표님 1인칭**만 쓸 수 있고, AI 직원 글은 브라우저에서 **본문·삭제 불가(상태만)** 입니다.
대가로 **대화 전체 삭제가 막히고**, 규칙보다 **화면 패치가 먼저 배포**되어야 `#chat` 이 계속 동작합니다.
테스트 **81파일 통과** · 프라이버시 **0건** · 실제 규칙 반영·배포·`main` 병합은 **하지 않았습니다**.

---

## 1. `65309c9` 통합 여부 (지시 4-1) — **여전히 미통합**

| 항목 | 실측값 | 근거 |
| --- | --- | --- |
| 포로리 통합 브랜치 | `origin/feature/village-final-integration` @ **`f8f716c`** (2026-12-01T23:56:06Z) | `git ls-remote` · GitHub API — **10:20 조회와 동일(변화 없음)** |
| `65309c9` 포함 여부 | **미포함** — 해당 트리에 `live-readiness`·`message-security` 파일 **0건** | `git ls-tree -r origin/feature/village-final-integration` |
| 포로리 측 수령 | ZIP 수령·SHA-256 일치 확인(10:16 협의) | 포로리 비서 회신 |

- 포로리 브랜치는 커밋 병합이 아니라 **같은 내용을 자기 트리에 재구현**한 형태입니다(`183abf2`). 그래서 "미통합"이 곧 "작업 없음"은 아닙니다.
- K02 산출물도 같은 방식으로 넘길 수 있게 **신규 폴더 + 생성기**로 만들었습니다(동결 모듈 0줄).

---

## 2. 단일 규칙안 (지시 3) — 파일 하나로 통합

| 산출물 | 경로 | 내용 |
| --- | --- | --- |
| **단일 규칙안** | `docs/rtdb-rules-village-final.json` | **전체 규칙**(루트 + 8노드). K01 필드검사 + 포로리 1차(`/village`·`/private`) + K02 소유권을 한 파일에 |
| 생성기·판정기 | `integration/message-security/rules-final.mjs` | 규칙 문자열과 테스트 판정기가 **같은 표**에서 나옴 |
| 대조 도구 | `integration/message-security/scripts/compare-rules.mjs` | 콘솔 백업과 노드 키 비교(넣기 전 필수) |
| 설계 문서 | `docs/message-security-final.md` | 위협모델·호환표·적용순서·검증표·한계 |

- **K01 파일 2개(`live-readiness-rules.proposal.json`·`village-rules.proposal.json`)는 이 파일이 대체**한다고 `_대체` 키에 명시했습니다. K01 파일은 동결 유지(테스트도 그대로 통과).
- 손대지 않는 노드(`meta`·`learningHub`·`syncRequests`)는 **현행 `docs/rtdb-rules.json` 에서 바이트 그대로 복사**해 생성합니다(드리프트 테스트 RF-09).
- `/officeData`(`weeklyScheduleHidden` 예외)·`/syncState`·`/village`·`/private` 는 K01 2차안 그대로입니다.

### 2-1. 핵심 변경 4가지

| # | 변경 | 지금 | K02 |
| --- | --- | --- | --- |
| 1 | `/messages` `.write` | 허용 3계정(자식에 상속) | **`false`** — 쓰기는 `$msgId` 로만 |
| 2 | 새 글 | 누구나 아무 이름으로 | 대표님 1인칭 + **`authorUid === auth.uid`** |
| 3 | 수정·삭제 | 허용 계정이면 전부 | **작성자만**(`authorUid`), 레거시는 정책 |
| 4 | 업무 상태 6필드 | (같이 열려 있음) | **작성자 무관 허용** — 본문과 분리 |

---

## 3. 부모 `.write` 상속 문제 해결 (지시 1)

- 원인: RTDB 규칙은 **쓰기 경로와 조상 중 하나라도 허용하면 통과**합니다. 부모 `/messages` 의 `.write`(허용 3계정)가 열려 있으면 자식에 `.write:false` 를 걸어도 무효입니다(포로리 1차 시도가 무효였던 이유, 양쪽 같은 결론).
- 해결: 부모를 `false` 로 닫고 `$msgId` 에서 **생성 / 작성자 수정 / 삭제**를 분기. 업무 상태 필드는 `$msgId/<field>` 에 `.write` 를 따로 줘서 작성자와 무관하게 엽니다.
- 새 글 생성은 push(`POST` → `/messages/<newId>`)이므로 `$msgId` 규칙으로 판정됩니다(공식 패턴과 동일).

```
$msgId .write = <허용3·verified> && (
   (!data.exists() && senderId=='boss' && sender=='대표님' && authorUid==auth.uid)
|| (data.exists() && authorUid==auth.uid)                    // 내 글
|| (data.exists() && !authorUid && senderId=='boss')          // 레거시 대표님 글
)
```

### 3-1. `authorUid` 소유권 (지시 2-1·2)
- 생성: `newData.child('authorUid').val() === auth.uid` → **자기 UID 만** 쓸 수 있어 위조 불가.
- 불변: `!data.exists() || newData.val() === data.val()` → 만든 뒤 변경 불가(신원 9필드 전체).
- 수정·삭제: `data.child('authorUid').val() === auth.uid`.
- **이름↔ID 짝 검사는 스키마 검증으로 격하** (포로리 합의). 인증 축은 `authorUid` 하나.

---

## 4. 발신자 사칭 방지 — 인증 주체 구분 (지시 2-2)

| 주체 | 인증 | 규칙이 보나 | 쓸 수 있는 것 |
| --- | --- | --- | --- |
| 브라우저(3계정) | Firebase ID 토큰(`auth.uid`) | 본다 | 대표님 1인칭 생성·자기 글 수정/삭제·모든 글 업무 상태 |
| 서비스 계정 워커 | OAuth `?access_token` | **안 본다(우회)** | 전부 |

- 브라우저가 `senderId:"kkoomi"` 를 쓰면 **거부**합니다. AI 직원 발신은 워커 경로에만 존재할 수 있습니다.
- 화면의 `말하는 사람` 선택기는 이제 규칙에 거부되므로 패치에서 **감추고 `boss` 고정**합니다.

---

## 5. `clearAllMessages` 호환성 (포로리 협의 3)

- `index.html` 의 `clearAllMessages()` 가 **`DELETE /messages.json`** 을 호출합니다 → 부모 `.write` 를 닫으면 **403**.
- **권고: 전체 삭제 비활성화, 개별 삭제 유지.** 소유자 1계정에 부모 쓰기를 다시 열면 그 계정이 모든 자식 제한을 우회해 3·4번 보호가 함께 무너집니다.
- 패치 내용: `paintClear()` 에서 버튼 감춤 + `clearAllMessages()` 는 안내 문구만 남김. 개별 삭제(`DELETE /messages/{id}`)는 그대로.

### 5-1. 화면 패치 (적용 안 함)
`integration/message-security/patches/0002-chat-author-uid-boss-only.patch` — `index.html` 1파일, **삭제 9줄·추가 22줄**.
1. `send()`: `senderId:"boss"` 고정 + `authorUid: authCfg.user.uid` 추가(로그인 UID 없으면 전송 중단)
2. `init()`: `말하는 사람` 선택기 숨김
3. `paintClear()`/`clearAllMessages()`: 전체 삭제 차단
`git apply --check` 통과 · 인라인 스크립트 3개 구문검사 오류 0 · `village.html`·`modules/**` 무접촉.

**적용 순서를 바꾸면 채팅이 멈춥니다** — 패치 먼저, 규칙 나중.

---

## 6. 레거시 361건 보존·호환 (지시 1-8, 라이브 읽기 전용 대조)

`GET /messages.json` **읽기만** 해서 센 값(본문 저장·출력 없음). 10:29 조회 361건 → 10:40 재조회 365건(그 사이 4건 증가).

| 구분 | 건수 | K02 에서 |
| --- | --- | --- |
| 전체 / `authorUid` 있음 | 361 / **0** | 새 글부터 채워짐 |
| 대표님 발신 | 164 | 수정·삭제 허용(기본 정책) |
| AI 직원 발신 | 196 | **본문·삭제 불가**, 상태 6필드만 |
| `senderId` 없음 | 1 | 상태만 |
| `replyTo` 있음 | 182 | 본문 잠금 |
| 본문 5,000자 초과 | 1 | 수정 시 거부(화면도 5,000자 제한 → 실사용 영향 없음) |
| 상태 | `sent`192·`answered`136·`done`30·`pending`2·`working`1 | 전부 어휘 안 |

- **레거시 정책 4가지**(`browser_boss` 기본 / `allowlist` / `owner_only` / `read_only`)를 생성기 옵션과 문서에 넣었습니다.
- **본문 잠금은 정책과 별개** — 이미 전달된(`sent`) 직원 답장은 어떤 정책에서도 본문을 못 고칩니다. 그래서 레거시 정책은 실질적으로 **삭제 권한**과 **미처리 글 수정**에만 영향.
- 재시도(`error→pending`)·수정(`pending`/`received`/`error`)·개별 삭제 모두 호환(테스트 S-06·S-09·S-10·S-14).

---

## 7. 업무 상태 변경 권한 분리 (지시 1-5)

| 묶음 | 필드 | 권한 |
| --- | --- | --- |
| 업무 상태 | `status`·`retryCount`·`retriedAt`·`errorReason`·`assignedTo`·`completedAtISO` | 허용 3계정 누구나(작성자 무관) |
| 본문 | `text`·`target`·`mentions`·`editedAt`·`editedAtISO` | **작성자만**, `pending`/`received`/`error` 에서만 |
| 신원 | `sender`·`senderId`·`authorUid`·`createdAt`… | 불변 |

- 상태 전이표를 규칙에 넣었습니다: `pending→received|working|done|error` · `received→working|done|error` · `working→done|answered|error` · `error→pending` · `done|answered→pending` · `sent→sent`(+같은 값 유지).
- 계약(`contract.mjs` `canTransition`)이 허용하는 전이는 **전부 포함**(테스트 S-11). 화면의 유일한 상태 쓰기인 재시도(`error→pending`)와 충돌 없음.

---

## 8. 실제 실행 연결 검증 (지시 4)

| 항목 | 결과 | 근거 |
| --- | --- | --- |
| `65309c9` 통합 | **미통합**(`f8f716c`) | §1 |
| 중복 실행 방지 로직 **실사용** | **사용 중** | `state/watch.json` 의 `id→{rc,at}` 기록 존재, 최근 50건 형식 정상 · `check.sh` 소스 조건 일치(E-06·E-07) |
| 감시 조건 | `pending` · `replyTo` 없음 · `mentions` 에 `@꼬미|@전체` | `check.sh` 원문 대조 |
| 개별(@꼬미) | 집힘 | E-01 |
| 복수(@꼬미 @포로리) | 집힘 | E-01 |
| 전체(@전체) | 집힘(5명 전원) | E-01 |
| 다른 피클(@포로리·@뭉치 단독) | **안 집힘**(꼬미 실행 0건) | E-02 |
| 답장·처리된 글 | 안 집힘 | E-02 |
| 재시도 | `retryCount` 증가 시 다시 집힘 / 같은 회차 skip / 15분 뒤 재인계 | E-03 |
| 지금 집힐 지시 | **0건**(라이브 감사: pending 0) | `audit-live-messages.mjs` |
| 워커 경로 | 서비스 계정 OAuth로 규칙 우회, 사용자 비밀번호 미사용 | E-08 |

- **경로 명칭 정정**: 지시서의 `modules/village/chat-bridge.mjs` 는 저장소에 없습니다. 실제 채팅 브리지는 `integration/functional-upgrade/directives/chat-bridge.mjs` 이고, 발신자를 세션에서만 정하는 `resolveSender()` 를 이미 갖고 있습니다(패치 방향과 일치).

---

## 9. 테스트·프라이버시 게이트

| 검사 | 결과 |
| --- | --- |
| `node integration/scripts/run-tests.mjs --all` | **81파일 exit 0** (기존 76 + 신규 5) |
| 신규 테스트 | `tests/message-security/` 5파일 **54그룹 PASS** (규칙 13 · 시나리오 18 · 화면호환 8 · 실행경로 8 · 데이터준비 7) |
| 프라이버시 게이트(K02) | 100파일 **0 violations** |
| 프라이버시 게이트(K01) | 108파일 **0 violations** |
| 라이브 게이트(읽기 전용) | `/messages`·`/village`·`/private/mandalart`·루트 **401**, `/meta/lastMessageAt` **200** |
| 패치 적용성 | `git apply --check` 통과 · 인라인 스크립트 구문 오류 0 |

- 재현성 메모: 저장소에 `package.json` 이 없어 깨끗한 트리에서는 `js/*.src.js` 를 CommonJS로 읽는 기존 테스트 2건이 실패합니다. 이번에는 **저장소 밖**(`/workspace/package.json`)에 `{"type":"module"}` 을 두고 돌려 81/81을 확인했고, 저장소에는 커밋하지 않았습니다(K01 과 같은 중립 사안).

---

## 10. 실데이터 연결 준비 상태 (지시 5)

문서: `docs/data-connection-readiness.md` · 테스트: `tests/message-security/data-readiness-plan.test.mjs`(7그룹)

- **현재 상태**: `mandalart`·`kpi`·`learning`·`revenue`·`blog`·`crm`·`investment` **전부 `not_connected`**, 모든 건물 `data:null` — **숫자를 만들지 않는 것**이 정답(재실행 확인).
- **우선순위(권고)**: ① 블로그(DATA-03) ② CRM(DATA-04) ③ 수익(DATA-05) ④ 만다라트(DATA-06) ⑤ 주식(DATA-10).
  근거: 개인정보 최소 → `/private` 의존 없음 → 화면 의존도. **3~5순위는 `<OWNER_UID>` 확정이 선행 조건**(그전엔 `/private` 가 `false` 라 E2E 불가).
- **공통 4단계 관문**: S0 읽기 전용 검증(승인 불필요) → S1 읽기 전용 조회(승인) → S2 Apps Script 배포(별도 승인) → S3 첫 시트 읽기 → S4 E2E(운영 반영 승인). 단계마다 증거·실패 시 복귀 절차를 문서에 고정.
- **실제 시트 조회 0건 · Apps Script 배포 0건 · `/officeData` 쓰기 0건 · 권한 변경 0건.**

---

## 11. 결정이 필요한 것

| # | 결정 | 선택지 | 꼬미 권고 | 근거 |
| --- | --- | --- | --- | --- |
| D1 | `boss` 발신 계정 | 3계정 각자 `authorUid` / 1계정 | **3계정 유지** | 인증은 이미 `authorUid` 가 한다. 좁히면 편의만 줄어든다 |
| D2 | 화면 패치 배포 | 지금 / 보류 | **배포** | 안 하면 규칙 적용 후 채팅 전송이 전부 403 |
| D3 | 레거시 정책 | `browser_boss` / `read_only` | **`browser_boss`** | 화면이 쓰는 범위와 일치, 되돌리기 쉬움 |
| D4 | 전체 삭제 | 끄기 / 소유자 1계정 허용 | **끄기** | 허용하면 그 계정이 자식 제한을 함께 우회 |
| D5 | `<OWNER_UID>` | 확정 / 보류 | 보류 가능 | `/private` 는 지금 `false` 로 안전 |

---

## 12. 미검증·포로리 몫 (규칙 단일 실행 담당)

1. 콘솔 저장 전 **`data.parent()` 지원 실측** — 본문 잠금 규칙이 `data.parent().child('status')` 를 씁니다. 저장이 거부되면 아무 것도 바뀌지 않습니다.
2. 실제 콘솔 JSON 과 `compare-rules.mjs` 대조(규칙안에 없는 노드 확인).
3. 적용 후 **V1~V16** 시나리오 실측(§9 of `docs/message-security-final.md`), 특히 V5~V15 가 **거부**되는지.
4. 허용 3계정 각각 로그인 → 보내기·수정·재시도·개별 삭제 실측(패치 배포 후).
5. `/private` 실접근(소유자 200 / 비소유자 401) — `<OWNER_UID>` 확정 후.

---

## 13. 꼬미가 하지 않은 것

규칙 콘솔 반영 · Apps Script 배포 · 실제 시트 조회 · `main` 병합 · 화면 패치 적용 · 실서비스에 테스트 메시지 쓰기 · 동결 모듈 수정.
모두 "규칙은 포로리 단일 실행 + 별도 승인" 원칙에 따른 것입니다.

---

# 부록 — FINAL-K02-R1 (채티 조건부 PASS 후 보완, 2026-12-02 11:20 KST)

채티 판정: **조건부 PASS**. 총평 = "설계 방향 적절, 업무 상태 변경 권한에 보안 문제가 남아 있다",
"이번 보완으로 꼬미 작업 범위 마무리, 재설계 대신 실제 작동 확인 단계로". 아래는 그 지시 9건에 대한 처리입니다.
**FINAL-K02 본문의 해당 항목을 대체합니다.** (반복 보고 금지 지시에 따라 변경분만 적습니다.)

## R1-1. 작성자 무관 업무 상태 변경 — 제거 (채티 ①)

| | K02 (지적 대상) | R1 (확정) |
| --- | --- | --- |
| 업무 상태 6필드 | 작성자 무관 허용 | **재시도 요청 4필드만**: `status`(error→pending 한 방향)·`retryCount`·`retriedAt`·`errorReason` |
| 실행 상태 | 브라우저가 바꿀 수 있었음 | **워커 전용** — 화면에서 `received`·`working`·`done`·`answered` 쓰기 거부 |
| 배정·완료 | 허용 | **워커 전용** + 값 변경 자체를 검증에서 차단(`assignedTo`·`completedAtISO`) |

- 채티가 든 세 공격이 모두 닫혔습니다: `pending→done`(실행 없이 완료 처리) · `working→error`(정상 업무 중단 위장) · `answered→pending`(완료 업무 중복 실행).
- 구현 방식: `$msgId/.write`(작성자)가 자식에 상속되므로 필드 `.write` 로는 못 막습니다. **필드 `.validate`(값마다 평가)** 로 막았습니다.
  `retryCount` 등은 `data.parent().child('status') === 'error'` 일 때만 값이 바뀔 수 있습니다.

## R1-2. 레거시 361건 `read_only` 확정 (채티 ③)

- 기본 정책을 `browser_boss` → **`read_only`** 로 바꿨습니다. 기존 361건은 **본문·삭제 불가**, **재시도만** 가능.
- 충돌 지점 명시: ① 레거시 `pending` 2건(그중 1건 `@뭉치` 단독)은 화면 수정(✏)이 403 ② 레거시 글 개별 삭제 불가
  ③ 그 밖(새 지시·재시도·새 메시지 수정/삭제·일정 숨김·동기화·읽기)은 영향 없음.

## R1-3. 삭제 범위 (채티 ④)

- 대화 전체 삭제 **비활성화 유지**(부모 `.write: false`).
- 개별 삭제는 **작성자 + 안전한 업무 상태(`pending`·`received`·`error`)** 에서만. 끝난 기록(`working`·`done`·`answered`·`sent`)·레거시는 삭제 불가.

## R1-4. 화면 패치 범위 전수 확인 (채티 ⑤)

- 저장소 전체(105파일)에서 **RTDB `/messages` 로 쓰는 곳을 스캔** → `index.html` **하나뿐**(테스트 `send-paths.test.mjs`).
- AI Village(`village.html`)와 포로리 통합 브랜치의 `village-s0.html` 은 Firebase SDK 를 불러오지만
  **`initializeApp`·`database()`·`/messages` 호출이 없습니다** — 실시간 지시 패널은 UI 만 있고 발신 경로가 없습니다.
  → 패치 범위는 `index.html` 로 충분하며, **새 발신 경로가 생기면 테스트가 먼저 실패**합니다.
- 지시 브리지(`integration/functional-upgrade/directives/chat-bridge.mjs`)는 메시지를 **만들기만** 하고 보내지 않습니다(`sent:false`).
  그래도 `authorUid` 가 없어 규칙에서는 거부되므로, 실제 연결 시 `authorUid` 한 줄이 필요하다는 것을 테스트로 고정했습니다(SP-04).

## R1-5. `data.parent()` — 규칙 시뮬레이터로 검증 (채티 ⑥)

- `integration/message-security/rule-simulator.mjs` 를 새로 만들어 **`docs/rtdb-rules-village-final.json` 의 실제 규칙 문자열**을
  (data, newData, auth) 로 평가합니다. 권한 상속(조상 `.write` OR)·검증 경로·삭제 시 validate 미평가·다중 필드 PATCH 를 재현합니다.
- `data.parent()` 를 쓰는 두 규칙(재시도 부속 필드 `.write`, 본문 잠금 `.validate`)을 상태만 바꿔가며 검증했습니다(SIM-12·SIM-13).
- **한계 명시**: Firebase 벤더 에뮬레이터가 아닙니다. 서버 동작 인증은 아니므로 콘솔 저장 전 포로리(또는 에뮬레이터) 확인이 남습니다.
- 운영 규칙 적용은 검증 수단으로 **쓰지 않았습니다**.

## R1-6. 워커 검증 (채티 ②)

| 항목 | 근거 | 판정 |
| --- | --- | --- |
| 수신 대상·담당 직원 일치 | `chat-bridge-live.mjs` `claim()`·`start()` (`WRONG_RECIPIENT`·`ASSIGNED_TO_OTHER`) | 있음 |
| 허용 상태 전이 | `claim` pending→received · `start` received→working · `finish` done/error | 있음 |
| 중복 실행(같은 회차) | `claimed` 키 + `state/watch.json` `{rc, at}` 커서 | 있음 |
| 중복 회신 | `reply()` — 원문에 답장이 있으면 생성 안 함 | 있음 |
| 다른 직원 명의 발신 | 답장 화자 고정 | 있음 |
| **원자적 선점** | REST PATCH 는 조건부가 아님 → 동시 실행 시 둘 다 선점 가능 | **없음** |
| **15분 재인계** | `check.sh` 는 `pending` 이고 15분 지났으면 재인계. 실행이 시작되면 즉시 `received` 라 정상 경로 중복 없음 — **죽은 실행 복구 장치** | 있음(목적) |

- 제안(적용 안 함, 승인 필요): ① 선점 PATCH 에 `If-Match: <etag>` 로 원자성 확보 ② `assignedTo` 를 선점 표식으로 쓰는 한 줄 조건.

## R1-7. 포로리 인계 (채티 ⑦)

- `50f7523` + R1 커밋을 `feature/village-message-security-final` 에 푸시. **`65309c9`·`50f7523` 모두 포로리 통합 브랜치(`f8f716c`)에 미통합** 상태(변화 없음).
- 포로리 실측 순서: ① 콘솔 백업 → `compare-rules.mjs` 노드 대조 ② `data.parent()` 확인 ③ 규칙 게시
  ④ V1~V17 실측 ⑤ 실계정 로그인·송수신 → 공동 최종 보고서 1건.

## R1-8. 신규 테스트 결과 (변경분만)

| 검사 | 결과 |
| --- | --- |
| 전체 `run-tests.mjs --all` | **83파일 exit 0** (K02 81 → R1 83: 시뮬레이터·발신경로 2파일 추가) |
| message-security 테스트 | **7파일 75그룹 PASS** (규칙13·시나리오18·화면호환8·실행경로8·데이터준비7·시뮬레이터16·발신경로5) |
| 프라이버시 게이트 | 104파일 **0 violations** |
| 규칙 JSON 드리프트 | `build-rules-final.mjs --check` 일치 |

## R1-9. 데이터 연결 (채티 ⑧)

우선순위 **블로그 → CRM → 수익 → 만다라트 → 주식** 유지, 실제 조회·배포 0건(변경 없음).

---

# 부록 2 — FINAL-K02-CLOSE (채티 인계 승인 후 마지막 수정, 2026-12-02 12:05 KST)

채티 판정: R1 **조건부 PASS**(자체 시뮬레이터 기준, Firebase 실제 검증 필요) · **포로리 인계 승인** · Village 전체 삭제 비활성화 **승인**.
CLOSE 지시 중 코드로 닿는 3건만 반영했습니다(나머지는 인계·공동 검증 항목).

| # | CLOSE 지시 | 처리 |
| --- | --- | --- |
| ① | 개별 삭제 허용 상태에서 `received` 제외 | **반영** — 삭제는 `pending`(미선점)·`error` 만. `received` 는 실행이 막 집어 간 상태라 불가 |
| ② | pending/error 도 실제 실행 선점 여부 확인 | **반영** — `pending` 이라도 `assignedTo` 가 있으면 삭제 거부(선점됨). 규칙: `!data.child('assignedTo').exists()` |
| ③ | 쓰기(본문)와 삭제를 다른 상태 집합으로 | **반영** — `$msgId/.write` 가 `newData.exists()` 로 분기(삭제면 `newData` 가 null) |
| ④ | 레거시 본문·삭제 금지 유지 | 유지(read_only). 재시도는 `error` 에서만 |
| ⑤ | 원자적 선점·중복 실행 | **인계 항목** — ETag 조건부 쓰기·충돌 처리·실행 회차 검증은 포로리와 협의, 워커 변경은 별도 승인 |
| ⑥ | Emulator 공식 검증 | **인계 항목** — 자체 시뮬레이터 통과와 Firebase 공식 검증을 문서에서 구분 |
| ⑦ | Village 전체 삭제 버튼 | **포로리 몫** — `js/village-final.src.js` 의 `clearAll()` 이 `DELETE /messages.json` 호출 |

**최종 규칙 요지 (삭제 분기)**

```
$msgId .write = <허용3> && (
   생성(대표님+authorUid)                                   # 새 글
|| (작성자 && newData.exists() && status ∈ {pending,received,error})   # 본문 수정
|| (작성자 && !newData.exists() && (status=='error' || (status=='pending' && !assignedTo)))
                                                            # 삭제: 끝난 실패 기록, 또는 아직 아무도 안 집은 지시
)
```

**테스트**: 83파일 exit 0 유지 · 시뮬레이터 16그룹 · 시나리오 18그룹(S-08 에 `received` 삭제 거부·`assignedTo` 선점 거부·`error` 삭제 허용 추가) · 프라이버시 0건
**커밋**: 이 부록과 함께 푸시한 커밋(아래 SHA는 인계 문서에 기재) — 규칙 JSON 재생성 포함.

이후 꼬미는 **독립 재설계·반복 검증을 종료**하고, 포로리 통합 과정의 기술 지원만 합니다(채티 CLOSE ⑧).

---

# 부록 3 — 채티 최종 검수 결과 (2026-12-02 12:20 KST)

| 검수 항목 | 판정 |
| --- | --- |
| 메시지 작성자 권한 분리 | **PASS** |
| 업무 상태 변조 방지 | **조건부 PASS** (자체 시뮬레이터 기준, Firebase 실제 검증 필요) |
| 레거시 361건 보존 | **PASS** |
| 전체 삭제 차단 | **PASS** |
| 실행 선점 메시지 삭제 방지 | **PASS** |
| 테스트 83파일 | PASS 보고 |
| 개인정보 노출 검사 | PASS 보고 |
| 최종 인계 문서 | 작성 완료 |
| 원자적 업무 선점 · 공식 Firebase 검증 | **포로리 공동 검증으로 이관** |

- **최종 기준 확정**: 보안 코드 `0fa5f40`(R2) · 인계 문서 `035cd4d` · 경로 `docs/FINAL-K03-포로리-인계.md`에 해당하는 `docs/FINAL-K02-포로리-인계.md`
- **꼬미 독립 개발 업무 종료 승인**. 이후 포로리 통합 과정의 기술 지원만.
- 채티가 명시한 한계: "이번 판정은 제출 보고서 기준이며 실제 코드·Firebase 서버 검증까지 완료됐다는 의미는 아니다. 원자적 선점과 중복 실행 방지는 운영 출시 전 필수 해결 사항으로 유지."
- 공동 최종 보고서는 **포로리와 통합해 1건**으로 제출(이 문서가 그 초안).
