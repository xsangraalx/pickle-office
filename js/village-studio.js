/* 자동화 스튜디오 패널 — 마을 화면(village.html)과 modules/studio 를 잇는 얇은 층.
 *
 * 마을에서 `자동화 스튜디오` 건물을 누르면 인라인 코드가 `pav:studio-board {open:true}` 를 보냅니다.
 * 여기서는 그 신호로 패널을 붙이고, 닫을 때는 붙인 것을 떼어 비공개 값을 메모리에서 버립니다.
 * ?demo=1 은 합성 자료(demo-fixture)로만 그립니다 — 실제 원고·시트 값은 읽지 않습니다.
 */
import { mountStudio } from '../modules/studio/panel.mjs?v=20261209-night1';
import { createPageTransport } from '../modules/studio/page-source.mjs?v=20261209-night1';
import { demoSession } from '../modules/studio/demo-fixture.mjs?v=20261207g';

const DEMO = new URLSearchParams(location.search).get('demo') === '1';
let cleanup = null;

function openPanel() {
  const body = document.getElementById('studioBody');
  if (!body) return;
  if (!cleanup) {
    cleanup = mountStudio(body, {
      win: window,
      transport: DEMO ? demoSession : createPageTransport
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
