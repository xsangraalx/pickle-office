# FINAL-K01 · AI Village 실제 운영 연결 준비 (라이브 준비 레이어)

동결 개발분(`feature/village-data-integration @ 12608d3`, `feature/master-integration @ fe0ee28`,
`feature/village-access-control @ b591326`, `feature/village-functional-upgrade @ 55aae5c`)을 **고치지 않고**,
실제 운영에 붙이기 직전까지 준비한 검증·규칙안·연결 모듈입니다.

기준: 브랜치 `feature/village-live-readiness` (부모 `55aae5c`) · 2026-12-02 · Node v20.18.1 · **추가 비용 0원**

## 상태

| 항목 | 상태 | 문서 |
| --- | --- | --- |
| P0 업무 지시·회신 (개별·복수·전체, 중복·오대상·중복 답장 방지) | 준비 완료 · 규칙 적용 전 | [`docs/CHAT-DIRECTIVE-FLOW.md`](docs/CHAT-DIRECTIVE-FLOW.md) |
| P0 운영 인증·보안 (허용 3계정, `/messages` 필드 검사, `/village`·`/private`·`/officeData` 최소 권한) | 규칙안·검증 완료 · **미적용** | [`docs/RULES-CHANGE-PLAN.md`](docs/RULES-CHANGE-PLAN.md) · [`docs/APPROVALS.md`](docs/APPROVALS.md) |
| P1 실제 데이터 연결 (블로그·CRM·수익·만다라트·주식수익률) | 정적/모의 검증 완료 · 시트 읽기 승인 대기 | [`docs/LIVE-READINESS.md`](docs/LIVE-READINESS.md) §3 |
| 라이브 감사(읽기 전용) | 완료(2026-12-02) | [`docs/AUDIT-2026-12-02.md`](docs/AUDIT-2026-12-02.md) |

**아직 하지 않은 것**: Firebase 콘솔 규칙 변경, Apps Script 배포, 실제 시트 읽기, `main` 병합.
모두 [`docs/APPROVALS.md`](docs/APPROVALS.md) 의 승인 뒤에만 합니다.

## 파일

| 경로 | 역할 |
| --- | --- |
| `contract.mjs` | `/messages` 계약 상수·검사·수신 대상·중복 키·상태 전이·묶음 감사 |
| `chat-bridge-live.mjs` | 기존 `createChatDirectiveBridge` 위에 집기·시작·답장·마감 안전 규칙 |
| `rules.mjs` | 규칙안 생성기 + **같은 표**의 로컬 검사기(드리프트 없음) |
| `rules/live-readiness-rules.proposal.json` | 콘솔에 **추가**할 규칙 조각(생성물) |
| `rules/messages-write-scope.proposal.json` | **FINAL-K02** — 부모 `/messages/.write` 를 없애고 `$msgId`(작성자 `authorUid`)로 내리는 규칙안(생성물) |
| `docs/FINAL-K02-WRITE-SCOPE.md` | 위 규칙안의 현행 vs 제안·영향·적용 순서 |
| `patches/0002-index-authorUid.patch` | `index.html` 보내기에 `authorUid` 를 더하는 2줄 패치(**미적용**) |
| `scripts/prepare-pages-preview.sh` | GitHub Pages RC 테스트용 `preview-rc1/` 생성(커밋·푸시 안 함) |
| `patches/0001-chat-auth-fail-closed.patch` | 화면 해시 검사 fail-closed 패치(**미적용**) |
| `scripts/verify-live-gate.mjs` | 비로그인 401/401/200 기준선 확인 |
| `scripts/audit-live-messages.mjs` | 라이브 `/messages` 감사(읽기 전용, 본문 미출력) |
| `scripts/check-index-auth.mjs` | `index.html` 허용 목록·잠금·쓰기 경로 정적 검사 |
| `scripts/check-privacy.mjs` | 기존 검사기 재사용 + 새 폴더 프라이버시 게이트 |
| `scripts/build-rules-proposal.mjs` | 규칙안 JSON 생성·드리프트 검사 |
| `scripts/build-package.mjs` | 포로리 인계 ZIP + SHA-256 |

## 실행

```bash
node integration/scripts/run-tests.mjs --all          # 전체(라이브 준비 테스트 포함)
node integration/live-readiness/scripts/check-privacy.mjs
node integration/live-readiness/scripts/check-index-auth.mjs
node scripts/live-readiness/verify-live-gate.mjs
node integration/live-readiness/scripts/build-rules-proposal.mjs --check
node integration/live-readiness/scripts/build-package.mjs
PICKLE_RTDB_AUTH=/path/to/service-account.json node scripts/live-readiness/audit-live-messages.mjs
```

## 원칙

- **새 채팅·지시 엔진 없음** — 기존 `/messages`·Office 스토어·`rtdb.py` 그대로.
- **원문 불변** — 집기·회신은 patch 객체만 만들고 원문 메시지를 고치지 않습니다(이력 보존).
- **없으면 만들지 않음** — 데이터가 없으면 `not_connected`/`null`/`미연결`, 수치 추정 금지.
- **화면 숨김은 인증이 아님** — 최종 차단은 RTDB 규칙. 허용 계정·소유자 범위를 규칙으로 고정합니다.
- **공개 저장소에 비공개 값 없음** — 이메일은 자리표시자, 시트 ID·키·본문 0건(프라이버시 게이트).
