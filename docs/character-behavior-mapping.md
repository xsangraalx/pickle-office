# 캐릭터 행동 매핑 명세 — 포로리 통합용

- 대상: `village.html` 담당(포로리) → 3D 마을에 캐릭터 레이어를 붙일 때 쓰는 계약서
- 코드: `modules/characters/behavior-map.mjs` (이 문서와 1:1 대응, 값은 코드가 원본)
- 원칙: **상태 엔진을 새로 만들지 않는다.** 상태의 원천은 기존 `modules/office` 이고, 이 계약은 *상태 → 좌석/이동 → 애니메이션·표정* 변환만 담당한다.

---

## 1. 한 줄 요약

`Office effectiveStatus` + `buildingId` → **`resolveVisual()`** → `{ animation, expression, seat, moving, displayText }` → `CharacterAnimator.setState()` / `char.setExpression()`.

```js
import { resolveVisual } from './modules/characters/behavior-map.mjs';
const vis = resolveVisual({
  status: character.effectiveStatus,   // Office 계약 값
  isStale: character.isStale === true, // 보고가 오래되면 unknown 처리
  buildingId: character.buildingId,    // 배정/보고된 건물
  mode: 'live'
});
animator.setState(vis.animation);
char.setExpression(vis.expression);
if (vis.seat && vis.moving) moveTo(vis.seat.anchor);   // 이동은 상태 변경 시에만
```

---

## 2. 상태 → 행동 매핑 (원본: `BEHAVIOR_MAP`)

| 상태 (Office) | 라벨 | 좌석 규칙 | 이동 | 동작(animation) | 표정 | 착석 중 미세 동작 |
|---|---|---|---|---|---|---|
| `working` | 업무 중 | 담당 건물 좌석 유지(`own`) | ✕ | `type` | focus | 타이핑 리듬(양손 교차) + 고개 미세 끄덕임 |
| `reviewing` | 검토·독서 | 담당 좌석(`own`) | ✕ | `read` | focus | 책장 넘김(고개 좌우 스캔) + 어깨 호흡 |
| `meeting` | 회의 중 | 회의센터(`meeting`) | ○ | `meeting` | greet | 손짓 설명 + 좌우 시선 전환 |
| `waiting_approval` | 승인 대기 | **자리 유지**(`hold`) | ✕ | `sit` | default | 두리번 + 한숨(어깨 하강) — 자리를 비우지 않음 |
| `idle` | 대기 | 담당 좌석(`own`) | ✕ | `idle` | default | 숨쉬기 + 좌우 시선 |
| `blocked` | 막힘 | 담당 좌석(`own`) | ✕ | `sit` | focus | 멈춤 + 고개 갸웃 |
| `resting` | 휴식 | 카페 라운지(`lounge`) | ○ | `rest` | sleepy | 느린 호흡 + 고개 끄덕임 |
| `quota_exhausted` | 토큰 소진 | 기숙사(`bed`) | ○ | `walk` | sleepy | 기숙사로 이동 후 대기 |
| `offline` | 퇴근·오프라인 | 기숙사(`bed`) | ○ | `sleep` | sleepy | 수면(Zzz) — 업무 표시 금지 |
| `unknown` | **확인되지 않음** | 마지막 확인 위치 유지(`hold`) | ✕ | `idle` | default | 이동 없음 · 화면 배지 "미확인" |

> `handoff`(업무 인계)는 Office 상태 enum에 없다. 상태를 새로 만들지 않고, 필요하면 `handoff` 이벤트를 받아 **일시적으로 `seat: 'neighbor'`**(인계 대상 좌석 옆으로 이동 후 대기)로 표현한다. 상태 enum 확장은 Office 담당과 합의 후.

---

## 3. 좌석표 (제안값 — 6단계에서 확정)

`SEATS[staffId][buildingId] = { seatId, room, anchor }`
`anchor`는 마을 좌표계의 **제안값**이다. 실제 책상 메시 좌표로 교체해야 하며, 현재 값으로 캐릭터를 배치하면 책상과 겹칠 수 있다.

| 캐릭터 | 건물 | seatId | 방 이름 | anchor(x, z, ry) 제안 |
|---|---|---|---|---|
| 곰뎅 | `hq` | `hq.ceo.desk` | CEO실 | -10.5, -22.5, 0.0 |
| 채티 | `hq` | `hq.strategy.desk` | 전략기획실 | -12.0, -20.4, 0.3 |
| 채티 | `automation` | `auto.bulk.desk` | 대량 제작(방문) | 24.0, 4.6, 3.0 |
| 뭉치 | `hq` | `hq.ops.desk` | 사업관리실 | -9.0, -20.2, -0.3 |
| 꼬미 | `automation` | `auto.content.desk` | 콘텐츠 데스크 | 26.0, 5.2, 3.1 |
| 꼬미 | `poniq` | `poniq.channel.desk` | 채널·정산(방문) | 21.4, -9.4, 2.9 |
| 포로리 | `poniq` | `poniq.ops.desk` | 사업관리 데스크 | 23.2, -10.6, 2.6 |
| 포로리 | `learning` | `learn.desk` | 러닝 데스크 | -22.0, -9.2, 2.8 |
| 포로리 | `investment` | `invest.notes.desk` | 기록·브리핑(방문) | -23.2, 7.0, 2.4 |
| 버핏 | `investment` | `invest.research.desk` | 리서치 데스크 | -24.6, 5.2, 2.5 |

공용 좌석(`COMMON_SEATS`): `meeting`(회의센터 대회의실), `lounge`(카페 소파), `bed`(기숙사 침상).
출처: `village.html` `BUILDINGS[].rooms` — 방 배정은 기존 데이터와 일치한다.

**담당 건물 결정 순서**: ① 업무 배정 정보(`task.buildingId` / 프로젝트 매핑) → ② 보고된 `buildingId` → ③ 없으면 `null`(**이동하지 않고 현재 위치 유지**). 추정으로 건물을 정하지 않는다.

---

## 4. 이동·유지 규칙 (원본: `MOVEMENT_RULES`)

1. 업무 중에는 담당 건물의 지정 좌석을 유지한다(같은 상태가 이어지는 동안 이동 없음).
2. 상태나 담당 프로젝트가 바뀔 때만 필요한 건물로 이동한다.
3. 담당 건물은 실제 프로젝트·업무 배정 정보로 결정한다(추정 금지).
4. **최종 운영 모드에서 무작위 순환 이동·수초 간격 반복 이동 금지.**
5. 확인할 수 없는 상태는 마지막 확인 위치에 그대로 두고 "확인되지 않음"으로 표시한다.

이동 구현 권장:
- 이동은 `walk` 상태로 경로를 따라 1회. 도착 후 상태에 맞는 착석(`sit`/`type`/`read`)으로 전환.
- 같은 목적지로 재이동 금지(`seatId`가 같으면 이동 스킵).
- 최소 체류 시간(예: 30초) 없이 상태가 자주 바뀌는 경우, 이동은 **상태 변경 1회당 최대 1회**로 제한하고 그 사이에는 이동 없이 자세만 바꾼다.

---

## 5. 데이터 흐름 (기존 모듈 재사용)

```
modules/office/staff-status.mjs      (effectiveStatus · isStale · animationHint)
        │  reportStatus() 등 기존 API 그대로
        ▼
modules/office/village-bridge.mjs    getCharacters() → { staffId, effectiveStatus, animationHint, buildingId, lastReportedAt, isStale }
        ▼
modules/office/village-view.mjs      getView().characters[] (+ flags.synthetic)
        ▼
modules/characters/behavior-map.mjs  resolveVisual({status, isStale, buildingId, mode})
        ▼
modules/characters/character-animator.mjs  setState(animation)
modules/characters/character-builder.mjs   setExpression(expression)
modules/characters/species.mjs              최초 1회 모델 생성(이후 재사용)
```

- 새 네트워크/저장소/스케줄러를 만들지 않는다. Office가 주는 값을 그대로 쓴다.
- `animationHint`(desk_work 등)를 그대로 쓸 경우를 위해 `BEHAVIOR_MAP`의 animation 값과 Office hint의 대응은 §2 표를 따른다(둘 다 같은 상태 이름에서 파생).

---

## 6. 데모 vs 실제 상태 분리

| 구분 | 규칙 |
|---|---|
| 데이터 | `mode: 'demo'`는 시연용 손 선택값. `mode: 'live'`만 Office 값을 쓴다. |
| 화면 | 데모에서는 항상 **"데모 시뮬레이션" 배지**와 "실제 직원 상태가 아닙니다" 문구를 표시한다. |
| 상태 없음 | 보고가 없거나 `isStale`이면 `unknown` → 배지 **"미확인"**, 업무 중으로 표시 금지. |
| 근거 | `resolveVisual().evidence`는 실제 상태 근거가 있을 때만 true. 이번 시안은 항상 false(데모). |
| 기존 뷰모델 | `village-view.mjs`의 `flags.synthetic`, `animationIsEvidence: false` 규칙을 그대로 존중한다. |
| 이동 | 데모에서도 무작위 순회를 넣지 않는다. 상태를 바꿀 때만 이동한다. |

---

## 7. 미결정 사항 (통합 전 확인)

| # | 항목 | 현재 | 필요한 결정 |
|---|---|---|---|
| 1 | 버핏의 동물 | 시안은 **부엉이** | 대표님/채티 승인 (다른 동물 원하면 교체) |
| 2 | 좌석 anchor 좌표 | 제안값 | 실제 책상 메시 좌표 확정 |
| 3 | `handoff`(업무 인계) 표현 | `seat: 'neighbor'` 임시 규칙 | Office 상태 enum 확장 여부 |
| 4 | 데모 상태 선택 UI | 미리보기 페이지에만 존재 | 운영 화면에 노출할지 여부 |
| 5 | 이동 경로 | 직선 이동 | 마을 길(path) 따라가기 필요 여부 |

---

## 8. 통합 체크리스트 (포로리용)

- [ ] `character-preview.html`로 6종 외형 확인(라인업/개별/의상)
- [ ] `modules/characters/` 5개 모듈을 `village.html`에서 import
- [ ] `createCharacter(def, {outfit:'office'})` 6명 생성 → 좌석 anchor에 배치
- [ ] `resolveVisual()`로 상태 → 동작 연결 (Office `getCharacters()` 그대로)
- [ ] 상태 변경 시에만 이동, 같은 `seatId`면 이동 스킵
- [ ] `unknown`일 때 "미확인" 배지 + 이동 없음 확인
- [ ] 데모 모드에서 "데모 시뮬레이션" 라벨 노출 확인
- [ ] 모바일 draw call ≤ 180, 삼각형 ≤ 120k, 30fps 이상
- [ ] 콘솔 에러 0건, `main`·`village-s0.html`·기존 모듈 무수정 확인
