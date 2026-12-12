import {canonicalBlogId} from './visitor-average.mjs';
export const ASSET_TIERS=['핵심 운영','육성 운영','보유 자산'];
export const tierOf=c=>ASSET_TIERS.includes(c?.operating_tier)?c.operating_tier:'미분류';
const normalized=v=>String(v??'').trim().normalize('NFKC').toLowerCase();
const blogScopes=new Set(['blog','naver-blog']);
const explicitBlogId=/^(?:nb-(?:beauty|living|health)|(?:beauty|living|health)-main)$/;
function channelKey(c,g,id,name,handle){
  const platform=normalized(c.platform);
  const group=normalized(c.group)||normalized(g.id);
  const scope=platform||group;
  const blogId=canonicalBlogId(id);
  if(blogId&&(blogScopes.has(scope)||(!scope&&explicitBlogId.test(id))))return 'blog:'+blogId;
  // Roster IDs are authoritative. A handle can be shared across platforms
  // and across services within the same platform group (e.g. clip and shop).
  if(id)return JSON.stringify(['id',scope,id]);
  const usableHandle=handle&&handle!=='—'?handle:'';
  return usableHandle||name?JSON.stringify(['legacy',scope,usableHandle,name]):null;
}
export function uniqueChannels(groups){
  const seen=new Map();
  for(const g of groups??[]){
    if(!Array.isArray(g?.channels))continue;
    for(const c of g.channels){
      if(!c||typeof c!=='object'||Array.isArray(c)||c.sample===true)continue;
      const handle=normalized(c.handle).replace(/^https?:\/\//,'').replace(/\/$/,'');
      const id=normalized(c.id), name=normalized(c.name);
      const key=channelKey(c,g,id,name,handle);
      if(!key)continue;
      const existing=seen.get(key);
      if(!existing){seen.set(key,{...c,metrics:[...(Array.isArray(c.metrics)?c.metrics:[])]});continue;}
      const a=tierOf(existing), b=tierOf(c);
      if(b!=='미분류'&&a==='미분류'&&!existing.tierConflict)existing.operating_tier=b;
      else if(b!=='미분류'&&a!=='미분류'&&a!==b){existing.tierConflict=true;existing.operating_tier=null;}
      if(Array.isArray(c.metrics))existing.metrics.push(...c.metrics);
    }
  }
  const rank=new Map(ASSET_TIERS.map((tier,i)=>[tier,i]));
  return [...seen.values()].sort((a,b)=>(rank.get(tierOf(a))??99)-(rank.get(tierOf(b))??99));
}
export function uniqueMetrics(rows){
  const all=new Map(),valid=v=>v!==null&&v!==undefined&&!/^(?:\s*|[—–-]|미수집|미연동|미확인)$/.test(String(v));
  for(const m of rows??[]){
    const k=normalized(m?.k).replace(/\s/g,'');if(!k)continue;
    let entry=all.get(k);
    if(!entry){all.set(k,{metric:{...m},conflict:false});continue;}
    if(valid(m.v)&&!valid(entry.metric.v)&&!entry.conflict)entry.metric={...m};
    else if(valid(m.v)&&valid(entry.metric.v)&&normalized(m.v)!==normalized(entry.metric.v)){
      entry.metric={k:m.k,v:'미확인',sub:'수집값 불일치'};entry.conflict=true;
    }else if(valid(m.v)&&normalized(m.v)===normalized(entry.metric.v)&&!entry.metric.sub&&m.sub)entry.metric.sub=m.sub;
  }
  return [...all.values()].map(e=>e.metric);
}
