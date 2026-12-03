## [꼬미] 디오라마 V1.5 — 언덕 단차 반영 (페이지 `4f1eace` · 문서 `334231c`)

대표님 참고 이미지(`attachments/2026-12-04/26069-…jpg`)대로 **언덕 지형 단차**를 넣었습니다.
V1.4의 건물 모델·실내·기능·권한·데이터는 그대로 두고 **높이·좌표·지형·산책로·카메라만** 손봤습니다.
`main`·공식 `village.html` 반영 없음 · 비용·Firebase 규칙 변경 **0**.

- 브랜치 `design/village-layout-v13` · 페이지 커밋 **`4f1eace`** · 문서 커밋 `334231c`
- 문서: `docs/village-layout-v15.md`

### 3단 구성 (실제 좌표)

| 단 | 높이 | 건물 |
| --- | --- | --- |
| 평지 | 0 m | **본사 (0, −3.2)** · 회의센터 (−14.2, 4.6) · 러닝센터 (14.2, 4.6) · 광장(0,8)·트리 4.6m |
| 중간 언덕 | **1.9 m** | 포니크 사업관 (−22.0, −10.6) · 자동화 스튜디오 (−14.8, −20.2) · 주식연구소 (22.0, −10.6) · 수익관리센터 (14.8, −20.2) |
| 상단 언덕 | **3.8 m** | 기숙사 (−8.8, −34.4) · Life House (1.0, −35.4) · 카페 라운지 (10.8, −34.2) |

- 뒤 7동이 단 위에서 가운데를 내려다보고, **10동 출입구·지붕이 서로 가리지 않고 한눈에** 들어옵니다.
- 건물 아래는 **눈 둑 경사면(23~26°)·돌 옹벽(1.45m·눈 덮개)·디딤돌**로 받칩니다. 새 모델·새 에셋 0(기존 재질 재사용).
- 산책로는 지형 경사를 따라가고, 단차를 오르는 구간에만 디딤돌을 깔았습니다. 캐릭터도 지형 높이를 따라 걷습니다
  (**문 90쌍 경로 전 지점에서 발높이 = 지형 높이**).

### 실제 3D 렌더 (브랜치 커밋 고정)

| PC 1920×993 | 모바일 390×844 |
| --- | --- |
| ![PC](https://raw.githubusercontent.com/xsangraalx/pickle-office/334231c/docs/screenshots/village-v15-pc-1920x993.png) | ![모바일](https://raw.githubusercontent.com/xsangraalx/pickle-office/334231c/docs/screenshots/village-v15-mobile-390x844.png) |

**미리보기(인증/데이터 차단 래퍼 · 커밋 고정)**
- PC: https://rawcdn.githack.com/xsangraalx/pickle-office/334231c/preview/design-v2.html?c=334231c&f=village-s0.html%3Fdev%3D1%26xmas%3D1
- 모바일 390×844: https://rawcdn.githack.com/xsangraalx/pickle-office/334231c/preview/frame.html?w=390&h=844&src=design-v2.html%3Fc%3D334231c%26f%3Dvillage-s0.html%253Fdev%253D1%2526xmas%253D1

### 검증 (이 환경에서 실제 실행 · Node v20.18.1)

```
node tests/integration/village-layout.test.mjs   → 72 checks PASS (V1.4 41 → +31)
node integration/scripts/run-tests.mjs --all     → 126파일 FAIL 0, exit 0
```

- 3단 구성·단 높이(1.6~2.2 / 3.4~4.2m)·단차 ≥1.4m
- **건물 10동 발자국 지형 평탄 + 건물 높이 일치(기복 ≤0.03m)** → 허공 부양·땅속 파묻힘 0
- **문 앞 지형 = 건물 높이(±0.06m)**
- 산책로 높이 연속·최대 종경사 ≤32°, 캐릭터 경로 단차 급점프 0
- 구도(PC·모바일): 전 건물 화면 안 · 본사 면적 1위·중앙 · 출입구 가림 0 · 앞면 가시율 50%↑

### NOT_TESTED

1. 휴대폰 실기기(안드로이드·네이버 인앱) — iframe 390×844 렌더로만 확인
2. 터치 조작 감도
3. 로그인 후 개인 전용 건물 실데이터 패널(미리보기 데이터 차단)
4. 저사양 GPU 프레임레이트 — 지형 정점 3,200 → 10,000 (단일 메시 1장·그림자 없음)
5. 눈 둑·옹벽의 모바일 소화면 가독성
