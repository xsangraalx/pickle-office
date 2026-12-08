import test from 'node:test';
import assert from 'node:assert/strict';
import {freshnessView,buildStudioRaw,kstStamp,sheetLinks} from '../../modules/studio/page-source.mjs';
import {freshnessChip,mountStudio} from '../../modules/studio/panel.mjs';
import {channelView} from '../../modules/studio/source.mjs';
import {createDom,pressByText,tick} from './fake-dom.mjs';

const NOW=Date.UTC(2040,3,16);
const fixtureTime=days=>new Date(NOW-days*86400000).toISOString();
const sns={generated_at:fixtureTime(1),channel_board:{as_of:{feed:fixtureTime(3)}}};
const raw=buildStudioRaw({sns,now:NOW});

test('SNS build cannot establish a sheet observation',()=>{
  for(const office of [null,{}, {generated_at:'invalid'}]){
    const fresh=freshnessView(sns,office);
    assert.equal(fresh.sheetAt,undefined);
    assert.equal(fresh.feedAt,kstStamp(fixtureTime(3)));
    const chip=freshnessChip(fresh);
    assert.match(chip.text,/시트 미확인/);
    assert.match(chip.title,/시트 점검 미확인/);
    const buildOnly=buildStudioRaw({sns:{generated_at:fixtureTime(1)},office,now:NOW});
    assert.equal(buildOnly.freshness,null);
    assert.match(freshnessChip(buildOnly.freshness,{observedAt:buildOnly.observedAt}).text,/미확인/);
  }
});
test('source dates stay independent and stale publication slots remain unknown',()=>{
  const fresh=freshnessView(sns,{generated_at:fixtureTime(4)});
  assert.equal(fresh.sheetAt,kstStamp(fixtureTime(4)));
  assert.notEqual(fresh.sheetAt,fresh.feedAt);
  const view=channelView(raw,'리빙',NOW);
  const synthetic=view.days.map(d=>({date:d.date,count:0}));
  const account=view.account;
  const days=channelView({...raw,publicationDays:{[account]:synthetic}},'리빙',NOW).days;
  assert.deepEqual(days.map(d=>d.published),[0,0,0,null,null]);
});
test('source links use synthetic document and tab keys',()=>{
  const id='synthetic_document_key_only';
  const gid=2**20+3;
  const links=sheetLinks({links:{sheets:{fixture:{id,label:'fixture',tabs:[{gid,name:'fixture-tab'}]}}}});
  assert.equal(links.fixture.url,new URL('/spreadsheets/d/'+id+'/edit#gid='+gid,'https://docs.google.com').href);
  assert.equal(sheetLinks({links:{sheets:{fixture:{id:'invalid!'}}}}),null);
});
test('manual refresh retries once after failure, suppresses double click and stops after revocation', async()=>{
  const {doc,root}=createDom();
  const win={document:doc,addEventListener(){},removeEventListener(){}};
  let calls=0,active=true;
  const cleanup=mountStudio(root,{win,now:NOW,transport:()=>({active:()=>active,read:async()=>{
    if(++calls===1)throw Error('fixture offline');
    return raw;
  }})});
  await tick();
  assert.match(root.textContent,/원본 조회 불가/);
  const button=pressByText(root,'원본 새로고침');
  button.onclick();
  await tick();
  assert.equal(calls,2);
  assert.match(root.textContent,/시트 미확인/);
  active=false;
  button.onclick();
  await tick();
  assert.equal(calls,2);
  cleanup();
});

test('invalid observation timestamps stay unknown',()=>{
  for(const value of [null,'','invalid','2040-02-31'])assert.equal(kstStamp(value),null);
  assert.equal(kstStamp('2040-04-16'),'04-16 --:--');
  assert.equal(kstStamp('2040-04-16T00:00Z'),'04-16 09:00');
});
test('samples keep their own source label',()=>{
  assert.match(freshnessChip(raw.freshness,{sample:true}).text,/합성 데모/);
});
test('missing feed keeps confirmed positive slots in a closed week',()=>{
  const baseline=channelView(raw,'리빙',NOW);
  const counts=baseline.days.map(({date},i)=>({date,count:i%2}));
  const view=channelView({...raw,feedThrough:null,weekEnd:fixtureTime(1).slice(0,10),
    publicationDays:{[baseline.account]:counts}},'리빙',NOW);
  assert.deepEqual(view.days.map(d=>d.published),[null,1,null,1,null]);
});
test('existing link shape and unconfirmed sheet time survive missing office metadata',()=>{
  const url='https://docs.google.com/spreadsheets/d/synthetic_document_key_only/edit';
  assert.equal(sheetLinks({links:{sheets:{fixture:{url}}}}).fixture.url,url);
  const office={manuscripts:{series:[{name:'fixture',channel:'리빙'}]}};
  const data=buildStudioRaw({sns,office,now:NOW});
  assert.equal(data.manuscripts.asOf,null);
  assert.match(freshnessChip(data.freshness).text,/시트 미확인/);
});

test('agency selects its own observation and each supplied sheet tab opens the matching document',async()=>{
  const {mergeStudioNodes}=await import('../../modules/studio/page-source.mjs');
  const agency={version:1,rows:[],observedAt:fixtureTime(5)};
  const office={links:{sheets:{example:{id:'synthetic_document_alpha',url:'https://docs.google.com/spreadsheets/d/synthetic_document_beta/edit',tabs:[
    {gid:0,name:'alpha'},{gid:1,name:'beta'}
  ]}}}};
  let stamp=agency.observedAt;
  const {doc,root}=createDom();
  const win={document:doc,addEventListener(){},removeEventListener(){}};
  const read=async()=>buildStudioRaw({office,sns,studio:mergeStudioNodes({daangn:{...agency,observedAt:stamp}},null)});
  const cleanup=mountStudio(root,{win,transport:()=>({active:()=>true,read})});
  await tick();
  const {elements}=await import('./fake-dom.mjs');
  const urls=elements(root,el=>el.tagName==='A').map(el=>el.href);
  assert.ok([0,1].every(gid=>urls.includes('https://docs.google.com/spreadsheets/d/synthetic_document_alpha/edit#gid='+gid)));
  pressByText(root,'대행');
  assert.ok(root.textContent.includes('대행 원본 갱신 · '+kstStamp(stamp)));
  stamp=null;
  pressByText(root,'원본 새로고침');await tick();
  assert.ok(root.textContent.includes('대행 원본 갱신 · 미확인'));
  cleanup();
});
