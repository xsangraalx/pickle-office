import {groupExitKeywords} from './keyword-top3.mjs?v=20261217-grouped';

export const RESPONSE_ACCOUNTS=Object.freeze({뷰티:'xsangraalx',리빙:'mirca1004'});
const clean=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]+/g,' ').trim().slice(0,240):'';
const normal=value=>clean(value).normalize('NFC').replace(/\s+/g,'').toLowerCase();
const postUrl=(value,account)=>{
  try{const u=new URL(value);return u.origin==='https://blog.naver.com'&&!u.username&&!u.password&&!u.search&&!u.hash&&new RegExp('^/'+account+'/[0-9]{1,20}/?$').test(u.pathname)?u.href:null;}catch{return null;}
};
export function responseSheetUrl(value){
  try{const u=new URL(value);return u.origin==='https://docs.google.com'&&!u.username&&!u.password&&/^\/spreadsheets\/d\/[\w-]+\/edit$/.test(u.pathname)&&(!u.search||/^\?gid=\d+$/.test(u.search))&&(!u.hash||/^#gid=\d+$/.test(u.hash))?u.href:null;}catch{return null;}
}
export function responseRows(channel,view,{items=[],sourceUrl=null,stale=false,sample=false}={}){
  const account=RESPONSE_ACCOUNTS[channel];
  if(!account||view?.account!==account||view.ranking?.account!==account)return [];
  return [...(view.rows??[]),...(view.recovered??[])].filter(r=>['new','pending','recovered'].includes(r.group)).map(row=>{
    const keyword=clean(row.keyword),url=postUrl(row.url,account);
    const candidates=items.filter(item=>item.workId&&(
      (row.workId&&item.workId===row.workId)||
      (normal(keyword).length>=2&&normal(item.title).includes(normal(keyword)))
    )).slice(0,5).map(item=>({workId:clean(item.workId),title:clean(item.title),state:clean(item.state)}));
    return {...row,keyword,url,channel,account,candidates,sourceUrl:responseSheetUrl(sourceUrl),stale:!!stale,sample:!!sample,
      measuredAt:view.ranking.measuredAt,
      id:JSON.stringify([account,normal(keyword),row.exitAt])};
  });
}
export const eligibleResponse=row=>row&&['new','pending'].includes(row.group)&&Number.isInteger(row.rank)&&row.rank>3;
export function selectionFingerprint(rows,mode){
  return JSON.stringify([mode,rows.map(r=>[r.id,r.rank,r.from,r.measuredAt,r.url,r.sourceUrl,r.stale,r.sample,r.draftState,r.requestState,r.recommendation,r.candidates]).sort((a,b)=>a[0].localeCompare(b[0]))]);
}
export function filterResponseRows(rows,{filter='open',query='',sort='new',selected=new Set()}={}){
  const q=normal(query);
  const filtered=rows.filter(row=>(filter==='selected'?selected.has(row.id):filter==='open'?eligibleResponse(row):filter==='unrequested'?eligibleResponse(row)&&row.requestState==='미요청':row.group===filter)&&(!q||normal(row.keyword).includes(q)));
  const name=(a,b)=>a.keyword.localeCompare(b.keyword,'ko');
  return filtered.sort((a,b)=>sort==='rank'?a.rank-b.rank||name(a,b):sort==='old'?a.exitAt.localeCompare(b.exitAt)||name(a,b):Number(a.group!=='new')-Number(b.group!=='new')||a.rank-b.rank||name(a,b));
}
export function createResponseState(){
  return {selected:new Set(),query:'',filter:'open',sort:'new',page:0,activeId:null,mode:'revise',prompts:{},promptChannel:null,stamp:null,status:'',
    clear(){this.selected.clear();this.prompts={};this.promptChannel=null;this.stamp=null;this.status='';this.activeId=null;}};
}
export function buildResponsePrompts(rows,{mode='revise'}={}){
  const safe=rows.filter(eligibleResponse),out={};
  for(const [channel,account] of Object.entries(RESPONSE_ACCOUNTS)){
    const mine=safe.filter(row=>row.channel===channel&&row.account===account);
    if(!mine.length)continue;
    const groups=groupExitKeywords(mine);
    const lines=[mine.some(r=>r.sample)?'[합성 데모 / 실제 원고 작성 요청 아님]':'[3위 이탈 키워드 대응 요청]',
      `${channel} 자동화 담당 AI에게 / ${account}`,
      mode==='new'?'아래 선택한 키워드에 한해서 신규 원고 작성을 1회 요청합니다.':'아래 선택한 키워드의 보유 원고와 기존 발행 글을 확인하고 보완해 주세요.',
      '정기 신규 원고 생성 중단은 유지합니다.',
      `선택 키워드 ${mine.length}개 / 콘텐츠 그룹 후보 ${groups.length}개`,
      ...[...new Set(mine.map(r=>r.sourceUrl).filter(Boolean))].map(url=>'연결 원장: '+url)];
    if(!mine.some(r=>r.sourceUrl))lines.push('연결 원장 URL: 미확인, 현재 연결된 계정 원장을 먼저 확인하세요.');
    if(mine.some(r=>r.stale))lines.push('주의: 직전 정상 조회 자료가 포함되어 있습니다. 최신 순위 재확인 후 작업하세요.');
    groups.forEach((g,i)=>{
      lines.push('',`${i+1}. 같은 글 검토 후보 (검색 의도 최종 확인 필요)`);
      for(const row of g.members){
        lines.push(`- ${row.keyword} / 이탈 전 ${row.from}위 → 현재 ${row.rank}위 / 이탈일 ${row.exitAt} / 수집 ${row.measuredAt}`,
          `  원고 상태: ${row.draftState||'미확인'} / 요청 상태: ${row.requestState||'미확인'}`);
        if(row.recommendation)lines.push('  원장 추천: '+clean(row.recommendation));
        if(row.candidates?.length)lines.push('  보유 원고 후보 (제목 또는 ID 매칭, 확정 아님): '+row.candidates.map(r=>`${r.workId} / ${r.title} / ${r.state||'상태 미확인'}`).join('; '));
      }
      lines.push('대표 콘텐츠: '+(g.url||'URL 미확인, 발행 이력에서 확인 필요'));
    });
    lines.push('','작업 기준',
      '1. 현재 원장의 원고규칙, 기존 발행 이력, 미발행 원고를 먼저 확인하고 중복을 피하세요.',
      '2. 같은 대표 콘텐츠 또는 유사 표현으로 묶인 키워드는 실제 검색 의도를 검토하세요. 키워드 개수만큼 원고를 무조건 늘리지 마세요.',
      mode==='new'?'3. 선택한 키워드에 한해서 기존 글과 중복되지 않는 신규 원고를 작성하세요.':'3. 보유 원고가 없으면 임의로 신규 생성하지 말고, 신규 작성 필요 항목으로 보고하세요.',
      '4. CRM은 관련성이 맞는 상품 중 실제 건당 수익과 판매 이력을 함께 비교하세요. 링크와 요율은 최신 원장에서 확인하세요.',
      '5. 최신 확정 원고규칙을 우선 적용하세요. 약 2,000자, 요약, 목차, 소제목, 핵심정리, 자연스러운 해요체. 미경험 후기를 만들지 마세요.',
      '6. 이미지가 필요한 경우 소제목에 맞는 단독 실사 이미지를 각각 생성하고 기존 원고 ID의 지정 구글드라이브 폴더에 보관하세요. 콜라주와 텍스트 삽입은 금지합니다.',
      '7. 결과는 키워드별 원고 ID, 보완 또는 신규 여부, 원장 위치, 남은 작업으로 보고하세요. 발행 후에는 3위 재진입 여부를 추적할 수 있게 발행 URL을 남기세요.');
    out[channel]=lines.join('\n');
  }
  return out;
}
