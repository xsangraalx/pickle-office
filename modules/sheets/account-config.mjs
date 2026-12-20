import {normalizeDeviceConfig} from './device-config.mjs?v=20261214-revenue-direct';

// Reuse the existing per-UID private settings namespace. Only connection
// identifiers live here; no authorization tokens, sheet rows or duplicate ledgers.
export const accountConfigPath=uid=>{
  if(typeof uid!=='string'||!uid||/[.#$\[\]/]/.test(uid))throw Error('owner_required');
  return 'insightsPrivate/'+encodeURIComponent(uid)+'/settings/officeSheets';
};
export function accountConfigFailure(error) {
  if([401,403].includes(error?.status))return 'config_denied';
  if(error?.message==='session_changed'||error?.message==='owner_required')return 'session_changed';
  if(error instanceof TypeError||['AbortError','TimeoutError'].includes(error?.name)||
      ['auth/network-request-failed','account_config_response_unreadable'].includes(error?.code)||
      error?.status===429||error?.status>=500)return 'config_unavailable';
  return Number.isFinite(error?.status)?'config_unavailable':'config_invalid';
}
export function createAccountConfigStore({databaseURL,getUser,getPrincipal,getSessionRevision,fetchImpl=fetch}){
  // Firebase can return another wrapper for the same user. Bind to the actual
  // auth transition, not wrapper object identity, when the host tracks revisions.
  function sessionCurrent(uid,user,revision){
    const current=getUser();
    return current?.uid===uid&&getPrincipal()===uid&&
      (typeof getSessionRevision==='function'?getSessionRevision()===revision:current===user);
  }
  async function session(uid){
    const user=getUser();
    if(!uid||getPrincipal()!==uid||user?.uid!==uid)throw Error('owner_required');
    const revision=getSessionRevision?.();
    const token=await user.getIdToken();
    if(!token||!sessionCurrent(uid,user,revision))throw Error('session_changed');
    return {user,token,revision};
  }
  async function request(uid,{method='GET',body,etag,revenueLeaf=false,groupbuyLeaf=false,naverMetricsLeaf=false}={}){
    const {user,token,revision}=await session(uid);
    const url=new URL('/'+accountConfigPath(uid)+(revenueLeaf?'/revenueWorkbookId':groupbuyLeaf?'/groupbuyWorkbookId':naverMetricsLeaf?'/naverMetricsWorkbookId':'')+'.json',databaseURL);
    url.searchParams.set('auth',token);
    const headers={'X-Firebase-ETag':'true'};
    if(body!==undefined)headers['Content-Type']='application/json';
    if(etag)headers['If-Match']=etag;
    const r=await fetchImpl(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
    if(!sessionCurrent(uid,user,revision))throw Error('session_changed');
    if(!r.ok)throw Object.assign(Error('account_config_'+r.status),{status:r.status});
    let value;
    try{value=await r.json();}
    catch(error){
      if(error?.name!=='SyntaxError')throw error;
      throw Object.assign(Error('account_config_response_unreadable'),{code:'account_config_response_unreadable'});
    }
    if(!sessionCurrent(uid,user,revision))throw Error('session_changed');
    return {value,etag:r.headers.get('etag')};
  }
  async function load(uid){
    const {value,etag}=await request(uid);
    return {config:value===null?null:normalizeDeviceConfig(value),etag};
  }
  async function saveIfMissing(uid,config){
    const clean=normalizeDeviceConfig(config);
    const current=await load(uid);
    if(current.config)return current.config;
    if(!current.etag)throw Error('missing_account_config_etag');
    try{const {value}=await request(uid,{method:'PUT',body:clean,etag:current.etag});return normalizeDeviceConfig(value);}
    catch(e){if(e.status!==412)throw e;const latest=await load(uid);if(!latest.config)throw e;return latest.config;}
  }
  async function addSnsWorkbook(uid,id){
    const sessionOwner=getUser(),revision=getSessionRevision?.();
    const unchanged=()=>sessionCurrent(uid,sessionOwner,revision);
    if(typeof id!=='string'||!/^[\w-]{10,180}$/.test(id))throw Error('invalid_sns_workbook');
    const {value,etag}=await request(uid);
    if(!unchanged())throw Error('session_changed');
    if(!value||Array.isArray(value)||!etag)throw Error('missing_existing_account_config');
    const current=normalizeDeviceConfig(value);
    if(current.snsWorkbookId){
      if(current.snsWorkbookId===id)return current;
      throw Error('sns_workbook_already_set');
    }
    const body={...value,snsWorkbookId:id};
    normalizeDeviceConfig(body);
    // Existing private settings only, conditional on exactly the copy just read.
    try{await request(uid,{method:'PUT',body,etag});}
    catch(e){if(e?.status!==412)throw e;}
    if(!unchanged())throw Error('session_changed');
    const confirmed=(await load(uid)).config;
    if(!unchanged())throw Error('session_changed');
    if(confirmed?.snsWorkbookId!==id)throw Error('sns_workbook_not_saved');
    return confirmed;
  }
  async function addRevenueWorkbook(uid,id){
    const owner=getUser(),revision=getSessionRevision?.();
    const assertOwner=()=>{if(!sessionCurrent(uid,owner,revision))throw Error('session_changed');};
    if(typeof id!=='string'||!/^[\w-]{10,180}$/.test(id))throw Error('invalid_revenue_workbook');
    const {config}=await load(uid);
    assertOwner();
    if(!config)throw Error('missing_existing_account_config');
    if(config.revenueWorkbookId){
      if(config.revenueWorkbookId===id)return config;
      throw Error('revenue_workbook_already_set');
    }
    normalizeDeviceConfig({...config,revenueWorkbookId:id});
    // Compare-and-set this one leaf only; never replace sibling settings.
    try{await request(uid,{method:'PUT',revenueLeaf:true,body:id,etag:'null_etag'});}
    catch(e){if(e?.status!==412)throw e;}
    assertOwner();
    const {config:confirmed}=await load(uid);
    assertOwner();
    if(confirmed?.revenueWorkbookId!==id)throw Error('revenue_workbook_not_saved');
    return confirmed;
  }
  async function addGroupbuyWorkbook(uid,id){
    const owner=getUser(),revision=getSessionRevision?.();
    const assertOwner=()=>{if(!sessionCurrent(uid,owner,revision))throw Error('session_changed');};
    if(typeof id!=='string'||!/^[\w-]{10,180}$/.test(id))throw Error('invalid_groupbuy_workbook');
    const {config}=await load(uid);
    assertOwner();
    if(!config)throw Error('missing_existing_account_config');
    if(config.groupbuyWorkbookId){
      if(config.groupbuyWorkbookId===id)return config;
      throw Error('groupbuy_workbook_already_set');
    }
    normalizeDeviceConfig({...config,groupbuyWorkbookId:id});
    try{await request(uid,{method:'PUT',groupbuyLeaf:true,body:id,etag:'null_etag'});}
    catch(e){if(e?.status!==412)throw e;}
    assertOwner();
    const {config:confirmed}=await load(uid);
    assertOwner();
    if(confirmed?.groupbuyWorkbookId!==id)throw Error('groupbuy_workbook_not_saved');
    return confirmed;
  }
  async function addNaverMetricsWorkbook(uid,id){
    const owner=getUser(),revision=getSessionRevision?.();
    const assertOwner=()=>{if(!sessionCurrent(uid,owner,revision))throw Error('session_changed');};
    if(typeof id!=='string'||!/^[\w-]{10,180}$/.test(id))throw Error('invalid_naver_metrics_workbook');
    const {config}=await load(uid);
    assertOwner();
    if(!config)throw Error('missing_existing_account_config');
    if(config.naverMetricsWorkbookId){
      if(config.naverMetricsWorkbookId===id)return config;
      throw Error('naver_metrics_workbook_already_set');
    }
    normalizeDeviceConfig({...config,naverMetricsWorkbookId:id});
    // Compare-and-set this one leaf only; never replace sibling settings.
    try{await request(uid,{method:'PUT',naverMetricsLeaf:true,body:id,etag:'null_etag'});}
    catch(e){if(e?.status!==412)throw e;}
    assertOwner();
    const {config:confirmed}=await load(uid);
    assertOwner();
    if(confirmed?.naverMetricsWorkbookId!==id)throw Error('naver_metrics_workbook_not_saved');
    return confirmed;
  }
  return Object.freeze({load,saveIfMissing,addSnsWorkbook,addRevenueWorkbook,addGroupbuyWorkbook,addNaverMetricsWorkbook});
}
