import test from 'node:test';
import assert from 'node:assert/strict';
import {createPageTransport} from '../../modules/studio/page-source.mjs';
import {mountStudio} from '../../modules/studio/panel.mjs';
import {createDom,pressByText,tick,elements} from './fake-dom.mjs';

const detail='/officeData/sns/studio.json', ownerDetail='/private/snsDashboard.json';
function harness(){
  const {doc,root}=createDom(), values=new Map(), calls=[];
  const owner={uid:'owner',getIdToken:async()=> 'synthetic'};
  const win={document:doc,addEventListener(){},removeEventListener(){},
    VillageAccess:{authState:()=>({signedIn:true,uid:'owner'}),authorize:()=>true},
    PAV_OWNER_VERIFIED:true,PAV_OWNER_VERIFY:{result:'verified',uid:'owner'},
    firebase:{auth:()=>({currentUser:owner})},
    fetch:async u=>{
      const route=new URL(u).pathname;
      calls.push(route);
      const v=route==='/officeData/sns.json'?{}:values.get(route)??null;
      return v===403?{ok:false,status:403}:{ok:true,text:async()=>JSON.stringify(v)};
    }};
  return {root,values,calls,win,read:()=>createPageTransport(win).read()};
}

test('individual source distinguishes absent, partial, confirmed empty, malformed, and unavailable',async()=>{
  const {read,values}=harness();
  const state=async()=> (await read()).detailStatus.blog.xsangraalx;
  assert.equal(await state(),'unlinked');
  values.set(detail,{version:1,items:{xsangraalx:[]}});
  assert.equal(await state(),'unlinked');
  values.get(detail).partial=false;
  assert.equal(await state(),'empty');
  values.get(detail).items.xsangraalx=[{workId:'invalid id'}];
  assert.equal(await state(),'invalid');
  values.set(detail,403);
  assert.equal(await state(),'error');
});

test('existing owner transport refreshes individual draft without fetching on tab changes',async()=>{
  const {root,values,calls,win,read}=harness();
  values.set(detail,403);
  const stop=mountStudio(root,{win,transport:createPageTransport});
  try {
    await tick();pressByText(root,'뷰티');pressByText(root,'자동화 메인');
    assert.match(root.textContent,/원고 원본 조회 오류/);
    const prior=calls.length;
    pressByText(root,'발행 관리');pressByText(root,'자동화 메인');assert.equal(calls.length,prior);
    const create=win.document.createElement;
    win.document.createElement=tag=>{
      const el=create(tag);
      if(tag==='dialog')el.showModal=()=>{el.open=true;};
      return el;
    };
    const record={workId:'draft-1',title:'Synthetic draft',body:'Synthetic manuscript',
      folderUrl:'https://drive.google.com/drive/folders/synthetic-folder'};
    values.set(ownerDetail,{version:1,items:{xsangraalx:[record]}});
    pressByText(root,'원본 새로고침');await tick();
    assert.match(root.textContent,/Synthetic draft/);const row=elements(root,e=>e.className==='wb-line wb-item')[0];
    assert.equal(elements(root,e=>e.tagName==='DIALOG').length,0);
    row.onclick();
    assert.match(root.textContent,/원고 복사/);
    assert.equal(elements(root,x=>x.href===record.folderUrl).length,1);
    assert.equal(calls.length-prior,4);
    record.title='Edited synthetic draft';
    pressByText(root,'원본 새로고침');await tick();
    assert.match(root.textContent,/Edited synthetic draft/);
    win.PAV_OWNER_VERIFIED=false;
    const before=calls.length;
    await assert.rejects(read,/소유자 확인/);assert.equal(calls.length,before);
  } finally {stop();}
});

test('only the applicable original sheet appears on manuscript or publication menus',async()=>{
  const {root,values,win}=harness();
  values.set('/officeData/office.json',{links:{sheets:{
    beauty:{id:'synthetic_document_beauty',tabs:[
      {name:'기타',gid:1},{name:'콘텐츠관리',gid:2},{name:'발행글_아카이브',gid:3}]},
    living:{id:'synthetic_document_living',tabs:[{name:'콘텐츠관리',gid:4}]},
    health:{url:'https://example.test/spreadsheets/d/synthetic_document_health/edit'}
  }}});
  const stop=mountStudio(root,{win,transport:createPageTransport});
  const account=name=>elements(root,x=>x.getAttribute('data-studio-account')===name)[0];
  const hrefs=name=>elements(account(name)??root,x=>x.tagName==='A').map(x=>x.href);
  try {
    await tick();pressByText(root,'한눈에 보기');pressByText(root,'전체');assert.deepEqual(hrefs('뷰티'),[]);
    pressByText(root,'자동화 메인');assert.deepEqual(hrefs('뷰티'),['https://docs.google.com/spreadsheets/d/synthetic_document_beauty/edit#gid=2']);
    pressByText(root,'발행 관리');assert.deepEqual(hrefs('뷰티'),['https://docs.google.com/spreadsheets/d/synthetic_document_beauty/edit#gid=3']);
    assert.deepEqual(hrefs('리빙'),['https://docs.google.com/spreadsheets/d/synthetic_document_living/edit#gid=4']);
    assert.deepEqual(hrefs('생건'),[]);
  } finally {stop();}
});

