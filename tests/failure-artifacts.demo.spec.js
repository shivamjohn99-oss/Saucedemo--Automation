'use strict';

const { test } = require('../fixtures/test-fixtures');
const { SORT_OPTIONS } = require('../pages/InventoryPage');
const { users } = require('../utils/testData');

/**
 * Proof that the retry and failure-evidence mechanisms work.
 *
 * Configuring those options is not evidence that they function, so this spec
 * deliberately fails to exercise them end to end: the test is attempted
 * 1 + retries times, a screenshot is written per attempt, a trace is recorded on
 * the first retry, and the final status is FAILED - proving failures are never
 * masked.
 *
 * Skipped by default so it never pollutes a normal run. Execute it with:
 *   npm run demo:failure
 */
test.describe('Failure evidence and retry demonstration', () => {
  test('DEMONSTRATION: deliberately fails to prove retries and failure screenshots work', async ({
    loginPage,
    inventoryPage,
  }, testInfo) => {
    test.skip(
      !process.env.DEMO_FAILURE,
      'Deliberate-failure demonstration. Run it with: npm run demo:failure',
    );

    // Reaching a real application state first means the captured screenshot
    // shows something meaningful rather than a blank page.
    await test.step('Reach a meaningful application state', async () => {
      await loginPage.open();
      await loginPage.login(users.standard.username, users.standard.password);
      await inventoryPage.expectLoaded();
      await inventoryPage.sortBy(SORT_OPTIONS.PRICE_LOW_TO_HIGH);

      const products = await inventoryPage.getProducts();
      const { cheapest } = inventoryPage.selectCheapestAndMostExpensive(products);
      await inventoryPage.addProductToCart(cheapest.name);
    });

    await test.step('Assert a deliberately incorrect expectation', async () => {
      testInfo.annotations.push({
        type: 'deliberate-failure',
        description: `Attempt ${testInfo.retry + 1} of ${testInfo.project.retries + 1}`,
      });

      // One product was added, so expecting 99 is wrong on purpose.
      await inventoryPage.expectCartCount(99);
    });
  });
});
