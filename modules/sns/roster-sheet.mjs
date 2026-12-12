import {ASSET_TIERS,uniqueChannels} from './asset-rows.mjs';
const idOf=x=>String(x?.id??'').normalize('NFKC').trim().toLowerCase();

export const snsRosterRanges = Object.freeze(["'블로그 계정'!A1:F200", "'숏폼 계정'!A1:F200"]);
const baseHeader = ['채널 ID','채널명','플랫폼','운영 분류','채널 유형'];
const text = (v) => typeof v === 'string' ? v.normalize('NFKC').trim() : '';
const safeLink = (v) => {
  try { const u = new URL(text(v)); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; }
  catch { return null; }
};

// Project directory fields only. Preserve channel IDs across platforms and never
// infer operating tiers, visitor counts, ranking metrics, or URL handles.
export function projectSnsRoster(response) {
  const blocks = response?.valueRanges;
  if (!Array.isArray(blocks) || blocks.length !== 2) throw Error('sns_roster_ranges_missing');
  const seen = new Set();
  const groups = blocks.map((item, i) => {
    const kind = i===0 ? 'blog' : 'shortform';
    const rows = item?.values;
    const expected = [...baseHeader, i===0 ? '채널 URL' : '확인된 채널 URL'];
    if (!Array.isArray(rows) || !expected.every((x,j)=>text(rows[0]?.[j])===x)) throw Error('sns_roster_header_mismatch');
    const channels = [];
    for (const row of rows.slice(1)) {
      if (!Array.isArray(row) || !row.some(v=>text(v))) continue;
      const [id,name,platform,tier,type] = row.slice(0,5).map(text);
      if (!id || !name || !platform) throw Error('sns_roster_row_incomplete');
      const key = id.toLowerCase();
      if (seen.has(key)) throw Error('sns_roster_id_duplicate');
      seen.add(key);
      const url=safeLink(row[5]);
      channels.push({id,name,platform,kind:kind==='blog'&&type!=='연계 채널'?'blog':type==='연계 채널'?'linked':kind,
        operating_tier:ASSET_TIERS.includes(tier)||tier==='미분류'?tier:null, handle:url??'', url, metrics:[]});
    }
    return {id:kind,channels};
  });
  return {groups, observedAt: response.observedAt ?? null, stale:response.stale===true};
}

export function combineSnsRoster(roster, snapshot) {
  if (!roster?.groups) return snapshot;
  const metricsById=new Map();
  for(const channel of uniqueChannels(snapshot?.groups)) {
    const id=idOf(channel);
    if(id)metricsById.set(id, metricsById.has(id)?null:channel);
  }
  return {...snapshot,groups:roster.groups.map(g=>({...g,channels:g.channels.map(channel=>{
    const found=metricsById.get(idOf(channel));
    return {...found,...channel,handle:found?.handle??'',metrics:found?.metrics??[]};
  })}))};
}
