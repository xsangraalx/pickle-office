const fail=()=>Object.assign(Error('revenue_shape_changed'),{code:'revenue_shape_changed'});
const norm=v=>String(v??'').replace(/\s+/g,'');
const asNumber=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const details=[
 ['쇼핑커넥트',[10,18,26],'쇼핑커넥트수익'],
 ['브랜드커넥트',[11,19],'브랜드커넥트수익'],
 ['공동구매',[12,20],'공동구매수익'],
 ['애드포스트',[13,21,27],'애드포스트수익'],
 ['원고료',[14,22,28],'원고료수익'],
 ['쿠팡파트너스+당근',[33]],['금융소득',[34]],['근로소득',[35]],['판매소득',[36]],['대행사 소득',[37]]
];
export const revenueRanges=Object.freeze(["'2026 수익현황'!B4:O38","'2027 수익현황'!B4:O38"]);
export function projectRevenue(response,{now=Date.now()}={}){
 const kst=new Date(now+9*3600000), currentYear=kst.getUTCFullYear(), currentMonth=kst.getUTCMonth()+1;
 const blocks=response?.valueRanges;
 if(blocks?.length!==2)throw fail();
 return blocks.flatMap((block,i)=>{
   const year=2026+i, rows=block?.values;
   const row=n=>rows?.[n-4]??[];
   const [title,annual,...months]=row(4);
   if(norm(title)!=='종합'||norm(annual)!==year+'년합계'||months.length!==12||
      months.some((x,j)=>norm(x)!==(j+1)+'월')||
      [[5,'목표금액'],[7,'달성금액'],[9,'뷰티'],[17,'리빙'],[25,'육아'],[32,'기타수익']].some(([n,label])=>norm(row(n)[0])!==label)||
      details.some(([name,positions,raw=name])=>positions.some(n=>norm(row(n)[0])!==norm(raw))))throw fail();
   return Array.from({length:13},(_,period)=>{
     const col=period+1, future=year>currentYear||(year===currentYear&&period>currentMonth);
     const value=n=>future?null:asNumber(row(n)[col]);
     const byChannel=details.map(([name,positions])=>{
       const values=positions.map(value);
       return {name,amount:values.every(v=>v!==null)?values.reduce((a,b)=>a+b,0):null};
     });
     return {year,month:period?year+'-'+String(period).padStart(2,'0'):null,status:'connected',
       actualAmount:value(7),monthlyGoal:asNumber(row(5)[col]),byIncomeType:{earned:value(35)},byChannel};
   });
 });
}
