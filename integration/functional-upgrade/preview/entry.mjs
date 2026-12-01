/**
 * 미리보기 진입점 — 건물별·직원별 업무 관리 패널
 *
 * 3D 화면 자리(모식도) 위에 패널만 얹습니다. 실제 3D 는 포로리 `village-s0.html` 이 그대로 쓰고,
 * 이 미리보기는 **패널 동작만** 바로 확인하는 용도입니다.
 */

import { createFunctionalUpgrade } from '../index.mjs';
import { createResultLinkRegistry } from '../tasks/result-links.mjs';
import { DEMO_OFFICE, DEMO_DATA_SNAPSHOT, DEMO_REPORTS_PROVIDER } from './preview-data.mjs';

const BUILDING_DOTS = [
  ['hq', '본사', '#D9553F'], ['meeting', '회의', '#D98C6A'], ['poniq', '포니크', '#D6457F'],
  ['automation', '자동화', '#128C7E'], ['revenue', '수익', '#E5A21C'], ['learning', '러닝', '#3F9C6B'],
  ['investment', '주식', '#3D6FD0'], ['cafe', '카페', '#E9735A'], ['residence', '기숙사', '#7A6BD0'],
  ['lifehouse', 'Life', '#2FA3A8']
];

function links() {
  const registry = createResultLinkRegistry({
    permission: (ref) => (ref === 'demo-notion-shared' ? { allowed: false, reason: 'NO_PERMISSION' } : { allowed: true, visibility: 'private' })
  });
  registry.register({ kind: 'task', id: 'demo-task-1' }, { id: 'a1', label: '예시 — 12월 캘린더 시트', provider: 'sheets', ref: 'demo-sheet-ref', visibility: 'private' });
  registry.register({ kind: 'task', id: 'demo-task-1' }, { id: 'a2', label: '예시 — 기획 노션 페이지', provider: 'notion', ref: 'demo-notion-shared', visibility: 'private' });
  registry.register({ kind: 'building', id: 'automation' }, { id: 'b1', label: '예시 — 발행 기록', provider: 'office', ref: 'office:demo-blog' });
  registry.register({ kind: 'staff', id: 'kkomi' }, { id: 'c1', label: '예시 — GitHub 작업 기록', provider: 'github', ref: 'demo/repo#12', visibility: 'public' });
  return registry;
}

export function start() {
  const upgrade = createFunctionalUpgrade({
    office: DEMO_OFFICE,
    dataSnapshot: DEMO_DATA_SNAPSHOT,
    reports: DEMO_REPORTS_PROVIDER,
    links: links(),
    dockHeight: 64,
    onClose: () => updateStatus('닫힘 — 3D 화면으로 복귀'),
    onOpen: () => updateStatus('열림')
  });
  upgrade.attach(document, window);

  const rail = document.querySelector('[data-preview-rail]');
  const dock = document.querySelector('[data-preview-dock]');
  if (rail) {
    rail.innerHTML = [
      '<h2>건물 10</h2>',
      ...BUILDING_DOTS.map(([id, name, color]) => `<button type="button" data-building="${id}"><i style="background:${color}"></i>${name}</button>`),
      '<h2>직원 6</h2>',
      ...['gomdeng', 'mungchi', 'chatty', 'kkomi', 'porori', 'buffett'].map(id => `<button type="button" data-staff="${id}">${id}</button>`)
    ].join('');
    rail.addEventListener('click', event => {
      const building = event.target.closest('[data-building]');
      if (building) return upgrade.openBuilding(building.getAttribute('data-building'));
      const staff = event.target.closest('[data-staff]');
      if (staff) return upgrade.openStaff(staff.getAttribute('data-staff'));
      return undefined;
    });
  }
  if (dock) {
    dock.addEventListener('click', event => {
      const action = event.target.closest('[data-preview-action]')?.getAttribute('data-preview-action');
      if (action === 'list') upgrade.openList();
      if (action === 'task') upgrade.openTask('demo-task-1');
      if (action === 'close') upgrade.close();
      if (action === 'back') upgrade.back();
    });
  }

  function updateStatus(text) {
    const target = document.querySelector('[data-preview-status]');
    if (target) target.textContent = text;
  }

  window.__vfuPreview = upgrade;
  updateStatus('건물·직원을 눌러 패널을 엽니다');
  return upgrade;
}
