const DAY=86400000;
const HOUR=3600000;
const norm=v=>String(v??'').trim();
const ID=/^[\w-]{1,80}$/;
const PUBLISHED='발행완료';
const DRAFT_STATES=Object.freeze({
  검수필요:'검수 대기', 검수완료:'검수 완료', 원고완료:'발행 준비 완료',
  초안완료:'검수 대기', 예약완료:'발행 예정', 발행대기:'발행 준비 완료',
  발행예정:'발행 예정', 발행예약:'발행 예정', 작성중:'작성 중', 보류:''
});
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const known=new Set([PUBLISHED,...Object.keys(DRAFT_STATES)]);
const legacyRanges=Object.freeze(["'콘텐츠관리'!A1:E1700","'콘텐츠관리'!L1:L1700","'콘텐츠관리'!U1:U1700"]);
const healthRanges=Object.freeze(["'원고 관리'!A1:F1000","'원고 관리'!L1:L1000","'발행글_아카이브'!A1:B1000"]);
export function studioChannelRanges(channel){
  if(channel==='생건')return healthRanges;
  if(channel==='뷰티'||channel==='리빙')return legacyRanges;
  throw Error('unknown_channel');
}
const dayKey=ms=>new Date(ms).toISOString().slice(0,10);
function validDate(v){
  const s=norm(v).replace(/[./]/g,'-');
  const m=/^(\d{4})-\s*(\d{1,2})-\s*(\d{1,2})$/.exec(s);
  if(!m)return null;
  const d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
  const ms=Date.parse(d+'T00:00:00Z');
  return Number.isFinite(ms)&&dayKey(ms)===d?d:null;
}
function table(v,headers,end){
  const a=v?.values;
  if(!Array.isArray(a)||!Array.isArray(a[0])||a.length>=end||!headers.every((h,i)=>norm(a[0][i])===h))throw Error('source_shape_or_bound');
  if(a.some(r=>!Array.isArray(r)))throw Error('source_shape_or_bound');
  return a.slice(1);
}
function naverPostUrl(v,account){
  if(!/^[\w-]+$/.test(account))return null;
  try{
    const u=new URL(norm(v));
    if(u.protocol==='https:'&&['blog.naver.com','m.blog.naver.com'].includes(u.hostname)&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&
      u.pathname.split('/')[1]===account&&/^\/[\w-]+\/\d+\/?$/.test(u.pathname)){
      u.hostname='blog.naver.com';return u.href;
    }
  }catch{}
  return null;
}
export function parseStudioChannelSheet({channel,account,valueRanges,now=Date.now(),observedAt=null,completePublicationDates=[]}={}){
  studioChannelRanges(channel);
  if(typeof account!=='string'||!ID.test(account)||!Number.isFinite(now)||!Array.isArray(valueRanges)||valueRanges.length!==3)throw Error('source_shape_or_bound');
  const h=channel==='생건',end=h?1000:1700;
  const main=table(valueRanges[0],h?['번호','작성일','상태','카테고리','타겟 키워드','제목']:['ID','상태',channel==='뷰티'?'블로그':'주제','카테고리','발행일'],end);
  const second=table(valueRanges[1],h?['발행 URL']:['최종제목'],end);
  const third=table(valueRanges[2],h?['원고ID','발행일']:['발행URL(선택)'],end);
  const archive=new Map();
  if(h)for(const [rawId,rawDate] of third){
    const id=norm(rawId),date=validDate(rawDate);
    if(!id&&!norm(rawDate))continue;
    if(!ID.test(id)||!date||archive.has(id))throw Error('archive_identity_or_date');
    archive.set(id,date);
  }
  const today=dayKey(now+9*HOUR);
  const dates=Array.from({length:5},(_,i)=>dayKey(now+9*HOUR-(5-i)*DAY));
  const seen=new Set(),dated=new Map(),items=[];
  let total=0,published=0,ready=0,hold=0,unknownState=0,unknownPublishDate=0;
  for(const [i,row] of main.entries()){
    if(!row.some(c=>norm(c)))continue;
    const workId=norm(row[0]), state=norm(row[h?2:1]).replace(/\s+/g,'');
    if(!ID.test(workId)||seen.has(workId))throw Error('source_identity');
    seen.add(workId);total++;
    if(!known.has(state))unknownState++;
    if(state==='보류')hold++;
    else if(has(DRAFT_STATES,state))ready++;
    const isPublished=state===PUBLISHED;
    let publishedOn=null;
    if(isPublished){
      published++;
      const when=h?archive.get(workId):validDate(row[4]);
      if(when&&when<=today){publishedOn=when;dated.set(when,(dated.get(when)??0)+1);}
      else unknownPublishDate++;
    }
    const title=norm(h?row[5]:second[i]?.[0]);
    const publishedUrl=publishedOn?naverPostUrl(h?second[i]?.[0]:third[i]?.[0],account):null;
    if(title&&(publishedUrl||DRAFT_STATES[state]))
      items.push({workId,title,account,channel,publishedOn,publishedUrl,draftState:DRAFT_STATES[state]||null});
  }
  const coverage=new Set(Array.isArray(completePublicationDates)?completePublicationDates.map(validDate):[]);
  const publicationDays=dates.map(date=>({date,count:dated.has(date)?dated.get(date):coverage.has(date)&&!unknownPublishDate&&!unknownState?0:null}));
  return {channel,account,observedAt:Number.isFinite(observedAt)?observedAt:null,publicationDays,items,
    manuscriptSeries:{name:channel,channel,count:total,published:unknownState?null:published,ready:unknownState?null:ready,hold:unknownState?null:hold,readyNow:null,
      note:unknownState?'원장 상태 확인 필요':unknownPublishDate?'일부 발행 날짜 확인 필요':null},
    issues:{unknownState,unknownPublishDate,archiveUnmatched:h?[...archive.keys()].filter(i=>!seen.has(i)).length:0}};
}
export async function readStudioChannelSheet({readRanges,spreadsheetId,principal,channel,account,signal,refresh,now,completePublicationDates}){
  if(typeof readRanges!=='function')throw Error('source_unlinked');
  const ranges=studioChannelRanges(channel);
  const r=await readRanges({spreadsheetId,ranges,signal,principal,refresh});
  if(!r||r.spreadsheetId!==spreadsheetId)throw Error('source_shape_or_bound');
  return {...parseStudioChannelSheet({channel,account,valueRanges:r.valueRanges,now,observedAt:r.observedAt,completePublicationDates}),stale:r.stale===true,error:r.error??null};
}

/** Apply only the selected channel's proven data. Direct daily counts bypass the
 * legacy bulk feedThrough gate; channelView must consume publicationEvidence
 * for this channel, including a null count, before consulting old feed data. */
export function applyStudioChannelSheet(raw,s){
  if(!raw||typeof raw!=='object'||!s?.account||!s?.channel||!Array.isArray(s.publicationDays)||!Array.isArray(s.items)||!s.manuscriptSeries)
    throw Error('source_shape_or_bound');
  const prev=Array.isArray(raw.manuscripts?.series)?raw.manuscripts.series:[];
  const evidence={rows:s.publicationDays,observedAt:s.observedAt,stale:s.stale===true,error:s.error??null,issues:s.issues};
  return {...raw,publicationEvidence:{...raw.publicationEvidence,[s.account]:evidence},
    blogItems:{...raw.blogItems,[s.account]:s.items},
    manuscripts:{...raw.manuscripts,series:[...prev.filter(row=>(row.channel??row.name)!==s.channel),s.manuscriptSeries]}};
}
