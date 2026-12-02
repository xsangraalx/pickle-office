# VILLAGE-ENVIRONMENT-DESIGN — STEP 1~3 기록 (2026-12-02)

`#chat` 대표님 지시 `-P7oM5IXwFmz7PbuuT8F` (`[FINAL-M01] AI Village 공간 디자인 전담 개발`)의 STEP 1~3 수행 기록.
작업자 뭉치(COO) · 기준 커밋 `f8f716c` (`feature/village-final-integration`) · 작업 브랜치 `feature/village-environment-design`.

## 0. 미리보기

| 대상 | URL |
| --- | --- |
| 디자인 미리보기(데스크톱) | `https://rawcdn.githack.com/xsangraalx/pickle-office/<SHA>/preview/design-v2.html?c=<SHA>` |
| 디자인 미리보기(390×844) | `https://rawcdn.githack.com/xsangraalx/pickle-office/<SHA>/preview/design-v2-390.html?c=<SHA>&t=DAY&v=EXTERIOR` |

`preview/design-v2.html` 은 저장소의 `village-s0.html` 을 그 커밋 그대로 불러와 렌더링하는 **검증용 래퍼**다.
브라우저가 `localhost`·`file://` 을 막고 GitHub Pages 는 `main` 만 배포하므로, 커밋 SHA 의 파일을
`raw.githubusercontent.com` 에서 받아 `<base href="rawcdn.githack.com/.../<SHA>/">` 로 상대 경로를 맞춘다.
**접근 게이트(`js/village-access-boot.js`) 한 줄만 제거**한다 — 제품 페이지의 게이트는 그대로이며,
이 래퍼는 디자인 확인 전용이다. 래퍼 자체도 제품 코드가 아니므로 기능·보안 경로에 영향이 없다.

`rawcdn.githack.com` 은 첫 접속에서 "Open the page" 확인을 한 번 요구한다(외부 CDN 안내).

## 1. STEP 1 — 기존 마을·건물 10종 전수 검수

### 1-1. 페이지 관계

| 파일 | 성격 | 내용 |
| --- | --- | --- |
| `village.html` (main, 운영) | Phase 1 초기형 | 채도 높은 색 벽 + 단순 가구. 캐릭터·주야간·접근제어 없음 |
| `village-s0.html` (이 브랜치 계열) | 통합형 | 접근제어 게이트 + 기능 업그레이드 패널 + 주식연구소 + 캐릭터 6명 + S0(주야간·품질·단면) + S1-B(리조트 마감) |

→ 디자인 개선 대상은 **`village-s0.html`** 로 정했다. 건물 ID·클릭·업무 패널·캐릭터 경로·지정석·
시간/날씨/계절 인터페이스가 모두 이 파일에 있기 때문이다.

### 1-2. 건물 10종 (기준 커밋)

| # | ID | 구조 | 마감·가구 | 지붕/조경 |
| --- | --- | --- | --- | --- |
| ① | `hq` | 2층(메자닌) 인형의 집, 동적 벽·지붕 그룹(단면 전환) | 오크 바닥, 리셉션, 라운지, CEO 데스크·서재·소파 | 평지붕(앞/뒤 2그룹), `landscape('hq')` 소나무·화단 |
| ② | `meeting` | 원형 홀(앞 120° 개방) + 유리 돔 | 원형 회의 테이블 8석, 벽면 스크린, 서가 | 돔, 원형 기단 |
| ③ | `poniq` | 사각 + 전면 유리 + 측면 진열 베이 | 화이트·핑크 쇼룸, 진열 카운터, 패킹 데스크 | `roofResort` + 어닝 |
| ④ | `automation` | 사각 + 전면 유리, 핀 스크린 | 서버랙 4, 듀얼 모니터 데스크 2, 관제 패널 | `roofResort` + 루프킷 |
| ⑤ | `revenue` | 사각 + 유리, 계단식 타워 | 대시보드 벽, 데스크 2, 미팅 테이블 | `roofResort` + 루프킷 |
| ⑥ | `learning` | 사각 + 개방 전면 | 학습 테이블 3석, 서가 3, 화이트보드, 소파 | `roofResort` + 루프킷 |
| ⑦ | `investment` | 8각 홀 + 링 지붕 | 리서치 데스크 2, 소파, 서가, 관측 돔·안테나 | 8각 링 지붕 |
| ⑧ | `cafe` | 사각 + 개방 전면 + 야외 테라스 | 바 카운터, 소파 2, 파라솔 테이블, 전구 | `roofResort` + 파라솔 |
| ⑨ | `residence` | 사각 + 이층 침대 프레임 | 침대 3, 사물함, 소파 | `roofResort` + 루프킷 |
| ⑩ | `lifehouse` | 사각 + 전면 유리, 벽난로 | 벽난로, 소파, 서재, 데크 체어 | `roofResort` + 루프킷 |

### 1-3. 공통 인터페이스(보존 대상) — 실제 확인값

- 건물 정의 10건(`BUILDINGS`), `BUILDERS` 10종, 픽 박스 10개(클릭·호버 레이캐스트)
- 카메라: `focusPoint` / `focusBuilding` / `overviewPose` / `flyTo` / `constrainCamera` / 미니맵 카메라
- 좌석·경로: `ANCHORS` **44개**, `COLLIDERS` 10, `NAV` 노드 **23**, `ACTOR_ROUTINE` 6명 24개 동선
- 환경: `TIME_PRESETS`(DAY/EVENING/NIGHT), `QUALITY`(low/medium/high), 실내 조명 리그 3,
  `applyTimePreset` / `applyFacade`(단면) / `updateDistanceFog`
- 시간·날씨·계절: `kstParts()`(Asia/Seoul), `seasonOf()`, Open-Meteo `loadWeather()` — 표시 전용, 변경 없음

### 1-4. 검수에서 확인한 문제

1. 마을이 **베이지 허공에 뜬 원판** — 바다·지평선이 없어 '리조트' 느낌이 나지 않는다(배경 전부 단색).
2. 숲이 성깁다(침엽수 26 + 활엽수 12), 산책로가 **직선 방사형**이라 자연스럽지 않다.
3. 첫 화면이 0.42초 뒤 **본사 내부로 자동 진입** — 지시한 "최초 접속 화면은 마을 전체 전경"과 다르다.
4. 본사가 **1층만 유리**이고, 바다·등대 전망이 없으며, 1층 업무석이 익명(누구 자리인지 없음).
5. 기준 상태 드로우콜 94 · 삼각형 140,906 (마을 조감, DAY/EXTERIOR, 1920×993).

## 2. STEP 2 — 변경 내용

### 2-1. 마을 전체 (`village-s0.html` 환경 섹션)

| 항목 | 이전 | 이후 |
| --- | --- | --- |
| 배경 | 베이지 허공 | **바다** — 방사형 그라디언트 1장(1 draw call), 해안 거품·잔물결, 먼 섬 실루엣 5개(병합 1메시) |
| 등대 | 없음 | **등대섬** — 바위섬·등대(14.3m)·등대지기 오두막·소나무·나무부두, 밤에 회전 쌍불빛 |
| 해안 | 없음 | 둘레 산책로(반경 40m), 바다를 보는 벤치 8·가로등 6, 선셋 데크(라운저·파라솔) |
| 숲 | 침엽수 26·활엽수 12 | 외곽 활엽수 24(instanced) 추가, 마당 관목 10, 길가 야생화 36 |
| 산책로 | 직선 박스 | **S 곡선 조각 9개 + 원형 디딤돌** (기존 `pathTo` 시그니처 유지) |
| 밤 | 가로등 점등 | + 반딧불 84(연못·숲가 4군집, 낮에는 숨김), 등대 불빛, 바다 야간 색 |
| 첫 화면 | 본사 내부로 자동 진입 | **마을 전체 전경 유지**(세로 화면은 수평선이 보이도록 낮은 각도) |

### 2-2. ① 본사 오피스

| 항목 | 이전 | 이후 |
| --- | --- | --- |
| 입면 | 1층만 유리 + 금속 멀리언 | **2층까지 이어지는 오크 멀리언 통유리**, 하부·상부 레일, 출입구 캐노피 |
| 뒷면 | 창 3개 | **2층 파노라마 창**(폭 5.3m), 아래층 창을 사람 키 높이로 |
| CEO실 | 책상·서재·소파 | + 라운지 체어·사이드 테이블·플로어 램프·아트 패널·펜던트, 'CEO 전용 집무실' 라벨 |
| 2층 테라스 | 없음 | **바다·등대를 향한 캔틸레버 데크** — 유리 난간·오크 기둥·라운저 2·사이드 테이블·화분·야간 라인 조명 |
| 1층 업무석 | 익명 데스크 2 | **뭉치·운영지원 / 채티·전략기획 지정 업무석**(명패·태스크 램프·오크 파티션·소품), 공용 업무 데스크 표시 |
| 1층 공용 | 리셉션·라운지 | + 팬트리(커피·티), 간접조명(천장 코브·다운라이트), 펜던트 2 |
| 지붕 | 회색 슬래브 | **아이보리 마감 + 루프 가든(화분 3) + 1층 로비 천창** |

### 2-3. 보존 확인

- 건물 ID·`BUILDERS`·픽 박스·`selectBuilding`/`focusBuilding`/`overview`·미니맵·라벨·탭·업무 패널: **미변경**
- `ANCHORS` 44 · `COLLIDERS` 10 · `NAV` 23 · `ACTOR_ROUTINE` 24동선 · 캐릭터 6명: **미변경**(좌표·ID 그대로)
- `TIME_PRESETS`·`applyTimePreset`·`QUALITY`·단면 전환(`updateFacade`)·`loadWeather`·`seasonOf`: **미변경**
  (새 시간대 훅 `resortApplyTime(name)` 만 `applyTimePreset` 끝에 추가 — 기존 값 계산은 그대로)
- 곰뎅 캐릭터 모델·꼬미 데이터/주식연구소·포로리 인증/채팅/배포 영역: **손대지 않음**
- `main`·RTDB 규칙·실데이터: **손대지 않음**. 유료 에셋·시즌 장식 없음

### 2-4. 성능 (같은 카메라·같은 시간, 1920×993, swiftshader 아님·원격 Chrome)

| 보기 | 기준 `f8f716c` | 이번 `1fbae48` |
| --- | --- | --- |
| 마을 조감 (DAY/EXTERIOR) | 94 calls · 140,906 tris | 164 calls · 210,545 tris |
| 본사 앞 (DAY/EXTERIOR) | 98 calls · 164,644 tris | 120 calls · 187,373 tris |

- 늘어난 주 원인: 본사 동적 벽 그룹(단면 전환용) 안에 마감재가 추가되어 그룹당 재질 수가 늘었고,
  테라스·지붕은 그룹 병합 특성상 재질 1종 = draw call 1이다. 그래서 ① 먼 섬 5→1 병합 ② 테라스·지붕·캐노피
  그림자 패스 제외 ③ 반딧불 낮 숨김 ④ 소품 재질 통합으로 1차 절감(173→164)했다.
- 남은 최적화 후보(STEP 4에서 처리 권장): HQ 그룹 재질 추가 통합, 1층 소품의 전역 배치 재사용,
  모바일에서 `QUALITY.low` 기본 적용(그림자 1024·DPR 1.0·실내 조명 1).

## 3. STEP 3 — 검증

### 3-1. 브라우저 (실제 렌더링)

- 공개 HTTPS 경로: 위 0절 미리보기 URL 로 실제 WebGL 렌더링 확인 (`localhost`·`file://` 불가 회피)
- PC 1920×993: 마을 조감 / 본사 앞 / 1층 지정 업무석 / CEO 바다·등대 전망 / 테라스 / 밤 조감 — 촬영 확인
- 모바일 390×844: 레이아웃·조작 버튼·하단 독·조감 확인 (디자인 미리보기 390 래퍼)
- 콘솔: `window.__pavErrors` **0건**(로딩·시간대 전환·보기 전환·화면 이동 후 재확인)
- 캐릭터 6명·건물 10동·앵커 44개 로드 확인

### 3-2. Node 테스트 (포로리 요청 항목)

워크스페이스에 `node`/`npm` 이 없어 직접 실행하지 못했다. 아래를 부탁한다.

1. `node integration/scripts/run-tests.mjs --all` — 72개 파일 전체(2026-12-02 기준 72 files, exit 0 기대)
2. `node tests/integration/village-final-wiring.test.mjs` — 39검사(게이트·패널·지시·독 3개·Life Planner 4탭)
3. `node tests/integration/village-rc1-chat.test.mjs` — 16검사(복수 멘션·상태·첨부·배지)
4. `node integration/access-control/scripts/check-privacy.mjs` — 0 violations
5. `node tests/access-control/village-patch.test.mjs` — 게이트 패치가 여전히 깨끗이 적용되는지
6. 신규: 본사 정적 검사(선택) — ① `village-s0.html` 안에 `ANCHORS` 44개·`BUILDERS` 10종 유지
   ② `resortApplyTime` 이 `applyTimePreset` 뒤에 호출되는지 ③ 첫 화면이 `overviewPose()` 를 쓰는지

### 3-3. 검증하지 못한 것(정직하게)

- 실제 Google 로그인·허용 계정 차단: 미리보기 래퍼가 게이트를 제거했으므로 **게이트 화면은 이번 렌더링에 포함되지 않는다**.
  게이트 자체는 기준 커밋과 동일하며(한 줄도 수정하지 않음) 기존 테스트로만 확인 가능하다.
- 실기기(iPhone/Android) FPS·발열: 원격 Chrome(데스크톱) 뷰포트 390×844 로만 확인했다.
- 실 RTDB·실데이터: 건드리지 않았다.

## 4. STEP 4 준비

- 나머지 9개 건물은 S1-B 공통 마감(`frontGlass`·`oakFloor`·`canopy`·`roofResort`·`landscape(kind)`)을
  이미 공유한다. STEP 4는 ① 지시서 4절의 건물별 콘셉트(회의센터 대형 스크린, 포니크 쇼룸, 자동화 멀티모니터,
  수익 대시보드, 러닝 도서관, 주식 트레이딩룸, 카페 통창, 기숙사 개인실, Life House 만다라트)를
  같은 재질 언어로 적용하고 ② 본사에서 만든 **동적 벽·지붕 단면 리그를 9개 건물로 확장**하는 것이 핵심이다.
- 승인 후 `village-environment-design` 브랜치에서 이어서 작업하고, 포로리에게는 테스트·번들 재생성만 요청한다.

## 5. 변경 파일

| 파일 | 변경 |
| --- | --- |
| `village-s0.html` | 환경(바다·등대·숲·곡선 산책로·선셋 데크·반딧불), 본사 파사드·파노라마 창·테라스·지정 업무석·지붕, 첫 화면 조감, 세로 화면 조감 각도 |
| `preview/design-v2.html` (신규) | 커밋 SHA 기반 디자인 미리보기 래퍼(게이트 1줄 제외) |
| `preview/design-v2-390.html` (신규) | 390×844 모바일 검증 래퍼 |
| `docs/village-environment-design.md` (신규) | 이 문서 |

되돌리기: `git revert` 또는 브랜치 삭제. `main`·기존 브랜치는 변경하지 않았다.
