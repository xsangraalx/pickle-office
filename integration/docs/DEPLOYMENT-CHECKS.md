# 배포 전 확인 항목 (CORS · 무료 한도 · 로그인 재사용 · 로그아웃 정리)

채티 추가 확인 요청(2026-12-01)에 대한 정리입니다. **배포 전에는 확인할 수 없는 것은 '미검증'으로 둡니다.**

## 1. 브라우저 → Apps Script POST 응답 수신 (CORS)

| 항목 | 내용 | 상태 |
| --- | --- | --- |
| 요청 방식 | `POST`, 본문 JSON, `Content-Type: text/plain;charset=utf-8` | 설계 |
| 왜 text/plain 인가 | `application/json` 은 브라우저가 **프리플라이트(OPTIONS)** 를 보내는데 Apps Script 웹앱은 OPTIONS 에 CORS 헤더를 주지 않습니다. 단순 요청(simple request)으로 보내면 프리플라이트가 없습니다 | 설계 근거 |
| 응답 | Apps Script 는 `script.googleusercontent.com` 으로 302 리다이렉트하며 그 응답에 `Access-Control-Allow-Origin: *` 가 붙습니다 | **미검증(배포 후)** |
| 토큰 | 본문에만. `Authorization` 헤더는 프리플라이트를 유발하고, URL 파라미터는 로그·리퍼러에 남음 | 코드 반영(AUTH-01) |
| 실패 시 대안 | ① `mode: 'no-cors'` 는 응답을 읽을 수 없어 부적합 ② 워커(GitHub Actions)가 대신 읽어 RTDB 에 쓰고 화면은 RTDB 만 읽기(이미 운영 중인 경로) | 대안 있음 |

**진단 도구**: `integration/auth/appsscript/cors-check.html` — 배포 주소와 ID 토큰을 넣으면 POST 로 호출해 HTTP 상태·본문·CORS 오류를 그대로 보여 줍니다(입력값은 브라우저 메모리에만 있고 저장하지 않음).

**배포 후 확인 절차(승인 뒤)**

1. 웹앱 배포 → 주소 확보
2. 브라우저 콘솔에서 `fetch(url, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify({idToken})})`
3. 응답 본문이 JSON 으로 파싱되는지, 콘솔에 CORS 오류가 없는지 확인
4. 실패하면 화면은 **워커 경로(②)** 로 전환 — 새 비용 없음

## 2. 무료 한도와 초과 시 동작

### 2-0. 과금 방지 — 구조적으로 결제가 불가능하게 둔다 (채티 4-3)

| 장치 | 내용 | 확인 방법 |
| --- | --- | --- |
| Spark 유지 | Firebase 프로젝트를 **Blaze 로 올리지 않음** | Firebase 콘솔 → 프로젝트 설정 → 사용량 및 결제에 `Spark` 표시 |
| 결제 계정 미연결 | 프로젝트에 결제 계정을 연결하지 않음 | Google Cloud 콘솔 → 결제 → 이 프로젝트에 결제 계정 없음 |
| 유료 API 미사용 | Identity Toolkit 외 유료 API 사용 설정 안 함 | Cloud 콘솔 → API 및 서비스 → 사용 설정된 API 목록 |
| 한도 도달 = 거부 | Spark 는 한도 초과 시 **차단**하고 자동 과금하지 않음 | 월 사용량 대시보드 |
| 알림 | Firebase 사용량 알림 50%·90% 설정(무료) | 콘솔 알림 설정 |
| Apps Script | 소비자 계정 무료 할당량, 초과 시 실행 거부 | Apps Script → 할당량 |

> **Blaze 전환이 필요해지는 순간은 이번 설계의 범위 밖이며, 그 자체가 사용자 승인 항목입니다.** 지금 구조에서는 결제 수단이 없어 과금이 발생할 수 없습니다.


| 자원 | 무료 범위(공개 자료 기준) | 초과 시 | 비고 |
| --- | --- | --- | --- |
| Apps Script 실행 | 소비자 계정: 실행 1회 6분, 트리거 총 실행 90분/일 | 실행 거부(오류) — **과금 없음** | 캐시로 호출 수를 줄임 |
| Apps Script URL Fetch | 20,000회/일 | 거부 — 과금 없음 | `accounts:lookup` 1회/요청 |
| Firebase Auth(Google 로그인) | 무료(기존 방식) | — | 이미 사용 중 |
| Identity Toolkit `accounts:lookup` | Firebase 프로젝트 무료 범위 | 오류 응답 | **한도 수치 콘솔에서 확인 필요** |
| Realtime Database(Spark) | 저장 1GB · 전송 10GB/월 | 쓰기·읽기 거부 | 초과 시 결제 유도가 아니라 차단(Blaze 전환 전) |
| GitHub Actions | 2,000분/월(공개 저장소 무제한) | 실행 대기 | 워커 5분 회차 유지 가능 |

- **과금이 생기는 경로는 없습니다.** 한도 초과 시 서비스가 거부하고, 화면은 `TRANSPORT_NOT_VERIFIED`·`INTERNAL_ERROR` 같은 고정 코드로 표시합니다.
- 정확한 현재 한도는 배포 전에 Google 콘솔(할당량)에서 확인해야 합니다 — 문서 수치와 다를 수 있습니다.

### 2-1. 인증 실패 테스트 준비 (채티 4-4)

배포 후 아래를 순서대로 확인합니다(모두 `cors-check.html` 또는 브라우저 콘솔).

| # | 시나리오 | 기대 |
| --- | --- | --- |
| 1 | 토큰 없이 POST | `TOKEN_MISSING` |
| 2 | GET 으로 토큰 전달 | `TOKEN_MISSING`(데이터 없음) |
| 3 | 만료 토큰 | `TOKEN_EXPIRED` |
| 4 | 다른 프로젝트 토큰 | `ISSUER_MISMATCH` 또는 `AUDIENCE_MISMATCH` |
| 5 | 허용 목록 밖 계정 | `EMAIL_NOT_ALLOWED` 또는 `UID_NOT_ALLOWED` |
| 6 | 허용 계정 | `ok: true`, 매핑한 열만 |
| 7 | 비로그인 `GET /private/mandalart.json` | `401` |
| 8 | 본인 계정으로 로그인 후 같은 요청 | `200` |
| 9 | 로그아웃 후 화면 | `AUTH_REQUIRED`·`snapshot: null`·값 없음 |
| 10 | 앱을 30분 뒤 다시 열기(토큰 만료) | 자동 재로그인 또는 `AUTH_REQUIRED` |

이 10건은 아직 실행하지 않았습니다(배포·규칙 반영 전). 스텁 환경에서 같은 로직은 `APPS-01~10` 으로 검증했습니다.

## 3. 기존 Google 로그인·인증 상태 재사용

| 항목 | 확인 |
| --- | --- |
| 로그인 | `index.html` 의 Firebase Auth(Google) 세션을 그대로 사용. 새 로그인 없음 |
| 토큰 | `user.getIdToken()` 결과를 그대로 서버 검증에 사용(RTDB `?auth=` 와 같은 토큰) |
| 허용 목록 | 화면은 SHA-256 앞 32자, 서버는 32/64자 모두 인정 |
| 로그아웃 상태 | 토큰이 없으면 서버는 `TOKEN_MISSING`, 비공개 스냅샷은 `AUTH_REQUIRED` |
| 계정 전환 | 화면이 허용 목록 밖 계정을 자동 로그아웃(기존 동작) + 서버 검증이 다시 거부 |

## 4. 로그아웃·만료 시 비공개 화면·메모리 정리
권장 순서(화면 담당이 구현):

1. `auth.signOut()` (기존)
2. `access.signOut()` → 게이트 세션 폐기(`authorize()` 즉시 false)
3. 비공개 스냅샷 참조 버리고 `snapshot: null` 상태로 다시 그림
4. 붙여 둔 `view`/`bridge` 구독 해제(`dispose()`), 캐시된 배열 비우기
5. 화면에 `인증 필요` 상태 표시(값은 이미 없음)

`integration/auth/private-gate.mjs` 는 `signOut`·`authorize` 를 제공하고, 만료 시각이 지나면 스스로 닫힙니다.
`createVillageDataBridge().dispose()` 는 그 인스턴스의 **영구 종료**이므로 로그아웃 후 재사용하지 말고 새로 만드세요.

| 확인 | 방법 | 상태 |
| --- | --- | --- |
| 만료 후 닫힘 | `AUTH-09`·`AUTH-10` 테스트(시간 이동) | **검증됨** |
| 로그아웃 후 닫힘 | 같은 테스트의 `signOut` 경로 | **검증됨** |
| 화면 메모리에서 값 제거 | 화면 코드(포로리) 구현 항목 | **미검증(화면 작업)** |
