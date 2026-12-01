#!/usr/bin/env node
/**
 * DATA-06 | private Mandalart validation helper (local only)
 *
 * Reads an approved private dataset from a path given on the command line or in
 * MANDALART_PRIVATE_JSON, validates it and prints a summary of COUNTS only.
 * It never prints goal titles, targets, actual values or source identifiers,
 * so the output is safe for a local console and for a task report.
 *
 * Usage:
 *   node scripts/mandalart/validate-private.mjs <path> [--public] [--now=ISO]
 *
 * The private dataset itself is never copied into this repository.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  validateDataset,
  buildLifePlannerView,
  createPublicView,
  DATA_INTEGRATION
} from '../../modules/data/mandalart.mjs';

function usage(message) {
  console.error(message);
  console.error('Usage: node scripts/mandalart/validate-private.mjs <path> [--public] [--now=ISO]');
  process.exit(2);
}

const args = process.argv.slice(2);
const filePath = args.find(argument => !argument.startsWith('--'));
if (!filePath) {
  usage('PRIVATE_JSON_PATH_REQUIRED');
}
const nowArgument = args.find(argument => argument.startsWith('--now='));
const now = nowArgument ? Date.parse(nowArgument.slice('--now='.length)) : Date.now();
if (!Number.isFinite(now)) {
  usage('INVALID_CLOCK');
}
const publicOnly = args.includes('--public');
const expectedHashArgument = args.find(argument => argument.startsWith('--sha256='));
const expectedHash = expectedHashArgument
  ? expectedHashArgument.slice('--sha256='.length).trim().toLowerCase()
  : null;

let bytes;
let raw;
try {
  bytes = fs.readFileSync(path.resolve(filePath));
  raw = JSON.parse(bytes.toString('utf8'));
} catch (error) {
  console.log(JSON.stringify({ ok: false, code: 'DATASET_UNREADABLE' }));
  process.exit(1);
}
const datasetSha256 = crypto.createHash('sha256').update(bytes).digest('hex');
if (expectedHash && expectedHash !== datasetSha256) {
  console.log(JSON.stringify({
    ok: false,
    code: 'DATASET_HASH_MISMATCH',
    datasetSha256
  }));
  process.exit(1);
}

const report = validateDataset(raw);
if (!report.ok) {
  console.log(JSON.stringify({
    ok: false,
    code: 'DATASET_INVALID',
    errors: report.errors.slice(0, 10)
  }, null, 2));
  process.exit(1);
}

const view = buildLifePlannerView(raw, { now });
const summary = {
  ok: true,
  task: view.task,
  year: view.year,
  datasetVersion: view.datasetVersion,
  datasetSha256,
  hashVerified: expectedHash ? expectedHash === datasetSha256 : null,
  approval: view.approval,
  integrity: report.stats,
  warnings: report.warnings.length,
  warningCodes: [...new Set(report.warnings.map(item => item.code))],
  grid: {
    rows: view.grid.rows.length,
    goalCells: view.grid.rows.flat().filter(cell => cell.kind === 'goal').length,
    areaBlocks: view.grid.blocks.length
  },
  dataIntegration: view.dataIntegration,
  sources: view.sources.reduce((tally, source) => {
    tally[source.status] = (tally[source.status] ?? 0) + 1;
    return tally;
  }, {}),
  progress: {
    measuredGoals: view.overall.measuredGoals,
    eligibleGoals: view.overall.eligibleGoals,
    excludedStretchGoals: view.overall.excludedStretchGoals,
    score: view.overall.score,
    coverage: view.overall.coverage,
    verifiedCoverage: view.overall.verifiedCoverage
  },
  goalStatusCounts: view.goals.reduce((tally, goal) => {
    tally[goal.status] = (tally[goal.status] ?? 0) + 1;
    return tally;
  }, {})
};

if (publicOnly) {
  console.log(JSON.stringify(createPublicView(view), null, 2));
} else {
  console.log(JSON.stringify({
    ...summary,
    publicViewSafe: createPublicView(view).goalCount === view.goals.length,
    notConnected: view.dataIntegration === DATA_INTEGRATION.NOT_CONNECTED
  }, null, 2));
}
