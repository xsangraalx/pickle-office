import test from 'node:test';
import assert from 'node:assert/strict';
import {channelView,blogItems} from '../../modules/studio/source.mjs';
test('original five-day publication evidence takes precedence over delayed legacy feed including unknown',()=>{
const acct='xsangraalx',now=Date.UTC(2026,11,11,4),day='2026-12-10';
const base={feedThrough:'2026-12-09',publicationDays:{[acct]:[{date:day,count:12}]}};
assert.equal(channelView(base,'뷰티',now).days.at(-1).published,null);
const actual={...base,publicationEvidence:{[acct]:{rows:[{date:day,count:3}]}}};
assert.equal(channelView(actual,'뷰티',now).days.at(-1).published,3);
const absent={...actual,feedThrough:'2026-12-11',publicationEvidence:{[acct]:{rows:[{date:day,count:null}]}}};
assert.equal(channelView(absent,'뷰티',now).days.at(-1).published,null);
});
test('legacy rank draft cannot overwrite a confirmed item from source',()=>{
const raw={publicationEvidence:{xsangraalx:{rows:[]}},blogItems:{xsangraalx:[{account:'xsangraalx',workId:'FIXTURE-1',title:'current',draftState:'검수 대기'}]}};
const view={rows:[{item:{account:'xsangraalx',workId:'FIXTURE-1',title:'old',draftState:'작성 중'}}],recovered:[]};
assert.equal(blogItems(raw,'뷰티',view)[0].title,'current');
});
