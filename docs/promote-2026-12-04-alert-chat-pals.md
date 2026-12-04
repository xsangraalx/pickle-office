# 완료 3건 main 승격 — 알림센터 v2 · 채팅 사진/답장 · PAL-01 (2026-12-04)

> 승인: 대표님 `#chat` `-P80G6ta9b1AX9ZHcfJE` — "승격시켜줘" (2026-12-04 22:35 KST)
> 직전 공식 `main`: **`3d98a60`** (커스텀 NPC 병합 이후)
> 진행: 뭉치 (운영지원실) — 새 worktree `/workspace/repos/wt-promote-all` 에서 통합

## 1. 올라간 것

| # | 브랜치 (커밋) | main 반영 방식 | main 커밋 |
| --- | --- | --- | --- |
| 1 | `feature/notification-center-v2` (`257d157`) | `git merge --no-ff` | `e841dac` |
| 2 | `feature/chat-image-and-reply` (`76bd21f`) | `git merge --no-ff` | `7441a13` |
| 3 | `feature/village-pals` (`5cb95ee`) | **`git merge` 대신 `[PAL-01]` 블록 이식** (계보가 `design/village-layout-v13` 이라 전체 병합 금지 — Issue #11·`docs/village-pals.md` 절차) | `7d4fac9` |

- `village.html` · `village-s0.html` 은 세 건 모두 반영된 뒤에도 **바이트 동일**(`village-s0.html` 내용을 `village.html` 에 같이 넣음).
- `custom-local-npc`(`4bc0172`)·마감센터·직원현황 등 기존 main 기능은 건드리지 않음(병합 충돌 0건).

## 2. 검증 (승격 직전, worktree 실측)

| 검사 | 결과 |
| --- | --- |
| `node --test tests/` | 14/14 PASS (기존 11 + 신규 팔 검사 2 + 알림센터 1) |
| `node tests/integration/pal-geometry.test.mjs` | 46/46 PASS |
| `node tests/integration/village-layout.test.mjs` | 80/80 PASS |
| `node tests/notifications/notification-center.test.mjs` | 19/19 PASS |
| `python3 tests/chat-thread/test_index_chat.py` | 17/17 PASS |
| `python3 tests/chat-thread/test_village_thread.py` | 25/25 PASS |
| `node tests/notifications/browser-qa.mjs` (PC 1440×900·모바일 390×844, 모의 RTDB) | 38/38 PASS · 콘솔 오류 0 |
| 통합 헤드리스 QA (`village.html`·`village-s0.html`·`preview/chat-thread-check.html`, 접근 게이트 스텁·Firebase 차단) | 15/15 PASS — PAL 3마리 화면 안(PC x 0.59~0.61 / 모바일 x 0.62~0.65), 알림센터 다섯 탭, 사진·답장 자체 점검 18/18, 콘솔·페이지 오류 0 |

## 3. 배포 후 대표님 확인 부탁

1. **실제 로그인 상태**에서 ① 피클이 사진으로 보낸 답변이 말풍선에 보이는지 ② 말풍선을 길게 눌러 답장 → 인용 박스가 이어지는지.
2. 알림센터 벨 → 다섯 탭(전체·알림·승인·마감·수신함). 승인·마감은 로그인해야 채워집니다.
3. AI 마을 입구 광장 동쪽 잔디의 피카츄·디그다·또가스(`?pals=0` 으로 잠깐 숨겨 비교 가능).

## 4. 남은 콘솔 작업 1회 (대표님)

`/officeData/notificationState` 쓰기 규칙 한 줄 — 넣기 전에는 알림 읽음·숨김이 **그 기기에만** 저장되고 화면에도 그렇게 적힙니다. 규칙 사본은 `docs/rtdb-rules.json`.
운영 업로더(`pickle-ops` 의 `push_rtdb.py`)에도 `notificationState`·`weeklyScheduleHidden` 보존 단계가 필요합니다(이 저장소 사본에는 반영됨).

## 5. 되돌리기

```bash
git fetch origin main
git checkout main && git pull
git revert --no-edit 7d4fac9   # PAL-01 만
git revert --no-edit 7441a13   # 채팅 사진·답장
git revert --no-edit e841dac   # 알림센터 v2
git push origin main
```

- 세 건은 서로 독립적이라 필요한 것만 되돌려도 됩니다(PAL-01 은 `village.html`·`village-s0.html` 같은 파일을 건드리므로 알림센터와 함께 되돌릴 때는 역순으로).
- 승격 전 상태로 통째로: `git reset --hard 3d98a60 && git push --force-with-lease origin main`.
