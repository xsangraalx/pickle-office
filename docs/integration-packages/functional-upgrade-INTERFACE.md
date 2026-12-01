# 포로리 연결 인터페이스 (v1.0.0)

## 1. 공통 업무 패널
```js
import { createFunctionalUpgrade } from './integration/functional-upgrade/index.mjs';
const upgrade = createFunctionalUpgrade({
  office,                 // createIntegratedOffice(...) 또는 taskStore/approvalStore/staffStore/activityLog
  dataSnapshot,           // modules/data/office-link 의 toOfficeSnapshot (선택)
  investment,             // 아래 3의 createInvestmentCenter 결과 (선택)
  departmentRouting: null,// 부서 라우팅 확정표(선택)
  dockHeight: 64          // 모바일 하단 독 높이
});
upgrade.attach(document, window);       // 패널 하나만 생성(중첩 없음)
upgrade.openBuilding('investment');     // 건물
upgrade.openStaff('buffett');           // 직원
upgrade.openTask(taskId);               // 업무 상세(같은 ID는 같은 뷰)
upgrade.back(); upgrade.close();        // 뒤로 / 닫기(3D 복귀)
```
- PC 우측 슬라이드 / 모바일 하단 슬라이드(독 위). 헤더 고정·본문 스크롤.
- 값이 없으면 `미연결`·`미확인`·`—`. 진행률·토큰은 추정하지 않습니다.

## 2. 지시·승인 (기존 Office 재사용, 새 엔진 없음)
```js
import { createChatDirectiveBridge } from './integration/functional-upgrade/directives/chat-bridge.mjs';
const chat = createChatDirectiveBridge({ office });
const prepared = chat.prepare({
  scope: 'building',        // 또는 'staff'
  id: 'automation',         // 건물 ID / 직원 ID(별칭 kkoomi 허용)
  sender: { authenticated: true, isOwner: true },   // 세션에서만 — 말하는 사람 선택 UI 없음
  text: '주간 보고 정리해 줘',
  title: '주간 보고 정리',
  createTask: true          // 기존 taskStore.create 로 업무 생성
});
// prepared.message → 기존 /messages 한 건(sender·mentions·status:pending). 전송은 기존 실시간 지시 방이 합니다.
```
- 건물 → 부서 자동, 캐릭터 → 직원 자동, AI 직원관리 → 전체/부서/직원.
- 발신자는 로그인 세션에서만 결정(대표님=boss, 직원=kkoomi…). 세션 없으면 만들지 않습니다.

## 3. 주식연구소
```js
import { createInvestmentCenter } from './integration/investment-center/index.mjs';
import { createInvestmentPanelView } from './integration/investment-center/panel-view.mjs';
const center = createInvestmentCenter({ dataMode: 'live', approved, sheetValues, sheetReadAt, quoteProvider });
const investment = createInvestmentPanelView(center);   // { view(section), body(section) }
const interior = center.getInterior();                  // { html, objects, zones }
center.click('monitor-holdings');                       // { ok, view } / 승인 전이면 locked
```
- 원본: Google Sheets `주식수익률` 탭(스키마 `integration/investment-center/schema.mjs`).
- 시세: 무료 범위·지연 구분·기준시각·출처. 실패 시 마지막 정상값+오류 상태. 임의 생성 없음.
- 개인 보유종목은 승인 계정만. 매매 기능 없음.

## 4. 3D 오브젝트
```js
import { scenePlacement, INTERIOR_OBJECT_EVENT } from './integration/investment-center/interior/interior-model.mjs';
scenePlacement();   // 9개 오브젝트 ID·앵커·requiresApproval
```
클릭 시 `investment.object.click` payload(={ ok, objectId, view })를 받아 위 패널을 엽니다.
