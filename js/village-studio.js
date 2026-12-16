/* 자동화 스튜디오 패널 — 마을 화면(village.html)과 modules/studio 를 잇는 얇은 층.
 *
 * 마을에서 `자동화 스튜디오` 건물을 누르면 인라인 코드가 `pav:studio-board {open:true}` 를 보냅니다.
 * 여기서는 그 신호로 패널을 붙이고, 닫을 때는 붙인 것을 떼어 비공개 값을 메모리에서 버립니다.
 * ?demo=1 은 합성 자료(demo-fixture)로만 그립니다 — 실제 원고·시트 값은 읽지 않습니다.
 */
import { mountStudio } from '../modules/studio/panel.mjs?v=20261217-grouped-expanded';
import { createPageTransport } from '../modules/studio/page-source.mjs?v=20261212-publication-qa';
import { demoSession } from '../modules/studio/demo-fixture.mjs?v=20261207g';

const DEMO = new URLSearchParams(location.search).get('demo') === '1';
let cleanup = null;

function openPanel() {
  const body = document.getElementById('studioBody');
  if (!body) return;
  if (!cleanup) {
    cleanup = mountStudio(body, {
      win: window,
      transport: DEMO ? demoSession : createPageTransport,
      initialChannel: new URLSearchParams(location.search).get('studioChannel')==='agency'?'대행':'리빙'
    });
  }
}

function closePanel() {
  if (!cleanup) return;
  const stop = cleanup;
  cleanup = null;
  try { stop(); } catch (e) { /* 이미 떼어낸 경우 무시 */ }
}

document.addEventListener('pav:studio-board', (event) => {
  const detail = (event && event.detail) || {};
  if (detail.open === true) openPanel();
  else closePanel();
});

window.PAV_STUDIO = { open: openPanel, close: closePanel, demo: DEMO };

// The home shortcut can still use the same authenticated panel when the
// village renderer cannot start. Normal 3D navigation remains unchanged.
if (!DEMO && new URLSearchParams(location.search).get('building') === 'automation') {
  const loading = document.getElementById('loading');
  const board = document.getElementById('studioBoard');
  const back = document.getElementById('studioClose');
  const bar = loading?.querySelector('.bar');
  const note = loading?.querySelector('p');
  let fallback = false;
  function openWhenSceneFails() {
    if (!loading || !board || !back || !bar || !note ||
        loading.classList.contains('is-out') || bar.style.display !== 'none' ||
        !note.textContent.startsWith('3D 모듈을 불러오지 못했습니다.')) return;
    if (window.VillageAccess?.authorize?.() !== true ||
        document.documentElement.getAttribute('data-village-access') !== 'allowed') {
      if (fallback) {
        closePanel();
        board.hidden = true;
      }
      return;
    }
    fallback = true;
    board.hidden = false;
    loading.hidden = true;
    loading.style.display = 'none';
    board.classList.add('is-open');
    Object.assign(board.style, { position:'fixed', inset:'0', width:'auto', zIndex:'71', background:'#fffdf8', borderRadius:'0' });
    const content = document.getElementById('studioBody');
    if (content) Object.assign(content.style, { overflow:'auto', minHeight:'0', flex:'1' });
    openPanel();
  }
  const observer = new MutationObserver(openWhenSceneFails);
  if (bar && note) {
    observer.observe(bar, {attributes:true, attributeFilter:['style']});
    observer.observe(note, {childList:true, characterData:true, subtree:true});
    observer.observe(document.documentElement, {attributes:true, attributeFilter:['data-village-access']});
    document.addEventListener('pav:owner-checked', openWhenSceneFails);
    back?.addEventListener('click', () => { if (fallback) window.location.assign(new URL('./', window.location.href)); });
    const onPageHide = e => {
      if (e.persisted) return; // BFCache restore keeps the panel wiring.
      observer.disconnect();
      document.removeEventListener('pav:owner-checked', openWhenSceneFails);
      window.removeEventListener('pagehide', onPageHide);
    };
    window.addEventListener('pagehide', onPageHide);
    openWhenSceneFails();
  }
}
