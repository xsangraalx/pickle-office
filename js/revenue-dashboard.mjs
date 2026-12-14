// Read-only revenue view. No private values, storage, or new network paths.
export const categories=['쇼핑커넥트','브랜드커넥트','공동구매','애드포스트','원고료','쿠팡파트너스+당근','금융소득','근로소득','판매소득','대행사 소득'];
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const sum=vs=>vs.length&&vs.every(v=>num(v)!==null)?vs.reduce((a,b)=>a+b,0):null;
export function selectRevenue(records,year,month=0){
 const rows=(Array.isArray(records)?records:[]).filter(r=>r&&r.status==='connected'&&Number(r.year??String(r.month).slice(0,4))===year);
 const unique=matches=>matches.length===1?matches[0]:null;
 const monthly=Array.from({length:12},(_,i)=>unique(rows.filter(r=>r.month===year+'-'+String(i+1).padStart(2,'0'))));
 const annualRows=rows.filter(r=>!r.month||r.month===String(year));
 const annual=unique(annualRows);
 const selected=month?monthly[month-1]:annual;
 const field=k=>selected?num(selected[k]):null;
 const by=selected?.byChannel;
 const earned=num(selected?.byIncomeType?.earned);
 const categoryValues=categories.map(name=>{const matches=Array.isArray(by)?by.filter(x=>x&&(x.name===name||x.label===name)):[];return matches.length===1?num(matches[0].amount):null});
 const completeYear=!month&&annualRows.length===0&&monthly.every(Boolean);
 const monthlyData=monthly.map(r=>num(r?.actualAmount));
 if(completeYear){
  const parts=monthly.map((_,i)=>selectRevenue(records,year,i+1));
  return {total:sum(monthlyData),goal:sum(parts.map(p=>p.goal)),earned:sum(parts.map(p=>p.earned)),categoryValues:categories.map((_,i)=>sum(parts.map(p=>p.categoryValues[i]))),monthly:monthlyData,connected:true};
 }
 return {total:field('actualAmount'),goal:field('monthlyGoal'),earned,categoryValues,monthly:monthlyData,connected:!!selected};
}
export const revenueYearKst=(now=Date.now())=>new Date(now+9*3600000).getUTCFullYear();
const money=v=>v===null?'미연동':v.toLocaleString('ko-KR')+'원';
export function mountRevenue(root,api){
 const win=root.ownerDocument?.defaultView??globalThis.window;
 let year=revenueYearKst(),month=0,busy=false,error='',snapshot=null,snapshotGeneration=null,epoch=0,disposed=false,live=null,liveOwner=null,liveHost=null,livePending=null;
 const loadSnapshot=async()=>{const reader=api.privateData?.reader;if(!reader?.read)return;const generation=reader.generation?.(),requestedEpoch=epoch;const out=await reader.read('/private/revenue');if(disposed||requestedEpoch!==epoch||generation!==reader.generation?.()||document.documentElement.dataset.villageAccess!=='allowed')return;if(out?.status==='ok'){snapshot=out.data??null;snapshotGeneration=generation;}else if(out?.status==='owner_required'||out?.status==='discarded'){snapshot=null;snapshotGeneration=null;}else if(out?.status==='error'){throw Error(out.code||'READ_FAILED');}};
 const loadLive=({force=false}={})=>{
  const host=win?.OfficeSheets,owner=host?.getPrincipal?.();
  if(!host?.hasRevenue?.()||!owner||!host.isAuthorized?.())return;
  if(livePending?.host===host&&livePending.owner===owner)return livePending.promise;
  const rev=epoch,same=()=>!disposed&&rev===epoch&&root.isConnected&&win?.OfficeSheets===host&&host.getPrincipal()===owner&&document.documentElement.dataset.villageAccess==='allowed';
  const job={host,owner};livePending=job;busy=true;render();
  job.promise=Promise.resolve().then(()=>host.readRevenue({force})).then(value=>{
   if(!same())return;
   live=value;liveOwner=owner;liveHost=host;
   error=value.stale?'원장 갱신 실패 · 마지막 정상 조회 표시':'';
  }).catch(e=>{
   if(!same())return;
   if(e?.code==='access_denied'||e?.code==='session_changed'||e?.code==='owner_required')live=null;
   error=e?.code==='access_denied'?'현재 계정으로 수익 원장을 읽을 수 없어요.':e?.code==='consent_required'?'구글시트 읽기 연결이 만료됐어요.':e?.code==='rate_limited'?'구글시트 조회가 몰렸어요. 잠시 뒤 다시 시도해 주세요.':'수익 원장을 갱신하지 못했어요.';
  }).finally(()=>{if(livePending===job){livePending=null;if(same()){busy=false;render();}}});
  return job.promise;
 };
 const el=(tag,txt)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;return n};
 const render=()=>{if(disposed)return;root.replaceChildren();if(document.documentElement.dataset.villageAccess!=='allowed'){snapshot=null;return;}if(snapshotGeneration!==api.privateData?.reader?.generation?.()){snapshot=null;}root.className='revenue-dashboard';const host=win?.OfficeSheets, direct=host?.hasRevenue?.()===true;
 if(live&&(liveHost!==host||liveOwner!==host?.getPrincipal?.()))live=null;
 const records=direct?live?.revenueRecords:(snapshot?.revenueRecords??api.ops()?.revenueRecords);
 const data=selectRevenue(records,year,month);
 const heading=el('h2','수익관리센터');root.append(heading);root.append(el('p',year+'년 '+(month?month+'월':'연간 합계')+' · '+(direct?(live?'Google Sheets 원장 · '+new Date(live.observedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):host?.isAuthorized?.()?'원장 직접 조회':'구글시트 읽기 연결 필요'):(data.connected?'기존 저장본 기준':'원장 연결 확인 필요'))));
 const bar=el('div');bar.className='rev-controls';
 const years=el('div'),periods=el('div');
 years.setAttribute('role','group');years.setAttribute('aria-label','연도 선택');
 periods.setAttribute('role','group');periods.setAttribute('aria-label','집계 기간');
 const button=(parent,label,action,active=null)=>{const b=el('button',label);b.type='button';if(active!==null)b.setAttribute('aria-pressed',String(active));b.onclick=action;parent.append(b);return b};
 for(const y of [...new Set([2026,2027,revenueYearKst(),...(Array.isArray(records)?records:[]).filter(Boolean).map(r=>Number(r.year??String(r.month).slice(0,4))).filter(Number.isFinite)])].sort((a,b)=>a-b))button(years,y+'년',()=>{year=y;month=0;render()},year===y);
 button(periods,'연간',()=>{month=0;render()},month===0);
 for(let m=1;m<=12;m++)button(periods,m+'월',()=>{month=m;render()},month===m);
 bar.append(years,periods);
 const connect=direct&&!host.isAuthorized?.();
 const refresh=button(bar,busy?'조회 중':direct?'원본 새로고침':'저장본 새로고침',async()=>{if(busy)return;if(direct){if(!connect)await loadLive({force:true});return;}
 const refreshEpoch=epoch;busy=true;render();try{await api.privateData.load();if(refreshEpoch!==epoch)return;await loadSnapshot();if(refreshEpoch===epoch)error=''}catch(e){if(refreshEpoch===epoch)error='갱신 실패: 기존 저장본을 표시합니다.'}finally{if(refreshEpoch===epoch){busy=false;render()}}});refresh.disabled=busy||connect;root.append(bar);if(error)root.append(el('p',error));
 const grid=el('div');grid.className='rev-cards';const card=(name,value)=>{const c=el('section');c.append(el('span',name),el('strong',value));grid.append(c)};
 card('전체 수입',money(data.total));card('근로 외 수입',money(data.total!==null&&data.earned!==null?data.total-data.earned:null));card(month?'월 목표 금액':'연간 목표 금액',money(data.goal));card('목표 달성률',data.total!==null&&data.goal>0?(data.total/data.goal*100).toFixed(1)+'%':'미연동');
 categories.forEach((name,i)=>card(name,money(data.categoryValues[i])));root.append(grid);
 if(direct&&live?.feeState==='ready')root.append(el('p','원고료: 제품·방문 탭의 입금일이 확인된 원고료와 해당되는 기자단 금액을 합산합니다. 전체 수입은 수익 원장의 실적입니다.'));
 if(direct&&live?.feeState==='stale')root.append(el('p','원고료 원장 갱신 실패 · 마지막 정상 조회 표시'));
 if(direct&&live?.feeState==='source_unavailable')root.append(el('p','원고료 원장을 확인할 수 없어 금액을 표시하지 않습니다.'));
 root.append(el('h3','월별 수입 추이'));const chart=el('div');chart.className='rev-chart';const max=Math.max(1,...data.monthly.filter(v=>v!==null).map(Math.abs));data.monthly.forEach((v,i)=>{const c=el('div');const b=el('i');b.setAttribute('aria-hidden','true');
 if(v===null)b.className='rev-bar-missing';else if(v===0)b.className='rev-bar-zero';else{b.style.height=(Math.abs(v)/max*54)+'px';if(v<0)b.style.background='#B74E48';}c.append(el('small',money(v)),b,el('span',(i+1)+'월'));chart.append(c)});root.append(chart);
 root.append(el('p','금융소득은 원장에 반영된 실현수익만 집계합니다. 평가손익·시뮬레이션은 합산하지 않습니다. 연간 원장이 없으면 12개월 전체 자료가 확인된 경우에만 합산합니다. 누락된 값은 미연동으로 표시합니다.'));
 const a=el('a','주식연구소 바로가기');a.href='village.html?stocklab=1';root.append(a);
 };
 const clear=()=>{epoch++;snapshot=null;snapshotGeneration=null;live=null;liveOwner=null;liveHost=null;livePending=null;error='';busy=false;root.replaceChildren();};
 const ready=()=>{if(disposed||!root.isConnected)return;render();void loadLive();};
 document.addEventListener('pickle:auth-cleared',clear);
 win?.addEventListener('pickle:auth-cleared',clear);
 win?.addEventListener('pickle:sheets-ready',ready);
 win?.addEventListener('pickle:sheets-authorized',ready);
 render.destroy=()=>{disposed=true;document.removeEventListener('pickle:auth-cleared',clear);win?.removeEventListener('pickle:auth-cleared',clear);win?.removeEventListener('pickle:sheets-ready',ready);win?.removeEventListener('pickle:sheets-authorized',ready);clear();};
 const initialEpoch=epoch;ready();if(!win?.OfficeSheets?.hasRevenue?.())loadSnapshot().then(()=>{if(!disposed&&initialEpoch===epoch&&root.isConnected&&document.documentElement.dataset.villageAccess==='allowed')render()}).catch(()=>{});
 return render;
}
