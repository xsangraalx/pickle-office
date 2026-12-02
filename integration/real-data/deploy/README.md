# A5 — 운영 배포 준비 (배포하지 않음)

FINAL-G02-R1 · 2026-12-02 · 곰뎅 피클(@gomdeng3)

> **이 회차에 배포한 것: 0건.** Apps Script 배포 0, RTDB 규칙 변경 0, Firebase 콘솔 변경 0.
> 여기 있는 것은 **승인 직후 그대로 실행할 수 있는 절차·점검 스크립트·포로리 협의용 인터페이스**입니다.

관련 파일

| 구분 | 파일 | 상태 |
| --- | --- | --- |
| Apps Script 코드 | `integration/auth/appsscript/Code.gs` | 작성됨 · **미배포** |
| Apps Script 매니페스트 | `integration/auth/appsscript/appsscript.json` | 읽기 전용 스코프만 |
| `/private` 규칙 초안 | `integration/real-data/deploy/rtdb-private.rules.draft.json` | 초안 · **미적용** |
| 기존 규칙 제안(같은 내용) | `integration/auth/rules.proposal.json` (`private` 노드) | 제안 v3 |
| 사전 점검 | `integration/real-data/deploy/preflight.mjs` | 통과(19항목) |

```bash
node integration/real-data/deploy/preflight.mjs          # 점검만, 배포 안 함
node integration/real-data/deploy/preflight.mjs --json
```

---

## 1. 무엇을 배포하려는가

1. **Apps Script 웹앱** — `주식수익률` 탭을 읽기 전용으로 돌려주는 `doGet` 하나.
   - 실행 계정: 배포자 / 액세스: 익명 포함(토큰 검사는 코드가 함)
   - 스코프: `spreadsheets.readonly`, `script.external_request` (쓰기 스코프 없음)
   - 인증: `Authorization: Bearer <Firebase ID token>` → `oauth2.googleapis.com/tokeninfo` 로 검증
     → `aud` = 프로젝트 ID, `email_verified`, `exp` 확인 → `ALLOWED_EMAIL_SHA256`(앞 32자) 목록 대조
   - 값·토큰·시트 ID를 로그에 남기지 않음(`Logger.log` 없음 — preflight가 확인)
2. **RTDB `/private` 노드** — 만다라트·지표 스냅샷을 소유자 UID만 읽게 하고 브라우저 쓰기는 막음.
   - 전체 규칙 교체가 **아니라** `private` 노드 추가(기존 `messages`·`officeData`·`syncRequests`·`syncState`·`learningHub`·`meta` 무수정)

## 2. 승인 뒤 실행 순서

### 2-1. Apps Script
1. 소유자 계정으로 Apps Script 프로젝트 생성 → `Code.gs`·`appsscript.json` 붙여넣기
2. 프로젝트 설정 → 스크립트 속성(콘솔에서만, 저장소에 넣지 않음)
   - `SHEET_ID`, `SHEET_TAB`(기본 `주식수익률`), `FIREBASE_PROJECT_ID`, `ALLOWED_EMAIL_SHA256`
3. 배포 → 웹 앱 → 실행 계정 `나` / 액세스 `모든 사용자`
4. 검증
   - 토큰 없이 GET → `{"ok":false,"code":"TOKEN_MISSING"}`
   - 잘못된 토큰 → `TOKEN_INVALID`
   - 허용 목록에 없는 계정 토큰 → `EMAIL_NOT_ALLOWED`
   - 허용 계정 토큰 → `{"ok":true,"code":"OK",...}`

### 2-2. RTDB 규칙
1. 콘솔 → Realtime Database → 규칙에서 **현재 JSON 전체 복사·보관**(되돌리기용)
2. `rules` 객체 안에 초안의 `private` 노드만 추가
3. Authentication → Users 에서 본인 UID 확인 → `<OWNER_UID>` 교체
4. 검증
   - 비로그인 `GET /private/mandalart.json` → 401
   - 본인 계정 로그인 → 200 / 다른 계정 → 401
5. 문제 시 1)의 JSON으로 복원

### 2-3. 롤백
- Apps Script: 배포 관리 → 이전 버전으로 되돌리거나 배포 삭제
- RTDB: 백업 JSON 전체 복원
- 두 경우 모두 **원본 시트·데이터는 건드리지 않았으므로** 데이터 손실 없음

## 3. 포로리 인증·접근제어 인터페이스 (협의용 요약)

포로리(3D 화면 담당)가 알아야 하는 계약만 적습니다. 이 내용으로 협의하고, 바뀌면 이 문서를 고칩니다.

### 3-1. 클라이언트가 하는 일
```
Firebase Auth(Google 로그인) → ID token 획득
fetch(<Apps Script 웹앱 URL>, { headers: { Authorization: `Bearer ${idToken}` } })
```
- 토큰을 저장소·URL 파라미터·로그에 남기지 않습니다.
- 실패 코드는 아래 4개만 옵니다. 그 외 문자열은 화면에 그대로 띄우지 않습니다.

| 코드 | 의미 | 화면 처리 |
| --- | --- | --- |
| `TOKEN_MISSING` | 토큰 없음 | 로그인 유도 |
| `TOKEN_INVALID` | 토큰 검증 실패(만료·aud 불일치) | 재로그인 |
| `EMAIL_NOT_ALLOWED` | 허용 목록에 없는 계정 | 접근 불가 안내 |
| `INTERNAL_ERROR` | 서버 측 실패 | 잠시 후 재시도 |

### 3-2. 데이터 경로
- 실시간: `/private/mandalart`, `/private/metrics`, `/private/meta` — **소유자 UID만 읽기**, 쓰기 `false`
- 워커(서버)만 쓰기: 서비스 계정으로 규칙을 우회해 기록합니다. 브라우저에는 쓰기 권한을 주지 않습니다.
- 공개 경로(`/officeData`, `/meta`)에는 **비공개 값(금액·목표·학습기록)을 넣지 않습니다.**

### 3-3. 스냅샷 모양
- `bridge.snapshot({ audience: 'private' })` 결과 그대로
- `contractVersion: "1.0.0"`, `contractRevision: "FINAL"`
- 최상위: `dataStatus`(`connected|partial|not_connected|error`), `sources[]`, `buildings[]`, `contract`, `events[]`
- 건물 10개 ID는 계약 정본(`hq, meeting, poniq, automation, revenue, learning, investment, cafe, residence, lifehouse`), 별칭 `life → lifehouse`

### 3-4. 포로리가 하면 안 되는 것
1. 화면에서 숨기는 것으로 접근을 막는 것 — **UI 숨김은 인증이 아닙니다**(계약 `privateAuth.uiHidingIsNotAuth: true`).
2. `/private`에 쓰기 — 쓰기는 워커만.
3. 공개 경로로의 폴백 — 인증 실패 시 `not_connected`/데모로 두고 비공개 값으로 대체하지 않습니다.
4. 새 소스·새 지표 만들기 — 계약 `SOURCE_IDS` 밖의 소스는 이벤트로도 나가지 않습니다.

### 3-5. 협의가 필요한 지점
- 포로리 화면이 토큰을 얻는 방식(이미 Firebase Auth를 쓰는지)
- 스냅샷 구독 경로(`/private/mandalart` vs `/private/metrics`)와 갱신 주기
- 인증 실패 시 화면 문구(사용자에게 보이는 문장은 포로리 화면 소관)

## 4. 이번 회차에 하지 않은 것

- 배포·규칙 반영·콘솔 변경 **0건**
- 유료 API·새 계정·추가 비용 **0원**
- 원본 시트·노션·드라이브 수정 **0건**
