import test from 'node:test';
import assert from 'node:assert/strict';
import {renderAgencyCalendar} from '../../modules/studio/agency-calendar.mjs';
import {createDom,elements} from './fake-dom.mjs';

test('compact daily badges count only selected categories, preserving selected-day detail',()=>{
 const {root}=createDom();
 const state={month:'2026-12',day:'2026-12-02',filter:'전체'};
 const input={
  publications:[{id:'1',date:'2026-12-01',status:'발행 예정',title:'블로그 A'},{id:'2',date:'2026-12-01',status:'예약 완료',title:'블로그 B'}],
  carrot:[{id:'3',date:'2026-12-01',status:'발행 예정',title:'당근 A'}],drafts:[]
 };
 const redraw=()=>{root.replaceChildren();renderAgencyCalendar(root,input,state,redraw);};
 const find=(name)=>elements(root,n=>n.getAttribute('aria-label')===name)[0];
 redraw();
 assert.match(root.textContent,/월간 발행 이력 · 3건/);
 assert.ok(find('이전 달'));assert.ok(find('다음 달'));
 const cell=find('2026-12-01 · 블로그 2건 · 당근 1건');
 assert.ok(cell);assert.deepEqual(elements(cell,n=>n.className.includes('agency-count')).map(n=>n.textContent),['블2','당1']);
 assert.equal(elements(cell,n=>n.className.includes('agency-item')).length,3);
 assert.ok(elements(cell,n=>n.className.includes('agency-count')).every(n=>n.getAttribute('aria-hidden')==='true'));
 cell.onclick();assert.equal(state.day,'2026-12-01');assert.match(root.textContent,/블로그 A.*블로그 B.*당근 A/);
 elements(root,n=>n.tagName==='BUTTON'&&n._text==='당근')[0].onclick();
 assert.ok(find('2026-12-01 · 당근 1건'));
 assert.equal(find('2026-12-01 · 블로그 2건 · 당근 1건'),undefined);
 find('다음 달').onclick();assert.equal(state.month,'2027-01');
 root.replaceChildren();renderAgencyCalendar(root,null,state,()=>{});
 assert.match(root.textContent,/직접 조회 미연결/);
 assert.equal(elements(root,n=>n.tagName==='BUTTON').length,0);
});
