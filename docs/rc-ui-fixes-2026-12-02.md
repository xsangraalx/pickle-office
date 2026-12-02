# RC 실사용 개선 3건 + FINAL-G03 수익 금액 오류 (2026-12-02)

`#chat` 대표님 지시 2건을 `feature/village-final-integration`에서 처리한 기록입니다.
공식 `village.html`·`index.html`과 수익 시트·수식은 **건드리지 않았습니다**. 값만 읽습니다.

## 1. FINAL-G03 — 수익 금액 0건 전달 오류

| 항목 | 이전 | 지금 |
| --- | --- | --- |
| 시트 읽기 | `gog --readonly sheets get` (기본 `FORMATTED_VALUE`) → `39,599원` 문자열 | `--render UNFORMATTED_VALUE`로 숫자 원본 (`read-only-provider.mjs` `sheetsGet(id, range, {render})`, `readers.mjs readRevenue`) |
| 금액 파서 | `원`·쉼표·공백 거부 → `INVALID_AMOUNT` 85건 · 유효 레코드 0건 | `원`·`₩`·쉼표·공백(NBSP 포함)을 벗겨 읽음 (`modules/data/revenue.mjs` `amount()`) |
| 못 읽은 값 | 조용히 사라져 0건처럼 보임 | 기록을 만들지 않고 `INVALID_AMOUNT` 사유 + `invalidAmounts`·`amountStatus`(`recorded`/`partial`/`error`)로 남김 |
| 연결 상태 | `connected`(값 0건) | 금액을 못 읽으면 `partial` + `AMOUNT_PARSE_FAILED` — **0원으로 표시하지 않음** |
| 나머지 2건 | — | `pickle-ops` 하드코딩·`legacyGroups` 행번호는 출시 후 과제로만 기록(이번 범위에서 미수정) |

새 회귀 검사 `tests/real-data/revenue-amounts.test.mjs` (10그룹) — 원·쉼표 파싱, 0건 재현, 연동 오류 표시, `--render` 인자.

## 2. 실시간 지시창 — 카톡식 최신 메시지 우선

- 메시지는 과거→최신(위→아래) 그대로. 최초 진입·새로고침·탭 열기·전송·답변 수신 시 **최신으로 자동 스크롤**.
- 위로 스크롤해 과거 대화를 읽는 중에는 끌어내리지 않고 **'새 메시지 N' 배지**를 띄웁니다. 누르면 최신으로 이동.
- 입력창(`.vd-compose`)은 패널 하단 고정(sticky). 로그만 스크롤합니다.
- 부드러운 스크롤이 막힌 웹뷰·헤드리스에서도 바닥에 닿도록 320ms 뒤 한 번 더 맞춥니다(사용자가 그 사이 올렸으면 건드리지 않음).

## 3. 좌측 마을 탐색 패널

- 목록+미니맵을 한 스크롤 영역(`.p-scroll`)에 두고 **목록에 높이를 먼저** 줍니다. 미니맵은 206px(모바일 186px, 낮은 화면 168/140px).
- 행 여백 축소(건물 행 7px→4px, 구역 머리 9px→6px, 아이콘 22→18px)로 PC 1920에서 **10개 건물·직원 6명이 스크롤 없이** 한눈에 들어옵니다.
- 캐릭터 클릭(`selectBuilding`)·미니맵 클릭 배선은 그대로.

## 4. 로그인 상태 안내 문구

- 허용 계정으로 로그인(`allowlist_fallback`)하면 상단은 "대표님(로그인 계정)으로 전송"인데 하단에 "소유자 계정 확인 전"이 남아 있었습니다. **그 문구만 제거**(설정 패널 표기는 "허용 계정 · 확인됨").
- 검증은 그대로입니다 — `authenticated`·`authorize()`·`ownerMode=not_owner` 차단, `authorUid` 필수, 전송 버튼 비활성 조건 모두 유지.

## 검증 (2026-12-02)

```
node integration/scripts/run-tests.mjs --all                       # 97 files, exit 0
node tests/real-data/revenue-amounts.test.mjs                      # 10/10
node tests/integration/village-rc-ui.test.mjs                      # 21/21
node integration/message-security/scripts/check-privacy.mjs        # 105 files, 0 violations
node integration/live-readiness/scripts/check-privacy.mjs          # 111 files, 0 violations
node integration/access-control/scripts/check-privacy.mjs          # 86 files, 0 violations
node integration/message-security/scripts/build-rules-final.mjs --check  # 생성기와 일치
```

실화면(headless Chromium 131, 127.0.0.1 사본 + 가짜 `/messages`) 측정:

| 화면 | 결과 |
| --- | --- |
| PC 1920×1080 | 패널 294×922, 내용 832(스크롤 불필요), 건물 10행 · 미니맵 206px 한 화면 / 지시창 22건 최신 위치(scrollTop 537/537) |
| 모바일 390×844 | 패널 340×676, 내용 749(패널 전체 스크롤), 건물 10행 / 지시창 최신 위치(612/612), 입력창 하단 고정(y=764) |
| 과거 대화 중 새 메시지 | 자동 스크롤 없음 + '새 메시지 1' 배지 표시 |
| 배지 클릭 | 최신으로 이동, 배지 사라짐 |
| 새로고침 후 | 최신 메시지부터 표시 |
| 콘솔 오류 | 0건 |
