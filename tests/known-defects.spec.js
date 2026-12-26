'use strict';

const { test, expect } = require('../fixtures/test-fixtures');
const { SORT_OPTIONS } = require('../pages/InventoryPage');
const { users, customer } = require('../utils/testData');
const { isWellFormedCurrency, extractCurrencyToken, parseMoneyToCents } = require('../utils/money');

/**
 * Characterization tests pinning defects found in SauceDemo.
 *
 * Playwright's `test.fail()` was deliberately avoided: it passes when the test
 * fails for ANY reason, including a broken locator during setup, which would
 * mask an unrelated regression. Asserting the exact defective symptom instead
 * makes the test deterministic - it passes only while the defect is present
 * with precisely this symptom, and fails loudly if the application is fixed or
 * if anything else in the journey breaks.
 */
test.describe('Known SauceDemo application defects', () => {
  /**
   * KNOWN DEFECT - the checkout overview renders an unrounded floating point
   * item total:
   *
   *   Expected: "Item total: $57.98"
   *   Actual:   "Item total: $57.980000000000004"
   *
   * The application sums line item prices as IEEE-754 doubles and prints the
   * result without rounding to two decimal places. Presentation only: tax and
   * total are formatted correctly and the arithmetic is right, which is why the
   * main purchase flow - which normalises to integer cents - passes.
   */
  test('KNOWN DEFECT: checkout overview renders an unrounded floating point item total', async ({
    loginPage,
    inventoryPage,
    cartPage,
    checkoutPage,
  }, testInfo) => {
    let selection;

    await test.step('Reach the checkout overview with two products', async () => {
      await loginPage.open();
      await loginPage.login(users.standard.username, users.standard.password);
      await inventoryPage.expectLoaded();

      await inventoryPage.sortBy(SORT_OPTIONS.PRICE_LOW_TO_HIGH);
      const products = await inventoryPage.getProducts();
      inventoryPage.assertSortedByPriceAscending(products);
      selection = inventoryPage.selectCheapestAndMostExpensive(products);
      await inventoryPage.addProductsToCart([selection.cheapest.name, selection.mostExpensive.name]);

      await inventoryPage.openCart();
      await cartPage.expectLoaded();
      await cartPage.proceedToCheckout();
      await checkoutPage.expectInformationStepLoaded();
      await checkoutPage.fillCustomerInformation(customer);
      await checkoutPage.continueToOverview();
    });

    await test.step('Characterise the item total formatting defect', async () => {
      const order = await checkoutPage.captureOrderSummary(customer);
      const displayedSubtotal = extractCurrencyToken(order.subtotalText);
      const { cheapest, mostExpensive } = selection;

      // The defect only manifests for price pairs whose IEEE-754 sum carries
      // more than two decimals. 7.99 + 49.99 does; 15.99 + 29.99 does not.
      // Without this guard a catalogue price change would fail the assertion
      // below and be misread as "SauceDemo has fixed the defect".
      const naiveFloatSum = cheapest.priceCents / 100 + mostExpensive.priceCents / 100;
      const floatSumIsNoisy = (String(naiveFloatSum).split('.')[1] ?? '').length > 2;
      test.skip(
        !floatSumIsNoisy,
        `Defect not reproducible with the current catalogue prices: ` +
          `${cheapest.priceCents / 100} + ${mostExpensive.priceCents / 100} = ${naiveFloatSum}, ` +
          `which carries no floating point noise. This says nothing about whether the ` +
          `defect is fixed - only that these two prices cannot expose it.`,
      );

      testInfo.annotations.push({
        type: 'known-defect',
        description:
          `Checkout overview item total is not rounded for display. ` +
          `Application rendered "${order.subtotalText}" ` +
          `(currency token "${displayedSubtotal}"); expected "$57.98"-style formatting.`,
      });

      // Confirms the defect is limited to presentation and the arithmetic is sound.
      expect(
        parseMoneyToCents(displayedSubtotal),
        'The underlying item total value should be correct once normalised to cents',
      ).toBe(cheapest.priceCents + mostExpensive.priceCents);

      // Isolates the defect to the item total rather than currency formatting
      // in general.
      expect(
        isWellFormedCurrency(extractCurrencyToken(order.taxText)),
        `Tax should be well formed, but was "${order.taxText}"`,
      ).toBe(true);
      expect(
        isWellFormedCurrency(extractCurrencyToken(order.totalText)),
        `Total should be well formed, but was "${order.totalText}"`,
      ).toBe(true);

      expect(
        isWellFormedCurrency(displayedSubtotal),
        `KNOWN DEFECT no longer reproduces. The item total "${displayedSubtotal}" is now well ` +
          `formed even though ${cheapest.priceCents / 100} + ${mostExpensive.priceCents / 100} ` +
          `= ${naiveFloatSum} still carries floating point noise, so the application has ` +
          `started rounding for display. SauceDemo appears to have been FIXED - convert this ` +
          `characterization test into a positive assertion of correct formatting.`,
      ).toBe(false);
    });
  });
});
