import test from 'node:test';
import assert from 'node:assert/strict';
import {sheetDay,educationCalendar,dailyCompanies} from '../../modules/studio/education.mjs';
test('교육 원장 시리얼 및 날짜 표기',()=>{
  for(const value of [46361,'46361.9','2026. 12. 5.','2026년 12월 5일'])
    assert.equal(sheetDay(value),'2026-12-05');
  assert.equal(sheetDay('2026-02-30'),null);
});
test('실제 발행일 우선, 같은 날 여러 건, 예정일과 누락 분리',()=>{
  const result=educationCalendar([
    {status:'원고작성',published:46361,planned:46360,company:'A'},
    {published:'2026-12-05',company:'A'},
    {status:'발행 완료',planned:46360,company:'B'},
    {planned:46361,company:'B'}
  ]);
  assert.deepEqual(result.byDate.get('2026-12-05').map(r=>r.posted),[true,true,false]);
  assert.equal(result.byDate.size,1);
  assert.equal(result.missing,1);
  assert.deepEqual([...result.byCompany],[['B',1]]);
});
test('같은 날짜의 업체별 발행과 예정 건수',()=>{
  assert.deepEqual(dailyCompanies([{company:'미소',posted:true},{company:'스픽',posted:true},{company:'미소',posted:false}]),[
    {company:'미소',posted:1,planned:1},{company:'스픽',posted:1,planned:0}
  ]);
});
