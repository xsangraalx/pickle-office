const labels=Object.freeze({
 consent_required:'Google Sheets 읽기 연결이 필요해요. 연결 후 다시 조회합니다.',
 consent_timeout:'Google Sheets 연결이 시간 내에 완료되지 않았어요. 다시 연결해 주세요.',
 consent_unavailable:'Google 연결 창을 열지 못했어요. 다시 시도해 주세요.',
 access_denied:'연결된 Google 계정에서 이 원장을 읽을 수 없어요. 기존 원장 공유와 계정을 확인해 주세요.',
 owner_required:'소유자 확인 후 원장을 조회할 수 있어요.',
 session_changed:'로그인 상태가 바뀌었어요. 다시 연결해 주세요.',
 rate_limited:'Google Sheets 조회 한도에 도달했어요. 잠시 후 다시 시도해 주세요.',
 source_shape_or_bound:'원장의 탭·헤더 또는 조회 범위가 현재 원장과 일치하지 않아요.',
 source_identity:'원장의 원고 ID가 비어 있거나 중복돼 표시하지 않았어요.',
 unexpected_response:'Google Sheets가 예상한 원장 형식으로 응답하지 않았어요.',
 timeout:'원장 응답 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.',
 read_failed:'원장 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.'
});
const revoked=new Set(['access_denied','session_changed','owner_required']);
export function studioReadFailure(error,{sheet=true}={}){
 const supplied=error?.code??error?.message;
 const code=Object.hasOwn(labels,supplied)?supplied:'read_failed';
 return {code,revoked:revoked.has(code),message:sheet?labels[code]:'이전 저장본을 불러오지 못했어요. 계정과 연결 상태를 확인해 주세요.'};
}
export function retryStudioRead({sheet,bridge,shared,canContinue,reload,showSetup}){
 if(!canContinue())return Promise.resolve(false);
 if(!bridge&&showSetup?.())return Promise.resolve(false);
 if(sheet&&bridge?.isAuthorized?.()===false){
  if(shared?.show?.()===true)return Promise.resolve(false);
  if(typeof bridge.authorizeFromClick!=='function')return Promise.reject(Object.assign(Error('consent_unavailable'),{code:'consent_unavailable'}));
  // Must call the existing OAuth entrypoint synchronously in the user's click handler.
  let auth;
  try{auth=bridge.authorizeFromClick();}catch(e){return Promise.reject(e);}
  return Promise.resolve(auth).then(()=>{
   if(!canContinue())return false;
   reload();return true;
  });
 }
 reload();return Promise.resolve(true);
}
