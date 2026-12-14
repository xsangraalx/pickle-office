import {installSharedSheetsConnect} from '../modules/sheets/shared-connect-ui.mjs?v=20261214-poniq-home-connect';
import {installOfficeSheets} from '../modules/sheets/office-host.mjs?v=20261214-poniq-status';
import {normalizeDeviceConfig,configStorageKey} from '../modules/sheets/device-config.mjs?v=20261213-sns-roster';
import {createAccountConfigStore} from '../modules/sheets/account-config.mjs?v=20261213-sns-roster';
import {snsOwnerUid} from '../modules/studio/owner.mjs';
import {createOwnerVerifier} from '../integration/access-control/owner-verify.mjs';
import {FIREBASE_PUBLIC_CONFIG} from '../integration/access-control/config.mjs';

installSharedSheetsConnect(window);
const village=!!document.querySelector('script[src*="village-access-boot"]');
let verified=null,revision=0,auth=null,settings=null,gis=null,configOwner=null,inFlight=null;
function principal(){
 const current=window.firebase?.auth()?.currentUser;
 return current && (village?snsOwnerUid(window)===current.uid:verified===current) ? current.uid:null;
}
function publishConnection(status) {
 if(window.OfficeSheetsConnectionStatus===status)return;
 window.OfficeSheetsConnectionStatus=status;
 window.dispatchEvent(new Event('pickle:sheets-connection'));
}
const bootstrapError=code=>Object.assign(Error(code),{code});
function readExistingDeviceConfig(uid){
 try{
  const raw=localStorage.getItem(configStorageKey(uid));
  return raw?normalizeDeviceConfig(JSON.parse(raw)):null;
 }catch{return null;}
}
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
const accountStore=createAccountConfigStore({databaseURL:FIREBASE_PUBLIC_CONFIG.databaseURL,getPrincipal:principal,getUser:()=>auth?.currentUser,fetchImpl:(url,opts)=>window.fetch(url,{...opts,signal:AbortSignal.timeout(10000)})});
function removeSettings(){settings?.remove();settings=null;}
const help={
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
 document.body.append(panel);settings=panel;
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
window.addEventListener('hashchange',updateSnsSetup);
async function activate(uid,b,status='ready'){
 await loadGIS();
 if(principal()!==uid||window.OfficeSheets)return;
 try{
  installOfficeSheets(window,{...b,getPrincipal:()=>principal()===uid?uid:null,
   initTokenClient:opts=>window.google.accounts.oauth2.initTokenClient({...opts,client_id:b.clientId,login_hint:auth?.currentUser?.email})});
 }catch{throw bootstrapError('setup_unavailable');}
 configOwner=uid;
 publishConnection(status);
 removeSettings();
 updateSnsSetup();
}
async function sync(){
 const uid=principal();
 if(configOwner&&configOwner!==uid){window.OfficeSheets?.clear();delete window.OfficeSheets;configOwner=null;window.dispatchEvent(new Event('pickle:auth-cleared'));}
 if(!uid){removeSnsSetup();removeSettings();publishConnection('owner_required');return;}
 if(window.OfficeSheets)return;
 if(inFlight?.uid===uid)return inFlight.promise;
 const job={uid};
 inFlight=job;
 job.promise=(async()=>{
  try{
   publishConnection('checking');
   let saved;
   try{saved=await accountStore.load(uid);}
   catch(failure){
    if(principal()!==uid)return;
    if([401,403].includes(failure?.status))throw bootstrapError('config_denied');
    const transient=failure instanceof TypeError || ['AbortError','TimeoutError'].includes(failure?.name) ||
      failure?.status===429 || failure?.status>=500;
    if(!transient)throw bootstrapError(Number.isFinite(failure?.status)?'config_unavailable':'config_invalid');
    // Reuse a pre-existing settings file on this browser only while the same
    // authenticated owner is active. Never bypass a denial, and never create/copy data.
    const previous=readExistingDeviceConfig(uid);
    if(previous){await activate(uid,previous,'ready_existing_device');return;}
    throw bootstrapError('config_unavailable');
   }
   if(principal()!==uid)return;
   if(saved.config){await activate(uid,saved.config);return;}
   // Migration is automatic for an already configured browser.
   const old=readExistingDeviceConfig(uid);
   if(old){
    const shared=await accountStore.saveIfMissing(uid,old);
    if(principal()!==uid)return;
    try{localStorage.removeItem(configStorageKey(uid));}catch{}
    await activate(uid,shared);return;
   }
   publishConnection('config_missing');
   showSettings(uid);
  }catch(failure){
   if(principal()===uid){
    const code=Object.hasOwn(help,failure?.code)?failure.code:'setup_unavailable';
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
  const version=++revision;verified=null;
  if(!village&&user){
   publishConnection('checking');
   const verifier=createOwnerVerifier({fetchImpl:window.fetch.bind(window),getIdToken:()=>user.getIdToken(),databaseUrl:FIREBASE_PUBLIC_CONFIG.databaseURL});
   const result=await verifier.verify({uid:user.uid});
   if(version!==revision||auth.currentUser!==user)return;
   if(result.result==='verified')verified=user;
  }
  await sync();
 });
}
document.addEventListener('pav:owner-checked',sync);
window.addEventListener('load',()=>{if(!auth)start();},{once:true});
start();
