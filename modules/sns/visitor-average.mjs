import {CHANNEL_ACCOUNTS,visitorDays} from '../studio/page-source.mjs';

const DAY=86400000,KST=9*3600000;
const dayKey=ms=>new Date(ms).toISOString().slice(0,10);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const aliases={
  'nb-beauty':'beauty-main',beauty:'beauty-main',xsangraalx:'beauty-main',
  'nb-living':'living-main',living:'living-main',mirca1004:'living-main',
  'nb-health':'health-main',health:'health-main',tatu1545:'health-main'
};
export const canonicalBlogId=id=>Object.hasOwn(CHANNEL_ACCOUNTS,id)?id:Object.hasOwn(aliases,id)?aliases[id]:null;
const dateAt=day=>{
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return NaN;
  const t=Date.parse(day+'T00:00:00Z');
  return Number.isFinite(t)&&dayKey(t)===day?t:NaN;
};
// The previous five-day review contract, extended to the currently deployed
// visitor_window schema by reusing Studio's day parser. No source requests here.
export function visitorAverage(card,sns,{now=Date.now()}={}){
  const empty={average:null,from:null,through:null,delayed:false};
  if(!card||card.sample===true)return empty;
  const id=canonicalBlogId(card.id);
  if(!id)return empty;
  const lastDay=Math.floor((now+KST)/DAY)*DAY-DAY;
  const matches=(sns?.channels||[]).filter(c=>c?.sample!==true&&canonicalBlogId(c?.id)===id);
  const channels=[card,...matches];
  const values=new Map();
  const add=(date,value)=>{
    const t=dateAt(date);
    if(count(value)&&Number.isFinite(t)&&t<=lastDay)values.set(t,values.has(t)&&values.get(t)!==value?null:value);
  };
  for(const c of channels){
    if(c.visitor_daily&&typeof c.visitor_daily==='object'&&!Array.isArray(c.visitor_daily)){
      for(const [d,v] of Object.entries(c.visitor_daily))add(d,v);
    }
    for(const row of visitorDays({channels:[{...c,id}]},now)[CHANNEL_ACCOUNTS[id]]||[])add(row.date,row.visitors);
  }
  const sorted=[...values.keys()].sort((a,b)=>b-a);
  const candidates=[];
  for(const end of sorted){
    const days=Array.from({length:5},(_,i)=>values.get(end-(4-i)*DAY));
    if(!days.every(count))continue;
    const total=days.reduce((a,b)=>a+b,0);
    if(count(total))candidates.push({end,total});
  }
  const known=new Map(candidates.map(x=>[x.end,x.total]));
  for(const c of channels){
    const saved=c.visitor_last_good,end=dateAt(saved?.through);
    if(!Number.isFinite(end)||end>lastDay||!count(saved.total))continue;
    // Last-good is a producer-verified historical summary, not a pooled widget value.
    if(Array.from({length:5},(_,i)=>values.get(end-i*DAY)).some(v=>v===null))continue;
    if(known.has(end)&&known.get(end)!==saved.total)known.set(end,null);
    else if(!known.has(end))known.set(end,saved.total);
  }
  const last=[...known].filter(([,total])=>total!==null).sort(([a],[b])=>b-a)[0];
  const stale=channels.some(c=>c.stale_visitors===true);
  if(!last)return {...empty,delayed:stale};
  const [end,total]=last;
  return {average:total/5,from:dayKey(end-4*DAY),through:dayKey(end),delayed:stale||end!==lastDay};
}
