import {educationCalendar,dailyCompanies} from '../modules/studio/education.mjs?v=wb3';
/* 자동화 스튜디오 패널 — 마을 화면(village.html)과 modules/studio 를 잇는 얇은 층.
 *
 * 마을에서 `자동화 스튜디오` 건물을 누르면 인라인 코드가 `pav:studio-board {open:true}` 를 보냅니다.
 * 여기서는 그 신호로 패널을 붙이고, 닫을 때는 붙인 것을 떼어 비공개 값을 메모리에서 버립니다.
 * ?demo=1 은 합성 자료(demo-fixture)로만 그립니다 — 실제 원고·시트 값은 읽지 않습니다.
 */
import { mountStudio } from '../modules/studio/panel.mjs?v=20261222-wb5';
import { createPageTransport } from '../modules/studio/page-source.mjs?v=wb1';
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
      initialChannel: ({beauty:'뷰티',living:'리빙',health:'생건',agency:'대행',education:'교육'})[new URLSearchParams(location.search).get('studioChannel')]||'전체',
      initialMenu: new URLSearchParams(location.search).get('studioTab')==='ranking'?'순위 대응':'한눈에 보기'
    });
    if(!DEMO)mountEducation();
  }
}

function closePanel() {
  eduCleanup?.();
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
  const visible = () => body.dataset.studioChannel === '교육' &&
    ['한눈에보기','발행관리'].includes(body.dataset.studioMenu) &&
    body.dataset.studioCrm !== 'true' && window.OfficeSheets?.isAuthorized?.() === true;
  function syncSection(force = false) {
    if (stopped) return;
    if (!visible()) {
      section.remove();
      return;
    }
    if (section.parentNode !== body) {
      body.append(section);
      if (!loading) load(force);
    } else if (force) load(true);
  }
  const keepInFlow = new MutationObserver(() => syncSection());
  keepInFlow.observe(body, { childList: true });
  const safeUrl = (raw) => { try { const u = new URL(raw); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; } };
  async function load(force = false) {
    if (stopped || !visible()) return;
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
      list.replaceChildren();
      const eduRows = Array.isArray(rows) ? rows : [];
      title.textContent = '교육 블로그 자동화' + (eduRows.length ? ' ' + eduRows.length + '건' : '');
      if (!eduRows.length) { note.textContent = '표시할 교육 콘텐츠가 없습니다.'; loading = false; return; }
      const {byCompany,byDate,missing}=educationCalendar(eduRows);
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
      if(missing)note.append('실제 발행일 누락 '+missing+'건');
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
      const totals=document.createElement('small'),detail=document.createElement('div');
      const legend=document.createElement('div');
      legend.className='edu-legend';
      grid.style.containerType='inline-size';
      list.append(calHead,totals,legend,grid,detail);
      const palette=new Map([
        ['스픽',['스픽','#a6dcff','#184467']],['스터디파이',['스파','#dfcaff','#493569']],
        ['미소',['미소','#ffc7db','#653349']],['클래스101',['클래스','#ffdaa0','#634221']]
      ]);
      function badge(company){
        const [short,fg,bg]=palette.get(company)||[company.slice(0,2),'#e1e8f5','#39495f'];
        const chip=document.createElement('span');
        chip.style.cssText='display:block;max-width:100%;border-radius:5px;font-size:11px;line-height:18px;text-align:center;overflow-wrap:anywhere;color:'+fg+';background:'+bg;
        chip.title=company;
        const full=document.createElement('span'),compact=document.createElement('span');
        full.className='edu-full';full.textContent=company;
        compact.className='edu-short';compact.textContent=short;
        chip.append(full,compact);
        return chip;
      }
      let selected=today;
      const renderCal=()=>{
        const [y,m]=cursor.split('-').map(Number);
        calTitle.textContent=y+'년 '+m+'월';
        grid.replaceChildren();detail.replaceChildren();
        const month=[...byDate].filter(([date])=>date.startsWith(cursor)).flatMap(([,rows])=>rows);
        legend.replaceChildren();
        for(const {company} of dailyCompanies(month)){
          const chip=badge(company);
          const short=palette.get(company)?.[0]??company.slice(0,2);
          chip.textContent=short===company?company:short+' · '+company;
          chip.style.padding='2px 6px';
          legend.append(chip);
        }
        const count=month.filter(r=>r.posted).length;
        totals.textContent='✓ 발행 '+count+'건　◷ 예정 '+(month.length-count)+'건';

        for(const d of ['일','월','화','수','목','금','토']){const h=document.createElement('div');h.textContent=d;h.style.cssText='text-align:center;font-weight:700;font-size:12px';grid.append(h);}
        const first=new Date(Date.UTC(y,m-1,1)).getUTCDay();
        const days=new Date(Date.UTC(y,m,0)).getUTCDate();
        for(let i=0;i<first;i++)grid.append(document.createElement('div'));
        for(let day=1;day<=days;day++){
          const ds=y+'-'+String(m).padStart(2,'0')+'-'+String(day).padStart(2,'0');
          const rows=byDate.get(ds)||[];
          const cell=document.createElement('button');
          cell.type='button';
          cell.style.cssText='display:flex;flex-direction:column;align-items:center;gap:2px;font-size:12px;min-width:0;border:1px solid #465972;border-radius:8px;padding:5px 0;min-height:60px;color:#f8fafc;background:'+(ds===selected?'#21527a':'#263449');
          cell.textContent=String(day);
          const done=rows.filter(r=>r.posted).length;
          cell.setAttribute('aria-label',ds+' 발행 '+done+'건 예정 '+(rows.length-done)+'건');
          cell.setAttribute('aria-pressed',String(ds===selected));
          const groups=dailyCompanies(rows);
          const description=groups.map(g=>g.company+' 발행 '+g.posted+'건 예정 '+g.planned+'건').join(', ');
          if(description)cell.setAttribute('aria-label',ds+' '+description);
          for(const {company,posted,planned} of groups){
            const chip=badge(company);
            chip.style.width='100%';
            cell.append(chip);
            for(const [n,icon,color] of [[posted,'✓','#72ead2'],[planned,'◷','#ffd080']]){
              if(!n)continue;
              const tag=document.createElement('span');
              tag.textContent=icon+n;tag.style.color=color;cell.append(tag);
            }
          }
          cell.onclick=()=>{selected=ds;renderCal();grid.querySelector('[aria-pressed=true]')?.focus();};
          if(ds===selected)detail.textContent=ds+' · '+rows.length+'건';
          for(const r of ds===selected?rows:[]){
            const href=safeUrl(r.url);
            const el=document.createElement(href?'a':'div');
            el.textContent=(r.company||'업체 미입력')+' · '+(r.posted?'발행 · ':'예정 · ')+String(r.title||r.keyword||r.id||'발행 글');
            el.style.cssText='display:block;font-size:12px;overflow-wrap:anywhere;margin-top:3px';
            if(href){el.href=href;el.target='_blank';el.rel='noopener noreferrer';}
            detail.append(el);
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
      list.replaceChildren();
      note.textContent = e?.code==='education_headers'?'교육 원장 열 불일치 · 콘텐츠관리 탭을 확인하세요.': e?.code === 'education_source_unconfigured'
        ? '교육 자동화 원장(콘텐츠관리 탭)이 등록된 원장 목록에서 확인되지 않았습니다.'
        : '구글시트 연결 후 자동으로 표시됩니다.';
      if (pendingForce) { pendingForce = false; load(true); }
    }
  }
  const reload = () => { tries = 0; syncSection(true); };
  window.addEventListener('pickle:sheets-authorized', reload);
  window.addEventListener('pickle:sheets-ready', reload);
  window.addEventListener('studio:refresh', reload);
  window.addEventListener('pickle:auth-cleared', reload);
  syncSection();
  eduCleanup = () => { stopped = true; keepInFlow.disconnect();
    window.removeEventListener('pickle:sheets-authorized', reload);
    window.removeEventListener('pickle:sheets-ready', reload);
    window.removeEventListener('studio:refresh', reload);
    window.removeEventListener('pickle:auth-cleared', reload);
    section.remove(); eduCleanup = null; };
}
