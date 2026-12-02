# 메시지 보안 최종안 (FINAL-K02) — 사용법

`/messages` 의 부모 쓰기 상속을 끊고 `authorUid` 소유권을 세우는 **규칙안·검증기·화면 패치**입니다.
동결 모듈(`integration/live-readiness`, `integration/access-control`, `modules/**`, `index.html`)은 건드리지 않았습니다.
`index.html` 패치는 **파일로만** 준비되어 있고 적용되지 않았습니다.

| 파일 | 역할 |
| --- | --- |
| `rules-final.mjs` | 규칙 생성기 + 같은 규칙의 로컬 판정기(`authorize`) + 레거시 분류(`auditLegacy`) |
| `rule-simulator.mjs` | 생성된 규칙 문자열을 그대로 평가하는 규칙 시뮬레이터(`data.parent()` 포함) |
| `execution-path.mjs` | 감시기 수신·중복 방지 조건을 코드로 고정(개별·복수·전체) |
| `scripts/build-rules-final.mjs` | `docs/rtdb-rules-village-final.json` 생성 / `--check` 드리프트 검사 |
| `scripts/compare-rules.mjs` | 콘솔 백업 JSON 과 규칙안의 노드 키 대조(넣기 전 필수) |
| `scripts/check-privacy.mjs` | 새 폴더 포함 프라이버시 게이트 |
| `patches/0002-chat-author-uid-boss-only.patch` | `index.html` 최소 패치(적용 안 함) |

## 명령

```bash
node integration/message-security/scripts/build-rules-final.mjs            # 규칙안 갱신
node integration/message-security/scripts/build-rules-final.mjs --check    # 낡았으면 exit 1
node integration/message-security/scripts/build-rules-final.mjs --legacy=read_only --author-uid=optional
node integration/message-security/scripts/compare-rules.mjs secrets/rtdb-rules-before-YYYYMMDD-HHMM.json
node integration/message-security/scripts/check-privacy.mjs
node tests/message-security/rule-simulator.test.mjs   # 규칙 문자열 검증(V1~V16)
node integration/scripts/run-tests.mjs --all
```

## 지켜야 할 순서

1. **화면 패치 먼저** — 규칙이 `authorUid` 없는 글을 거부하므로, 규칙을 먼저 넣으면 `#chat` 전송이 전부 403 이 됩니다.
2. 콘솔 규칙 전체 백업 → `compare-rules.mjs` 로 노드 누락 확인 → 규칙 게시.
3. 문제 시 백업 JSON 을 붙여 넣고 게시(1분 내 복구).

설계·호환성·검증 표는 [`docs/message-security-final.md`](../../docs/message-security-final.md) 에 있습니다.
