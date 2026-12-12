import {installOfficeSheets} from '../modules/sheets/office-host.mjs?v=20261212-poniq-home-agenda';
import {normalizeDeviceConfig,configStorageKey} from '../modules/sheets/device-config.mjs';
import {createAccountConfigStore} from '../modules/sheets/account-config.mjs?v=20261212-account';
import {snsOwnerUid} from '../modules/studio/owner.mjs';
import {createOwnerVerifier} from '../integration/access-control/owner-verify.mjs';
import {FIREBASE_PUBLIC_CONFIG} from '../integration/access-control/config.mjs';

const village=!!document.querySelector('script[src*="village-access-boot"]');
let verified=null,revision=0,auth=null,settings=null,gis=null,configOwner=null,inFlight=null;
function principal(){
 const current=window.firebase?.auth()?.currentUser;
 return current && (village?snsOwnerUid(window)===current.uid:verified===current) ? current.uid:null;
}
function loadGIS(){
 if(window.google?.accounts?.oauth2)return Promise.resolve();
 if(gis)return gis;
 gis=new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
  s.onload=()=>window.google?.accounts?.oauth2?resolve():reject(Error('Google 연결 모듈 미확인'));
  s.onerror=()=>{s.remove();reject(Error('Google 연결 모듈 로딩 실패'));};document.head.append(s);
 }).catch(e=>{gis=null;throw e;});
 return gis;
}
const accountStore=createAccountConfigStore({databaseURL:FIREBASE_PUBLIC_CONFIG.databaseURL,getPrincipal:principal,getUser:()=>auth?.currentUser,fetchImpl:(...args)=>window.fetch(...args)});
function removeSettings(){settings?.remove();settings=null;}
function showSettings(uid,{error=false}={}){
 removeSettings();
 if(!uid||principal()!==uid||window.OfficeSheets)return;
 const panel=document.createElement('details');
 panel.id='office-sheets-account-setup';
 panel.style.cssText='position:fixed;bottom:max(12px,env(safe-area-inset-bottom));right:12px;z-index:9999;background:#fff;color:#222;border:1px solid #aaa;border-radius:10px;padding:9px 12px;max-width:min(280px,85vw);font:13px system-ui;box-shadow:0 2px 12px #0002';
 const summary=document.createElement('summary');summary.textContent=error?'원장 연결 재시도':'구글시트 계정 연결';panel.append(summary);
 const msg=document.createElement('p');msg.setAttribute('role','status');
 msg.textContent=error?'계정 설정을 불러오지 못했습니다. 다시 연결해 주세요.':'최초 한 번만 기존 설정 파일을 선택하면 다른 기기에서도 자동으로 연결됩니다.';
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
async function activate(uid,b){
 await loadGIS();
 if(principal()!==uid||window.OfficeSheets)return;
 configOwner=uid;
 installOfficeSheets(window,{...b,getPrincipal:()=>principal()===uid?uid:null,
  initTokenClient:opts=>window.google.accounts.oauth2.initTokenClient({...opts,client_id:b.clientId,login_hint:auth?.currentUser?.email})});
 removeSettings();
}
async function sync(){
 const uid=principal();
 if(configOwner&&configOwner!==uid){window.OfficeSheets?.clear();delete window.OfficeSheets;configOwner=null;window.dispatchEvent(new Event('pickle:auth-cleared'));}
 if(!uid){removeSettings();return;}
 if(window.OfficeSheets)return;
 if(inFlight?.uid===uid)return inFlight.promise;
 const job={uid};
 inFlight=job;
 job.promise=(async()=>{
  try{
   const saved=await accountStore.load(uid);
   if(principal()!==uid)return;
   if(saved.config){await activate(uid,saved.config);return;}
   // Migration is automatic for an already configured browser.
   let old=null;
   try{const raw=localStorage.getItem(configStorageKey(uid));if(raw)old=normalizeDeviceConfig(JSON.parse(raw));}catch{}
   if(old){
    const shared=await accountStore.saveIfMissing(uid,old);
    if(principal()!==uid)return;
    try{localStorage.removeItem(configStorageKey(uid));}catch{}
    await activate(uid,shared);return;
   }
   showSettings(uid);
  }catch{
   if(principal()===uid)showSettings(uid,{error:true});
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
