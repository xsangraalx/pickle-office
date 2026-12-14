const layouts=[
  {range:"'1. 제품'!P4:Q",headers:['원고료','입금일']},
  {range:"'2. 방문'!R4:S",headers:['원고료','입금일']},
  {range:"'4. 기자단'!N4:O",headers:['금액','입금일']}
];
export const manuscriptFeeRanges=Object.freeze(layouts.map(x=>x.range));
const serial=t=>Math.floor(t/86400000)+25569;
const todaySerial=now=>serial(now+9*3600000);
const label=x=>String(x??'').replace(/\s+/g,'');
function amount(x){
  if(typeof x==='number')return Number.isSafeInteger(x)?x:null;
  const s=String(x??'').trim();
  return /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\s*원)?$/.test(s)?Number(s.replace(/[원,\s]/g,'')):null;
}
function paymentDay(x){
  if(typeof x==='number')return Number.isFinite(x)?Math.floor(x):null;
  const m=String(x??'').trim().match(/^(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})\.?$/);
  if(!m)return null;
  const [y,mo,d]=m.slice(1).map(Number),t=new Date(Date.UTC(y,mo-1,d));
  return t.getUTCFullYear()===y&&t.getUTCMonth()===mo-1&&t.getUTCDate()===d?serial(t.getTime()):null;
}
export function projectManuscriptFees(response,{now=Date.now(),includePress=true}={}){
  const parts=response?.valueRanges;
  if(parts?.length!==layouts.length||layouts.some(({headers},i)=>headers.some((name,j)=>label(parts[i]?.values?.[0]?.[j])!==name)))throw Error('manuscript_fee_shape_changed');
  const periods=new Map();const today=todaySerial(now);
  for(const [index,part] of parts.entries()){
    for(const [fee,date] of part.values.slice(1)){
      const value=amount(fee),day=paymentDay(date);
      if(value===null||day===null||day<serial(Date.UTC(2000,0,1))||day>today)continue;
      const d=new Date((day-25569)*86400000), year=String(d.getUTCFullYear()), month=year+'-'+String(d.getUTCMonth()+1).padStart(2,'0');
      if(index===2&&!(typeof includePress==='function'?includePress(year):includePress))continue;
      for(const key of [year,month])periods.set(key,(periods.get(key)??0)+value);
    }
  }
  return periods;
}
export function applyManuscriptFees(records,periods,{now=Date.now()}={}){
  const current=new Date(now+9*3600000).toISOString().slice(0,7);
  return records.map(r=>{
    const key=r.month??String(r.year),future=(r.month??String(r.year)+'-01')>current;
    const amount=!periods||future?null:(periods.get(key)??0);
    // Overall realized income remains the revenue ledger total, not gross campaign fees.
    return {...r,byChannel:r.byChannel.map(c=>c.name==='원고료'?{...c,amount}:c)};
  });
}
