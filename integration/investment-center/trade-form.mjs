import {calculateTrade,replayLedger} from './trade-ledger.mjs';
// Host must supply authenticated owner-only persistence and verified policies.
export function mountTradeForm(root,{load,save,policies,defaults,onChange}){
 if(typeof load!=='function'||typeof save!=='function')throw new Error('Private storage adapter required');
 const form=document.createElement('form');
 form.innerHTML='<label>거래일 <input name="date" type="date" required></label><label>종목코드 <input name="symbol" required></label><label>구분 <select name="side"><option value="buy">매수</option><option value="sell">매도</option></select></label><label>수량 <input name="quantity" type="number" min="1" step="1" required></label><label>체결단가 <input name="price" type="number" min="1" step="1" required></label><label>메모 <input name="memo"></label><output aria-live="polite"></output><button type="submit">거래 저장</button>';
 root.append(form);
 const f=form.elements,out=form.querySelector('output'),button=form.querySelector('button');
 const now=new Date();f.date.value=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
 const read=()=>({...defaults,date:f.date.value,symbol:f.symbol.value.trim(),side:f.side.value,quantity:Number(f.quantity.value),price:Number(f.price.value),memo:f.memo.value});
 const preview=()=>{try{const r=calculateTrade(read(),policies);out.textContent='거래금액 '+r.gross.toLocaleString()+' / 예상 수수료 '+r.fee.toLocaleString()+' / 예상 세금 '+r.tax.toLocaleString()}catch(e){out.textContent=e.message}};
 form.addEventListener('input',preview);
 form.addEventListener('submit',async e=>{e.preventDefault();if(button.disabled)return;button.disabled=true;try{const t={...read(),id:crypto.randomUUID(),sequence:Date.now()};const snapshot=await load();const next=[...snapshot.trades,t];const result=replayLedger(next,policies);await save(next,snapshot.version);out.textContent='저장 완료';onChange?.(result)}catch(e){out.textContent='저장 실패: '+e.message}finally{button.disabled=false}});
 return ()=>form.remove();
}
