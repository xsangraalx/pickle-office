# 실시간 지시 방 (Firebase Realtime Database)

`index.html` 상단 탭 **`💬 실시간 지시`** 의 저장소 계약입니다. 화면 코드는 `index.html` 맨 아래
`실시간 지시 — Firebase Realtime Database 채팅방` 스크립트 한 덩어리이고, 외부 SDK·API 키를 쓰지 않습니다.

```
DB      https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app
경로     /messages/{pushKey}          본문·발신자·시각 (비공개)
        /meta/lastMessageAt          마지막 발신 시각만 (공개 — 감시용)
방식     REST — GET /messages.json · POST /messages.json · PATCH /messages/{key}.json
        모든 요청에 ?auth=<Firebase ID token>
갱신     4초 폴링(탭이 보일 때만) · 보내면 즉시 한 번 더 읽기
```

**Google 로그인 잠금** — Firebase Auth(Google)로 로그인한 계정 중 허용 목록에 있는
이메일만 읽고 쓸 수 있습니다. 규칙 원본은 `docs/rtdb-rules.json` 이고, 규칙의 `auth.token.email` 목록과
`index.html` 의 `ALLOWED_EMAIL_SHA256`(같은 계정의 SHA-256 앞 32자)을 같이 고쳐야 합니다.
공개 저장소라 두 파일 모두 **이메일 원문을 적지 않습니다**(2026-11-29 정리). 실제 차다는 Realtime Database 규칙이 합니다.

- 로그인 전: `🔒 지정된 계정만 볼 수 있는 방입니다` + `Google 계정으로 로그인` 버튼만 보입니다(로그·입력창 숨김).
- 다른 계정으로 로그인: 자동 로그아웃 + `... 계정은 이 방에 접근할 수 없습니다` 안내.
- 같은 이유로 보안 점검은 비로그인 접근으로 확인합니다: `curl <DB>/messages.json` → 401, `<DB>/.json` → 401, `<DB>/meta/lastMessageAt.json` → 200(null). (2026-11-29 확인)
- 토큰은 요청마다 `getIdToken()` 으로 받아 `?auth=` 로 붙입니다(만료 시 SDK가 자동 갱신).
- `firebaseConfig` 는 공개 식별자라 저장소에 두어도 되고, **비밀 키(서비스 계정·DB 시크릿)는 절대 넣지 않습니다.**

`/meta` 는 시각만 담는 **공개 노드**입니다(본문·발신자 없음). 스크립트 감시가 자격 증명 없이도 "새 메시지가
있나"만 볼 수 있게 하려고 두었습니다.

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
| `sender` | 화면에 보이는 이름 (`대표님` · `곰뎅` · `꼬미` · `포로리` · `채티`) |
| `senderId` | `boss` · `gomdeng` · `kkoomi` · `porori` · `chati` — 모르는 값이면 `👑 손님`으로 그립니다 |
| `target` | 첫 번째 지목 멘션. 없으면 `@전체`, 멘션이 없으면 빈 문자열 |
| `mentions` | 본문에서 찾은 `@곰뎅` `@꼬미` `@포로리` `@채티` `@전체` |
| `text` | 본문. 화면은 줄바꿈을 그대로 보여 줍니다(최대 2000자) |
| `createdAt` | epoch ms — 정렬·감시 커서 기준. 표시는 항상 `Asia/Seoul` |
| `status` | `pending`(전달 대기) → `answered`(확인). `sent` 는 답장 메시지 표시용 |
| `replyTo` | 답장일 때 원래 메시지의 push 키 |

## 화면 규칙

- `senderId` 가 `boss` 인 메시지만 오른쪽(베이지) 말풍선, 나머지는 왼쪽(흰색).
- 대표님 메시지에 멘션이 있으면 상태 칩이 붙습니다 — `· 전달 대기` / `· 읽음` / `✓ 확인`.
- 최근 80건만 그립니다. `#chat` 해시로 바로 열 수 있고, 다른 탭에 있을 때 새 메시지가 오면 탭에 숫자 배지가 붙습니다.
- 연결 상태 배지: `실시간 연결됨`(초록) · `연결 중`(노랑) · `연결 끊김 · 재시도`(빨강, 4초마다 자동 재시도).

## 감시 (`💬 실시간 지시 감시` 스케줄)

`/messages.json` 을 인증 자격으로 읽어 `state/watch.json` 의 `last_seen`(epoch ms) 이후 메시지 중
**`senderId` 가 `boss` 이고 `@곰뎅`·`@전체` 가 있거나 멘션이 아예 없는** 메시지를 모읍니다.
`@꼬미` 처럼 다른 사람만 지목한 메시지는 커서만 넘기고 실행을 열지 않습니다.

자격 증명은 워크스페이스 비공개 파일 `secrets/pickle-office-rtdb.json` 에 둡니다(저장소에 넣지 않음).

```json
{"type": "secret", "secret": "<Realtime Database 시크릿>"}
```

서비스 계정 JSON(`"type": "service_account"`)을 넣으면 RS256 JWT로 액세스 토큰을 만들어 씁니다.
자격 증명이 없으면 공개 `/meta/lastMessageAt` 만 보고 "새 메시지가 있다"까지만 알립니다(본문은 못 읽음).

- 실행이 열리면 방에 `replyTo` 답장을 남기고 원래 메시지를 `answered` 로 바꾼 뒤 `pending` 을 비웁니다.
- 답장을 이미 남겼는지 `replyTo` 로 먼저 확인합니다(중복 답장 금지).
- 자세한 실행 지침은 `scheduled-actions/💬-실시간-지시-감시/action.md`.
