import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOwnerSheetReader} from '../../modules/sheets/owner-sheet-reader.mjs';
const target='fixture-blog-ledger-one',groupbuy="'3. 공동구매'!X3:X", principal='owner';
test('extra groupbuy source is exactly scoped and unformatted reads do not corrupt the formatted cache',async()=>{
  const urls=[];
  const reader=createOwnerSheetReader({getPrincipal:()=>principal,allowlist:{},extraAllowed:(p,id,r)=>p===principal&&id===target&&r===groupbuy,
     initTokenClient:args=>({requestAccessToken:()=>args.callback({scope:args.scope,expires_in:3600,access_token:'test-only'})}),
     fetchImpl:async(url,opts)=>{assert.equal(opts.credentials,'omit');urls.push(new URL(url));return Response.json({spreadsheetId:target,valueRanges:[{values:[[123]]}]});}});
  await reader.authorize(principal);
  await reader.readRanges({principal,spreadsheetId:target,ranges:[groupbuy]});
  await reader.readRanges({principal,spreadsheetId:target,ranges:[groupbuy],render:'UNFORMATTED_VALUE'});
  await reader.readRanges({principal,spreadsheetId:target,ranges:[groupbuy],render:'UNFORMATTED_VALUE'});
  assert.deepEqual(urls.map(u=>u.searchParams.get('valueRenderOption')),['FORMATTED_VALUE','UNFORMATTED_VALUE']);
  assert.throws(()=>reader.readRanges({principal,spreadsheetId:target,ranges:['Other!A1:Z1000']}),/range_not_allowed/);
  assert.throws(()=>reader.readRanges({principal,spreadsheetId:'fake-source-another',ranges:[groupbuy]}),/range_not_allowed/);
  assert.throws(()=>reader.readRanges({principal:'guest',spreadsheetId:target,ranges:[groupbuy]}),/owner_required/);
});
