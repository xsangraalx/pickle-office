import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDeviceConfig,configStorageKey} from './device-config.mjs';
const fixture={clientId:'123-fixture.apps.googleusercontent.com',workbookId:'dawon_fixture',launchWorkbookId:'launch_fixture',sourcingWorkbookId:'source_fixture',studioWorkbookIds:{리빙:'living_fixture'}};
test('private connection config accepts only named settings and strips secrets',()=>{
 assert.deepEqual(normalizeDeviceConfig({...fixture,clientSecret:'do not store',accessToken:'do not store'}),fixture);
 assert.throws(()=>normalizeDeviceConfig({...fixture,launchWorkbookId:fixture.workbookId}));
 assert.throws(()=>normalizeDeviceConfig({...fixture,clientId:'https://example.org'}));
 assert.throws(()=>configStorageKey(null));
 assert.notEqual(configStorageKey('one'),configStorageKey('two'));
});
