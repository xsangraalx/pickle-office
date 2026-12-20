// Device-only connection settings: no tokens, client secrets, or sheet contents.
const clientPattern=/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;
const idPattern=/^[\w-]{10,180}$/;
const channelNames=['리빙','뷰티','생건'];
export function normalizeDeviceConfig(x){
  if(!x||!clientPattern.test(x.clientId??''))throw Error('OAuth 웹 클라이언트 ID를 확인해 주세요');
  const out={clientId:x.clientId,workbookId:x.workbookId,launchWorkbookId:x.launchWorkbookId,sourcingWorkbookId:x.sourcingWorkbookId,studioWorkbookIds:{}};
  const ids=[out.workbookId,out.launchWorkbookId,out.sourcingWorkbookId];
  for(const channel of channelNames){const id=x.studioWorkbookIds?.[channel];if(id){out.studioWorkbookIds[channel]=id;ids.push(id);}}
  if(x.snsWorkbookId!=null){if(ids.includes(x.snsWorkbookId))throw Error('원장별 ID가 중복되었습니다');out.snsWorkbookId=x.snsWorkbookId;ids.push(x.snsWorkbookId);}
  if(x.revenueWorkbookId!=null){if(ids.includes(x.revenueWorkbookId))throw Error('원장별 ID가 중복되었습니다');out.revenueWorkbookId=x.revenueWorkbookId;ids.push(x.revenueWorkbookId);}
  if(x.educationWorkbookId!=null){if(typeof x.educationWorkbookId!=='string'||!idPattern.test(x.educationWorkbookId))throw Error('기존 원장 ID를 확인해 주세요');out.educationWorkbookId=x.educationWorkbookId;}
  if(x.groupbuyWorkbookId!=null){if(typeof x.groupbuyWorkbookId!=='string'||!idPattern.test(x.groupbuyWorkbookId))throw Error('기존 원장 ID를 확인해 주세요');out.groupbuyWorkbookId=x.groupbuyWorkbookId;}
  if(x.naverMetricsWorkbookId!=null){if(typeof x.naverMetricsWorkbookId!=='string'||!idPattern.test(x.naverMetricsWorkbookId))throw Error('기존 원장 ID를 확인해 주세요');if(ids.includes(x.naverMetricsWorkbookId))throw Error('원장별 ID가 중복되었습니다');out.naverMetricsWorkbookId=x.naverMetricsWorkbookId;ids.push(x.naverMetricsWorkbookId);}
  if(ids.some(id=>typeof id!=='string'||!idPattern.test(id)))throw Error('기존 원장 ID를 확인해 주세요');
  if(new Set(ids.slice(0,3)).size!==3||ids.slice(3).some(id=>ids.slice(0,3).includes(id)))throw Error('원장별 ID가 중복되었습니다');
  return out;
}
export function configStorageKey(uid){if(!uid)throw Error('owner_required');return 'pickle-office:sheet-config:v1:'+uid;}
