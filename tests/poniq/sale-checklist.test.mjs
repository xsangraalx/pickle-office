import test from 'node:test';
import assert from 'node:assert/strict';
import {dueBucket,saleChecklist} from '../../modules/poniq/v5-view.mjs';
const day='2026-12-12';
const tasks=[
  {name:'before',stage:'판매 준비',owner:'담당 A',due:'2026. 12. 12.',status:'예정'},
  {name:'working',stage:'판매 준비',owner:'담당 B',due:'2026-12-10',status:'진행 중'},
  {name:'hold',stage:'광고·리뷰',owner:'담당 A',status:'보류'},
  {name:'done',stage:'판매 준비',owner:'담당 A',due:day,status:'완료'},
  {name:'canceled',stage:'판매 준비',owner:'담당 B',due:day,status:'취소'},
  {name:'manufacturing',stage:'제조·샘플',owner:'담당 A',status:'진행 중'}
];
test('판매 체크리스트는 진행 중인 판매 관련 업무만 필터링하고 완료·취소는 제외한다',()=>{
  assert.deepEqual(saleChecklist(tasks,{},day).map(t=>t.name),['before','working','hold']);
  assert.deepEqual(saleChecklist(tasks,{stage:'판매 준비',owner:'담당 B',due:'overdue',status:'진행 중'},day).map(t=>t.name),['working']);
  assert.deepEqual(saleChecklist(tasks,{status:'완료'},day),[]);
  assert.deepEqual(saleChecklist(tasks,{owner:'담당 A',due:'undated'},day).map(t=>t.name),['hold']);
  const newer=tasks.map(t=>t.name==='working'?{...t,status:'완료'}:t);
  assert.deepEqual(saleChecklist(newer,{owner:'담당 B'},day),[]);
});
test('실제 마감, 미정, 불명확 날짜를 분리',()=>{
  assert.equal(dueBucket('2026-12-12',day),'today');
  assert.equal(dueBucket('2026/12/13',day),'upcoming');
  assert.equal(dueBucket('2026-02-30',day),'unknown');
  assert.equal(dueBucket('12-12',day),'unknown');
  assert.equal(dueBucket('',day),'undated');
});
