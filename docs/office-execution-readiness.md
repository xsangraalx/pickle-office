# OFFICE-EXECUTION-READINESS — 업무 실행 연결 준비 조사 및 명세

기준: `feature/village-office-system` · `8dc3ce1` (OFFICE-RC-FINAL 완료 지점) · 공통 계약 V1.0 (`contracts/`)
작성 목적: **AI Village 업무 지시 → 담당 직원 전달 → 실제 업무 실행 → 결과 수신 → 완료 처리**가 기존 Office 모듈과 기존 피클 실행 채널 사이에서 어떻게 연결될 수 있는지, **실물 파일 근거로** 조사하고 연결 명세를 고정한다.

이 문서의 범위는 **조사와 명세까지**다. 아래는 이번 작업에서 하지 않았고, 앞으로도 별도 승인 전에는 하지 않는다.

- 외부 실행 기능의 활성화·배포 (새 발신·결제·삭제·게시 자동화 연결 없음)
- 신규 기능 코드 추가 (모듈·화면·테스트 코드 변경 0줄, 이 문서만 추가)
- 포로리 담당(`village.html`, `assets/`)·꼬미 담당(`modules/data/`, `docs/data-guide.md`) 파일 수정
- `main` 브랜치 수정, 유료 서버·상시 웹소켓·신규 유료 API 도입

원칙(기존과 동일): 추가 비용 0원 · main 병합/운영 배포 없음 · 개인정보·인증정보 업로드 없음 · 대표님 최종 승인 없이는 되돌릴 수 없는 실행 없음.

---

## 0. 결론 요약

| 영역 | 판정 | 한 줄 근거 |
| --- | --- | --- |
| 지시 전달 (대표님 → 담당) | **즉시 재사용 가능** | 5분 `check.sh` + RTDB `/messages` + 실행 회차가 이미 운영 중이고, 오늘 20:31 지시 1건이 같은 방식으로 접수됨 |
| 피클 간 전달 (곰뎅 → 꼬미 등) | **조건부** — 규약만으로 가능, 확인 필요 | 방에 쓰는 것은 가능하지만 `status:"sent"`로 보내면 상태 칩이 없고, 상대 피클의 감시 필터·주기를 이 워크스페이스에서 확인할 수 없음(20:29 전달 1건, 15분 내 `replyTo` 답장 0건) |
| 실제 업무 실행 | **즉시 재사용 가능 (실행 주체 = 실행 회차)** | 브라우저·셸·GitHub을 쓰는 실행 회차가 이미 외부 작업을 수행함. 화면(브라우저)은 실행 권한이 없음 |
| 결과 수신 | **부족** — 트리거 없음 | 현재 감시는 **대표님 발신만** 통과시켜, 다른 피클의 결과 답장은 회차를 열지 못함 |
| 완료 처리 | **모듈 재사용 가능, 배선 없음** | `approvals.mjs`의 증거·승인·무효화 경로는 테스트로 고정되어 있으나, 화면·방과의 연결 코드가 없고 업무 저장이 메모리뿐 |
| 인증 (화면) | **재사용 가능** | Firebase Auth + RTDB 규칙(허용 3계정)이 최종 차단. 화면 목록은 표시용 해시 |
| 인증 (실행) | **경계 정의 필요** | 실행 회차는 서비스 계정으로 규칙을 우회 → "누가 썼는지"를 `senderId`로 검증할 수 없음. 증거 중심 검증이 필요 |
| 승인 | **조건부** | 승인 모듈은 재사용 가능하나 `authorizeDecision`이 콜백뿐 → 서버측 "대표님 승인"의 실체를 메시지 id로 고정하는 설계 필요 |
| 업무 영속 저장 | **불가 (현 상태)** | 모든 Office 스토어가 메모리이고, 화면은 모듈을 읽지 않음. `/messages`는 '대화 전체 삭제'로 지워질 수 있어 원장으로 부적합 |
| 실행/연출 구분 | **규칙은 이미 존재, 필드가 없음** | 화면은 메시지 상태로만 좌석 상태를 계산(`seatState()`)하지만, 뷰에 `executionMode` 계열 필드가 없고 `animationIsEvidence`가 뷰에서 잘림 |
| 0원 유지 | **조건부** | 구조는 0원이지만, 방 전체를 5초마다 읽는 현재 방식은 무료 한도(360MB/일)를 위협. 실측 3.86MB/286건 |

**가장 중요한 한 줄**: 지금 연결되어 있는 것은 "대표님 → 곰뎅 1명"의 지시 전달뿐이다. 나머지 4단계(직원 전달·실행 기록·결과 수신·완료)는 **부품은 있으나 배선이 없다.** 이 문서는 그 배선의 명세이며, 배선 자체는 승인 후 단계(P0~P3)로 미룬다.

---

## 1. 조사 방법과 기준

- 실제 파일을 열어 확인했다: `scheduled-actions/💬-실시간-지시-감시/{action.md,check.sh,rtdb.py,state/watch.json,meta.json}`, `repos/pickle-office/{index.html,village.html,README.md,docs/*,modules/office/*,contracts/*,tests/*}`, `repos/pickle-ops/{README.md,office-data/**}`.
- 실제 데이터를 읽어 확인했다(서비스 계정 자격으로 읽기만): `/messages`(286건), `/meta`, `/officeData`(59,533B), `/officeData/schema`, `/syncState`, `/syncRequests`(키만).
- 회귀: `tests/contracts/*.mjs` + `tests/office/*.mjs` **18/18 PASS**, `node --check` **35개 `.mjs` 전부 통과**(문서 추가 후 재확인). 실행 환경은 워크스페이스에 설치된 Node v18.4.0.
- 시각은 모두 `Asia/Seoul` 기준. 실측값과 추정값을 구분해 적었다.

---

## 2. 현행 구조 (실물)

### 2.1 네 계층

```
[화면]  index.html (정적 GitHub Pages, Google 로그인)
          ├─ 📊 비서현황  ← /officeData (읽기 전용, 20초 폴링)
          ├─ 💬 실시간 지시 ← /messages (읽기·쓰기, 5초 폴링, 상태 칩)
          └─ 동기화 버튼 → /syncRequests (요청만), /syncState (결과 표시)
        village.html (3D)  ← office 데이터·뷰모델을 읽지 않음 (날씨 API만 호출)
                 │
                 │  (여기까지 화면은 "실행"을 할 수 없다: 토큰·서비스 계정 없음)
                 ▼
[채널]  Firebase RTDB  /messages · /officeData · /syncRequests · /syncState · /learningHub
          규칙: 루트 차단, 위 노드는 허용 3계정만, /meta 만 공개
                 │
[실행]  피클 실행 회차 (scheduled action)
          💬 실시간 지시 감시: 5분 check.sh → exit 0 이면 실행 1회
          실행 회차는 셸·브라우저·GitHub·서브에이전트를 쓸 수 있고, 서비스 계정으로 RTDB에 씀
                 │
[모듈]  modules/office/*.mjs — 업무·승인·인수인계·알림·활동로그·브리핑·뷰
          메모리 스토어. index.html·village.html 어느 쪽에서도 import 하지 않음
```

핵심: **화면은 요청만, 실행은 회차만, 기록은 RTDB만.** 이 세 가지가 섞이면 "가짜 완료"가 생긴다.

### 2.2 지시·실행 채널 (실제 운영 중)

`scheduled-actions/💬-실시간-지시-감시` — 등록 2026-11-29 09:33 KST, 스케줄 `every: 5m`, check 있음.

| 구성 | 실제 동작 | 근거 |
| --- | --- | --- |
| `action.md` | 새 지시를 받으면 ① `replyTo` 중복 확인 ② 처리 ③ 방에 3줄 답장 ④ 원문 `status:"answered"` ⑤ `pending` 비우기. 단순 확인은 앱 채팅 알림 없이 `[silent]` | action.md |
| `check.sh` | `?shallow=true`로 키만 받고(실측 8,009B), 새 키만 개별 GET. `state/watch.json`의 `last_seen`+`last_key` 커서. exit 0=열기, 1=없음, 2=오류 | check.sh |
| 발신자 필터 | `OWNER_IDS=("boss",)` — **대표님 발신만** 통과. `@곰뎅`·`@전체` 또는 멘션 없음. `@꼬미/포로리/뭉치/채티`만 있으면 건너뜀 | check.sh |
| 자격 증명 | 워크스페이스 비공개 `secrets/pickle-office-rtdb.json`(서비스 계정 또는 시크릿). `rtdb.py`가 GET/POST/PATCH/DELETE | rtdb.py |
| 자격 없을 때 | `/meta/lastMessageAt`(공개, 시각만)으로 새 글 여부만 감지하고 `unauthenticated`로 알림 | check.sh |
| 회차 실측 | ack 회차 14~22초, RC-FINAL 회차 4분 6초 | runs/*/log.md |
| 등록 검증 | `check_test.outcome: "fired"` (등록 시 검사 통과) | meta.json |

실측 흐름(오늘, KST): 대표님 지시 `20:31:58` 생성 → `pending` → 우리 회차가 `20:32:33`에 답장·정리(수동 즉시 실행 포함). 정규 5분 주기만 쓰면 **전달 지연 최대 5분 + 회차 준비 시간**이다.

### 2.3 실행 주체의 능력과 한계

| 항목 | 사실 | 영향 |
| --- | --- | --- |
| 주기 하한 | check 있는 액션은 **5분**, 없는 액션은 30분 (시스템 고정) | 실시간성 상한 = 5분. 초 단위 지시는 불가 |
| check의 능력 | HTTP/파일만. **브라우저 사용 불가** | 로그인 필요한 수집·확인은 check가 못 하고 회차가 해야 함 |
| 회차의 능력 | 셸·파일·브라우저·GitHub·서브에이전트 | 실제 업무(포스팅·정산·코드·시트) 수행 가능 |
| 회차의 수명 | 1회성. 상시 대기·웹소켓 서버 없음 | "이벤트 즉시 반응" 구조는 0원 범위에서 불가 |
| 권한 규칙 | 제3자 발신·결제·삭제·취소는 사전 동의 필요 | 승인 게이트가 선택이 아니라 필수 |
| 기록 | 회차의 작업·판단은 앱 대화에 남음 | 방 기록은 요약, 상세는 대화·커밋·파일에 남김 |

### 2.4 화면 계층

| 항목 | 사실 | 근거 |
| --- | --- | --- |
| 인증 | Firebase Auth(Google 팝업) → 요청마다 `getIdToken()`을 `?auth=`로 첨부. 허용 계정 3개의 SHA-256 앞 32자만 보관(표시용) | index.html 5036~5060, 5212, 5345 |
| 폴링 | `#chat` 5초, `#board` 20초. `/messages.json` **전체**를 매번 GET (쿼리·증분 없음). 탭 숨김 시 중단 | index.html 5055, 6107~ |
| 좌석 상태 | `seatState()`가 `/officeData`와 **메시지 상태에서만** 계산: `working`→`지시 수행 중`, `error`→`지시 오류`, `pending/received`→`지시 전달 대기`, 없으면 업무 데이터 | index.html 2550~ |
| 완료 표기 | `answered`는 화면에서 `✓ 확인`·`✓N`(지시 응답)로 표시. **검증된 완료와 다른 뜻** | README 169~183, docs/chat-room.md |
| 동기화 버튼 | `/syncRequests`에 요청만 남기고("워커가 집어 갑니다(보통 5분 이내)"), `/syncState`로 결과 표시 | index.html 4933~4970 |
| 업무 실행 | **없음.** 승인 버튼은 "문구 복사"이고 실행이 아님 | docs/data-guide.md 118 |
| 3D | `village.html`은 `/officeData`·`/messages`·뷰모델을 읽지 않음(three.js + 날씨 API). `index.html`에서 링크만 걸림 | village.html 558~, 2203 / index.html 1558 |
| 대화 전체 삭제 | 로그인 상태에서 `DELETE /messages.json` 한 번으로 방 전체가 지워짐(2단계 확인) | index.html clearAllMessages, docs/chat-room.md |

### 2.5 Office 모듈 계층

15개 파일, 전부 **메모리 스토어**(Map)이고 네트워크·DOM·저장 없음.

| 모듈 | 핵심 계약(코드로 강제되는 것) |
| --- | --- |
| `tasks.mjs` | 상태 8종과 전이표. 생성 시 `assigneeId ∈ STAFF_IDS`, `projectId`는 `ai-village`만. `approvalRequired: true` 고정. `completed`는 승인 적용으로만 도달 |
| `approvals.mjs` | 요청 전 **증거 필수**(`TASK_EVIDENCE_REQUIRED`), 동시 대기 1건, `additionalCost !== 0` **거부**, 결정은 `authorizeDecision → {allowed:true, actorId:"owner"}` 필요, 업무가 바뀌면 기존 승인 `invalidated`(재사용 금지) |
| `handoff.mjs` | 요청에 `reason`·`evidenceRef`·`progressSummary`·`nextAction` 필수, 요청자는 배정자 또는 owner, 수락은 **받는 직원**만, 취소는 보내는 직원/owner. 수락 시 원자적으로 배정자 변경 |
| `notifications.mjs` | 타입·우선순위 고정, 우선순위 **하향 금지**, `source+type+dedupeKey` 중복 제거 |
| `activity-log.mjs` | `sourceEventId`·`evidenceRef` 필수, 미래 시각(`FUTURE_ACTIVITY`) 거부, 원문 payload 미보관 |
| `briefing.mjs` | 긴급 알림 → 승인 대기 → 마감 초과 순 후보. 금액은 추정하지 않음(null) |
| `village-bridge.mjs` | 이벤트 카탈로그 검증, 알림 자동 해소·재발, 재시도 큐, 단일 브리지 |
| `village-view.mjs` | 3D용 읽기 뷰모델. 업무 **제목 미포함**, 알림 10건·업무 200건 상한, `synthetic: true`·`buildingId` 추측 금지 |
| `data-bridge.mjs` | Data 스냅샷 검증(지표 500건, 24시간 신선도, null≠0, 금액 단위만 음수) |
| `integration.mjs` | 위를 한 진입점으로 묶고 `liveAgentConnection: false` 등 미연결 상태를 그대로 노출 |

**중요한 사실**: `index.html`도 `village.html`도 이 모듈들을 import하지 않는다. 즉 지금 Office 모듈은 **테스트로만 검증되는 라이브러리**이고, 화면에 뜨는 업무·승인·직원 상태는 `/officeData`와 방 메시지에서 계산된 별도 코드다.

제약: `STAFF_IDS = chatty·porori·kkomi·gomdeng` (4명) — **뭉치는 배정·인수인계 대상이 될 수 없다**(`INVALID_ASSIGNEE`/`INVALID_RECIPIENT`). 계약 `staffIds`도 같다.

### 2.6 데이터 계층 (`pickle-ops/office-data`)

| 항목 | 사실 | 근거 |
| --- | --- | --- |
| 원본 | 담당자별 `data/parts/{gomdeng,kkoomi,porori,chati,mungchi,common}.json` — 자기 파일만 수정 | office-data/README.md |
| 생성 | `build_data.py` → `office-state.json`·`sns-metrics.json` (손으로 고치지 않음) | 같음 |
| 업로드 | `push_rtdb.py`가 **`PUT /officeData`** — 노드를 통째로 교체. `weeklySchedule`·`weeklyScheduleHidden` 두 개만 읽어 보존하고 나머지는 사라진다 | push_rtdb.py 84~137 |
| 실측 크기 | `/officeData.json` 59,533B, `/officeData/schema` = `1` | 실측 |
| 화면 | 로그인 후 `/officeData` 읽기 전용. 공개 저장소에 업무 데이터 없음 | README 244~ |

→ **업무 큐를 `/officeData` 아래에 두면 다음 push에서 지워진다.** 별도 최상위 노드여야 한다.

### 2.7 인증·승인 계층

| 층 | 무엇이 진짜 판정인가 | 근거 |
| --- | --- | --- |
| 화면 로그인 | Firebase 규칙이 최종. 화면의 `ALLOWED_EMAIL_SHA256`(3개)은 안내용이고, crypto 없는 환경에서는 통과시킨 뒤 규칙이 막음 | index.html 5212 |
| RTDB 규칙 | 루트 `.read/.write: false`, `/messages`·`/meta`·`/learningHub`·`/officeData`·`/syncRequests`·`/syncState` = `auth != null && email_verified && 허용 3계정`, `/meta`만 공개 읽기 | docs/rtdb-rules.json |
| 실행 회차 | 서비스 계정(또는 시크릿) → **규칙 우회(관리자)**. 키는 워크스페이스 `secrets/`에만 | rtdb.py, push_rtdb.py |
| 발신자 표기 | `senderId`는 **인증 수단이 아니라 라벨**이다. 허용 계정 3개 중 누구나, 그리고 서비스 계정이 임의 값으로 쓸 수 있음. 실제로 `senderId:"boss"`인데 `sender:"꼬미"`로 저장된 메시지가 방에 있다 | /meta `lastSender`·`lastSenderId` 실측 |
| 저장소 | 화면에 GitHub 토큰 없음. 저장소 쓰기는 실행 회차의 `git`/`gh`(사용자 연결)만 | index.html 전체, github 연결 |

**따라서**: "누가 실행했는지"는 메시지의 `senderId`로 증명할 수 없다. 증명은 **내용 증거**(커밋 SHA·URL·파일 경로·시트 셀·재조회 결과)로만 가능하다.

### 2.8 꼬미 담당과의 경계 (중복 회피)

- `modules/data/`는 **현재 이 브랜치에 존재하지 않는다** → 파일 충돌 없음.
- `/officeData` 스키마·파트 JSON 작성 규칙·`docs/data-guide.md`는 꼬미 담당이다. 이 명세는 **그 스키마를 바꾸지 않고**, 새 노드는 `/officeData` 밖에 둔다.
- Data→Office 지표 전달은 `data-bridge.mjs`의 `applySnapshot` 계약(잠정)을 그대로 쓴다. 이 명세는 그 계약을 변경하지 않는다.
- 인증은 Firebase Auth + RTDB 규칙 **하나만** 쓴다. 별도 토큰 발급·별도 로그인·별도 시크릿 체계를 새로 만들지 않는다.
- 같은 화면 파일을 두 사람이 동시에 고치지 않는다: 이 문서는 `docs/`에만 추가했고 `index.html`·`village.html`·`modules/data`는 손대지 않았다.

---

## 3. 재사용 판정표

| # | 대상 | 판정 | 재사용 범위 | 제약·보완 |
| --- | --- | --- | --- | --- |
| R1 | 지시 전달 `check.sh`+`action.md` | **재사용** | 대표님 → 이 워크스페이스 담당 | 5분 하한, 대표님 발신만, 커서는 push 키 순서 의존, `editedAt`/`retryCount` 재개 미구현 |
| R2 | 답장 규약(`replyTo`, `status`) | **재사용** | 결과 1건 = 답장 1건 | `answered`는 완료가 아님(검수 대기) |
| R3 | 상태 칩 UI | **재사용** | `pending/received/working/answered/error` | `sent`로 보낸 디스패치는 칩이 없다 → 디스패치는 `pending` |
| R4 | `/messages` 노드 | **조건부** | 소량 지시·결과·승인 문구 | 사람 대화와 같은 노드(프라이버시·삭제 위험), 전체 읽기 비용, 300건 렌더 상한 |
| R5 | `/officeData` | **읽기 전용 재사용** | 업무 현황 표시 | `PUT` 덮어쓰기 → 쓰기 대상 아님 |
| R6 | `/syncRequests`·`/syncState` | **조건부** | 요청→실행→결과 **패턴만** 차용 | 문서가 가리키는 워커 `sync_worker.py`가 이 워크스페이스에 **없다**. 12-01 10:03 성공 기록은 있으나 실행 주체를 파일로 확인할 수 없음 |
| R7 | Office 업무·승인·인수인계 모듈 | **재사용(코드)** | 상태기계·증거·승인·무효화 | 메모리뿐, 화면 미배선, 4명 한정(뭉치 불가) |
| R8 | `village-view` 뷰모델 | **재사용(계약)** | 3D 읽기 창구 | `executionMode` 없음, `animationIsEvidence` 잘림, `synthetic` 고정 |
| R9 | Firebase Auth + 규칙 | **재사용** | 사람 인증·최종 차단 | 실행 회차는 규칙 밖(관리자) → 증거 검증 필요 |
| R10 | 서비스 계정 자격 | **재사용** | 회차의 읽기·쓰기 | 워크스페이스 밖으로 절대 반출 금지(공개 저장소 금지) |
| R11 | `pickle-ops` 파트·빌드·푸시 | **읽기 재사용** | 현황 데이터 | 담당자별 쓰기 분리 유지, `/officeData` 통째 PUT |
| R12 | 화면의 실행 버튼 | **없음(만들지 않음)** | — | 승인 버튼은 문구 복사. 실행은 회차만 |

---

## 4. E2E 연결 명세

### 4.1 전체 흐름과 단계별 담당

| 단계 | 이름 | 누가 | 어디에 남기나 | 증거 |
| --- | --- | --- | --- | --- |
| S0 | 지시 발생 | 대표님(방·앱 대화) 또는 업무 생성(Office) | `/messages` 새 메시지(또는 taskStore) | 메시지 id |
| S1 | 큐 적재·검증 | 발신한 담당의 회차 | 방 메시지(디스패치) + (P2부터) `/officeQueue/{taskId}` | `dispatchMessageId` |
| S2 | 배달 | 받는 담당의 감시 `check.sh` | 커서(`state/watch.json`) | 회차 로그 |
| S3 | 수령 확인 | 받는 담당의 회차 | 원문 `status:"received"`→`"working"` | 상태 전이 시각 |
| S4 | 실제 실행 | 받는 담당의 회차(셸·브라우저·GitHub) | 외부 결과물 | 커밋 SHA·URL·시트 셀·재조회 |
| S5 | 결과 기록 | 받는 담당의 회차 | `replyTo` 답장 + 증거 목록, 원문 `"answered"` | `evidence[]`, `resultStatus` |
| S6 | 검수·승인 | 발신 담당 회차(요청) → 대표님(결정) | 승인 요청 메시지 → 승인 답 메시지 | `approvalMessageId` |
| S7 | 완료·반영 | 승인 처리 회차 | 업무 `completed` + 방 완료 답장 + (P2) 뷰 `executionMode:"real"` | 승인 id + 증거 |

#### 단계별 Office 모듈 대응

| 단계 | 쓰는 모듈·함수 | 이번 작업에서의 상태 |
| --- | --- | --- |
| S0 | `tasks.mjs` `create()` | 코드 있음, 화면 미배선(메모리) |
| S1 | `tasks.mjs` `transition(ready)`, `notifications.mjs`(선택) | 코드 있음, 방 연결 없음 |
| S2 | (모듈 없음 — 감시 `check.sh`) | 운영 중 |
| S3 | `tasks.mjs` `transition(in_progress)` | 코드 있음 |
| S4 | (모듈 없음 — 실행 회차의 셸·브라우저) | 운영 중(다른 업무로) |
| S5 | `tasks.mjs` `addEvidence()`, `transition(review)`, `activity-log.mjs` `record()` | 코드 있음 |
| S6 | `handoff.mjs`(담당 변경 시), `approvals.mjs` `request()`/`decide()`, `notifications.mjs` | 코드 있음, 승인자 고정만 없음 |
| S7 | `tasks.mjs`(승인 적용으로 `completed`), `notifications.mjs`(완료 알림), `village-view.mjs`(표시) | 코드 있음, 필드 부족 |
| 공통 | `integration.mjs` `createIntegratedOffice({authorizeDecision, authorizeAction})` | 코드 있음, 미연결 |
| 담당 인계 | `handoff.mjs` `request()`→`decide(accepted)` (받는 직원만 수락) | 코드 있음, 백업 인계(뭉치)는 계약상 불가 |

### 4.2 단계별 규칙

**S0 지시 발생**
- 방에서 시작하면: 멘션으로 대상 지정(`@꼬미` 등). 본문에 업무 id를 넣지 않아도 된다(아래 S1이 붙인다).
- Office에서 시작하면: `taskStore.create({title, assigneeId, priority, dueAt, goalIds})`. `title`은 필수이고 **공개 화면에 내보내지 않는다**(뷰가 제목을 제외).
- 금지: 화면에서 업무를 만들고 바로 "진행 중"으로 그리는 것. 생성은 `pending`이어야 한다.

**S1 큐 적재·검증** (발신 담당 회차)
1. 대상 직원이 계약 `staffIds`에 있는지 확인(없으면 중단: 뭉치는 현재 불가).
2. 같은 `officeTaskId`의 활성 디스패치가 있는지 확인(있으면 재전송 금지).
3. 승인 카테고리 판정: 외부 발신·배포·삭제·보안 변경·비용 발생이면 **`approval_pending`으로 바로 보내고 실행하지 않는다.**
4. 방에 디스패치 메시지 작성. **`status`는 반드시 `pending`** (기존 관행인 `sent`는 상태 칩이 붙지 않아 진행이 보이지 않는다).
5. (P2) `/officeQueue/{taskId}`에 업무 사본 기록, `ready`로 전이.

디스패치 메시지 예(하위 호환: 기존 화면은 모르는 필드를 무시한다):

```json
{
  "sender": "곰뎅", "senderId": "gomdeng",
  "target": "@꼬미", "mentions": ["@꼬미"],
  "text": "@꼬미 [업무 요청] 12월 리빙 시트 마감 3건 확인해서 알려줘",
  "status": "pending",
  "officeTaskId": "8f3c…(UUID)", "officeKind": "dispatch",
  "executionMode": "pending", "attempt": 1,
  "createdAt": 1796124542210, "createdAtISO": "2026-12-01T11:29:02Z",
  "room": "pickle-office", "v": 1
}
```

**S2 배달** (받는 담당 감시)
- 감시 조건(명세): 새 메시지 && `replyTo` 없음 && (`@나` 포함) && `status:"pending"`. ※ 현재 `check.sh`는 **status를 보지 않고 커서만** 쓰므로, 이미 처리된 메시지도 커서 뒤면 다시 잡힌다(회차가 `replyTo` 확인으로 중복을 막는 구조).
- **현재 이 워크스페이스 감시는 대표님 발신만 통과**시키므로, 다른 피클이 보낸 업무 요청은 이 감시로는 배달되지 않는다. 배달 경로를 넓히려면 `check.sh`의 발신자 조건에 "허용된 업무 발신자(senderId ∈ 담당 목록)"를 추가해야 하며, 이는 **별도 승인 후 변경**이다(이번 작업에서 하지 않았다).
- 5분 하한 때문에 S1→S3 지연은 최대 5분 + 회차 준비. 초 단위 지시는 이 구조로 불가능하다.

**S3 수령 확인**
- 수령 즉시 원문을 `received`로 바꾸지 못하는 경우(회차 단위 실행) 최소한 `working`으로 바꿔 "집었다"를 남긴다. 아무 표시 없이 작업만 하면 발신자는 전달 실패로 본다.
- 수령 판정 기준(권고): 디스패치 후 **15분**(5분 주기 3회) 안에 `received/working`이 없으면 `전달 지연`으로 표시하고 **재전송하지 않는다**(중복 실행 위험). 대표님께 확인을 요청한다. ※ 이 재알림 규칙은 `docs/chat-room.md`에 있으나 현재 이 워크스페이스 `check.sh`에는 구현되어 있지 않다.

**S4 실제 실행**
- 실행은 회차에서만. 화면·3D·모듈은 실행 권한이 없다.
- 외부에 남는 행위(게시·댓글·발신·결제·삭제)는 **S6 승인 뒤에만** 한다. 승인 전에는 "초안·준비"까지만.
- 실행 전 실제 상태 확인(이미 반영됐는지) 후 실행 — 재시도 중복 반영 방지.

**S5 결과 기록**
- 결과는 **답장 1건**으로 남긴다: `replyTo`=디스패치 id, `status:"sent"`, `resultStatus`(`done|partial|failed|blocked`), `evidence[]`.
- 증거가 없으면 `done`을 쓰지 않는다. `resultStatus:"done"` + `evidence: []`는 **규칙 위반**이며, 받는 쪽은 `review`(검수 대기)로만 올린다.
- 원문은 `answered`로 바꾼다. **`answered` = 결과 도착이지 완료가 아니다.**

결과 메시지 예:

```json
{
  "sender": "꼬미", "senderId": "kkoomi", "target": "대표님", "mentions": [],
  "text": "@대표님 [업무 결과] 리빙 마감 3건 확인 완료 — 2건 발행 대기, 1건 마감 초과(시트 반영)",
  "status": "sent", "replyTo": "<디스패치 메시지 키>",
  "officeTaskId": "8f3c…", "officeKind": "result",
  "resultStatus": "done",
  "evidence": [
    { "type": "sheet", "ref": "운영 현황 / 4. 기자단 / A12", "at": "2026-12-01T12:05:00Z" },
    { "type": "url", "ref": "https://…", "at": "2026-12-01T12:05:00Z" }
  ],
  "executionMode": "real", "attempt": 1,
  "createdAt": 1796127000000, "createdAtISO": "2026-12-01T12:10:00Z",
  "room": "pickle-office", "v": 1
}
```

**S6 검수·승인**
- 증거가 붙은 결과만 승인 요청으로 올린다(`approvals.request`는 `evidenceRefs` 없으면 거부).
- 요청은 **배정받은 직원**이 해야 한다(`requestedBy === assigneeId`). 즉 결과를 낸 회차가 요청한다.
- 대표님 결정은 방에 남는 문장으로 받는다(6.2). 승인 결과는 `approvals.decide`로 적용하고, 업무가 그 사이 바뀌면 기존 승인은 자동 `invalidated`된다.

**S7 완료·반영**
- `completed`는 `approvalStore.decide({status:"approved"})`를 통해서만 도달한다. 메시지 상태를 `answered`로 바꾸는 것으로는 절대 도달하지 않는다.
- 완료 후 방에 완료 답장(승인 id 포함) 1건, (P2) 업무 상태와 뷰 `executionMode:"real"` 갱신.
- 완료 뒤에도 증거는 지우지 않는다(감사).

### 4.3 상태 매핑 (단일 표)

| Office 업무 상태 | 뜻 | 방 메시지 `status` | 화면 좌석(`seatState`) | 화면 라벨(권고) |
| --- | --- | --- | --- | --- |
| `pending` | 지시 생성, 배달 전 | (없음) 또는 `pending` | `지시 전달 대기` | 지시 대기 |
| `ready` | 검증 통과, 디스패치 완료 | `pending` | `지시 전달 대기` | 전달됨 · 수령 전 |
| `in_progress` | 수령·실행 중 | `received`→`working` | `지시 수행 중` | 작업 중 |
| `blocked` | 막힘·오류·승인 대기 중단 | `error`(+`errorReason`) | `지시 오류` | 중단 · 사유 |
| `review` | 결과 도착, 검수 전 | `answered` | (좌석 없음) | 결과 도착 · 검수 대기 |
| `approval_pending` | 승인 요청됨 | `answered` + 승인 요청 메시지 | `결재 요청 N건`(officeData) | 승인 대기 |
| `completed` | 대표 승인 완료 | `answered` + 완료 답장 | 업무 수행/대기 | 완료(승인됨) |
| `cancelled` | 취소 | 취소 메시지 | 대기 | 취소 |

**금지**: `answered` → `completed` 직접 매핑. `working` → "완료 예정" 같은 추정 표기.

### 4.4 멱등성·재시도

| 위험 | 규칙 |
| --- | --- |
| 같은 지시 중복 실행 | `officeTaskId`당 활성 디스패치(=`pending`/`working`) 1건. 재전송 대신 상태 확인 |
| 재시도 중복 반영 | 시도 id = `replyTo`+`retryCount`. 재시도 전 **외부 실제 상태 확인** 후 실행. 이미 반영됐으면 결과만 기록 |
| 결과 중복 | `replyTo`는 1건 원칙. 새 결과가 필요하면 새 시도 id |
| 승인 중복 | 승인 대기 1건 제한(모듈), 승인 후 업무 변경 시 `invalidated` |
| 커서 유실 | `state/watch.json`이 사라지면 첫 회차는 기준선만 잡고 아무것도 열지 않는다(과거 대화를 새 지시로 만들지 않음) |
| 메시지 수정 | 커서를 지난 뒤 `editedAt`만 바뀐 메시지는 이 감시에서 다시 열리지 않는다(`retryCount` 재개 미구현) → 수정 지시는 새 메시지로 보낸다 |

### 4.5 장애·중단·롤백 경계

| 상황 | 판정 | 처리 |
| --- | --- | --- |
| 감시가 자격 없음 | 모름(본문 못 읽음) | `/meta` 시각만으로 "새 글 있음" 알림, 본문 처리는 보류. 추측 금지 |
| 회차 오류(예외) | 모름 | `error`+`errorReason` 기록, 업무 `blocked`. 자동 재실행 금지 |
| 실행 실패(외부 거부·로그인 만료) | 실패 | `resultStatus:"failed"`, 원인·재현 절차 기록. 재시도는 상태 확인 후 |
| 부분 성공 | **성공 아님** | `resultStatus:"partial"`, 이미 반영된 것 목록 필수. 보상(삭제·정정)도 승인 필요 |
| 승인 후 실행 실패 | 실패 | 승인은 소모됨. 재실행은 새 승인. 승인 id를 결과에 남겨 추적 |
| 결과 미도착 | 모름 | 15분 경과 시 `전달 지연` 표시, 재전송 금지, 대표님 확인 요청 |
| 롤백 가능? | **대부분 불가** | 게시·댓글·발신·결제·삭제는 되돌릴 수 없다 → 승인 게이트가 유일한 방어. 코드에 "자동 롤백"을 만들지 않는다 |

### 4.6 지연 예산 (0원 구조의 한계)

| 구간 | 지연 | 근거 |
| --- | --- | --- |
| 지시 → 감시 인지 | 0~5분 | `every: 5m` |
| 감시 → 회차 시작 | 수십 초 | 시스템 |
| 회차 ack | 14~22초 | runs 실측 |
| 실제 작업 | 분 단위(브라우저·시트·코드) | RC-FINAL 4분 6초 |
| 결과 → 발신자 인지 | **현재 측정 불가** | 발신자 감시가 결과 답장을 트리거하지 않음 |
| 합계(작은 업무) | 약 6~15분 | 위 합 |

### 4.7 추가 비용 0원 분석 (실측 기반)

| 노드 | 크기(실측) | 읽기 빈도 | 추정 다운로드 |
| --- | --- | --- | --- |
| `/messages.json` 전체 | **3,859,563B** / 286건 / 첨부 13건(최대 1,992,440B) | `#chat` 5초 = 720회/시간 | **약 2.8GB/시간(압축 전)**. JSON 압축을 10:1로 봐도 약 280MB/시간 |
| `/messages.json?shallow=true` | 8,009B | 5분 = 288회/일 | 약 2.3MB/일 + 신규 키 개별 GET |
| `/officeData.json` | 59,533B | `#board` 20초 = 180회/시간 | 약 10.7MB/시간 |

무료(Spark) 한도: 저장 1GB, **다운로드 10GB/월(≈360MB/일)**, 동시 접속 100. **한도를 넘기면 그 달 앱이 정지된다**(Blaze로 올리지 않는 한).

→ **가장 큰 0원 리스크는 실행 구조가 아니라 "방 전체를 5초마다 읽는 화면"이다.** 대화가 길어질수록(첨부 포함) 같은 화면도 비싸진다. 완화책(전부 0원, 규칙 변경 불필요):

1. 증분 읽기: 규칙에 이미 `createdAt` 인덱스가 있으므로 `?orderBy="createdAt"&startAt=<마지막 ms>` 로 바꾸면 새 메시지만 받는다(현재 코드는 전체 GET).
2. 목록에서는 첨부 `dataUrl`을 빼고, 열 때만 개별 GET.
3. 오래된 대화 아카이브(공개 저장소 아님, 워크스페이스/비공개 저장소) 후 방 정리.
4. 업무 큐는 방이 아니라 작은 전용 노드에 두고 **업무 건별 GET**.
5. 유휴 시 폴링 간격 상향(예: 5초 → 20초), `X-Firebase-ETag`/`if-none-match` 304 활용(지원 여부 확인 필요).

정확한 현재 사용량은 Firebase 콘솔에서만 볼 수 있어 이 워크스페이스에서는 **미확인**이다(8장).

---

## 5. 실제 실행과 화면 연출의 구분

### 5.1 세 층과 단방향 규칙

```
① 실행 기록 (방 메시지·증거·승인 id)   ← 사실의 유일한 원천
        │  (읽기 전용 재생)
        ▼
② 업무 상태 (Office 스토어)            ← ①에서만 파생, 승인만이 닫을 수 있음
        │  (읽기 전용 투영)
        ▼
③ 표시 (뷰모델·좌석·3D 애니메이션)      ← 상태를 그릴 뿐 만들지 않는다
```

- ③은 ②를 바꾸지 못한다. ②는 ① 없이 만들어지지 않는다. 예외는 **대표님 승인**(②를 닫는 유일한 행위).
- 애니메이션·좌석 상태·건물 위치는 **증거가 아니다**. `village-bridge`가 이미 `animationIsEvidence: false`를 내보내고 있다.

### 5.2 `executionMode`와 `verification` 정의

| 필드 | 값 | 뜻 | 표시 |
| --- | --- | --- | --- |
| `executionMode` | `simulated` | 화면·데모·테스트가 만든 업무. 외부 실행 없음 | `연출` |
| | `pending` | 디스패치됐으나 수령·실행 확인 없음 | `전달 대기` |
| | `real` | 실행 회차가 수행했고 **해석 가능한 증거가 1건 이상** | `실행됨 · 증거 N` |
| `verification` | `unverified` | 증거 없음/해석 불가 | `증거 없음` |
| | `evidence_attached` | 증거 있음, 대표 미승인 | `검수 대기` |
| | `verified_by_owner` | 승인 id 있음 | `완료(승인)` |

규칙:
- `real`은 증거 1건 이상을 **요구**한다. 증거 없는 `done`은 `verification:"unverified"`로 강등.
- `executionMode`는 **업무 단위**로 계산한다. 전역 `synthetic` 플래그는 뷰 전체 성격을 말하는 값이라 그대로 둔다(현재 `true` 유지). 전역 플래그를 업무 단위 진실로 쓰지 않는다.
- 뷰에 실을 때 필요한 최소 필드(승인 후 변경 제안): `work.tasks[].executionMode`, `work.tasks[].verification`, `characters[].animationIsEvidence`. **이번 작업에서는 넣지 않았다**(코드 변경 금지).

### 5.3 화면 표기 규칙

| 대상 | 표기 | 금지 |
| --- | --- | --- |
| 뷰 전체 | `합성 데이터 · 로컬 프로토타입` (`label`) 유지 | 라벨 없이 실제 업무처럼 보이게 |
| 업무 | 배지 `연출` / `전달 대기` / `실행됨 · 증거 N` / `증거 없음` / `완료(승인)` | 근거 없는 `완료` |
| 메시지 | `· 전달 대기` `· 수신 완료` `· 작업 중` `✓ 확인` `⚠ 오류` (기존) | `answered`를 "완료"로 바꾸기 |
| 캐릭터 | `animationHint`는 상태 표시, 툴팁 `활동 증거 아님` | `buildingId` 추측·임의 배정 |
| 위치 | 보고된 `buildingId`만. 없으면 `위치 미확인`(null) | 기본값으로 건물 채우기 |

### 5.4 3D 연출 경계

- `animationHint` 매핑: `working→desk_work`, `reviewing→reading`, `meeting→meeting`, `waiting_approval→waiting`, `idle→idle_activity`, `blocked→blocked`, `resting→rest`, `quota_exhausted→return_home`, `offline→offline`, `unknown→neutral`.
- 보고가 30분(`staleAfterMs`) 지나면 `unknown`·`buildingId:null`. **오래된 보고로 움직이게 두지 않는다.**
- `village.html`은 현재 뷰모델을 읽지 않는다. 3D에 상태를 붙이는 단계(P3)에서도 **상태 → 포즈** 방향만 허용하고, 포즈 → 상태 쓰기는 금지.
- "일하는 것처럼 보이게" 만드는 연출(가짜 타이핑·가짜 진행률)은 금지. 대기 상태의 걷기/타이핑만 허용(README 131의 기존 규칙과 동일).

### 5.5 가짜 완료를 막는 5개 규칙

1. `answered` ≠ `completed`. 완료는 승인 id가 있을 때만.
2. 증거 없는 `done` 금지.
3. 애니메이션·좌석·3D는 상태의 원천이 아니다.
4. 화면에서 실행 상태를 만들지 않는다(버튼은 요청까지만).
5. 전역 `synthetic` 플래그를 끄는 것은 업무 단위 증거가 쌓인 뒤, 승인된 변경으로만.

---

## 6. 인증·승인 재사용 명세

### 6.1 경계표

| 주체 | 할 수 있는 것 | 할 수 없는 것 | 판정자 |
| --- | --- | --- | --- |
| 대표님(화면) | 읽기, 지시·승인 문구 작성, 동기화 요청 | 실행, 규칙 변경, 저장소 쓰기 | Firebase 규칙 |
| 실행 회차 | 방 읽기·쓰기(서비스 계정), 셸·브라우저·GitHub, 파일 | 대표님 승인 없이 제3자 발신·결제·삭제 | 대표님 + 자율성 설정 |
| Office 모듈 | 상태기계·증거·승인 기록 | 외부 실행, 인증 | 콜백으로 주입된 권한 |
| 3D/뷰 | 읽기·그리기 | 쓰기·실행 | 없음(읽기 전용) |

### 6.2 승인 토큰 설계 (재사용 범위 안에서)

`approvals.mjs`는 `authorizeDecision`이 `{allowed:true, actorId:"owner"}`를 돌려줄 때만 결정을 적용한다. 서버측 세션이 없으므로, "대표님 승인"의 실체를 **방 메시지**로 고정한다.

1. 실행 회차가 승인 요청 메시지를 남긴다: `officeKind:"approval_request"`, 본문에 ①업무 요약 ②영향(무엇이 바뀌는가) ③되돌릴 수 있는지 ④추가 비용 **0원** ⑤승인 문구(`@곰뎅 승인 <업무 id 앞 8자>`). `status:"pending"`.
2. 대표님이 같은 방에 승인 문구를 남긴다(`senderId:"boss"`).
3. 실행 회차가 그 메시지를 읽어 `approvals.decide`를 호출하고, `authorizeDecision`은 다음을 **모두** 만족할 때만 `owner`를 돌려준다.
   - 발신이 `boss`, 요청 이후 시각, 본문이 승인 문구와 일치
   - 해당 승인 요청 1건에 1회만 사용(사용한 메시지 id 기록)
4. 결정 결과와 사용한 메시지 id를 결과 답장에 남긴다(`approvalMessageId`).

**한계(정직하게)**: `senderId`는 위조 가능한 라벨이다. 허용 계정 3개 중 누구나 `boss`로 쓸 수 있고, 서비스 계정은 규칙을 우회한다. 따라서 방의 승인 메시지는 **감사 기록**으로는 충분하지만, "되돌릴 수 없는 실행"의 유일한 근거로 삼지 않는다. 그런 실행은 **앱 대화에서 대표님 확인**을 거치고, 방 기록은 그 확인의 사본으로 둔다(자율성 설정과 같은 선).

### 6.3 승인 카테고리 게이트

| 카테고리 | 예 | 게이트 |
| --- | --- | --- |
| `task_completion` | 업무 종료 | 증거 필수 + 승인 |
| `external_communication` | 블로그 댓글·게시·메일·메시지 | 승인 + 앱 대화 확인 |
| `production_deployment` | 공개 사이트·main 병합 | 승인 + 앱 대화 확인 |
| `data_deletion` | 글·댓글·파일·방 메시지 삭제 | 승인 + 앱 대화 확인 |
| `security_change` | 규칙·계정·권한 변경 | 승인 + 앱 대화 확인 |
| `other` | 그 외 | 승인 |

추가 비용은 모듈이 **0원 외 거부**한다(`ADDITIONAL_COST_PROHIBITED`). 새 유료 요소가 필요해지면 그 업무는 이 구조로 진행할 수 없다.

### 6.4 무효화·철회

- 승인 요청 후 업무가 바뀌면(`updatedAt`·증거 목록 변화) 기존 승인은 `invalidated` — 결정 시 `TASK_CHANGED_AFTER_REQUEST`로 거부된다(테스트 FINAL-04).
- 승인 후 실행 전에 대표님이 취소하면 업무 `cancelled`, 승인은 소모 처리(재사용 금지).
- 권한 위임(인수인계)은 받는 직원이 수락해야 성립하고, 수락 시점 스냅샷이 다르면 `invalidated`.

---

## 7. 구현 순서 (승인 후, 전부 0원)

| 단계 | 내용 | 바뀌는 파일 | 위험 | 끝나는 조건 |
| --- | --- | --- | --- | --- |
| **P0** (코드 0) | 운영 규약만 적용: 디스패치는 `status:"pending"` + `officeKind`/`officeTaskId`/`executionMode` 필드, 결과는 `replyTo`+`evidence[]`+`resultStatus`, 완료는 승인 메시지 | 없음(이 문서) | 낮음 | 방에 P0 형식 메시지가 쌓이고, 사람이 읽어 흐름이 성립 |
| **P1** | 결과 수신 트리거: 감시 조건에 "내가 보낸 디스패치의 결과 답장" 추가(발신자 확장은 업무 발신자로 한정) | `scheduled-actions/…/check.sh`, `action.md` | 중간: 잘못 넓히면 남의 대화를 지시로 오인 | 결과 답장이 도착하면 발신자 회차가 열림 |
| **P2** | 재생 어댑터: 방 메시지 ↔ Office 스토어(업무·승인·활동로그) 변환. `executionMode`/`verification` 계산. 순수 함수, 네트워크·DOM 없음 | 신규 `modules/office/execution-adapter.mjs` + 테스트, `village-view` 필드 추가 | 중간: 매핑 오류가 곧 가짜 상태 | 기존 18개 + 신규 테스트 PASS, 뷰에 4개 필드만 추가 |
| **P3** | 영속 큐와 화면 배선: 별도 노드 `/officeQueue`(규칙 콘솔 반영), 화면은 증분 읽기로 전환 | `docs/rtdb-rules.json`(사본), `index.html`, `village.html`(포로리 승인 필요) | 높음: 규칙·비용·프라이버시 | 콘솔 반영 후 비로그인 401 확인, 다운로드 사용량 측정 |

P3의 규칙 초안(콘솔에만 넣고, 파일에는 자리표시자 유지):

```json
"officeQueue": {
  ".read": "<messages와 동일한 허용 3계정 조건>",
  ".write": "<messages와 동일한 허용 3계정 조건>",
  ".indexOn": ["updatedAt"]
}
```

- `/officeData` 아래에는 절대 두지 않는다(통째 PUT으로 지워진다).
- 큐 노드에는 **업무 제목·본문을 넣지 않는다**. id·상태·증거 참조·시각만 두고, 본문은 방·파일에 둔다(공개 저장소 유출면 축소).

---

## 8. 미확인·위험 (정직하게)

| # | 모름/위험 | 왜 모르는가 | 확인 방법 | 영향 |
| --- | --- | --- | --- | --- |
| U1 | 꼬미·포로리·뭉치 계정 워크스페이스의 감시 주기·필터 | 각자 다른 워크스페이스라 이쪽에서 볼 수 없음 | 각 피클에 한 줄 확인 요청 | 피클 간 전달 지연·누락 판정 |
| U2 | `syncRequests`를 실제로 처리하는 워커(`sync_worker.py`)의 위치·동작 | 문서에만 있고 이 워크스페이스에 파일이 없음. 12-01 10:03 성공 기록은 있음 | 담당 워크스페이스 확인 | 동기화 경로를 업무 실행에 재사용할 수 있는지 |
| U3 | Firebase 실제 사용량(다운로드·저장)·요금제 | 콘솔 접근 필요 | 콘솔 Usage 탭 | 0원 유지 가능성(4.7) |
| U4 | `village.html`의 3D 건물 ID 실제 값 | `buildingMappingStatus:"pending"` | 포로리와 ID 대조 | 위치 표시 정확성 |
| U5 | 메시지 편집·삭제가 지난 지시에 미치는 영향 | 감시가 `editedAt`/`retryCount` 재개를 구현하지 않음 | 동작 시험 | 수정 지시 누락 |
| U6 | 실행 회차의 서비스 계정 키 유효기간·회전 | 키 관리 정책 미정 | 대표님 결정 | 감시 중단 위험 |
| U7 | 뭉치를 업무 배정 대상으로 쓰는 것 | 계약 `staffIds`에 없음(4명) | 계약 개정 승인 | 백업 인계 자동화 불가 |
| U8 | 화면 폴링 비용을 줄이는 변경(증분·ETag)의 실제 효과 | 미구현·미측정 | P3에서 측정 | 무료 한도 |
| U9 | 승인 메시지 위조 가능성 | `senderId`가 인증이 아님 | 설계상 한계(6.2) | 되돌릴 수 없는 실행의 근거 약화 |

---

## 9. 검증

```
# 18개 테스트
for f in tests/contracts/*.mjs tests/office/*.mjs; do node "$f" || echo "FAIL $f"; done
# 35개 .mjs 문법
for f in $(find modules contracts tests scripts -name '*.mjs'); do node --check "$f"; done
```

- 결과: **18/18 PASS**, `node --check` **35/35 통과**(이 문서 추가 후 재실행).
- 이번 변경은 문서 1개 추가뿐이며 `main`(`6e9bf5e`)은 그대로다.

---

## 부록 A. 근거 파일

| 근거 | 위치 |
| --- | --- |
| 5분 감시·답장·상태 규약 | `scheduled-actions/💬-실시간-지시-감시/action.md`, `check.sh`, `rtdb.py`, `state/watch.json`, `meta.json` |
| 방 계약·상태표·첨부·삭제 | `docs/chat-room.md` |
| 규칙 원본(자리표시자) | `docs/rtdb-rules.json` |
| 화면 인증·폴링·좌석·동기화·삭제 | `index.html` 2550~, 4933~, 5036~5060, 5212, 5345, 5888, 6107~ |
| 3D 마을(뷰모델 미연결) | `village.html` 558~, 2203 |
| Office 모듈 계약 | `modules/office/{tasks,approvals,handoff,notifications,activity-log,briefing,village-bridge,village-view,data-bridge,integration,office-system}.mjs` |
| 계약 V1.0 | `contracts/shared-contract.mjs`, `shared-schema.json`, `contracts/README.md` |
| 통합 문서(선행) | `docs/office-integration.md` |
| 데이터 원본·PUT 덮어쓰기 | `repos/pickle-ops/office-data/{README.md,scripts/push_rtdb.py}` |
| 꼬미 담당 스키마 | `docs/data-guide.md`, `docs/sns-dashboard.md` |
| 실행/연출 기존 규칙 | `README.md` 100~140, 169~183 / `docs/data-guide.md` 118 |

## 부록 B. 실측 기록 (2026-12-01 20:3x KST)

| 항목 | 값 |
| --- | --- |
| `/messages.json` | 3,859,563B · 286건 · 첨부 13건 · 최대 1,992,440B |
| `/messages.json?shallow=true` | 8,009B |
| `/officeData.json` | 59,533B · `schema: 1` |
| 상태 분포 | sent 151 · answered 106 · done 27 · pending 1 · working 1 |
| 피클 간 디스패치 1건(20:29) | `replyTo` 답장 0건(약 15분 경과 시점) |
| 감시 회차 | ack 14~22초, 수정 회차 4분 6초 |
| room 크기 증가 요인 | 첨부 1건이 전체의 약 52% |
