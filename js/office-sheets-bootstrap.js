import {installOfficeSheets} from '../modules/sheets/office-host.mjs';
import {normalizeDeviceConfig,configStorageKey} from '../modules/sheets/device-config.mjs';
import {snsOwnerUid} from '../modules/studio/owner.mjs';
import {createOwnerVerifier} from '../integration/access-control/owner-verify.mjs';
import {FIREBASE_PUBLIC_CONFIG} from '../integration/access-control/config.mjs';

const village=!!document.querySelector('script[src*="village-access-boot"]');
let verified=null,revision=0,auth=null,settings=null,gis=null,configOwner=null;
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
function showSettings(uid){
 settings?.remove();settings=null;
 if(!uid||window.OfficeSheets)return;
 const panel=document.createElement('details');panel.style.cssText='position:fixed;bottom:12px;right:12px;z-index:9999;background:#fff;color:#222;border:1px solid #aaa;border-radius:8px;padding:10px;max-width:min(340px,90vw);max-height:75vh;overflow:auto';
 const summary=document.createElement('summary');summary.textContent='구글시트 원장 연결 설정';panel.append(summary);
 const desc=document.createElement('p');desc.textContent='기존 개인용 OAuth와 원장 ID만 이 기기에 저장됩니다. 비밀번호, 비밀키 및 토큰은 입력하지 않습니다.';panel.append(desc);
 const form=document.createElement('form'), fields={};
 const labels={clientId:'기존 OAuth 웹 클라이언트 ID',workbookId:'대행 원장 ID',launchWorkbookId:'포니크 출시 원장 ID',sourcingWorkbookId:'포니크 소싱 원장 ID',리빙:'리빙 원장 ID',뷰티:'뷰티 원장 ID',생건:'생건 원장 ID'};
 for(const [key,label] of Object.entries(labels)){
  const row=document.createElement('label');row.style.display='block';row.textContent=label;
  const input=document.createElement('input');input.autocomplete='off';input.spellcheck=false;input.style.width='100%';input.required=!['리빙','뷰티','생건'].includes(key);
  row.append(input);form.append(row);fields[key]=input;
 }
 const file=document.createElement('input');file.type='file';file.accept='.json,application/json';
 const msg=document.createElement('p');msg.setAttribute('role','status');
 file.addEventListener('change',async()=>{
  if(principal()!==uid||!file.files[0])return;
  try{const imported=JSON.parse(await file.files[0].text());const hasClient=!!imported.clientId;const b=normalizeDeviceConfig({...imported,clientId:imported.clientId||'123-import.apps.googleusercontent.com'});if(!hasClient)b.clientId='';if(principal()!==uid)return;
   for(const k of Object.keys(fields))fields[k].value=b[k]??b.studioWorkbookIds[k]??'';
  }catch{msg.textContent='기존 설정 JSON의 항목을 확인해 주세요';}
 });
 const save=document.createElement('button');save.type='submit';save.textContent='이 기기에 연결 설정 저장';
 form.append(file,save,msg);panel.append(form);
 form.onsubmit=async e=>{
  e.preventDefault();if(principal()!==uid)return;
  try{
   const v=Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,i.value.trim()]));
   const b=normalizeDeviceConfig({...v,studioWorkbookIds:{리빙:v.리빙,뷰티:v.뷰티,생건:v.생건}});
   localStorage.setItem(configStorageKey(uid),JSON.stringify(b));await activate(uid,b);
  }catch(error){msg.textContent=error.message||'연결 설정을 확인해 주세요';}
 };
 document.body.append(panel);settings=panel;
}
async function activate(uid,b){
 await loadGIS();
 if(principal()!==uid||window.OfficeSheets)return;
 configOwner=uid;
 installOfficeSheets(window,{...b,getPrincipal:()=>principal()===uid?uid:null,
  initTokenClient:opts=>window.google.accounts.oauth2.initTokenClient({...opts,client_id:b.clientId,login_hint:auth?.currentUser?.email})});
 settings?.remove();settings=null;
}
async function sync(){
 const uid=principal();
 if(configOwner&&configOwner!==uid){window.OfficeSheets?.clear();delete window.OfficeSheets;configOwner=null;window.dispatchEvent(new Event('pickle:auth-cleared'));}
 if(!uid){settings?.remove();settings=null;return;}
 if(window.OfficeSheets)return;
 try{
  const saved=localStorage.getItem(configStorageKey(uid));
  if(saved){await activate(uid,normalizeDeviceConfig(JSON.parse(saved)));return;}
 }catch{}
 showSettings(uid);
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
