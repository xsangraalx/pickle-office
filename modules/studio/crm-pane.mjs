import {CRM_CHANNELS,CRM_MONTHLY_GOAL} from './crm-source.mjs';
import {copyText} from './clipboard.mjs?v=20261207h';
const MENUS=['판매 실적','CRM 상품·링크','발행 추천'];
const unavailable='미확인';
const str=x=>String(x??'');
const format=(n,unit)=>Number.isFinite(n)?n.toLocaleString('ko-KR')+unit:unavailable;
const canon=x=>str(x).normalize('NFKC').toLocaleLowerCase('ko-KR').replace(/\s/g,'');
const STYLE=`
.crm-manager{margin-top:8px;padding:12px;min-width:0;box-sizing:border-box;background:#fffdf8;border:1px solid #ddd5e6;border-radius:12px;color:#2b2532}
.crm-entry{margin-inline-start:auto;background:#5e3e83;color:white;border:1px solid #5e3e83}
.crm-manager :is(h3,p,ul){margin:0}.crm-manager header,.crm-manager .crm-controls{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px}
.crm-manager header strong{flex:1 1 10rem;color:#4f3272;font-size:.93rem}
.crm-manager button,.crm-manager a{min-height:30px;padding:4px 9px;border:1px solid #d9cde5;border-radius:7px;background:#fcfaff;color:#4a3271;font:inherit;cursor:pointer;text-decoration:none}
.crm-manager button[aria-pressed=true],.crm-manager button.crm-primary{background:#5e3e83;color:#fff;border-color:#5e3e83}
.crm-manager button:disabled{opacity:.55;cursor:default}
.crm-manager input{max-width:100%;border:1px solid #d2c7dc;border-radius:6px;padding:6px 8px;margin:4px 0 8px;font:inherit}
.crm-manager .crm-info{font-size:.82rem;color:#575164;margin-bottom:8px}
.crm-manager ul{padding:0;list-style:none}.crm-manager li{display:grid;gap:4px;min-width:0;padding:8px 0;border-bottom:1px solid #eae2ec;overflow-wrap:anywhere}
.crm-manager li:last-child{border-bottom:0}.crm-manager li>strong{font-size:.91rem;color:#292332}
.crm-manager .crm-meta{display:flex;gap:4px 10px;flex-wrap:wrap;color:#4f4958;font-size:.82rem}
.crm-manager .crm-links{display:flex;gap:6px;flex-wrap:wrap}.crm-manager .crm-links a{display:inline-flex;align-items:center;box-sizing:border-box}
.crm-manager .crm-count{margin:8px 0 0}
@media(max-width:520px){.crm-manager{padding:8px;font-size:.88rem}.crm-manager header strong{flex-basis:9rem}.crm-manager input{width:100%;box-sizing:border-box}}
`;
export function createStudioCrmPane({win,getBridge,onOpenDraft,redraw}){
  let selected='리빙', menu=MENUS[0], query='',limit=24,visible=false,bridge=null,owner=null,version=0;
  const cache=new Map(),pending=new Map(),failures=new Map();
  function identity(){
    const next=getBridge(),uid=next?.getPrincipal?.()??null;
    if(next!==bridge||uid!==owner){version++;bridge=next;owner=uid;cache.clear();pending.clear();failures.clear();}
  }
  function open(channel){visible=true;if(CRM_CHANNELS.includes(channel))selected=channel;menu=MENUS[0];query='';limit=24;}
  function close(){visible=false;}
  function clear(){version++;cache.clear();pending.clear();failures.clear();bridge=null;owner=null;}
  const errorText=e=>e?.code==='consent_required'?'Google Sheets 읽기 연결 필요':e?.code==='rate_limited'?'원장 조회 한도에 도달했어요. 잠시 후 다시 시도해 주세요.':'CRM 원장 조회 실패 · 연결 상태를 확인해 주세요.';
  function load(force=false){
    identity();const c=selected,rev=version,b=bridge;
    if(!owner||!b?.readCrm||b.isAuthorized?.()!==true||pending.has(c)||(!force&&(cache.has(c)||failures.has(c))))return;
    const work=Promise.resolve().then(()=>b.readCrm(c,{force}));
    pending.set(c,work);
    work.then(data=>{
      identity();if(rev!==version)return;
      const before=cache.get(c);
      if(data?.channel!==c)throw Error('crm_response_invalid');
      if(before){
        const stable={...data};let stale=false;
        for(const field of ['sales','products','recommendations']){
          if(!data[field]?.available&&before[field]?.available){stable[field]=before[field];stale=true;}
        }
        if(stale){stable.stale=true;stable.observedAt=before.observedAt;data=stable;}
      }
      cache.set(c,data);failures.delete(c);
    }).catch(e=>{
      identity();if(rev!==version)return;
      if(['owner_required','access_denied','session_changed'].includes(e?.code))cache.delete(c);
      failures.set(c,errorText(e));
    }).finally(()=>{if(pending.get(c)===work)pending.delete(c);if(visible&&selected===c&&rev===version)redraw();});
  }
  function render(root){
    identity();
    const make=(p,tag,text)=>{const el=root.ownerDocument.createElement(tag);if(text!=null)el.textContent=text;p.append(el);return el;};
    const button=(p,title,fn,pressed)=>{const b=make(p,'button',title);b.type='button';b.onclick=fn;if(typeof pressed==='boolean')b.setAttribute('aria-pressed',String(pressed));return b;};
    make(root,'style',STYLE);
    const pane=make(root,'section');pane.className='crm-manager';pane.setAttribute('aria-label','CRM 관리');
    const head=make(pane,'header');make(head,'h3','CRM 관리');make(head,'strong','월 CRM 수익 목표 '+format(CRM_MONTHLY_GOAL,'원'));
    button(head,'스튜디오로 돌아가기',()=>{close();redraw();});
    const channels=make(pane,'div');channels.className='crm-controls';channels.setAttribute('aria-label','CRM 운영 채널');
    for(const c of CRM_CHANNELS)button(channels,c,()=>{selected=c;query='';limit=24;redraw();},c===selected);
    const nav=make(pane,'div');nav.className='crm-controls';nav.setAttribute('aria-label','CRM 메뉴');
    for(const m of MENUS)button(nav,m,()=>{menu=m;query='';limit=24;redraw();},m===menu);
    const note=make(pane,'p');note.className='crm-info';note.setAttribute('role','status');
    if(!owner||!bridge?.readCrm){note.textContent='CRM 원장 미연동 · 소유자 계정과 연결된 리빙·뷰티 원장을 확인해 주세요.';return;}
    if(bridge.hasCrmChannel?.(selected)===false){note.textContent='이 채널의 CRM 원본 시트가 계정 설정에 없습니다.';return;}
    if(bridge.isAuthorized?.()!==true){
      note.textContent='Google Sheets 읽기 연결 필요';
      const connect=button(pane,'원장 읽기 연결',async()=>{
        if(win.OfficeSheetsConnect){win.OfficeSheetsConnect.show();return;}
        const b=bridge;connect.disabled=true;
        try{await b.authorizeFromClick?.();redraw();}catch{note.textContent='Google Sheets 읽기 연결을 확인해 주세요.';connect.disabled=false;}
      });connect.className='crm-primary';return;
    }
    load();
    const refresh=button(head,'원본 새로고침',()=>{load(true);redraw();});
    refresh.disabled=pending.has(selected);
    const data=cache.get(selected),bad=failures.get(selected);
    if(!data){note.textContent=bad||'CRM 원장 조회 중';return;}
    const at=data.observedAt?new Date(data.observedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'시각 미확인';
    note.textContent=(bad||data.stale?'조회 실패 · 마지막 정상값 · ':'원장 조회 · ')+at;
    const field=menu===MENUS[0]?'sales':menu===MENUS[1]?'products':'recommendations';
    const section=data[field];
    if(!section?.available){make(pane,'p','이 메뉴의 원장 데이터 또는 열 구성이 미확인 상태입니다.');return;}
    const controls=make(pane,'div'), list=make(pane,'ul'), tail=make(pane,'div');tail.className='crm-count';
    const hint=make(controls,'p',field==='sales'?'결제완료 상품별 참고 지표입니다. 예상 수익은 정산액이 아니며, 최종 수익은 수익관리센터를 확인해 주세요.':
      field==='products'?'요율은 CRM 원장 등록값이며 판매처 실시간 조건은 미확인입니다.':
      '기존 발행 추천과 등록 키워드·원고를 대조합니다. 신규 원고는 자동 생성하지 않습니다.');
    hint.className='crm-info';
    if(field==='recommendations'&&(!data.joinAvailable?.products||!data.joinAvailable?.content)){
      const w=make(controls,'p','일부 CRM 상품 또는 원고 연결을 확인하지 못했습니다.');w.className='crm-info';
    }
    function showRows(){
      list.replaceChildren();tail.replaceChildren();
      const rows=section.rows.filter(r=>!query||canon([r.name,r.category,r.keyword,r.product].filter(Boolean).join(' ')).includes(canon(query)));
      const tags=(p,parts)=>{const el=make(p,'div');el.className='crm-meta';for(const part of parts)make(el,'span',part);};
      for(const r of rows.slice(0,limit)){
        const li=make(list,'li');make(li,'strong',field==='recommendations'?r.keyword:r.name);
        if(field==='sales')tags(li,[r.channel,r.store||'스토어 미확인','판매량 '+format(r.qty,'개'),'판매금액 '+format(r.sales,'원'),'예상 수익 '+format(r.estimated,'원')]);
        if(field==='products'){
          tags(li,[r.category||'카테고리 미확인','요율 '+format(r.fee,'%'),r.status||'사용 상태 미확인']);
          if(r.link){
            const links=make(li,'div');links.className='crm-links';
            button(links,'CRM 링크 복사',async e=>{const b=e.currentTarget;try{b.textContent=await copyText(win,r.link)==='copied'?'복사됨':'복사 실패';}catch{b.textContent='복사 실패';}});
            const jump=make(links,'a','상품 바로가기');jump.href=r.link;jump.target='_blank';jump.rel='noopener noreferrer';
          }else make(li,'small','CRM 링크 미확인');
        }
        if(field==='recommendations'){
          tags(li,['매칭 상품 '+(r.product??unavailable),'요율 '+format(r.fee,'%'),r.multiple?'연관 원고 여러 건':r.state??'원고·발행 상태 미확인']);
          make(li,'small',r.reason||'추천 근거 미확인');
          const links=make(li,'div');links.className='crm-links';
          button(links,r.workId?'관련 원고 보기':'원고 관리 열기',()=>onOpenDraft(selected,r.workId,r.state));
        }
      }
      if(!rows.length){make(list,'li',query?'검색 결과 없음':field==='sales'?'확인된 결제완료 실적 없음':'확인된 자료 없음');return;}
      if(rows.length>limit)button(tail,'더 보기 ('+Math.min(limit,rows.length)+'/'+rows.length+')',()=>{limit+=24;showRows();});
    }
    if(field==='products'){
      const input=make(controls,'input');input.type='search';input.placeholder='상품·카테고리 검색';input.setAttribute('aria-label','CRM 상품 검색');input.value=query;
      input.addEventListener('input',()=>{query=input.value;limit=24;showRows();});
    }
    showRows();
  }
  return {open,close,clear,render,isOpen:()=>visible};
}
