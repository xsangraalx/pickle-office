import {createOwnerSheetReader} from '../sheets/owner-sheet-reader.mjs';
import {createPoniqSheetSource, projectPoniqLaunchTasks, poniqRanges} from './sheet-source.mjs?v=20261212-poniq-home-agenda';

// This host takes its configuration from the existing owner-only runtime.
// Never put a bearer token, a client secret, or source data in this module.
export function createPoniqOwnerHost({
  getPrincipal, initTokenClient, launchWorkbookId, sourcingWorkbookId, reader, fetchImpl, now
}) {
  if (typeof getPrincipal !== 'function' || !launchWorkbookId || !sourcingWorkbookId ||
      launchWorkbookId === sourcingWorkbookId) throw new TypeError('Invalid PONIQ configuration');
  const transport=reader ?? createOwnerSheetReader({
    getPrincipal, initTokenClient, fetchImpl, now,
    allowlist:{[launchWorkbookId]:poniqRanges.launch,[sourcingWorkbookId]:poniqRanges.sourcing}
  });
  const readPoniq=createPoniqSheetSource({reader:transport,getPrincipal,launchWorkbookId,sourcingWorkbookId});
  return Object.freeze({
    getPrincipal,
    readPoniq,
    readPoniqSchedule: async ({refresh=false,signal}={})=>{
      const principal=getPrincipal();
      if(!principal)throw Object.assign(Error('owner_required'),{code:'owner_required'});
      const result=await transport.readRanges({spreadsheetId:launchWorkbookId,ranges:[poniqRanges.launch[0]],principal,refresh,signal});
      if(principal!==getPrincipal()||signal?.aborted)throw Object.assign(Error('session_changed'),{code:'session_changed'});
      return {tasks:projectPoniqLaunchTasks(result),observedAt:result.observedAt,stale:result.stale===true,error:result.error??null};
    },
    isPoniqAuthorized() { const p=getPrincipal(); return !!p && transport.isAuthorized(p); },
    authorizePoniq() {
      const p=getPrincipal();
      if(!p) throw Object.assign(new Error('owner_required'),{code:'owner_required'});
      // Invoke synchronously from the existing refresh button. Never trigger a popup on page load.
      return transport.authorize(p);
    },
    clearPoniq() { transport.clear(); }
  });
}
