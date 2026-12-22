import {readAgencySheets} from './agency-sheet.mjs';
/* 기존 실데이터 노드를 Studio 화면이 읽는 모양으로 옮깁니다.
 *
 * 원본(읽기 전용):
 *   · `/officeData/sns`            — 채널별 최근 7일 발행량·방문자수·블로그 지수, 주제별 키워드 챌린지 수량
 *   · `/officeData/office`         — 원고 시리즈별 발행·보유·예약 건수, 시트 탭 링크
 *   · `/officeData/sns/studio`     — 원고 한 건 단위(본문·폴더·이미지·시트 행) 기록
 *   · `/private/snsDashboard`      — 예전 후보가 보던 노드(같은 모양이면 함께 씁니다)
 *
 * 규칙
 *   · 없는 값은 0으로 채우지 않고 null(화면은 `미확인`)로 둡니다.
 *   · 한 건 단위 기록은 workId·제목이 확인되는 행만 씁니다.
 *   · 원고 본문·폴더는 다른 화면으로 옮기지 않고, 이 패널 안에서만 읽습니다.
 */
import {FIREBASE_PUBLIC_CONFIG as config} from '../../integration/access-control/config.mjs';
import {snsOwnerUid} from './owner.mjs?v=20261207h';
import {folderLink,folderName} from './studio-daangn.mjs?v=20261207h';
import {draftBody} from './source.mjs?v=20261209-status';

/* 채널 레코드 id → 블로그 계정. 지표 파일(office-data/data/metrics/*)과 같은 id를 씁니다. */
export const CHANNEL_ACCOUNTS=Object.freeze({
  'beauty-main':'xsangraalx','living-main':'mirca1004','health-main':'tatu1545'
});
export const CHANNEL_NAMES=Object.freeze({'beauty-main':'뷰티','living-main':'리빙','health-main':'생건'});
const DAY=86400000, KST=9*3600000;
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const iso=ms=>new Date(ms).toISOString().slice(0,10);


function sourceMillis(value){
  if(typeof value==='number')return Number.isFinite(value) && value>0 && value<8e15 ? value : NaN;
  if(typeof value!=='string')return NaN;
  const match=/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)(Z|[+-]\d{2}:\d{2})?)?$/.exec(value.trim());
  if(!match)return NaN;
  const day=Date.parse(match[1]+'T00:00:00Z');
  if(!Number.isFinite(day)||iso(day).slice(0,10)!==match[1])return NaN;
  return Date.parse(match[1]+'T'+(match[2]||'00:00')+(match[3]||'+09:00'));
}
export function kstStamp(value){
  const ms=sourceMillis(value);
  if(!Number.isFinite(ms))return null;
  const stamp=new Date(ms+KST).toISOString();
  return stamp.slice(5,10)+' '+(typeof value==='string' && value.trim().length===10?'--:--':stamp.slice(11,16));
}
const dateText=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;

/* 주간 슬롯(월요일 시작 7칸) — start와 dates가 서로 맞을 때만 날짜를 믿습니다. */
export function weekDates(week){
  if(typeof week?.start!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(week.start))return null;
  const start=Date.parse(week.start+'T00:00:00Z');
  if(!Number.isFinite(start)||new Date(start).toISOString().slice(0,10)!==week.start)return null;
  const dates=Array.from({length:7},(_,i)=>iso(start+i*DAY));
  const labels=Array.isArray(week.dates)?week.dates:null;
  if(labels&&(labels.length!==7||labels.some((label,i)=>{
    const d=new Date(dates[i]+'T00:00:00Z');
    return label!==`${String(d.getUTCMonth()+1).padStart(2,'0')}.${String(d.getUTCDate()).padStart(2,'0')}`;
  })))return null;
  return dates;
}

function weekRows(channel,week,field){
  const dates=weekDates(week), values=Array.isArray(channel?.[field])?channel[field]:null;
  if(!dates||!values||values.length!==7)return [];
  return dates.map((date,i)=>({date,value:count(values[i])})).filter(row=>row.value!==null);
}

/* RSS 원본은 오늘을 포함한 주간 슬롯이며, 화면에서는 확정 5일만 표시합니다. */
export function publicationDays(sns){
  const byAccount=new Map();
  for(const channel of Array.isArray(sns?.channels)?sns.channels:[]){
    const account=CHANNEL_ACCOUNTS[channel?.id];
    if(!account||channel?.sample===true)continue;
    const rows=weekRows(channel,sns.week,'publish_7d');
    if(!rows.length)continue;
    if(!byAccount.has(account))byAccount.set(account,new Map());
    const values=byAccount.get(account);
    for(const {date,value} of rows){
      // Count the same channel/day once. Conflicting reports are unknown.
      if(!values.has(date))values.set(date,value);
      else if(values.get(date)!==value)values.set(date,null);
    }
  }
  return Object.fromEntries([...byAccount].map(([account,values])=>[account,
    [...values].sort(([a],[b])=>a.localeCompare(b)).map(([date,count])=>({date,count}))
  ]));
}

/* 방문자수 — 집계가 끝난 날만. 오늘 값은 빼고 어제까지 씁니다.
 *
 * 수집기(office-data/data/metrics/public-feed.json)는 `visitors_7d` 를 7칸으로 채우지만,
 * 값이 없는 칸을 지운 5칸짜리 배열로 올라오는 경우가 있어(현재 /officeData/sns 가 그렇다)
 * `visitor_window`(예: 11.30~12.04)를 기준으로 날짜를 붙입니다. 창과 값 길이가 맞지 않으면
 * 추측하지 않고 그 채널의 방문자를 표시하지 않습니다. */
export function visitorDays(sns,now=Date.now()){
  const out={};
  const todayMs=Math.floor((now+KST)/DAY)*DAY, today=iso(todayMs);
  const stampDay=(y,m,d)=>{const t=Date.UTC(y,m-1,d),v=new Date(t);return v.getUTCFullYear()===y&&v.getUTCMonth()===m-1&&v.getUTCDate()===d?t:null;};
  for(const channel of Array.isArray(sns?.channels)?sns.channels:[]){
    const account=CHANNEL_ACCOUNTS[channel?.id];
    if(!account||channel?.sample===true)continue;
    const values=Array.isArray(channel?.visitors_7d)?channel.visitors_7d:null;
    if(!values)continue;
    const window=/^(\d{1,2})[.\/-](\d{1,2})\s*[~～–]\s*(\d{1,2})[.\/-](\d{1,2})$/.exec(String(channel?.visitor_window||''));
    if(!window)continue;
    const year=new Date(todayMs).getUTCFullYear();
    const end=[year,year-1].map(y=>stampDay(y,+window[3],+window[4])).find(d=>d!==null&&d<=todayMs);
    if(end==null)continue;
    const endYear=new Date(end).getUTCFullYear();
    const begin=[endYear,endYear-1].map(y=>stampDay(y,+window[1],+window[2])).find(d=>d!==null&&d<=end);
    if(begin==null)continue;
    const span=Math.round((end-begin)/DAY)+1;
    if(span<1||span>7||values.length!==span)continue;
    const rows=Array.from({length:span},(_,i)=>{
      const date=iso(begin+i*DAY), value=count(values[i]);
      return date<today&&value!==null?{date,visitors:value}:null;
    }).filter(Boolean);
    if(rows.length)out[account]=rows;
  }
  return out;
}

/* 주제별 키워드 챌린지 — 순위가 아니라 참여 수량만 있는 원본 그대로 전달합니다. */
export function challengeView(sns){
  const source=sns?.keyword_challenge;
  if(!source||!Array.isArray(source.topics))return null;
  const topics=source.topics.map(topic=>({
    topic:typeof topic?.topic==='string'?topic.topic.slice(0,40):'',
    owner:typeof topic?.owner==='string'?topic.owner.slice(0,20):null,
    joined:count(topic?.joined),
    tracked:count(topic?.tracked),
    top3:count(topic?.top3_known),
    state:typeof topic?.state==='string'?topic.state.slice(0,12):null,
    asOf:typeof topic?.as_of==='string'?topic.as_of.slice(0,19).replace('T',' '):null
  })).filter(topic=>topic.topic);
  if(!topics.length)return null;
  return {window:typeof source.window==='string'?source.window.slice(0,120):null,topics};
}

/* 원고 시리즈 — 채널별 발행완료·보유·예약 건수(집계). */
export function manuscriptView(office){
  const source=office?.manuscripts;
  if(!source||!Array.isArray(source.series))return null;
  const series=source.series.map(entry=>({
    name:typeof entry?.name==='string'?entry.name.slice(0,40):'',
    channel:typeof entry?.channel==='string'?entry.channel:null,
    published:count(entry?.published),
    ready:count(entry?.ready),
    hold:count(entry?.hold),
    readyNow:count(entry?.ready_now),
    count:count(entry?.count),
    note:typeof entry?.note==='string'?entry.note.slice(0,160):null
  })).filter(entry=>entry.name);
  if(!series.length)return null;

  return {series,asOf:kstStamp(office?.generated_at),source:'시트 집계',
    note:typeof source.note==='string'?source.note.slice(0,240):null};
}


export function sheetLinks(office){
  const sheets=office?.links?.sheets;
  if(!sheets||typeof sheets!=='object')return null;
  const out={};
  for(const [key,value] of Object.entries(sheets)){
    if(!value||typeof value!=='object')continue;
    const tabs=Array.isArray(value.tabs)?value.tabs:[];
    const validTabs=tabs.filter(tab=>tab&&Number.isSafeInteger(tab.gid)&&tab.gid>=0);
    const first=validTabs[0];
    const id=typeof value.id==='string'&&/^[A-Za-z0-9_-]{20,80}$/.test(value.id)?value.id:null;
    const legacy=typeof value.url==='string' &&
      /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+\/edit(?:[?#]gid=\d+)?$/.test(value.url)?value.url:null;
    const document=id?'https://docs.google.com/spreadsheets/d/'+id+'/edit':null;
    const url=document && first ? document+'#gid='+first.gid : legacy || document;
    if(!url)continue;
    out[key]={label:typeof value.label==='string'?value.label.slice(0,40):key,url,
      tab:first&&typeof first.name==='string'?first.name.slice(0,40)
        :typeof value.tab==='string'?value.tab.slice(0,40):null};
    if(document && first){
      out[key].tabs=[...new Map(validTabs.map(tab=>[tab.gid,{
        name:typeof tab.name==='string'?tab.name.slice(0,40):'탭 '+tab.gid,
        url:document+'#gid='+tab.gid
      }])).values()];
    }
  }
  return Object.keys(out).length?out:null;
}


export function freshnessView(sns,office){
  const board=sns?.channel_board?.as_of||{};
  const sheetAt=kstStamp(office?.generated_at);
  const feedRaw=typeof board.feed==='string'?board.feed.trim():'';
  const challengeRaw=typeof board.keyword_challenge==='string'?board.keyword_challenge.trim():'';
  const feedMs=sourceMillis(feedRaw);
  const out={};
  if(sheetAt)out.sheetAt=sheetAt;
  const feedAt=kstStamp(feedRaw);
  if(feedAt)out.feedAt=feedAt;
  const challengeAt=kstStamp(challengeRaw);
  if(challengeAt)out.challengeAt=challengeAt;
  if(Number.isFinite(feedMs))out.feedThrough=iso(feedMs+KST).slice(0,10);
  return Object.keys(out).length?out:null;
}

/* 원고 한 건 단위 기록 — `/officeData/sns/studio`(또는 같은 모양의 예전 노드). */
export function studioItems(node){
  if(node?.version!==1||!node.items||typeof node.items!=='object')return {};
  const out={};
  for(const [account,rows] of Object.entries(node.items)){
    if(!/^[\w-]{1,40}$/.test(account)||!Array.isArray(rows))continue;
    const items=[];
    for(const row of rows.slice(0,200)){
      if(!row||typeof row.workId!=='string'||!/^[\w-]{1,80}$/.test(row.workId))continue;
      if(typeof row.title!=='string'||!row.title.trim())continue;
      const url=value=>typeof value==='string'&&/^https:\/\/[\w.-]+\//.test(value)?value:null;
      const folderUrl=folderLink(row.folderUrl);
      const name=folderName(row.folderName);
      items.push({
        workId:row.workId,title:row.title.trim().slice(0,180),
        channel:typeof row.channel==='string'?row.channel.slice(0,10):null,
        draftState:typeof row.draftState==='string'?row.draftState.slice(0,12):null,
        publishedOn:typeof row.publishedOn==='string'?row.publishedOn.slice(0,10):null,
        publishedUrl:url(row.publishedUrl),draftUrl:url(row.draftUrl),imageUrl:url(row.imageUrl),
        imageId:typeof row.imageId==='string'?row.imageId:null,sheetRowUrl:url(row.sheetRowUrl),
        owner:row.owner,kind:row.kind,submitOn:row.submitOn,groupbuyOpenOn:row.groupbuyOpenOn,
        publishOn:row.publishOn,scheduledOn:row.scheduledOn,deadlineOn:row.deadlineOn,
        instagramUrl:url(row.instagramUrl),history:row.history,stock:row.stock,publishRequested:row.publishRequested,
        carouselRequired:row.carouselRequired,carouselDone:row.carouselDone,instagramRequired:row.instagramRequired,
        inpockRequired:row.inpockRequired,inpockDone:row.inpockDone,inpockOwner:row.inpockOwner,
        body:draftBody(row.body),folderName:name,folderUrl
      });
    }
    if(items.length||(rows.length===0&&node.partial===false))out[account]=items;
  }
  return out;
}

export function daangnNode(node){
  const source=node?.daangn;
  if(source?.version!==1||!Array.isArray(source.rows))return null;
  return {version:1,observedLabel:kstStamp(source.observedAt),partial:source.partial===false?false:true,rows:source.rows.slice(0,100)};
}

/* 두 노드(예전 /private, 새 /officeData/sns/studio)를 합칩니다. 새 노드가 우선입니다. */
export function mergeStudioNodes(primary,legacy){
  const pick=(key)=>primary?.[key]??legacy?.[key];
  const items={...studioItems(legacy||{}),...studioItems(primary||{})};
  const daangn=daangnNode(primary)||daangnNode(legacy)||null;
  const out={version:1,items,keyword_top3:pick("keyword_top3")};
  if(daangn)out.daangnStudio=daangn;
  const observed=[primary?.observedAt,legacy?.observedAt].filter(v=>Number.isSafeInteger(v)&&v>0);
  if(observed.length)out.observedAt=Math.max(...observed);
  return out;
}

/* Studio 가 읽는 raw — 기존 노드에서 옮긴 값 + 한 건 단위 기록. */
export function buildStudioRaw({sns=null,office=null,studio=null,now=Date.now(),sample=false}={}){
  const fresh=freshnessView(sns||{},office||{});
  const raw={
    sample,
    publicationDays:publicationDays(sns||{}),
    visitorDays:visitorDays(sns||{},now),
    keyword_top3:studio?.keyword_top3??sns?.keyword_top3??office?.keyword_top3??[],
    blogItems:{},
    challenge:challengeView(sns||{}),
    manuscripts:manuscriptView(office||{}),
    sheetLinks:sheetLinks(office||{}),
    freshness:fresh,
    feedThrough:fresh?.feedThrough||null,
    weekEnd:dateText(sns?.week?.end),
    observedAt:sns?.generated_at||office?.generated_at||null
  };
  if(studio){
    raw.blogItems=studio.items||{};
    if(studio.daangnStudio)raw.daangnStudio=studio.daangnStudio;
    if(Number.isSafeInteger(studio.observedAt))raw.observedAtMs=studio.observedAt;
  }
  return raw;
}

/* Stable per-feed status; a missing or malformed snapshot is not a zero count. */
function detailState(slots,key,extract){
  let unavailable=false,invalid=false,unknown=false;
  for(const slot of slots){
    if(slot.status==='rejected'){unavailable=true;continue;}
    const node=slot.value;
    if(!node)continue;
    const feed=extract(node);
    if(feed===null)continue;
    if(feed===false || !Array.isArray(feed.rows)){invalid=true;continue;}
    if(feed.rows.length){
      if(key(feed.rows,node))return 'available';
      invalid=true;
    }else if(feed.complete&&!unavailable&&!invalid&&!unknown)return 'empty';
    else unknown=true;
  }
  return invalid?'invalid':unavailable?'error':'unlinked';
}
function detailStatus(slots){
  const blog=Object.fromEntries(Object.values(CHANNEL_ACCOUNTS).map(account=>[
    account,detailState(slots,(_,node)=>!!studioItems(node)[account],node=>{
      if(node.items==null)return null;
      if(node.version!==1||typeof node.items!=='object'||Array.isArray(node.items))return false;
      if(!Object.hasOwn(node.items,account))return null;
      return {rows:node.items[account],complete:node.partial===false};
    })
  ]));
  const agency=detailState(slots,(_,node)=>!!daangnNode(node),node=>{
    if(node.daangn==null)return null;
    const feed=node.daangn;
    return feed.version===1?{rows:feed.rows,complete:feed.partial===false}:false;
  });
  return {blog,agency};
}

const MAX_BYTES=262144, TIMEOUT=9000;
async function readNode(win,path,token){
  const url=new URL(path,config.databaseURL);
  url.searchParams.set('auth',token);
  const res=await win.fetch(url,{method:'GET',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(TIMEOUT)});
  if(!res.ok)throw Error('HTTP '+res.status);
  const text=await res.text();
  if(new TextEncoder().encode(text).length>MAX_BYTES)throw Error('원본 확인 필요');
  const value=JSON.parse(text||'null');
  if(value!==null&&(typeof value!=='object'||Array.isArray(value)))throw Error('원본 형식 확인 필요');
  return value;
}

/* 자동화 메인 직접 지시 — 마을 채팅(/messages)이 상태 큐입니다.
 * 원고ID+단계로 만든 결정적 키를 잠금으로 써서 같은 지시를 두 번 만들지 않습니다.
 * 상태: pending=수신 대기, received/working=착수함, answered/done=완료, error=전달 실패(재시도 가능).
 * 새 RTDB 노드를 만들지 않으므로 규칙 변경 없이 기존 허용 노드만 씁니다. */
export const INSTRUCTION_OWNERS=Object.freeze({'꼬미':'kkoomi','채티':'chati','곰뎅':'gomdeng','뮤즈':'muse','포로리':'porori','뭉치':'mungchi'});
export function instructionKey(workId,stage){
  const id=String(workId||'').trim(), n=Number(stage);
  if(!/^[\w-]{1,80}$/.test(id)||![1,2,3,4,5].includes(n))return null;
  return 'auto-'+id+'-s'+n;
}
export function instructionStatusLabel(status){
  if(status==='pending')return '수신 대기';
  if(['received','seen','reading','working','running'].includes(status))return '착수함';
  if(['answered','done'].includes(status))return '완료';
  if(['error','failed'].includes(status))return '전달 실패 · 재시도 가능';
  return '수신 대기';
}
const MUSE_RELAY_PUB_B64="MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA5zzdanAs0mTRE+c8HCA8a6g9dW7sXaBIzFADcEw+5Px3c0afEnXzZLxXSVCeV89bm7zsJTemSUtWmoHmIyZdT/ES1VgdENr5t0nYfbZUAcg2HgZkiigSs/3QfxEgdzsfLV8l3qMETUgBS6kS5ZEJXkAeLFlm4+RUeA77ZvgTSWXjTOPsL8SPDj6rqik7axy+Q0a0Pg418BAQ+ot4dIeaJ7rS7tgt1n1hAzrmkPIL196FuHhU6OFLCbCgVusTpnkI+dczt3ZcXJhiJYN4Id874JTcBMky4ZFMLLzJVa0ACj0V2VDpR7QNSVHbR34GaZ5mc/nxk/ub7wCBwcjmzEWvWQIDAQAB";
function b64buf(buf){let bin='';const b=new Uint8Array(buf);for(let i=0;i<b.length;i+=1)bin+=String.fromCharCode(b[i]);return btoa(bin);}

/* 화면 안에서만 쓰는 세션 — 소유자로 확인된 동안에만 노드를 읽고, 직접 지시를 기록합니다. */
export function createPageTransport(win,{now=Date.now()}={}){
  const initialUser=win.firebase?.auth()?.currentUser;
  const active=()=>!!initialUser&&win.firebase?.auth()?.currentUser===initialUser&&snsOwnerUid(win)===initialUser.uid;
  function ownerSession(){
    if(!active())throw Error('소유자 확인 필요');
    const user=win.firebase.auth().currentUser, uid=user.uid;
    return ()=>active()&&win.firebase.auth().currentUser===user&&snsOwnerUid(win)===uid;
  }
  async function readAgency({force=false}={}){
    const sameSession=ownerSession();
    const sheets=win.OfficeSheets;
    if(typeof sheets?.readAgencyRanges!=='function')throw Error('대행 원장 인증 미연결');
    let agencyReadAt=null,agencyDirectStale=false;
    const data=await readAgencySheets(async ranges=>{
      const response=await sheets.readAgencyRanges(ranges,{force});
      if(Array.isArray(response))return response;
      const observedAt=response?.observedAt??response?.readAt;
      if(Number.isFinite(observedAt)&&observedAt>0)agencyReadAt=observedAt;
      agencyDirectStale=response?.stale===true;
      return response?.valueRanges;
    });
    if(!sameSession()||win.OfficeSheets!==sheets)throw Error('세션 변경');
    return {agencyDirectSheets:data,agencyDirectStatus:'available',agencyReadAt,agencyDirectStale};
  }
  async function read(){
    if(!active())throw Error('소유자 확인 필요');
    const user=win.firebase.auth().currentUser;
    const uid=user.uid;
    const sameSession=()=>active()&&win.firebase.auth().currentUser===user&&snsOwnerUid(win)===uid;
    const token=await user.getIdToken();
    if(!token||!sameSession())throw Error('세션 변경');
    const settled=await Promise.allSettled([
      readNode(win,'/officeData/sns.json',token),
      readNode(win,'/officeData/office.json',token),
      readNode(win,'/officeData/sns/studio.json',token),
      readNode(win,'/private/snsDashboard.json',token)
    ]);
    if(!sameSession())throw Error('세션 변경');
    const [sns,office,studio,legacy]=settled.map(result=>result.status==='fulfilled'?result.value:null);
    if(!sns&&!office&&!studio&&!legacy)throw Error('원본 조회 불가');
    const raw=buildStudioRaw({sns,office,studio:studio||legacy?mergeStudioNodes(studio,legacy):null,now:typeof now==='function'?now():now});
    return {...raw,detailStatus:detailStatus(settled.slice(2))};
  }
  async function authedFetch(path,{method='GET',body=null,headers={}}={}){
    const sameSession=ownerSession();
    const user=win.firebase.auth().currentUser;
    const token=await user.getIdToken();
    if(!token||!sameSession())throw Error('세션 변경');
    const url=new URL(path,config.databaseURL);
    url.searchParams.set('auth',token);
    const res=await win.fetch(url,{method,cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(TIMEOUT),
      headers:{...(body==null?{}:{'Content-Type':'application/json'}),...headers},
      ...(body==null?{}:{body:JSON.stringify(body)})});
    if(!sameSession())throw Error('세션 변경');
    return res;
  }
  async function relayMuse(text,at){
    const cryptoApi=win.crypto||globalThis.crypto;
    if(!cryptoApi?.subtle)throw Error('릴레이 암호화 불가');
    const der=Uint8Array.from(atob(MUSE_RELAY_PUB_B64),c=>c.charCodeAt(0));
    const pub=await cryptoApi.subtle.importKey('spki',der,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
    const aes=await cryptoApi.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
    const iv=cryptoApi.getRandomValues(new Uint8Array(12));
    const data=await cryptoApi.subtle.encrypt({name:'AES-GCM',iv},aes,new TextEncoder().encode(text));
    const raw=await cryptoApi.subtle.exportKey('raw',aes);
    const wrapped=await cryptoApi.subtle.encrypt({name:'RSA-OAEP'},pub,raw);
    const res=await authedFetch('/meta/museMentions.json',{method:'POST',
      body:{at,iv:b64buf(iv),key:b64buf(wrapped),data:b64buf(data),v:1}});
    if(!res.ok)throw Error('뮤즈 릴레이 실패');
  }
  async function readInstruction(key){
    if(!/^[A-Za-z0-9_-]{1,120}$/.test(String(key||'')))return null;
    const res=await authedFetch('/messages/'+key+'.json');
    if(!res.ok)throw Error('지시 상태 조회 불가');
    const value=await res.json().catch(()=>null);
    if(!value||typeof value!=='object'||value.automation?.lockKey!==key)return null;
    return {key,status:value.status||'pending',label:instructionStatusLabel(value.status),
      createdAt:value.createdAt||null,retryCount:value.retryCount||0,errorReason:value.errorReason||''};
  }
  async function sendInstruction({key,owner,text,workId=null,stage=null,channel='',kind='restart'}={}){
    if(!/^[A-Za-z0-9_-]{1,120}$/.test(String(key||'')))throw Error('지시 잠금 키 확인 필요');
    if(!INSTRUCTION_OWNERS[owner])throw Error('담당 AI 확인 필요');
    const body=String(text||'').trim();
    if(!body||body.length>5000)throw Error('지시문 확인 필요');
    const path='/messages/'+key+'.json';
    const before=await authedFetch(path,{headers:{'X-Firebase-ETag':'true'}});
    if(!before.ok)throw Error('지시 큐 조회 불가');
    const etag=before.headers?.get?.('ETag')||before.headers?.get?.('etag')||null;
    const existing=await before.json().catch(()=>null);
    const nowMs=Date.now();
    if(existing&&typeof existing==='object'){
      if(existing.automation?.lockKey!==key)throw Error('같은 키의 다른 지시가 있습니다');
      if(!['error','failed'].includes(existing.status)){
        return {key,status:existing.status||'pending',label:instructionStatusLabel(existing.status),duplicate:true};
      }
      const retry=await authedFetch(path,{method:'PATCH',body:{text:body,status:'pending',errorReason:'',
        retryCount:(Number(existing.retryCount)||0)+1,retriedAt:nowMs,
        automation:{kind,workId,stage,channel,owner,lockKey:key,version:1}}});
      if(!retry.ok)throw Error('지시 재전송 불가');
    }else{
      const user=win.firebase.auth().currentUser;
      const payload={sender:'대표님',senderId:'boss',authorUid:user.uid,target:'@'+owner,mentions:['@'+owner],
        text:body,createdAt:nowMs,createdAtISO:new Date(nowMs).toISOString(),status:'pending',
        room:'pickle-office',v:1,automation:{kind,workId,stage,channel,owner,lockKey:key,version:1}};
      const put=await authedFetch(path,{method:'PUT',body:payload,
        headers:etag?{'If-Match':etag}:{}});
      if(put.status===412){
        const again=await readInstruction(key);
        if(again)return {...again,duplicate:true};
        throw Error('지시 잠금 경합');
      }
      if(!put.ok)throw Error('지시 전달 불가');
    }
    try{await authedFetch('/meta.json',{method:'PATCH',
      body:{lastMessageAt:nowMs,lastSenderId:'boss',updatedAtISO:new Date(nowMs).toISOString()}});}catch{}
    let relayFailed=false;
    if(owner==='뮤즈'){try{await relayMuse(body,nowMs);}catch{relayFailed=true;}}
    return {key,status:'pending',label:'수신 대기',duplicate:false,relayFailed};
  }
  return {active,read,readAgency,sendInstruction,readInstruction};
}
