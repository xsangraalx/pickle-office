# AI 마을 친구들 — 피카츄 · 디그다 · 또가스 ([PAL-01])

> 대표님 지시(2026-12-04, `#chat` `-P7zUVuKtlZGQJwb3clz`): "우리 AI마을에 피카츄, 디그다,
> 또가스 넣어줘. 개인 환경이라 저작권은 상관없는 방향으로 해줘."
> 브랜치 `feature/village-pals` (기준 `design/village-layout-v13` `df1854e`)
> 상태: **main 반영·배포 완료** — 2026-12-04 대표님 승인(`-P80G6ta9b1AX9ZHcfJE`) 후 `[PAL-01]` 블록만 이식(`7d4fac9`). 승격 기록은 [완료 3건 main 승격](promote-2026-12-04-alert-chat-pals.md).

## 범위

- 마을 3D 화면(`village-s0.html`)에 세 마리를 **정적 소품 + 아주 작은 대기 동작**으로 넣는다.
  이동·상호작용·소리·데이터 연동은 없다(기존 액터·건물 동작을 건드리지 않는다).
- 개인 감상용 마을이라 형태만 알아보게 만들고, **공식 이미지·모델 파일은 쓰지 않는다.**
  새 에셋 0 — Sphere/Box/Cone/Cylinder/RoundedBox 프리미티브에 정점 색을 구워
  액터와 같은 방식(`bakeVertexColor` + `mergeGeometries`)으로 마리당 1메시로 합친다.

## 어디에 있나

`village-s0.html` 의 `[PAL-01]` 블록 하나(약 270줄) + 배선 2곳.

| 배선 | 위치 |
| --- | --- |
| `buildPals()` 호출 | 블록 안(건물 섹션 앞) |
| `palAddContactShadows()` | `flushContactShadows(world)` 바로 위 — `CS_QUADS` 준비 뒤에 넣어야 한다 |
| `palTickPals(now)` | `tick()` 의 `actorTickActors(dt, now)` 다음 |

- 서는 자리: `PAL_SPOTS` (광장 동쪽 잔디 · 입구길·동측 진입로·건물·가로등·눈사람·나무에서 비켜 선 곳)

  | 친구 | 좌표 (x, z) | 회전 | 높이 |
  | --- | --- | --- | --- |
  | 피카츄 | 5.95, 15.35 | -0.30 rad | ≈ 1.0m |
  | 디그다 | 7.05, 14.95 | 0.10 rad | ≈ 0.52m |
  | 또가스 | 7.55, 16.35 | -0.35 rad | 몸통 중심 1.02m(지면 위 0.7m 부양) |

- 그리기 비용: **draw call +4**(몸 3 + 또가스 연기 1), 그림자는 액터처럼 `castShadow`,
  `raycast` 무력화 — 건물 클릭·지면 확대 판정을 가로막지 않는다.
- 계절·월과 무관하게 항상 보인다(크리스마스 장식처럼 월별로 사라지지 않는다).
- `?pals=0` 으로 잠깐 숨겨 비교할 수 있고, `window.PAV_PALS` 로 상태·좌표·화면 위치를 읽는다.
- `prefers-reduced-motion` 이면 대기 동작을 멈춘다.

## 모양

- **피카츄** — 노란 몸·머리, 볼 빨강 2개, 귀 끝만 검정, 지그재그 번개 꼬리(밑동 갈색).
- **디그다** — 눈 위 흙더미, 그 위로 올라온 갈색 원통 몸, 분홍 코, 검은 눈 2개.
- **또가스** — 보라 구체 + 표면에만 붙은 돌기 8개, 분출구 3개, 큰 입·이빨, 얼굴 아래 해골·엇갈린 뼈,
  반투명 연기 3덩이(따로 도는 메시).

## 검사

```bash
node tests/integration/pal-geometry.test.mjs     # 46 checks — 기하·배선·에셋
node tests/integration/village-layout.test.mjs   # 80 checks — 길·건물·광장·장식물·지형과의 거리
node integration/scripts/run-tests.mjs           # 전체 (95파일)
```

- 2026-12-04 실측: `pal-geometry` 46/46 PASS, `village-layout` 80/80 PASS,
  전체 94/95 PASS — 실패 1건은 `tests/message-security/execution-path.test.mjs` 로
  **이 작업 전 기준 커밋(`df1854e`)에서도 동일하게 실패**한다(무관).
- 브라우저(로컬 서빙·접근 게이트 스텁·Firebase 차단) 확인: 콘솔 오류 0, 페이지 오류 0,
  PC 1600×900·모바일 390×844 에서 세 마리가 화면 안(전경 y 0.80~0.83 / 모바일 0.66)에 들어온다.

## 승격 기록 (2026-12-04)

`main`(`3d98a60`)에 `[PAL-01]` 블록만 이식했다(`7d4fac9`) — 계보가 다른 브랜치라 전체 병합 대신 블록 이식.
블록은 한 덩어리이고 다른 브랜치와 겹치는 곳이 `palAddContactShadows()` 1줄(`flushContactShadows(world)` 앞)과
`actorTickActors(dt, now)` 다음 `palTickPals(now)` 1줄뿐이라, 이후 `village.html`·`village-s0.html` 수정 때도 그대로 따라간다.
두 파일은 여전히 **바이트 동일**이다.
