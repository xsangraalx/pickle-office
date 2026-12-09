import {createReviewRequest, parseReviewResponse} from './review-deadlines.mjs';

const GOOGLE_SHEETS_ORIGIN = 'https://sheets.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const DEFAULT_LEASE = 45 * 60 * 1000; // Conservative in-memory cap; HTTP 401 may invalidate sooner.
const MAX_RESPONSE = 1024 * 1024;
const MAX_IDLE = 15_000;
const ownerOnly = () => ({status:'owner_required', rows:null, observedAt:null});
const chars = /^[A-Za-z0-9_-]{1,180}$/u;
const bearer = /^[A-Za-z0-9._~+/=-]{1,8192}$/u;
const err = code => Object.assign(new Error(code), {code});
const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };

export function parseReviewWorkbookUrl(input) {
  if (typeof input !== 'string' || input.length > 600 || /[\\\s]/u.test(input)) return null;
  return safe(() => {
    const u = new URL(input);
    if (u.origin !== 'https://docs.google.com' || u.username || u.password) return null;
    return /^\/spreadsheets\/d\/([A-Za-z0-9_-]{1,180})\/(?:edit|view)\/?$/u.exec(u.pathname)?.[1] ?? null;
  }, null);
}

export function firebaseReviewAuthorization(firebase) {
  return async function authorizeSheets({uid}) {
    const auth = safe(() => firebase.auth(), null);
    const user = auth?.currentUser;
    if (!uid || user?.uid !== uid || typeof user.reauthenticateWithPopup !== 'function' ||
        !user.providerData?.some(info => info.providerId === 'google.com')) throw err('authorization_unavailable');
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.addScope(SCOPE);
    if (user.email) provider.setCustomParameters({login_hint:user.email});
    let reply;
    try {
      // Called synchronously by collect on an explicit UI click; never signInWithPopup.
      reply = await user.reauthenticateWithPopup(provider);
    } catch (error) {
      if (['auth/popup-closed-by-user','auth/cancelled-popup-request'].includes(error?.code))
        throw err('authorization_cancelled');
      if (error?.code === 'auth/user-mismatch') throw err('account_mismatch');
      if (error?.code === 'auth/popup-blocked') throw err('popup_blocked');
      throw err('authorization_failed');
    }
    if (auth.currentUser?.uid !== uid || reply?.user?.uid !== uid ||
        (reply?.credential?.providerId && reply.credential.providerId !== 'google.com'))
      throw err('account_mismatch');
    const accessToken = reply?.credential?.accessToken;
    if (typeof accessToken !== 'string' || !bearer.test(accessToken)) throw err('token_unavailable');
    return {uid, accessToken};
  };
}

function sourceFrom(getSource, uid) {
  const value = safe(() => getSource(uid), null);
  if (!value || value.ownerUid !== uid) return null;
  const parsed = value.workbookUrl ? parseReviewWorkbookUrl(value.workbookUrl) : null;
  if (value.workbookUrl && !parsed) return null;
  if (parsed && value.workbookId != null && parsed !== value.workbookId) return null;
  const workbookId = parsed ?? value.workbookId;
  const tabIds = {product:value.tabIds?.product, visit:value.tabIds?.visit};
  if (typeof workbookId !== 'string' || !chars.test(workbookId) || tabIds.product === tabIds.visit ||
      Object.values(tabIds).some(id => !Number.isSafeInteger(id) || id < 0)) return null;
  return {workbookId, tabIds, verifiedSheetDate:value.verifiedSheetDate};
}

function asKstDate(timestamp) { return new Date(timestamp + 9*60*60*1000).toISOString().slice(0,10); }

async function cappedJson(response, signal) {
  const length = response.headers?.get('content-length');
  if (length != null && Number(length) > MAX_RESPONSE) throw err('response_too_large');
  if (!response.body?.getReader) throw err('source_error');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let text = '', size = 0, completed = false;
  try {
    while (!signal.aborted) {
      const {done,value} = await reader.read();
      if (done) {
        const result = JSON.parse(text + decoder.decode());
        completed = true;
        return result;
      }
      size += value.byteLength;
      if (size > MAX_RESPONSE) throw err('response_too_large');
      text += decoder.decode(value, {stream:true});
    }
    throw err('source_error');
  } finally {
    if (!completed) { try { void reader.cancel().catch(() => {}); } catch {} }
    reader.releaseLock();
  }
}

function classifyGoogle403(payload) {
  // The API has used both google.rpc.ErrorInfo and legacy Error.errors entries.
  // Inspect only exact machine-readable reasons, never description/message text.
  const source = payload?.error;
  const reasons = [];
  for (const type of ['details', 'errors']) {
    if (!Array.isArray(source?.[type])) continue;
    for (const item of source[type]) {
      if (type === 'details' && item?.['@type'] !== 'type.googleapis.com/google.rpc.ErrorInfo') continue;
      if (typeof item?.reason === 'string') reasons.push(item.reason);
    }
  }
  if (reasons.some(x => x === 'SERVICE_DISABLED' || x === 'accessNotConfigured')) return 'sheets_api_disabled';
  if (reasons.some(x => x === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' || x === 'insufficientPermissions')) return 'sheets_scope_missing';
  return 'sheet_access_denied';
}

function freezeRows(rows) {
  const visit = obj => {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
      Object.values(obj).forEach(visit);
      Object.freeze(obj);
    }
    return obj;
  };
  return visit(rows);
}

export function createReviewSyncController({
  getSession, getSource, authorizeSheets, fetchImpl = globalThis.fetch?.bind(globalThis),
  now = Date.now, leaseMs = DEFAULT_LEASE, minReadIntervalMs = 3000, timeoutMs = MAX_IDLE,
} = {}) {
  if ([getSession,getSource,authorizeSheets,fetchImpl,now].some(fn => typeof fn !== 'function') ||
      !Number.isFinite(leaseMs) || leaseMs <= 0 || leaseMs > DEFAULT_LEASE ||
      !Number.isFinite(minReadIntervalMs) || minReadIntervalMs < 0 ||
      !Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_IDLE) throw err('invalid_config');
  let bound = null, generation = 0, token = null, cached = null, state = null, inflight = null;
  let nextReadAt = 0;
  const popupCodes = new Set(['authorization_cancelled','popup_blocked','authorization_failed',
    'authorization_unavailable','account_mismatch','token_unavailable']);
  function invalidate() {
    generation++; inflight?.controller.abort(); inflight = null; bound = null;
    token = null; cached = null; state = null; nextReadAt = 0;
  }
  function currentBinding() {
    const x = safe(getSession, null);
    if (x?.owner !== true || typeof x.uid !== 'string' || !x.uid) return null;
    return {uid:x.uid, authGeneration:x.authGeneration ?? null, source:sourceFrom(getSource, x.uid)};
  }
  function key(x) {
    return JSON.stringify([x.uid, x.authGeneration, x.source ?? null]);
  }
  function reconcile() {
    const contender = currentBinding();
    if (!contender) { if (bound) invalidate(); return null; }
    if (!bound || key(contender) !== bound.key) {invalidate(); bound = {...contender,key:key(contender)};}
    if (token && token.expiresAt <= now()) {token = null; state = null;}
    return bound;
  }
  function view() {
    const x = reconcile();
    if (!x) return ownerOnly();
    const snapshot = cached ?? {rows:null, observedAt:null};
    if (!x.source) return {status:'source_required', ...snapshot};
    if (inflight) return {status:'collecting', ...snapshot};
    if (state) return {...state, ...snapshot};
    if (!token) return {status:'consent_required', ...snapshot};
    return {status:cached ? 'ready' : 'not_loaded', ...snapshot};
  }
  function assertActive(id, controller) {
    if (!reconcile() || id !== generation || controller.signal.aborted) throw err('session_changed');
  }
  function collect({interactive=false, force=true} = {}) {
    const x = reconcile();
    if (!x?.source) return Promise.resolve(view());
    if (inflight) return inflight.promise;
    if (!token && interactive !== true) return Promise.resolve(view());
    if (token && ((!force && cached) || now() < nextReadAt)) return Promise.resolve(view());
    const id = generation;
    const controller = new AbortController();
    const p = (async () => {
      let timer;
      try {
        if (!token) {
          // Execute immediately within the trusted caller's explicit click handler.
          const credential = await authorizeSheets({uid:x.uid});
          assertActive(id, controller);
          if (credential?.uid !== x.uid || typeof credential?.accessToken !== 'string' ||
              !bearer.test(credential.accessToken)) throw err('account_mismatch');
          token = {accessToken:credential.accessToken, expiresAt:now()+leaseMs};
        }
        assertActive(id, controller);
        const request = createReviewRequest(x.source.workbookId);
        const url = new URL(request.path, GOOGLE_SHEETS_ORIGIN);
        if (url.origin !== GOOGLE_SHEETS_ORIGIN || url.username || url.password ||
            url.pathname !== '/v4/spreadsheets/' + x.source.workbookId + '/values:batchGet') throw err('source_error');
        nextReadAt = now() + minReadIntervalMs;
        timer = setTimeout(() => controller.abort(), timeoutMs);
        const response = await fetchImpl(url.href, {
          method:'GET', mode:'cors', redirect:'error', credentials:'omit',
          cache:'no-store', referrerPolicy:'no-referrer', signal:controller.signal,
          headers:{Authorization:'Bearer ' + token.accessToken, Accept:'application/json'},
        });
        assertActive(id, controller);
        if (response?.status === 401) {token = null; throw err('reauth_required');}
        if (!response || response.redirected || (response.url && response.url !== url.href)) throw err('source_error');
        if (response.status === 403) {
          let code = 'sheet_access_denied';
          try { code = classifyGoogle403(await cappedJson(response, controller.signal)); }
          catch { /* Invalid/bounded/unknown API errors cannot prove any more specific cause. */ }
          assertActive(id, controller);
          if (code === 'sheets_scope_missing') token = null;
          throw err(code);
        }
        if (!response.ok) throw err('source_error');
        const raw = await cappedJson(response, controller.signal);
        const observedAt = now();
        assertActive(id, controller);
        const rows = freezeRows(parseReviewResponse(raw, request, {...x.source,asOfKstDate:asKstDate(observedAt)}));
        cached = {rows, observedAt};
        state = {status:'ready'};
      } catch (error) {
        if (id === generation) {
          const code = error?.code;
          if (code === 'reauth_required' || code === 'sheets_scope_missing' || popupCodes.has(code))
            state = {status:'consent_required', code};
          else
            state = {status:cached ? 'refresh_failed' : 'source_error',
              code: ['sheet_access_denied','sheets_api_disabled','response_too_large'].includes(code) ? code : 'source_error'};
        }
      } finally {
        clearTimeout(timer);
        // Ensure synchronous adapter failures cannot leave the operation registered forever.
        await Promise.resolve();
        if (id === generation) inflight = null;
      }
      if (id !== generation) return ownerOnly();
      return view();
    })();
    inflight = {promise:p,controller};
    return p;
  }
  return Object.freeze({view, collect, invalidate});
}
