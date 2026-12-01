# S1-B~D 구현 보고 — 9개 건물 · 캐릭터 · 패널 연동 · 렌더 최적화

- 브랜치: `feature/village-phase1-1-s1a`
- 기준 커밋: `b6b6698` (S1-A HQ-02 CONDITIONAL PASS)
- 파일: `village-s0.html` (+ `preview/mobile390-s1bd.html`)
- 미리보기: `https://rawcdn.githack.com/xsangraalx/pickle-office/1ade0ae/village-s0.html?dev=1`

## 1. 9개 건물 디자인 고도화 (S1-B)
본사에서 확정한 소재 언어(아이보리·웜화이트 벽, 오크 마루·월넛 몰딩, 대형 유리, 평지붕+파라펫)를
회의센터·포니크 사업관·자동화 스튜디오·수익관리센터·러닝센터·주식연구소·카페 라운지·기숙사·Life House에 일괄 적용.

- 공통 마감 헬퍼: `oakFloor` `frontGlass` `glassSide` `canopy` `roofResort` `roofKit` `wallSconce` `floorLamp` `louverPanel` `counter` `accentBay` `finScreen` `awning`
- 용도별 개성: 브랜드 진열 벽·마네킹 헤드(포니크), 서버랙·컨베이어·로봇암(자동화), 대시보드 월·스탠딩 데스크(수익),
  책장 벽·6석 학습 테이블·리딩 라운지(러닝), 차트 월·8각 파사드·관측 돔(주식), 바 카운터·페이스트리 케이스·테라스(카페),
  이층 침상·사물함·세탁기(기숙사), 벽난로·대형 글레이징·데크(라이프하우스)
- 외벽 액센트: 용도별 색을 액센트 베이·핀 스크린·어닝으로만 사용(존재감 유지, 벽면은 중성)
- 하우스 컬러는 `b.accent`로 분리해 라벨·미니맵·선택 링·간판에 일관 적용

## 2. 건물 클릭 → 우측 정보 패널 연동 (S1-C)
- `selectBuilding()`이 `openSheet('right')`를 함께 호출하도록 수정 (데스크톱 rail·모바일 시트 공통)
- 3D 클릭·좌측 목록·3D 라벨·미니맵·검색 모두 동일 경로
- 직원 행에 실제 연출 상태 표시: `업무 상태(연출) · CEO실 · 결재` (2초 주기 갱신)

## 3. 캐릭터 · 이동 경로 · 행동 연출 (S1-C)
- 확정 조직도 6명(곰뎅·뭉치·채티·꼬미·포로리·버핏) 절차적 치비 모델(정점 색 1재질, 인물당 1 draw call)
- `NAV`(건물별 door/inside 노드 추가)·`colliders`·`ANCHORS`(전 건물 착석·업무 앵커 24개) 스키마 기반 경로 이동
- 경로: 실내 → 출입문 → 광장 링 → 상대 건물 문 → 실내 → 착석 앵커, 보행 1.25 m/s·회전 보간·걸음 바운스
- 행동: SIT·MEET·READ·TYPE·DRINK·STAND, 앉으면 높이 -0.17·상체 -0.06 rad
- 라벨/패널에 `연출` 배지 고정, `PICKLE_VILLAGE.characters`로 상태 조회 (`dummy: true`)

## 4. 렌더 최적화 (S1-D)
- 재질 "패밀리" 병합: 색을 정점 색으로 굽고, 텍스처·거칠기·금속도·투명·발광이 같은 재질을 한 메시로 병합 (`matFamily`, `bakeVertexColor`, `ensureIndexed`)
- 간판 10장을 한 아틀라스 + 1 메시로 결합 (`flushBuildingSigns`)
- 지형·광장·연못·분수·마을 표지판 소품을 환경 배치로 통합
- 결과: WORLD draw call **296 → 127** (목표 220 이하 달성), triangles 98.5k → 136.8k, geometries 302 → 133
- HQ 내부 draw call 73

## 5. 검증
- 콘솔 오류 0건 (`window.__pavErrors`)
- 회귀: 좌우 패널 rail/peek·모바일 시트, 보기 전환(마을/내부/외관), `?dev=1` 분리, 390px 레이아웃, 건물 클릭 → 패널
- 스크린샷: `downloads/s1bd-screenshots/`
