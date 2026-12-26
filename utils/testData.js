'use strict';

require('dotenv').config();

const path = require('path');

/**
 * Single source of truth for configuration and business test data.
 *
 * Nothing else reads process.env, so this framework can be pointed at another
 * environment without touching page objects or specs.
 *
 * SauceDemo is a public demo application that prints its own accepted
 * credentials on the login page, so the defaults below are documentation rather
 * than secrets. They are still wired through the environment so no real secret
 * would ever need to be committed.
 */

const PROJECT_ROOT = path.resolve(__dirname, '..');

const readEnv = (key, fallback) => {
  const value = process.env[key];
  return value === undefined || value === '' ? fallback : value;
};

const config = Object.freeze({
  baseUrl: readEnv('SAUCE_BASE_URL', 'https://www.saucedemo.com'),
  headless: readEnv('HEADLESS', 'true') !== 'false',
  retries: Number.parseInt(readEnv('RETRIES', '2'), 10),
  actionTimeoutMs: Number.parseInt(readEnv('ACTION_TIMEOUT_MS', '15000'), 10),
  expectTimeoutMs: Number.parseInt(readEnv('EXPECT_TIMEOUT_MS', '10000'), 10),
  testTimeoutMs: Number.parseInt(readEnv('TEST_TIMEOUT_MS', '120000'), 10),
});

const TEST_RESULTS_DIR = readEnv('TEST_RESULTS_DIR', path.join(PROJECT_ROOT, 'test-results'));

const paths = Object.freeze({
  projectRoot: PROJECT_ROOT,
  generatedPdfs: path.join(PROJECT_ROOT, 'generated-pdfs'),
  screenshots: path.join(PROJECT_ROOT, 'screenshots'),
  testResults: TEST_RESULTS_DIR,
  htmlReport: readEnv('PLAYWRIGHT_HTML_OUTPUT_DIR', path.join(PROJECT_ROOT, 'playwright-report')),

  // Overridable so the deliberate-failure run can write its reports elsewhere
  // instead of overwriting those of the real suite.
  jsonReport: readEnv('JSON_REPORT_FILE', path.join(TEST_RESULTS_DIR, 'test-results.json')),
  junitReport: readEnv('JUNIT_REPORT_FILE', path.join(TEST_RESULTS_DIR, 'junit-results.xml')),
});

const users = Object.freeze({
  standard: Object.freeze({
    username: readEnv('SAUCE_USERNAME', 'standard_user'),
    password: readEnv('SAUCE_PASSWORD', 'secret_sauce'),
  }),
  /** An account SauceDemo deliberately rejects; used for negative login coverage. */
  lockedOut: Object.freeze({
    username: readEnv('SAUCE_LOCKED_USERNAME', 'locked_out_user'),
    password: readEnv('SAUCE_PASSWORD', 'secret_sauce'),
  }),
});

const customer = Object.freeze({
  firstName: readEnv('CHECKOUT_FIRST_NAME', 'Test'),
  lastName: readEnv('CHECKOUT_LAST_NAME', 'User'),
  postalCode: readEnv('CHECKOUT_POSTAL_CODE', '560001'),
});

const businessRules = Object.freeze({
  expectedCartCount: 2,
  /** SauceDemo applies a flat 8% sales tax to the item total. */
  taxRate: 0.08,
  /** Rounding tolerance permitted when re-deriving tax from the subtotal. */
  taxToleranceCents: 1,
});

/** Text SauceDemo renders that the suite treats as a contract. */
const expectedText = Object.freeze({
  inventoryTitle: 'Products',
  cartTitle: 'Your Cart',
  checkoutInformationTitle: 'Checkout: Your Information',
  checkoutOverviewTitle: 'Checkout: Overview',
  checkoutCompleteTitle: 'Checkout: Complete!',
  orderConfirmationHeader: 'Thank you for your order!',
  orderConfirmationBody:
    'Your order has been dispatched, and will arrive just as fast as the pony can get there!',
  lockedOutError: 'Epic sadface: Sorry, this user has been locked out.',
});

module.exports = {
  config,
  paths,
  users,
  customer,
  businessRules,
  expectedText,
};
