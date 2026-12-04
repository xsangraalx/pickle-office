import {replayLedger} from './trade-ledger.mjs';
export function createLedgerService({store,policies}){
 async function mutate(fn){const s=await store.load();const next=fn(s.trades);const result=replayLedger(next,policies);await store.save(next,s.version);return result}
 return {async list(){return replayLedger((await store.load()).trades,policies)},add(t){return mutate(rows=>[...rows,t])},edit(id,patch){return mutate(rows=>{if(!rows.some(t=>t.id===id))throw new Error('Trade not found');return rows.map(t=>t.id===id?{...t,...patch,id}:t)})},remove(id){return mutate(rows=>{if(!rows.some(t=>t.id===id))throw new Error('Trade not found');return rows.filter(t=>t.id!==id)})}};
}
