'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { parseMoneyToCents, formatCents } = require('../utils/money');
const { expectedText } = require('../utils/testData');

const SORT_OPTIONS = Object.freeze({
  NAME_A_TO_Z: 'az',
  NAME_Z_TO_A: 'za',
  PRICE_LOW_TO_HIGH: 'lohi',
  PRICE_HIGH_TO_LOW: 'hilo',
});

const SORT_LABELS = Object.freeze({
  [SORT_OPTIONS.NAME_A_TO_Z]: 'Name (A to Z)',
  [SORT_OPTIONS.NAME_Z_TO_A]: 'Name (Z to A)',
  [SORT_OPTIONS.PRICE_LOW_TO_HIGH]: 'Price (low to high)',
  [SORT_OPTIONS.PRICE_HIGH_TO_LOW]: 'Price (high to low)',
});

const exactText = (value) => new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

/**
 * @typedef {object} Product
 * @property {string} name
 * @property {string} priceText  As displayed, e.g. "$7.99".
 * @property {number} priceCents
 * @property {number} position   Zero-based position in the displayed order.
 */

/**
 * The product listing page.
 *
 * Product identity is never hardcoded: sorting, selection and cart actions are
 * all driven by what the application actually renders.
 */
class InventoryPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);

    this.inventoryContainer = page.getByTestId('inventory-container');
    this.inventoryItems = page.getByTestId('inventory-item');
    this.sortDropdown = page.getByTestId('product-sort-container');
    this.activeSortOption = page.getByTestId('active-option');
  }

  async expectLoaded() {
    await expect(this.page, 'Successful login should land on the inventory page').toHaveURL(/\/inventory\.html$/);
    await this.expectPageTitle(expectedText.inventoryTitle);
    await expect(this.inventoryContainer, 'Inventory container should be visible').toBeVisible();
    await expect(this.inventoryItems.first(), 'At least one product should be rendered').toBeVisible();

    const productCount = await this.inventoryItems.count();
    expect(productCount, 'Inventory must render at least one product').toBeGreaterThan(0);
  }

  async expectSortControlAvailable() {
    await expect(this.sortDropdown, 'Product sort dropdown should be visible').toBeVisible();
    await expect(this.sortDropdown, 'Product sort dropdown should be enabled').toBeEnabled();
  }

  /** @param {string} sortValue One of {@link SORT_OPTIONS}. */
  async sortBy(sortValue) {
    const label = SORT_LABELS[sortValue];
    if (!label) {
      throw new Error(`Unknown sort option "${sortValue}".`);
    }

    await this.sortDropdown.selectOption(sortValue);

    // The list re-renders synchronously with this state, so these web-first
    // assertions replace any arbitrary wait: once they hold, the order is final.
    await expect(this.sortDropdown, 'Sort dropdown should hold the selected value').toHaveValue(sortValue);
    await expect(this.activeSortOption, `Active sort should display "${label}"`).toHaveText(label);
  }

  /** @returns {Promise<Product[]>} Products in displayed order. */
  async getProducts() {
    await expect(this.inventoryItems.first(), 'Products must be rendered before reading them').toBeVisible();

    // One DOM evaluation, so names and prices come from a single consistent
    // snapshot of the list.
    const rawProducts = await this.inventoryItems.evaluateAll((cards) =>
      cards.map((card) => ({
        name: card.querySelector('[data-test="inventory-item-name"]')?.textContent?.trim() ?? '',
        priceText: card.querySelector('[data-test="inventory-item-price"]')?.textContent?.trim() ?? '',
      })),
    );

    return rawProducts.map((product, position) => {
      if (!product.name) {
        throw new Error(`Product at position ${position} rendered without a name.`);
      }
      return {
        name: product.name,
        priceText: product.priceText,
        priceCents: parseMoneyToCents(product.priceText),
        position,
      };
    });
  }

  /**
   * Validates the application's sorting behaviour rather than trusting that
   * selecting the option had the intended effect.
   *
   * @param {Product[]} products Products in displayed order.
   */
  assertSortedByPriceAscending(products) {
    expect(products.length, 'Sorting can only be validated with at least two products').toBeGreaterThan(1);

    const displayedOrder = products.map((product) => product.priceCents);
    const ascendingOrder = [...displayedOrder].sort((a, b) => a - b);

    const rendered = products.map((p) => `${p.name}=${formatCents(p.priceCents)}`).join(', ');
    expect(
      displayedOrder,
      `Products should be displayed in ascending price order. Displayed: ${rendered}`,
    ).toEqual(ascendingOrder);
  }

  /**
   * Selection is price driven, with position resolving ties. This matters
   * because two SauceDemo products share a price ($15.99): picking by price
   * value alone would be ambiguous, whereas the first and last entries of a
   * verified ascending list are always the extremes and always two DISTINCT
   * products.
   *
   * @param {Product[]} products Products in verified ascending price order.
   * @returns {{cheapest: Product, mostExpensive: Product}}
   */
  selectCheapestAndMostExpensive(products) {
    // Two distinct products in the cart is impossible below this.
    expect(
      products.length,
      'The purchase flow requires at least two products in the catalogue',
    ).toBeGreaterThanOrEqual(2);

    const cheapest = products[0];
    const mostExpensive = products[products.length - 1];

    // Cross-checks the positional pick against the true price extremes.
    const minimumCents = Math.min(...products.map((product) => product.priceCents));
    const maximumCents = Math.max(...products.map((product) => product.priceCents));

    expect(cheapest.priceCents, 'First listed product should carry the minimum price').toBe(minimumCents);
    expect(mostExpensive.priceCents, 'Last listed product should carry the maximum price').toBe(maximumCents);

    // Selecting the same product twice would silently break the expected cart count.
    expect(
      cheapest.name,
      'Cheapest and most expensive must resolve to two different products',
    ).not.toBe(mostExpensive.name);

    return { cheapest, mostExpensive };
  }

  /**
   * Resolving by name rather than by index keeps the reference valid even if
   * the list re-renders between reading and clicking.
   *
   * @returns {import('@playwright/test').Locator}
   */
  productCard(productName) {
    return this.inventoryItems.filter({
      has: this.page.getByTestId('inventory-item-name').filter({ hasText: exactText(productName) }),
    });
  }

  async addProductToCart(productName) {
    const card = this.productCard(productName);
    await expect(card, `Exactly one card should match "${productName}"`).toHaveCount(1);

    await card.getByRole('button', { name: /add to cart/i }).click();
    // Confirms the application accepted the action, not just that it was clicked.
    await expect(
      card.getByRole('button', { name: /^remove$/i }),
      `"${productName}" should switch to Remove once added`,
    ).toBeVisible();
  }

  /** @param {string[]} productNames */
  async addProductsToCart(productNames) {
    for (const productName of productNames) {
      await this.addProductToCart(productName);
    }
  }
}

module.exports = { InventoryPage, SORT_OPTIONS, SORT_LABELS };
