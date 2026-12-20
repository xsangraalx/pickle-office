import {channelView} from '../studio/source.mjs';
import {CHANNEL_ACCOUNTS,buildStudioRaw,visitorDays} from '../studio/page-source.mjs';
import {canonicalBlogId,visitorAverage} from './visitor-average.mjs';
const DAY=86400000,KST=9*3600000;
const iso=t=>new Date(t).toISOString().slice(0,10);
const date=t=>{
  if(typeof t!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(t))return NaN;
  const n=Date.parse(t+'T00:00:00Z');return Number.isFinite(n)&&iso(n)===t?n:NaN;
};
const safeNumber=x=>Number.isSafeInteger(x)&&x>=0;
const lastFinished=now=>Math.floor((now+KST)/DAY)*DAY-DAY;
const num=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
const normalize=x=>String(x??'').normalize('NFKC').trim().toLowerCase();
const selection=[['nb-living','ne-influ-living','솔직한꼬미','리빙'],['nb-beauty','ne-influ-beauty','매력녀곰뎅','뷰티']];
const platformOrder=['네이버 블로그','네이버 인플루언서','네이버 클립','네이버 크리에이터샵','인스타그램','유튜브','스레드','틱톡'];
const symbols={'네이버 블로그':'N','네이버 클립':'▶','인스타그램':'◎','유튜브':'▷','스레드':'＠','틱톡':'♪','네이버 인플루언서':'N','네이버 크리에이터샵':'샵',티스토리:'T',페이스북:'f'};
const confirmedUrls={
 'ne-clip-gomdeng':'https://clip.naver.com/@2737haha',
 'yt-revkt':'https://www.youtube.com/@RevKT',
 'th-leeboot':'https://www.threads.com/@leeboot_417',
 'th-beauty':'https://www.threads.com/@xsangraalx',
 'ig-leedduggul':'https://www.instagram.com/leedduggul',
 'ig-leeboot':'https://www.instagram.com/leeboot_417',
};
const methods=['쇼핑커넥트','브랜드커넥트','애드포스트','공동구매','광고 및 원고료','쿠팡파트너스'];
const states=new Set(['활용 중','준비 중','미활용','해당 없음','미확인']);
export function verifiedUrl(value){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
function identifier(row){
  const u=verifiedUrl(row.url);
  if(u){const p=new URL(u),name=p.pathname.split('/').filter(Boolean)[0];if(name&&name!=='channel'&&name!=='user')return name;
    if(name==='channel'||name==='user')return p.pathname.split('/').filter(Boolean)[1]??null;
    if(p.hostname.endsWith('.tistory.com'))return p.hostname.split('.')[0];}
  return null;
}
export function directory(groups,{creatorshopEntryUrl=null}={}){
  const found=new Set(), by=new Map();
  for(const g of groups??[])for(const row of Array.isArray(g?.channels)?g.channels:[]){
    const id=normalize(row?.id), platform=String(row?.platform??g?.label??'').trim();
    if(!id||!row?.name||!platform||row.sample===true||found.has(id))continue;
    found.add(id);
    if(!by.has(platform))by.set(platform,[]);
    const filled=verifiedUrl(row.url)?row:{...row,url:confirmedUrls[id]??row.url};
    by.get(platform).push({...filled,accountId:identifier(filled)});
  }
  // 크리에이터샵은 계정별 주소가 없고 로그인하면 열리는 단일 링크다.
  // 원장에 행이 없어도 네이버 클립 바로 아래에 한 행만 고정 표시하고,
  // 진입 주소가 버드로 확인되기 전에는 링크를 만들지 않는다.
  const shop=by.get('네이버 크리에이터샵');
  if(shop?.length){
    const first=shop[0];
    by.set('네이버 크리에이터샵',[{...first,
      url:verifiedUrl(first.url)??verifiedUrl(creatorshopEntryUrl),
      accountId:first.accountId??'로그인 후 열리는 단일 링크'}]);
  }else if(by.has('네이버 클립')||by.has('네이버 블로그')){
    by.set('네이버 크리에이터샵',[{id:'ne-creatorshop',name:'네이버 크리에이터샵',
      platform:'네이버 크리에이터샵',url:verifiedUrl(creatorshopEntryUrl),
      accountId:'로그인 후 열리는 단일 링크'}]);
  }
  const order=name=>platformOrder.includes(name)?platformOrder.indexOf(name):platformOrder.length;
  return [...by].sort(([a],[b])=>order(a)-order(b));
}
export function fixedWeekVisitors(channel,week) {
  const at=date(week?.start), raw=channel?.visitors_7d;
  if(!Number.isFinite(at)||raw==null||typeof raw!=='object')return [];
  const slots=Array.isArray(raw)?raw:Object.fromEntries(Object.entries(raw).filter(([i])=>/^[0-6]$/.test(i)));
  if(Array.isArray(slots)&&(slots.length>7||slots.length<5))return [];
  const window=/^(\d{1,2})[.\/-](\d{1,2})\s*[~～–]\s*(\d{1,2})[.\/-](\d{1,2})$/.exec(String(channel.visitor_window??''));
  if(!window)return [];
  const rows=Array.from({length:7},(_,i)=>slots[i]).flatMap((value,i)=>safeNumber(value)?[{date:iso(at+i*DAY),visitors:value}]:[]);
  const match=(d,m,n)=>Number(d.slice(5,7))===+m&&Number(d.slice(8))===+n;
  if(!rows.length||!match(rows[0].date,window[1],window[2])||!match(rows.at(-1).date,window[3],window[4]))return [];
  return rows;
}
export function visitorStats(row,sns,now=Date.now()){
  const id=canonicalBlogId(normalize(row?.id)), cutoff=lastFinished(now), found=new Map();
  if(!id)return {points:[],average:null,delta:null,through:null,delayed:false};
  const related=[row,...(Array.isArray(sns?.channels)?sns.channels:[]).filter(x=>canonicalBlogId(normalize(x?.id))===id)];
  let stale=false,observedAt=null;const provisional=new Set();
  function add(key,v){
    const t=date(key);if(!safeNumber(v)||!Number.isFinite(t)||t>cutoff)return;
    if(!found.has(t))found.set(t,v);else if(found.get(t)!==v)found.set(t,null);
  }
  for(const c of related){
    if(c?.sample===true)continue;
    if(c.stale_visitors===true||/직전값/.test(String(c.note??''))||c.metrics?.some?.(m=>/방문자/.test(m?.k??'')&&/직전값/.test(m?.sub??'')))stale=true;
    for(const [day,value] of Object.entries(c.visitor_daily??{}))add(day,value);
    const points=visitorDays({channels:[{...c,id}]},now)[CHANNEL_ACCOUNTS[id]]??fixedWeekVisitors(c,sns?.week);
    const observation=c.visitor_observed_at??c.visitor_as_of??sns?.channel_board?.as_of?.feed;
    for(const point of points){
      add(point.date,point.visitors);
      if(c.visitor_through_today===true&&typeof observation==='string'&&observation.slice(0,10)===point.date)provisional.add(point.date);
    }
    const stamp=c.visitor_observed_at??c.visitor_as_of;
    if(typeof stamp==='string'&&(!observedAt||stamp>observedAt))observedAt=stamp;
  }
  const range=end=>Array.from({length:5},(_,i)=>found.get(end-i*DAY));
  const complete=a=>a.every(safeNumber)?a.reduce((x,y)=>x+y,0)/5:null;
  const latest=complete(range(cutoff)), prior=complete(range(cutoff-5*DAY));
  const last=visitorAverage(row,sns,{now});
  const latestFull=[...found.keys()].sort((a,b)=>b-a).find(key=>complete(range(key))!==null);
  const fallbackFixed=latestFull!=null?complete(range(latestFull)):null;
  const useFixed=fallbackFixed!==null&&(!last.through||iso(latestFull)>=last.through);
  return {points:[...found].filter(([,v])=>v!==null).sort(([a],[b])=>a-b).map(([d,value])=>({date:iso(d),value})),
    average:latest??(useFixed?fallbackFixed:last.average),through:latest===null?(useFixed?iso(latestFull):last.through):iso(cutoff),
    delta:latest!==null&&!range(cutoff).some((_,i)=>provisional.has(iso(cutoff-i*DAY)))&&prior>0?(latest-prior)/prior*100:null,delayed:stale||(latest===null&&(useFixed?latestFull!==cutoff:last.delayed)),partial:latest!==null&&range(cutoff).some((_,i)=>provisional.has(iso(cutoff-i*DAY))),observedAt};
}
const humanTime=stamp=>typeof stamp==='string'?stamp.slice(0,16).replace('T',' '):'';
export function indexData(channel,now){
  const idx=channel?.index??{};
  const valid=x=>Number.isFinite(x)&&x>=0&&x<=100;
  const stamp=idx.as_of;
  const known=new Map();
  for(const x of [...(Array.isArray(channel?.index_history)?channel.index_history:[]),idx]){
    const ts=typeof x?.as_of==='string'&&/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(x.as_of)?Date.parse(x.as_of):NaN;
    const key=typeof x?.date==='string'?x.date:Number.isFinite(ts)?iso(ts+KST):typeof x?.as_of==='string'?x.as_of.slice(0,10):null;
    if(!Number.isFinite(date(key))||date(key)>lastFinished(now)+DAY||(!valid(x.score)&&!x.label))continue;
    const record={date:key,value:valid(x.score)?x.score:null,label:typeof x.label==='string'?x.label:null};
    if(!known.has(key))known.set(key,record);
    else if(x===idx)known.set(key,record);
    else if(JSON.stringify(known.get(key))!==JSON.stringify(record))known.set(key,null);
  }
  return {score:valid(idx.score)?idx.score:null,label:typeof idx.label==='string'?idx.label:null,stamp,
    points:[...known.values()].filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date))};
}
function filtered(points,days,now){
  const from=lastFinished(now)+DAY-Number(days)*DAY;
  return days==='all'?points:points.filter(x=>date(x.date)>=from);
}
export function postingView(sns,kind,publicationEvidence,now=Date.now()){
  const v=channelView({...buildStudioRaw({sns,now}),publicationEvidence},kind,now);
  const nums=v.days.map(d=>d.published);
  const observed=nums.filter(n=>n!==null);
  return {days:v.days,total:observed.length===5?observed.reduce((a,b)=>a+b,0):null,delayed:v.metricDelayed};
}
export function createCenter(root){
  const doc=root.ownerDocument;
  const node=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
  const link=(label,url)=>{const href=verifiedUrl(url);const a=node(href?'a':'span',label,'scn-link');
    if(href){a.href=href;a.target='_blank';a.rel='noopener noreferrer';}else a.setAttribute('aria-disabled','true');return a;};
  const svgNode=(tag,attrs)=>{const e=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
  function appendChart(box,title,series,days,now){
    const block=node('figure',null,'scn-chart'), selected=filtered(series.filter(x=>x.value!==null),days,now);
    block.append(node('figcaption',title));box.append(block);
    if(!selected.length){block.append(node('p','수집된 날짜별 데이터 없음'));return;}
    if(selected.length===1){block.append(node('p',selected[0].date+' · '+num.format(selected[0].value)+' (확인된 1일)'));return;}
    const begin=date(selected[0].date),end=date(selected.at(-1).date);
    const high=Math.max(...selected.map(r=>r.value)),low=Math.min(...selected.map(r=>r.value));
    const svg=svgNode('svg',{viewBox:'0 0 360 88',role:'img','aria-label':title+' '+selected.length+'일 측정값'});
    let prev=null;
    for(const point of selected){
      const t=date(point.date), x=10+340*(t-begin)/Math.max(DAY,end-begin),y=78-68*(point.value-low)/Math.max(1,high-low);
      if(prev&&t-prev.t===DAY)svg.append(svgNode('line',{x1:prev.x,y1:prev.y,x2:x,y2:y,stroke:'currentColor','stroke-width':2}));
      const c=svgNode('circle',{cx:x,cy:y,r:3,fill:'currentColor'});
      const tip=svgNode('title',{});tip.textContent=point.date+' · '+num.format(point.value);c.append(tip);svg.append(c);prev={x,y,t};
    }
    const list=node('details',null,'scn-chart-data');list.append(node('summary','날짜별 측정값 '+selected.length+'일'));
    const items=node('ul');for(const p of selected)items.append(node('li',p.date+' · '+num.format(p.value)));list.append(items);
    block.append(svg,node('p',selected[0].date+' ~ '+selected.at(-1).date+' · 실측 '+selected.length+'일'),list);
  }
  const core=node('div',null,'scn-core'), assets=node('div',null,'scn-platforms');
  const heading=node('section',null,'scn-region'), section=node('section',null,'scn-region');
  heading.append(node('h3','핵심 운영 채널'),core);section.append(node('h3','전체 SNS 자산'),assets);
  const source=node('p',null,'scn-source');source.setAttribute('role','status');
  root.replaceChildren(source,heading,section);
  const detailsOpen=new Set(), windows=new Map();
  let platformsOpen=null,current=null;
  function updateDetails(key,target,visitor,idx,blog,now){
    const days=windows.get(key)??'7';target.replaceChildren();
    const options=node('div',null,'scn-period');options.setAttribute('aria-label','조회 기간');
    for(const [value,label] of [['7','7일'],['30','30일'],['90','90일'],['all','전체']]){
      const b=node('button',label);b.type='button';b.dataset.period=value;b.setAttribute('aria-pressed',String(days===value));
      b.onclick=()=>{windows.set(key,value);updateDetails(key,target,visitor,idx,blog,now);target.querySelector('[data-period="'+value+'"]').focus();};
      options.append(b);
    }
    target.append(options);
    appendChart(target,'일 방문자 수',visitor.points,days,now);
    appendChart(target,'블로그 지수 점수',idx.points,days,now);
    const grades=filtered(idx.points.filter(x=>x.label),days,now);
    const gradeBlock=node('section',null,'scn-detail-block');gradeBlock.append(node('h4','지수 등급 이력'));
    if(!grades.length)gradeBlock.append(node('p',idx.label&&!idx.points.some(x=>x.label)?'현재 등급 · '+idx.label+' (측정일 미확인)':'선택 기간에 확인된 등급 이력 없음'));
    else{const ul=node('ul');let prior=null;for(const o of grades){if(o.label!==prior)ul.append(node('li',o.date+' · '+o.label));prior=o.label;}gradeBlock.append(ul);}
    const money=node('section',null,'scn-detail-block');money.append(node('h4','수익화 수단 및 활용 상태'));
    const supplied=blog?.monetization&&typeof blog.monetization==='object'&&!Array.isArray(blog.monetization)?blog.monetization:{};
    const r=node('dl',null,'scn-money');
    for(const method of [...new Set([...methods,...Object.keys(supplied).filter(k=>k.length<=40&&states.has(supplied[k]))])]){
      r.append(node('dt',method),node('dd',states.has(supplied[method])?supplied[method]:'미확인'));
    }
    money.append(r);target.append(gradeBlock,money);
  }
  function appendPosts(card,view){
    const section=node('section',null,'scn-posts'),title=node('header');
    const total=view.total===null?'합계 미확인':'총 '+num.format(view.total)+'건';
    title.append(node('b','최근 5일 발행'),node('b',total,'scn-post-total'));section.append(title);
    const bins=node('div',null,'scn-post-bars');
    const high=Math.max(1,...view.days.map(d=>d.published??0));
    for(const d of view.days){
      const bin=node('div',null,'scn-post-day'),track=node('div',null,'scn-post-track');
      const label=d.published===null?'미수집':String(d.published)+'건';
      if(d.published!==null){const bar=node('span',null,'scn-post-fill');bar.style.height=(d.published===0?2:Math.round(24*d.published/high))+'px';track.append(bar);}
      else track.classList.add('scn-post-missing');
      bin.title=d.date+' · '+label;
      bin.append(node('b',d.published===null?'–':String(d.published)),track,node('small',d.date.slice(5).replace('-','/')));
      bin.setAttribute('aria-label',d.date+' '+label);bins.append(bin);
    }
    section.append(bins);
    if(view.days.some(d=>d.published===null))section.append(node('small','– 미수집 · 0 확인된 발행 없음','scn-post-status'));
    if(view.delayed)section.append(node('small','최근 정상 조회 기준','scn-post-status'));
    card.append(section);
  }

  // 인플 지표는 핵심 채널 카드 필수 영역이다(대표님 결정 2026-12-17).
  // 등급·팬·인플 순위는 네이버 지표 원장(버드 데이터), 키챌 수치는 원장
  // 확정값 → 순위이력 TOP3 스냅샷 → 키챌 키워드 기록 순으로 쓴다.
  // 없는 값은 0이 아니라 미연동으로 표시하고, 커넥트 수익 금액은 읽지도 않는다.
  function appendInfluencer(card,kind,naver,ranking){
    const section=node('section',null,'scn-influ');
    const head=node('header');
    head.append(node('b','인플루언서 지표'));
    const asOf=naver?.asOf??ranking?.measuredAt?.slice(0,10)??naver?.keySnapshot?.asOf??null;
    head.append(node('small',asOf?'기준일 '+asOf:'미연동','scn-influ-asof'));
    section.append(head);
    const counts=ranking?.counts??{};
    const exitTotal=naver?.top3Exit??(ranking?(counts.new??0)+(counts.pending??0):null);
    const participating=naver?.keychallengeParticipating??ranking?.total??naver?.keySnapshot?.participating??null;
    const keep=naver?.top3Keep??naver?.keySnapshot?.top3Keep??null;
    const rep=naver?.representative??naver?.keySnapshot?.best??null;
    const clip=naver?.clip??null;
    const val=(v,format)=>v===null||v===undefined?'미연동':format(v);
    const rows=[
      ['인플 순위',val(naver?.topicRank,t=>num.format(t.rank)+'위 / '+num.format(t.total)+'명')],
      ['등급',val(naver?.grade,g=>g)],
      ['팬 수',val(naver?.fans,f=>num.format(f)+'명')],
      ['키챌 참여 키워드',val(participating,n=>num.format(n)+'개')],
      ['TOP3 유지',val(keep,n=>num.format(n)+'개')],
      ['TOP3 이탈',val(exitTotal,n=>num.format(n)+'개'+(ranking&&counts.new?' · 신규 '+num.format(counts.new):''))],
      ['대표 키워드',val(rep,r=>r.keyword+(r.rank?' · '+num.format(r.rank)+'위':''))],
      ['클립 조회수',val(clip?.views,n=>num.format(n)+'회'+(clip?.asOf?' · '+clip.asOf:''))],
    ];
    const dl=node('dl',null,'scn-influ-grid');
    for(const [label,value] of rows){
      const item=node('div');
      const dd=node('dd');
      if(label==='TOP3 이탈'&&exitTotal!==null){
        const a=node('a',value,'scn-influ-link');
        a.href='village.html?building=automation';
        a.title='자동화 스튜디오 TOP3 이탈 목록으로 이동';
        dd.append(a);
      }else dd.textContent=value;
      if(value==='미연동')dd.classList.add('scn-influ-na');
      item.append(node('dt',label),dd);dl.append(item);
    }
    section.append(dl);
    if(!naver&&!ranking)section.append(node('small','네이버 지표 원장·순위이력 미연동 · 버드 데이터 대기','scn-influ-note'));
    card.append(section);
  }
  function draw({snapshot,sns,status,hasRoster,publicationEvidence,naverMetrics=null,rankingByKind=null,now=Date.now()}){
    const platforms=directory(snapshot?.groups,{creatorshopEntryUrl:naverMetrics?.creatorshopEntryUrl??null});
    source.textContent=status||(!hasRoster?'구글시트 읽기 연결 후 등록 계정과 실제 링크를 확인할 수 있어요.':'');
    source.hidden=!source.textContent;
    const byId=new Map(platforms.flatMap(([,rows])=>rows.map(r=>[normalize(r.id),r])));
    const priorFocus=doc.activeElement;
    const focusKey=root.contains(priorFocus)?priorFocus.getAttribute('data-scn-focus'):null;
    core.replaceChildren();assets.replaceChildren();
    if(!platforms.length){core.append(node('p','확인된 채널 정보 없음'));assets.append(node('p','등록 계정을 불러오지 못했어요.'));return;}
    for (const [id,infId,name,kind] of selection){
      const blog=byId.get(id),influencer=byId.get(infId);
      if(!blog&&!influencer)continue;
      const metrics=(sns?.channels??[]).find(x=>x?.sample!==true&&canonicalBlogId(normalize(x?.id))===canonicalBlogId(id));
      const visitor=visitorStats(blog??{id},sns,now);
      const idx=indexData({...metrics,...blog,index:blog?.index??metrics?.index,index_history:[...(metrics?.index_history??[]),...(blog?.index_history??[])]},now);
      const card=node('article',null,'scn-card '+(kind==='리빙'?'scn-sage':'scn-peach'));
      const title=node('div',null,'scn-profile'), avatarUrl=verifiedUrl(blog?.avatar);
      const avatar=node(avatarUrl?'img':'span',avatarUrl?null:name.slice(0,1),'scn-avatar');
      if(avatarUrl){avatar.src=avatarUrl;avatar.alt='';avatar.loading='lazy';avatar.referrerPolicy='no-referrer';avatar.addEventListener('error',()=>avatar.replaceWith(node('span',name.slice(0,1),'scn-avatar')),{once:true});}
      const names=node('div');names.append(node('h4',name),node('p',kind+(blog?.accountId?' · '+blog.accountId:'')));title.append(avatar,names);card.append(title);
      const stats=node('dl',null,'scn-stats');
      const rows=[['최근 5일 평균 방문자',visitor.average!==null?num.format(visitor.average)+'명':'미수집',
        visitor.through?(visitor.delayed?'수집 지연 · ':visitor.partial?'마지막 날 잠정 · ':'')+'~ '+visitor.through+(humanTime(visitor.observedAt??sns?.channel_board?.as_of?.feed)?' · '+humanTime(visitor.observedAt??sns?.channel_board?.as_of?.feed):''):(visitor.points.length?'최근 관측 '+visitor.points.at(-1).date+' · 5일치 미확인':'5일치 미확인')],
        ['직전 5일 대비',visitor.delta!==null?(visitor.delta>0?'+':'')+num.format(visitor.delta)+'%':'미확인',''],
        ['블로그 지수',[idx.label,idx.score!==null?num.format(idx.score)+'점':null].filter(Boolean).join(' · ')||'미수집',humanTime(idx.stamp)]];
      for(const [label,val,note] of rows){const item=node('div');const dd=node('dd',val);if(note)dd.append(node('small',note));item.append(node('dt',label),dd);stats.append(item);}
      card.append(stats);
      appendInfluencer(card,kind,naverMetrics?.byKind?.[kind]??null,rankingByKind?.[kind]??null);
      appendPosts(card,postingView(sns,kind,publicationEvidence,now));
      const shortcuts=node('div',null,'scn-actions');shortcuts.append(link('블로그 ↗',blog?.url),link('인플루언서 ↗',influencer?.url));card.append(shortcuts);
      const d=node('details',null,'scn-details');d.open=detailsOpen.has(id);
      const summary=node('summary','채널 상세 보기');summary.setAttribute('data-scn-focus',id);
      const target=node('div');d.append(summary,target);
      if(d.open)updateDetails(id,target,visitor,idx,blog,now);
      d.addEventListener('toggle',()=>{if(!d.isConnected)return;if(d.open){detailsOpen.add(id);updateDetails(id,target,visitor,idx,blog,now);}
        else{detailsOpen.delete(id);target.replaceChildren();}});
      card.append(d);core.append(card);
    }
    for(const [platform,rows] of platforms){
      const d=node('details',null,'scn-platform');d.setAttribute('name','sns-platform-one');
      d.open=platformsOpen===platform;
      const h=node('summary');h.setAttribute('data-scn-focus',platform);
      const symbol=node('span',symbols[platform]??'•','scn-icon');symbol.setAttribute('aria-hidden','true');
      h.append(symbol,node('b',platform),node('small',rows.length+'개'));d.append(h);
      const list=node('ul');
      for(const row of rows){
        const item=node('li');const href=verifiedUrl(row.url);
        const a=link(row.name+(href?' ↗':''),href);
        const meta=node('small',row.accountId??'원장 ID: '+row.id);
        item.append(a,meta);if(!href)item.append(node('small','바로가기 미확인','scn-no-url'));list.append(item);
      }
      d.append(list);
      d.addEventListener('toggle',()=>{if(!d.isConnected)return;if(d.open){platformsOpen=platform;
        for(const other of assets.querySelectorAll('details[open]'))if(other!==d)other.open=false;
      }else if(platformsOpen===platform)platformsOpen=null;});
      assets.append(d);
    }
    if(focusKey)[...root.querySelectorAll('[data-scn-focus]')].find(e=>e.getAttribute('data-scn-focus')===focusKey)?.focus({preventScroll:true});
  }
  return {render(payload){current=payload;draw(current);},
    clear(){current=null;platformsOpen=null;detailsOpen.clear();windows.clear();core.replaceChildren();assets.replaceChildren();source.hidden=true;}};
}
