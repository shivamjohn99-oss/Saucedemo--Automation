'use strict';

const { defineConfig, devices } = require('@playwright/test');
const { config, paths } = require('./utils/testData');

/**
 * Every tunable value comes from utils/testData.js, which reads the environment,
 * so the same configuration runs locally and in CI without edits.
 *
 * @see https://playwright.dev/docs/test-configuration
 */
module.exports = defineConfig({
  testDir: './tests',
  outputDir: paths.testResults,
  timeout: config.testTimeoutMs,

  expect: {
    timeout: config.expectTimeoutMs,
  },

  /**
   * Retries absorb transient conditions when reaching the public SauceDemo
   * instance - network latency, a slow blob download - without hiding defects:
   * a test that fails every attempt is still FAILED, and one that only passes
   * on a retry is reported as FLAKY.
   */
  retries: config.retries,

  /**
   * SauceDemo keeps cart state per account and every test shares the same demo
   * account, so parallel execution would make cart assertions non-deterministic.
   */
  workers: 1,
  fullyParallel: false,

  forbidOnly: Boolean(process.env.CI),

  reporter: [
    ['list'],
    ['html', { outputFolder: paths.htmlReport, open: 'never' }],
    ['json', { outputFile: paths.jsonReport }],
    ['junit', { outputFile: paths.junitReport }],
  ],

  use: {
    baseURL: config.baseUrl,
    headless: config.headless,

    /** SauceDemo exposes stable data-test hooks, so getByTestId targets them. */
    testIdAttribute: 'data-test',

    /** The confirmation page delivers its order PDF as a blob download. */
    acceptDownloads: true,

    actionTimeout: config.actionTimeoutMs,
    navigationTimeout: config.actionTimeoutMs * 2,

    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'on-first-retry',

    viewport: { width: 1440, height: 900 },
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
