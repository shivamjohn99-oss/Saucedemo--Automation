'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { parseMoneyToCents, formatCents } = require('../utils/money');
const { expectedText } = require('../utils/testData');

/**
 * @typedef {object} CartLine
 * @property {string} name
 * @property {string} priceText
 * @property {number} priceCents
 * @property {number} quantity
 */

class CartPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);

    this.cartContainer = page.getByTestId('cart-contents-container');
    this.cartItems = page.getByTestId('inventory-item');
    this.checkoutButton = page.getByTestId('checkout');
    this.continueShoppingButton = page.getByTestId('continue-shopping');
  }

  async expectLoaded() {
    await expect(this.page, 'Cart link should navigate to the cart page').toHaveURL(/\/cart\.html$/);
    await this.expectPageTitle(expectedText.cartTitle);
    await expect(this.cartContainer, 'Cart contents container should be visible').toBeVisible();
  }

  /** @returns {Promise<CartLine[]>} */
  async getCartLines() {
    const rawLines = await this.cartItems.evaluateAll((rows) =>
      rows.map((row) => ({
        name: row.querySelector('[data-test="inventory-item-name"]')?.textContent?.trim() ?? '',
        priceText: row.querySelector('[data-test="inventory-item-price"]')?.textContent?.trim() ?? '',
        quantityText: row.querySelector('[data-test="item-quantity"]')?.textContent?.trim() ?? '',
      })),
    );

    return rawLines.map((line) => ({
      name: line.name,
      priceText: line.priceText,
      priceCents: parseMoneyToCents(line.priceText),
      quantity: Number.parseInt(line.quantityText, 10),
    }));
  }

  /**
   * Validates the business outcome of the add-to-cart steps rather than merely
   * checking that some rows exist.
   *
   * @param {Array<{name: string, priceCents: number}>} expectedProducts
   */
  async expectCartContains(expectedProducts) {
    await expect(
      this.cartItems,
      `Cart should contain exactly ${expectedProducts.length} line(s)`,
    ).toHaveCount(expectedProducts.length);

    const actualLines = await this.getCartLines();
    const actualByName = new Map(actualLines.map((line) => [line.name, line]));

    for (const expectedProduct of expectedProducts) {
      const actualLine = actualByName.get(expectedProduct.name);

      expect(
        actualLine,
        `Cart should contain "${expectedProduct.name}". Present: ${actualLines.map((l) => l.name).join(', ')}`,
      ).toBeDefined();

      expect(
        actualLine.priceCents,
        `Cart price for "${expectedProduct.name}" should be ${formatCents(expectedProduct.priceCents)} ` +
          `but was ${formatCents(actualLine.priceCents)}`,
      ).toBe(expectedProduct.priceCents);

      expect(actualLine.quantity, `Quantity for "${expectedProduct.name}" should be 1`).toBe(1);
    }
  }

  async proceedToCheckout() {
    await expect(this.checkoutButton, 'Checkout button should be enabled').toBeEnabled();
    await this.checkoutButton.click();
  }
}

module.exports = { CartPage };
