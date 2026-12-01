/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 진입점 (포로리 통합용)
 *
 * ```js
 * import { createFunctionalUpgrade } from './integration/functional-upgrade/index.mjs';
 *
 * const upgrade = createFunctionalUpgrade({
 *   office: integratedOffice,          // createIntegratedOffice(...) 결과 (필수 아님)
 *   dataSnapshot: officeSnapshot,      // modules/data/office-link 의 toOfficeSnapshot (선택)
 *   investment: investmentCenter,      // integration/investment-center (선택)
 *   departmentRouting: null            // 포로리 쪽 확정 라우팅(선택)
 * });
 * upgrade.attach(document, window);    // 3D 위에 패널 하나를 겹칩니다.
 * upgrade.openBuilding('investment');
 * ```
 *
 * 이 모듈은 `village-s0.html` 을 수정하지 않습니다. 3D 는 그대로 두고 패널만 얹습니다.
 */

import { FUNCTIONAL_UPGRADE_VERSION, FUNCTIONAL_UPGRADE_TASK } from './VERSION.mjs';
import { createPanelController, PANEL_EVENT, PANEL_LAYOUT, resetPanelRegistry } from './panel/panel-core.mjs';
import { createPanelMount } from './panel/panel-mount.mjs';
import { createFunctionalData } from './compose/office-compose.mjs';
import { createDirectiveBridge } from './directives/directive-bridge.mjs';
import { createResultLinkRegistry, evidenceArtifacts, LINK_PROVIDER, LINK_STATE } from './tasks/result-links.mjs';
import { listBuildings, buildingById, buildingIndex, BUILDING_MENUS, directiveTargetOf } from './catalog/buildings.mjs';
import { BUILDING_ITEMS, STAFF_ITEMS, STAFF_MENUS, TASK_ITEMS, ITEM_STATE, VIEW_KIND } from './catalog/items.mjs';
import { groupStaffItems, inspectStaffView } from './staff/staff-profile.mjs';
import { inspectTaskView, detailKey } from './tasks/task-detail.mjs';
import { renderPanel, renderList, renderItemList, renderResults } from './panel/panel-render.mjs';

export {
  FUNCTIONAL_UPGRADE_VERSION,
  FUNCTIONAL_UPGRADE_TASK,
  PANEL_EVENT,
  PANEL_LAYOUT,
  resetPanelRegistry,
  createPanelController,
  createPanelMount,
  createFunctionalData,
  createDirectiveBridge,
  createResultLinkRegistry,
  evidenceArtifacts,
  LINK_PROVIDER,
  LINK_STATE,
  listBuildings,
  buildingById,
  buildingIndex,
  BUILDING_MENUS,
  directiveTargetOf,
  BUILDING_ITEMS,
  STAFF_ITEMS,
  STAFF_MENUS,
  TASK_ITEMS,
  ITEM_STATE,
  VIEW_KIND,
  groupStaffItems,
  inspectStaffView,
  inspectTaskView,
  detailKey,
  renderPanel,
  renderList,
  renderItemList,
  renderResults
};

export function createFunctionalUpgrade({
  office = null,
  dataSnapshot = null,
  investment = null,
  links = null,
  tokens = null,
  reports = null,
  departmentRouting = null,
  clock = () => Date.now(),
  surface = 'village',
  document: doc = null,
  window: win = null,
  dockHeight = 64,
  onOpen = null,
  onClose = null
} = {}) {
  const panel = createPanelController({ surface, clock });
  const data = createFunctionalData({ office, dataSnapshot, investment, links, tokens, reports, departmentRouting, clock });
  const directives = createDirectiveBridge({ office, departmentRouting, clock });
  const linkRegistry = links ?? createResultLinkRegistry();
  let mounted = null;

  function attach(documentRef = doc, windowRef = win, options = {}) {
    if (mounted) return mounted;
    if (!documentRef) throw new Error('DOCUMENT_REQUIRED');
    mounted = createPanelMount({
      controller: panel,
      data,
      document: documentRef,
      window: windowRef,
      dockHeight: options.dockHeight ?? dockHeight,
      investment: options.investment ?? investment,
      onOpen,
      onClose
    });
    return mounted;
  }

  function requireMount() {
    if (!mounted) throw new Error('PANEL_NOT_MOUNTED');
    return mounted;
  }

  return Object.freeze({
    version: FUNCTIONAL_UPGRADE_VERSION,
    task: FUNCTIONAL_UPGRADE_TASK,
    panel,
    data,
    directives,
    links: linkRegistry,
    attach,
    mount: attach,
    openList: () => requireMount().open(),
    openBuilding: buildingId => requireMount().openBuilding(buildingId),
    openStaff: staffId => requireMount().openStaff(staffId),
    openTask: taskId => requireMount().openTask(taskId),
    openInvestment: section => requireMount().openInvestment(section),
    back: () => requireMount().back(),
    close: () => requireMount().close(),
    setMenu: menu => requireMount().setMenu(menu),
    state: () => panel.state(),
    html: () => mounted?.lastHtml() ?? '',
    detach() {
      mounted?.destroy();
      mounted = null;
    }
  });
}
