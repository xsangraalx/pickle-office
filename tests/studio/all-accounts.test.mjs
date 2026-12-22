import test from 'node:test';
import assert from 'node:assert/strict';
import {mountStudio} from '../../modules/studio/panel.mjs';
import {createDom,elements,pressByText,tick} from './fake-dom.mjs';

test('four views support channel tabs and the existing all-account view, isolate an unreadable ledger, and do not refetch on view change',async()=>{
  const {doc,root}=createDom(), calls=[];
  let active=true, fresh=false, denied=false;
  const win={document:doc,addEventListener(){},removeEventListener(){},OfficeSheets:{
    hasChannel:()=>true,isAuthorized:()=>true,async readChannel(channel){
      calls.push(channel);
      if(channel==='뷰티'&&(!fresh||denied))throw Object.assign(Error('access_denied'),{code:'access_denied'});
      const account={리빙:'mirca1004',뷰티:'xsangraalx',생건:'tatu1545'}[channel];
      return {blogItems:{[account]:[{account,workId:'fixture-'+account,title:channel+' 테스트 원고',draftState:'검수 대기'}]}};
    }
  }};
  const transport=()=>({active:()=>active,readAgency:async()=>{calls.push('대행');return {};}});
  const close=mountStudio(root,{win,transport});
  const groups=()=>elements(root,x=>x.getAttribute('data-studio-account'));
  const account=name=>groups().find(e=>e.getAttribute('data-studio-account')===name);
  const verify=()=>{
    assert.deepEqual(groups().map(e=>e.getAttribute('data-studio-account')),['리빙','뷰티','생건']);
    assert.deepEqual(elements(root,e=>e.tagName==='NAV')[0].children.map(x=>x.textContent),['한눈에 보기','순위 대응','발행 관리','대행']);
    assert.equal(elements(root,e=>e.className==='studio-channels').length,1);
  };
  try{
    await tick();verify();pressByText(root,'대행');assert.deepEqual(groups().map(e=>e.getAttribute('data-studio-account')),['대행']);assert.equal(calls.length,4);
    pressByText(root,'발행 관리');
    assert.match(root.textContent,/리빙 테스트 원고/);
    assert.match(root.textContent,/원장을 읽을 수 없어요/);
    pressByText(root,'한눈에 보기');verify();assert.equal(calls.length,4);
    fresh=true;pressByText(root,'원본 새로고침');await tick();
    pressByText(root,'발행 관리');
    assert.match(root.textContent,/뷰티 테스트 원고/);
    denied=true;pressByText(root,'원본 새로고침');await tick();
    assert.doesNotMatch(root.textContent,/뷰티 테스트 원고/);
    assert.match(root.textContent,/리빙 테스트 원고/);
    active=false;pressByText(root,'한눈에 보기');assert.equal(groups().length,0);
  }finally{close();}
});


test('disconnected studio shows one prompt, ranking only offers supported channels',async()=>{
  const {doc,root}=createDom();
  let connected=false;
  const win={document:doc,addEventListener(){},removeEventListener(){},OfficeSheets:{
    hasChannel:()=>true,isAuthorized:()=>connected,readChannel:async()=>({})
  }};
  const close=mountStudio(root,{win,transport:()=>({active:()=>true})});
  try{
    await tick();
    assert.match(root.textContent,/Google Sheets를 연결/);
    assert.equal(elements(root,e=>e.getAttribute('data-studio-account')).length,0);
    connected=true;
    pressByText(root,'한눈에 보기');
    pressByText(root,'교육');
    assert.doesNotMatch(root.textContent,/CRM 관리/);
    pressByText(root,'순위 대응');
    const bar=elements(root,e=>e.className==='studio-channels')[0];
    assert.deepEqual(bar.children.map(e=>e.textContent),['전체','리빙','뷰티']);
    assert.equal(bar.children[0].getAttribute('aria-pressed'),'true');
  }finally{close();}
});
