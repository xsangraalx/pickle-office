// Projection only: no credentials, network writes or calendar side effects.
export function calendarDraft(tasks) {
  if(!Array.isArray(tasks))throw Error('invalid PONIQ task projection');
  const excluded=task=>task.status==='완료'||task.status==='취소';
  const dated=[],undated=[];
  for(const t of tasks){
    if(!t?.id||!t?.name||excluded(t))continue;
    const raw=String(t.due??'').trim();
    const pieces=/^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/.exec(raw);
    const iso=pieces&&[pieces[1],pieces[2].padStart(2,'0'),pieces[3].padStart(2,'0')].join('-');
    const stamp=iso&&Date.parse(iso+'T00:00:00Z');
    const item={id:'poniq-sheet:'+t.id,rawId:String(t.id),title:t.name,owner:t.owner,project:'포니크',poniqSheet:true};
    if(iso&&Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===iso)dated.push({...item,due:iso});
    else undated.push(item);
  }
  return {dated,undated};
}
export function mergePoniqCalendarRows(base,sheet,classify) {
  if(!sheet)return base;
  const ids=new Set(sheet.allIds??[]), datedKey=(x)=>String(x.due??'').slice(0,10)+'|'+String(x.campaign||x.title||'').normalize('NFC').replace(/^\s*\[포니크\]\s*/,'').trim();
  const keys=new Set(sheet.dated.map(datedKey));
  return [...(base??[]).filter(x=>!x||classify(x)!=='poniq'||(!ids.has(String(x.id??''))&&!keys.has(datedKey(x)))),...sheet.dated];
}
