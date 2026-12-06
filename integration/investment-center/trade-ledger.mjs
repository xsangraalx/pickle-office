// Pure ledger engine. No storage, network, or personal data.
const integer=(v,name)=>{if(!Number.isSafeInteger(v)||v<0)throw new Error(name);return v};
export function calculateTrade(t, policies){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||!['buy','sell'].includes(t.side)||!t.symbol)throw new Error('Invalid trade');
 const qty=integer(t.quantity,'quantity'), price=integer(t.price,'price');
 if(!qty||!price)throw new Error('Positive quantity and price required');
 const gross=integer(qty*price,'gross');
 const p=policies.filter(p=>p.market===t.market&&p.product===t.product&&p.broker===t.broker&&p.from<=t.date&&(!p.to||t.date<=p.to));
 if(p.length!==1)throw new Error('Missing or overlapping verified rate policy');
 const rate=p[0]; const calc=(bps)=>{if(!Number.isFinite(bps)||bps<0||bps>10000)throw new Error('Invalid rate');return Math.floor(gross*bps/10000)};
 const fee=integer(t.feeOverride??calc(t.side==='buy'?rate.buyFeeBps:rate.sellFeeBps),'fee');
 const tax=integer(t.taxOverride??(t.side==='sell'?calc(rate.sellTaxBps):0),'tax');
 return {...t,gross,fee,tax,net:t.side==='buy'?gross+fee+tax:gross-fee-tax,policyId:rate.id};
}
export function replayLedger(trades,policies){
 const positions=new Map(), rows=[], ids=new Set();
 for(const t of [...trades].sort((a,b)=>a.date.localeCompare(b.date)||(a.sequence??0)-(b.sequence??0))){
 if(!t.id||ids.has(t.id))throw new Error('Duplicate or missing ID');ids.add(t.id);
 const r=calculateTrade(t,policies),key=JSON.stringify([t.market,t.product,t.symbol,t.broker,t.currency??'KRW']);
 const p=positions.get(key)??{quantity:0,cost:0};let realized=0;
 if(t.side==='buy'){p.quantity+=t.quantity;p.cost+=r.net}
 else{if(t.quantity>p.quantity)throw new Error('Insufficient holdings');const cost=t.quantity===p.quantity?p.cost:Math.round(p.cost*t.quantity/p.quantity);realized=r.net-cost;p.quantity-=t.quantity;p.cost-=cost}
 positions.set(key,p);rows.push({...r,realized,remainingQuantity:p.quantity,averageCost:p.quantity?p.cost/p.quantity:0});
 }
 return {rows,positions:[...positions].map(([key,p])=>({key,...p,averageCost:p.quantity?p.cost/p.quantity:0}))};
}
