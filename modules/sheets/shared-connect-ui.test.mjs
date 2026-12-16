import test from 'node:test';
import assert from 'node:assert/strict';
import {installSharedSheetsConnect} from './shared-connect-ui.mjs';

/* 최소 가짜 DOM: shared-connect-ui가 쓰는 API만 흉내 낸다. */
class El{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.parentNode=null;
    this.className='';this.style={};this.dataset={};this.hidden=false;this.disabled=false;
    this.textContent='';this.title='';this.type='';this.attrs={};}
  get lastElementChild(){return this.children[this.children.length-1]??null;}
  append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}
  insertBefore(node,ref){node.parentNode=this;this.children.splice(this.children.indexOf(ref),0,node);}
  setAttribute(k,v){this.attrs[k]=String(v);}
  contains(node){return node===this||this.children.some(c=>c.contains?.(node));}
  matches(sel){return sel.split(',').some(part=>{
    part=part.trim();
    if(part.startsWith('.'))return this.className.split(/\s+/).includes(part.slice(1));
    const m=part.match(/^([a-z]+)?\[([\w-]+)\]$/);
    return m?(!m[1]||this.tagName===m[1].toUpperCase())&&m[2] in this.attrs:false;});}
  closest(sel){let el=this;while(el){if(el.matches?.(sel))return el;el=el.parentNode;}return null;}
  focus(){}
}
function harness({mark=null,authorized=false,markStore='session',failFirst=0}={}){
  const listeners=new Map(), docListeners=new Map();
  const head=new El('div');head.className='p-head';
  const title=new El('div');title.className='pt';
  const close=new El('button');close.className='xbtn';
  head.append(title,close);
  const body=new El('body');
  const store=new Map(mark&&markStore==='session'?[['pickle:sheets-authorized-until',JSON.stringify(mark)]]:[]);
  const localStore=new Map(mark&&markStore==='local'?[['pickle:sheets-authorized-until',JSON.stringify(mark)]]:[]);
  let authCalls=0, grant=authorized;
  const doc={
    createElement:t=>new El(t),
    documentElement:{classList:{contains:()=>false}},
    visibilityState:'visible',
    querySelector:sel=>sel.includes('.p-head')?head:sel==='body'?body:null,
    addEventListener:(type,fn)=>docListeners.set(type,fn),
  };
  const win={
    document:doc, location:{hash:''},
    sessionStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    localStorage:{getItem:k=>localStore.get(k)??null,setItem:(k,v)=>localStore.set(k,v),removeItem:k=>localStore.delete(k)},
    matchMedia:()=>({matches:true,addEventListener(){}}),
    addEventListener:(type,fn)=>listeners.set(type,fn),
    dispatchEvent:e=>{listeners.get(e.type)?.(e);return true;},
    setInterval:()=>1, clearInterval(){},
    OfficeSheets:{
      getPrincipal:()=>'owner1',
      isAuthorized:()=>grant,
      authorizeFromClick:()=>{authCalls++;if(authCalls<=failFirst)return Promise.reject(new Error('consent_unavailable'));grant=true;return Promise.resolve();},
    },
  };
  globalThis.MutationObserver=class{observe(){}disconnect(){}};
  const api=installSharedSheetsConnect(win);
  const box=head.children.find(c=>c.className==='office-sheets-connect');
  return {win,head,close,box,api,store,localStore,listeners,docListeners,
    authCalls:()=>authCalls,setGrant:v=>{grant=v;}};
}
const tick=()=>new Promise(r=>setTimeout(r,0));

test('연결 버튼은 닫기 버튼 앞에 들어가 닫기가 맨 오른쪽에 남는다',()=>{
  const h=harness();
  assert.ok(h.box);
  assert.equal(h.head.children[h.head.children.length-1],h.close);
  assert.ok(h.head.children.indexOf(h.box)<h.head.children.indexOf(h.close));
});

test('마커가 있으면 첫 탭에서 재연결하고, 링크·닫기 탭은 건드리지 않는다',async()=>{
  const h=harness({mark:{uid:'owner1',until:Date.now()+60000}});
  const click=h.docListeners.get('click');
  const link=new El('a');link.attrs.href='./';
  click({target:link});
  click({target:h.close});
  assert.equal(h.authCalls(),0);
  const tab=new El('button');
  click({target:tab});
  assert.equal(h.authCalls(),1);
  await tick();await tick();
  assert.equal(h.box.hidden,true);
  // 마커는 새 grant 기준으로 다시 쓰인다
  const mark=JSON.parse(h.store.get('pickle:sheets-authorized-until'));
  assert.equal(mark.uid,'owner1');
  assert.ok(mark.until>Date.now()+40*60e3);
});

test('마커가 없으면 탭으로 자동 연결하지 않고 버튼만 보여준다',()=>{
  const h=harness();
  h.docListeners.get('click')({target:new El('button')});
  assert.equal(h.authCalls(),0);
  assert.equal(h.box.hidden,false);
  assert.equal(h.box.children[0].textContent,'구글시트 읽기 연결');
});

test('render 반복이 마커 만료를 연장하지 않는다',async()=>{
  const h=harness({authorized:true});
  const first=JSON.parse(h.store.get('pickle:sheets-authorized-until')).until;
  await new Promise(r=>setTimeout(r,5));
  h.api.render();h.api.render();
  assert.equal(JSON.parse(h.store.get('pickle:sheets-authorized-until')).until,first);
});

test('로그아웃하면 마커를 지운다',()=>{
  const h=harness({mark:{uid:'owner1',until:Date.now()+60000}});
  h.listeners.get('pickle:auth-cleared')({});
  assert.equal(h.store.has('pickle:sheets-authorized-until'),false);
  assert.equal(h.localStore.has('pickle:sheets-authorized-until'),false);
});

test('sessionStorage가 비어도 localStorage 마커로 첫 탭 재연결한다',async()=>{
  const h=harness({mark:{uid:'owner1',until:Date.now()+60000},markStore:'local'});
  h.docListeners.get('click')({target:new El('button')});
  assert.equal(h.authCalls(),1);
  await tick();await tick();
  assert.equal(h.box.hidden,true);
  // 성공 시 두 저장소 모두 새 마커로 갱신된다
  assert.ok(JSON.parse(h.localStore.get('pickle:sheets-authorized-until')).until>Date.now()+40*60e3);
  assert.ok(JSON.parse(h.store.get('pickle:sheets-authorized-until')).until>Date.now()+40*60e3);
});

test('첫 탭 재연결이 실패하면 다음 탭에서 다시 시도한다',async()=>{
  const h=harness({mark:{uid:'owner1',until:Date.now()+60000},failFirst:1});
  const click=h.docListeners.get('click');
  click({target:new El('button')});
  await tick();await tick();
  assert.equal(h.authCalls(),1);
  assert.equal(h.box.hidden,false);
  click({target:new El('button')});
  assert.equal(h.authCalls(),2);
  await tick();await tick();
  assert.equal(h.box.hidden,true);
});
