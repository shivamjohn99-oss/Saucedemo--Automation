'use strict';

const { expect } = require('@playwright/test');

/**
 * Shared behaviour for every SauceDemo page: the persistent header and the
 * secondary page title. Concrete pages own their own locators.
 */
class BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    this.page = page;

    this.pageTitle = page.getByTestId('title');
    this.cartLink = page.getByTestId('shopping-cart-link');
    this.cartBadge = page.getByTestId('shopping-cart-badge');
    this.menuButton = page.getByTestId('open-menu');
  }

  /** @returns {Promise<number>} */
  async getCartCount() {
    // SauceDemo removes the badge entirely when the cart is empty, so an absent
    // badge is a legitimate zero rather than an error.
    if ((await this.cartBadge.count()) === 0) {
      return 0;
    }
    const badgeText = (await this.cartBadge.innerText()).trim();
    return badgeText === '' ? 0 : Number.parseInt(badgeText, 10);
  }

  async expectCartCount(expectedCount) {
    if (expectedCount === 0) {
      await expect(this.cartBadge, 'Cart badge should not be rendered for an empty cart').toHaveCount(0);
      return;
    }
    await expect(this.cartBadge, `Cart badge should display ${expectedCount}`).toHaveText(String(expectedCount));
  }

  async openCart() {
    await this.cartLink.click();
  }

  /** The secondary header title is how SauceDemo identifies each page. */
  async expectPageTitle(expectedTitle) {
    await expect(this.pageTitle, `Page title should be "${expectedTitle}"`).toHaveText(expectedTitle);
  }
}

module.exports = { BasePage };
