#!/usr/bin/env node
'use strict';

/**
 * Runs the deliberate-failure demonstration.
 *
 * A Node wrapper rather than an inline environment assignment in package.json,
 * so the command behaves identically on Windows, macOS and Linux without a
 * cross-env dependency.
 */

const { spawnSync } = require('child_process');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');

// Written to evidence/ so proving the failure path does not overwrite the
// passing report produced by `npm test`. Failure screenshots still land in the
// usual screenshots/ directory.
const evidenceReportDir = path.join(projectRoot, 'evidence', 'failure-demo-report');
const evidenceOutputDir = path.join(projectRoot, 'evidence', 'failure-demo-artifacts');

console.log('Running the deliberate-failure demonstration.');
console.log('A FAILED result is the expected outcome: it proves retries and');
console.log('failure screenshots work.\n');
console.log(`  failure screenshots -> ${path.join(projectRoot, 'screenshots')}`);
console.log(`  HTML report         -> ${evidenceReportDir}`);
console.log(`  traces and videos   -> ${evidenceOutputDir}\n`);

// Invoked through the current Node executable because `npx` cannot be spawned
// directly on Windows without a shell.
const playwrightCli = require.resolve('@playwright/test/cli');

const result = spawnSync(
  process.execPath,
  [playwrightCli, 'test', 'tests/failure-artifacts.demo.spec.js', `--output=${evidenceOutputDir}`],
  {
    cwd: projectRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      DEMO_FAILURE: '1',
      PLAYWRIGHT_HTML_OUTPUT_DIR: evidenceReportDir,
      JSON_REPORT_FILE: path.join(evidenceOutputDir, 'test-results.json'),
      JUNIT_REPORT_FILE: path.join(evidenceOutputDir, 'junit-results.xml'),
    },
  },
);

if (result.error) {
  console.error(`Could not start Playwright: ${result.error.message}`);
  process.exit(1);
}

console.log(
  `\nDemonstration finished with exit code ${result.status}. ` +
    'A non-zero code confirms the failure was reported, not hidden.',
);

// Exits 0 so collecting the artifacts does not break a CI pipeline; the
// Playwright output above carries the truth.
process.exit(0);
