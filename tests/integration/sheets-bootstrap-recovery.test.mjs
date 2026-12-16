import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const bootstrap = readFileSync(new URL('../../js/office-sheets-bootstrap.js', import.meta.url), 'utf8');
const index = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const village = readFileSync(new URL('../../village.html', import.meta.url), 'utf8');

test('config load retries with 1s/3s/10s backoff, including session_changed', () => {
  assert.match(bootstrap, /const RETRY_DELAYS=\[1000,3000,10000\];/);
  assert.match(bootstrap, /async function loadWithRetry\(uid\)/);
  // A 429 is respected without another request.
  assert.match(bootstrap, /failure\?\.status===429/);
});

test('session_changed falls back to the verified tab or device config', () => {
  assert.match(
    bootstrap,
    /failure\?\.code==='session_changed'\|\|failure\?\.code==='config_unavailable'\)\{\s*const previous=readVerifiedTabConfig\(uid\)\?\?readExistingDeviceConfig\(uid\);/
  );
});

test('tab cache activates first and is verified in the background', () => {
  assert.match(bootstrap, /const cached=readVerifiedTabConfig\(uid\);/);
  assert.match(bootstrap, /await verifyTabConfig\(uid,cached\);return;/);
  assert.match(bootstrap, /await activate\(uid,saved\.config,'ready',\{force:true\}\);/);
});

test('same-user auth re-emits keep the revision, even before first verification', () => {
  assert.match(bootstrap, /const previousUid=verified\?\.uid\?\?configOwner\?\?lastAuthUid;/);
  assert.match(bootstrap, /if\(!village&&user&&verified\?\.uid!==user\.uid\)\{/);
});

test('failure diagnostics record code and attempt only', () => {
  assert.match(bootstrap, /window\.OfficeSheetsBootstrapDiagnostic=entry;/);
  assert.doesNotMatch(bootstrap, /OfficeSheetsBootstrapDiagnostic=\{[^}]*uid/);
});

test('pages load the recovery bootstrap build, not a cached copy', () => {
  for (const html of [index, village]) {
    assert.match(html, /office-sheets-bootstrap\.js\?v=20261216-bootstrap-recovery/);
    assert.doesNotMatch(html, /office-sheets-bootstrap\.js\?v=20261215-ranking/);
  }
});
