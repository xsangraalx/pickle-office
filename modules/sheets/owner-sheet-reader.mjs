// Read-only transport for existing sources. Keep site-specific configuration private.
const SCOPE='https://www.googleapis.com/auth/spreadsheets.readonly';
const ORIGIN='https://sheets.googleapis.com';
const SAFE_ID=/^[\w-]{10,180}$/;
const error=code=>Object.assign(new Error(code),{code});
export function createOwnerSheetReader({getPrincipal, allowlist, extraAllowed=null, initTokenClient, fetchImpl=fetch, now=Date.now, ttlMs=60000, timeoutMs=12000, leaseStore}){
  // Building moves open a new document and drop the in-memory lease, and
  // in-app webviews (Naver app) turn the GIS popup into a full-page
  // account chooser that never returns the token. So the lease is kept
  // for this tab session only (sessionStorage: gone when the tab/app
  // session ends, never localStorage/permanent), bound to the owner uid
  // and its expiry, and deleted on logout, owner change, 401 and expiry.
  // Trade-off: a script running on this origin could read it until
  // expiry (<=45 min, read-only scope); that surface is accepted to
  // avoid an account chooser on every building move.
  const LEASE_KEY='pickle:sheets-lease';
  const store=leaseStore!==undefined?leaseStore:(()=>{try{return globalThis.sessionStorage??null;}catch{return null;}})();
  const TOKEN_OK=/^[A-Za-z0-9._~+/=-]{1,8192}$/;
  const forgetStored=()=>{try{store?.removeItem(LEASE_KEY);}catch{}};
  const rememberStored=(uid,lease)=>{try{store?.setItem(LEASE_KEY,JSON.stringify({uid,token:lease.token,until:lease.until}));}catch{}};
  const restoreStored=uid=>{
    try{
      const saved=JSON.parse(store?.getItem(LEASE_KEY)??'null');
      if(saved?.uid===uid&&TOKEN_OK.test(saved.token??'')&&saved.until>now())
        return {token:saved.token,until:saved.until};
      if(saved)forgetStored();
    }catch{}
    return null;
  };
  const allowed=new Map(Object.entries(allowlist??{}).map(([id,ranges])=>[id,new Set(ranges)]));
  let owner=null, revision=0, lease=null, granting=null;
  const cache=new Map(), pending=new Map(), connections=new Set(), cooldown=new Map();
  function clear({keepStoredLease=false}={}){
    revision++; lease=null; granting=null;
    if(!keepStoredLease)forgetStored();
    for(const c of connections)c.abort();
    connections.clear(); cache.clear(); pending.clear(); cooldown.clear();
    owner=null;
  }
  function current(){
    const next=getPrincipal() || null;
    if(owner!==next){clear({keepStoredLease:owner===null});owner=next;}
    if(next&&!lease)lease=restoreStored(next);
    return next;
  }
  function requireOwner(principal){
    if(!current()||principal!==owner)throw error('owner_required');
  }
  function authorize(principal){
    requireOwner(principal);
    if(lease?.until>now())return Promise.resolve();
    if(granting)return granting;
    const rev=revision;
    let timer;
    const work=new Promise((resolve,reject)=>{
      const fail=code=>{clearTimeout(timer);timer=null;reject(error(code));};
      timer=setTimeout(()=>fail('consent_timeout'),90000);
      let client;
      try{
        client=initTokenClient({
          scope:SCOPE,
          include_granted_scopes:false,
          callback:reply=>{
            if(!timer)return;
            clearTimeout(timer);timer=null;
            if(current()!==principal||revision!==rev)return reject(error('session_changed'));
            if(reply?.error||!reply?.scope?.split(/\s+/).includes(SCOPE)||
              !/^[A-Za-z0-9._~+/=-]{1,8192}$/.test(reply?.access_token??'')||
              !(+reply?.expires_in>60))return reject(error('consent_required'));
            lease={token:reply.access_token,until:now()+Math.min(45*60e3,(+reply.expires_in-60)*1000)};
            rememberStored(principal,lease);
            resolve();
          },
          error_callback:()=>fail('consent_unavailable')
        });
        client.requestAccessToken({prompt:''});
      }catch{fail('consent_unavailable');}
    });
    granting=work;
    const finish=()=>{if(granting===work)granting=null;};
    work.then(finish,finish);
    return work;
  }
  async function request(id,ranges,token,key,principal,rev,render){
    const c=new AbortController();
    connections.add(c);
    const t=setTimeout(()=>c.abort(),timeoutMs);
    try{
      const url=new URL('/v4/spreadsheets/'+id+'/values:batchGet',ORIGIN);
      for(const range of ranges)url.searchParams.append('ranges',range);
      url.searchParams.set('valueRenderOption',render);
      const res=await fetchImpl(url,{headers:{Authorization:'Bearer '+token},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:c.signal});
      if(current()!==principal||revision!==rev)throw error('session_changed');
      if(res.status===401){if(lease?.token===token){lease=null;forgetStored();}throw error('consent_required');}
      if(res.status===429){cooldown.set(id,now()+15000);throw error('rate_limited');}
      if(res.status===403||res.status===404){
        for(const k of cache.keys())if(JSON.parse(k)[0]===id)cache.delete(k);
        throw error('access_denied');
      }
      if(!res.ok)throw error('read_failed');
      const body=await res.json();
      if(c.signal.aborted)throw error('timeout');
      if(current()!==principal||revision!==rev)throw error('session_changed');
      if(body?.spreadsheetId!==id||!Array.isArray(body?.valueRanges)||
          body.valueRanges.length!==ranges.length||body.valueRanges.some(v=>v==null||
             (v.values!==undefined&&!Array.isArray(v.values))))throw error('unexpected_response');
      const entry={body:structuredClone(body),observedAt:now()};
      cache.set(key,entry);
      return {...structuredClone(body),observedAt:entry.observedAt,stale:false};
    }catch(e){
      if(current()!==principal||revision!==rev)throw error('session_changed');
      const saved=cache.get(key);
      const code=e?.code??(c.signal.aborted?'timeout':'read_failed');
      if(saved)return {...structuredClone(saved.body),observedAt:saved.observedAt,stale:true,error:code};
      throw error(code);
    }finally{clearTimeout(t);connections.delete(c);}
  }
  function readRanges({spreadsheetId:id,ranges,principal,refresh=false,signal,render='FORMATTED_VALUE'}){
    requireOwner(principal);
    if(!['FORMATTED_VALUE','UNFORMATTED_VALUE'].includes(render))throw error('range_not_allowed');
    if(!SAFE_ID.test(id)||!Array.isArray(ranges)||!ranges.length||ranges.length>16||
        new Set(ranges).size!==ranges.length||ranges.some(r=>!allowed.get(id)?.has(r)&&extraAllowed?.(principal,id,r)!==true))throw error('range_not_allowed');
    if(signal?.aborted) return Promise.reject(error('cancelled'));
    const rev=revision,key=JSON.stringify([id,ranges,render]);
    const saved=cache.get(key);
    if((cooldown.get(id)??0)>now())return saved?Promise.resolve({...structuredClone(saved.body),observedAt:saved.observedAt,stale:true,error:'rate_limited'}):Promise.reject(error('rate_limited'));
    if(!refresh&&saved&&now()-saved.observedAt<ttlMs)return Promise.resolve({...structuredClone(saved.body),observedAt:saved.observedAt,stale:false});
    if(!lease||now()>=lease.until){
      if(saved)return Promise.resolve({...structuredClone(saved.body),observedAt:saved.observedAt,stale:true,error:'consent_required'});
      return Promise.reject(error('consent_required'));
    }
    let work=pending.get(key);
    if(!work){
      work=request(id,ranges,lease.token,key,principal,rev,render);
      pending.set(key,work);
      const finish=()=>{if(pending.get(key)===work)pending.delete(key);};
      work.then(finish,finish);
    }
    if(!signal)return work.then(structuredClone);
    return new Promise((resolve,reject)=>{
      const abort=()=>reject(error('cancelled'));
      signal.addEventListener('abort',abort,{once:true});
      work.then(v=>{signal.removeEventListener('abort',abort);resolve(structuredClone(v));},e=>{signal.removeEventListener('abort',abort);reject(e);});
    });
  }
  const isAuthorized=principal=>!!current()&&owner===principal&&lease?.until>now();
  return {authorize,readRanges,clear,isAuthorized};
}
