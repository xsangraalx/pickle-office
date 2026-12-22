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
const archiveRange="'발행글_아카이브'!A1:G1000";
const archiveHeaders=['원고ID','발행일','대분류','세부태그','메인키워드','최종제목','발행URL'];
const legacyRanges=Object.freeze(["'콘텐츠관리'!A1:E1700","'콘텐츠관리'!L1:L1700","'콘텐츠관리'!U1:U1700",archiveRange]);
const healthRanges=Object.freeze(["'원고 관리'!A1:F1000","'원고 관리'!L1:L1000",archiveRange]);
export function studioChannelRanges(channel){
  if(channel==='생건')return healthRanges;
  if(channel==='뷰티'||channel==='리빙')return legacyRanges;
  throw Error('unknown_channel');
}
const dayKey=ms=>new Date(ms).toISOString().slice(0,10);
function validDate(v){
  // 원장 발행일은 날짜만, 날짜+시각, 2026. 12. 14. 같은 표기가 섞여 있다.
  const s=norm(v).replace(/[./]/g,'-');
  const m=/^(\d{4})-\s*(\d{1,2})-\s*(\d{1,2})(?:-|\s|$)/.exec(s);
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
      return 'https://blog.naver.com'+u.pathname.replace(/\/$/,'');
    }
  }catch{}
  return null;
}
export function parseStudioChannelSheet({channel,account,valueRanges,now=Date.now(),observedAt=null,completePublicationDates=[]}={}){
  studioChannelRanges(channel);
  if(typeof account!=='string'||!ID.test(account)||!Number.isFinite(now)||!Array.isArray(valueRanges)||
     valueRanges.length!==studioChannelRanges(channel).length)throw Error('source_shape_or_bound');
  const h=channel==='생건',end=h?1000:1700;
  const main=table(valueRanges[0],h?['번호','작성일','상태','카테고리','타겟 키워드','제목']:['ID','상태',channel==='뷰티'?'블로그':'주제','카테고리','발행일'],end);
  const second=table(valueRanges[1],h?['발행 URL']:['최종제목'],end);
  const third=h?null:table(valueRanges[2],['발행URL(선택)'],end);
  const archiveRows=table(valueRanges[h?2:3],archiveHeaders,1000);
  const today=dayKey(now+9*HOUR);
  const dates=Array.from({length:5},(_,i)=>dayKey(now+9*HOUR-(5-i)*DAY));
  const archive=new Map(), archiveClaims=new Map(), invalidIds=new Set(), legacyPosts=[];
  let invalidArchive=0;
  for(const row of archiveRows){
    const id=norm(row[0]), date=validDate(row[1]), title=norm(row[5]), url=naverPostUrl(row[6],account);
    if(!row.some(c=>norm(c)))continue;
    if(!date||date>today){invalidArchive++;continue;}
    // Legacy Living exports may lack a manuscript ID; an account-bound canonical URL
    // still identifies the actual published post. Keep it separate from manuscript IDs.
    if(channel==='리빙'&&!id&&url){
      legacyPosts.push({workId:'archive-naver-'+url.split('/').at(-1),title,publishedOn:date,publishedUrl:url});
      continue;
    }
    if(!ID.test(id)){invalidArchive++;continue;}
    const stored={workId:id,publishedOn:date,publishedUrl:url,title};
    const former=archiveClaims.get(id);
    if(former&&(former.publishedOn!==date||(former.publishedUrl&&url&&former.publishedUrl!==url))){
      invalidIds.add(id);invalidArchive++;continue;
    }
    if(!former||(!former.publishedUrl&&url))archiveClaims.set(id,stored);
  }
  for(const [id,candidate] of archiveClaims)if(!invalidIds.has(id))archive.set(id,candidate);
  const extra=[],metadata=new Map();
  const seen=new Set(),dated=new Map(),drafts=[],publicationById=new Map();
  for(const [id,x] of archive)if(x.publishedUrl)publicationById.set(id,x);
  let total=0,published=0,ready=0,hold=0,unknownState=0,unknownPublishDate=0,unverifiedPublication=0,archiveConflicts=0;
  for(const [i,row] of main.entries()){
    if(!row.some(c=>norm(c)))continue;
    const workId=norm(row[0]), state=norm(row[h?2:1]).replace(/\s+/g,'');
    if(!ID.test(workId)||seen.has(workId))throw Error('source_identity');
    seen.add(workId);total++;
    if(!known.has(state))unknownState++;
    if(state==='보류')hold++;
    else if(has(DRAFT_STATES,state))ready++;
    const title=norm(h?row[5]:second[i]?.[0]);
    const kind=norm(row[3]).match(/공동구매|공구|체험단|키챌|CRM|일반정보|브랜드커넥트/g)?.join(' · ');
    const publishOn=h||state===PUBLISHED?null:validDate(row[4]);
    metadata.set(workId,{kind,publishOn,stock:state==='원고완료'&&!publishOn});
    if(state==='보류'&&title&&!publicationById.has(workId))extra.push({workId,title,draftState:'보류',kind});
    if(state===PUBLISHED){
      published++;
      const source=archive.get(workId);
      const date=h?source?.publishedOn:validDate(row[4]);
      const url=naverPostUrl(h?second[i]?.[0]:third[i]?.[0],account);
      if(date&&date<=today){
        const existing=publicationById.get(workId);
        if(existing){
          if((url&&existing.publishedUrl!==url)||existing.publishedOn!==date)archiveConflicts++;
          else if(!existing.title&&title) publicationById.set(workId,{...existing,title});
        }else if(url&&!invalidIds.has(workId))publicationById.set(workId,{workId,title:title||source?.title,publishedOn:date,publishedUrl:url});
        else unverifiedPublication++;
      }else if(!publicationById.has(workId))unknownPublishDate++;
    } else if(title&&DRAFT_STATES[state]&&!publicationById.has(workId)){
      drafts.push({workId,title,account,channel,publishedOn:null,publishedUrl:null,draftState:DRAFT_STATES[state]});
    }
  }
  const byUrl=new Map(), ambiguousUrls=new Set();
  for(const item of [...publicationById.values(),...legacyPosts]){
    const existing=byUrl.get(item.publishedUrl);
    if(existing&&existing.publishedOn!==item.publishedOn){ambiguousUrls.add(item.publishedUrl);archiveConflicts++;}
    if(!existing)byUrl.set(item.publishedUrl,item);
    else if(!existing.title&&item.title)byUrl.set(item.publishedUrl,{...existing,title:item.title});
  }
  const posts=[];
  for(const [url,item] of byUrl){
    if(ambiguousUrls.has(url))continue;
    dated.set(item.publishedOn,(dated.get(item.publishedOn)??0)+1);
    if(item.title)posts.push({...item,account,channel,draftState:null});
  }
  const items=[...drafts,...posts].map(item=>({...item,...metadata.get(item.workId)}));
  const coverage=new Set(Array.isArray(completePublicationDates)?completePublicationDates.map(validDate):[]);
  const publicationDays=dates.map(date=>({date,count:dated.has(date)?dated.get(date):coverage.has(date)&&!unknownPublishDate&&!unknownState&&!unverifiedPublication&&!invalidArchive&&!archiveConflicts?0:null}));
  return {channel,account,observedAt:Number.isFinite(observedAt)?observedAt:null,publicationDays,items,extra,
    manuscriptSeries:{name:channel,channel,count:total,published:unknownState?null:published,ready:unknownState?null:ready,hold:unknownState?null:hold,readyNow:null,
      note:unknownState?'원장 상태 확인 필요':unknownPublishDate?'일부 발행 날짜 확인 필요':null},
    issues:{unknownState,unknownPublishDate,unverifiedPublication,invalidArchive,archiveConflicts,archiveUnmatched:[...archive.keys()].filter(i=>!seen.has(i)).length}};
}
export async function readStudioChannelSheet({readRanges,spreadsheetId,principal,channel,account,signal,refresh,now,completePublicationDates}){
  if(typeof readRanges!=='function')throw Error('source_unlinked');
  const ranges=studioChannelRanges(channel);
  const r=await readRanges({spreadsheetId,ranges,signal,principal,refresh});
  if(!r||r.spreadsheetId!==spreadsheetId)throw Error('source_shape_or_bound');
  return {...parseStudioChannelSheet({channel,account,valueRanges:r.valueRanges,now,observedAt:r.observedAt,completePublicationDates}),
    sourceUrl:/^[\w-]{10,180}$/.test(spreadsheetId)?'https://docs.google.com/spreadsheets/d/'+spreadsheetId+'/edit':null,stale:r.stale===true,error:r.error??null};
}

/** Apply only the selected channel's proven data. Direct daily counts bypass the
 * legacy bulk feedThrough gate; channelView must consume publicationEvidence
 * for this channel, including a null count, before consulting old feed data. */
export function applyStudioChannelSheet(raw,s){
  if(!raw||typeof raw!=='object'||!s?.account||!s?.channel||!Array.isArray(s.publicationDays)||!Array.isArray(s.items)||!s.manuscriptSeries)
    throw Error('source_shape_or_bound');
  const prev=Array.isArray(raw.manuscripts?.series)?raw.manuscripts.series:[];
  const evidence={rows:s.publicationDays,observedAt:s.observedAt,stale:s.stale===true,error:s.error??null,issues:s.issues};
  const sheetKey={리빙:'living',뷰티:'beauty',생건:'health'}[s.channel];
  return {...raw,publicationEvidence:{...raw.publicationEvidence,[s.account]:evidence},
    blogItems:{...raw.blogItems,[s.account]:[...s.items,...(s.extra||[])]},
    sheetLinks:s.sourceUrl?{...raw.sheetLinks,[sheetKey]:{url:s.sourceUrl}}:raw.sheetLinks,
    manuscripts:{...raw.manuscripts,series:[...prev.filter(row=>(row.channel??row.name)!==s.channel),s.manuscriptSeries]}};
}
