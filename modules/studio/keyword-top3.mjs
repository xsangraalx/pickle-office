// Built only from registered-keyword rank history, never from a dashboard sample.
export const RANK_ACCOUNTS = Object.freeze({
  xsangraalx: '뷰티', mirca1004: '리빙'
});
const rank = v => /^(?:[1-9]\d{0,3})$/.test(String(v ?? '').trim()) ? Number(v) : null;
const stamp = raw => {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(raw)) return null;
  const v = raw.length === 16 ? raw + ':00' : raw;
  const ms = Date.parse(v.replace(' ', 'T') + '+09:00');
  if (!Number.isFinite(ms)) return null;
  const kst = new Date(ms + 9 * 3600_000).toISOString().slice(0,19).replace('T',' ');
  return kst === v ? v : null;
};
const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const safePost = (url, account) => {
  try {
    const u = new URL(String(url));
    if (u.origin === 'https://blog.naver.com' && !u.username && !u.password &&
        new RegExp('^/' + account + '/[0-9]{1,20}/?$','i').test(u.pathname)) return u.origin + u.pathname;
  } catch {}
  return null;
};
const safeSheet = value => {
  try {
    const u = new URL(String(value));
    if (u.origin === 'https://docs.google.com' && !u.username && !u.password &&
        /^\/spreadsheets\/d\/[a-zA-Z0-9_-]+\/edit$/.test(u.pathname)) return u.origin + u.pathname + (/^#gid=\d+$/.test(u.hash) ? u.hash : '');
  } catch {}
  return null;
};
const groupNames = ['new','pending','recovered'];
export function buildTop3Snapshot(account, values, { checkedAt: rawTime, total, sample, historyUrl } = {}) {
  const measuredAt = stamp(rawTime);
  if (!Object.hasOwn(RANK_ACCOUNTS, account) || sample !== false || !measuredAt ||
      !Number.isSafeInteger(total) || total < 1 || !Array.isArray(values?.[0])) return null;
  const header = values[0];
  const columns = ['확인일시','키워드','현재순위','이전순위','대표콘텐츠URL'].map(key => header.indexOf(key));
  if (columns.slice(0,4).some(i => i < 0)) return null;
  const [ti, ki, ri, pi, ui] = columns;
  const records = new Map();
  for (const row of values.slice(1)) {
    if (!Array.isArray(row)) continue;
    const at = stamp(row[ti]), keyword = str(row[ki],140);
    if (!at || at > measuredAt || !keyword || String(row[ki]).trim().length > 140) continue;
    const key = keyword.normalize('NFC').replace(/\s+/g,' ').toLowerCase();
    const dates = records.get(key) || new Map();
    const item = { at, keyword, curr:rank(row[ri]), prev:rank(row[pi]), url:safePost(row[ui],account) };
    const old = dates.get(at);
    if (!old) dates.set(at,item);
    else if (old.curr !== item.curr || old.prev !== item.prev) dates.set(at,{...item, curr:null, prev:null});
    records.set(key,dates);
  }
  const groups = {new:[],pending:[],recovered:[]};
  let observed = 0, batchRows = 0;
  for (const dates of records.values()) {
    const latest = dates.get(measuredAt);
    if (!latest) continue;
    batchRows++;
    if (latest.curr === null) continue;
    observed++;
    let open = null;
    let previous = null;
    for (const row of [...dates.values()].sort((a,b)=>a.at.localeCompare(b.at))) {
      if (row.curr === null) { previous = null; continue; }
      // Explicit previous value must agree when adjacent confirmed history is included.
      const prev = row.prev !== null && (previous === null || previous === row.prev) ? row.prev : null;
      if (row.curr > 3 && prev !== null && prev <= 3) open = { at:row.at, from:prev };
      if (row.curr <= 3) {
        if (open && row.at === measuredAt) groups.recovered.push({keyword:row.keyword,rank:row.curr,from:open.from,exitAt:open.at,url:row.url});
        open = null;
      } else if (open && row.at === measuredAt) {
        groups[open.at === measuredAt ? 'new' : 'pending'].push({keyword:row.keyword,rank:row.curr,from:open.from,exitAt:open.at,url:row.url});
      }
      previous = row.curr;
    }
  }
  if (batchRows !== total || observed < 1) return null;
  const counts = {};
  for (const k of groupNames) {
    groups[k].sort((a,b)=>b.exitAt.localeCompare(a.exitAt) || a.rank-b.rank || a.keyword.localeCompare(b.keyword,'ko'));
    counts[k] = groups[k].length;
  }
  return {account, measuredAt,total,observed,counts,groups,historyUrl:safeSheet(historyUrl),source:'registered-rank-history-v1'};
}
export function normalizeTop3(payload) {
  if (!Array.isArray(payload)) return [];
  const snapshots = new Map();
  for (const s of payload) {
    const at = stamp(s?.measuredAt);
    if (s?.source !== 'registered-rank-history-v1' || !at || !Object.hasOwn(RANK_ACCOUNTS,s.account) ||
        !Number.isSafeInteger(s.observed) || s.observed < 1 || !Number.isSafeInteger(s.total) || s.total < s.observed) continue;
    const groups = {}, counts = {};
    let valid = true;
    const keys = new Set();
    for (const g of groupNames) {
      const list = s.groups?.[g], count = s.counts?.[g];
      if (!Array.isArray(list) || list.length > count || !Number.isSafeInteger(count) || count < 0) { valid=false; break; }
      counts[g] = count;
      groups[g] = [];
      for (const entry of list) {
        const keyword = str(entry?.keyword,140), position = rank(entry?.rank), from = rank(entry?.from), exitAt = stamp(entry?.exitAt);
        const key = keyword.normalize('NFC').replace(/\s+/g,' ').toLowerCase();
        if (!keyword || keys.has(key) || !from || from > 3 || !position || !exitAt ||
            (g === 'recovered' ? position > 3 : position <= 3) || (g === 'new' ? exitAt !== at : exitAt >= at)) { valid=false; break; }
        keys.add(key);
        const draftState=['원고 없음','작성 중','검수 대기','검수 완료'].includes(entry.draftState)?entry.draftState:null;
        const requestState=['미요청','접수','실행 중','회신'].includes(entry.requestState)?entry.requestState:null;
        const eventAt=stamp(entry.event?.at);
        const eventKind=['접수','실행 시작','회신','원고 확인','발행 확인'].includes(entry.event?.kind)?entry.event.kind:null;
        const event=eventAt && eventAt<=at && eventKind && entry.event?.confirmed===true ? {at:eventAt,kind:eventKind}:null;
        groups[g].push({keyword,rank:position,from,exitAt,url:safePost(entry?.url,s.account),
          recommendation:str(entry.recommendation,140)||null,previous:rank(entry.previousRank)??(g==='new'?from:null),
          item:entry.workId && entry.item?.workId===entry.workId ? entry.item:null,workId:entry.workId,revision:entry.revision,channel:entry.channel==='생건'?'생건':null,draftState,requestState,event});
      }
    }
    if (!valid || Object.values(counts).reduce((a,b)=>a+b,0) > s.observed) continue;
    if (snapshots.has(s.account)) { snapshots.set(s.account,null); continue; }
    snapshots.set(s.account,{source:'registered-rank-history-v1',account:s.account,measuredAt:at,total:s.total,observed:s.observed,groups,counts,historyUrl:safeSheet(s.historyUrl)});
  }
  return [...snapshots.values()].filter(Boolean);
}

/* 의도 그룹핑 — 원장 열 신설 없이 기존 값만으로 묶는다.
 * 1차: 같은 대표 콘텐츠 URL을 공유하는 키워드 (콘텐츠 1개에 키워드 여러 개).
 * 2차: 한 키워드가 다른 키워드를 포함하거나(최소 3자) 앞 4자 이상이 같은 경우.
 * 억지로 채우지 않는다: 관련이 없으면 단독 그룹으로 남는다. */
export function groupExitKeywords(rows){
  const list=(Array.isArray(rows)?rows:[]).filter(r=>r&&typeof r.keyword==='string'&&r.keyword);
  const parent=list.map((_,i)=>i);
  const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
  const union=(a,b)=>{const x=find(a),y=find(b);if(x!==y)parent[y]=x;};
  const norm=s=>s.normalize('NFC').replace(/\s+/g,'').toLowerCase();
  const keys=list.map(r=>norm(r.keyword));
  for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
    const a=list[i],b=list[j],ka=keys[i],kb=keys[j];
    if(a.url&&b.url&&a.url===b.url){union(i,j);continue;}
    const short=ka.length<=kb.length?ka:kb,long=ka.length<=kb.length?kb:ka;
    if(short.length>=3&&long.includes(short)){union(i,j);continue;}
    let p=0;while(p<Math.min(ka.length,kb.length)&&ka[p]===kb[p])p++;
    if(p>=4)union(i,j);
  }
  const byRoot=new Map();
  list.forEach((row,i)=>{const root=find(i);if(!byRoot.has(root))byRoot.set(root,[]);byRoot.get(root).push(row);});
  const byRank=(a,b)=>(a.rank??999)-(b.rank??999)||a.keyword.length-b.keyword.length||a.keyword.localeCompare(b.keyword,'ko');
  return [...byRoot.values()].map(members=>{
    const sorted=[...members].sort(byRank);
    return {representative:sorted[0],members:sorted,url:sorted.find(r=>r.url)?.url??null};
  }).sort((a,b)=>byRank(a.representative,b.representative));
}
