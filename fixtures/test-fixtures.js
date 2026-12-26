'use strict';

const fs = require('fs');
const path = require('path');
const base = require('@playwright/test');

const { LoginPage } = require('../pages/LoginPage');
const { InventoryPage } = require('../pages/InventoryPage');
const { CartPage } = require('../pages/CartPage');
const { CheckoutPage } = require('../pages/CheckoutPage');
const { ConfirmationPage } = require('../pages/ConfirmationPage');
const { paths } = require('../utils/testData');

/**
 * Page objects are injected so specs carry no wiring.
 */

function toFileNameSafe(value) {
  return value
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 80);
}

/** Milliseconds included so two failures in the same second cannot collide. */
function artifactTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}` +
    `-${String(date.getMilliseconds()).padStart(3, '0')}`
  );
}

const test = base.test.extend({
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },

  inventoryPage: async ({ page }, use) => {
    await use(new InventoryPage(page));
  },

  cartPage: async ({ page }, use) => {
    await use(new CartPage(page));
  },

  checkoutPage: async ({ page }, use) => {
    await use(new CheckoutPage(page));
  },

  confirmationPage: async ({ page }, use) => {
    await use(new ConfirmationPage(page));
  },

  /**
   * Playwright's own `screenshot: 'only-on-failure'` already attaches a
   * screenshot to the report. This additionally writes a copy to a stable
   * screenshots/ directory, because artifacts buried in hashed test-results/
   * folders are awkward to submit and review.
   *
   * Runs during teardown while the page is still open, so it captures the exact
   * state at the point of failure. One file per attempt makes flaky-versus-
   * deterministic failures obvious at a glance.
   */
  captureFailureEvidence: [
    async ({ page }, use, testInfo) => {
      await use();

      const testFailed = testInfo.status !== testInfo.expectedStatus;
      if (!testFailed || page.isClosed()) {
        return;
      }

      try {
        fs.mkdirSync(paths.screenshots, { recursive: true });
        const fileName =
          `${toFileNameSafe(testInfo.title)}-attempt${testInfo.retry + 1}-${artifactTimestamp()}.png`;
        const filePath = path.join(paths.screenshots, fileName);

        await page.screenshot({ path: filePath, fullPage: true });
        await testInfo.attach(`failure-screenshot-attempt-${testInfo.retry + 1}`, {
          path: filePath,
          contentType: 'image/png',
        });
      } catch (screenshotError) {
        // Caught so a screenshot problem never masks the real test failure,
        // but still reported so it does not pass unnoticed.
        // eslint-disable-next-line no-console
        console.error(`Failed to capture failure screenshot: ${screenshotError.message}`);
      }
    },
    { auto: true },
  ],
});

const { expect } = base;

module.exports = { test, expect };
