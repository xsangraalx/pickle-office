import test from 'node:test';
import assert from 'node:assert/strict';
import {classify} from '../../modules/studio/workboard.mjs';
import {mainSchedule} from '../../modules/studio/panel.mjs';
const work=(state,extra={})=>classify({state,schedules:[],...extra});

test('일반 원고는 발행 화면과 완료로 이동하고 인스타 작업이 생기지 않는다',()=>{
  for(const state of ['발행 예정','발행 준비 완료']){
    assert.equal(work(state).index,3);
    assert.equal(work(state).follow.length,0);
  }
  assert.equal(work('발행 완료').bucket,'완료');
  assert.equal(work('자료 대기').index,0);
  assert.equal(work('발행 준비 완료',{stock:true}).bucket,'재고');
  assert.equal(work('검수 완료',{publishRequested:true}).bucket,'진행 대상');
  assert.equal(work('보류').bucket,'보류');
  assert.deepEqual(work('작성 중',{kind:'키챌 · CRM'}).tags,['키챌','CRM']);
});
test('공구 원고는 인스타와 인포크가 동시에 남아도 하나로 집계',()=>{
  const flags={kind:'공동구매',carouselDone:true,inpockRequired:true};
  const row=()=>work('발행 완료',flags);
  assert.equal(row().state,'잔여 2개');
  assert.equal(row().index,4);
  flags.insta='https://www.instagram.com/p/example/';
  assert.equal(row().state,'잔여 1개');
  flags.inpockDone=true;
  assert.equal(row().bucket,'완료');
});
test('지난 발행 일정도 예약이라고 숨기지 않고 오늘 마감은 한국시간 자정까지 유효',()=>{
  const now=Date.parse('2026-12-22T10:00:00+09:00');
  const check=date=>mainSchedule({state:'발행 예정',schedules:[{kind:'발행',date}]},now);
  assert.equal(check('2026-12-21').tone,'over');
  assert.equal(check('2026-12-22').tone,'ok');
  assert.equal(mainSchedule({schedules:[]},now).text,'미정');
});
