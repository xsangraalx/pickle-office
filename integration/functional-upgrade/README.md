# VILLAGE-FUNCTIONAL-UPGRADE (v1.0.0)

AI Village 의 **건물별 · 직원별 · 업무 상세 · 공통 패널** 모듈입니다.
3D 화면(`village-s0.html`, `village.html`)은 **수정하지 않고**, 그 위에 패널 하나만 얹습니다.

## 무엇이 들어 있나

| 경로 | 역할 |
| --- | --- |
| `index.mjs` | 진입점 `createFunctionalUpgrade(...)` · 재수출 |
| `catalog/buildings.mjs` | 건물 10곳(계약 ID·씬 이름·상주 직원·부서 라우팅·실적 연결) |
| `catalog/items.mjs` | 건물 10항목 · 직원 4메뉴/13항목 · 업무 13항목 정의 |
| `compose/office-compose.mjs` | Office 스토어·Data 스냅샷 → 화면 값(없으면 이유) |
| `panel/panel-core.mjs` | 단일 인스턴스 · 네비게이션 스택 · 스크롤 복원 · 레이아웃 |
| `panel/panel-render.mjs` | HTML 문자열 렌더러(모든 값 이스케이프) |
| `panel/panel-mount.mjs` | DOM 연결(위임 클릭·Esc·폭 변경·3D 복귀 콜백) |
| `panel/panel.css` | PC 우측 슬라이드 / 모바일 하단 슬라이드 |
| `staff/staff-profile.mjs` | 4메뉴·13항목 배분 검사(토큰 미연결 검사 포함) |
| `tasks/task-detail.mjs` | 고유 ID 상세 13항목 검사(부분 진행률 금지) |
| `tasks/result-links.mjs` | Drive/Docs/Sheets·Notion·GitHub·Office 결과물 링크 어댑터 |
| `directives/directive-bridge.mjs` | 기존 Office 업무·승인·인계 재사용 + 대상 자동 선택 |
| `directives/chat-bridge.mjs` | 기존 `/messages` 계약으로 지시 메시지 작성(발신자는 세션에서만) |
| `preview/` | 미리보기 진입점·합성 데이터 |
| `scripts/build-preview.mjs` | 단일 HTML 미리보기 빌더(의존성 0) |

## 원칙

- **없으면 만들지 않습니다**: 값이 없으면 `미연결` · `미확인` · `—`. 진행률은 완료/전체 업무 수로만,
  업무 단위 진행률은 완료(100%) 외에는 표시하지 않습니다. 토큰은 provider 가 있을 때만.
- **업무 분류는 매핑으로만**: 업무의 `buildingId` → 담당 직원의 상주 건물. 제목으로 추측하지 않습니다.
- **지시 엔진 없음**: 실제 쓰기는 기존 `taskStore.create` · `approvalStore.request/decide` · `handoffStore`.
  연결이 없으면 `executed:false` 이고 "실행 완료"로 표시하지 않습니다.
- **팝업 중첩 없음**: 패널과 모달은 동시에 열리지 않고, 같은 업무 ID 는 상세 뷰 하나입니다.
- **개인정보 없음**: 저장소·미리보기·로그에 이메일·시트 ID·실제 보유종목/금액 0건.

## 3D 쪽에서 붙이는 법

```js
import { createFunctionalUpgrade } from './integration/functional-upgrade/index.mjs';
const upgrade = createFunctionalUpgrade({ office, dataSnapshot, investment, dockHeight: 64 });
upgrade.attach(document, window);
characterMesh.onClick = () => upgrade.openStaff('buffett');
buildingMesh.onClick = () => upgrade.openBuilding('investment');
```

- 캐릭터 클릭 → 직원 자동 선택, 건물 클릭 → 부서 자동 선택은 `directives/chat-bridge.mjs` 의
  `forCharacter` · `forBuilding` 이 담당합니다.
- 닫으면 `onClose({ view3dRestored: true })` 가 호출되고 3D 상태는 건드리지 않습니다.

## 테스트

```bash
node integration/scripts/run-tests.mjs --all          # 70파일 exit 0 (Node v20.18.1)
node integration/functional-upgrade/scripts/build-preview.mjs
```
