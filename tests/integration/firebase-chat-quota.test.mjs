import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function harness(kind) {
  const read = name => readFileSync(new URL('../../'+name,import.meta.url),'utf8');
  let now=1e6, meta=10, metaStatus=200, value=null, windowStatus=200, uid='a', document={hidden:false,visibilityState:'visible'};
  const requests=[];
  const status = path => path.includes('lastMessageAt') ? metaStatus : windowStatus;
  const body = path => path.includes('lastMessageAt') ? meta : value;
  const request = async (method,path) => {
    requests.push(path);
    if (status(path)!==200) throw Error('HTTP_'+status(path));
    return body(path);
  };
  let state={status:'idle',lastReadAt:null,readRetryAt:0,readUid:null,metaFallbackAt:0,fallbackAt:0,messages:[],metaAt:null,transport:'polling'};
  const token = {get currentUser(){return {uid}}};
  const win={firebase:{auth:()=>token}};
  const apply = ()=>{state.status='live';state.lastReadAt=now;return state};
  let refresh;
  if (kind==='office') {
    const src=read('index.html'), cut=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b));
    const cfg={enabled:true,get user(){return {uid}}};
    refresh=runInNewContext(cut('  function chatReadResponse','  /* 이미 들고 있는 대화')+
      cut('  function refresh(opts)','  function pollMs()')+'\nrefresh',
      {authCfg:cfg,state,document,META_STAMP_PATH:'/meta/lastMessageAt.json',MSG_PATH:'/messages.json',MSG_WINDOW:60,
        META_FALLBACK_MS:3e5,QUOTA_BACKOFF_MS:9e5,Date:{now:()=>now},apiUrl:async x=>x,
        fetch:async path=>{requests.push(path);return {status:status(path),ok:status(path)===200,json:async()=>body(path)}},
        normalize:()=>[],mergeMessages:()=>{},applyMessages:apply,setLive:x=>{state.status=x}});
  } else if(kind==='villageSource') {
    const src=read('js/village-final.src.js');
    refresh=runInNewContext(src.slice(src.indexOf('  async function metaStamp'),src.indexOf('  /* 첨부 한 건'))+'\nrefresh',
      {state,doc:document,win,clock:()=>now,request,CHAT_META_PATH:'/meta',CHAT_MESSAGES_PATH:'/messages',
        CHAT_FALLBACK_LIMIT:60,CHAT_MESSAGES_LIMIT:200,applyEntries:apply});
  } else {
    const src=read('js/village-final.js'), start=src.indexOf('async function O(){try{let S=Number(await m("GET",Jo+"/lastMessageAt.json"))');
    refresh=runInNewContext(src.slice(start,src.indexOf('function A(S){',start))+'\np',
      {i:state,t:document,e:win,o:()=>now,m:request,Jo:'/meta',Or:'/messages',hI:60,ea:200,d:apply});
  }
  return {tick:()=>refresh({delta:true}),state,requests,document,
    advance:ms=>now+=ms,setMeta:v=>meta=v,setMetaStatus:v=>metaStatus=v,setWindowStatus:v=>windowStatus=v,setUid:v=>uid=v};
}
for(const kind of ['office','villageSource','villageBundle']) {
  test(kind+' detects rate/permission errors and stays quiet for 15 min without message fallback',async()=>{
    for(const status of [401,402,403,429]){
      const h=harness(kind);h.setMetaStatus(status);await h.tick();
      for(let i=0;i<44;i++){h.advance(20000);await h.tick()}
      assert.deepEqual(h.requests,['/meta/lastMessageAt.json']);
      h.advance(20000);h.setMetaStatus(200);await h.tick();
      assert.equal(h.requests.length,3);
      assert.match(h.requests[2],/limitToLast=60$/);
    }
  });
  test(kind+' checks missing metadata compatibility without filling each poll',async()=>{
    const h=harness(kind);h.setMeta(null);await h.tick();
    for(let i=0;i<14;i++){h.advance(20000);await h.tick()}
    assert.equal(h.requests.filter(x=>x.includes('/messages')).length,1);
    h.advance(20000);await h.tick();
    assert.equal(h.requests.filter(x=>x.includes('/messages')).length,2);
  });
  test(kind+' does not redownload an empty room unless stamp changes',async()=>{
    const h=harness(kind);await h.tick();await h.tick();
    assert.equal(h.requests.filter(x=>x.includes('/messages')).length,1);
    h.setMeta(11);await h.tick();
    assert.equal(h.requests.filter(x=>x.includes('/messages')).length,2);
  });
  test(kind+' keeps a failed new stamp eligible after recovery',async()=>{
    const h=harness(kind);await h.tick();h.setMeta(11);h.setWindowStatus(500);
    await h.tick();assert.equal(h.state.metaAt,10);
    h.setWindowStatus(200);h.advance(300000);await h.tick();
    assert.equal(h.state.metaAt,11);
  });
  test(kind+' skips hidden reads and clears the prior account cooldown',async()=>{
    const h=harness(kind);h.document.hidden=true;h.document.visibilityState='hidden';await h.tick();
    assert.equal(h.requests.length,0);
    h.document.hidden=false;h.document.visibilityState='visible';h.setMetaStatus(403);await h.tick();
    h.setMetaStatus(200);h.setUid('b');await h.tick();
    assert.equal(h.requests.filter(x=>x.includes('/messages')).length,1);
  });
}
