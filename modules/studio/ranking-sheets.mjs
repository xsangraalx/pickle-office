import {buildTop3Snapshot} from './keyword-top3.mjs';

const living = ["'리빙키챌 순위'!C:D","'리빙키챌 순위이력'!A:I","'리빙키챌 발행추천'!A:N"];
const beauty = ["'키워드챌린지 순위'!A:I","'순위이력'!A:H","'발행 추천'!A:L"];
const key = x => typeof x==='string'?x.trim().normalize('NFC').replace(/\s+/g,' ').toLowerCase():'';
const when = x => typeof x==='string' && /^\d{4}-\d\d-\d\d \d\d:\d\d(?::\d\d)?$/.test(x)?(x.length===16?x+':00':x):null;
export const rankingRanges = channel => channel==='리빙'?living:channel==='뷰티'?beauty:[];
export function projectRanking(channel, response){
  if(!rankingRanges(channel).length)return null;
  const [current,history,recommend]=response?.valueRanges?.map(r=>r?.values??[])??[];
  if (!current?.length || !history?.length || current.length>=3000 || history.length>=(channel==='리빙'?25000:30000))return null;
  const field=(header,name)=>header.findIndex(h=>key(h).replace(/\s/g,'')===name);
  const currKey=field(current[0],'키워드'),currRank=field(current[0],'현재순위');
  if(currKey<0||currRank<0)return null;
  const header=history[0];
  const columns=['확인일시','키워드','현재순위'].map(h=>field(header,h));
  if(columns.some(i=>i<0))return null;
  const [date,keyword,position]=columns;
  const ordered=history.slice(1).map(row=>when(row[date])).filter(Boolean).sort();
  const latest=ordered.at(-1);
  if(!latest)return null;
  const target=new Map();
  const rankValue=v=>/^[1-9]\d{0,3}$/.test(String(v??'').trim())?Number(v):null;
  for(const row of current.slice(1)){
    const id=key(row[currKey]); if(!id)continue;
    if(target.has(id))return null;
    target.set(id,rankValue(row[currRank]));
  }
  const seen=new Set();
  for(const row of history.slice(1)){
    if(when(row[date])!==latest)continue;
    const id=key(row[keyword]);
    if(!target.has(id)||seen.has(id)||target.get(id)!==rankValue(row[position]))return null;
    seen.add(id);
  }
  if(seen.size!==target.size)return null;
  const snapshot=buildTop3Snapshot(channel==='리빙'?'mirca1004':'xsangraalx',[header.map(h=>key(h).replace(/\s/g,'').replace(/url$/,'URL')),...history.slice(1)],{checkedAt:latest,total:target.size,sample:false});
  if(!snapshot)return null;
  // Recommend only exact, source-backed keyword/rank matches; the recommendation timestamp is a cell note, not a value.
  if(recommend?.length>0&&recommend.length<(channel==='리빙'?1000:1500)){
    const fields=['키워드','현재순위','추천방식'].map(h=>field(recommend[0],h));
    if(fields.every(i=>i>=0)){
      const [k,r,a]=fields, recommendations=new Map();
      for(const row of recommend.slice(1)){
        const id=key(row[k]), action=typeof row[a]==='string'?row[a].trim().slice(0,140):'';
        if(id&&action&&target.get(id)!=null&&target.get(id)===rankValue(row[r]))recommendations.set(id,recommendations.has(id)?null:action);
      }
      for(const entry of Object.values(snapshot.groups).flat())entry.recommendation=recommendations.get(key(entry.keyword))??null;
    }
  }
  return snapshot;
}

export function projectRecommendations(channel,response){
  const values=response?.valueRanges?.[2]?.values;
  if(!rankingRanges(channel).length||!Array.isArray(values)||!values.length||values.length>3000)return [];
  const fields=['우선순위','추천점수','키워드','추천방식'].map(name=>values[0]?.findIndex(x=>key(x).replace(/\s/g,'')===name)??-1);
  if(fields.slice(0,3).some(i=>i<0))return [];
  const [p,s,k,a]=fields, seen=new Set();
  const rows=[];
  for(const row of values.slice(1)){
    const name=typeof row[k]==='string'?row[k].trim().slice(0,140):'';
    const priority=/^[1-9]\d*$/.test(String(row[p]??''))?Number(row[p]):NaN;
    const score=/^-?\d+(?:\.\d+)?$/.test(String(row[s]??''))?Number(row[s]):NaN;
    if(!name||!Number.isSafeInteger(priority)||!Number.isFinite(score)||seen.has(key(name)))continue;
    seen.add(key(name));rows.push({name,priority,score,action:typeof row[a]==='string'?row[a].trim().slice(0,140):''});
  }
  return rows.sort((a,b)=>a.priority-b.priority).slice(0,5);
}
