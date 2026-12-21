/* 자동화 스튜디오 패널 — 마을 화면(village.html)과 modules/studio 를 잇는 얇은 층.
 *
 * 마을에서 `자동화 스튜디오` 건물을 누르면 인라인 코드가 `pav:studio-board {open:true}` 를 보냅니다.
 * 여기서는 그 신호로 패널을 붙이고, 닫을 때는 붙인 것을 떼어 비공개 값을 메모리에서 버립니다.
 * ?demo=1 은 합성 자료(demo-fixture)로만 그립니다 — 실제 원고·시트 값은 읽지 않습니다.
 */
import { mountStudio } from '../modules/studio/panel.mjs?v=20261221-menu-static';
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
      initialChannel: ({beauty:'뷰티',living:'리빙',health:'생건',agency:'대행',education:'교육'})[new URLSearchParams(location.search).get('studioChannel')]||'리빙',
      initialMenu: new URLSearchParams(location.search).get('studioTab')==='ranking'?'순위 대응':'한눈에 보기'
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

// 교육 블로그 자동화: 공동구매 페이지에서 자동화 스튜디오로 이동 (2026-12-17 대표님 지시).
// 기존 원장 연결(OfficeSheets.readEducation)을 그대로 재사용합니다.
let eduCleanup = null;
function mountEducation() {
  const board = document.getElementById('studioBoard');
  const body = document.getElementById('studioBody');
  if (!board || !body || document.getElementById('studio-education')) return;
  const section = document.createElement('section');
  section.id = 'studio-education';
  section.setAttribute('aria-label', '교육 블로그 자동화');
  section.style.cssText = 'margin:24px 0 0;padding:20px 0 4px;border-top:1px solid #dedfd8;box-sizing:border-box;width:100%';
  const title = document.createElement('h3');
  title.textContent = '교육 블로그 자동화';
  const note = document.createElement('p');
  note.textContent = '구글시트 연결 후 자동으로 표시됩니다.';
  note.setAttribute('role', 'status');
  const list = document.createElement('div');
  list.style.cssText = 'display:grid;gap:8px';
  section.append(title, note, list);
  let stopped = false, tries = 0, loading = false, pendingForce = false;
  // Keep the section inside the studio scroll flow. The studio panel
  // redraws with replaceChildren(), so re-append if a redraw drops it.
  body.append(section);
  const keepInFlow = new MutationObserver(() => {
    if (!stopped && section.parentNode !== body) body.append(section);
  });
  keepInFlow.observe(body, { childList: true });
  const safeUrl = (raw) => { try { const u = new URL(raw); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; } };
  async function load(force = false) {
    if (stopped) return;
    if (loading) { pendingForce = pendingForce || force; return; }
    loading = true;
    const host = window.OfficeSheets;
    if (!host?.readEducation) {
      loading = false;
      if (tries++ < 20) { setTimeout(() => load(force), 1000); return; }
      note.textContent = '구글시트 연결 후 자동으로 표시됩니다.';
      return;
    }
    try {
      const { rows } = await host.readEducation({ force });
      if (stopped) return;
      const eduRows = Array.isArray(rows) ? rows : [];
      title.textContent = '교육 블로그 자동화' + (eduRows.length ? ' ' + eduRows.length + '건' : '');
      if (!eduRows.length) { note.textContent = '표시할 교육 콘텐츠가 없습니다.'; loading = false; return; }
      // 원장 업체·상태 칸에 긴 메모가 들어 있는 행이 있어, 요약에는 짧은 라벨만 씁니다.
      const KNOWN = ['발행완료','원고완료','예약완료','보류','발행 완료','원고 완료','예약 완료'];
      const shortLabel = (raw, fallback) => {
        const v = String(raw || '').trim();
        if (!v) return fallback;
        const hit = KNOWN.find((k) => v.startsWith(k));
        if (hit) return hit.replace(' ', '');
        return v.length <= 12 ? v : '기타';
      };
      const byCompany = new Map(), byStatus = new Map();
      for (const r of eduRows) {
        const co = shortLabel(r.company, '업체 미입력');
        byCompany.set(co, (byCompany.get(co) ?? 0) + 1);
        const st = shortLabel(r.status, '상태 미입력');
        byStatus.set(st, (byStatus.get(st) ?? 0) + 1);
      }
      note.textContent = '';
      const chips = document.createElement('div');
      chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 12px';
      const addChips = (label, m) => {
        for (const [k, v] of [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
          const chip = document.createElement('span');
          chip.textContent = label + ' ' + k + ' ' + v + '건';
          chip.style.cssText = 'background:#f3e7dc;color:#7a3b26;border-radius:999px;padding:4px 10px;font-size:13px;font-weight:600';
          chips.append(chip);
        }
      };
      addChips('상태', byStatus);
      addChips('업체', byCompany);
      note.append(chips);
      list.replaceChildren();
      for (const r of eduRows) {
        const card = document.createElement('details');
        card.style.cssText = 'border:1px solid #e4e9df;background:#fff;border-radius:10px;padding:9px 11px';
        const summary = document.createElement('summary');
        summary.textContent = [String(r.title || r.keyword || r.id || '').slice(0, 60), shortLabel(r.company, '업체 미입력'), shortLabel(r.status, '상태 미입력'),
          r.published ? '발행 ' + r.published : r.planned ? '예정 ' + r.planned : '일정 미입력'].join(' · ');
        card.append(summary);
        const detail = document.createElement('p');
        detail.textContent = [r.account, r.keyword].filter(Boolean).join(' · ') || '계정·키워드 미입력';
        card.append(detail);
        for (const [label, raw] of [['발행 글', r.url], ['제휴 링크', r.affiliate]]) {
          const href = safeUrl(raw); if (!href) continue;
          const a = document.createElement('a');
          a.textContent = label; a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
          a.style.marginRight = '10px'; card.append(a);
        }
        list.append(card);
      }
      loading = false;
      if (pendingForce) { pendingForce = false; load(true); }
    } catch (e) {
      loading = false;
      if (stopped) return;
      note.textContent = e?.code === 'education_source_unconfigured'
        ? '교육 자동화 원장(콘텐츠관리 탭)이 등록된 원장 목록에서 확인되지 않았습니다.'
        : '구글시트 연결 후 자동으로 표시됩니다.';
      if (pendingForce) { pendingForce = false; load(true); }
    }
  }
  const reload = () => { tries = 0; load(true); };
  window.addEventListener('pickle:sheets-authorized', reload);
  window.addEventListener('pickle:sheets-ready', reload);
  load();
  eduCleanup = () => { stopped = true; keepInFlow.disconnect();
    window.removeEventListener('pickle:sheets-authorized', reload);
    window.removeEventListener('pickle:sheets-ready', reload);
    section.remove(); eduCleanup = null; };
}
document.addEventListener('pav:studio-board', (event) => {
  const detail = (event && event.detail) || {};
  if (detail.open === true) mountEducation();
  else eduCleanup?.();
});

