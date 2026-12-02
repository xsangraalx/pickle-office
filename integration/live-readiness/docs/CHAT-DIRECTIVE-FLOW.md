# 실시간 지시 흐름 — 개별·복수·전체, 수신·실행·회신, 중복 방지

기준: `docs/chat-room.md`(필드 계약) · `scheduled-actions/💬-실시간-지시-감시`(감시·회신) · 2026-12-02 라이브 조회
연결 모듈: [`../chat-bridge-live.mjs`](../chat-bridge-live.mjs) · 계약 검사: [`../contract.mjs`](../contract.mjs)

## 1. 한눈에

```
대표님 화면(#chat, index.html)
  └ POST /messages  { status:"pending", mentions:["@꼬미"], target:"@꼬미", … }
        │
        ├─ 💬-실시간-지시-감시 check.sh (5분) : GET /messages
        │     조건: status=pending · replyTo 없음 · mentions 에 @꼬미|@전체
        │     커서: state/watch.json = id@ea<editedAt>@rc<retryCount>
        │        │
        │        └ 실행 1회
        │             PATCH {status:"received", assignedTo:"kkoomi"}
        │             PATCH {status:"working"}
        │             … 실제 작업 …
        │             POST  {sender:"꼬미", senderId:"kkoomi", target:"", mentions:[],
        │                    replyTo:"<원문 id>", status:"sent"}
        │             PATCH {status:"done"}  또는  {status:"error", errorReason:"한 줄"}
        │
        └─ 다른 피클(곰뎅·포로리·뭉치·채티)은 각자의 감시가 같은 규칙으로 자기 멘션만 집는다.
```

## 2. 대상별 전달

| 지시 | `target` | `mentions` | 받는 직원 | 받지 않는 직원 |
| --- | --- | --- | --- | --- |
| `@꼬미 …` | `@꼬미` | `["@꼬미"]` | 꼬미 | 나머지 4명 |
| `@곰뎅 @포로리 …` | `@곰뎅` (첫 멘션) | `["@곰뎅","@포로리"]` | 곰뎅·포로리 | 꼬미·뭉치·채티 |
| `@전체 …` | `@전체` | `["@전체"]` | 5명 전원 | — |
| `@전체 @꼬미 @전체` | `@전체` | `["@전체","@꼬미"]` | 5명 전원(중복 없음) | — |
| 멘션 없음 | `""` | `[]` | **아무도** (감시기가 집지 않음) | 5명 |
| 답장(`replyTo` 있음) | `""` | `[]` | **아무도** (지시 아님) | 5명 |

- **채팅 전달 ≠ 업무 실행 권한.** `@뭉치` 는 채팅으로는 전달되지만 Office 업무 스토어 배정 대상은 아닙니다
  (공통 계약 `mungchi: scene_only`). `chat-bridge-live.mjs` 는 전달 판정과 업무 생성을 분리합니다
  (`deliveryPlan` 은 뭉치에게 `receive:true`, `prepare(..., createTask:true)` 는 업무를 만들지 않음).
- `@채티` 는 채팅 ID `chati`, 계약 ID `chatty` 입니다. 경계에서만 옮깁니다(`chatStaff('chati')`).

## 3. 상태 계약과 전이

| 상태 | 화면 | 의미 | 다음 |
| --- | --- | --- | --- |
| `pending` | 전달 대기 | 저장만 됨 | `received` / `working` / `done` / `error` |
| `received` | 수신 완료 | 실행이 집어 감(`assignedTo`) | `working` / `done` / `error` |
| `working` | 작업 중 | 수행 중 | `done` / `answered` / `error` |
| `done`·`answered` | 완료 | 답장까지 남김 | 없음 |
| `error` | 오류 | 실패 + `errorReason` | `pending`(재시도) |
| `sent` | (칩 없음) | 답장 메시지 | 없음 |

- 별칭 허용: `seen`·`reading`→`received`, `running`→`working`, `failed`→`error`.
- 같은 메시지를 다시 집는 조건: `retryCount` 증가(화면 `[재시도]`) 또는 `editedAt` 변경(화면 `수정`).
- `working` 이후에는 화면의 수정·삭제 버튼이 숨겨집니다(실행 기록 보존).

## 4. 중복·오대상 방지 (연결 모듈이 강제)

| 위험 | 막는 곳 | 동작 |
| --- | --- | --- |
| 같은 지시를 두 번 실행 | `claim()` + `dedupeKey` | 같은 `id@ea…@rc…` 는 `DUPLICATE_CLAIM` 으로 거부. 감시기 커서와 같은 키 |
| 답장에 또 답장 | `reply()` | `replyTo === 원문 id` 인 메시지가 이미 있으면 `ALREADY_REPLIED` |
| 다른 직원 지시를 집음 | `claim()` | `recipientsOf(message)` 에 내 ID 가 없으면 `WRONG_RECIPIENT` |
| 완료된 지시를 다시 실행 | `claim()` | `pending` 이 아니면 `NOT_PENDING` |
| 집지 않은 사람이 `working` 으로 올림 | `start()` | `received` + `assignedTo=나` 가 아니면 `NOT_RECEIVED`/`ASSIGNED_TO_OTHER` |
| 실행 실패가 완료로 보임 | `handle()` | 예외 시 `error` + `errorReason`(300자, 한 줄) |
| 답장 누락 | `handle()` | 답장을 못 만들면 `error` 로 마감하고 사유를 남김 |
| 원문 이력 손실 | 전 모듈 | 원문 메시지를 수정하지 않음(반환은 patch 객체) |

## 5. 쓰는 법 (기존 감시 실행 안에서)

```js
import { createLiveChatBridge } from './integration/live-readiness/chat-bridge-live.mjs';

const live = createLiveChatBridge({
  office,                                  // 업무까지 만들 때만 (없으면 채팅 전달만)
  messages: () => lastReadMessages,        // 중복 답장 확인용(직전 GET 결과)
  clock: () => Date.now()
});

// 감시 stdout 으로 넘어온 한 건
const result = await live.handle({
  id, message: msg, staffId: 'kkoomi',
  perform: async ({ message }) => {
    // 실제 작업 … (실패하면 throw → error + 사유)
    return { text: '정리해서 방에 남길 답장' };
  }
});

if (!result.executed) {
  // DUPLICATE_CLAIM · WRONG_RECIPIENT · NOT_PENDING … → 아무 것도 하지 않음
}
// result.patches 를 순서대로 PATCH /messages/{id}.json 에 적용하고,
// result.reply 를 POST /messages.json 으로 보낸다(전송은 기존 rtdb.py/화면 담당).
```

- `prepare()` 는 기존 `createChatDirectiveBridge(...).prepare()` 를 감싸 **계약 검사만** 더합니다.
  `sent:false` 는 실패가 아니라 “아직 안 보냄”입니다(전송은 기존 방).
- 시뮬레이션·테스트는 `tests/live-readiness/chat-bridge.test.mjs` 에 있습니다(전송 없이 patch 만 검사).

## 6. 라이브에서 확인한 차이 (경고 처리, 수정하지 않음)

| 관찰 | 20건 중 | 처리 |
| --- | --- | --- |
| `mentions` 필드 없음(멘션 기능 이전 메시지) | 13건 | `LEGACY_NO_MENTIONS` 경고 · 감시기 미수집(이미 답변됨) |
| `target` 이 `"대표님"` | 12건(답장 포함) | `LEGACY_TARGET` 경고 · 계약 표기는 `""` |
| `target` 이 `"전체"` | 1건 | `LEGACY_TARGET` 경고 |
| `completedAtISO` 필드 | 1건 | 계약에 없는 추가 필드 — 허용(규칙에 검사 없음) |
| `assignedTo` 필드 | 1건 | 정상(`received` 때 기록) |

새 메시지는 `validateMessage()` 가 **오류 0건**이어야 하며, 위 레거시는 기존 데이터에만 나타납니다.
