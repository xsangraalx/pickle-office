export function snsOwnerUid(win) {
  try {
    const access = win.VillageAccess;
    const state = access?.authState?.();
    if (state?.signedIn !== true || access?.authorize?.() !== true || typeof state.uid !== 'string' || !state.uid) return null;
    const verdict = win.PAV_OWNER_VERIFY;
    const verified = win.PAV_OWNER_VERIFIED === true && verdict?.result === 'verified' && verdict.uid === state.uid;
    const configured = access.status?.()?.owner?.configured === true && access.canAccess?.('mandalart')?.allowed === true;
    return verified || configured ? state.uid : null;
  } catch { return null; }
}
