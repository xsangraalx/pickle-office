import assert from 'node:assert/strict';
import test from 'node:test';
import {createReviewRequest, parseReviewResponse, createReviewSession} from '../../modules/reviews/review-deadlines.mjs';

const request = createReviewRequest('fixture-only');
const contract = {tabIds:{product:1, visit:2}, verifiedSheetDate:'2026-12-09', asOfKstDate:'2026-12-09'};
const response = () => ({
  spreadsheetId:request.spreadsheetId,
  valueRanges:[
    [['채널'],['Instagram'],['뷰티'],['리빙'],['뷰티'],['뷰티'],['뷰티']],
    [['작성','마감','보고'],['원고 완료','12/13(일)','사진 완료'],[46365,46369,46364],['사진 완료','2026-12-13','완료'],
     ['완료','2026-12-15','완료'],[46366,'2026-12-15',46364],[0,'2026-12-15',46364]],
    [['체험단','제품명'],['Platform','Product #12'],['Platform','Product #12'],['Platform','Product #12'],
     ['Platform','Product sample'],['Platform','Product sample'],['Platform','Product sample']],
    [['채널'],['Instagram'],['Instagram']],
    [['방문','마감','작성','보고일','체험단','업체명'],
     ['2026-12-10','12/16(수)','','','Platform','Venue'],
     ['2026-12-10','12/16(수)','','','Platform','Venue']],
  ].map((values,i) => ({range:request.ranges[i], majorDimension:'ROWS', values}))
});

test('one batch with only five disjoint workbook ranges', () => {
  const url = new URL(request.path, 'https://example.test');
  assert.deepEqual(url.searchParams.getAll('ranges'), [
    "'1. 제품'!C4:C504","'1. 제품'!F4:H504","'1. 제품'!J4:K504",
    "'2. 방문'!C4:C504","'2. 방문'!E4:J504"
  ]);
  assert.equal(url.searchParams.get('valueRenderOption'),'UNFORMATTED_VALUE');
  assert.equal(url.searchParams.get('dateTimeRenderOption'),'SERIAL_NUMBER');
});
test('two final fields required, skips true completion, not photo, future or zero', () => {
  const rows = parseReviewResponse(response(), request, contract);
  assert.deepEqual(rows.filter(r=>r.kind==='product').map(r=>r.rowNumber),[5,7,9,10]);
  assert.equal(rows[0].channel,'Instagram');
  assert.equal(rows[0].due.state,'year_unknown');
  assert.equal(rows[0].due.value,null);
  assert.equal(rows[0].due.anchoredHint,'2026-12-13');
  assert.equal(rows[1].due.value,'2026-12-13');
  assert.throws(() => parseReviewResponse(response(), request, {...contract, finalDraft:['원고 완료']}));
});
test('same ticket not collapsed, exact identity fallback marked row-sensitive', () => {
  const rows = parseReviewResponse(response(), request, contract);
  const visits = rows.filter(r=>r.kind==='visit');
  assert.equal(visits.length,2);
  assert.notEqual(visits[0].markId,visits[1].markId);
  assert.ok(visits.every(r=>r.markRowSensitive));
  assert.notEqual(rows[0].markId,rows[1].markId);
});
test('malformed partial, mismatched header, missing expected range and saturated bound fail', () => {
  for (const mutate of [
    x=>x.valueRanges.pop(),
    x=>x.valueRanges[0].values[0][0]='other',
    x=>x.valueRanges[2].values.pop(),
    x=>x.valueRanges[0].values.length=501,
    x=>x.valueRanges[3].values=[['채널']],
    x=>x.valueRanges[3].range=x.valueRanges[0].range,
    x=>x.spreadsheetId='other'
  ]) {
    const raw=response(); mutate(raw);
    assert.throws(()=>parseReviewResponse(raw,request,contract),/invalid_review_source/);
  }
});
test('short trailing cells and out-of-order response ranges preserve positions', () => {
  const raw=response();
  raw.valueRanges[1].values[1]=['원고 완료'];
  raw.valueRanges.reverse();
  assert.equal(parseReviewResponse(raw,request,contract)[0].due.state,'missing');
});
test('mismatched weekday loses partial hint and explicit inconsistent dates invalid', () => {
  const raw=response();
  raw.valueRanges[1].values[1][1]='12/13(월)';
  raw.valueRanges[1].values[3][1]='2026-12-13(월)';
  const rows=parseReviewResponse(raw,request,contract);
  assert.equal(rows[0].due.anchoredHint,undefined);
  assert.equal(rows[1].due.state,'invalid');
});
test('navigation returns cached data, explicit concurrent refresh coalesces; failure preserves snapshot', async () => {
  let n=0, shouldFail=false, clock=100;
  const cache=createReviewSession({now:()=>clock, transport:async()=>{n++; if (shouldFail) throw Error('private'); return response();}});
  assert.equal((await cache.refresh(request,contract)).status,'owner_required');
  cache.setAuth('fixture owner A');
  const [one,two]=await Promise.all([cache.refresh(request,contract,{force:true}),cache.refresh(request,contract,{force:true})]);
  assert.equal(n,1); assert.equal(one.observedAt,100); assert.deepEqual(one,two);
  clock=200; shouldFail=true;
  assert.equal((await cache.refresh(request,contract)).observedAt,100);
  assert.equal(n,1);
  const failed=await cache.refresh(request,contract,{force:true});
  assert.equal(n,2); assert.equal(failed.status,'refresh_failed'); assert.equal(failed.observedAt,100);
  assert.deepEqual(failed.rows,one.rows);
  cache.setAuth(null);
  assert.equal(cache.read().rows,null);
});
test('auth change cancels old-generation successful return without exposing data', async () => {
  let resolve;
  const cache=createReviewSession({transport:()=>new Promise(r=>{resolve=r;})});
  cache.setAuth('fixture owner A');
  const p=cache.refresh(request,contract);
  cache.setAuth('fixture owner B');
  resolve(response());
  assert.equal((await p).status,'discarded');
  assert.equal(cache.read().rows,null);
});
test('synchronously throwing transport does not strand pending state', async () => {
  let n=0;
  const cache=createReviewSession({transport:()=>{ if (++n===1) throw Error('private'); return response(); }});
  cache.setAuth('fixture owner A');
  assert.equal((await cache.refresh(request,contract)).status,'refresh_failed');
  assert.equal((await cache.refresh(request,contract)).status,'ready');
});
