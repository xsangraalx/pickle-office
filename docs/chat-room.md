# 실시간 지시 방 (Firebase Realtime Database)

`index.html` 상단 탭 **`💬 실시간 지시`** 의 저장소 계약입니다. 화면 코드는 `index.html` 맨 아래
`실시간 지시 — Firebase Realtime Database 채팅방` 스크립트 한 덩어리이고, 외부 SDK·API 키를 쓰지 않습니다.

```
DB      https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app
경로     /messages/{pushKey}          본문·발신자·시각·상태 (비공개)
        /meta/lastMessageAt          마지막 발신 시각만 (공개 — 감시용)
방식     REST — GET /messages.json · POST /messages.json · PATCH /messages/{key}.json · DELETE /messages/{key}.json
        모든 요청에 ?auth=<Firebase ID token>
갱신     5초 폴링(#chat 화면) · 20초 폴링(#board 화면) · 탭이 숨으면 중단, 돌아오면 즉시 한 번 더 읽기
```

**Google 로그인 잠금** — Firebase Auth(Google)로 로그인한 계정 중 허용 목록에 있는
이메일만 읽고 쓸 수 있습니다. 규칙 원본은 `docs/rtdb-rules.json` 이고, 규칙의 `auth.token.email` 목록과
`index.html` 의 `ALLOWED_EMAIL_SHA256`(같은 계정의 SHA-256 앞 32자)을 같이 고쳐야 합니다.
공개 저장소라 두 파일 모두 **이메일 원문을 적지 않습니다**(2026-11-29 정리). 실제 차단은 Realtime Database 규칙이 합니다.

- 로그인 전: `🔒 지정된 계정만 볼 수 있는 방입니다` + `Google 계정으로 로그인` 버튼만 보입니다(로그·입력창 숨김).
- 다른 계정으로 로그인: 자동 로그아웃 + `... 계정은 이 방에 접근할 수 없습니다` 안내.
- 같은 이유로 보안 점검은 비로그인 접근으로 확인합니다: `curl <DB>/messages.json` → 401, `<DB>/.json` → 401, `<DB>/meta/lastMessageAt.json` → 200(null). (2026-11-29 확인)
- 토큰은 요청마다 `getIdToken()` 으로 받아 `?auth=` 로 붙입니다(만료 시 SDK가 자동 갱신).
- `firebaseConfig` 는 공개 식별자라 저장소에 두어도 되고, **비밀 키(서비스 계정·DB 시크릿)는 절대 넣지 않습니다.**

`/meta` 는 시각만 담는 **공개 노드**입니다(본문·발신자 없음). 스크립트 감시가 자격 증명 없이도 "새 메시지가
있나"만 볼 수 있게 하려고 두었습니다.

## 화자와 멘션

| `senderId` | 화면 이름 | 이모지 |
| --- | --- | --- |
| `boss` | 대표님 | 👑 |
| `gomdeng` | 곰뎅 | 🐻 |
| `kkoomi` | 꼬미 | 🐶 |
| `porori` | 포로리 | 🐿️ |
| `mungchi` | 뭉치 | 🐰 |
| `chati` | 채티 | 🤖 |
| (모르는 값) | 손님 | 💬 |

멘션 목록은 `["@곰뎅", "@꼬미", "@포로리", "@뭉치", "@채티", "@전체"]` 입니다.

## 메시지 한 건

```json
{
  "sender": "대표님",
  "senderId": "boss",
  "target": "@곰뎅",
  "mentions": ["@곰뎅"],
  "text": "@곰뎅 오늘 마감 두 건 상태만 알려줘",
  "createdAt": 1795912280142,
  "createdAtISO": "2026-11-29T00:31:20Z",
  "status": "pending",
  "replyTo": "-P7ZhebSXcsiuVjMEmfQ",
  "room": "pickle-office",
  "v": 1
}
```

| 필드 | 설명 |
| --- | --- |
| `sender` | 화면에 보이는 이름 (`대표님` · `곰뎅` · `꼬미` · `포로리` · `뭉치` · `채티`) |
| `senderId` | `boss` · `gomdeng` · `kkoomi` · `porori` · `mungchi` · `chati` — 모르는 값이면 `💬 손님`으로 그립니다 |
| `target` | 첫 번째 지목 멘션. 없으면 `@전체`, 멘션이 없으면 빈 문자열 |
| `mentions` | 본문에서 찾은 `@곰뎅` `@꼬미` `@포로리` `@뭉치` `@채티` `@전체` |
| `text` | 본문. 화면은 줄바꿈을 그대로 보여 줍니다(입력창 최대 5000자 · 글자수 표시 `0 / 5,000`). RTDB 규칙에는 길이 제한이 없습니다 |
| `createdAt` | epoch ms — 정렬·감시 커서 기준. 표시는 항상 `Asia/Seoul` |
| `editedAt` | (선택) 마지막 수정 시각(epoch ms). `editedAtISO` 도 같이 적습니다. 화면은 시각 옆에 `(수정됨)` 을 그립니다 |
| `status` | 아래 상태표 참고. `sent` 는 답장 메시지 표시용 |
| `errorReason` | (선택) 실패 원인 문자열. 있으면 말풍선 아래에 `오류 원인 · ...` 로 그립니다 |
| `retryCount` | (선택) 재시도 횟수. 화면에 `⇄ 재시도 N회` 로 표시 |
| `retriedAt` | (선택) 마지막 재시도 요청 시각(epoch ms) |
| `assignedTo` | (선택) 실제 처리 주체의 `senderId`. 화면은 보존만 하고 표시는 상태로 합니다 |
| `replyTo` | 답장일 때 원래 메시지의 push 키 |
| `attachments` | (선택) 파일·사진 배열. 아래 **첨부** 절 참고 |

## 첨부 (파일·사진) — 2026-11-29 22:5x 추가

`#chat` 입력창의 `📎` 버튼 · 채팅 영역으로 **드래그 앤 드롭** · 입력창에 **붙여넣기(캡처 이미지)** 세 가지로 첨부합니다.
전송하면 메시지 한 건 안에 아래 배열로 저장되고, 화면은 사진을 썸네일(클릭하면 라이트박스)로,
일반 파일을 이름·용량·내려받기 링크로 그립니다.

```json
"attachments": [
  { "name": "현황판.png", "type": "image/webp", "size": 184320, "kind": "image", "dataUrl": "data:image/webp;base64,..." },
  { "name": "11월 마감.pdf", "type": "application/pdf", "size": 92160, "kind": "file", "dataUrl": "data:application/pdf;base64,..." }
]
```

| 항목 | 값 |
| --- | --- |
| 저장 위치 | `/messages/{id}/attachments` — **기존 인증 잠금 그대로**(허용된 Google 계정만 읽기·쓰기, 비로그인 GET 401). Firebase Storage 는 쓰지 않습니다 |
| 공개 저장소·공개 호스팅 | 파일을 올리지 않습니다(저장소에는 첨부 코드만, 실제 파일은 RTDB 안) |
| 사진 처리 | 전송 전 브라우저 Canvas 로 **긴 변 최대 1280px · WebP 품질 0.82**(미지원 시 JPEG)로 축소·압축. 목표 640KB, 필요하면 1024/800px·품질 0.7/0.6 으로 낮춤 |
| 일반 파일 | PDF · TXT · CSV · MD · DOCX · XLSX 등 종류 제한 없음(내려받기 링크) |
| 용량·개수 제한 | **메시지 1건당 합계 1.5MB · 최대 3개**(화면에서 전송 전 검사, 넘으면 안내 문구) |
| 본문 없이 전송 | 가능 — 첨부만 있고 본문이 비어 있어도 전송됩니다(`text: ""`) |
| 읽기 비용 | `/messages.json` 한 번에 첨부까지 내려옵니다. 사진은 압축본이라 건당 수백 KB 수준입니다 |
| 감시 출력 | `💬 실시간 지시 감시` 의 `check.sh` 는 첨부의 `name`·`type`·`size` 만 요약하고 `dataUrl` 은 stdout에 남기지 않습니다 |

## 사진 답변 — 피클이 보낸 사진도 보이게 (2026-12-04)

대표님 지시 `-P80AQdEFnDmz_EDyyYm`(「피클 답변이 사진인 경우는 내가 볼 수가 없네」) 이후, 화면은 **사진이 오는 네 가지 길**을
모두 같은 계약으로 그립니다. 피클(서버·워커)은 base64 를 넣지 않고 **공개 주소**만 넣어도 됩니다.

| 오는 길 | 예 | 화면 |
| --- | --- | --- |
| 업로드(base64) | `attachments: [{ kind: "image", dataUrl: "data:image/webp;base64,..." }]` | 썸네일 · 누르면 크게 보기 |
| 공개 주소 | `attachments: [{ name: "현황판.png", url: "https://.../a.png" }]` (`src`·`href`·`link` 도 같음) | 썸네일 · 누르면 크게 보기 |
| 메시지 단위 필드 | `image` · `imageUrl` · `photo` · `photoUrl` · `img` · `imgUrl` / `images` · `photos` · `imageUrls` | 썸네일 · 누르면 크게 보기 |
| 본문 속 사진 | `![](https://.../a.png)` 마크다운, 또는 사진 주소만 있는 줄 | 본문에서 덜어내 말풍선 사진으로 |

- 주소는 **`http(s)` · `data:image`(png·jpeg·webp·gif·avif·bmp)** 만 받습니다. `svg`·`javascript:` 는 그리지 않습니다(XSS 방지).
- 사진 주소가 죽었으면 말풍선에서 사라지지 않고 `🖼 사진을 불러오지 못했습니다 · 새 창에서 열기` 링크로 남습니다.
- 일반 파일의 공개 주소(`kind: "file"`)는 이름·`새 창에서 열기`로 그립니다(`download` 는 같은 출처일 때만).
- `#chat`(index.html)과 `AI Village` 실시간 지시(village.html, `js/village-chat-thread.js`) 둘 다 같은 규칙입니다.
- 첨부를 base64 로 넣지 않아도 되므로, **RTDB 용량·다운로드 한도**를 크게 쓰지 않습니다(2026-12-04 P0 대응).

## 답장(인용) — 카톡처럼 원문을 달고 이어 말하기 (2026-12-04)

- **여는 방법** — 말풍선을 **길게 누르기**(터치 450ms, 마우스도 동일) 또는 **우클릭** → `↩ 답장` 메뉴. 모든 말풍선 메타의 `↩ 답장` 버튼도 같은 동작입니다.
- 입력창 위에 `○○에게 답장` + 원문 미리보기(사진이면 썸네일) + `✕` 취소 배너가 뜹니다.
- 전송하면 메시지 한 건에 **`replyTo`(원문 push 키)** 와 아래 화면용 스냅숏이 함께 저장됩니다.

```json
{
  "sender": "대표님", "senderId": "boss", "text": "@뭉치 확인했습니다",
  "replyTo": "-P80AQdEFnDmz_EDyyYm",
  "replyToSender": "뭉치",
  "replyToSenderId": "mungchi",
  "replyToExcerpt": "현황판 캡처 보냅니다",
  "replyToHasImage": true
}
```

| 필드 | 설명 |
| --- | --- |
| `replyTo` | 원문 메시지의 push 키. 화면은 이 키로 원문을 찾아 인용 박스를 그립니다 |
| `replyToSender` · `replyToSenderId` | (선택) 원문 작성자. 원문이 목록에 없거나 삭제됐을 때 인용 박스에 씁니다 |
| `replyToExcerpt` | (선택) 원문 요약(120자). 같은 이유의 예비값입니다 |
| `replyToHasImage` | (선택) 원문에 사진이 있었는지. 인용 박스에 `🖼` 표시 |

- 채팅 목록에서는 인용 박스가 말풍선 맨 위에 붙고, **누르면 원문으로 스크롤·강조**합니다. 필터·검색 때문에 원문이 가려져 있으면 전체 보기로 되돌립니다.
- 필드는 모두 **덧붙이는 선택 필드**입니다. `replyTo` 만 있는 예전 메시지도 그대로 그립니다(원문을 찾지 못하면 저장된 스냅숏, 그것도 없으면 `원문을 찾을 수 없습니다`).
- **감시와의 관계** — `💬 실시간 지시 감시` 는 `replyTo` 가 있어도 `@멘션`이 있으면 지시로 집어 갑니다(다른 피클의 답장만 제외). 그래서 대표님이 원문을 인용해 `@뭉치 …` 라고 답장해도 정상 처리됩니다. 화면도 그런 답장에는 진행 상태 칩을 붙입니다.
- 수정·삭제는 지금처럼 `replyTo` 없는 미처리 지시에만 붙습니다(답장은 실행 기록).

## 상태 계약 (실제 실행 결과 기준)

| `status` | 화면 칩 | 의미 |
| --- | --- | --- |
| `pending` | `· 전달 대기` | 저장만 됨. 아직 실행이 집어 가지 않음 |
| `received` (`seen`, `reading`) | `· 수신 완료` | 실행이 메시지를 읽어 감 |
| `working` (`running`) | `· 작업 중` | 지시를 수행 중 |
| `answered` (`done`) | `✓ 완료` | 실행 종료(답장까지 남김) |
| `error` (`failed`) | `⚠ 오류` | 실행 실패. `errorReason` 을 함께 적고 `[재시도]` 버튼을 보여 줌 |
| `sent` | (칩 없음) | 답장 메시지 |
| 그 밖·빈 값 | `· 전달 대기` | 기본값 |

- 상태 칩과 `[재시도]` 버튼은 **`mentions` 가 있고 `replyTo` 가 없으며 `status !== "sent"` 인 메시지**에 붙습니다.
  `senderId === "boss"` 로 제한하지 않는 이유: 화면의 `말하는 사람` 선택을 잘못 골라(예: `꼬미`, `포로리`)
  보내면 `senderId` 가 `boss` 가 아닌 값으로 저장되기 때문입니다(2026-11-29 실제 6건 조회에서 확인).
- 상태 칩이 붙은 메시지의 말풍선 정렬은 `senderId` 를 그대로 따릅니다(`boss` 만 오른쪽).

## 재시도

`status` 가 `error`/`failed` 인 지시 메시지의 메타 영역에 `[재시도]` 버튼이 붙습니다. 누르면:

```
PATCH /messages/{id}.json
{ "status": "pending", "retryCount": <기존+1>, "retriedAt": <Date.now()>, "errorReason": "" }
```

전송 뒤 `PATCH /meta.json` 으로 `lastMessageAt`·`lastSenderId: "boss"` 를 갱신하고(`markMeta(Date.now(), "boss")`)
곧바로 `GET /messages.json` 으로 다시 그립니다. `retryCount` 가 오르면 감시 스크립트가 같은 메시지를
새 지시로 다시 집어 갑니다(감시 쪽 커서는 `id + retryCount` 로 비교).

## 수정 · 삭제 — 2026-11-30 추가

아직 피클이 집어 가지 않은 지시는 보낸 뒤에도 화면에서 고치거나 지울 수 있습니다.

- **버튼이 붙는 메시지** — `replyTo` 가 없고 `status` 가 `sent` 가 아니면서 `working`/`answered` 이전인 것
  (`pending`·`received`·`error`·빈 값). 화면 메타에 작은 `수정` · `삭제` 버튼이 붙습니다.
- **버튼이 없는 메시지** — `working`(작업 중)·`answered`(완료) 는 이미 실행이 붙었으므로 수정·삭제 버튼을 숨깁니다.
  답장(`replyTo`·`status: "sent"`)은 실행 기록이라 수정·삭제하지 않습니다.
- 말하는 사람을 잘못 골라(`senderId` 가 `boss` 가 아닌) 보낸 지시도 똑같이 고칠 수 있습니다.

**수정** — 말풍선 안에 인라인 textarea(최대 5,000자·글자수 표시)와 `저장`/`취소` 가 열립니다.
`Esc` 는 취소, `Ctrl(⌘)+Enter` 는 저장입니다. 저장하면 고친 본문에서 `@대상` 을 다시 읽어:

```
PATCH /messages/{id}.json
{ "text": "<고친 본문>", "target": "@뭉치", "mentions": ["@뭉치"],
  "editedAt": <Date.now()>, "editedAtISO": "<ISO8601>" }
```

`status` 는 그대로 두므로, 아직 `pending` 이면 감시 스크립트가 수정된 본문으로 다시 집어 갑니다.

**삭제** — 확인창(`이 지시를 삭제할까요?`)에서 확인하면 `DELETE /messages/{id}.json` 으로 지웁니다.
삭제된 키는 `/messages.json` 에서 사라지고, 감시 스크립트는 없는 키를 그냥 건너뜁니다.

**대화 전체 삭제** — 2026-11-30 추가. `#chat` 상단 헤더의 `🗑 대화 전체 삭제` 버튼으로 방 전체를 비웁니다.

- 버튼은 로그인했고 대화가 1건 이상일 때만 보입니다(0건이면 `hidden`).
- **2단계 확인** — 1단계로 누르면 말풍선 위에 확인 패널이 열려 `현재 N건의 대화가 모두 삭제되며 되돌릴 수 없습니다.` 를 보여 주고,
  2단계 `모두 삭제` 를 눌러야 실제로 지웁니다. `취소` 또는 `Esc` 로 닫힙니다.
- 실행은 `DELETE /messages.json`(또는 같은 뜻의 `PUT null`) 한 번입니다. 규칙상 `/messages` 의 `.write` 가 허용 계정 3명에게 열려 있어
  노드 자체 삭제가 허용됩니다(`docs/rtdb-rules.json` 확인).
- 성공하면 목록·상태/기간 필터(`전체`·`전체 기간`)·검색어·수정 중이던 지시·미읽음 배지를 즉시 초기화하고
  `아직 메시지가 없습니다` 상태로 바뀝니다. 입력창에 아직 보내지 않은 글과 첨부는 지우지 않습니다.
- `/meta/lastMessageAt` 은 건드리지 않고, 감시 커서(`state/seen.json`)도 유지합니다 — 다음 메시지는 새 push 키라 정상적으로 다시 집힙니다.
- `/messages.json` 이 `null`(빈 방)이어도 감시 `check.sh` 는 오류 없이 `exit 1`(할 일 없음) 로 끝납니다(2026-11-30 테스트 확인).

감시 쪽 커서(`state/seen.json`)는 `키@ea<editedAt>@rc<retryCount>` 로 비교하므로, 한 번 넘긴 메시지라도
`editedAt` 이 바뀌면 새 지시로 다시 열립니다(예전 형식의 키만 있는 항목은 수정·재시도 전까지 그대로 건너뜀).

## 화면 규칙

- `senderId` 가 `boss` 인 메시지만 오른쪽(베이지) 말풍선, 나머지는 왼쪽(흰색).
- `#chat` 해시로 바로 열 수 있고, 다른 탭에 있을 때 새 메시지가 오면 탭에 숫자 배지가 붙습니다.
- **히스토리 탐색(2026-11-29)** — 대화가 쌓여도 스크롤을 길게 내리지 않도록:
  - 기본은 **최근 20건**만 그리고, 위 `↑ 이전 대화 더 보기 (+N건)` 으로 20건씩 더 불러옵니다(서버에서 읽어 두는 최대 300건).
  - 상태 칩 `전체` / `미답변·진행중`(전달 대기·수신·작업 중·오류) / `완료`(답변·sent 포함), 기간 칩 `오늘만` / `전체 기간`, `키워드 검색`(본문·발신자·지목).
  - 날짜 구분선(오늘 · 어제 · 11.27 (금))과 `↓ 최신 메시지` 버튼. 위로 올려 읽는 중에 새 메시지가 와도 화면 위치를 유지합니다.
- 다시 그리는 조건(`sig`)에 `id`, `status`, `errorReason`, `retryCount` 가 모두 들어가므로 상태·오류·재시도 변경은 폴링 간격(`#chat` 5초 · `#board` 20초) 안에 화면에 반영됩니다.
- 연결 상태 배지: `실시간 연결됨`(초록) · `연결 중`(노랑) · `연결 끊김 · 재시도`(빨강, 화면 간격에 맞춰 자동 재시도 — `#chat` 5초 · `#board` 20초).

## 감시 (`💬 실시간 지시 감시` 스케줄)

`/messages.json` 을 인증 자격으로 읽어 아래를 모두 만족하는 메시지를 모읍니다.

- `status` 가 `pending` (아직 아무도 집어 가지 않음)
- `replyTo` 가 없음 (답장이 아니라 지시)
- `mentions` 에 `@꼬미` 또는 `@전체` 가 포함

`senderId` 는 **보지 않습니다**. 화면의 `말하는 사람` 을 잘못 고르면 `senderId` 가 `kkoomi`·`porori` 로
저장되기 때문입니다(2026-11-29 실제 `15:43` 메시지가 `senderId: "kkoomi"`). `@곰뎅` 만 지목한 메시지는
건너뜁니다. 이미 넘겨준 메시지는 `state/seen.json`(심부름 실행 쪽은 `state/watch.json` 의 `id → {rc, at}`) 커서로 기억해
다시 열지 않고, 같은 `id` 라도 `editedAt`(화면의 `수정`)이나 `retryCount`(화면의 `[재시도]`)가 바뀌면 새 지시로 다시 엽니다. 넘겨준 뒤 15분이
지나도 아직 `pending` 이면 실행이 시작되지 않은 것으로 보고 한 번 더 넘깁니다(그때는 실행 쪽에서
현재 상태를 먼저 확인).

자격 증명은 워크스페이스 비공개 파일 `secrets/pickle-office-rtdb.json` 에 둡니다(저장소에 넣지 않음).

```json
{"type": "secret", "secret": "<Realtime Database 시크릿>"}
```

서비스 계정 JSON(`"type": "service_account"`)을 넣으면 RS256 JWT로 액세스 토큰을 만들어 씁니다.
자격 증명이 없으면 감시 체크는 조용히 아무것도 열지 않습니다(exit 1).

- 실행이 열리면 `received` → `working` 으로 바꾸고, 끝나면 `done`(또는 `answered`) 또는 `error` + `errorReason` 으로 적습니다.
- 방에는 `replyTo` 답장을 `status: "sent"` 로 남깁니다.
- 자세한 실행 지침은 `scheduled-actions/💬-실시간-지시-감시/action.md`.

## 동기화 요청 (`/syncRequests` · `/syncState`) — 2026-11-29 추가

현황판의 **영역별 동기화 버튼**(01~06)과 상단 **전체 동기화**는 페이지 새로고침이 아니라 실제 수집·병합 작업을
깨웁니다. 브라우저에는 GitHub 토큰도 서비스 계정 키도 없습니다. 로그인한 허용 계정이 요청만 남기고,
워커(`scheduled-actions/💬-실시간-지시-감시/sync_worker.py`, 5분 회차)가 실행합니다.

```
/syncRequests/{pushKey}
  section       "01".."06" | "all"
  label         화면 이름
  requestedBy   로그인 이메일
  requestedAt   epoch ms · requestedAtISO
  status        pending → running → success | error
  startedAt · startedAtISO · finishedAt · finishedAtISO · durationMs
  message       결과 한 줄(사용자가 읽는 문장)
  failedSections []           (all 일 때)
/syncState/{section}    마지막 실행 요약 — 화면의 "마지막 동기화 시각 · 성공/실패 · 사유"
```

- 규칙: `/syncRequests` · `/syncState`(그리고 `/messages` · `/officeData` · `/learningHub`) 모두 `auth != null && email_verified && 허용 이메일 3개`만 읽기·쓰기.
- 화면: 로그인 후 6초마다 두 노드를 읽어 버튼 상태(대기·실행 중·성공·실패+재시도)를 갱신하고,
  성공으로 바뀌면 `/officeData` 를 다시 받아 그립니다. 실행 중인 영역의 담당 캐릭터는 `동기화 실행 중` 으로 표시됩니다.
- 중복 방지: 같은 영역에 `pending`/`running` 요청이 있으면 화면이 새 요청을 만들지 않고, 워커도 20분 넘게
  `running` 인 요청은 끊긴 것으로 보고 `error` 로 정리합니다.
- 영역별 실행 경로(워커 `sync_worker.py`):

| 영역 | 실행 내용 | 상태 |
| --- | --- | --- |
| 01 대표 필수 확인 · 02 정기 루틴 | 파트 JSON 병합 → RTDB 업로드(재계산) | 실제 실행 |
| 03 체험단 | `pickle-ops/campaigns/latest.json` 최신 스캔 반영 → 병합·업로드. 「2026 블로그 운영 현황」 시트 H열(`보고`/`보고일`)에 날짜가 적힌 건은 등록 완료이므로 마감·승인 목록에서 뺀다(원문은 `pickle-ops/campaigns/deadlines-archive.json`) | 실제 실행 |
| 04 지수·방문자 | 네이버 공개 RSS·방문자수 재수집 → 병합·업로드 | 실제 실행 |
| 06 발행·원고 | `pickle-ops/data/content-inventory.json` 대조·반영 → 병합·업로드 | 실제 실행 |
| 05 키챌·레이더 | 네이버 **비로그인 공개 페이지**(`in.naver.com/{ID}/challenge`)에서 참여 키워드 전체 수와 최근 갱신 20개(＋추적 키워드)의 순위를 다시 읽어 레이더·키챌 항목 반영 → 병합·업로드. 로그인 조작·등록·클릭은 하지 않음 | 실제 실행 |

## 자동화 메인 직접 지시 (2026-12-21)

자동화 스튜디오 [자동화 메인]의 재시작·새 가이드 지시는 복사·붙여넣기 없이 마을 채팅
`/messages`에 직접 기록합니다. 대표 개입은 수정사항 입력과 미리보기 확인 1회뿐입니다.

- 잠금 키: 재시작은 `auto-{원고ID}-s{단계}` 결정적 키를 메시지 키로 써서 같은 원고·단계
  지시를 두 번 만들지 않습니다(조건부 PUT `If-Match` ETag, 경합 시 기존 지시 상태 반환).
  새 가이드는 `auto-guide-{시각}-{난수}` 키를 씁니다.
- 메시지 필드: 기존 계약(`sender: 대표님`, `senderId: boss`, `target`/`mentions`에 담당 AI,
  `status: pending`, `room: pickle-office`)에 `automation: {kind, workId, stage, channel,
  owner, lockKey, version: 1}`를 더합니다. 새 RTDB 노드를 만들지 않아 규칙 변경이 없습니다.
- 상태 표시: `pending`=수신 대기, `received`/`working`=착수함, `answered`/`done`=완료,
  `error`/`failed`=전달 실패(같은 잠금 키로 재시도하면 `retryCount`를 올려 다시 `pending`).
  화면은 카드에서 상태를 읽어 표시하고, 수신 대기 동안 10초 간격으로 확인합니다.
- 담당이 뮤즈(5단계)면 기존 `@뮤즈` 암호화 릴레이(`/meta/museMentions`)도 함께 보냅니다.
  릴레이가 실패하면 화면에 알리고 지시문 복사 예비 수단을 보여 줍니다.
- 전달 자체가 실패할 때만 [지시문 복사 (예비)] 버튼이 나타납니다. 셋톡 방은 열지 않습니다.
