# 💬 실시간 지시 — 사진 답변 표시·확대 + 카톡식 답장(인용) (2026-12-04)

- 지시: 대표님 `#chat` `-P80AQdEFnDmz_EDyyYm` (`@뭉치`)
  > "이 창에서 피클들하고 대화하는데 피클 답변이 사진인 경우는 내가 볼 수가 없네ㅡ ? 볼 수 있게 해주고
  > 대화를 국 눌렀을때 카톡처럼 대댓글로 내용을 언급하고 대화가 이어지게 해줘."
- 담당: 뭉치 (운영지원실)
- 상태: **main 반영·배포 완료** — 2026-12-04 대표님 승인(`-P80G6ta9b1AX9ZHcfJE`) 후 병합 `7441a13` ([승격 기록](promote-2026-12-04-alert-chat-pals.md))

## 산출물

| 항목 | 값 |
| --- | --- |
| 저장소 | `xsangraalx/pickle-office` |
| 브랜치 | `feature/chat-image-and-reply` (기준 `origin/main` `3d98a60`) |
| 커밋 | 구현 `ea5a852` · 수정 `86d64b6` · 계약 문서 `34a086c` — **브랜치 head 가 최신** |
| 화면 | `index.html`(`#chat`) · `village.html`·`village-s0.html`(`AI 업무 지시방` → 실시간 지시) |
| 코드 | `js/village-chat-thread.js` (**신규**, 번들을 다시 빌드하지 않고 화면에 얹는 답장·사진 층) · `js/village-final.js`(최소 패치 5곳) · `js/village-final.src.js`(소스 미러) · `js/village-final.css` |
| 계약 문서 | `docs/chat-room.md` — 「사진 답변」·「답장(인용)」 절 추가 |
| 테스트 | `tests/chat-thread/test_index_chat.py`(17) · `tests/chat-thread/test_village_thread.py`(25) · `preview/chat-thread-check.html`(브라우저 18) |

## 1. 사진 답변 — 왜 안 보였나

화면은 첨부를 `attachments[].dataUrl` 이 **`data:`로 시작할 때만** 그렸습니다.
그래서 ① 피클이 공개 주소(`url`·`src`)로 사진을 보내면 첨부가 통째로 사라졌고(본문도 없으면 메시지 자체가 목록에서 빠짐),
② 본문에 섞인 마크다운 `![](주소)` 는 글자로만 보였습니다. AI Village 쪽은 한 겹 더 있어서 사진을 눌러도
라이트박스가 `data:` 만 받아 열리지 않았습니다.

### 지금 (네 가지 길을 모두 받습니다)

| 오는 길 | 처리 |
| --- | --- |
| `attachments[].dataUrl` (base64 업로드) | 썸네일 + 누르면 크게 보기 |
| `attachments[].url` · `src` · `href` · `link` (공개 주소) | 같음 |
| 메시지 단위 `image`·`imageUrl`·`photo`·`photoUrl`·`img`·`imgUrl` / `images`·`photos`·`imageUrls` | 같음 |
| 본문 마크다운 `![](주소)` · 사진 주소만 있는 줄 | 본문에서 덜어내 말풍선 사진으로 |

- 주소는 `http(s)` · `data:image`(png·jpeg·webp·gif·avif·bmp)만. `svg`·`javascript:` 차단(XSS).
- 죽은 주소는 말풍선에서 사라지지 않고 `🖼 사진을 불러오지 못했습니다 · 새 창에서 열기` 링크로 남습니다.
- `#chat` 라이트박스에 파일명 캡션 추가, AI Village 라이트박스는 공개 주소도 열리게 수정.
- 같은 주소는 한 번만 그립니다(첨부 + 본문 중복 방지).

## 2. 답장(인용) — 카톡처럼

- **여는 방법** — 말풍선 길게 누르기(터치 450ms, 삼성 브라우저 포함 · 마우스 동일) 또는 우클릭 → `↩ 답장`.
  모든 말풍선 메타에 `↩ 답장` 버튼도 있어 키보드·PC에서 바로 됩니다.
- 입력창 위 `○○에게 답장` + 원문 미리보기(사진이면 썸네일) + `✕` 취소 배너.
- 전송 시 `replyTo`(원문 키) + `replyToSender`·`replyToSenderId`·`replyToExcerpt`·`replyToHasImage` 저장.
  (`replyTo` 이외는 화면용 예비값 — 원문이 목록(최근 200건)에 없거나 지워져도 인용 박스가 비지 않게)
- 목록의 인용 박스를 누르면 원문으로 스크롤·반짝임. 필터·검색에 가려져 있으면 전체 보기로 되돌립니다.
- AI Village 는 답장 상대의 **대상 칩을 자동으로 눌러** 주므로(예: 뭉치), 대상을 따로 고르지 않아도 전송됩니다.
- **감시 호환** — `💬 실시간 지시 감시` 는 `replyTo` 가 있어도 `@멘션` 지시를 집어 갑니다.
  그래서 인용 답장에 `@뭉치` 를 쓰면 정상 처리되고, 화면도 그 답장에 진행 상태 칩을 붙입니다.

## 3. 지킨 것 (회귀 없음)

- 텍스트 전송·📎 첨부·드래그 앤 드롭·붙여넣기·`@멘션`·수정/삭제·재시도·필터·20건 페이지·`↑ 이전 대화 더 보기`
- 2026-12-03 P0 최적화 그대로: `/meta/lastMessageAt`(13B) 선확인 → 바뀔 때만 최근 60건. 새 폴링·새 요청 없음.
- 새 저장소·새 방·Firebase Storage 없음. RTDB 규칙 변경 없음(필드는 덧붙이는 선택 필드).

## 4. 검증 (2026-12-04)

- `python3 tests/chat-thread/test_index_chat.py` → **17/17 PASS**
  - `index.html` 의 실제 채팅 스크립트를 QuickJS 로 실행(스텁 DOM) — 주소 검증(javascript·svg 차단), 마크다운·사진 줄 분리,
    URL/base64/문자열 첨부 정규화, 메시지 단위 사진 필드, 중복 제거, 120자 요약, `init()` 예외 없음
- `python3 tests/chat-thread/test_village_thread.py` → **25/25 PASS**
  - `js/village-chat-thread.js` 순수 함수 + 번들 패치(data-key·url 사진·상대 스냅숏·라이트박스) 존재·문법,
    `village.html` = `village-s0.html` 동일, 모듈 로드·캐시 쿼리
- `preview/chat-thread-check.html` (실제 출하 파일 + 가짜 RTDB, 커밋 `699efe9` 고정)
  - **모바일 390×844**: 18/18 PASS · JS 오류 0건
    메시지 4건 → 사진(공개 주소)·마크다운 사진·죽은 주소 안내 → 인용 박스 → 답장 버튼 →
    길게 누르기 메뉴 → "뭉치에게 답장" 배너(원문 미리보기·대상 칩 자동 선택) →
    전송 본문 `replyTo: -m1`·`replyToSender: 뭉치`·`replyToHasImage: true` → 내 답장 인용 박스 →
    배너 닫힘 → 인용 박스 누르면 원문 강조 → 사진 크게 보기(공개 주소) → 기존 칩·5,000자 유지
  - **PC(desktop width)**: 같은 18/18 PASS · JS 오류 0건
- `index.html` 미리보기(로그인 잠금 상태): 탭·잠금 화면·문구 정상, 새 요소가 레이아웃을 건드리지 않음.

## 5. 남은 결정 (대표님)

1. ~~`main` 승격 여부~~ — 2026-12-04 승인 후 병합 `7441a13`·배포 완료.
2. 배포 후 **실제 로그인 상태에서** 한 번 확인 부탁드립니다(미리보기는 Firebase 를 막아 실데이터로는 검증하지 못했습니다).
   특히 ① 피클이 사진을 보낸 메시지, ② 원문을 길게 눌러 답장 → 전송 후 인용 박스.
3. 피클(곰뎅·꼬미·포로리) 쪽 답장 코드는 **사진을 공개 주소로** 넣어 주세요(예:
   `attachments: [{ name, type, kind: "image", url: "https://..." }]`). base64 를 넣지 않아도 됩니다.
