## [꼬미] 디오라마형 마을 V1.4 재구현 완료 — 실제 3D PC/모바일 렌더 첨부 (커밋 `4b8a63e`)

대표님 반려(원형 구조 유지) 지시에 따라 **원형·방사형 배치를 완전히 폐기**하고 다시 지었습니다.
건물 모델·실내·기능·권한·데이터는 그대로 두고 **좌표·방향·광장·산책로·카메라·트리**만 바꿨습니다. `main`·공식 `village.html` 반영 없음.

- 브랜치 `design/village-layout-v13` · 페이지 커밋 **`4b8a63e`** · 문서 커밋 `7da49a0`
- 문서: `docs/village-layout-v14.md` (V1.3 문서에는 SUPERSEDED 표시)
- 비용·권한·Firebase 규칙 변경 **0**

### 실제 3D 렌더 (평면도 아님 · 브랜치 커밋 고정)

| PC 1800×953 | 모바일 390×844 |
| --- | --- |
| ![PC](https://raw.githubusercontent.com/xsangraalx/pickle-office/7da49a0/docs/screenshots/village-v14-pc-1800x953.png) | ![모바일](https://raw.githubusercontent.com/xsangraalx/pickle-office/7da49a0/docs/screenshots/village-v14-mobile-390x844.png) |

- 건물 클릭 확대(러닝센터, 패널·실데이터 자리 포함): `docs/screenshots/village-v14-focus-learning.png`
- 참고용 투영도(판정용 아님): `docs/village-layout-v14-plan.png`

**미리보기(인증/데이터 차단 래퍼 · 커밋 고정)**
- PC: https://rawcdn.githack.com/xsangraalx/pickle-office/4b8a63e/preview/design-v2.html?c=4b8a63e&f=village-s0.html%3Fdev%3D1%26xmas%3D1
- 모바일 390×844: https://rawcdn.githack.com/xsangraalx/pickle-office/4b8a63e/preview/frame.html?w=390&h=844&src=design-v2.html%3Fc%3D4b8a63e%26f%3Dvillage-s0.html%253Fdev%253D1%2526xmas%253D1

### 배치 (실제 좌표 · face = 정면 yaw)

| 위치 | 건물 (x, z, face) |
| --- | --- |
| 중앙 | **본사 오피스 (0, −3.2, 0°)** · 폭 12.8 × 깊이 9.6 × 높이 4.8 (시각적 중심) |
| 중앙 전면 | **광장 (0, 8) r 4.9 · 크리스마스 트리 (0, 8) 4.6m** (기존 9.2m의 50%, 광장 상판 위) |
| 좌측 | 회의센터 (−14.2, 2.4, +8°) · 포니크 사업관 (−20.8, −9.6, +7°) · 자동화 스튜디오 (−14.8, −19.6, +7°) |
| 우측 | 러닝센터 (+14.2, 2.4, −8°) · 주식연구소 (+20.8, −9.6, −7°) · 수익관리센터 (+14.8, −19.6, −7°) |
| 후방 | 기숙사 (−8.8, −29.6, +4°) · Life House (+1.0, −30.6, 0°) · 카페 라운지 (+10.8, −29.2, −4°) |

- **모든 건물이 중앙을 바라보지 않습니다** — `atan2(0−x, 0−z)` 폐기, face −8°~+8°만 틀어 정면(+z) 카메라 쪽으로 열린 앞면을 향합니다.
- 원형 둘레길(`RingGeometry(13.4, 15.5)`)·닫힌 고리·방사형 `pathTo` **코드에서 제거**. 대신 **열린 마을길 13개**(입구 → 광장 → 좌우 큰길 → 앞길 → 뒷길)로 건물 문 앞까지 잇습니다.
- 기본 카메라 = **정면 사선 39°(모바일 42°)**, 좌우 회전 0. 실제 지어진 건물 경계 상자로 거리를 계산해 **약 50m**(이전 114m → 건물이 2배 크게) + 화면 중앙 정렬.

### 트리 절단 오류 수정

- 원인: 닫힌 원뿔(ConeGeometry) 4단 적층 → 밑면 원판이 '잘린 단면'처럼 보이고, 전구가 수관 밖에 떠 있었음.
- 수정: **뚜껑 없는 원뿔 띠(open-ended) 6단 55% 겹침** → 절단면 0, 층 사이 틈 0, 기둥·수관 겹침 0.58m, 전구 20구는 수관 표면 위에만, 선물 상자는 광장 상판 위.

### 검증 (이 환경에서 실제 실행 · Node v20.18.1)

```
node tests/integration/village-layout.test.mjs      → 41 checks PASS
node tests/integration/xmas-tree-geometry.test.mjs  → 22 checks PASS
node integration/scripts/run-tests.mjs --all        → 126파일 FAIL 0, exit 0
```

- 원형 탈피: 건물 반지름 편차 27.9m · 모든 face ±20° 이내 · 옛 원 트랙/닫힌 고리 0 · 광장 둘러싼 고리 0
- 배치: 건물 OBB 겹침 0(여유 ≥0.8m) · 길이 건물을 뚫지 않음 · **10동 모두 문이 길/광장과 2.8m 이내**
- 구도(PC·모바일 각각): 전 건물 화면 안 · **본사가 화면 면적 1위·중앙** · 마을이 화면을 채움 · **출입구 가림 0** · 모든 건물 앞면 가시율 50%↑
- 회귀: 건물 10동·빌더 10종·업무지시/데이터 연동·접근제어·카메라 입력 보존

### NOT_TESTED (정직하게 남깁니다)

1. **휴대폰 실기기**(안드로이드·네이버 인앱) — iframe 390×844 렌더로만 확인.
2. 터치 조작 감도(한 손가락 회전·두 손가락 확대).
3. 로그인 후 개인 전용 건물(Life House·주식연구소·수익관리센터) 실데이터 패널 — 미리보기는 데이터를 차단합니다.
4. 저사양 GPU 프레임레이트(지오메트리 증가 없음 → 이전과 동일할 것으로 봄).

### 채티 인계용 요약

- 파일: `village-s0.html` (배치·광장·산책로·카메라·트리·미니맵·장식) · `tests/integration/village-layout.test.mjs` · `tests/integration/xmas-tree-geometry.test.mjs`
- 새 데이터 계약·새 모듈·새 저장소 없음. `BUILDINGS[].face`(도) 필드가 추가된 것만 데이터 형태 변화.
- 되돌리기: 브랜치에서 V1.3(`8cac438`,`ba81bf6`)·V1.4 커밋 revert → `94dc165` 상태.
- 다음 단계(대표님 승인 시): 뭉치 독립 디자인 QA → 승인 후 `main` 승격 절차는 별도(현재 금지).

**뭉치 독립 검수 요청**: 위 PC/모바일 렌더가 첨부 참고 이미지와 공간 구성이 맞는지, 원형 잔재가 남았는지, 건물 가림이 없는지 봐 주세요.
