import {installSharedSheetsConnect} from '../modules/sheets/shared-connect-ui.mjs?v=20261217-groupbuy-connect';
import {installOfficeSheets} from '../modules/sheets/office-host.mjs?v=20261221-groupbuy-x-edu';
import {normalizeDeviceConfig,configStorageKey} from '../modules/sheets/device-config.mjs?v=20261221-groupbuy-x-edu';
import {accountConfigFailure,createAccountConfigStore} from '../modules/sheets/account-config.mjs?v=20261220-sns-center';
import {snsOwnerUid} from '../modules/studio/owner.mjs';
import {createOwnerVerifier} from '../integration/access-control/owner-verify.mjs';
import {FIREBASE_PUBLIC_CONFIG} from '../integration/access-control/config.mjs';

installSharedSheetsConnect(window);
const village=!!document.querySelector('script[src*="village-access-boot"]');
let verified=null,revision=0,verifiedRevision=-1,auth=null,settings=null,gis=null,configOwner=null,inFlight=null,lastAuthUid=null;
function principal(){
 const current=window.firebase?.auth()?.currentUser;
 return current && (village?snsOwnerUid(window)===current.uid:verified?.uid===current.uid&&verifiedRevision===revision) ? current.uid:null;
}
function publishConnection(status) {
 if(window.OfficeSheetsConnectionStatus===status)return;
 window.OfficeSheetsConnectionStatus=status;
 window.dispatchEvent(new Event('pickle:sheets-connection'));
}
const bootstrapError=code=>Object.assign(Error(code),{code});
const wait=ms=>new Promise(resolve=>window.setTimeout(resolve,ms));
// Failure diagnostics only: code/attempt/time, never uid, config or tokens.
function recordDiagnostic(code,attempt){
 const entry={code,attempt,at:new Date().toISOString(),village};
 window.OfficeSheetsBootstrapDiagnostic=entry;
 try{sessionStorage.setItem('office-sheets-bootstrap-diagnostic',JSON.stringify(entry));}catch{}
}
function readExistingDeviceConfig(uid){
 try{
  const raw=localStorage.getItem(configStorageKey(uid));
  return raw?normalizeDeviceConfig(JSON.parse(raw)):null;
 }catch{return null;}
}
// Keep only the verified connection settings for this tab, never tokens or sheet values.
const TAB_CONFIG_TTL=20*60*1000;
const tabConfigKey=uid=>configStorageKey(uid)+':verified-tab';
function forgetTabConfig(uid){
 if(uid)try{sessionStorage.removeItem(tabConfigKey(uid));}catch{}
}
function rememberTabConfig(uid,config){
 if(principal()!==uid)return;
 try{sessionStorage.setItem(tabConfigKey(uid),JSON.stringify({at:Date.now(),config:normalizeDeviceConfig(config)}));}catch{}
}
function readVerifiedTabConfig(uid){
 if(principal()!==uid)return null;
 try{
  const item=JSON.parse(sessionStorage.getItem(tabConfigKey(uid))??'null'),age=Date.now()-item?.at;
  return age>=0&&age<TAB_CONFIG_TTL?normalizeDeviceConfig(item.config):null;
 }catch{return null;}
}
function attachSettingsPanel(){
 if(!settings)return;
 const dialog=document.querySelector('#poniqBoard[open]');
 const parent=dialog??document.body;
 if(settings.parentNode!==parent)parent.append(settings);
}
const setupDialog=document.getElementById('poniqBoard');
if(setupDialog)new MutationObserver(attachSettingsPanel).observe(setupDialog,{attributes:true,attributeFilter:['open']});
function loadGIS(){
 if(window.google?.accounts?.oauth2)return Promise.resolve();
 if(gis)return gis;
 gis=new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
  let done=false;
  const finish=(ok)=>{
   if(done)return;
   done=true;clearTimeout(timer);s.onload=null;s.onerror=null;
   if(ok)resolve();
   else {s.remove();reject(bootstrapError('gis_unavailable'));}
  };
  const timer=setTimeout(()=>finish(false),12000);
  s.onload=()=>finish(!!window.google?.accounts?.oauth2);
  s.onerror=()=>finish(false);
  document.head.append(s);
 }).catch(e=>{gis=null;throw e;});
 return gis;
}
const accountStore=createAccountConfigStore({databaseURL:FIREBASE_PUBLIC_CONFIG.databaseURL,getPrincipal:principal,getUser:()=>auth?.currentUser,getSessionRevision:()=>revision,fetchImpl:(url,opts)=>window.fetch(url,{...opts,signal:AbortSignal.timeout(10000)})});
function removeSettings(){settings?.remove();settings=null;}
const help={
 session_changed:'로그인 상태가 바뀌었어요. 계정 확인 후 다시 연결해 주세요.',
 config_denied:'현재 계정의 비공개 원장 설정을 읽을 수 없습니다. 접근 권한을 확인한 뒤 다시 시도해 주세요.',
 config_invalid:'기존 계정의 원장 설정 형식을 확인해야 합니다.',
 config_unavailable:'계정 설정 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
 gis_unavailable:'계정 설정은 읽었지만 Google 연결 모듈을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
 setup_unavailable:'계정 설정은 읽었지만 원장 연결을 시작하지 못했습니다.'
};
function showSettings(uid,{error=null}={}){
 removeSettings();
 if(!uid||principal()!==uid||window.OfficeSheets)return;
 const panel=document.createElement('details');
 panel.id='office-sheets-account-setup';
 panel.style.cssText='position:fixed;bottom:max(12px,env(safe-area-inset-bottom));right:12px;z-index:9999;background:#fff;color:#222;border:1px solid #aaa;border-radius:10px;padding:9px 12px;max-width:min(280px,85vw);font:13px system-ui;box-shadow:0 2px 12px #0002';
 const summary=document.createElement('summary');summary.textContent=error?'원장 연결 재시도':'구글시트 계정 연결';panel.append(summary);
 const msg=document.createElement('p');msg.setAttribute('role','status');
 msg.textContent=error?(help[error]||help.setup_unavailable):'최초 한 번만 기존 설정 파일을 선택하면 다른 기기에서도 자동으로 연결됩니다.';
 panel.append(msg);
 if(error){
  const retry=document.createElement('button');retry.type='button';retry.textContent='다시 연결';
  retry.onclick=()=>{removeSettings();void sync();};panel.append(retry);
 }else{
  const file=document.createElement('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
  const choose=document.createElement('button');choose.type='button';choose.textContent='계정 연결 설정 불러오기';choose.onclick=()=>file.click();
  panel.append(choose,file);
  file.addEventListener('change',async()=>{
   if(principal()!==uid||!file.files[0])return;
   choose.disabled=true;msg.textContent='계정 연결 설정 저장 중…';
   try{
    const b=normalizeDeviceConfig(JSON.parse(await file.files[0].text()));
    if(principal()!==uid)return;
    const shared=await accountStore.saveIfMissing(uid,b);
    if(principal()!==uid)return;
    msg.textContent='계정 설정 저장 완료';
    await activate(uid,shared);
   }catch{if(principal()===uid)msg.textContent='계정 연결 설정을 저장하지 못했습니다. 기존 설정 파일 또는 연결 상태를 확인해 주세요.';}
   finally{choose.disabled=false;file.value='';}
  });
 }
 settings=panel;attachSettingsPanel();
}
let snsSetup=null;
function removeSnsSetup(){snsSetup?.remove();snsSetup=null;}
function updateSnsSetup(){
 if(village||location.hash!=='#sns'||!configOwner||principal()!==configOwner||window.OfficeSheets?.hasSnsRoster?.()){
  removeSnsSetup();return;
 }
 if(snsSetup||window.OfficeSheetsConnectionStatus!=='ready')return;
 const slot=document.querySelector('#view-sns .learn-head');
 if(!slot)return;
 const uid=configOwner;
 const form=document.createElement('form');
 form.className='sns-roster-setup';form.style.cssText='display:flex;flex-wrap:wrap;gap:6px;align-items:center;max-width:100%';
 const label=document.createElement('label');label.textContent='기존 SNS 구글시트 주소';
 const input=document.createElement('input');input.type='url';input.required=true;input.autocomplete='off';input.maxLength=500;input.id='sns-roster-source';
 input.style.cssText='width:min(16em,100%);min-width:0';
 label.htmlFor=input.id;
 const button=document.createElement('button');button.type='submit';button.className='ws-restore';button.textContent='SNS 원장 연결 저장';
 const result=document.createElement('span');result.setAttribute('role','status');
 form.append(label,input,button,result);slot.append(form);snsSetup=form;
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(principal()!==uid||button.disabled)return;
  const m=input.value.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{10,180})\/edit(?:[?#].*)?$/);
  if(!m){result.textContent='기존 구글시트의 편집 주소를 넣어 주세요.';return;}
  button.disabled=true;result.textContent='SNS 원장 연결 설정 저장 중…';
  try{
   await accountStore.addSnsWorkbook(uid,m[1]);
   if(principal()!==uid||!form.isConnected)return;
   input.value='';result.textContent='SNS 원장 연결 설정을 저장했어요. 이 탭을 새로고침합니다.';
   location.reload();
  }catch(e){
   if(principal()!==uid||!form.isConnected)return;
   result.textContent=e?.message==='sns_workbook_already_set'?'다른 원장이 연결되어 있어 바꾸지 않았어요.':'저장을 확인하지 못했어요. 먼저 새로고침해서 연결 상태를 확인해 주세요.';
   button.disabled=false;
  }
 });
}
let naverSetup=null,naverSourceChecked=false;
function removeNaverSetup(){naverSetup?.remove();naverSetup=null;}
function updateNaverSetup(){
 // 네이버 지표 원장(인플·키챌·클립)은 레지스트리 자동 연결을 먼저 시도하고,
 // 못 찾았을 때만 최초 1회 주소 입력 폼을 보여 준다.
 if(village||location.hash!=='#sns'||!configOwner||principal()!==configOwner||
    !window.OfficeSheets?.hasSnsRoster?.()||window.OfficeSheets?.hasNaverMetrics?.()||
    window.OfficeSheetsConnectionStatus!=='ready'){
  removeNaverSetup();return;
 }
 if(naverSetup?.isConnected)return;
 if(!naverSourceChecked){
  naverSourceChecked=true;
  window.OfficeSheets?.prepareNaverMetrics?.().then(found=>{if(found)window.dispatchEvent(new Event('pickle:sheets-ready'));else updateNaverSetup();}).catch(()=>updateNaverSetup());
  return;
 }
 const slot=document.querySelector('#view-sns .learn-head');
 if(!slot)return;
 const uid=configOwner,form=document.createElement('form'),label=document.createElement('label');
 const input=document.createElement('input'),button=document.createElement('button'),result=document.createElement('span');
 label.textContent='네이버 지표 원장 주소 (인플 지표 표시, 최초 1회)';label.htmlFor=input.id='naver-metrics-source-url';
 input.type='url';input.required=true;input.maxLength=500;input.autocomplete='off';
 input.style.cssText='width:min(16em,100%);min-width:0';
 button.type='submit';button.className='ws-restore';button.textContent='네이버 지표 원장 연결 저장';
 result.setAttribute('role','status');
 form.className='sns-roster-setup';form.style.cssText='display:flex;flex-wrap:wrap;gap:6px;align-items:center;max-width:100%';
 form.append(label,input,button,result);slot.append(form);naverSetup=form;
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(principal()!==uid||button.disabled)return;
  const m=input.value.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{10,180})\/edit(?:[?#].*)?$/);
  if(!m){result.textContent='기존 구글시트의 편집 주소를 넣어 주세요.';return;}
  button.disabled=true;result.textContent='네이버 지표 원장 연결 설정 저장 중…';
  try{
   await accountStore.addNaverMetricsWorkbook(uid,m[1]);
   forgetTabConfig(uid);
   if(principal()!==uid||!form.isConnected)return;
   input.value='';result.textContent='연결 설정을 저장했어요. 이 탭을 새로고침합니다.';
   location.reload();
  }catch(e){
   if(principal()!==uid||!form.isConnected)return;
   result.textContent=e?.message==='naver_metrics_workbook_already_set'?'다른 원장이 연결되어 있어 바꾸지 않았어요.':'저장을 확인하지 못했어요. 먼저 새로고침해서 연결 상태를 확인해 주세요.';
   button.disabled=false;
  }
 });
}
window.addEventListener('hashchange',updateNaverSetup);
window.addEventListener('pickle:sheets-authorized',updateNaverSetup);
let revenueSetup=null;
function removeRevenueSetup(){revenueSetup?.remove();revenueSetup=null;}
function updateRevenueSetup(){
 const slot=document.getElementById('revenue-source-setup');
 if(!village||!slot||!document.documentElement.classList.contains('revenue-route')||!configOwner||
    principal()!==configOwner||window.OfficeSheets?.hasRevenue?.()||window.OfficeSheetsConnectionStatus!=='ready'){
   removeRevenueSetup();return;
 }
 if(revenueSetup?.isConnected)return;
 const uid=configOwner,form=document.createElement('form'),label=document.createElement('label');
 const input=document.createElement('input'),button=document.createElement('button'),result=document.createElement('span');
 label.textContent='수익 원장 읽기 연결 (최초 1회)';label.htmlFor=input.id='revenue-source-url';
 input.type='url';input.required=true;input.maxLength=500;input.autocomplete='off';
 button.type='submit';button.textContent='읽기 연결 저장';result.setAttribute('role','status');
 form.className='rev-controls';form.append(label,input,button,result);slot.append(form);revenueSetup=form;
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(principal()!==uid||button.disabled)return;
  const match=input.value.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{10,180})\/edit(?:[?#].*)?$/);
  if(!match){result.textContent='기존 구글시트 편집 주소를 확인해 주세요.';return;}
  button.disabled=true;
  try{
   await accountStore.addRevenueWorkbook(uid,match[1]);
   forgetTabConfig(uid);
   if(principal()!==uid||!form.isConnected)return;
   input.value='';result.textContent='읽기 설정을 저장했어요.';location.reload();
  }catch(e){
   if(principal()!==uid||!form.isConnected)return;
   result.textContent=e?.message==='revenue_workbook_already_set'?'다른 원장이 연결되어 있어 바꾸지 않았어요.':'저장을 확인하지 못했어요. 기존 설정은 유지됩니다.';
   button.disabled=false;
  }
 });
}
let groupbuySetup=null,groupbuySourceChecked=false;
function removeGroupbuySetup(){groupbuySetup?.remove();groupbuySetup=null;}
function updateGroupbuySetup(){
 // No OfficeGate.isLoaded() gate: the whole-office load is exactly what
 // can stall on PC, and it previously hid this fallback form forever.
 // Show it only after the direct links-leaf source check has failed.
 if(village||location.hash!=='#groupbuy'||!configOwner||principal()!==configOwner||!groupbuySourceChecked||
    window.OfficeSheets?.hasGroupbuy?.()||window.OfficeSheetsConnectionStatus!=='ready'){
   removeGroupbuySetup();return;
 }
 if(groupbuySetup?.isConnected)return;
 const slot=document.querySelector('#view-groupbuy .learn-head');
 if(!slot)return;
 const uid=configOwner,form=document.createElement('form'),label=document.createElement('label');
 const input=document.createElement('input'),button=document.createElement('button'),result=document.createElement('span');
 label.textContent='공동구매 원장([메인] 블로그 운영 현황) 주소';label.htmlFor=input.id='groupbuy-source-url';
 input.type='url';input.required=true;input.maxLength=500;input.autocomplete='off';
 button.type='submit';button.className='ws-restore';button.textContent='원장 연결 저장';
 result.setAttribute('role','status');
 form.className='sns-roster-setup';form.style.cssText='display:flex;flex-wrap:wrap;gap:6px;align-items:center;max-width:100%';
 input.style.cssText='width:min(16em,100%);min-width:0';
 form.append(label,input,button,result);slot.append(form);groupbuySetup=form;
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(principal()!==uid||button.disabled)return;
  const m=input.value.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{10,180})\/edit(?:[?#].*)?$/);
  if(!m){result.textContent='기존 구글시트의 편집 주소를 넣어 주세요.';return;}
  button.disabled=true;result.textContent='공동구매 원장 연결 설정 저장 중…';
  try{
   await accountStore.addGroupbuyWorkbook(uid,m[1]);
   forgetTabConfig(uid);
   if(principal()!==uid||!form.isConnected)return;
   input.value='';result.textContent='연결 설정을 저장했어요. 이 탭을 새로고침합니다.';
   location.reload();
  }catch(e){
   if(principal()!==uid||!form.isConnected)return;
   result.textContent=e?.message==='groupbuy_workbook_already_set'?'다른 원장이 연결되어 있어 바꾸지 않았어요.':'저장을 확인하지 못했어요. 먼저 새로고침해서 연결 상태를 확인해 주세요.';
   button.disabled=false;
  }
 });
}
window.addEventListener('hashchange',updateGroupbuySetup);
window.addEventListener('pickle:office-loaded',updateGroupbuySetup);
window.addEventListener('pickle:sheets-authorized',updateGroupbuySetup);
window.addEventListener('pickle:groupbuy-source-checked',()=>{groupbuySourceChecked=true;updateGroupbuySetup();});
window.addEventListener('hashchange',updateSnsSetup);
window.addEventListener('hashchange',updateRevenueSetup);
async function activate(uid,b,status='ready',{force=false}={}){
 let gisFailure=null;
 for(const [attempt,delay] of [[0,0],[1,1000],[2,3000]]){
  if(delay)await wait(delay);
  if(principal()!==uid)return false;
  try{await loadGIS();gisFailure=null;break;}
  catch(failure){gisFailure=failure;recordDiagnostic('gis_unavailable',attempt);}
 }
 if(gisFailure)throw gisFailure;
 if(principal()!==uid)return false;
 if(window.OfficeSheets&&!force)return false;
 if(window.OfficeSheets){
  window.OfficeSheets?.clear?.();delete window.OfficeSheets;
  window.dispatchEvent(new Event('pickle:auth-cleared'));
 }
 try{
  installOfficeSheets(window,{...b,getPrincipal:()=>principal()===uid?uid:null,
   initTokenClient:opts=>window.google.accounts.oauth2.initTokenClient({...opts,client_id:b.clientId,login_hint:auth?.currentUser?.email})});
 }catch{throw bootstrapError('setup_unavailable');}
 configOwner=uid;
 if(status==='ready')rememberTabConfig(uid,b);
 publishConnection(status);
 removeSettings();
 updateSnsSetup();
 updateNaverSetup();
 updateRevenueSetup();
 updateGroupbuySetup();
 return true;
}
const RETRY_DELAYS=[1000,3000,10000];
async function loadWithRetry(uid){
 for(let attempt=0;;attempt++){
  try{return await accountStore.load(uid);}
  catch(failure){
   if(principal()!==uid)throw bootstrapError('session_changed');
   const code=accountConfigFailure(failure);
   recordDiagnostic(code,attempt);
   if(code==='config_denied'||code==='config_invalid'){
    forgetTabConfig(uid);throw bootstrapError(code);
   }
   // Respect an explicit 429 without another request.
   if(failure?.status===429||attempt>=RETRY_DELAYS.length)throw bootstrapError(code);
   await wait(RETRY_DELAYS[attempt]);
   if(principal()!==uid)throw bootstrapError('session_changed');
  }
 }
}
function disconnectSheets(){
 window.OfficeSheets?.clear?.();delete window.OfficeSheets;configOwner=null;
 window.dispatchEvent(new Event('pickle:auth-cleared'));
}
// The tab cache activates first; the account config is verified behind it.
async function verifyTabConfig(uid,cached){
 let saved;
 try{saved=await loadWithRetry(uid);}
 catch(failure){
  const code=failure?.code;
  if(principal()===uid&&(code==='config_denied'||code==='config_invalid')){
   disconnectSheets();publishConnection(code);showSettings(uid,{error:code});
  }
  return;
 }
 if(principal()!==uid)return;
 if(!saved.config){
  forgetTabConfig(uid);disconnectSheets();
  publishConnection('config_missing');showSettings(uid);return;
 }
 if(JSON.stringify(normalizeDeviceConfig(saved.config))===JSON.stringify(normalizeDeviceConfig(cached))){
  rememberTabConfig(uid,saved.config);publishConnection('ready');
  updateSnsSetup();updateNaverSetup();updateRevenueSetup();updateGroupbuySetup();return;
 }
 await activate(uid,saved.config,'ready',{force:true});
}
async function sync(){
 const uid=principal();
 if(configOwner&&configOwner!==uid){forgetTabConfig(configOwner);disconnectSheets();}
 if(!uid){removeRevenueSetup();removeSnsSetup();removeNaverSetup();naverSourceChecked=false;removeSettings();publishConnection('owner_required');return;}
 if(window.OfficeSheets)return;
 if(inFlight?.uid===uid)return inFlight.promise;
 const job={uid};
 inFlight=job;
 job.promise=(async()=>{
  try{
   publishConnection('checking');
   const cached=readVerifiedTabConfig(uid);
   if(cached&&await activate(uid,cached,'ready_existing_device')){
    await verifyTabConfig(uid,cached);return;
   }
   if(principal()!==uid)return;
   let saved;
   try{saved=await loadWithRetry(uid);}
   catch(failure){
    if(principal()!==uid)return;
    if(failure?.code==='session_changed'||failure?.code==='config_unavailable'){
     const previous=readVerifiedTabConfig(uid)??readExistingDeviceConfig(uid);
     if(previous){await activate(uid,previous,'ready_existing_device');return;}
    }
    throw failure;
   }
   if(principal()!==uid)return;
   if(saved.config){await activate(uid,saved.config);return;}
   // Migration is automatic for an already configured browser.
   forgetTabConfig(uid);
   const old=readExistingDeviceConfig(uid);
   if(old){
    let shared;
    try{shared=await accountStore.saveIfMissing(uid,old);}
    catch(failure){
     const code=accountConfigFailure(failure);
     recordDiagnostic(code,0);
     if(code==='config_denied'||code==='config_invalid')throw bootstrapError(code);
     if(principal()===uid)await activate(uid,old,'ready_existing_device');
     return;
    }
    if(principal()!==uid)return;
    try{localStorage.removeItem(configStorageKey(uid));}catch{}
    await activate(uid,shared);return;
   }
   publishConnection('config_missing');
   showSettings(uid);
  }catch(failure){
   if(principal()===uid){
    const code=Object.hasOwn(help,failure?.code)?failure.code:'setup_unavailable';
    recordDiagnostic(code,-1);
    publishConnection(code);
    showSettings(uid,{error:code});
   }
  }finally{if(inFlight===job)inFlight=null;}
 })();
 return job.promise;
}
function start(){
 try{auth=window.firebase?.auth();}catch{return;}
 if(!auth)return;
 auth.onAuthStateChanged(async user=>{
  const previousUid=verified?.uid??configOwner??lastAuthUid;
  const sameUser=!!user&&previousUid===user.uid;
  if(previousUid&&previousUid!==user?.uid)forgetTabConfig(previousUid);
  if(!sameUser){
   revision++;verified=null;
  }
  lastAuthUid=user?.uid??null;
  const version=revision;
  if(!village&&user&&verified?.uid!==user.uid){
   if(!sameUser)publishConnection('checking');
   const verifier=createOwnerVerifier({fetchImpl:window.fetch.bind(window),getIdToken:()=>user.getIdToken(),databaseUrl:FIREBASE_PUBLIC_CONFIG.databaseURL});
   const result=await verifier.verify({uid:user.uid});
   if(version!==revision||auth.currentUser?.uid!==user.uid)return;
   if(result.result==='verified'){verified=user;verifiedRevision=version;}
   else{verified=null;revision++;lastAuthUid=null;}
  }
  await sync();
 });
}
document.addEventListener('pav:owner-checked',sync);
window.addEventListener('load',()=>{if(!auth)start();},{once:true});
start();
