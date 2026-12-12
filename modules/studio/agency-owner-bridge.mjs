import {createOwnerSheetReader} from '../sheets/owner-sheet-reader.mjs';
import {agencyRanges} from './agency-sheet.mjs';
import {agencySettlementRanges,readSettlementProjection} from './agency-settlement-projection.mjs?v=20261212-backlog';

// Private runtime supplies only the workbook identifier and existing authenticated owner.
export function createAgencyOwnerBridge({getPrincipal,workbookId,initTokenClient,fetchImpl,now=Date.now,reader:shared}){
  const reader=shared ?? createOwnerSheetReader({getPrincipal,initTokenClient,fetchImpl,now,
    allowlist:{[workbookId]:[...new Set([...agencyRanges,...agencySettlementRanges])]}});
  function principal(){const p=getPrincipal();if(!p)throw Object.assign(new Error('owner_required'),{code:'owner_required'});return p;}
  const get=(ranges,force)=>reader.readRanges({spreadsheetId:workbookId,ranges,principal:principal(),refresh:force});
  function authorizeFromClick(){return reader.authorize(principal());}
  function isAuthorized(){const p=getPrincipal();return p?!!reader.isAuthorized(p):false;}
  async function readAgencyRanges(ranges,{force=false}={}){
    if(!Array.isArray(ranges)||ranges.length!==agencyRanges.length||ranges.some((v,i)=>v!==agencyRanges[i]))throw Error('range_not_allowed');
    return get(agencyRanges,force);
  }
  async function readSettlement({force=false}={}){
    const r=await get(agencySettlementRanges,force);
    return {summary:readSettlementProjection(r.valueRanges,new Date(now()+9*3600e3).toISOString().slice(0,10)),observedAt:r.observedAt,stale:r.stale,error:r.error};
  }
  return Object.freeze({authorizeFromClick,isAuthorized,readAgencyRanges,readSettlement,clear:reader.clear});
}
