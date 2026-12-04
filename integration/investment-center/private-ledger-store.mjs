// Owner-only RTDB adapter. Server rules must independently enforce owner UID.
export function createPrivateLedgerStore({databaseURL,getSession,fetcher=fetch}){
 const session=async()=>{const s=await getSession();if(!s?.ownerVerified||!s.uid||!s.token)throw new Error('Owner authentication required');return s};
 const endpoint=s=>new URL('/investmentPrivate/'+encodeURIComponent(s.uid)+'/ledger.json',databaseURL);
 const request=async(method,body,version)=>{const s=await session(),url=endpoint(s);url.searchParams.set('auth',s.token);
 const headers={'X-Firebase-ETag':'true'};if(method==='PUT'){if(!version)throw new Error('Version required');headers['If-Match']=version;headers['Content-Type']='application/json'}
 const r=await fetcher(url,{method,headers,cache:'no-store',referrerPolicy:'no-referrer',...(method==='PUT'?{body:JSON.stringify(body)}:{})});
 if(r.status===412)throw new Error('Concurrent update; reload before saving');
 if(!r.ok)throw new Error('Private storage unavailable: '+r.status);
 const data=await r.json();const current=await session();if(current.uid!==s.uid)throw new Error('Session changed');
 return {data,version:r.headers.get('ETag')};
 };
 return {async load(){const r=await request('GET');return {trades:r.data?.trades??[],version:r.version}},async save(trades,version){if(!Array.isArray(trades))throw new Error('Invalid ledger');return request('PUT',{schemaVersion:1,trades},version)}};
}
