# 구글시트 · 2027 만다라트 v3.0 비공개 데이터 연결 방안

기준: Data `12608d3` · Office `8dc3ce1` · 2026-12-01 · 꼬미 피클

## 0. 결론

- **구글시트는 읽기 전용으로만** 연결합니다(쓰기 권한 요청 없음, `SpreadsheetApp` + `spreadsheets.readonly`).
- **만다라트 v3.0 JSON·실적·KPI·인증정보는 저장소·번들·공개 호스팅에 넣지 않습니다.** 경로를 세 갈래로 분리합니다:
  **① 워커(서비스 계정) → RTDB 비공개 노드**, **② Apps Script 읽기 전용 응답**, **③ 로컬 검증 스크립트**.
- 셋 다 **추가 비용 0원**(Firebase Spark · Apps Script 무료 · GitHub Actions 무료).
- 이번 작업에서는 **실제 시트·비공개 JSON을 읽지 않았습니다.** 구조·경계·코드·검증만 만들었고, 실제 연결은 승인 후입니다.

## 1. 데이터 3계층과 경계

| 계층 | 어디에 있나 | 누가 읽나 | 저장소에 있나 |
| --- | --- | --- | --- |
| 원본 | 구글시트(읽기 전용) · 비공개 JSON(`mandalart_2027_v3_private.json`, 저장소 밖) | 워커(서비스 계정) | **없음** |
| 계산 결과(비공개) | RTDB `/private`(제안) · 워크스페이스 `private-data/` | 허용 계정 · 워커 | **없음** |
| 공개용 뷰 | `createPublicView()`·`snapshot({audience:'public'})` 결과만 | 누구나 | 값 없음(코드만) |

기존에도 `.gitignore` 가 `private-data/`·`mandalart_*private*.json` 을 막고 있고,
`tests/data/mandalart-privacy.test.mjs` 가 저장소 유입을 검사합니다. 이번 작업은 그 규칙을 그대로 따릅니다.

## 2. 무료 인프라 비교 (실측·문서 기준)

| 방식 | 무료 한도 | 인증 | 읽기 전용 시트 | 실시간성 | 판정 |
| --- | --- | --- | --- | --- | --- |
| Firebase RTDB (기존) | Spark: 저장 1GB · 전송 10GB/월 | 규칙 + ID 토큰 | 워커가 미리 업로드 | 폴링(5·6·20초) | **채택(그대로)** |
| Google Apps Script 웹앱 | 일 20,000회 호출 수준(무료 계정) | `accounts:lookup`(Google) | `spreadsheets.readonly` | 호출 시 최신 | **채택(시트 직결)** |
| GitHub Actions | 무료 2,000분/월(공개 저장소는 무제한) | 저장소 시크릿 | 서비스 계정으로 읽기 | 5분~크론 | **채택(배치)** |
| Cloudflare Workers 등 | 무료 티어 존재 | 별도 OAuth | 별도 구성 | 즉시 | 제외(신규 서비스) |
| 유료 API(Sheets API 유료 쿼터 등) | — | — | — | — | 금지 |

## 3. 흐름 (구현된 코드)

### 3-1. 시트 → 화면 (Apps Script, 읽기 전용)

```
브라우저 ──(ID 토큰)──▶ Apps Script 웹앱
                         ├ accounts:lookup : 토큰 검증(Google)
                         ├ email_verified  : true 확인
                         ├ SHA-256(email)  : 허용 목록 비교
                         └ SpreadsheetApp.openById(SHEET_ID).getDataRange()   ← 읽기 전용
                              → FIELD_MAP 에 정의된 열만 JSON
```

- 코드: `integration/auth/appsscript/Code.gs`
- 시트 ID·탭 이름·필드 맵은 **스크립트 속성**에만 둡니다(저장소 0건).
- 반환은 `{ ok, code, rows, columns, updatedAt }`. 오류는 고정 코드(`TOKEN_INVALID`·`EMAIL_NOT_ALLOWED`·`INTERNAL_ERROR`)만.
- **하지 않는 일**: 시트 쓰기, 값 로그, 시트 ID 노출, 인증 없는 응답.

### 3-2. 비공개 JSON → RTDB (워커, 관리자 권한)

```
비공개 JSON / 시트  ──워커(스케줄)──▶ 계산(validateDataset·buildLifePlannerView)
                                   └▶ RTDB /private/{mandalart,metrics,meta}  (쓰기: 브라우저 불가)
브라우저  ──(ID 토큰)──▶ GET /private/mandalart.json   (규칙: 허용 계정만)
```

- 규칙 제안: `integration/auth/rules.proposal.json` (`/private` 읽기 허용 계정, 쓰기 `false`)
- 기존 워커 구조(`💬 실시간 지시 감시` → `sync_worker.py`, 5분 회차)를 그대로 씁니다. 새 워커를 만들지 않습니다.
- 이 경로도 **아직 배포·가동하지 않았습니다.**

### 3-3. 로컬/비공개 검증 (이미 있는 것)

```bash
MANDALART_PRIVATE_JSON=/path/to/private.json node scripts/mandalart/validate-private.mjs /path/to/private.json
```

개수·상태만 출력하고 제목·금액은 출력하지 않습니다. 이번 작업에서도 실행하지 않았습니다.

## 4. 만다라트 v3.0 연결 규칙 (동결된 Data 모듈 기준)

| 항목 | 규칙 | 출처 |
| --- | --- | --- |
| 영역 | 정확히 8개 `A01`~`A08` | `modules/data/mandalart.mjs` |
| 목표 | 64개, `M{YY}-{영역}-{슬롯}`, 8×8 전부 채움 | 동일 + 계약 `goalId` |
| 버킷 | 40개 `B01`~`B40`, 목표↔버킷 양방향 링크 | 동일 + 계약 `bucketId` |
| 초기값 | `actual`·`progress`·`baseline` 은 `null` 유지(값 있으면 경고) | 동일 |
| 달성률 | 검증된 이벤트만, `null` 을 추정으로 채우지 않음, 0~100 | 동일 |
| 공개 뷰 | 영역 ID·반올림 달성률·측정 수만 | `createPublicView()` |
| 연도 확장 | `createYearRegistry()` 에 데이터만 추가 | DATA-06 §6 |

계약 쪽 확정표와 문법 검사는 `tests/integration/contract.test.mjs` 가 64개 ID·40개 버킷을 실제로 만들어 확인합니다.

## 5. 분리 전송 아키텍처 — 값이 새지 않게 하는 6중 장치

| # | 장치 | 구현 |
| --- | --- | --- |
| 1 | 저장소에 값 없음 | `.gitignore` + `SEC-05` 검사 + `mandalart-privacy.test.mjs` |
| 2 | 계약·스키마에 값 없음 | `SEC-10`(이메일·금액 숫자 0건) |
| 3 | 오류·로그에 값 없음 | 고정 코드 52개 허용 목록(`normalizeErrorCode`) |
| 4 | 인증 없으면 값 생성 안 함 | `privateSnapshot → AUTH_REQUIRED, snapshot: null` |
| 5 | 공개 경로는 구조적으로 값 없음 | `publicBoundaryReport` 누수 0 |
| 6 | 브라우저는 비공개 노드에 쓰기 불가 | 규칙 제안 `/private .write: false` |

## 6. 아직 안 한 것 / 승인 필요

| 항목 | 상태 | 이유 |
| --- | --- | --- |
| 실제 시트 읽기 | **미실행** | 시트 ID·내용은 사용자 승인 후. 읽기만 하지만 첫 접근은 사용자 몫 |
| Apps Script 배포 | **미실행** | 새 웹앱 공개 = 사용자 계정에 남는 일 |
| RTDB `/private` 규칙 반영 | **미실행** | 권한 변경 |
| 비공개 JSON 업로드 | **미실행** | 실제 비공개 데이터 전송 |
| Firebase Storage 사용 | 안 함 | 무료 한도·복잡도. RTDB(1.5MB/메시지 첨부 규칙)로 충분 |

## 7. 검증 명령

```bash
node tests/integration/auth.test.mjs        # 토큰 검증·게이트
node tests/integration/security.test.mjs     # 값·키·시트 ID 0건
node integration/scripts/check-gs.mjs        # Apps Script 문법 확인(배포 검증 아님)
```
