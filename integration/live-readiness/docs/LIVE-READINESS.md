# 실제 운영 연결 준비 상태 — P0·P1 한눈에

기준: `feature/village-live-readiness` (부모 `55aae5c`) · 2026-12-02 · 꼬미 피클

## 1. P0 업무 지시 및 회신 — **준비 완료 (규칙 적용 전)**

| 요구 | 어떻게 준비했나 | 검증 |
| --- | --- | --- |
| 기존 `#chat`·`/messages` 실제 구조 확인(읽기 전용) | 서비스 계정 관리자 토큰으로 `GET`만. 최근 20건 구조·상태·발신자 분포 기록 | [`AUDIT-2026-12-02.md`](AUDIT-2026-12-02.md) · 게이트 401/401/200 |
| `createChatDirectiveBridge` ↔ 감시·회신 연결 | `chat-bridge-live.mjs` — 기존 bridge 를 감싸 **집기→시작→실행→답장→마감**을 계약대로 | `tests/live-readiness/chat-bridge.test.mjs` 8그룹 |
| 개별·복수·전체 전달 | `recipientsOf`/`deliveryPlan` — `@꼬미` `@곰뎅` `@포로리` `@뭉치` `@채티` `@전체` | `contract.test.mjs` C-02·C-03 · `chat-bridge` B-08 |
| 직원별 수신·실행·회신 | 감시 조건(`pending`·`replyTo` 없음·멘션)과 같은 `isDirective`. 회신은 `status:"sent"`+`replyTo` | C-03 · B-04 |
| 중복 메시지·중복 실행·오대상 방지 | `dedupeKey`(`id@ea…@rc…`)·`claim`·`start`·`reply` 4중 가드 | B-02·B-03·B-04·B-06 |
| 발신자 사칭 방지 | 규칙안: `senderId` 어휘 6개, `sender`↔`senderId` 짝, `boss` 는 **허용 3계정만** | `rules-compat.test.mjs` X-01~X-04 |
| 기존 대화 이력 보존 | 원문 메시지 불변(테스트로 고정) · 삭제·수정 PATCH 호환 | B-06 · X-07~X-09 |

- `@뭉치` 는 **채팅 전달은 되고 Office 업무 배정은 안 됩니다**(계약 `scene_only`). 전달과 실행 권한을 분리했습니다.
- 감시 스크립트(`💬-실시간-지시-감시`)·`rtdb.py`·`sync_worker.py` 는 **수정하지 않았습니다**. 이 모듈은 그 실행이
  넘겨받은 메시지를 판정하는 데 쓰는 라이브러리입니다.

## 2. P0 운영 인증 및 보안 — **규칙안·검증 완료, 미적용**

| 요구 | 상태 | 근거 |
| --- | --- | --- |
| 기존 Google 로그인·`ALLOWED_EMAIL_SHA256` 3계정 재사용 | 확인 — 화면·`config.mjs`·`index.html` 3개 해시 일치 | `check-index-auth.mjs` 10항목 PASS |
| 사전 허용 계정만 접근 | 확인 — 비로그인 `/messages` 401·루트 401·`/meta` 200 | `verify-live-gate.mjs` |
| `/messages` `.validate` 보완 | **규칙안 완료** — 필드별 검사(발신자·길이·어휘·첨부) | `rules/live-readiness-rules.proposal.json` |
| `/village`·`/private`·`/officeData` 최소 권한 | **규칙안 완료** — village 읽기 전용, private 소유자 1명, officeData/syncState 브라우저 쓰기 차단(+`weeklyScheduleHidden` 예외) | `rules.test.mjs` R-04·R-05 |
| 1분 내 콘솔 롤백 | 절차·판정 기준 문서화(백업 JSON 붙여 넣기) | [`RULES-CHANGE-PLAN.md`](RULES-CHANGE-PLAN.md) §4 |
| 비공개 데이터 노출 방지 | 프라이버시 게이트 0건(새 폴더 포함) | `check-privacy.mjs` · `privacy.test.mjs` |
| 로그아웃·만료 시 정리(`clearPrivateState`) | 접근제어 모듈 테스트 통과 + `#chat` 잠금 시 `state.messages=[]`·폴링 중단·본문 숨김 확인 | `tests/access-control/*` · `check-index-auth.mjs` |
| 발신자 `boss` 제한 | 허용 3계정 모두 발신 허용(대표님 협의) · 목록 밖 계정 거부 | `rules-compat.test.mjs` X-01·X-02 |

**남은 위험(문서화)**
- 첨부 **개수(3)·합계 용량(1.5MB)** 은 RTDB 규칙으로 배열 길이를 셀 수 없어 화면·로컬 검사에서만 막습니다.
  쓰기 권한이 허용 3계정뿐이라 위험은 제한적이지만, 규칙만으로는 강제되지 않습니다.
- 화면 `allowed()` 의 fail-open 은 패치를 **준비만** 했습니다(미적용).
- 운영 화면의 `말하는 사람` 선택 UI 는 아직 남아 있습니다(동결 유지). 규칙이 이름·ID 짝을 검사합니다.

## 3. P1 실제 데이터 연결 — **정적/모의 검증 완료, 승인 대기**

| 데이터 | 매핑·준비 | 검증 | 남은 것 |
| --- | --- | --- | --- |
| 블로그 | `modules/data/blog.mjs` 계정·상태 어휘 | 소스 `not_connected` · 값 없음 | 실제 수집(워커) — 반자동화 원칙 유지 |
| CRM | `modules/data/crm.mjs` 탭·헤더·금액 정규화 | 소스 `not_connected` | 시트 읽기(승인) |
| 수익 | `modules/data/revenue.mjs` 원장·집계 | `independentIncome/recurringIncome/netIncome = null`, `mode: local_prototype` | 시트 읽기(승인) |
| 만다라트 | `modules/data/mandalart.mjs` 64목표·40버킷 | 연결 상태 어휘 확인 · 비공개는 `AUTH_REQUIRED` | `/private` 규칙 + 승인 |
| 주식수익률 | `integration/investment-center` 스키마(동결) | 비공개 `AUTH_REQUIRED`·보유종목 승인 전 차단 | `주식수익률` 탭 읽기(승인) |
| Apps Script | `integration/auth/appsscript/Code.gs` | 필수 속성·토큰 검증·읽기 전용 설계 완료 | **배포**(대표님 1회) |
| 데모 구분 | `PUBLIC_DEMO_FIXTURE`·`projectPublicDemo` | 항상 `synthetic:true`, 자유 텍스트·식별자 차단 | 없음 |
| 갱신 시각·오류 | `freshness`(fresh/stale/unknown/not_connected) | 값 없으면 `not_connected`, 추정 금지 | 실제 `dataAsOf` 연결 |

- 실제 데이터와 데모는 **스키마가 분리**되어 있습니다(데모는 `demo` 슬롯만, 실제 값은 `data` 슬롯).
- 원본 시트는 **읽기 전용**입니다. 쓰기 권한(`spreadsheets.readonly` 하나)은 설계에 없습니다.

## 4. 포로리 공유 — **ZIP + `#chat` 인계**

- 패키지: `/workspace/downloads/pickle-village-live-readiness-v1.0.0.zip`
- SHA-256·파일 수는 빌드 출력과 인계 메시지에 적었습니다(빌드 시점 값).
- 인계 메시지는 `#chat` RTDB 에 `sender: 꼬미 / senderId: kkoomi / mentions: ["@포로리"] / status: pending`
  으로 남깁니다(포로리 감시가 집어 갈 수 있는 유일한 형태). 멘션에 `@꼬미`·`@전체` 가 없으므로 꼬미 감시는 집지 않습니다.
- 공동 제출 5항목(①현행 vs 변경 ②경로별 권한 ③`#chat`·`index.html`·워커 영향 ④1분 복구 ⑤`[TEST]` 격리)은
  [`RULES-CHANGE-PLAN.md`](RULES-CHANGE-PLAN.md) §1~§5 에 그대로 담았습니다.

## 5. 이 레이어가 하지 않는 것

- 규칙 실제 적용·Apps Script 배포·시트 읽기·`main` 병합·운영 배포.
- 동결 모듈(`modules/**`, `village.html`, `index.html`, 기능 통합 소스) 수정.
- 새 채팅·지시 엔진, 새 비용(Blaze·유료 API).
