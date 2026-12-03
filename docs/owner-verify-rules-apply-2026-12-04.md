# /ownerVerify 규칙 적용 · 롤백 안내 (2026-12-04)

> 지시: `#chat` `-P7wRgGKFqnFTK2lrK97` — "이 계정은 대표님 이름으로 보낼 수 없습니다(소유자 전용)" 해결 + 설정 메뉴 계정 기능
> 작업 브랜치: `fix/p0-chat-mobile-load` (main `d50ea27` 병합 후) · **Firebase 규칙은 이 작업에서 변경하지 않았습니다.** 아래는 콘솔에서 1회 적용할 조각과 되돌리는 방법입니다.

---

## 1. 원인 — 두 가지가 겹쳐 있었습니다

| # | 원인 | 근거 (실측) |
| --- | --- | --- |
| ① | 라이브 RTDB 규칙에 `/ownerVerify` 노드가 없음 → 소유자 계정도 `GET /ownerVerify.json` 이 **401** | 라이브 `config.mjs` 의 `OWNER_SCOPE = { uid: null }`(주입값 없음) + `docs/rtdb-rules.json`(2026-11-29 라이브 확인본) 에 `ownerVerify` 노드 없음 + 루트 `.read/.write = false` |
| ② | 배포본 `js/village-access-boot.js` 가 **`snapshot.uid`** 를 읽었는데, 부트가 넘기는 값(`access.status()`)에는 UID 가 `account.uid` 아래에만 있음 → 소유자 판정 함수가 **항상 조기 반환** | 2026-12-03 배포본은 `if (!snapshot.uid) { clearOwnerVerified(); return; }` — 규칙을 넣어도 판정이 실행되지 않았습니다 |

②는 코드로 고쳤습니다(`resolveSessionUid` — 두 모양 모두 처리). ①은 규칙을 넣어야 열립니다.

**증상 확인(2026-12-04 00:14 KST, 라이브 `village.html` 설정 패널)**

- 로그인: `허용 계정 · 확인됨 (해시 24c3e5d5…)`
- 발신자: `소유자 미설정 · 발신 불가`
- 안내문: `이 계정은 대표님 이름으로 보낼 수 없습니다(소유자 전용)`

---

## 2. 적용할 규칙 조각 (추가만)

`integration/access-control/rules/owner-verify.proposal.json` 의 `ownerVerify` 노드입니다.

```json
"ownerVerify": {
  ".read": "auth != null && auth.uid === '<OWNER_UID>'",
  ".write": false,
  "schema": {
    ".read": true
  }
}
```

### 어디에 넣나 (현재 라이브 규칙의 `meta` 다음)

```diff
     "meta": {
       ".read": true,
       ".write": "auth != null && auth.token.email_verified === true && (...)"
     },
+    "ownerVerify": {
+      ".read": "auth != null && auth.uid === '<OWNER_UID>'",
+      ".write": false,
+      "schema": {
+        ".read": true
+      }
+    },
     "learningHub": { ... },
```

- `schema` 는 **공개 표지**입니다(값 없음). 이 자식이 있어야 화면이 401 하나를 “소유자 아님”과 “규칙 미반영”으로 갈라 말할 수 있습니다.
- `.write: false` — 이 노드는 판정 근거일 뿐이고 브라우저가 쓰지 않습니다.

---

## 3. 적용 절차 (콘솔에서 1회)

1. **백업** — Firebase 콘솔 → Realtime Database → 규칙: 현재 JSON **전체를 복사해 따로 보관**(이 파일은 커밋하지 않습니다).
2. 규칙 편집기에서 최상위 `rules` 안, `meta` 노드 다음에 위 `ownerVerify` 노드를 **추가**합니다(다른 키는 그대로).
3. `<OWNER_UID>` 자리에 소유자 계정의 Firebase UID 를 입력합니다.
   - 콘솔 → Authentication → Users → 대표님 계정(`xsangraalx`) 행의 **UID** 열 복사.
   - **UID·이메일을 저장소·채팅·문서에 남기지 않습니다**(저장소에는 `<OWNER_UID>` 자리표시자만).
4. **Publish**.
5. 아래 4번 검증을 순서대로 확인합니다.

---

## 4. 검증 (적용 직후)

| # | 확인 | 기대 |
| --- | --- | --- |
| 1 | 비로그인 `GET /ownerVerify/schema.json` | **200** (`null` 이어도 200이면 규칙이 반영된 것) |
| 2 | 비로그인 `GET /ownerVerify.json` | **401** |
| 3 | 소유자 계정으로 `village.html` 로그인 → 지시창 **설정** | `소유자 인증됨` · 발신 버튼 활성 |
| 4 | 다른 허용 계정으로 로그인 | `소유자 아님(읽기 전용)` (규칙 미반영이면 `미확인`) |
| 5 | 소유자 계정으로 `@꼬미 테스트 지시` | 메시지 저장(200) · 대화에 표시 |

`GET` 확인은 브라우저 주소창(로그아웃 상태)이나 `curl` 로 합니다. 토큰을 URL 에 붙여 남기지 마세요.

---

## 5. 롤백

**A. 규칙만 되돌리기 (권장, 1분)**

1. 3-1 에서 보관한 JSON 전체를 규칙 편집기에 붙여 넣고 **Publish**.
2. 또는 `ownerVerify` 노드만 삭제하고 **Publish** — 그러면 소유자 판정은 다시 401(미확인)로 돌아가고, 화면은 fail-closed(대표님 이름 발신 불가) 상태가 됩니다.

**B. 코드 되돌리기**

```bash
git revert --no-edit <이 작업의 커밋 SHA>
git push origin fix/p0-chat-mobile-load
```

- 규칙(`ownerVerify`)이 남아 있어도 코드를 되돌리면 판정을 쓰지 않으므로 발신은 다시 잠깁니다(무해).

---

## 6. 이번에 건드리지 않은 것 · 남은 판단

- **`/messages` 규칙**: 라이브 규칙은 이미 허용 계정 3개에 읽기·쓰기를 허용합니다(2026-11-29 확인). 발신자 위조(`senderId:'boss'`)를 서버에서 막는 `messages` `.validate` 제안(`rules/messages-validate.proposal.json`)은 **아직 반영되지 않았습니다** — 소유자 판정은 지금도 화면 게이트가 맡습니다. 서버 차단까지 원하시면 별도 승인이 필요합니다(직원 회신 경로와 충돌하지 않는지 함께 확인해야 합니다).
- **다른 허용 계정의 발신**: 소유자 판정이 정상이 되어도 비소유자 허용 계정은 예전과 같이 화면에서 대표님 이름으로 보낼 수 없습니다(동작 변화 없음).
- **개인 영역(`/private`)**: `OWNER_SCOPE.uid` 주입은 하지 않았습니다(기존 fail-closed 유지). 이번 규칙은 소유자 '판정'만 엽니다.
