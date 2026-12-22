/* 자동화 스튜디오 패널 — 마을 화면(village.html)과 modules/studio 를 잇는 얇은 층.
 *
 * 마을에서 `자동화 스튜디오` 건물을 누르면 인라인 코드가 `pav:studio-board {open:true}` 를 보냅니다.
 * 여기서는 그 신호로 패널을 붙이고, 닫을 때는 붙인 것을 떼어 비공개 값을 메모리에서 버립니다.
 * ?demo=1 은 합성 자료(demo-fixture)로만 그립니다 — 실제 원고·시트 값은 읽지 않습니다.
 */
import { mountStudio } from '../modules/studio/panel.mjs?v=20261222-codex-main-detail';
import { createPageTransport } from '../modules/studio/page-source.mjs?v=20261221-direct';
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
      initialMenu: new URLSearchParams(location.search).get('studioTab')==='ranking'?'순위 대응':'자동화 메인'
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
    Object.assign(board.style, { position:'fixed', inset:'0', width:'auto', zIndex:'71', background:'#0f172a', borderRadius:'0' });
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
  section.style.cssText = 'margin:24px 0 0;padding:16px;border:1px solid #334155;border-radius:14px;background:#1e293b;color:#f8fafc;box-sizing:border-box;width:100%';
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
      const byCompany = new Map();
      for (const r of eduRows) {
        const co = shortLabel(r.company, '업체 미입력');
        const st = shortLabel(r.status, '상태 미입력');
        if (!/발행완료/.test(st)) byCompany.set(co, (byCompany.get(co) ?? 0) + 1);
      }
      note.textContent = '';
      const remain = document.createElement('div');
      remain.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 12px';
      const remainTitle = document.createElement('strong');
      remainTitle.textContent = '업체별 잔여 원고';
      remain.append(remainTitle);
      if (!byCompany.size) { const s=document.createElement('span'); s.textContent='잔여 원고 없음'; remain.append(s); }
      for (const [k, v] of [...byCompany.entries()].sort((a, b) => b[1] - a[1])) {
        const chip = document.createElement('span');
        chip.textContent = k + ' ' + v + '건';
        chip.style.cssText = 'background:rgba(245,158,11,.16);color:#fcd34d;border:1px solid rgba(245,158,11,.45);border-radius:999px;padding:4px 10px;font-size:13px;font-weight:600';
        remain.append(chip);
      }
      note.append(remain);
      list.replaceChildren();
      const parseDate = (raw) => {
        const m = String(raw || '').match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
        return m ? m[1] + '-' + m[2].padStart(2,'0') + '-' + m[3].padStart(2,'0') : null;
      };
      const byDate = new Map();
      for (const r of eduRows) {
        const d = parseDate(r.published) || parseDate(r.planned);
        if (!d) continue;
        if (!byDate.has(d)) byDate.set(d, []);
        byDate.get(d).push(r);
      }
      const today = new Date(Date.now() + 9*3600000).toISOString().slice(0,10);
      let cursor = (today.slice(0,7));
      const calHead = document.createElement('div');
      calHead.style.cssText='display:flex;align-items:center;gap:8px;margin:8px 0';
      const prev=document.createElement('button');prev.textContent='이전 달';prev.type='button';
      const next=document.createElement('button');next.textContent='다음 달';next.type='button';
      const calTitle=document.createElement('strong');
      calHead.append(prev,calTitle,next);
      const grid=document.createElement('div');
      grid.style.cssText='display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px';
      list.append(calHead,grid);
      const renderCal=()=>{
        const [y,m]=cursor.split('-').map(Number);
        calTitle.textContent=y+'년 '+m+'월';
        grid.replaceChildren();
        for(const d of ['일','월','화','수','목','금','토']){const h=document.createElement('div');h.textContent=d;h.style.cssText='text-align:center;font-weight:700;font-size:12px';grid.append(h);}
        const first=new Date(Date.UTC(y,m-1,1)).getUTCDay();
        const days=new Date(Date.UTC(y,m,0)).getUTCDate();
        for(let i=0;i<first;i++)grid.append(document.createElement('div'));
        for(let day=1;day<=days;day++){
          const ds=y+'-'+String(m).padStart(2,'0')+'-'+String(day).padStart(2,'0');
          const cell=document.createElement('div');
          cell.style.cssText='border:1px solid #334155;border-radius:8px;padding:6px;min-height:54px;color:#f8fafc;background:'+(ds===today?'rgba(56,189,248,.18)':'#263449');
          const num=document.createElement('strong');num.textContent=String(day);cell.append(num);
          for(const r of byDate.get(ds)||[]){
            const href=safeUrl(r.url);
            const el=document.createElement(href?'a':'div');
            el.textContent=String(r.title||r.keyword||r.id||'발행 글').slice(0,30);
            el.style.cssText='display:block;font-size:12px;overflow-wrap:anywhere;margin-top:3px';
            if(href){el.href=href;el.target='_blank';el.rel='noopener noreferrer';}
            cell.append(el);
          }
          grid.append(cell);
        }
      };
      const move=(delta)=>{const [y,m]=cursor.split('-').map(Number);const d=new Date(Date.UTC(y,m-1+delta,1));cursor=d.toISOString().slice(0,7);renderCal();};
      prev.onclick=()=>move(-1);next.onclick=()=>move(1);
      renderCal();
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

