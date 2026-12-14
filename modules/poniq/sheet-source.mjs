// The existing owner bridge supplies workbook IDs, the owner principal and the shared read-only transport.
export const poniqRanges = Object.freeze({
  launch: Object.freeze(["'출시 업무 관리'!A1:H1000","'1. 진행현황'!B3:D1000","'5. 마진 계산'!E3:F3","'5. 마진 계산'!A13:Q30"]),
  sourcing: Object.freeze(["'01_제품 소싱 DB'!A1:S1000","'04_샘플 후보'!K2:O1000"])
});
const str = value => String(value ?? '').trim();
function number(value) {
  const s = str(value).replaceAll(',','').replace(/%$/,'');
  return /^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : null;
}
function rows(result, index, columns) {
  const [header, ...data] = result?.valueRanges?.[index]?.values ?? [];
  if (!header || columns.some(([col,name])=>str(header[col])!==name)) {
    throw Object.assign(new Error('원장 열 구성을 확인해야 합니다.'),{code:'sheet_shape'});
  }
  return data;
}
const states = new Set(['완료','취소','예정','보류','진행 중']);
const filterOf = ({stage,decision}) => /도입 확정|발주 확정/.test(decision) ? '도입 확정' :
  /샘플|배송/.test(stage) ? '샘플 확인' : '검토 중';
export function projectPoniqLaunchTasks(main) {
  const ids=new Set();
  const taskHeaders=main?.valueRanges?.[0]?.values?.[0]??[];
  const linkColumn=taskHeaders.findIndex(h=>/^(관련\s*자료(?:\s*URL|\s*링크)?|참고\s*자료(?:\s*URL|\s*링크)?)$/i.test(str(h)));
  return rows(main,0,[[0,'업무 ID'],[1,'출시 단계'],[2,'업무명'],[3,'담당자'],[4,'마감일'],[5,'진행 상태']])
    .filter(r=>str(r[0])).map(r=>{
      const id=str(r[0]), name=str(r[2]), state=str(r[5]);
      if(ids.has(id)||!name) throw Object.assign(new Error('업무 원장의 ID 또는 제목 확인이 필요합니다.'),{code:'sheet_shape'});
      ids.add(id);
      return {id,stage:str(r[1]),name,owner:str(r[3]),due:str(r[4]),status:states.has(state)?state:'상태 미확인',...(linkColumn>=0?{link:str(r[linkColumn])}:{})};
    });
}
function projectLaunch(main) {
  const tasks=projectPoniqLaunchTasks(main);
  const active=tasks.filter(x=>x.status!=='취소'), done=active.filter(x=>x.status==='완료').length;
  const byStage=[...new Set(active.map(x=>x.stage).filter(Boolean))].map(stage=>{
    const group=active.filter(x=>x.stage===stage);
    return {stage,total:group.length,done:group.filter(x=>x.status==='완료').length};
  });
  const recent=rows(main,1,[[0,'착수일'],[1,'완료일'],[2,'내용']])
    .filter(r=>/발주|생산|선적|출고|입항|통관|입고|잔금|배송|물류/.test(str(r[2])))
    .map(r=>({startedAt:str(r[0]),finishedAt:str(r[1]),content:str(r[2])}));
  const order=main?.valueRanges?.[2]?.values?.[0];
  const [skuHeader,...skuRows]=main?.valueRanges?.[3]?.values??[];
  const orderProducts=[];
  // This is an order plan, never a stock balance. Keep it optional for older ledgers.
  if(str(skuHeader?.[0])==='모델명'&&str(skuHeader?.[1])==='발주수량(개)'){
    const seen=new Set();
    const col=name=>skuHeader.findIndex(h=>str(h)===name);
    const fields={plannedPrice:'판매가/개(원)',estimatedUnitCost:'총 원가/개(원)',estimatedProfit:'순이익/개(원)',estimatedProfitPct:'순이익률'};
    for(const r of skuRows){
      const model=str(r[0]), orderedQty=number(r[1]);
      if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(model)||seen.has(model)||!Number.isSafeInteger(orderedQty)||orderedQty<=0)continue;
      seen.add(model);
      const estimates=Object.fromEntries(Object.entries(fields).flatMap(([key,header])=>{
        const i=col(header);
        return i<0?[]:[[key,number(r[i])]];
      }));
      orderProducts.push({model,orderedQty,...estimates});
    }
  }
  return {
    observedAt:Number.isFinite(main.observedAt)?new Date(main.observedAt).toISOString():null,
    stale:main.stale===true,
    launch:{tasks,active:active.length,done,byStage,progressPct:active.length?Math.round(done/active.length*100):null},
    orderTotal:str(order?.[0])==='총 발주수량'?number(order[1]):null,
    products:orderProducts,logistics:{recent}
  };
}
function projectSourcing(sourcing) {
  const products=rows(sourcing,0,[[0,'제품ID'],[3,'제품명'],[6,'진행단계'],[7,'공급가(원)'],[8,'MOQ'],[12,'예상이익률'],[14,'최종판정'],[15,'다음조치일']])
    .filter(r=>str(r[0])&&str(r[3])).map(r=>{
      const x={name:str(r[3]),stage:str(r[6]),supplyPriceKrw:number(r[7]),moq:number(r[8]),
        expectedMarginPct:number(r[12]),decision:str(r[14]),nextActionAt:str(r[15])};
      return {...x,filter:filterOf(x)};
    }).filter(x=>!['보류','취소','반려'].includes(x.decision));
  const samples=rows(sourcing,1,[[0,'제품 ID'],[1,'제품명'],[2,'현재 진행 단계'],[4,'샘플 구매 상태']])
    .filter(r=>str(r[0])&&str(r[1])&&!/^(보류|취소|반려)$/.test(str(r[4])))
    .map(r=>({name:str(r[1]),stage:str(r[2]),status:str(r[4])}));
  return {status:'connected',products,count:products.length,samples,sampleCount:samples.length};
}
export function projectPoniq(main, sourcing) {
  const launch=projectLaunch(main), sourcing2026=projectSourcing(sourcing);
  const observedAt=Math.min(main.observedAt,sourcing.observedAt);
  return {...launch,observedAt:Number.isFinite(observedAt)?new Date(observedAt).toISOString():null,
    stale:!!(main.stale||sourcing.stale),sourcing2026};
}
function sourceFailure(code) {
  const known=['access_denied','sheet_shape','rate_limited','timeout','consent_required','read_failed','unexpected_response'];
  return known.includes(code)?code:'read_failed';
}
export function createPoniqSheetSource({reader, getPrincipal, launchWorkbookId, sourcingWorkbookId}) {
  return async function readPoniq({refresh=false,signal}={}) {
    const principal=getPrincipal();
    if (!principal) throw Object.assign(new Error('owner_required'),{code:'owner_required'});
    const read=async (spreadsheetId,ranges)=>reader.readRanges({spreadsheetId,ranges,principal,refresh,signal});
    // Let an auxiliary workbook fail independently; its failure is not an empty primary ledger.
    const [launch,sourcing]=await Promise.allSettled([
      read(launchWorkbookId,poniqRanges.launch),read(sourcingWorkbookId,poniqRanges.sourcing)
    ]);
    if(signal?.aborted || getPrincipal()!==principal) throw Object.assign(new Error('session_changed'),{code:'session_changed'});
    const sheetUrl=id=>/^[A-Za-z0-9_-]{20,}$/.test(id)?'https://docs.google.com/spreadsheets/d/'+id+'/edit':null;
    if(launch.status==='rejected')throw launch.reason;
    let projected;
    if(sourcing.status==='fulfilled'){
      try{projected=projectPoniq(launch.value,sourcing.value);}
      catch(error){
        // projectLaunch still validates the primary source and throws if its shape is wrong.
        projected={...projectLaunch(launch.value),
          sourcing2026:{status:'error',error:sourceFailure(error?.code)}};
      }
    }else{
      if(['session_changed','owner_required','cancelled'].includes(sourcing.reason?.code))throw sourcing.reason;
      projected={...projectLaunch(launch.value),
        sourcing2026:{status:'error',error:sourceFailure(sourcing.reason?.code)}};
    }
    return {...projected,sourceLinks:{
      launch:sheetUrl(launchWorkbookId),sourcing:sheetUrl(sourcingWorkbookId)
    }};
  };
}
