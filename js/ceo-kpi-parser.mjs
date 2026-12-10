// Pure read-only KPI parser. No private values, credentials or network calls.
export function parseKpi(definitions,tracking,closing){
 const fail=()=>{throw new Error('INVALID_KPI_LAYOUT')};
 const number=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
 const id=v=>typeof v==='number'?v:typeof v==='string'&&/^\d+$/.test(v)?Number(v):null;
 const months=Array.from({length:12},(_,i)=>i+1);
 const header=(rows,labels)=>Array.isArray(rows)&&labels.every((v,i)=>rows[0]?.[i]===v);
 if(!header(definitions,['#','지표명','유형','정의','2027 목표'])||!header(tracking,['#','지표명','단위','월 목표'])||!header(closing,['#','지표명']))fail();
 for(const rows of [tracking,closing])if(!months.every((m,i)=>id(rows[0]?.[i+4])===m))fail();
 const index=rows=>{const map=new Map();for(const row of rows.slice(1)){const key=id(row?.[0]);if(key===null)continue;if(key<1||key>12||map.has(key))fail();map.set(key,row)}if(map.size!==12)fail();return map};
 const d=index(definitions),t=index(tracking),c=index(closing);
 return months.map(key=>{const a=d.get(key),b=t.get(key),s=c.get(key);if(!a[1]||a[1]!==b[1]||a[1]!==s[1])fail();
 const actual=months.map((m,i)=>{const value=number(b[i+4]);const status=s[i+4];return {month:m,value,status:['확정','미정산','예상'].includes(status)?status:null}});
 return {id:key,name:a[1],type:a[2],definition:a[3],goalText:a[4],unit:b[2],monthlyGoal:number(b[3]),actual,enteredMonths:actual.filter(x=>x.value!==null).length};
 });
}
