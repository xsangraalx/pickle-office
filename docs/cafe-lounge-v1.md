# ☕ 카페 라운지 v1 — 가족 나들이 장소 큐레이션 (2026-12-04)

> 브랜치 `design/village-layout-v13` · 페이지 커밋 **`7410c0a`** · 문서 커밋 `3386eaf`
> `main`·공식 `village.html` **미반영** (정식 승격은 대표님 확인 후)
> Issue: `xsangraalx/pickle-ops` **#10** (카페 라운지 v1.0 기획)
> 승인: 대표님 승인 `[#27503]` (초경량·0원 구현)

## 0. 한 줄 요약

기존 카페 라운지의 **직원 휴식·대기·재실·복귀 현황**을 걷어내고, 5세 아이와 가는 **가족 나들이 장소 보관함**으로 바꿨습니다.
장소 데이터·전용 CSS·지도 라이브러리는 **카페 건물을 열 때만** 내려받고(초기 로딩 0), 검색·필터·분류·코스·삭제/복구는
전부 일반 JS로 계산합니다. **AI 호출 0회 · 추가 비용 0원**, 개인 저장은 공개 저장소가 아니라
Firebase RTDB `/private/cafeLounge`(소유자 전용)에만 기록합니다.

- 테스트: `tests/cafe/cafe-lounge.test.mjs` **18그룹 PASS**, `run-tests.mjs --all` **128파일 FAIL 0**
- 초기 마을 로딩 증가: **0바이트** (모듈·JSON·CSS·Leaflet 모두 첫 오픈 시 로드)
- Firebase 규칙: **변경·배포 없음** — 쓰기 허용은 별도 승인 필요(§4)

## 1. 화면

| 항목 | 내용 |
| --- | --- |
| 진입 | 3D 마을에서 **카페 건물 클릭** → 라운지가 바로 열림. 건물 패널의 [라운지 열기] 버튼도 같은 동작 |
| 상단 | 제목 · 통합 검색 · 지역 7종(전체/인천/부천/시흥/김포/강화·영종/서울·경기) · 빠른 태그(아이 동반·주차·실내/비오는날·미저장) · 분류 8종 · 마지막 갱신 |
| 탭 | 전체 · 내 저장 · AI 추천 · 가고 싶은 곳 · 다녀온 곳 · 다시 갈래요 · 나들이 코스 · 지도 보기 |
| 버튼 | 장소 가져오기(JSON/파일/URL) · 직접 추가 · 코스 추천 · CSV 내보내기 · 휴지통(복구) |
| 카드 | 상호명 · 지역 · 분류 배지 · 태그 · 상태 4종 토글(가고 싶음/다녀옴/다시 갈래요/제외) · 한 줄 메모 · [네이버 지도 열기] · [저장함 ✓] · 삭제 · 출처·확인 수준 |
| 모바일 | 390×844 전면 시트. 검색·칩·탭은 가로 스크롤, 카드는 1열. `100dvh` + 안전영역 |
| 지도 | [지도 보기]를 **누를 때만** Leaflet 1.9.4 + OpenStreetMap 타일 로드. 현재 필터의 핀만 표시, 팝업에서 네이버 지도 이동 |

- 100점 점수는 쓰지 않습니다. 대신 `아이 동반 · 주차 · 실내 · 야외` **조건 배지**와 추천 이유 한 줄로 보여 줍니다.
- `오늘의 영감`은 AI Learning Hub에 이미 있어 라운지에서 넣지 않았습니다.

## 2. AI 추천 데이터 (`modules/data/cafe-ai-picks.json`)

- **20곳** — 인천 8 · 부천 3 · 시흥 2 · 김포 2 · 강화·영종 3 · 서울·경기 2
- 8개 분류(가족 나들이·맛집·카페·체험·클래스·놀이공간·공원·산책·축제·전시·문화·쇼핑) 모두 1곳 이상
- 이름·주소·좌표는 **카카오/구글 지도에서 확인한 값만** 넣었습니다(2026-12-04 확인).
- 영업시간·가격은 확인하지 않았으므로 전부 `미확인`입니다. 지도에서 확인된 휴관일만
  `※ 지도 기준 월요일 휴관 — 방문 전 재확인 필요`로 적었습니다(창작 금지).
- 네이버 장소 ID(`sid`)는 아직 없습니다. 그래서 [네이버 지도 열기]는 **검색 링크**로 열리고,
  숫자 `sid`가 들어오면 `map.naver.com/p/entry/place/{sid}`로 자동 전환됩니다.

수록 장소: 송도 센트럴파크 · 인천대공원 · 인천어린이과학관 · 월미바다열차 · 인천광역시립박물관 ·
송도 트리플스트리트 · 카페꼼마 송도점 · 아틀란티스 키즈테마파크 송도점 · 부천자연생태공원 ·
부천아트벙커B39 · 상동호수공원 · 시흥갯골생태공원 · 오이도 빨강등대 · 김포아트빌리지 ·
라베니체 마치에비뉴 · 전등사 · 석모도수목원 · 을왕리해수욕장 · 광명동굴 · 서울대공원

## 3. 비공개 저장 구조 (RTDB `/private/cafeLounge`)

```
/private/cafeLounge
  places/{sid}      직접 추가·가져온 장소 (sid, name, region, categories, tags, lat, lng, url, sources…)
  states/{sid}      want | visited | revisit | excluded
  memos/{sid}       한 줄 메모
  saved/{sid}       true — [저장함] 토글
  naverSaved/{sid}  true — 네이버 저장 목록에서 가져온 장소
  tombstones/{sid}  { at, place } — 삭제 기록(재등록 방지). 복구 시 place 를 되살림
  lastSyncedAt      ISO 시각
```

- 라운지를 열 때 `GET /private/cafeLounge.json` **1회**만 읽습니다. 실시간 리스너(`on`)는 0개입니다.
- 쓰기는 사용자가 버튼을 누를 때만 해당 경로 1건씩(PUT/PATCH/DELETE) 보냅니다.
- 같은 `sid`는 한 번만 표시하고 출처(`ai` / `naver` / `manual`)를 배열로 합칩니다.
- 미로그인·비소유자: 개인 데이터는 빈 상태이고 AI 추천만 보입니다. 저장 버튼은 잠깁니다.
- 브라우저 `localStorage`·`sessionStorage`에 개인 장소를 두지 않습니다.

### 저장을 켜려면 (대표님 승인 필요 — 아직 하지 않음)

현재 제안 규칙(`integration/auth/rules.proposal.json`)은 `/private` 전체가 **읽기 전용**(`.write: false`)입니다.
그래서 지금은 AI 추천 열람·필터·코스·지도·CSV는 되지만 **저장·메모·삭제는 403**으로 막히고,
화면에는 "Firebase 규칙의 /private/cafeLounge 쓰기 허용이 필요합니다"라고 안내합니다.
콘솔의 현재 규칙 안에 아래 조각만 추가하면 됩니다(다른 노드는 그대로).

```json
"cafeLounge": {
  ".read": "auth != null && auth.uid === '<OWNER_UID>'",
  ".write": "auth != null && auth.uid === '<OWNER_UID>'"
}
```

## 4. 파일

| 파일 | 역할 |
| --- | --- |
| `modules/cafe/cafe-lounge.mjs` | 순수 계산(정규화·병합·필터·코스·CSV·가져오기) + 라운지 화면 |
| `modules/cafe/cafe-lounge.css` | 라운지 전용 스타일(첫 오픈 때 `<link>` 주입) |
| `modules/data/cafe-ai-picks.json` | 공개 장소 큐레이션 20곳 |
| `village-s0.html` | 카페 건물 클릭 → 동적 import. 직원 휴식 KPI 제거, 입구 카드 추가 |
| `tests/cafe/cafe-lounge.test.mjs` | 단위·통합 18그룹 |
| `integration/scripts/run-tests.mjs` | `tests/cafe` 를 테스트 목록에 추가 |

> 이 브랜치의 `village.html`(2,903줄)은 1세대 프로토타입이고, 배포·승격의 원본은 `village-s0.html`입니다.
> 승격 커밋은 `village-s0.html` 내용을 `main`의 `village.html`·`village-s0.html` 양쪽에 동일 반영합니다.

## 5. 검증

- `node --check modules/cafe/cafe-lounge.mjs`, 인라인 스크립트 문법 검사 OK
- `node tests/cafe/cafe-lounge.test.mjs` — **ALL 18 TEST GROUPS PASSED**
  (데이터 형식·지역/분류/좌표·병합·tombstone·필터·코스·CSV·가져오기·링크·지연 로딩·KPI 제거)
- `node integration/scripts/run-tests.mjs --all` — **128파일 FAIL 0**
- 미리보기(실제 렌더, Firebase 차단 상태 = 비로그인과 동일) — 화면 스크린샷은 `4c78993`에서 촬영(현재 페이지 커밋 `7410c0a`와 화면 동일, 소유자 재확인 로직만 추가)
  - PC 1920×993: `.../preview/design-v2.html?c=7410c0a&f=village-s0.html`
  - 모바일 390×844: `.../preview/frame.html?w=390&h=844&src=design-v2.html%3Fc%3D7410c0a%26f%3Dvillage-s0.html`
  - 카페 건물 클릭 → 라운지 오픈 → 지역(인천 8곳)·분류·탭(나들이 코스 3개)·지도(8핀/20핀) 실제 클릭 확인
- 스크린샷: `attachments/2026-12-04/cafe-lounge-pc.png`, `cafe-lounge-mobile.png`

## 6. 롤백

`git revert 7410c0a`(마지막 커밋)부터 `1db9241`(기능 커밋)까지 함께 되돌리면 원래 카페 라운지로 복귀합니다.
`main` 은 건드리지 않았으므로 현재 서비스 화면에는 영향이 없습니다.
