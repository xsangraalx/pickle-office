import test from 'node:test';
import assert from 'node:assert/strict';
import {groupOperations} from '../../modules/poniq/v5-view.mjs';
test('제조 업무와 물류 완료 기록을 출처 그대로 분리한다',()=>{
 const follow={stage:'제조·샘플',status:'진행 중'};
 const old={content:'확정 기록',finishedAt:'2026-12-10'};
 const untouched={content:'완료라는 단어가 있는 열린 기록',startedAt:'2026-12-12',finishedAt:' '};
 const result=groupOperations([follow,{...follow,status:'완료'},{...follow,status:'취소'},{stage:'판매 준비',status:'진행 중'}],[old,untouched]);
 assert.deepEqual(result,{followUps:[follow],checks:[untouched],done:[old]});
});
