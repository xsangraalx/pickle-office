// Supply the capability only from an independently verified owner-authenticated
// bridge. It must authorize the session on every call and atomically return
// the existing record or reserve the key before publishing it to pickle-ops.
// Sharing this key across all producers is required; a browser lock is not a claim.
import {requestId,channelKeyOf} from './job-key.mjs?v=20261207h';
export const LEDGER_REPO='xsangraalx/pickle-ops';
const token=v=>typeof v==='string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);
/* 채널을 알면 계약 키(av-jobkey-1)의 requestId를 함께 계산합니다. 예약 실행·워커가 같은 requestId를
 * 예약 경계에 쓰면 수동 클릭과 예약 실행이 한 레코드로 합쳐집니다. 채널을 모르면 예전 키만 돌려줍니다. */
export function ledgerIntent(row,channel=null) {
  if (!token(row?.workId)||!token(row?.revision)) return null;
  const action='studio.rank.revise';
  const base={action,workId:row.workId,revision:row.revision,
    key:[action,row.workId,row.revision].join(':')};
  const key=channelKeyOf(channel);
  const request=key?requestId({actionType:'rank.revise',channel:key,targetId:row.workId,revision:row.revision}):null;
  if(!request) return Object.freeze(base);
  return Object.freeze({...base,requestId:request});
}
export function ledgerProgress(record,key){
  if(record?.repository!==LEDGER_REPO || record?.key!==key || !token(record?.recordId))return '원장 기록 미확인';
  if(!token(record.receiptId))return '원장 기록됨 · worker 수신 미확인';
  if(!token(record.runId))return 'worker 수신 확인 · 완료 미확인';
  if(!token(record.resultId)||record.outcome!=='completed')return '실행 기록 확인 · 완료 미확인';
  return '실행 완료 · 결과 확인';
}
export function createLedgerClient(active,bridge){
  const pending=new Map();
  let retryAt=0;
  const available=()=>active()===true && bridge?.repository===LEDGER_REPO &&
    typeof bridge.reserveOrRead==='function' && typeof bridge.lookup==='function';
  function perform(row,lookupOnly=false,channel=null){
    const intent=ledgerIntent(row,channel);
    if(!intent||!available())return Promise.resolve('비공개 원장 수동 확인 필요');
    if(Date.now()<retryAt)return Promise.resolve('GitHub 조회 한도 대기');
    if(pending.has(intent.key))return pending.get(intent.key);
    const request=Promise.resolve().then(async()=>{
      if(!available())return '세션 변경';
      try{
        const record=lookupOnly?await bridge.lookup(intent):await bridge.reserveOrRead(intent);
        if(!available())return '세션 변경';
        if(Number.isSafeInteger(record?.retryAfterSeconds)&&record.retryAfterSeconds>0){
          retryAt=Date.now()+record.retryAfterSeconds*1000;return 'GitHub 조회 한도 대기';
        }
        return ledgerProgress(record,intent.key);
      }catch{return available()?'원장 결과 미확인 · 기존 기록 조회 필요':'세션 변경';}
    }).finally(()=>pending.delete(intent.key));
    pending.set(intent.key,request);return request;
  }
  return {available,perform};
}
