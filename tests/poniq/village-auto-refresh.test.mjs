import test from 'node:test';
import assert from 'node:assert/strict';
import {bindPoniqEntry} from '../../modules/poniq/village-entry.mjs';

class Element extends EventTarget {
  constructor(tag, doc) { super();this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.attributes={};this.className='';this.textContent='';this.scrollTop=0; }
  append(e) { this.children.push(e); }
  replaceChildren() { this.children=[]; }
  setAttribute(key,value) { this.attributes[key]=value; }
  descendants() { return this.children.flatMap(e=>[e,...e.descendants()]); }
  contains(e) { return this.descendants().includes(e); }
  querySelectorAll(sel) {
    return this.descendants().filter(e=>{
      if (sel==='nav button') return e.tagName==='BUTTON'&&this.descendants().some(n=>n.tagName==='NAV'&&n.contains(e));
      if (sel==='button, summary') return ['BUTTON','SUMMARY'].includes(e.tagName);
      if (sel.startsWith('.')) return e.className===sel.slice(1);
      if (sel.startsWith('[')) return sel.slice(1,-1) in e.attributes;
      return e.tagName===sel.toUpperCase();
    });
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  focus() { this.ownerDocument.activeElement=this; }
  showModal() { this.open=true; }
  close() { this.open=false;this.dispatchEvent(new Event('close')); }
}
const snapshot = (pct=67, stale=false) => ({
  observedAt:pct===67?'2026-12-12T00:00:00Z':'2026-12-12T00:05:00Z', stale,
  launch:{progressPct:pct,active:3,done:pct===67?2:3,tasks:[
    {name:'actual-remaining-row',status:pct===67?'진행 중':'완료'},
    {name:'actual-previously-finished-row',status:'완료'},
    {name:'not-visible-canceled-row',status:'취소'}
  ]}
});
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};

test('entry, visible polling, manual refresh, stale/expiry retention, cleanup and reconnect', async t=>{
  let now=0,seq=0;const timers=new Map();
  t.mock.method(Date,'now',()=>now);
  const win=new EventTarget(), doc=new EventTarget();
  doc.defaultView=win; doc.visibilityState='visible';doc.createElement=tag=>new Element(tag,doc);
  doc.querySelector=()=>null;
  win.setTimeout=(f,ms)=>(timers.set(++seq,{f,at:now+ms}),seq);
  win.clearTimeout=key=>timers.delete(key);
  const advance=async ms=>{
    const end=now+ms;
    for (;;) {
      const first=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
      if (!first||first[1].at>end) break;
      const [key,{at,f}]=first; now=at; timers.delete(key);f();await flush();
    }
    now=end;await flush();
  };
  let authorized=true, identity='owner', listener, connectCalls=0, readCalls=[], next=snapshot();
  win.OfficeSheets={
    getPrincipal:()=>identity,
    isPoniqAuthorized:()=>authorized,
    authorizePoniq:async()=>{connectCalls++;authorized=true;},
    readPoniq:async opts=>{readCalls.push(opts);if(next instanceof Error)throw next;return await next;},
    clearPoniq:()=>{authorized=false;}
  };
  const dialog=new Element('dialog',doc),body=new Element('div',doc),back=new Element('button',doc);
  body.setAttribute('data-poniq-body','');back.setAttribute('data-poniq-back','');dialog.append(body);dialog.append(back);
  const ui=bindPoniqEntry(dialog,{access:()=>({
    authState:()=>identity?{state:'signed_in',uid:identity}:{state:'signed_out'},
    authorize:()=>!!identity,canAccess:()=>({allowed:!!identity}),
    onAuthChange(fn){listener=fn;return()=>{listener=undefined;};}
  }),returnToMap(){}});
  const strings=()=>body.descendants().map(x=>x.textContent).join(' ');
  assert.equal(ui.open(),true);await flush();
  assert.equal(readCalls.length,1);assert.equal(readCalls[0].refresh,true);assert.equal(connectCalls,0);
  assert.match(strings(),/67%/); assert.match(strings(),/2026.*9:00:00/);
  assert.equal(body.querySelector('section').descendants().some(e=>e.textContent==='actual-previously-finished-row'),false);
  doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));
  await advance(600000); assert.equal(readCalls.length,1);
  let resolve;
  const result = new Promise(r=>{resolve=r;});next=result;
  doc.visibilityState='visible';doc.dispatchEvent(new Event('visibilitychange'));win.dispatchEvent(new Event('focus'));
  assert.equal(readCalls.length,2);assert.equal(body.querySelector('.pq-refresh').disabled,true);
  resolve(snapshot(100));await flush();
  assert.match(strings(),/100%/);assert.match(strings(),/2026.*9:05:00/);
  assert.doesNotMatch(body.querySelector('section').descendants().map(x=>x.textContent).join(' '),/actual-remaining-row/);
  win.dispatchEvent(new Event('focus'));await advance(299999);assert.equal(readCalls.length,2);
  next=snapshot(67,true);await advance(1);
  assert.equal(readCalls.length,3);assert.match(strings(),/마지막 정상 데이터/);assert.match(strings(),/100%/);assert.match(strings(),/9:05:00/);
  authorized=false;await advance(300000);assert.equal(readCalls.length,3);assert.equal(connectCalls,0);
  assert.match(strings(),/읽기 연결이 필요/);assert.match(strings(),/100%/);
  next=snapshot(67);await body.querySelector('.pq-refresh').onclick();
  assert.equal(connectCalls,1);assert.equal(readCalls.length,4);assert.match(strings(),/67%/);
  dialog.close();await advance(600000);assert.equal(readCalls.length,4);assert.equal(timers.size,0);
  assert.ok(readCalls[3].signal.aborted);
  authorized=false;assert.equal(ui.open(),true);await advance(600000);
  assert.equal(readCalls.length,4);assert.equal(connectCalls,1);
  await body.querySelector('.pq-refresh').onclick();assert.equal(readCalls.length,5);
  const oldRaf=globalThis.requestAnimationFrame;globalThis.requestAnimationFrame=(fn)=>{fn();return 0;};
  try { identity=null;listener();await advance(600000); }
  finally {globalThis.requestAnimationFrame=oldRaf;}
  assert.equal(dialog.open,false);assert.equal(timers.size,0);assert.equal(strings(),'');
  assert.equal(readCalls.length,5);
});
