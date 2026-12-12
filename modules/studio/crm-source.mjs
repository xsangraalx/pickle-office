const config=Object.freeze({
  '뷰티':{seller:'뷰티',blog:'블로그',account:'xsangraalx',h:2,salesMax:1128,productMax:1310,ranks:'발행 추천',rankLast:'M',rankMax:1500},
  '리빙':{seller:'리빙',blog:'주제',account:'mirca1004',h:3,salesMax:1105,productMax:1135,ranks:'리빙키챌 발행추천',rankLast:'N',rankMax:1000}
});
export const CRM_MONTHLY_GOAL=1000000;
export const CRM_CHANNELS=Object.freeze(['리빙','뷰티']);
export function studioCrmRanges(channel){
  const c=Object.hasOwn(config,channel)?config[channel]:null;
  if(!c)throw Error('unknown_crm_channel');
  return Object.freeze([
    "'CRM 판매 실적_"+c.seller+"'!B"+c.h+":L"+c.salesMax,
    "'CRM링크'!A1:I"+c.productMax,
    "'CRM키워드'!A1:G1000",
    "'"+c.ranks+"'!A1:"+c.rankLast+c.rankMax,
    "'콘텐츠관리'!A1:B1700",
    "'콘텐츠관리'!G1:H1700",
    "'콘텐츠관리'!U1:U1700",
    "'콘텐츠관리'!Z1:AC1700",
    "'콘텐츠관리'!AF1:AF1700"
  ]);
}
const txt=x=>String(x??'').normalize('NFKC').trim();
const key=x=>txt(x).toLocaleLowerCase('ko-KR').replace(/\s+/g,'');
const clean=x=>txt(x).replace(/\s+/g,' ').slice(0,240);
const id=x=>/^[\w-]{1,80}$/.test(txt(x))?txt(x):null;
const usage=x=>key(x)==='사용'?'사용':key(x)==='중지'?'중지':null;
const state=x=>({
  '작성중':'작성 중','초안완료':'검수 대기','검수필요':'검수 대기','검수완료':'검수 완료',
  '원고완료':'발행 준비 완료','예약완료':'발행 예정','발행예약':'발행 예정','발행예정':'발행 예정',
  '발행완료':'발행 완료','발행대기':'발행 준비 완료','보류':'보류'
}[key(x)]??null);
function table(v,fields,end){
  const a=v?.values;
  if(!Array.isArray(a)||a.length>=end||!Array.isArray(a[0])||a.some(r=>!Array.isArray(r))||
    !fields.every((f,i)=>!f||key(a[0][i])===key(f)))throw Error('crm_source_shape');
  return a.slice(1);
}
function number(x){
  if(typeof x==='number')return Number.isFinite(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER?x:null;
  const s=txt(x).replace(/\s*원$/,'');
  if(!/^\d+(?:\.\d+)?$|^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s))return null;
  const n=Number(s.replace(/,/g,''));return Number.isFinite(n)&&n<=Number.MAX_SAFE_INTEGER?n:null;
}
function fee(x){
  // A naked number does not attest whether it is a fraction or a percent.
  const s=txt(x);if(!/^\d+(?:\.\d+)?\s*%$/.test(s))return null;
  const n=Number(s.replace('%',''));return n>=0&&n<=100?n:null;
}
function url(x){
  try{
    const u=new URL(txt(x));
    if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname.includes('.'))return u.href;
  }catch{}
  return null;
}
function postUrl(x,account){
  const val=url(x);
  if(!val)return null;
  const u=new URL(val);
  if(!['blog.naver.com','m.blog.naver.com'].includes(u.hostname))return null;
  let parts=u.pathname.replace(/\/$/,'').split('/');
  if(parts.length===3&&parts[1]===account&&/^\d+$/.test(parts[2])&&!u.search&&!u.hash)return account+'/'+parts[2];
  if(parts.length===2&&parts[1]==='PostView.naver'&&u.searchParams.get('blogId')===account&&/^\d+$/.test(u.searchParams.get('logNo')??''))return account+'/'+u.searchParams.get('logNo');
  return null;
}
const split=x=>[...new Set(txt(x).split(/[,;|\n]+/).map(key).filter(Boolean))];
const validRows=work=>{try{return {available:true,rows:work()};}catch{return {available:false,rows:[]};}};
function combineValue(list,k){
  return list.every(r=>r[k]!=null) ? list.reduce((sum,r)=>sum+r[k],0) : null;
}
function saleRows(v,c){
  const fields=['주문일시','취소일시','주문상태','스토어명','상품명','상품 유형','옵션정보','판매수량','판매금액','예상 수익','실적 유형'];
  const sales=table(v,fields,c.salesMax-c.h+1),byProduct=new Map();
  for(const r of sales){
    const status=key(r[2]), name=clean(r[4]),store=clean(r[3]),day=txt(r[0]).slice(0,10);
    if(status!=='결제완료'||!name||!/^\d{4}-\d{2}-\d{2}$/.test(day))continue;
    if(txt(r[1])&&!/^[-–—]+$/.test(txt(r[1])))continue;
    const qty=number(r[7]),group=JSON.stringify([key(store),key(name)]),row={name,store,channel:c.seller,qty:Number.isSafeInteger(qty)?qty:null,sales:number(r[8]),estimated:number(r[9]),direct:key(r[10])==='직접실적'};
    if(!byProduct.has(group))byProduct.set(group,[]);
    byProduct.get(group).push(row);
  }
  return [...byProduct.values()].map(a=>({
    name:a[0].name,store:a[0].store,channel:a[0].channel,
    qty:combineValue(a,'qty'),sales:combineValue(a,'sales'),estimated:combineValue(a,'estimated')
  })).sort((a,b)=>(b.estimated??-1)-(a.estimated??-1)||a.name.localeCompare(b.name,'ko-KR'));
}
function products(v,c){
  const rows=table(v,['사용여부','카테고리','제품명','URL','연관키워드','수동확정 키워드','우선순위','판매가','추정 리워드율'],c.productMax),seen=new Map();
  for(const r of rows){
    const name=clean(r[2]),link=url(r[3]);if(!name)continue;
    const candidate={name,category:clean(r[1]),link,fee:fee(r[8]),status:usage(r[0])}, k=link??JSON.stringify([key(name),key(r[1])]);
    if(!seen.has(k)){seen.set(k,candidate);continue;}
    const prev=seen.get(k);
    if(key(prev.name)!==key(name))prev.nameConflict=true;
    if(key(prev.category)!==key(candidate.category))prev.category='';
    if(prev.fee!==candidate.fee)prev.fee=null;
    if(prev.status!==candidate.status)prev.status=null;
  }
  return [...seen.values()].map(({nameConflict,...p})=>({...p,name:nameConflict?'상품명 확인 필요':p.name,matchable:!nameConflict&&p.status==='사용'})).sort((a,b)=>a.name.localeCompare(b.name,'ko-KR'));
}
function contentIndex(v,c){
  const [main,terms,posts,crm,final]=[
    table(v[0],['ID','상태'],1700),table(v[1],['메인키워드','서브키워드'],1700),
    table(v[2],['발행URL(선택)'],1700),table(v[3],['AI선정키워드','CRM추천제품','이미지 드라이브 URL','CRM추천URL'],1700),
    table(v[4],['최종발행키워드'],1700)];
  const rows=[],seen=new Set();
  for(const [i,m] of main.entries()){
    if(!m.some(x=>txt(x)))continue;
    const workId=id(m[0]);if(!workId||seen.has(workId))throw Error('crm_source_identity');seen.add(workId);
    rows.push({workId,state:state(m[1]),post:postUrl(posts[i]?.[0],c.account),crm:url(crm[i]?.[3]),
      keywords:new Set([terms[i]?.[0],terms[i]?.[1],crm[i]?.[0],final[i]?.[0]].flatMap(split))});
  }
  return rows;
}
function recommendationRows(v,c,catalog,references,content){
  const l=c.seller==='리빙',f=l?1:0;
  const source=table(v,['우선순위','추천점수',...(l?['주제']:[]),'키워드','현재순위','이전순위','순위변동','최고순위','마지막등록일','경과일','관리상태','추천방식','대표콘텐츠제목','대표콘텐츠URL'],c.rankMax);
  const productsByUrl=new Map(catalog.rows.filter(p=>p.matchable&&p.link).map(p=>[p.link,p]));
  const termIndex=new Map();
  for(const r of references.rows){
    if(usage(r[0])!=='사용')continue;
    const link=url(r[3]);if(!link||!productsByUrl.has(link))continue;
    for(const term of split(r[4])){
      if(!termIndex.has(term))termIndex.set(term,new Set());
      termIndex.get(term).add(link);
    }
  }
  return source.flatMap(r=>{
    const keyword=clean(r[2+f]);if(!keyword)return [];
    const term=key(keyword),verifiedPost=postUrl(r[12+f],c.account);
    const candidates=content.rows.filter(w=>w.keywords.has(term));
    const anchored=verifiedPost?content.rows.filter(w=>w.post===verifiedPost):[];
    const choices=anchored.length?anchored:candidates,work=choices.length===1?choices[0]:null;
    const links=termIndex.get(term),workLink=work?.crm&&productsByUrl.has(work.crm)?work.crm:null;
    const crmLink=workLink??(links?.size===1?[...links][0]:null);
    const p=crmLink?productsByUrl.get(crmLink):null;
    return [{keyword,product:p?.name??null,fee:p?.fee??null,reason:[clean(r[9+f]),clean(r[10+f]),p?(workLink?'기존 원고의 등록 링크':'등록 키워드 일치'):null].filter(Boolean).join(' · '),
      workId:work?.workId??null,state:work?.state??null,multiple:choices.length>1}];
  });
}
export function parseStudioCrm({channel,valueRanges,observedAt=null,stale=false}={}){
  const c=Object.hasOwn(config,channel)?config[channel]:null;
  if(!c||!Array.isArray(valueRanges)||valueRanges.length!==studioCrmRanges(channel).length)throw Error('crm_source_shape');
  const sales=validRows(()=>saleRows(valueRanges[0],c)), catalog=validRows(()=>products(valueRanges[1],c));
  const keys=validRows(()=>table(valueRanges[2],['사용여부','카테고리','제품명','CRM URL','유관키워드','키워드유형','매칭강도'],1000));
  const content=validRows(()=>contentIndex(valueRanges.slice(4),c));
  const recommendations=validRows(()=>recommendationRows(valueRanges[3],c,catalog,keys,content));
  return {channel,observedAt:Number.isFinite(observedAt)?observedAt:null,stale:stale===true,
    sales,products:catalog,recommendations,
    joinAvailable:{products:catalog.available&&keys.available,content:content.available}};
}
