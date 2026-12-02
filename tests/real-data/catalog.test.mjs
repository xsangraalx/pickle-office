import assert from 'node:assert/strict';
import { TARGETS, TARGET_IDS, CONNECTION_STATUS, REASON, assertCatalogIntegrity, targetsForBuilding, contractSourceOf } from '../../integration/real-data/catalog.mjs';
import { BUILDING_IDS } from '../../contracts/shared-contract.mjs';
import { isDocumentId, loadSourceConfig, missingConfigurationFor } from '../../integration/real-data/config.mjs';

let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('PASS', name); };

test('10 targets', () => assert.equal(TARGETS.length, 10));
test('target ids unique', () => assert.equal(new Set(TARGET_IDS).size, 10));
test('catalog integrity', () => {
  const result = assertCatalogIntegrity();
  assert.equal(result.ok, true, JSON.stringify(result.problems));
});
test('contract sources are bridge source ids', () => {
  const allowed = ['blog', 'crm', 'revenue', 'mandalart', 'kpi', 'learning', 'investment'];
  for (const source of TARGETS.map(t => t.contractSource).filter(Boolean)) assert.ok(allowed.includes(source));
});
test('status vocabulary is the contract 4', () => {
  assert.deepEqual(Object.values(CONNECTION_STATUS).sort(), ['connected', 'error', 'not_connected', 'partial']);
});
test('every building has at least one target', () => {
  for (const buildingId of BUILDING_IDS) assert.ok(targetsForBuilding(buildingId).length > 0, buildingId);
});
test('unknown target has no contract source', () => {
  assert.equal(contractSourceOf('nope'), null);
  assert.equal(contractSourceOf('blog_automation'), 'blog');
});
test('reason codes are fixed strings', () => {
  for (const value of Object.values(REASON)) assert.match(value, /^[A-Z][A-Z0-9_]+$/);
});
test('document id guard', () => {
  assert.equal(isDocumentId('a'.repeat(40)), true);
  assert.equal(isDocumentId('https://docs.google.com/spreadsheets/d/x'), false);
  assert.equal(isDocumentId('<PLACEHOLDER>'), false);
  assert.equal(isDocumentId(''), false);
});
test('example config has no real ids', () => {
  const config = loadSourceConfig({ configPath: 'integration/real-data/sources.example.json', env: {} });
  assert.equal(config.configuredSheetCount, 0);
  assert.equal(config.problems.length, 0);
  assert.equal(config.calendar.days, 7);
});
test('env overrides file and validates', () => {
  const config = loadSourceConfig({
    configPath: 'integration/real-data/sources.example.json',
    env: { RD_SHEET_MANDALART: 'b'.repeat(40) }
  });
  assert.equal(config.sheets.mandalart, 'b'.repeat(40));
  assert.equal(config.configuredSheetCount, 1);
});
test('invalid id is reported not used', () => {
  const config = loadSourceConfig({ inline: { sheets: { mandalart: 'https://docs.google.com/x' } }, env: {} });
  assert.equal(config.sheets.mandalart, null);
  assert.equal(config.problems[0].code, 'INVALID_SHEET_ID');
});
test('missing configuration reason', () => {
  const empty = loadSourceConfig({ inline: {}, env: {} });
  assert.deepEqual(missingConfigurationFor('blog_automation', empty).missing, ['beauty_blog', 'living_blog']);
  assert.equal(missingConfigurationFor('blog_automation', empty).reason, REASON.SOURCE_NOT_CONFIGURED);
  assert.equal(missingConfigurationFor('google_calendar', empty).reason, REASON.OK);
});
test('resources are validated', () => {
  const config = loadSourceConfig({
    inline: { resources: [{ label: 'x', provider: 'drive', ref: 'r' }, { label: 'bad', provider: 'ftp', ref: 'r' }] },
    env: {}
  });
  assert.equal(config.resources.length, 1);
  assert.equal(config.problems[0].code, 'INVALID_RESOURCE');
});

console.log(`REAL-DATA-CATALOG: ALL ${n} TEST GROUPS PASSED`);
