export function sheetDay(value){
  const raw=String(value??'').trim();
  if(/^\d{5}(?:\.\d+)?$/.test(raw))
    return new Date(Date.UTC(1899,11,30)+Math.floor(Number(raw))*86400000).toISOString().slice(0,10);
  const match=raw.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})(?!\d)/);
  if(!match)return null;
  const [,y,m,d]=match;
  const day=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
  return new Date(Date.UTC(+y,+m-1,+d)).toISOString().startsWith(day)?day:null;
}
export function educationCalendar(rows){
  const byDate=new Map(),byCompany=new Map();
  let missing=0;
  for(const row of rows){
    const actual=sheetDay(row.published);
    const posted=!!actual||/발행\s*완료/.test(row.status);
    if(!posted){
      const company=row.company||'업체 미입력';
      byCompany.set(company,(byCompany.get(company)||0)+1);
    }
    const day=posted?actual:sheetDay(row.planned);
    if(!day){if(posted)missing++;continue;}
    if(!byDate.has(day))byDate.set(day,[]);
    byDate.get(day).push({...row,posted});
  }
  return {byDate,byCompany,missing};
}

export function dailyCompanies(rows){
  const groups=new Map();
  for(const row of rows){
    const company=row.company?.trim()||'업체 미입력';
    if(!groups.has(company))groups.set(company,{company,posted:0,planned:0});
    groups.get(company)[row.posted?'posted':'planned']++;
  }
  return [...groups.values()];
}
