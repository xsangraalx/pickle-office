import {FIREBASE_PUBLIC_CONFIG as config} from '../../integration/access-control/config.mjs';
import {snsOwnerUid} from './owner.mjs?v=20261207h';
import {normalizeTop3} from './keyword-top3.mjs?v=20261217-grouped';
import {snapshot,draftLink,imageLink,sheetLink,folderLink,folderName} from './studio-daangn.mjs?v=20261207h';

export const channels = {리빙:'mirca1004',뷰티:'xsangraalx',생건:'tatu1545'};
const day = 86400000;
const dateText=v=>typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
function measurement(rows,date,field) {
  const matches=Array.isArray(rows)?rows.filter(r=>r?.date===date):[];
  const value=matches.length===1 ? matches[0][field] : null;
  return Number.isSafeInteger(value) && value>=0 ? value : null;
}
export function channelView(raw,name,now=Date.now()) {
  const account=channels[name];
  const tracking=name==='생건'?'mirca1004':account;

  const feedThrough=dateText(raw?.feedThrough), weekEnd=dateText(raw?.weekEnd);
  const todayKst=new Date(now+9*3600000).toISOString().slice(0,10);
  const yesterdayKst=new Date(now+9*3600000-day).toISOString().slice(0,10);
  const staleWeek=!!weekEnd && weekEnd<todayKst && !feedThrough;
  const direct=raw?.publicationEvidence?.[account];

  const published=(account,date)=>{
    if(Array.isArray(direct?.rows))return measurement(direct.rows,date,'count');
    const value=measurement(raw?.publicationDays?.[account],date,'count');
    if(feedThrough)return date<=feedThrough?value:null;
    if(staleWeek)return value===0?null:value;
    return value;
  };
  const ranking=normalizeTop3(raw?.keyword_top3).find(r=>r.account===tracking);
  const rows=[], recovered=[];
  for(const [group,entries] of Object.entries(ranking?.groups||{})){
    for(const entry of entries){
      if(name==='생건' && entry.channel!=='생건' || name!=='생건' && entry.channel==='생건')continue;
      (group==='recovered'?recovered:rows).push({...entry,group});
    }
  }
  const priority=r=>Number(r.draftState!=='원고 없음')+Number(r.requestState!=='미요청');
  rows.sort((a,b)=>priority(a)-priority(b)||a.exitAt.localeCompare(b.exitAt)||a.keyword.localeCompare(b.keyword,'ko'));
  const days=Array.from({length:5},(_,i)=>{
    const date=new Date(now+9*3600000-(5-i)*day).toISOString().slice(0,10);
    return {date,published:published(account,date),
      visitors:measurement(raw?.visitorDays?.[account],date,'visitors')};
  });
  const classified=name!=='생건'||rows.length+recovered.length>0;
  return {account,ranking:classified?ranking:null,rows,recovered,days,
    feedThrough:feedThrough||null,
    weekEnd:weekEnd||null,
    metricDelayed:Array.isArray(direct?.rows)?direct.stale===true:(!!feedThrough && feedThrough<yesterdayKst)||staleWeek};
}
/* 원고 본문 — 클립보드로 복사할 텍스트. 길이만 제한하고 태그를 해석하지 않는다(화면은 textContent). */
export function draftBody(value){
  if(typeof value!=='string')return null;
  const body=value.replace(/\r\n?/g,'\n').trim();
  return body && body.length<=20000 ? body : null;
}
/* 원고 폴더 — 이름과 위치(drive 폴더 URL)를 따로 검증한다. 하나만 있어도 보여준다. */
export function draftFolder(row){
  const url=folderLink(row?.folderUrl ?? row?.folder?.url);
  const name=folderName(row?.folderName ?? row?.folder?.name) || null;
  return url||name ? {name,url} : null;
}
// Consume item-level records only. A rank, channel total or traffic sample
// cannot establish that a manuscript exists or that a post was published.
export function blogItems(raw,name,view,now=Date.now()){
  const account=channels[name];
  const supplied=raw?.blogItems?.[account];
  const records=new Map(), ambiguous=new Set();
  function collect(r){
    if(!r || typeof r.workId!=='string' || !/^[\w-]{1,80}$/.test(r.workId) ||
       typeof r.title!=='string' || !r.title.trim())return;
    const draft=draftLink(r.draftUrl), image=imageLink(r.imageUrl,r.imageId), sheet=sheetLink(r.sheetRowUrl);
    let post=null;
    try{
      const u=new URL(r.publishedUrl);
      if(u.origin==='https://blog.naver.com' && !u.username && !u.password && !u.search && !u.hash &&
         u.pathname.split('/')[1]===account && /^\/[\w-]+\/\d+\/?$/.test(u.pathname))post=u.href;
    }catch{}
    const date=r.publishedOn;
    const ms=typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date)?Date.parse(date+'T00:00:00Z'):NaN;
    const published=post && Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10)===date &&
      date<=new Date(now+9*3600000).toISOString().slice(0,10);
    const state=['자료 대기','보류','저장 완료','작성 중','검수 대기','검수 완료','발행 예정','발행 준비 완료'].includes(r.draftState)?r.draftState:null;
    const body=draftBody(r.body ?? r.draftBody), folder=draftFolder(r);
    if(!draft && !state && !published && !body && !folder?.url && !sheet && !image)return;
    const sched=(kind,v)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?{kind,date:v}:null;
    const schedules=[sched('제출',r.submitOn),sched('공구 오픈',r.groupbuyOpenOn),sched('발행',r.publishOn??r.scheduledOn),sched('마감',r.deadlineOn)].filter(Boolean);
    let insta=null;try{const u=new URL(r.instagramUrl);if(u.origin==='https://www.instagram.com'&&!u.username&&!u.password)insta=u.href;}catch{}
    const history=Array.isArray(r.history)?r.history.filter(h=>h&&typeof h.label==='string'&&h.label.trim()).slice(0,20).map(h=>({at:typeof h.at==='string'?h.at.slice(0,30):null,label:h.label.trim().slice(0,120)})):[];
    const item={title:r.title.trim().slice(0,180),draft,image,sheet,state:published?'발행 완료':state||'원고 확인',
      post:published?post:null,date:published?date:null,body,folder,workId:r.workId,
      owner:typeof r.owner==='string'&&r.owner.trim()?r.owner.trim().slice(0,20):null,
      kind:typeof r.kind==='string'&&r.kind.trim()?r.kind.trim().slice(0,20):null,
      stock:r.stock===true,publishRequested:r.publishRequested===true,
      carouselRequired:r.carouselRequired===true,carouselDone:r.carouselDone===true,
      instagramRequired:r.instagramRequired===true,inpockRequired:r.inpockRequired===true,
      inpockDone:r.inpockDone===true,inpockOwner:typeof r.inpockOwner==='string'?r.inpockOwner.slice(0,20):null,
      schedules,insta,history};
    if(records.has(r.workId) && JSON.stringify(records.get(r.workId))!==JSON.stringify(item))ambiguous.add(r.workId);
    records.set(r.workId,item);
  }
  if(Array.isArray(supplied))for(const r of supplied){
    if(r?.channel && r.channel!==name || r?.account && r.account!==account)continue;
    collect(r);
  }
  if(!Array.isArray(raw?.publicationEvidence?.[account]?.rows))
    for(const r of [...view.rows,...view.recovered])if(r.item?.account===account && (!r.item.channel || r.item.channel===name))collect(r.item);
  for(const id of ambiguous)records.delete(id);
  return [...records.values()];
}
export function agencyRows(raw){
  const source=raw?.daangnStudio;
  if(source?.version!==1 || !Array.isArray(source.rows) || source.rows.length>100) return null;
  try {return snapshot(source.rows).map((r,i)=>{
    return {...r,draft:draftLink(source.rows[i].draftUrl),originalStage:source.rows[i].stage,publishedOn:r.publishedUrl?source.rows[i].publishedOn:null,
      body:draftBody(source.rows[i].body??source.rows[i].draftBody),folder:draftFolder(source.rows[i])};
  });} catch {return null;}
}
export function ownerTransport(win){
  const uid=snsOwnerUid(win);
  const active=()=>!!uid && snsOwnerUid(win)===uid && win.firebase?.auth()?.currentUser?.uid===uid;
  async function request(){
    if(!active())throw Error('소유자 확인 필요');
    const token=await win.firebase.auth().currentUser.getIdToken();
    if(!token||!active())throw Error('세션 변경');
    const url=new URL('/private/snsDashboard.json',config.databaseURL);
    url.searchParams.set('auth',token);
    const res=await win.fetch(url,{method:'GET',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)});
    if(!active())throw Error('세션 변경');
    return res;
  }
  return {active,async read(){
    const res=await request();
    if(!res.ok)throw Error('원본 조회 불가');
    const body=await res.text();
    if(!active()||new TextEncoder().encode(body).length>65536)throw Error('원본 확인 필요');
    const value=JSON.parse(body);
    if(value?.version!==1||!Number.isSafeInteger(value.observedAt)||value.observedAt<=0)throw Error('원본 미연결');
    return value;
  }};
}
