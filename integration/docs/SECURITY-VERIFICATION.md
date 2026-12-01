# 보안 검증 기준과 결과 (MASTER-INTEGRATION)

기준: 2026-12-01 · Node v20.18.1 · 꼬미 피클
검증 파일: `tests/integration/security.test.mjs`(11그룹) · `tests/integration/auth.test.mjs`(12그룹) · `tests/integration/allowlist.test.mjs`(9그룹) · `tests/integration/conformance.test.mjs`(8그룹)

## 1. 검증 항목과 결과

| # | 기준 | 방법 | 결과 |
| --- | --- | --- | --- |
| S01 | 비공개 값이 저장소에 없다 | `integration/`·`contracts/`·`tests/integration`·`docs/data-integration` 전체 스캔 | 이메일 원문 0(공개 서비스 계정·예약 도메인 제외), 전화·주민번호 0 |
| S02 | 시트 ID·API 키·서비스 계정 키 0 | Sheets ID 형태·`AIza…`·PEM·`private_key` 패턴 | 0건 |
| S03 | 규칙 제안은 자리표시자만 | `rules.proposal.json` | `<ALLOWED_EMAIL_1..3>` 만, 루트 차단, `/private` 쓰기 `false` |
| S04 | 비공개 데이터 파일 미포함 | 파일명·`.gitignore` | `private-data/`·`mandalart_*private*.json` 차단 확인 |
| S05 | 브라우저 코드가 RTDB 에 쓰지 않음 | POST/PUT/PATCH/DELETE + DB URL 스캔 · `firebase.database()` | 0건 |
| S06 | 네트워크 호출은 공개 JWKS 하나 | `fetch(`/`fetchImpl(` 검색 | `auth/id-token.mjs` 의 `fetchJwks` 하나, 자동 반복 없음 |
| S07 | 인증 없으면 값 생성 안 함 | 게이트 동작 | `AUTH_REQUIRED` + `snapshot: null` |
| S08 | 화면 숨김을 인증으로 쓰지 않음 | 계약·게이트 코드 | `uiHidingIsNotAuth: true`, `serverSideRequired: true` |
| S09 | 클라이언트 허용 검사는 보안 통제가 아님 | `index.html` `.catch(() => true)` 확인, 서버 검증은 실패 시 닫힘 | 문서화·테스트로 고정 |
| S10 | 계약 스키마에 개인 값 없음 | 이메일·금액·전화 패턴 | 0건 |
| S11 | 유료 서비스·외부 API 의존성 없음 | import/require 스캔, `package.json` 부재 | 0건, 의존성 없음 |
| A01 | 위조·만료 토큰 거부 | 자체 RSA 키·합성 토큰 | `alg none`·HS256·모르는 kid·서명 변조·만료·미래 발급·iss/aud 불일치 전부 거부 |
| A02 | 계정 경계 | 합성 클레임 | `email_verified=false` → `EMAIL_NOT_VERIFIED`, 비허용 → `EMAIL_NOT_ALLOWED` |
| A03 | 세션 수명 | 게이트 시간 이동 | 토큰 만료 후 자동 닫힘, `signOut` 즉시 닫힘 |
| A04 | 공개 경계 | 실제 브리지 | `authorize: true` 여도 공개 스냅샷 값 0 |
| G01 | 오류 코드 오염 차단 | 가짜 어댑터 | 정규식 모양의 비공개 문자열 → `INTERNAL_ERROR`, 원문·토큰 0 |
| G02 | 예외 원문 차단 | throw 하는 어댑터 | `OFFICE_PUSH_FAILED`, `spreadsheetId`·토큰 문자열 0 |
| C01 | 공개 뷰 개인 지표 0 | 실제 Office 어댑터 | `counts.personal === null`, personal 행 0 |
| AP01 | AUTH-01 GET 차단·URL 토큰 무시 | `Code.gs` 를 Node vm 에서 실행 | `doGet` → `TOKEN_MISSING`, 파라미터 토큰은 무시(APPS-01·02) |
| AP02 | AUTH-02 발급자·대상·만료·계정 일치 | 같은 스텁 실행 | `ISSUER_MISMATCH`·`AUDIENCE_MISMATCH`·`TOKEN_EXPIRED`·`TOKEN_INVALID`(APPS-04) |
| AP03 | AUTH-03 FIELD_MAP 필수 | 같은 스텁 실행 | 없음·형식 오류·중복 이름 → 거부, 숨은 열 미반환(APPS-06·07) |
| AP04 | AUTH-05 조회 시각/기준 시각 분리 | 같은 스텁 실행 | `fetchedAt` 존재, 기준 미확인 시 `dataAsOf: null`(APPS-07·08) |
| G03 | SEC-01 가드 반환 필드 스키마 | `finalizeGuardResult` 직접 호출 | 허용 11키만, 모르는 키·비공개 문자열 제거, `validateGuardResult` 통과(GAP4-10·11) |
| PK01 | QA-01 패키지 자체 재현 | ZIP 해제 → `run-tests.mjs --all` | **41파일 exit 0**(압축본만으로 독립 재현) |
| PK02 | 패키지 비공개 값 0 | 빌드 시 프라이버시 게이트 | 이메일·시트 ID·키·전화 0건(공개 API 키·git SHA·예약 도메인 예외) |

전부 `exit 0`.

## 1-1. 채티 교차검증 기록 (2026-12-01)

| 판정 | 내용 |
| --- | --- |
| 조건부 승인 | MANIFEST 27/27 sha256 일치, `Code.gs` 문법 PASS, GAP4 구현 확인, 계약·매핑·연결 보고 기준 통과 |
| 지적 7건 | AUTH-01~05 · SEC-01 · QA-01 — **모두 수정 반영**(이 문서의 AP01~04·G03·PK01) |
| 승인 5항목 | 규칙 `/private`·웹앱 배포·허용 해시 등록·첫 시트 읽기는 **보류**, Identity Toolkit 무료 범위 조사·모의 테스트만 승인 |
| 남은 것 | 실제 배포·규칙 변경·시트 접근은 사용자 승인 후. CORS·무료 한도는 배포 후 확인([`DEPLOYMENT-CHECKS.md`](DEPLOYMENT-CHECKS.md)) |

## 2. 위협별 방어선 (겹겹이)

```
화면 (숨김·UX)            ← 보안 통제 아님. 클라이언트 검사는 실패 시 열림
  └─ 서버 검증 (토큰)      ← 서명·iss·aud·exp·email_verified·허용 해시. 실패 시 닫힘
      └─ 데이터 규칙       ← RTDB 규칙(허용 계정 3명, 루트 차단). 비로그인 401 실측
          └─ 저장 위치     ← 저장소·번들에 값 없음 (코드·스키마·합성 테스트만)
```

하나라도 뚫려도 값이 없거나 규칙이 막습니다. **화면 숨김은 어느 층에서도 인증이 아닙니다.**

## 3. 실측 증거 (2026-12-01 20:32 KST)

| 요청 | 결과 |
| --- | --- |
| `GET /meta/lastMessageAt.json` | 200 · `1796124769778` (시각만 공개) |
| `GET /messages.json` | **401** |
| `GET /syncRequests.json` | **401** |
| `GET /officeData.json` | **401** |
| `GET /.json` (루트) | **401** |

## 4. 검증하지 못한 것 (통과로 쓰지 않음)

| 항목 | 이유 |
| --- | --- |
| 실제 Google 계정으로 로그인한 브라우저 세션 | 사용자 계정·비밀번호가 필요. 이 작업은 계정에 로그인하지 않았음 |
| 실제 Firebase ID 토큰의 서명 검증 | 실제 토큰을 발급받지 않았음. 대신 같은 형식의 합성 토큰으로 검증기 동작 확인 + Google JWKS 엔드포인트 도달 확인(200) |
| Apps Script 실제 배포·호출 | 배포는 사용자 승인 항목 — 로직은 Node vm 스텁으로 실행했지만 실제 Google 호출·CORS 는 미검증 |
| RTDB 규칙 반영 후 동작 | 규칙 변경은 사용자 승인 항목 |
| 실제 시트·비공개 JSON 읽기 | 비공개 값 접근은 승인 후 |
| 모바일 브라우저 렌더링 | 화면 작업 아님(포로리 담당) |
| Apps Script 무료 한도 수치 | 콘솔 확인 필요(문서 수치는 변경될 수 있음) |

## 5. 재현

```bash
node tests/integration/security.test.mjs
node tests/integration/auth.test.mjs
node tests/integration/appsscript.test.mjs
node tests/integration/allowlist.test.mjs
node tests/integration/conformance.test.mjs
node integration/scripts/check-gs.mjs
node integration/scripts/build-package.mjs        # 프라이버시 게이트 포함
node integration/scripts/run-tests.mjs --all      # 전체 41파일 회귀
```
