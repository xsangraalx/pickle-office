import {rankingRanges,projectRanking,projectRecommendations} from '../studio/ranking-sheets.mjs';
import {studioChannelRanges,readStudioChannelSheet,applyStudioChannelSheet} from '../studio/channel-sheets.mjs?v=20261212-backlog';
import {snsRosterRanges,projectSnsRoster} from '../sns/roster-sheet.mjs';
import {naverMetricsRanges,projectNaverMetrics} from '../sns/naver-metrics-sheet.mjs';
import {channels} from '../studio/source.mjs';
import {createOwnerSheetReader} from './owner-sheet-reader.mjs?v=20261217-tab-lease';
import {studioCrmRanges,parseStudioCrm} from '../studio/crm-source.mjs?v=20261213-crm';
import {createAgencyOwnerBridge} from '../studio/agency-owner-bridge.mjs?v=20261212-backlog';
import {agencyRanges} from '../studio/agency-sheet.mjs';
import {agencySettlementRanges} from '../studio/agency-settlement-projection.mjs?v=20261212-backlog';
import {createPoniqOwnerHost} from '../poniq/owner-sheets-host.mjs?v=20261214-read-retry';
import {poniqRanges} from '../poniq/sheet-source.mjs?v=20261214-read-retry';

import {FIREBASE_PUBLIC_CONFIG} from '../../integration/access-control/config.mjs';
import {revenueRanges,projectRevenue} from './revenue-source.mjs';

import {manuscriptFeeRanges,projectManuscriptFees,applyManuscriptFees} from './manuscript-fees.mjs?v=20261215-fees';

const CRM_CHANNELS=new Set(["리빙","뷰티"]);
const GROUPBUY_RANGES=Object.freeze(["'3. 공동구매'!A3:W","'3. 공동구매'!X3:X"]);
// Education blog automation ledger ('CRM 교육 블로그 자동화', tab 콘텐츠관리).
// Read only the display columns; the 원고 본문 column is never fetched.
const EDUCATION_RANGES=Object.freeze(["'콘텐츠관리'!A2:D","'콘텐츠관리'!J2:J","'콘텐츠관리'!P2:P","'콘텐츠관리'!V2:Y"]);
const keyOk=x=>typeof x==='string'&&/^[\w-]{10,180}$/.test(x);
export function installOfficeSheets(win,config){
  const {getPrincipal,workbookId,launchWorkbookId,sourcingWorkbookId,initTokenClient}=config;
  const ids=[workbookId,launchWorkbookId,sourcingWorkbookId];
  if(win.OfficeSheets || new Set(ids).size!==3 || ids.some(id=>typeof id!=='string'||!/^[\w-]{10,180}$/.test(id))
     || typeof getPrincipal!=='function'||typeof initTokenClient!=='function')throw Error('invalid_owner_config');
  const books={...config.studioWorkbookIds};
  const allowed={};
  for(const [channel,id] of Object.entries(books)){
    if(!Object.hasOwn(channels,channel)||typeof id!=='string'||!/^[\w-]{10,180}$/.test(id)||[workbookId,launchWorkbookId,sourcingWorkbookId].includes(id))throw Error('invalid_channel_config');
    ids.push(id);
    allowed[id]=[...new Set([...(allowed[id]||[]),...studioChannelRanges(channel),...rankingRanges(channel),...(CRM_CHANNELS.has(channel)?studioCrmRanges(channel):[])])];
  }
  const sns=config.snsWorkbookId;
  if(sns){if(!/^[\w-]{10,180}$/.test(sns)||ids.includes(sns))throw Error('invalid_sns_config');allowed[sns]=snsRosterRanges;}
  const revenue=config.revenueWorkbookId;
  if(revenue){if(!keyOk(revenue)||ids.includes(revenue)||revenue===sns)throw Error('invalid_revenue_config');allowed[revenue]=revenueRanges;}
  const naverMetrics=config.naverMetricsWorkbookId;
  if(naverMetrics){if(!keyOk(naverMetrics)||ids.includes(naverMetrics)||naverMetrics===sns||naverMetrics===revenue)throw Error('invalid_naver_metrics_config');allowed[naverMetrics]=naverMetricsRanges;}
  // The groupbuy ledger id must not wait for the whole /officeData load
  // (officeLoaded): on PC that load can stall or never complete, which
  // left this page on "원장 확인 중…" even after Sheets authorization
  // succeeded. Resolve it from the small owner-only links leaf instead,
  // the same pointer prepareFeeSource already reads.
  let groupbuyLink=null, groupbuyLinkJob=null, groupbuyLinkRevision=0;
  // Diagnostic stage only (no ids/tokens): shown on the groupbuy page so
  // one screenshot identifies where the connection stops.
  let groupbuyDiag={stage:'idle',code:'',at:0};
  const setDiag=(stage,code='')=>{groupbuyDiag={stage,code:String(code||''),at:Date.now()};};
  const clearGroupbuyLink=()=>{groupbuyLinkRevision++;groupbuyLink=null;groupbuyLinkJob=null;setDiag('idle');};
  const groupbuySource=principal=>{
    // The main blog-ops workbook may legitimately be the same workbook as
    // another configured source; the reader still only allows the
    // groupbuy ranges for it, so overlap is not a reason to reject it.
    const cached=groupbuyLink?.principal===principal?groupbuyLink.id:null;
    const linked=cached??win.OfficeGroupbuySource?.(principal)??config.groupbuyWorkbookId;
    return keyOk(linked)?linked:null;
  };
  const educationSource=principal=>{
    const cached=groupbuyLink?.principal===principal?groupbuyLink.eduId:null;
    const linked=cached??config.educationWorkbookId;
    return keyOk(linked)?linked:null;
  };
  function registryIdOf(ent){
    const raw=typeof ent==='string'?ent:ent?.id??ent?.spreadsheetId??ent?.url??ent?.href;
    if(typeof raw!=='string')return null;
    const m=raw.match(/\/spreadsheets\/d\/([\w-]{10,180})/);
    return m?m[1]:/^[\w-]{10,180}$/.test(raw)?raw:null;
  }
  function educationIdFromRegistry(registry){
    // Only an explicit links.sheets.education entry may select the education
    // ledger. Never infer it from a tab name (콘텐츠관리 is shared by other
    // automation workbooks): when it is missing, stay unconfigured.
    if(!Object.hasOwn(registry??{},'education'))return null;
    return registryIdOf(registry.education);
  }
  function groupbuyIdFromRegistry(registry){
    const idOf=ent=>{
      const raw=typeof ent==='string'?ent:ent?.id??ent?.spreadsheetId??ent?.url??ent?.href;
      if(typeof raw!=='string')return null;
      const m=raw.match(/\/spreadsheets\/d\/([\w-]{10,180})/);
      return m?m[1]:/^[\w-]{10,180}$/.test(raw)?raw:null;
    };
    const byTab=Object.values(registry??{}).find(ent=>{
      const tabs=Array.isArray(ent?.tabs)?ent.tabs.map(t=>t?.name):Object.keys(ent?.tabs??{});
      return tabs.includes('3. 공동구매');
    });
    return idOf(registry?.blog_ops)??idOf(byTab);
  }
  async function prepareGroupbuySource(principal){
    if(groupbuySource(principal)&&educationSource(principal)){setDiag('source','cached');return true;}
    if(groupbuyLink?.principal===principal&&Date.now()<groupbuyLink.until){if(groupbuyDiag.stage==='idle')setDiag('source','negative_cached');return false;}
    if(groupbuyLinkJob?.principal===principal)return groupbuyLinkJob.promise;
    const user=win.firebase?.auth?.()?.currentUser, revision=groupbuyLinkRevision;
    const same=()=>getPrincipal()===principal&&user?.uid===principal&&revision===groupbuyLinkRevision;
    if(!same()){setDiag('source','no_session');return false;}
    setDiag('source','resolving');
    const job={principal};groupbuyLinkJob=job;
    job.promise=(async()=>{
      try{
        const token=await Promise.race([user.getIdToken(),new Promise((_,rej)=>setTimeout(()=>rej(Error('id_token_timeout')),8000))]);
        if(!same()){setDiag('source','session_changed');return false;}
        setDiag('source','links_fetch');
        const url=new URL('/officeData/office/links/sheets.json',FIREBASE_PUBLIC_CONFIG.databaseURL);
        url.searchParams.set('auth',token);
        const res=await win.fetch(url,{cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
        if(!same())return false;
        if(!res.ok){groupbuyLink={principal,id:groupbuySource(principal),eduId:educationSource(principal),until:Date.now()+60000};setDiag('source','links_http_'+res.status);return false;}
        const data=await res.json();
        if(!same())return false;
        const id=groupbuyIdFromRegistry(data)??groupbuySource(principal);
        const eduId=educationIdFromRegistry(data)??educationSource(principal);
        groupbuyLink={principal,id,eduId,until:Date.now()+(id?300000:60000)};
        setDiag('source',id?'found':'not_in_links');
        return !!id;
      }catch(e){
        setDiag('source',e?.name==='TimeoutError'?'links_timeout':(e?.message||'links_error'));
        if(same())groupbuyLink={principal,id:groupbuySource(principal),eduId:educationSource(principal),until:Date.now()+60000};
        return false;
      }
    })().finally(()=>{if(groupbuyLinkJob===job)groupbuyLinkJob=null;});
    return job.promise;
  }
  // Revenue is a standalone 2D page; never wait on the optional 3D scene.
  let feeLink=null, feeLinkJob=null, feeLinkRevision=0;
  const clearFeeLink=()=>{feeLinkRevision++;feeLink=null;feeLinkJob=null;};
  const feeSource=principal=>{
    const linked=feeLink?.principal===principal?feeLink.id:null;
    return keyOk(linked)?linked:null;
  };
  async function prepareFeeSource(principal){
    if(feeSource(principal)&&Date.now()<feeLink.until)return;
    if(feeLinkJob?.principal===principal)return feeLinkJob.promise;
    const user=win.firebase?.auth?.()?.currentUser, revision=feeLinkRevision;
    const same=()=>getPrincipal()===principal&&user?.uid===principal&&revision===feeLinkRevision;
    if(!same())return;
    const job={principal};feeLinkJob=job;
    job.promise=(async()=>{
      const token=await user.getIdToken();
      if(!same())return;
      // Reuse the existing owner-only source pointer; amounts come only from Sheets.
      const url=new URL('/officeData/office/links/sheets.json',FIREBASE_PUBLIC_CONFIG.databaseURL);
      url.searchParams.set('auth',token);
      const res=await win.fetch(url,{cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
      if(!same())return;
      if(res.status===401||res.status===403){feeLink=null;return;}
      if(!res.ok)return;
      const data=await res.json();
      if(same())feeLink={principal,id:data?.blog_ops?.id??null,until:Date.now()+300000};
    })().finally(()=>{if(feeLinkJob===job)feeLinkJob=null;});
    return job.promise;
  }
  // 네이버 지표 원장: 설정에 없으면 owner-only links 레지스트리에서
  // '인플 지표' 탭을 가진 원장을 찾는다(공동구매와 같은 포인터 재사용).
  // 못 찾으면 SNS 화면의 최초 1회 연결 폼으로 받는다.
  let naverLink=null, naverLinkJob=null, naverLinkRevision=0;
  const clearNaverLink=()=>{naverLinkRevision++;naverLink=null;naverLinkJob=null;};
  const naverMetricsSource=principal=>{
    const linked=naverLink?.principal===principal?naverLink.id:naverMetrics;
    return keyOk(linked)?linked:null;
  };
  function naverIdFromRegistry(registry){
    const entries=Object.entries(registry??{});
    const byTab=entries.find(([,ent])=>{
      const tabs=Array.isArray(ent?.tabs)?ent.tabs.map(t=>t?.name):Object.keys(ent?.tabs??{});
      return tabs.includes('인플 지표');
    });
    if(byTab)return registryIdOf(byTab[1]);
    const byKey=entries.find(([key])=>/naver|influ|sns.?metric/i.test(key));
    return byKey?registryIdOf(byKey[1]):null;
  }
  async function prepareNaverMetricsSource(principal){
    if(naverMetricsSource(principal))return true;
    if(naverLink?.principal===principal&&Date.now()<naverLink.until)return false;
    if(naverLinkJob?.principal===principal)return naverLinkJob.promise;
    const user=win.firebase?.auth?.()?.currentUser, revision=naverLinkRevision;
    const same=()=>getPrincipal()===principal&&user?.uid===principal&&revision===naverLinkRevision;
    if(!same())return false;
    const job={principal};naverLinkJob=job;
    job.promise=(async()=>{
      try{
        const token=await Promise.race([user.getIdToken(),new Promise((_,rej)=>setTimeout(()=>rej(Error('id_token_timeout')),8000))]);
        if(!same())return false;
        const url=new URL('/officeData/office/links/sheets.json',FIREBASE_PUBLIC_CONFIG.databaseURL);
        url.searchParams.set('auth',token);
        const res=await win.fetch(url,{cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
        if(!same())return false;
        if(!res.ok){naverLink={principal,id:null,until:Date.now()+60000};return false;}
        const data=await res.json();
        if(!same())return false;
        const id=naverIdFromRegistry(data);
        naverLink={principal,id,until:Date.now()+(id?300000:60000)};
        return !!id;
      }catch{
        if(same())naverLink={principal,id:null,until:Date.now()+60000};
        return false;
      }
    })().finally(()=>{if(naverLinkJob===job)naverLinkJob=null;});
    return job.promise;
  }
  const reader=createOwnerSheetReader({...config,extraAllowed:(principal,id,range)=>(naverMetricsRanges.includes(range)&&id===naverMetricsSource(principal))||(GROUPBUY_RANGES.includes(range)&&id===groupbuySource(principal))||(EDUCATION_RANGES.includes(range)&&id===educationSource(principal))||(manuscriptFeeRanges.includes(range)&&id===feeSource(principal)),allowlist:{...allowed,
    [workbookId]:[...new Set([...agencyRanges,...agencySettlementRanges])],
    [launchWorkbookId]:poniqRanges.launch,[sourcingWorkbookId]:poniqRanges.sourcing
  }});
  function hasChannel(channel){return Object.hasOwn(books,channel);}
  async function readChannel(channel,{force=false,includeRanking=true}={}){
    if(!hasChannel(channel))throw Error('unknown_channel');
    const principal=getPrincipal();
    const result=await readStudioChannelSheet({readRanges:reader.readRanges,spreadsheetId:books[channel],
      principal,channel,account:channels[channel],refresh:force});
    if(!principal||principal!==getPrincipal())throw Error('session_changed');
    const studio=applyStudioChannelSheet({},result);
    if(includeRanking&&rankingRanges(channel).length){
      try {
        const rank=await reader.readRanges({spreadsheetId:books[channel],ranges:rankingRanges(channel),principal,refresh:force});
        const snapshot=projectRanking(channel,rank);
        studio.rankingRecommendations=projectRecommendations(channel,rank);
        studio.rankingStale=rank.stale===true;
        if(snapshot){studio.keyword_top3=[snapshot];studio.rankingStale=rank.stale===true;}
      }catch(e){if(e?.code==='session_changed')throw e;}
      if(principal!==getPrincipal())throw Error('session_changed');
    }
    return studio;
  }
  async function readSnsRoster({force=false}={}){
    const principal=getPrincipal();
    if(!principal||!sns)throw Object.assign(Error('sns_source_unconfigured'),{code:'sns_source_unconfigured'});
    const response=await reader.readRanges({spreadsheetId:sns,ranges:snsRosterRanges,principal,refresh:force});
    if(principal!==getPrincipal())throw Object.assign(Error('session_changed'),{code:'session_changed'});
    return {...projectSnsRoster(response),error:response.error??null};
  }
  async function readNaverMetrics({force=false}={}){
    const principal=getPrincipal();
    if(principal)await prepareNaverMetricsSource(principal);
    const id=principal&&naverMetricsSource(principal);
    if(!id)throw Object.assign(Error('naver_metrics_source_unconfigured'),{code:'naver_metrics_source_unconfigured'});
    const response=await reader.readRanges({spreadsheetId:id,ranges:naverMetricsRanges,principal,refresh:force});
    if(getPrincipal()!==principal||naverMetricsSource(principal)!==id)throw Object.assign(Error('session_changed'),{code:'session_changed'});
    return {...projectNaverMetrics(response),error:response.error??null};
  }
  function hasCrm(channel){return CRM_CHANNELS.has(channel)&&hasChannel(channel)&&studioCrmRanges(channel).length>0;}
  async function readCrm(channel,{force=false}={}){
    const principal=getPrincipal();if(!principal||!hasCrm(channel))throw Object.assign(Error('crm_source_unconfigured'),{code:'crm_source_unconfigured'});
    const result=await reader.readRanges({spreadsheetId:books[channel],ranges:studioCrmRanges(channel),principal,refresh:force});
    if(principal!==getPrincipal())throw Object.assign(Error('session_changed'),{code:'session_changed'});
    return parseStudioCrm({channel,valueRanges:result.valueRanges,observedAt:result.observedAt,stale:result.stale});
  }
  async function prepareGroupbuy(){
    const principal=getPrincipal();
    if(!principal)return false;
    await prepareGroupbuySource(principal);
    return getPrincipal()===principal&&!!groupbuySource(principal);
  }
  async function readGroupbuy({force=false}={}){
    const principal=getPrincipal();
    if(principal)await prepareGroupbuySource(principal);
    const id=principal&&groupbuySource(principal);
    if(!id){setDiag('read','source_unconfigured');throw Object.assign(Error('groupbuy_source_unconfigured'),{code:'groupbuy_source_unconfigured'});}
    setDiag('read','fetching');
    let result;
    try{result=await reader.readRanges({spreadsheetId:id,ranges:GROUPBUY_RANGES,principal,refresh:force,render:'UNFORMATTED_VALUE'});}catch(e){setDiag('read',e?.code||'read_error');throw e;}
    setDiag('read',result.stale?'stale':'ok');
    if(getPrincipal()!==principal||groupbuySource(principal)!==id)throw Object.assign(Error('session_changed'),{code:'session_changed'});
    const core=result.valueRanges?.[0]?.values??[], photo=result.valueRanges?.[1]?.values??[];
    const values=Array.from({length:Math.max(core.length,photo.length)},(_,i)=>[...Array.from({length:23},(_,j)=>core[i]?.[j]??''),photo[i]?.[0]??'']);
    return {values,observedAt:result.observedAt,stale:result.stale,error:result.error??null};
  }
  async function readEducation({force=false}={}){
    const principal=getPrincipal();
    if(principal)await prepareGroupbuySource(principal);
    const id=principal&&educationSource(principal);
    if(!id)throw Object.assign(Error('education_source_unconfigured'),{code:'education_source_unconfigured'});
    const result=await reader.readRanges({spreadsheetId:id,ranges:EDUCATION_RANGES,principal,refresh:force,render:'UNFORMATTED_VALUE'});
    if(getPrincipal()!==principal||educationSource(principal)!==id)throw Object.assign(Error('session_changed'),{code:'session_changed'});
    const [core=[],titles=[],links=[],states=[]]=result.valueRanges?.map(r=>r?.values??[])??[];
    const cell=v=>typeof v==='string'?v.trim():v==null?'':String(v);
    // UNFORMATTED_VALUE returns date serials (e.g. 46361). Show the sheet's own
    // M/D notation instead of the raw serial on the card.
    const dateCell=v=>{
      if(typeof v==='number'&&Number.isFinite(v)&&v>0){
        const d=new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000),y=d.getUTCFullYear();
        if(y>=2000&&y<=2100)return (d.getUTCMonth()+1)+'/'+d.getUTCDate();
      }
      return cell(v);
    };
    const rows=[];
    for(let i=0;i<core.length;i++){
      const [contentId,company,account,keyword]=[0,1,2,3].map(j=>cell(core[i]?.[j]));
      if(!contentId&&!company)continue;
      rows.push({id:contentId||('edu-'+(i+2)),company,account,keyword,
        title:cell(titles[i]?.[0]),affiliate:cell(links[i]?.[0]),
        status:cell(states[i]?.[0]),planned:dateCell(states[i]?.[1]),
        published:dateCell(states[i]?.[2]),url:cell(states[i]?.[3])});
    }
    return {rows,observedAt:result.observedAt,stale:result.stale,error:result.error??null};
  }
  async function readRevenue({force=false}={}){
    const principal=getPrincipal();
    if(!principal||!revenue)throw Object.assign(Error('revenue_source_unconfigured'),{code:'revenue_source_unconfigured'});
    const res=await reader.readRanges({spreadsheetId:revenue,ranges:revenueRanges,principal,refresh:force,render:'UNFORMATTED_VALUE'});
    if(principal!==getPrincipal())throw Object.assign(Error('session_changed'),{code:'session_changed'});
    const records=projectRevenue(res);
    let fees=null,feeState='source_unavailable';
    try {
      await prepareFeeSource(principal);
      if(getPrincipal()!==principal)throw Object.assign(Error('session_changed'),{code:'session_changed'});
      const id=feeSource(principal);
      if(id){
        const detail=await reader.readRanges({spreadsheetId:id,ranges:manuscriptFeeRanges,principal,refresh:force,render:'UNFORMATTED_VALUE'});
        if(getPrincipal()!==principal||feeSource(principal)!==id)throw Object.assign(Error('session_changed'),{code:'session_changed'});
        const includePress=year=>!res.valueRanges?.[Number(year)-2026]?.values?.some(r=>/^기자단(?:수익|금액|원고료|정산)?$/.test(String(r[0]??'').replace(/\s+/g,'')));
        fees=projectManuscriptFees(detail,{includePress});
        feeState=detail.stale?'stale':'ready';
      }
    }catch(e){
      if(e?.code==='session_changed'||getPrincipal()!==principal)throw e;
      feeState='source_unavailable';
    }
    if(getPrincipal()!==principal)throw Object.assign(Error('session_changed'),{code:'session_changed'});
    return {revenueRecords:applyManuscriptFees(records,fees),feeState,observedAt:res.observedAt,stale:res.stale,error:res.error??null};
  }
  const host=Object.freeze({hasRevenue:()=>!!revenue,readRevenue,hasCrmChannel:hasCrm,readCrm,readGroupbuy,readEducation,hasEducation:()=>!!educationSource(getPrincipal()),prepareGroupbuy,hasGroupbuy:()=>!!groupbuySource(getPrincipal()),groupbuyDiagnostic:()=>({...groupbuyDiag,hasSource:!!groupbuySource(getPrincipal())}),hasSnsRoster:()=>!!sns,readSnsRoster,hasNaverMetrics:()=>!!naverMetricsSource(getPrincipal()),readNaverMetrics,prepareNaverMetrics:async()=>{const principal=getPrincipal();if(!principal)return false;await prepareNaverMetricsSource(principal);return getPrincipal()===principal&&!!naverMetricsSource(principal);},hasChannel,readChannel,...createAgencyOwnerBridge({...config,reader}),...createPoniqOwnerHost({...config,reader})});
  win.OfficeSheets=host;
  win.addEventListener('pickle:auth-cleared',reader.clear);
  // Page unload (building move) clears memory only; the tab-session
  // lease survives so the next page restores it without a GIS popup.
  // Logout (pickle:auth-cleared above) deletes the stored lease too.
  win.addEventListener('pagehide',e=>{if(!e.persisted)reader.clear({keepStoredLease:true});});
  win.addEventListener('pickle:auth-cleared',clearFeeLink);
  win.addEventListener('pagehide',e=>{if(!e.persisted)clearFeeLink();});
  win.addEventListener('pickle:auth-cleared',clearGroupbuyLink);
  win.addEventListener('pickle:auth-cleared',clearNaverLink);
  win.addEventListener('pagehide',e=>{if(!e.persisted)clearGroupbuyLink();});
  win.dispatchEvent(new Event('pickle:sheets-ready'));
  return host;
}
if(typeof window!=='undefined'){
  const start=()=>{
    if(!window.OfficeSheets && window.OfficeOwnerConfig)installOfficeSheets(window,window.OfficeOwnerConfig);
  };
  window.addEventListener('pickle:owner-config-ready',start);
  start();
}
