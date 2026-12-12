import {agencyModel,agencySettlementTasks,agencySettlementComplete} from './agency-calendar.mjs';
const TAB="'2026년 발행리스트'";
export const agencySettlementRanges=Object.freeze([TAB+"!B4:D1002",TAB+"!K4:L1002"]);
const clean=x=>String(x??'').trim();
export function readSettlementProjection(vrs,asOf=new Date(Date.now()+9*3600000).toISOString().slice(0,10)){
 if(!Array.isArray(vrs)||vrs.length!==2||vrs.some(v=>!Array.isArray(v?.values)))throw Error('source_shape');
 const [pub,pay]=vrs.map(v=>v.values);
 if(!['No.','발행일','진행 현황'].every((x,i)=>clean(pub[1]?.[i])===x))throw Error('source_shape');
 const publications=pub.slice(2).filter(r=>/^\d+$/.test(clean(r?.[0]))).map(([id,date,status])=>({id,date,status}));
 const usedRounds=new Set(),settlements=pay.flatMap(([label,note])=>{
  const match=/^(\d+)차(?:\s|\(|$)/.exec(clean(label));
  if(!match){if(clean(note))throw Error('source_shape');return [];}
  const round=Number(match[1]);if(usedRounds.has(round)||round<1)throw Error('source_shape');
  usedRounds.add(round);return [{round,status:clean(note)}];
 });
 const model=agencyModel({publications,settlements,carrot:[],drafts:[]},asOf.slice(0,7),asOf);
 if(!model||model.issues.length)throw Error('source_shape');
 const tasks=agencySettlementTasks(model),pending=new Set(tasks.map(t=>t.round));
 return {asOf,published:model.rounds.reduce((n,r)=>n+r.used,0),pending:tasks.length,tasks:tasks.map(({id,round,title})=>({id,round,title})),rounds:model.rounds.map(r=>({round:r.round,used:r.used,status:agencySettlementComplete(r.settlement?.status)?'정산 완료':pending.has(r.round)?'정산 확인 필요':'진행 중'}))};
}