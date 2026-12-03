# P0 업무 전달 — 소유자 UID·발신 오류 근본 원인과 해결안

- 작성: 포로리 · 2026-12-03 22:34 KST
- 기준: `xsangraalx/pickle-office` `main` **`5f35cb5`**(공식 배포), `feature/village-final-integration` **`7f6ee19`**
- 지시: `#chat` `-P7w4Z1B3yHMZeNO3zYK`(22:27 KST) P0
- 이 문서는 분석·제안만 담습니다. **RTDB 규칙 변경·`main` 배포·코드 적용은 하지 않았습니다.**

## 1. 결론

공식 `village.html`에서 소유자가 로그인해도 발신이 막히는 이유는 **소유자 UID가 서버에 없다는 문제가 아니라, 배포본의 `OWNER_SCOPE.uid`가 `null`(자리표시자)이기 때문**입니다.

1. 배포 커밋 `5f35cb5`는 통합본을 그대로 승격하면서 커밋 메시지에 `OWNER_UID 자리표시자(fail-closed)`라고 적었습니다.
2. 라이브 `https://xsangraalx.github.io/pickle-office/integration/access-control/config.mjs` 52·63행이 실제로 `uid: null`입니다(HTTP 200, 5,895B 실측).
3. 그 결과 `ownerScope.configured === false` → `canAccess('mandalart').allowed === false` → `readPrincipal().isOwner === false` → `ownerMode = 'owner_unconfigured'`.
4. 발신 UI는 `ownerMode === 'owner_verified'`만 허용하므로 버튼이 비활성되고 `이 계정은 대표님 이름으로 보낼 수 없습니다(소유자 전용).` / `실시간 업무 지시 · 발신 권한 없음`이 표시됩니다.

즉 **클라이언트 게이트 한 곳에서만 막히고 있고, 서버 규칙은 이 발신을 막지 않습니다**(§3). 같은 뿌리에서 `/private` 개인 영역도 함께 닫혀 있습니다(§4).

## 2. 코드 경로 (정확한 지점)

| 단계 | 파일·심볼 | 동작 |
| --- | --- | --- |
| ① 설정 | `integration/access-control/config.mjs` `OWNER_SCOPE = { uid: null }` | 저장소에는 UID를 두지 않고, 배포 산출물 생성 시 `prepare-pages-preview.sh`가 `OWNER_UID` 환경변수로 채우는 설계 |
| ② 주입 | `js/village-access-boot.js` `owner: config.OWNER_SCOPE \|\| config.OWNER_SCOPE_PLACEHOLDER` | 부트가 설정을 그대로 접근제어에 전달 |
| ③ 판정 | `integration/access-control/policy.mjs` `canAccessArea()` | `!ownerScope.configured` → `{allowed:false}` (fail-closed) |
| ④ 요약 | `js/village-final.src.js` `readPrincipal()` (300~334행) | `isOwner = signedIn && allowed && ownerConfigured && ownerVerified`, `ownerMode` 4상태 |
| ⑤ 차단 | `js/village-final.src.js` 1018·1024·1029행 | `ownerMode !== 'owner_verified'` → 안내문·`발신 권한 없음`·`send.disabled = true` |
| ⑥ 거부 | `js/village-final.src.js` `resolveSender()` (366행 부근) | 세션은 있으나 소유자가 아니면 `SENDER_NOT_IDENTIFIED` 반환 |
| ⑦ 개인영역 | `js/village-final.src.js` `loadPrivateData()` 1748행 | 같은 조건으로 `/private` 요청 자체를 보내지 않음 |

## 3. 서버(라이브 RTDB) 규칙 실측

`GET /.settings/rules.json` (서비스 계정, 2026-12-03 22:4x KST, 200) 중 발신 관련 부분:

```
messages: {
  ".read": "... email_verified === true && (email ∈ {xsangraalx@gmail.com, poniq2027@gmail.com, pisdark@gmail.com})",
  ".write": false,
  "$msgId": {
    ".write": "…허용 계정 && (
        (!data.exists() && newData.senderId === 'boss' && newData.sender === '대표님' && newData.authorUid === auth.uid)
        || (수정: data.authorUid === auth.uid && 상태 전이 조건) )"
  }
}
```

- **소유자 UID를 요구하는 조건이 없습니다.** 허용 계정 3개 중 누구든 `senderId:'boss'`, `sender:'대표님'`, `authorUid:본인`이면 새 지시를 쓸 수 있습니다.
- 따라서 발신 실패는 서버 거부가 아니라 **⑤의 클라이언트 사전 차단**입니다. (`SENDER_NOT_IDENTIFIED`는 네트워크 요청 전에 발생)

## 4. 별개 병목 — `/private`

라이브 규칙의 `/private`는 **전면 차단**입니다.

```
"private": { ".read": false, ".write": false,
  "mandalart": {".read": false, ".write": false},
  "metrics":  {".read": false, ".write": false},
  "meta":     {".read": false, ".write": false} }
```

- 소유자로 로그인해도 만다라트·수익·투자·Life House는 401입니다. (데이터는 적재됨, 화면은 '미연동')
- 이전에 서비스 계정으로 `PUT /.settings/rules.json`이 401이었던 것과 별개로, **지금 규칙 파일 읽기는 가능**하므로 콘솔에서 바꿀 내용은 확정되어 있습니다. 규칙 저장은 소유자 콘솔 작업 1회가 필요합니다.

## 5. 먼저 사실 확인 — 소유자 UID는 이미 공개 저장소에 있다

`main`의 배포 산출물 `preview-rc1/integration/access-control/config.mjs` **62행**에 소유자 UID가 그대로 들어 있고, 라이브 주소에서도 읽힙니다.

- 도입: `efa54f8`(preview-rc1 갱신, 공식 승격 `5f35cb5`보다 앞섬) — `git log -S` 실측
- 현재 노출 위치(공개 `main`): `preview-rc1/integration/access-control/config.mjs` 1곳
- 개발 브랜치: `docs/private-minimum-rules-approval-2026-12-03.md` 1곳
- 라이브: `https://xsangraalx.github.io/pickle-office/preview-rc1/integration/access-control/config.mjs` 62행 (HTTP 200)
- 이메일 원문은 `main` 어디에도 없습니다(`gmail.com` 검색 0건).

의미
- UID는 자격증명이 아니며(로그인 토큰·비밀번호가 아님) 노출만으로 접근 권한이 생기지 않습니다. 실제 접근은 RTDB 규칙이 결정합니다.
- 다만 "저장소에 UID·이메일 원문을 두지 않는다"는 기존 정책은 **이미 지켜지지 않고 있습니다.** 문서·주석이 `uid: null`을 전제로 쓰여 있어 혼동이 생깁니다.
- 그래서 선택지는 "UID를 넣느냐"가 아니라 **"어디서 소유자를 판정하느냐"** 입니다.

## 5. 해결안 — 공개 저장소에 UID를 넣지 않는 방법

### B안 (최종 권장) — 로그인 후 런타임 서버 검증

저장소에 UID를 두지 않고, **서버가 소유자만 허용하는 노드를 한 번 읽어 보는 것**으로 소유자를 판정합니다.

1. 규칙에 검증 노드 추가(예: `ownerVerify` 또는 `private/ownerCheck`):
   ```
   "ownerVerify": { ".read": "auth != null && auth.uid === '<OWNER_UID>'" }
   ```
   `<OWNER_UID>`는 Firebase 콘솔에만 입력하고 저장소·문서에는 남기지 않습니다.
2. 클라이언트는 로그인 직후 `GET /ownerVerify.json?auth=<ID token>` 1회.
   - 200 → `owner_verified` (UID 없이 서버가 증명)
   - 401 → `not_owner` (fail-closed 유지)
3. 이 판정 결과를 `readPrincipal()`의 `ownerVerified` 입력으로 넣으면 ⑤·⑥·⑦이 한 번에 정상화됩니다. `OWNER_SCOPE.uid`는 영구히 `null`로 남겨도 됩니다(공개 저장소 정책 유지).
4. `/private`도 같은 규칙으로 소유자만 열리므로 만다라트·수익 화면이 함께 살아납니다.

- 승인 필요: **Firebase 규칙 1회 저장(사용자 콘솔)**. 코드 변경은 개발 브랜치.
- B안의 실익: 저장소에 UID를 두지 않는 것 + 소유자 판정을 서버가 증명하는 것. C안과 달리 "UID를 지워도 동작"합니다.
- 장점: UID가 공개되지 않고, 판정 근거가 서버에 있습니다(클라이언트 변조로는 열 수 없음).
- 사전 확인: 콘솔 규칙 편집기의 **시뮬레이터**로 `auth.uid = 소유자` 200 / 다른 계정 401을 저장 전에 확인할 수 있습니다.
- 주의: `private` 상위가 `.read:false`인 상태에서 하위 노드에 `.read`를 주는 방식은 규칙 상속 검증이 필요합니다. 확실한 형태는 **최상위 별도 노드(`ownerVerify`)** 입니다.

### A안 (즉시 완화) — 클라이언트 게이트를 서버 정책에 맞춤

`ownerMode` 판정 없이 "허용 계정으로 로그인 + 세션 있음"이면 대표 발신을 허용하고, 개인 영역(`/private`)만 소유자 전용으로 남깁니다.

- 코드: `js/village-final.src.js` 1018·1024·1029행의 `ownerMode !== 'owner_verified'` 조건을 `!principal.authenticated`로 바꾸는 수준(1~3행).
- 근거: §3에서 **서버는 이미 허용 계정 3개에 대표 명의 발신을 허용**하고 있습니다. UI를 서버 현실에 맞추는 것이며, 권한을 새로 여는 것이 아닙니다.
- 위험: 허용 계정(3개)이 대표 명의로 보낼 수 있게 됩니다. 이는 **지금도 서버상 가능한 일**이지만, UI가 막아 주던 것을 없애므로 정책 결정이 필요합니다.
- 진짜 "대표만"을 원하면 규칙에 `authorUid` 화이트리스트(소유자 UID)를 넣는 변경이 별도로 필요합니다.

### C안 (즉시 효과, 이미 쓰는 방식) — 공식 산출물도 `OWNER_UID` 주입본으로 승격

`prepare-pages-preview.sh`는 `OWNER_UID` 환경변수가 있으면 `config.mjs`의 `uid`만 채웁니다(48~64행). preview-rc1은 이미 그렇게 만들어졌고, **그래서 코드 판정상 preview-rc1은 소유자 모드가 되고 공식 `village.html`만 `owner_unconfigured`가 됩니다**(실로그인 검증은 미실시).

- 장점: 규칙 변경 0회, 코드 변경 0회, 지금 바로 발신 복구(코드 판정상 — 실제 로그인 검증은 미실시). 이미 공개된 UID이므로 새 노출이 아닙니다.
- 한계: `/private` 데이터는 여전히 401(규칙 문제, §4). 클라이언트 판정은 변조 가능하므로 "소유자만" 보장은 규칙이 해야 합니다.
- 정리: 정책을 유지하려면 preview-rc1의 주입본을 저장소에서 빼거나, 주입본을 배포 전용 경로로 분리해야 합니다.

## 6. 직원 실행 경로 실측 (22:27 지시 기준)

| 담당 | 수신 경로 | 실측 증거 | 판정 |
| --- | --- | --- | --- |
| 꼬미 | 자체 `/messages` 폴링(그쪽 예약 실행) | `-P7w4ywVgB2HI2WmZh6O` 22:28:50 — 지시 1분 50초 뒤 접수 회신 | 자동 수신 작동 |
| 곰뎅 | 자체 `/messages` 폴링 | `-P7w5BZmEz4M8l1jc0qv`(22:29:46)·`-P7w5Bibcb0wMGUQVV8W`(22:29:47, `replyTo`=지시 원문) — 네이버 루틴 즉시 일시중지·중복 대기 | 자동 수신 작동 |
| 뭉치 | `#chat` 폴링 + GitHub | pickle-ops #5 댓글 22:29:24 — "접수 완료·실행 중" (지시 2분 24초 뒤) | 자동 수신 작동 |
| 채티 | ChatGPT Dot 예약(1시간 간격) GitHub 조회, 내부 Codex 위임 | `chatty-run:` 댓글(03:13·13:13 등) | 자동 수신(최대 1시간 지연) |
| 버핏 | 수동 Genspark 호출만, GitHub 이벤트 트리거 없음 | #6 최신 댓글 18:52 이후 접수 없음 | 자동 불가 → 포로리 대행/재배정 필요 |
| 포로리 | `💬 pickle-office #chat 5분 감시` + 앱 채팅 | 22:14 회차 `-P7w1XuO8neD-G3hAz9y` 처리, 현재 `check.sh` exit 1(신규 없음) | 작동 |
| 포로리(GitHub 전용) | `🔔 pickle-ops 이슈 업무 수신` | `draft`(meta에 registered_at 없음, check_test failed). 수동 실행 시 exit 0·#3 10:28 항목 1건 검출 | **미등록 — 등록만 하면 동작** |

## 7. "기존 대화 0"·"01.01 09:00" — 꼬미 독립 실측으로 확정 (2026-12-03 22:36)

꼬미가 같은 결함을 독립 확인했습니다([#3 댓글 `7380073740`](https://github.com/xsangraalx/pickle-ops/issues/3#issuecomment-7380073740)). 제 추정(401)은 틀렸고, 아래가 실제 원인입니다.

- **기존 대화 0**: `/messages.json`을 **전체(4,642,499B·543건) 5초마다 GET**(`village-final.src.js` 455·81행). 모바일에서 이 요청이 실패하거나 늦으면 0건으로 렌더됩니다. 수정: `?orderBy="createdAt"&limitToLast=200`.
- **01.01 09:00**: `Number(null) === 0` 통과로 epoch(1970-01-01 09:00 KST) 표시(`:915`). heartbeat 공급 코드는 `main`에 0건.
- **빈 pending 1건**: `-P7thMffVkmr3IzJM3RK`(11:22, 대표님) = 본문·대상 없이 사진만 → `pending` 고정.

## 8. 남은 미확인

- 소유자 ID 토큰으로 실제 발신이 성공하는지 — 로그인 세션이 필요해 미실시. 서버 규칙상 성공 조건은 충족합니다.
- preview-rc1(UID 주입본)에서 소유자 모드가 실제로 `owner_verified`가 되는지 — 코드 판정상 그렇지만 실로그인 검증은 미실시.
