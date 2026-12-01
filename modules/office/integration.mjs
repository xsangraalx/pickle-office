/**
 * Pickle AI Village
 * OFFICE-INTEGRATION | 통합 진입점
 * Version: 0.1.0
 *
 * 업무(OFFICE-01) · 직원 상태(OFFICE-02) · 승인(OFFICE-03) · 알림(OFFICE-04) ·
 * CEO 브리핑(OFFICE-05) · 인수인계(OFFICE-06) · 활동 기록(OFFICE-07) ·
 * 3D 브리지(OFFICE-08) · Data 어댑터를 한 번에 묶는다.
 *
 * 원칙:
 *  - 공통 계약 V1.0(contracts/shared-contract.mjs)을 그대로 재사용한다.
 *  - main 병합·운영 배포 없음, 신규 유료 서비스·네트워크 0.
 *  - 실제 인증·영속 저장은 아직 없다(false 플래그로 노출).
 */

import { createOfficeSystem } from "./office-system.mjs";
import { createStaffStatusStore } from "./staff-status.mjs";
import { createNotificationStore } from "./notifications.mjs";
import { createBriefingService } from "./briefing.mjs";
import { createActivityLog } from "./activity-log.mjs";
import { createVillageBridge } from "./village-bridge.mjs";
import { createDataBridgeAdapter } from "./data-bridge.mjs";
import { createVillageView } from "./village-view.mjs";

const requireFunction = (value, name) => {
  if (typeof value !== "function") throw new Error(`${name}_REQUIRED`);
};

/**
 * @param {object} options
 * @param {function} options.authorizeDecision  승인 결정 권한 어댑터(필수)
 * @param {function} options.authorizeAction    인수인계 등 행위 권한 어댑터(필수)
 * @param {function} options.clock
 * @param {object|null} options.goalRegistry    승인된 목표 레지스트리(선택)
 * @param {object|null} options.villageBridgeOptions  createVillageBridge 추가 옵션(선택)
 * @param {object|null} options.dataBridgeOptions    createDataBridgeAdapter 추가 옵션(선택)
 */
export function createIntegratedOffice({
  authorizeDecision,
  authorizeAction,
  clock = () => Date.now(),
  goalRegistry = null,
  villageBridgeOptions = null,
  dataBridgeOptions = null
} = {}) {

  requireFunction(authorizeDecision, "AUTHORIZE_DECISION");
  requireFunction(authorizeAction, "AUTHORIZE_ACTION");
  requireFunction(clock, "CLOCK");

  const office = createOfficeSystem({ authorizeDecision, authorizeAction, clock, goalRegistry });
  const { taskStore, approvalStore, handoffStore } = office;

  const staffStore = createStaffStatusStore({ clock });
  const notificationStore = createNotificationStore({ clock });
  const activityLog = createActivityLog({ clock, goalRegistry });
  const dataBridge = createDataBridgeAdapter({ clock, ...(dataBridgeOptions ?? {}) });

  const briefingService = createBriefingService({
    taskStore,
    staffStore,
    approvalStore,
    notificationStore,
    clock,
    dataStatusProvider: () => dataBridge.getViewModel({ includePrivate: false })
  });

  const bridge = createVillageBridge({
    taskStore,
    staffStore,
    approvalStore,
    notificationStore,
    briefingService,
    handoffStore,
    activityLog,
    clock,
    goalRegistry,
    ...(villageBridgeOptions ?? {})
  });

  const view = createVillageView({ bridge, dataBridge, clock });
  view.setBriefingProvider(() => bridge.getBriefing());

  function getDataStatus() {
    return dataBridge.getViewModel({ includePrivate: false });
  }

  return Object.freeze({
    office,
    taskStore,
    approvalStore,
    handoffStore,
    staffStore,
    notificationStore,
    activityLog,
    briefingService,
    bridge,
    dataBridge,
    view,

    start: bridge.start,
    stop: bridge.stop,
    tick: bridge.tick,
    checkDeadlines: bridge.checkDeadlines,
    retry: bridge.retry,

    getSnapshot: bridge.getSnapshot,
    getCharacters: bridge.getCharacters,
    getBriefing: bridge.getBriefing,
    getDiagnostics: bridge.getDiagnostics,
    getVillageView: view.getView,
    subscribe: bridge.subscribe,
    getDataStatus,

    // 실제 연결 상태를 숨기지 않는다.
    integrationStatus: Object.freeze({
      contractVersion: "1.0.0",
      dataTransport: "pending",
      productionAuthorization: false,
      persistentStorage: false,
      liveAgentConnection: false
    })
  });
}
