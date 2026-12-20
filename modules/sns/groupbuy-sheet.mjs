const DAY=86400000,KST=9*3600000,EPOCH=Date.UTC(1899,11,30);
export const GROUPBUY_STAGES=Object.freeze(['공구 협의','확정','제품 수령','사진 촬영','원고 배포','공구 마감']);
export const GROUPBUY_TAB='3. 공동구매';
const text=x=>typeof x==='string' ? x.trim() : (typeof x==='number'&&Number.isFinite(x)?String(x):'');
const key=x=>text(x).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const terminal=new Set(['종료','마감','마감완료','종료완료','공구마감','공구종료','판매종료','공구마감완료','공구종료완료']);
const canceled=new Set(['취소','취소완료','공구취소','진행취소','판매취소']);
function validDate(y,m,d){
 if(y<2000||y>2100||m<1||m>12||d<1||d>31)return null;
 const at=new Date(Date.UTC(y,m-1,d));
 if(at.getUTCFullYear()!==y||at.getUTCMonth()+1!==m||at.getUTCDate()!==d)return null;
 return at.toISOString().slice(0,10);
}
export const GROUPBUY_TYPES=Object.freeze(['공동구매','공구','개별컨텍','브랜드커넥트']);
export function groupbuyDate(raw,today=null){
 if(typeof raw==='number'&&Number.isFinite(raw)&&raw>0){
  const date=new Date(EPOCH+Math.floor(raw)*DAY);
  return validDate(date.getUTCFullYear(),date.getUTCMonth()+1,date.getUTCDate());
 }
 const m=/^(20\d{2}|2100)\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})(?:일|\.)?\s*(?:\([월화수목금토일]\))?$/.exec(text(raw));
 if(m)return validDate(+m[1],+m[2],+m[3]);
 // Year-less ledger text such as 12/14(월): anchor to the observation year,
 // shifting only when the result is more than half a year away.
 const p=/^(\d{1,2})\s*[/월]\s*(\d{1,2})일?\s*(?:\([월화수목금토일]\))?$/.exec(text(raw));
 if(!p||!today)return null;
 let year=+today.slice(0,4);
 let date=validDate(year,+p[1],+p[2]);if(!date)return null;
 const diff=(Date.parse(date)-Date.parse(today))/DAY;
 if(diff>183)date=validDate(year-1,+p[1],+p[2]);
 else if(diff<-183)date=validDate(year+1,+p[1],+p[2]);
 return date;
}
export function groupbuyRate(raw){
 if(typeof raw!=='string'&&typeof raw!=='number')return null;
 const input=text(raw), formatted=/^(\d+(?:\.\d+)?)\s*%$/.exec(input);
 if(!formatted&&!/^\d+(?:\.\d+)?$/.test(input))return null;
 const number=formatted?Number(formatted[1]):Number(input);
 const pct=formatted||number>1?number:number*100;
 if(!Number.isFinite(pct)||pct<0||pct>100)return null;
 return new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2}).format(pct)+'%';
}
const secureLink=x=>{
 try{const u=new URL(text(x));return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
};
const required=['번호','채널','수락','제품수령','원고완료','배포완료','시작','종료','유형','제품명','가이드 링크','판매 링크','CRM링크(공구 후)','키워드','공구혜택','제공내역','수수료율','사진촬영'];
const options={round:['차수','공구차수','회차'],end:['마감상태','공구마감','공구상태','진행상태','상태'],negotiation:['공구협의','협의완료']};
const moneyHeaders={productPrice:'제품가격',salePrice:'판매가격',saleQty:'판매수량',settlement:'정산금액',adFee:'광고비'};
function money(raw){
 if(typeof raw==='number')return Number.isFinite(raw)?raw:null;
 const cleaned=text(raw).replace(/[\s,원개]/g,'');
 if(!/^-?\d+(?:\.\d+)?$/.test(cleaned))return null;
 const n=Number(cleaned);return Number.isFinite(n)?n:null;
}
function indexHeaders(header){
 if(!Array.isArray(header))throw Error('groupbuy_header_unavailable');
 const found=new Map();
 for(const [i,value] of header.entries()){
  const k=key(value);if(k)found.set(k,found.has(k)?-1:i);
 }
 if(required.some(v=>!found.has(key(v))||found.get(key(v))<0))throw Error('groupbuy_header_unavailable');
 return found;
}
function flag(raw,today,accepted){
 if(raw===true)return true;
 const date=groupbuyDate(raw);
 if(date)return date<=today;
 return accepted.has(key(raw));
}
const agreed=new Set(['완료','협의완료','확정','확정완료','수락','수락완료','승인','승인완료']);
const received=new Set(['완료','수령','수령완료','제품수령','제품수령완료']);
const photos=new Set(['완료','촬영완료','사진촬영완료']);
const wrote=new Set(['완료','원고완료','작성완료']);
const pub=new Set(['완료','배포완료','발행완료','게시완료','포스팅완료']);
function stableHash(input){
 // Local UI identity, not an identifier to export or a permission mechanism.
 let a=2166136261,b=2246822519;
 for(const ch of input){const n=ch.codePointAt(0);a=Math.imul(a^n,16777619);b=Math.imul(b^n,3266489917);}
 return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
export function parseGroupbuySheet(values,{observedAt=null,now=Date.now()}={}){
 if(!Array.isArray(values)||values.length>1000||!Number.isFinite(now))throw Error('groupbuy_source_invalid');
 const col=indexHeaders(values[0]);
 const today=new Date(now+KST).toISOString().slice(0,10);
 const rows=[];
 for(const [i,line] of values.slice(1).entries()){
  if(!Array.isArray(line))throw Error('groupbuy_source_invalid');
  const get=name=>line[col.get(key(name))], opt=list=>list.map(get).find(x=>text(x)||x===true);
  const optGet=name=>col.has(key(name))&&col.get(key(name))>=0?get(name):undefined;
  const product=text(get('제품명')).slice(0,240);
  const type=text(get('유형')).slice(0,40);
  if(!product||!GROUPBUY_TYPES.includes(key(type)))continue;
  const sheetRow=i+4, sourceNo=text(get('번호')), channel=text(get('채널')).slice(0,80), round=text(opt(options.round)).slice(0,40);
  const startRaw=get('시작'), endRaw=get('종료'), closeRaw=opt(options.end);
  const start=groupbuyDate(startRaw,today), end=groupbuyDate(endRaw,today);
  const always=/상시/.test(text(endRaw));
  const intervalConfirmed=!start||!end||start<=end;
  const cancelled=[startRaw,endRaw,closeRaw,get('수락'),get('배포완료')].some(x=>canceled.has(key(x)));
  const closed=!cancelled&&!always&&([endRaw,closeRaw].some(x=>terminal.has(key(x))||x===true)||Boolean(end&&end<today));
  const acceptance=flag(get('수락'),today,agreed);
  const photoRaw=get('사진촬영'), photoDate=groupbuyDate(photoRaw,today);
  const stages=[acceptance||flag(opt(options.negotiation),today,agreed),acceptance,flag(get('제품수령'),today,received),
    flag(photoRaw,today,photos),flag(get('배포완료'),today,pub),closed];
  const completed=stages.filter(Boolean).length;
  const negotiation=['협의','공구협의','협의중','검토중','협의예정'].some(v=>
   [opt(options.negotiation),get('수락'),closeRaw].some(x=>key(x)===v));
  // X열 '사진촬영' is blank on almost every row (unconfirmed, not "not done").
  // Advance from the last confirmed stage so an empty earlier cell never pulls a
  // later-confirmed row back to 사진 촬영 / 제품 수령.
  let stageIndex=-1;
  if(!cancelled&&!closed){
   if(completed>0){const lastDone=stages.lastIndexOf(true);stageIndex=stages.findIndex((done,i)=>i>lastDone&&!done);}
   else if(negotiation)stageIndex=0;
  }
  const next=cancelled?'취소':closed?'공구 마감':stageIndex>=0?GROUPBUY_STAGES[stageIndex]:null;
  rows.push({sheetRow,sourceNo,channel,product,round,type,always,start:intervalConfirmed?start:null,end:intervalConfirmed?end:null,
   productPrice:money(optGet(moneyHeaders.productPrice)),salePrice:money(optGet(moneyHeaders.salePrice)),
   saleQty:money(optGet(moneyHeaders.saleQty)),settlement:money(optGet(moneyHeaders.settlement)),adFee:money(optGet(moneyHeaders.adFee)),
   startNote:!start?text(startRaw).slice(0,160):'',endNote:!end?text(endRaw).slice(0,160):'',
   photo:photoDate ?? null,
   intervalUnclear:!intervalConfirmed,cancelled,closed,closedExplicitly:closed,stages,completed,currentStage:next,currentStageIndex:stageIndex,
   draftReady:flag(get('원고완료'),today,wrote),guide:secureLink(get('가이드 링크')),sale:secureLink(get('판매 링크')),
   crm:secureLink(get('CRM링크(공구 후)')),keywords:text(get('키워드')).slice(0,350),benefits:text(get('공구혜택')).slice(0,700),
   provided:text(get('제공내역')).slice(0,450),rate:groupbuyRate(get('수수료율'))});
 }
 // Unique source numbers survive row moves. Repeated numbers and unnumbered
 // rows are separated, never coalesced by product or inferred as one round.
 const counts=new Map();
 for(const r of rows)if(r.sourceNo)counts.set(r.sourceNo,(counts.get(r.sourceNo)||0)+1);
 const base=r=>r.sourceNo&&counts.get(r.sourceNo)===1?JSON.stringify([r.sourceNo]):
    JSON.stringify([r.sourceNo,key(r.channel),key(r.product)]);
 const baseCounts=new Map();
 for(const r of rows){const k=base(r);baseCounts.set(k,(baseCounts.get(k)||0)+1);}
 const identity=r=>{
  const initial=base(r);
  return baseCounts.get(initial)===1?initial:JSON.stringify([initial,key(r.round),r.start]);
 };
 const identityCounts=new Map(), collisions=new Map();
 for(const r of rows){const k=identity(r);identityCounts.set(k,(identityCounts.get(k)||0)+1);}
 for(const r of rows){
  const k=identity(r);
  const anchor=identityCounts.get(k)>1?JSON.stringify([k,r.sheetRow]):k;
  const digest=stableHash(anchor);
  const prior=collisions.get(digest);
  if(prior)r.id='groupbuy-'+digest+'-'+r.sheetRow;
  else {r.id='groupbuy-'+digest;collisions.set(digest,anchor);}
 }
 return {rows,observedAt:Number.isFinite(observedAt)&&observedAt>0?observedAt:null};
}
export function groupbuyScheduleEvents(rows){
 if(!Array.isArray(rows))return [];
 const events=[];
 for(const item of rows){
  if(!item?.id||item.closed||item.cancelled||item.intervalUnclear)continue;
  for(const kind of ['start','end']){
   const date=groupbuyDate(item[kind]);
   if(!date)continue;
   events.push({id:item.id+':'+kind,roundId:item.id,kind,date,
    title:(kind==='start'?'[공구 시작] ':'[공구 마감] ')+item.product,channel:item.channel,allDay:true,
    sheetTab:GROUPBUY_TAB,sheetRow:item.sheetRow,source:'groupbuy'});
  }
 }
 return events.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
