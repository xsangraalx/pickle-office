# FINAL-K02 — 통합 적용 지침 (규칙안은 꼬미 단일안을 씁니다)

기준: `feature/village-final-integration` · 2026-12-02 · 포로리
**상태: 제안(PROPOSAL). Firebase 콘솔에 반영하지 않았습니다. 반영은 대표님 승인 후 단일 담당자(포로리)가 합니다.**

## 0. 결론 — 규칙안은 하나입니다

| 역할 | 파일 |
| --- | --- |
| **단일 규칙안(전체 규칙)** | [`docs/rtdb-rules-village-final.json`](../../../docs/rtdb-rules-village-final.json) · 생성기 [`integration/message-security/rules-final.mjs`](../../message-security/rules-final.mjs) |
| 근거 문서(위협 모델·경로별 권한·레거시 정책) | [`docs/message-security-final.md`](../../../docs/message-security-final.md) |
| 화면 패치(미적용) | [`integration/message-security/patches/0002-chat-author-uid-boss-only.patch`](../../message-security/patches/0002-chat-author-uid-boss-only.patch) |
| 이 문서 | 위 단일안을 **화면·워커 실행 경로에 붙일 때** 확인할 것 |

- K01(`live-readiness/rules.mjs`)의 필드 표를 그대로 가져다 쓰고, K02 가 바뀌는 필드(`sender`·`senderId`·`status`·`text`)와 새 필드(`authorUid`)만 덮어씁니다 → 두 규칙안이 갈라지지 않습니다.
- 부모 `/messages/.write` 는 **`false`**, 쓰기는 `/messages/$msgId` 로만. 업무 상태 6필드(`status`·`retryCount`·`retriedAt`·`errorReason`·`assignedTo`·`completedAtISO`)만 필드 단위 `.write` 로 허용 3계정에 열립니다.
- 브라우저 작성은 `senderId:'boss'` + `sender:'대표님'` + `authorUid === auth.uid` 하나뿐입니다. AI 직원 발신·회신은 서비스 계정 워커 경로입니다.
- `sender`↔`senderId` 짝은 **스키마 정합성 검사**일 뿐 인증이 아닙니다. 인증 축은 `authorUid` 하나입니다.

## 1. 라이브 데이터 (2026-12-02 10:38 KST 읽기 전용 실측)

| 항목 | 값 | K02 이후 |
| --- | --- | --- |
| `/messages` 전체 | **364건** | 그대로 |
| `authorUid` 있는 글 | **0건** | 레거시 정책(아래) |
| 대표님 글(boss) | 165건 | 레거시 정책 `browser_boss` — 허용 3계정이 업무 상태·본문 유지 가능 |
| 직원·답장 | 199건(답장 184) | 본문·삭제 불가, 상태 필드만 가능 |
| 진행 중 | pending 1 · working 3 | 상태 전이표 안에서만 |

## 2. 화면·워커에 미치는 영향 (이번 통합에서 확인한 것)

| 대상 | 영향 | 조치 |
| --- | --- | --- |
| **AI Village** (`village-s0.html` → `js/village-final.js`) | 이미 `authorUid` 포함·계약 검사·`boss` 고정 | **이번 통합에 반영 완료** |
| `index.html` 보내기 | `authorUid` 없으면 403 (`AUTHOR_UID_REQUIRED`) | 패치 `0002` 가 `authorUid` 추가 |
| `index.html` `말하는 사람` 선택 | 직원 이름 발신 403 | 패치 `0002` 가 선택기 숨기고 `boss` 고정 |
| `index.html` 대화 전체 삭제 | 부모 `.write` 제거로 403 | 패치 `0002` 가 버튼 숨김·안내 |
| `index.html` 재시도·수정 | 자기 글·레거시 대표님 글 통과, 직원 답장 본문 수정 403 | 그대로 |
| 워커(서비스 계정) | 규칙 우회 — 영향 없음. 만든 글은 `authorUid` 없음(직원 글 = 보호 대상) | 그대로 |

- 패치 `0002` 는 `git apply --check` 통과(이 브랜치 `index.html` 기준). **적용하지 않았습니다.**
- 패치 순서: **화면 패치 배포 → 규칙 게시**. 반대로 하면 그 사이 `#chat` 보내기가 403 입니다.

## 3. 검증

| 검사 | 결과 |
| --- | --- |
| `tests/message-security/*` (꼬미 5파일) | **54 그룹 통과** (이 브랜치에서 그대로 실행) |
| `tests/integration/village-live-contract.test.mjs` | **16/16** — 화면이 만든 지시가 `authorize(op:'create')` 를 통과, 직원 발신·UID 위조·남의 글 삭제·전체 삭제 거부, 레거시 정책 일치 |
| `node integration/scripts/run-tests.mjs --all` | **84파일 exit 0** |
| `node integration/live-readiness/scripts/check-privacy.mjs` | 0 위반 |
| `docs/rtdb-rules-village-final.json` ↔ 생성기 | `build-rules-final.mjs --check` 로 드리프트 고정(꼬미 테스트 RF-03) |

## 4. 적용 순서 (승인 후, 단일 담당자)

1. `integration/message-security/patches/0002-chat-author-uid-boss-only.patch` 적용 → 대시보드 검수·배포.
2. 규칙 전체 백업(`downloads/`, 저장소 커밋 금지).
3. 콘솔 규칙을 `docs/rtdb-rules-village-final.json` 으로 교체, `<ALLOWED_EMAIL_1..3>`·`<OWNER_UID>` 는 콘솔에서만 실제 값으로.
4. 게시 → 확인: 신규 200 / 자기 글 수정·삭제 200 / 남의 새 글 403 / 레거시 대표님 글 상태 PATCH 200 / 직원 답장 본문·삭제 403 / 전체 삭제 403 / 비로그인 401.
5. 문제 시 2)의 백업 붙여넣기로 1분 복구.
