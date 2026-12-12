import {createOwnerSheetReader} from '../sheets/owner-sheet-reader.mjs';
import {createPoniqSheetSource, poniqRanges} from './sheet-source.mjs?v=20261212-poniq-sku';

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
