import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SETTINGS, createFakeProvider } from './fixtures.mjs';
import {
  collectRealData,
  summarize,
  connectionsFromResults,
  writeArtifacts,
  assertPrivateOutDir,
  DEFAULT_OUT_DIR
} from '../../integration/real-data/collect.mjs';
import { CONNECTION_STATUS } from '../../integration/real-data/catalog.mjs';

let n = 0;
const test = async (name, fn) => { await fn(); n += 1; console.log('PASS', name); };
const clock = () => Date.parse('2026-12-02T09:00:00Z');

await test('collect: 10 targets with contract-mapped statuses', async () => {
  const report = await collectRealData({ provider: createFakeProvider(), config: SETTINGS, clock });
  assert.equal(report.targets.length, 10);
  const byId = Object.fromEntries(report.targets.map(target => [target.id, target]));
  assert.equal(byId.blog_automation.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(byId.crm_dashboard.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(byId.revenue_overview.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(byId.google_calendar.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(byId.investment_holdings.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(byId.mandalart_2027.status, CONNECTION_STATUS.PARTIAL);
  assert.equal(byId.roadmap_kpi.status, CONNECTION_STATUS.PARTIAL);
  assert.equal(byId.learning_hub.status, CONNECTION_STATUS.PARTIAL);
  assert.equal(byId.work_resources.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(byId.building_performance.status, CONNECTION_STATUS.PARTIAL);
});

await test('collect: observedAt comes from source modification time', async () => {
  const report = await collectRealData({ provider: createFakeProvider(), config: SETTINGS, clock });
  const blog = report.targets.find(target => target.id === 'blog_automation');
  assert.equal(blog.observedAt, '2026-12-01T23:00:00.000Z');
  assert.equal(blog.collectedAt, new Date(clock()).toISOString());
});

await test('collect: bridge gets only contract-ready sources', async () => {
  const report = await collectRealData({ provider: createFakeProvider(), config: SETTINGS, clock });
  const sources = Object.fromEntries(report.bridge.sources.map(source => [source.id, source]));
  assert.equal(sources.blog.status, 'connected');
  assert.equal(sources.crm.status, 'connected');
  assert.equal(sources.revenue.status, 'connected');
  assert.equal(sources.mandalart.status, 'not_connected');
  assert.equal(sources.kpi.status, 'not_connected');
  assert.equal(sources.learning.status, 'not_connected');
  assert.equal(sources.investment.status, 'not_connected'); // 계약상 고정
  assert.equal(report.bridge.dataStatus, 'PARTIAL');
});

await test('collect: partial maps to manual, never to connected', () => {
  const connections = connectionsFromResults([
    { id: 'blog_automation', status: CONNECTION_STATUS.PARTIAL },
    { id: 'revenue_overview', status: CONNECTION_STATUS.CONNECTED },
    { id: 'crm_dashboard', status: CONNECTION_STATUS.ERROR }
  ]);
  assert.equal(connections.blog, 'manual');
  assert.equal(connections.revenue, 'connected');
  assert.equal(connections.crm, 'error');
});

await test('collect: office adapter accepts the snapshot', async () => {
  const report = await collectRealData({ provider: createFakeProvider(), config: SETTINGS, clock });
  assert.equal(report.office.accepted, true);
  assert.equal(report.office.stage, 'apply');
  assert.equal(report.office.attempts, 1);
  assert.ok(report.office.form);
});

await test('collect: private bridge snapshot has real values in-memory', async () => {
  const report = await collectRealData({ provider: createFakeProvider(), config: SETTINGS, clock });
  const revenue = report.bridgeSnapshot.buildings.find(building => building.buildingId === 'revenue');
  assert.equal(revenue.audience, 'private');
  assert.ok(JSON.stringify(revenue).includes('SYNTH'), '브리지 비공개 스냅샷에는 실제 값이 있어야 합니다');
});

await test('collect: summary carries no values, titles or ids', async () => {
  const report = await collectRealData({ provider: createFakeProvider(), config: SETTINGS, clock });
  const summary = summarize(report);
  const text = JSON.stringify(summary);
  for (const needle of ['SYNTH_TITLE', 'SYNTH_KEYWORD', 'SYNTH PRODUCT', 'naver.me', 'SYNTH_BEAUTY_SHEET_ID']) {
    assert.ok(!text.includes(needle), needle);
  }
  assert.equal(summary.byStatus.connected, 6);
  assert.equal(summary.byStatus.partial, 4);
  assert.equal(summary.byStatus.error, 0);
  assert.equal(summary.byStatus.not_connected, 0);
});

await test('collect: no configuration -> every target not_connected, no calls', async () => {
  const provider = createFakeProvider();
  const emptyConfig = {
    sheets: { beauty_blog: null, living_blog: null, crm_dashboard: null, mandalart: null, roadmap_90d: null },
    calendar: { calendarId: 'primary', days: 7, enabled: false },
    learning: { hubPage: null, bookSource: null },
    resources: [],
    configuredSheetCount: 0,
    problems: []
  };
  const report = await collectRealData({ provider, config: emptyConfig, clock });
  assert.equal(report.targets.every(target => target.status === CONNECTION_STATUS.NOT_CONNECTED), true);
  assert.equal(report.bridge.dataStatus, 'NOT_CONNECTED');
  assert.equal(report.office.accepted, true);
  assert.equal(provider.calls.length, 0);
});

await test('collect: reader crash does not stop the run', async () => {
  const provider = createFakeProvider();
  const broken = { ...provider, calendarEvents: async () => { throw new Error('boom'); } };
  const report = await collectRealData({ provider: broken, config: SETTINGS, clock });
  const calendar = report.targets.find(target => target.id === 'google_calendar');
  assert.equal(calendar.status, CONNECTION_STATUS.ERROR);
  assert.equal(report.targets.length, 10);
});

await test('artifacts stay inside private-data', async () => {
  assert.throws(() => assertPrivateOutDir('docs'), /OUTPUT_OUTSIDE_PRIVATE_DATA/);
  assert.throws(() => assertPrivateOutDir('.'), /OUTPUT_OUTSIDE_PRIVATE_DATA/);
  const outDir = assertPrivateOutDir(DEFAULT_OUT_DIR);
  assert.ok(outDir.includes('private-data'));

  const report = await collectRealData({ provider: createFakeProvider(), config: SETTINGS, clock });
  const dir = path.join('private-data', 'real-data-test');
  const files = writeArtifacts(report, { outDir: dir, clock });
  assert.ok(fs.existsSync(files.report));
  assert.ok(fs.existsSync(files.bridge));
  assert.ok(fs.existsSync(files.latest));
  const latest = JSON.parse(fs.readFileSync(files.latest, 'utf8'));
  assert.equal(latest.targets.length, 10);
  assert.ok(!JSON.stringify(latest).includes('SYNTH_TITLE'));
  fs.rmSync(path.resolve(dir), { recursive: true, force: true });
});

console.log(`REAL-DATA-COLLECT: ALL ${n} TEST GROUPS PASSED`);
