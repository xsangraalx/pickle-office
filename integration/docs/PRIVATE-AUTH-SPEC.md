# 비공개 인증 및 데이터 전송 명세 (PRIVATE-AUTH-INTEGRATION)

기준: Office `8dc3ce1` · Data `12608d3` · 2026-12-01 · 꼬미 피클

> 개정 v2 (2026-12-01 밤): 채티 교차검증 수정 AUTH-01~05 반영 — GET 토큰 금지(§6), 발급자·대상·만료 직접 확인,
> FIELD_MAP 필수화, `/private` 는 본인 UID 기준(§7), `fetchedAt`/`dataAsOf` 분리. 배포 전 확인 항목은
> [`DEPLOYMENT-CHECKS.md`](DEPLOYMENT-CHECKS.md).

## 0. 한 줄 결론

**이미 쓰고 있는 Firebase Auth(Google) + Realtime Database 규칙을 그대로 재사용**하고, 서버 측 검증은
**Firebase ID 토큰을 Google 공개키(JWKS)로 직접 검증**(Node)하거나 **Google Identity Toolkit `accounts:lookup`**(Apps Script)으로
합니다. 추가 비용은 **0원**(Spark 무료 한도)이고, 새 유료 API·새 계정·새 서비스가 없습니다.
**실제 배포(규칙 반영·웹앱 배포)는 사용자 승인 전까지 하지 않았습니다.**

## 1. 지금 있는 것 (실제 코드 조사)

| 구성 | 위치 | 확인된 사실 |
| --- | --- | --- |
| Google 로그인 | `index.html` 5022~5345 | Firebase Auth 10.14.1 compat, `signInWithPopup(GoogleAuthProvider)`, 실패 시 redirect, `setPersistence(LOCAL)` |
| 토큰 사용 | `index.html` 5345 부근 `apiUrl()` | `getIdToken()` → RTDB REST 호출에 `?auth=<ID token>` |
| 화면 허용 검사 | `index.html` 5048~5213 | `ALLOWED_EMAIL_SHA256` **앞 32자 3개**와 비교. **실패 시 `catch(() => true)` = 열림** → UX 용도이며 보안 통제가 아님 |
| 서버 차단 | `docs/rtdb-rules.json` | 루트 `.read/.write: false`, `messages`·`officeData`·`syncRequests`·`syncState`·`learningHub` 는 `auth.token.email_verified === true && email ∈ 허용목록`, `meta` 는 공개(시각만) |
| 비공개 노드 실측 | 2026-12-01 20:32 KST | 비로그인 `GET /messages.json` → **401**, `/syncRequests.json` → **401**, `/officeData.json` → **401**, 루트 `.json` → **401**, `/meta/lastMessageAt.json` → **200**(`1796124769778` = 2026-12-01 20:32:49 KST) |
| 서버 쓰기 | `scripts/push_rtdb.py` | 서비스 계정/DB 시크릿은 `secrets/`(저장소 밖). 규칙을 우회하는 관리자 권한 |

즉 **"화면 숨김이 아니라 데이터 차단"** 은 이미 규칙으로 구현되어 있고, 실측으로 확인됩니다.
부족한 것은 ① 브라우저 밖(서버)에서 토큰을 **직접 검증하는 코드**, ② 시트·비공개 JSON 을 **안전하게 읽어 오는 경로**입니다.

## 2. 위협 모델

| 위협 | 지금 | 이 설계 |
| --- | --- | --- |
| 비로그인 접근 | 규칙 401 (확인) | 그대로 |
| 다른 Google 계정 로그인 | 규칙 거부(이메일 목록) + 화면 자동 로그아웃 | 그대로 + 서버 검증에서 `EMAIL_NOT_ALLOWED` |
| 이메일 미검증 계정 | 규칙 `email_verified` 요구 | 그대로 + 서버 검증에서 거부 |
| 화면 코드를 고쳐 잠금 해제 | 값이 RTDB 규칙으로 막힘 | 그대로(설계 원칙: 화면 숨김 금지) |
| 위조/만료 토큰으로 서버 API 호출 | 해당 경로 없음 | 서명·`iss`·`aud`·`exp`·`sub`·이메일 검증 |
| 공개 저장소에 시트 ID·키 유출 | 규칙 파일에 자리표시자만 | 스크립트 속성/워크스페이스 비밀 파일로만 |
| 로그·오류 메시지로 값 유출 | 고정 코드 사용 | 오류 코드 허용 목록(52개)만 반환 |
| 과거 대화·첨부 노출 | 규칙 허용 계정 3명 | 그대로(변경 제안 없음) |

## 3. 선택지 비교 (모두 무료, 추가 결제 없음)

| 방식 | 서버 측 인증 | 시트 읽기 | 비공개 JSON | 비용 | 비고 |
| --- | --- | --- | --- | --- | --- |
| **A. Firebase RTDB (기존)** | 규칙 + ID 토큰 | 워커가 시트→RTDB 업로드 | RTDB 노드 | Spark 무료(1GB/10GB·월) | 이미 운영 중. 브라우저가 직접 읽음 |
| **B. Apps Script 웹앱 (제안)** | `accounts:lookup`(무료) | `SpreadsheetApp` **읽기 전용** | 스크립트 속성 | 무료(일 20k 호출 등) | 시트를 실시간으로, 저장소에 값 없이 |
| C. GitHub Actions + 암호화 시크릿 | 러너만 | 서비스 계정으로 읽기 | 저장소 시크릿 | 무료(월 2,000분) | 배치(5분~)에는 좋고 대화형에는 부적합 |
| D. Cloudflare Workers / Vercel 등 | 가능 | 별도 OAuth | 별도 KV | 무료 티어 있으나 **신규 서비스** | "신규 유료 서비스 금지"·"기존 재사용" 원칙에서 제외 |

**채택: A(그대로) + B(시트 읽기 전용) + C(워커)**. 새 서비스·결제 없음.

## 4. 구조

```
[브라우저]
  Google 로그인 (Firebase Auth, 기존)  ── Firebase ID 토큰
        │
        ├─(1) RTDB REST  ?auth=<ID token>   ← 기존 경로 그대로 (messages·officeData·syncRequests…)
        │        규칙: email_verified + 허용 이메일
        │
        └─(2) Apps Script 웹앱  Authorization: Bearer <ID token>
                 │  accounts:lookup 으로 토큰 검증(Google)
                 │  허용 이메일 해시 비교
                 └─ SpreadsheetApp.openById(SHEET_ID).getDataRange()  ← 읽기 전용
                        → 정해진 필드만 JSON

[워커 (GitHub Actions / 로컬 스케줄)]
  서비스 계정 → 시트·pickle-ops 읽기 → 계산 → RTDB /officeData · /private 쓰기(관리자)
  Node 검증기(integration/auth/id-token.mjs)로 토큰을 직접 검증할 수 있음
```

- **비공개 JSON·실적·시트 ID·인증정보는 저장소·번들에 넣지 않습니다.** 저장소에는 코드·스키마·합성 테스트만.
- 화면은 값을 "숨기는" 것이 아니라 **값을 받지 못합니다.** 인증 전에는 스냅샷을 만들지 않습니다(`privateSnapshot → AUTH_REQUIRED, snapshot: null`).

## 5. 서버 측 토큰 검증 (Node, 추가 패키지 0)

`integration/auth/id-token.mjs`

```js
import { verifyIdToken, fetchJwks, emailHash, createSessionGate } from './integration/auth/id-token.mjs';

const keys = await fetchJwks();                        // Google 공개 JWKS(무료)
const result = verifyIdToken({
  token: bearerToken,
  projectId: 'gomdeng-pickle-office',
  keys,
  allowedEmailHashes: [/* SHA-256 32자 또는 64자 */]
});
// result: { ok: true, principal: { uid, emailHash, expiresAt } } 또는 { ok: false, code: 'TOKEN_EXPIRED' … }
```

검증 순서(전부 실패 시 닫힘):

1. 형식(3분절) → `TOKEN_MALFORMED`
2. `alg` = RS256 만 허용 → `ALG_NOT_ALLOWED` (`none`·HS256 거부)
3. `kid` 로 JWKS 공개키 선택 → `KID_UNKNOWN`
4. `crypto.verify('RSA-SHA256')` → `TOKEN_INVALID`
5. `iss` = `https://securetoken.google.com/<projectId>` → `ISSUER_MISMATCH`
6. `aud` = `<projectId>` → `AUDIENCE_MISMATCH`
7. `exp`/`iat` (기본 60초 여유) → `TOKEN_EXPIRED` / `TOKEN_NOT_YET_VALID`
8. `sub` 존재·128자 이하 → `SUBJECT_MISSING`
9. `email_verified === true` → `EMAIL_NOT_VERIFIED`
10. 이메일 SHA-256 이 허용 목록에 있음(32자 접두사·64자 전체 모두) → `EMAIL_NOT_ALLOWED`

- 공개키 주소(비밀 아님): `https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com` — 2026-12-01 조회 성공(키 1개 이상, RS256).
- 돌려주는 주체에는 **이메일 원문이 없습니다**(해시·uid·만료). 필요하면 `includeEmail: true`.
- `createSessionGate`/`createPrivateAccess` 는 **검증된 주체·만료 시각에 묶인 동기 콜백**을 만듭니다(Data 브리지의 `authorize()` 가 동기이기 때문). `authenticated: true` 같은 boolean 은 인증으로 받지 않습니다.

## 6. Apps Script 경로 (시트 읽기 전용)

`integration/auth/appsscript/Code.gs` + `appsscript.json` — 채티 수정 반영(v2)

- **POST 전용**(AUTH-01). `doGet` 은 토큰도 데이터도 받지 않고 `TOKEN_MISSING` 만 돌려줍니다. 토큰은 본문(JSON 또는 form)으로만 받고 URL 파라미터는 보지 않습니다(로그·리퍼러 잔류 방지).
- 토큰 검증 2단계(AUTH-02): ① `accounts:lookup`(Google 이 서명·만료 검사) → ② 클레임 직접 확인 `iss = https://securetoken.google.com/<projectId>`, `aud = <projectId>`, `exp > 지금`, `sub`·`email` 이 계정 정보와 일치. **프로젝트 ID 가 비어 있으면 아무 데이터도 주지 않습니다.**
- **이메일 해시 + 사용자 UID 둘 다 확인**(채티 4-1). `ALLOWED_UIDS` 미설정이면 닫히고(`TRANSPORT_NOT_VERIFIED`), 목록 밖이면 `UID_NOT_ALLOWED`.
- **`FIELD_MAP` 필수**(AUTH-03). 없거나 형식이 틀리면 `TRANSPORT_NOT_VERIFIED` 로 닫습니다. 시트의 나머지 열은 응답에 포함되지 않습니다(테스트 `APPS-06`·`APPS-07`).
- **`fetchedAt`(읽은 시각)과 `dataAsOf`(원본 기준 시각) 분리**(AUTH-05). 시트가 기준 시각을 밝히지 않으면 `dataAsOf: null` 이며 조회 시각으로 대체하지 않습니다.
- 권한은 **`spreadsheets.readonly` 하나**(+ 외부 요청). 쓰기 권한을 요청하지 않습니다.
- 오류는 고정 코드만(`TOKEN_INVALID`·`ISSUER_MISMATCH`·`AUDIENCE_MISMATCH`·`TOKEN_EXPIRED`·`EMAIL_NOT_ALLOWED`·`TRANSPORT_NOT_VERIFIED`·`INTERNAL_ERROR`). 시트 ID·이메일·값을 로그·응답에 남기지 않습니다.
- 로직 검증: `node tests/integration/appsscript.test.mjs` — Node vm 스텁으로 AUTH-01~05 를 **실행 검증**(10그룹). 실제 배포·Google 호출 검증은 아닙니다.
- **아직 배포하지 않았습니다.** 배포는 사용자 승인 항목입니다(§8). CORS·무료 한도는 [`DEPLOYMENT-CHECKS.md`](DEPLOYMENT-CHECKS.md).

## 7. RTDB 규칙 — 변경 제안(미적용)

`integration/auth/rules.proposal.json`

- 기존 노드는 그대로 두고 `/private`(`mandalart`, `metrics`, `meta`)를 추가합니다.
- `/private` 는 **본인 UID**(`auth.uid === '<OWNER_UID>'`)만 읽기, **쓰기는 `false`**(AUTH-04). 이메일 목록을 쓰지 않습니다.
- **이 파일은 전체 규칙이 아니라 '추가할 조각'입니다**(채티 4-2). 콘솔의 현재 규칙 JSON 안에 `private` 노드만 추가하고, 기존 6개 노드는 콘솔에 있는 그대로 둡니다. 통째로 붙여 넣으면 기존 노드가 사라질 수 있으므로 `_주의` 를 파일에 적어 두었습니다.
- UID 원문은 자리표시자만. 실제 값은 콘솔에서만 입력.
- **반영하지 않았습니다.** 승인 후 §8 의 절차(현재 규칙 백업 → private 추가 → 401/200 확인)를 밟습니다.

## 8. 사용자 승인이 필요한 것 (실행하지 않음)

| 항목 | 왜 필요한가 | 되돌리기 |
| --- | --- | --- |
| RTDB 규칙에 `/private` 추가 | 비공개 스냅샷 노드 개설 | 콘솔 기록으로 이전 규칙 복원 |
| Apps Script 웹앱 배포 | 시트 읽기 전용 경로 | 배포 취소·스크립트 삭제 |
| Firebase 프로젝트에서 Identity Toolkit API 사용 | `accounts:lookup` | API 사용 중지 |
| 허용 계정 3개 이메일 해시를 서버 검증기에 등록 | 서버 검증 허용 목록 | 목록에서 삭제 |
| 첫 실제 시트 읽기(값 확인) | 연동 확인 | 읽기만 하므로 변경 없음 |

> 이 중 어느 것도 **값을 밖으로 보내거나 권한을 넓히지 않습니다.** 다만 "규칙 변경"과 "새 웹앱 공개"는 사용자 계정에 남는 일이라 승인 없이 하지 않았습니다.

## 9. 기술적 병목 (정직하게)

| 병목 | 내용 | 우회하지 않은 이유 |
| --- | --- | --- |
| Apps Script RSA 검증 불가 | `crypto.verify` 가 없어 `accounts:lookup` 호출에 의존(프로젝트 웹 API 키 필요). 클레임(`iss`·`aud`·`exp`·`sub`·`email`)은 그 뒤에 직접 확인 | 키는 공개 식별자지만 "프로젝트에 API 사용 설정"이라는 계정 변경이 필요 → 승인 항목 |
| Office 뷰 플래그 하드코딩 | `village-view.mjs` 가 `"pending"` 고정 | 타 담당 파일이라 패치만 제공(`0001`), 적용은 소유자 |
| Data 미러 동결 | `SHARED_CONTRACT` 가 1.0.0·pending | 동결 지시(12608d3). 해제 시 함께 갱신 |
| `period` 미확인 전달 | 어댑터가 문자열 필수 → `unknown` 표식 | 어댑터 확장은 Office 소유자 |
| 브라우저 번들 | 화면은 여전히 `index.html` 단일 파일 | 화면 통합은 포로리 담당(별도 과업), 이번엔 인터페이스만 |

## 10. 검증 (실행 결과)

```bash
node tests/integration/auth.test.mjs        # 12그룹 (자체 생성 RSA 키·합성 토큰 — Node 검증기)
node tests/integration/appsscript.test.mjs  # 10그룹 (Code.gs 를 Node vm 에서 실행 — 배포 검증 아님)
node tests/integration/security.test.mjs    # 11그룹 (비공개 값 0건·규칙 자리표시자·기존 노드 불변)
```

- Node 검증기 테스트는 **Apps Script 실제 검증의 증거가 아닙니다.** Apps Script 쪽은 `accounts:lookup` + 클레임 확인을 스텁으로 실행해 확인했고(APPS-01~10), 실제 동작은 배포 후 [`DEPLOYMENT-CHECKS.md`](DEPLOYMENT-CHECKS.md) 로 확인합니다.

- 정상 토큰 통과, `alg none`·HS256·모르는 kid·서명 변조·만료·미래 발급·발급자/대상 불일치·이메일 미검증·비허용 계정 전부 거부.
- 게이트: 인증 전 `AUTH_REQUIRED` + `snapshot: null`, 인증 후 비공개 스냅샷, 만료 후 다시 닫힘.
- 공개 경계: `authorize: true` 여도 공개 스냅샷에 값 없음.
- 저장소 스캔: 이메일·전화·주민번호·시트 ID·API 키·서비스 계정 키 **0건**.
