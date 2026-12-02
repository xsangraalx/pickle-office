# 포로리 인계 — FINAL-K02 메시지 보안 최종안 (R2 기준)

인계자: 꼬미 · 2026-12-02 · 브랜치 `feature/village-message-security-final`
대상: 포로리(@pololi6) 님의 개인 비서 · 채티 검수: **R1 조건부 PASS · 인계 승인 · CLOSE 판정 완료**

---

## 0. 한 줄

`/messages` 부모 쓰기를 닫고 `$msgId` 로 내려 **작성자(`authorUid`)** 에 묶는 단일 규칙안입니다.
브라우저는 **재시도 요청만** 쓸 수 있고, 실행 상태는 워커 전용입니다.
**적용 전에 화면 패치가 먼저** 나가야 `#chat` 이 멈추지 않습니다.

## 1. 커밋·파일

| 항목 | 값 |
| --- | --- |
| 브랜치 | `feature/village-message-security-final` |
| 본작업 | `50f7523` — K02 단일 규칙안·소유권·레거시 |
| R1 보완 | `71938b7` — 상태 권한 축소·read_only·시뮬레이터·발신경로 |
| R2 | `0fa5f40` — 삭제 상태 분리(`received` 제외·선점 확인) + 인계 문서 |
| 규칙안 | `docs/rtdb-rules-village-final.json` (전체 규칙) |
| 생성기·판정기 | `integration/message-security/rules-final.mjs` |
| 규칙 시뮬레이터 | `integration/message-security/rule-simulator.mjs` |
| 화면 패치(미적용) | `integration/message-security/patches/0002-chat-author-uid-boss-only.patch` |
| 설계 문서 | `docs/message-security-final.md` |
| 보고서 | `docs/FINAL-K02-공동검증-보고서.md` |

## 2. 지금 통합 브랜치 상태 (2026-12-02 11:50 실측)

- `feature/village-final-integration` @ `1661e3b` — `65309c9`·`50f7523` **내용 채택 완료**(조상 커밋 아님).
  핵심 3파일(규칙 JSON·rules-final.mjs·설계문서) **SHA-256 동일** 확인.
- **R1·R2 는 미반영** → 이 인계분을 얹어야 합니다.
- `js/village-final.src.js` 는 이미 `senderId:'boss'` + `authorUid` 로 POST, 재시도도 R2 형태와 일치 → **보완 불필요**.
- 다만 같은 파일 `clearAll()` 이 `DELETE /messages.json` → **R2 규칙에서 403**. Village 쪽 전체 삭제 버튼 숨김/비활성 필요.

## 3. 적용 순서 (순서 바꾸면 채팅이 멈춤)

1. **화면 패치 선행** — `patches/0002-…patch` (`index.html` 1파일, 삭제 9·추가 22줄). 지금 규칙에서도 무해.
2. 콘솔 규칙 **전체 백업** → `secrets/rtdb-rules-before-YYYYMMDD-HHMM.json`
3. `node integration/message-security/scripts/compare-rules.mjs <백업>` — 규칙안에 없는 최상위 노드 확인
4. 콘솔에 `docs/rtdb-rules-village-final.json` 의 **`rules` 안쪽만** 붙여 넣고 `<ALLOWED_EMAIL_1..3>` 치환
5. 게시 → 비로그인 `GET /messages.json` **401** · `/meta/lastMessageAt` **200** · `/village.json` **401** · `/private/mandalart.json` **401**
6. 허용 3계정 각각 로그인 → 보내기·수정·재시도·개별 삭제 / 직원 글 수정·상태 변경·전체 삭제 **거부** 확인
7. 문제 시 2의 JSON 복원(1분 내)

## 4. 반드시 먼저 확인할 것 (채티 지정)

| # | 항목 | 이유 |
| --- | --- | --- |
| 1 | 콘솔 저장 전 **`data.parent()` 호환** | 본문 잠금·재시도 부속 필드 규칙이 씁니다. 저장 거부면 아무 것도 안 바뀜 |
| 2 | 로컬 시뮬레이터와 **Firebase 공식 Emulator** 결과 구분 | 시뮬레이터는 우리 표현식만 평가. 서버 인증 아님 |
| 3 | V1~V17 실측 | `docs/message-security-final.md` §9 |

## 5. 남은 기술 위험 (운영 출시 전 필수)

1. **원자적 선점 없음** — REST `PATCH` 는 조건부가 아님. ETag 기반 조건부 쓰기(또는 조건부 PUT + 충돌 처리)와 실행 회차/선점 소유권 검증 필요.
2. **15분 재인계** — 실행이 죽어 `pending` 으로 남았을 때의 복구 장치. 정상 경로는 시작 즉시 `received` 라 중복 없음. 선점 표식(`assignedTo`)을 조건에 넣는 보강을 권고.
3. **워커 변경은 별도 승인** — 채티 CLOSE ⑤.

## 6. 꼬미가 하지 않은 것

규칙 콘솔 반영 · Apps Script 배포 · 실제 시트 조회 · `main` 병합 · 화면 패치 적용 · 실서비스 테스트 메시지 쓰기 · 동결 모듈 수정.
