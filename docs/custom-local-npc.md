# 개인 커스텀 NPC — 등록·산책·휴식·클릭 표시 (2026-12-04)

> 브랜치: `feature/custom-local-npc` (기준 `origin/main` `5aa2b8b`)
> 상태: **main 반영·배포 완료** — 2026-12-04 대표님 승인 후 병합 커밋 `4bc0172`로 `main`에 올라갔고 GitHub Pages에 배포됐습니다.

## 1. 무엇을 만들었나

사용자가 **자기 브라우저에만** 이미지(PNG · WebP · JPG) 또는 3D 모델(GLB)을 등록해
마을에 관상용 캐릭터로 세우는 기능입니다. 공개 배포용 NPC가 아니며, 특정 캐릭터의
이름·이미지·모델은 저장소에 들어가지 않습니다.

- **등록 · 수정 · 삭제**: `⚙ 설정` 드로어 맨 위 「개인 커스텀 NPC」
  - 파일 선택 → 이름(24자) · 크기(40~250%) · 이동(산책/고정) → 등록
  - 목록에서 수정(파일 유지 가능)·삭제(두 단계 확인)
  - 최대 8개
- **마을 연동**
  - 이미지: 카메라를 바라보는 빌보드(스프라이트)
  - GLB: Three.js `GLTFLoader` — **등록할 때만** 동적 import (초기 로딩 영향 0)
  - 산책: 마을 산책로 길 그래프(`WALK_GRAPH`)를 따라 이동, 도착하면 잠시 멈춤/휴식,
    다시 다른 지점으로 이동. 휴식 자리는 광장 가장자리·벤치 앞·카페/본사/러닝센터 문 앞
  - 고정: 한 자리에서 서서 가끔 둘러봄
  - 다른 캐릭터와 0.55m 이내로 겹치면 옆으로 비켜서고, 막히면 그 프레임은 멈춤
  - 건물 발자국(회전 사각형 + 0.3m) 안으로는 들어가지 않음. 휴식 자리도 발자국과 겹치면 제외
  - 클릭/탭 → **이름과 지금 행동만** 말풍선으로 4.5초 표시 (직원 프로필·건물 선택보다 먼저 판정)
- **분리**: AI 직원 관리·업무·결재·채팅·RTDB와 연결하지 않습니다. AI 호출·서버 통신 0, 추가 비용 0.

## 2. 저장 — 브라우저 안에만

- IndexedDB `pickle-village-custom-npc` v1, 오브젝트 스토어 `npcs` (keyPath `id`)
- 레코드: `{ id, name, scale, mode, assetType, fileName, fileBytes, blob, createdAt, updatedAt }`
- 파일은 Blob 으로만 저장하고 `blob:` URL 로 읽습니다. GitHub·Firebase·외부 API로 보내지 않습니다.
- 등록한 브라우저(프로필)에만 보입니다. 다른 기기·다른 브라우저에서는 보이지 않습니다.
- 사생활 보호 모드 등 저장소를 못 쓰는 환경에서는 패널에 안내만 표시하고 기능을 끕니다.

## 3. 파일

| 파일 | 역할 |
| --- | --- |
| `modules/custom-npc/custom-npc-core.mjs` | 순수 로직 — 파일 검증·이름 정리·저장 규칙·산책 상태기계·회피·화면 좌표 판별·목록 HTML |
| `modules/custom-npc/custom-npc.mjs` | 배선 — IndexedDB, Three.js 씬(빌보드/GLB), 설정 패널, 말풍선, 클릭 판정 |
| `modules/custom-npc/custom-npc.css` | 패널·말풍선 스타일(마을 팔레트, 390px 대응) |
| `tests/custom-npc/custom-npc-core.test.mjs` | 단위 — 검증·저장소·상태기계·회피·좌표 판별·HTML escape·저장소 위생 |
| `tests/custom-npc/custom-npc-integration.test.mjs` | 통합(정적) — village.html·village-s0.html 동일성, 훅 위치, 네트워크/Firebase/AI 호출 0 |

마을 화면 쪽 변경은 **훅 4곳 + 부트 스크립트 1개**뿐입니다(기존 기능 무변경).

1. `tick()` — 직원 tick 뒤·렌더 앞에서 `window.PAV_CUSTOM_NPC.tick(dt, now)` (try/catch)
2. `pointerup` — 직원·건물 판정 **전에** `window.PAV_CUSTOM_NPC.pick(x, y)`
3. 설정 드로어를 열 때 `pav:settings-open` 이벤트로 드로어 본문 전달
4. `window.PAV_CUSTOM_NPC_HOST` — 씬·카메라·지형 높이·길 그래프·휴식 자리·직원 위치만 노출
5. `<script type="module">` — `modules/custom-npc/custom-npc.mjs` 부트

## 4. 검증 (2026-12-04 실측)

### 단위/통합

```
node --test tests/custom-npc/
# tests 2, pass 2, fail 0
```

- 파일 검증: PNG/WebP/JPG/GLB 허용, GIF·HTML 거부, 이미지 4MB·GLB 12MB 제한
- 이름 24자·제어문자 제거, 배율 0.4~2.5, 이동 값 정규화
- 저장소: id/createdAt 유지 수정, 개수 제한(8), 자산 없는 저장 거부, 삭제
- 산책 상태기계 4,000스텝: `walk·pause·rest` 세 단계 모두, 유한 좌표, 이동량 > 20m
- 회피: 다른 캐릭터 0.55m 이내 진입 없음, 건물 발자국 안 진입 없음
- 클릭 판별: 반경 22px, 화면 밖 제외, 같은 거리면 카메라 가까운 쪽
- 코드에 특정 캐릭터 이름·에셋 없음, fetch/XHR/Firebase/AI 호출 없음

### 헤드리스 브라우저 (Chromium · Playwright)

로그인 게이트·Firebase SDK·최종 파사드 부트만 뺀 테스트 하네스에서 확인했습니다
(대표님 개인 화면을 공개하지 않기 위한 조치). `modules/custom-npc/*` 와 마을 훅은 제품 파일과 같습니다.

| 항목 | PC 1280×800 | 모바일 390×844 |
| --- | --- | --- |
| 설정 드로어 패널 표시 | PASS | PASS |
| 패널 가로 넘침 | 0px | 0px |
| 더미 PNG 등록 → 씬 표시 + 이름·크기·이동 저장 | PASS (`마을 친구`, 120%, 산책) | PASS (`모바일 친구`) |
| draw call 변화 | 94 → 96 (Δ2) | 94 → 96 (Δ2) |
| 산책로 이동 | 3.53m (산책 중 → 산책 중) | 7.22m (산책 중 → 앉아서 쉬는 중) |
| 클릭/탭 → 이름·행동 말풍선 | PASS (`마을 친구 · 산책 중`) | PASS (`모바일 친구 · 앉아서 쉬는 중`) |
| 수정(이름·크기·고정) | PASS | — |
| 삭제(두 단계 확인) | PASS | — |
| 새로고침 후 삭제 상태 유지 | PASS | — |
| 다시 등록 → 새로고침 후 유지 | PASS | — |
| 콘솔 오류 / 페이지 예외 | 0 / 0 | 0 / 0 |
| Firebase 요청 | 0 | 0 |

추가로 더미 **GLB**(748B 큐브)를 등록해 `assetType: glb` · 고정 모드 · 콘솔 오류 0 을 확인했습니다.
외부 요청은 기존 three.js CDN 과 페이지 자체 날씨 API 뿐이며, 커스텀 NPC 기능이 만드는 요청은 없습니다.

## 5. 알려진 한계

- 브라우저·기기별 저장이라 **등록한 곳에서만** 보입니다. PC와 폰에서 보려면 각각 등록해야 합니다.
- 이미지 1장·GLB 1개 기준의 단순 빌보드/모델이며, 리깅 애니메이션은 없습니다(걷기는 위치 이동 연출).
- 매우 큰 GLB(12MB 초과)는 등록을 막습니다. 모바일 성능을 위해 최대 8개로 제한합니다.
- 저장소가 막힌 브라우저(사생활 보호 모드)에서는 등록할 수 없습니다.

## 6. 반영·롤백

- 2026-12-04 `main` 병합·배포 완료(병합 커밋 `4bc0172`, GitHub Pages `village.html`·`village-s0.html` 동일 내용).
  이후 수정 시에도 `village.html`과 `village-s0.html`을 같은 내용으로 유지합니다(테스트가 동일성을 검사).
- 롤백: 이 브랜치의 병합 커밋을 `git revert` 하거나, 승격 전 `main` 커밋으로 되돌리면 됩니다.
  IndexedDB 기록은 사용자 브라우저에 남지만, 기능이 없으면 읽지 않습니다.
