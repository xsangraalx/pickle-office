import {bindPoniqEntry} from '../modules/poniq/village-entry.mjs?v=20261212-poniq-v5-filters';

const query = new URLSearchParams(location.search);
if (query.get('building') === 'poniq') {
  const dialog = document.getElementById('poniqBoard');
  const status = document.getElementById('poniq-route-status');
  const root = document.documentElement;
  const access = () => window.VillageAccess;
  // Use the same auth gate and panel as the map. Do not wait for a 3D node.
  const board = bindPoniqEntry(dialog, {access, v5:true, returnToMap: () => location.assign('./')});
  dialog.querySelector('[data-poniq-back]').textContent = '홈으로 돌아가기';
  const tab = query.get('poniqTab') || 'overview';
  const gate = new MutationObserver(tryOpen);
  function stopListening() {
    gate.disconnect();
    document.removeEventListener('pav:owner-checked', tryOpen);
    window.removeEventListener('load', tryOpen);
  }
  function tryOpen() {
    if (root.dataset.villageAccess !== 'allowed' || !access()) return;
    if (board.open(tab)) stopListening();
    else if (status) status.textContent = '사업관을 열지 못했습니다. 페이지를 다시 열어 주세요.';
  }
  gate.observe(root, {attributes:true,attributeFilter:['data-village-access']});
  document.addEventListener('pav:owner-checked', tryOpen);
  window.addEventListener('load', tryOpen, {once:true});
  tryOpen();
}
