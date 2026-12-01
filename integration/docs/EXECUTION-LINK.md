# AI 직원 업무 지시 · 실행 · 결과 수신 연결 검증

기준: 2026-12-01 20:30~20:50 KST · 꼬미 피클

## 0. 결론

**이미 실제로 돌아가고 있습니다.** 새로 만들 필요가 없고, 이번 작업은 그 흐름을 **계약·코드·감사 도구로 고정**했습니다.
화면 연출과 실제 실행은 다음처럼 구분됩니다.

| 구분 | 실제 실행 | 화면 연출(증거 아님) |
| --- | --- | --- |
| 지시 | RTDB `/messages` 에 `status: pending` 으로 저장 | 말풍선 표시 |
| 집기 | 감시 스케줄 `💬 실시간 지시 감시`(5분 회차)가 인증 자격으로 읽음 | — |
| 실행 | `received` → `working` PATCH 후 실제 작업 수행 | 캐릭터 `desk_work` 애니메이션 |
| 결과 | 답장 `status: sent` + `replyTo`, 원문 `answered`/`done` 또는 `error`+`errorReason` | 상태 칩 |
| 완료 판정 | 답장 존재 + 원문 상태 | 애니메이션·색 |

## 1. 확인된 사실 (실측)

| 항목 | 값 | 확인 방법 |
| --- | --- | --- |
| 방이 살아 있음 | `/meta/lastMessageAt.json` → **200**, `1796124769778` = 2026-12-01 20:32:49 KST | 비로그인 GET(공개 노드) |
| 비공개 차단 | `/messages.json`·`/syncRequests.json`·`/officeData.json`·`/.json` → **401** | 비로그인 GET |
| 감시가 실제로 처리 | `state/watch.json` 처리 기록 **30건**, `last_seen` 2026-12-01 20:47 KST | 워커 상태 파일 |
| 실행 로그 | `runs/` **24회**, 최근 2026-12-01 17:38 KST 회차에 지시 1건 `working` 전환 | 실행 로그 |
| 계약 문서 | `docs/chat-room.md`(상태·첨부·재시도·수정·동기화 요청) | 저장소 |

> 방 안의 대화 내용은 이 문서에 옮기지 않았습니다. 건수·시각·상태만 인용합니다.

## 2. 흐름 (계약)

```
대표님/피클                         감시(5분)                        실행 주체(꼬미)
   │ POST /messages                  │                                  │
   │ {status:pending, mentions:[@꼬미]}│ GET /messages (인증)             │
   │                                 │ pending + replyTo없음 + @꼬미/@전체│
   │                                 │──────────────▶ PATCH {status:received, assignedTo}
   │                                 │                PATCH {status:working}
   │                                 │                ... 실제 작업 ...
   │                                 │                POST /messages {status:sent, replyTo}
   │                                 │                PATCH {status:answered|done}
   │                                 │                PATCH {status:error, errorReason} (실패 시)
   │                                 │                PATCH /meta {lastMessageAt}
```

- `senderId` 는 **보지 않습니다**(화면에서 말하는 사람을 잘못 골라도 지시로 처리).
- 같은 지시를 두 번 처리하지 않도록 커서는 `id + editedAt + retryCount` 입니다. 화면에서 **수정**하거나 **[재시도]** 를 누르면 새 지시로 다시 집힙니다.
- 15분이 지나도 `pending` 이면 실행이 시작되지 않은 것으로 보고 한 번 더 넘깁니다.
- `#chat` 은 5초, `#board` 는 20초 폴링. 탭이 숨으면 중단, 돌아오면 즉시 한 번 더 읽습니다.

## 3. 코드로 고정한 것

`integration/execution/task-flow.mjs` — 네트워크·저장 없음, 메시지 객체만 다룹니다.

| 함수 | 역할 |
| --- | --- |
| `normalizeMessageStatus` | `done→answered`, `failed→error`, `running→working`, 빈 값→`pending`, 모르는 값→`null` |
| `isPickable` | `pending` + `replyTo` 없음 + `mentions` 에 `@꼬미`/`@전체` |
| `messageKey` / `shouldPick` | `id@ea<editedAt>@rc<retryCount>` 커서(구 형식 호환) |
| `transition` | 전이표 검사. `working→answered|error`, `error→pending`(재시도)만. 오류는 `errorReason` 필수 |
| `buildReply` | `status: sent`, `replyTo`, `senderId` 는 계약 직원만(예약 직원 거부) |
| `describeExecution` | 화면용 안전 요약(상태·담당 이름) |
| `auditExecution` | 답장 없는 완료 · 원인 없는 오류 · 15분 넘은 `working` 찾기 |
| `canSyncTransition` / `staleSyncRequests` | `syncRequests` 상태표, 20분 넘은 `running` 정리 |

`AUTH_REQUIRED` 와 마찬가지로, **상태 기계를 통과하지 않는 변경은 거부**합니다(예: `pending → answered`).

## 4. Office 업무와의 연결

- 채팅 실행과 Office 업무 스토어는 **별개**입니다. 실행 상태를 Office 업무로 옮길 때의 참고 매핑만 제공합니다:
  `pending→pending`, `received→ready`, `working→in_progress`, `answered→review`, `error→blocked`.
- `answered` 는 "답장을 남겼다"는 뜻이고 **완료(completed)가 아닙니다.** Office 완료는 증거·승인 경로(`review → approval_pending → completed`)를 거칩니다.
- 이 매핑은 강제가 아니라 힌트이며, 자동 반영은 승인 전에는 하지 않습니다.

## 5. 감사 사용법 (읽기 전용)

```js
import { auditExecution, describeExecution } from './integration/execution/task-flow.mjs';

const report = auditExecution(messages, { now: Date.now() });
// { total, instructions, replies, findings: [{ id, code: 'EXECUTION_ANSWERED_WITHOUT_REPLY' | … }] }
```

- 실제 방을 읽으려면 인증 자격이 필요합니다(비로그인 401). 이번 작업에서는 **쓰지 않았습니다**(`#chat` 쓰기 금지, 읽기도 내용 노출 최소화).
- 워커 상태 파일·실행 로그로 흐름이 살아 있음을 확인했습니다(§1).

## 6. 한계

| 한계 | 내용 |
| --- | --- |
| 폴링 지연 | 최대 5분(감시 주기). 즉시 실행이 필요하면 주기를 줄이는 대신 실행 비용·로그가 늘어남 |
| 백그라운드 보장 없음 | 화면 폴링은 탭이 숨으면 멈춤. 실행은 워커가 담당 |
| 답장 품질 | `answered` + 답장이 있어도 내용이 맞는지는 별개. `auditExecution` 은 형식만 봄 |
| 권한 | 방 쓰기는 허용 계정 3명 모두 가능(설계). 실행 주체 구분은 `assignedTo`·`senderId` 기록으로만 |
| 자동 재시도 | 실패 시 자동 재시도 없음. 화면 `[재시도]` 또는 새 지시 |

## 7. 검증

```bash
node tests/integration/execution.test.mjs   # 10그룹 (합성 메시지)
```

- 픽업 조건·커서·전이·답장·오류·재시도·감사·동기화·요약 전부 고정.
- 실제 파이프라인 동작은 §1 의 실측(401·200·처리 30건·실행 24회)으로 확인.
