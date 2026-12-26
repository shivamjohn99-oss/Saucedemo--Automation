'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { parseMoneyToCents, formatCents, sumCents } = require('../utils/money');
const { expectedText, businessRules } = require('../utils/testData');

/**
 * Deliberately strict: coercing an unreadable quantity to 1 would understate
 * the order and let a wrong subtotal look correct.
 */
function parseQuantity(quantityText, productName) {
  const quantity = Number.parseInt(quantityText, 10);
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error(
      `Could not read a valid quantity for "${productName}": rendered value was "${quantityText}".`,
    );
  }
  return quantity;
}

/**
 * @typedef {object} OrderLine
 * @property {string} name
 * @property {string} priceText  As the application rendered it.
 * @property {number} priceCents
 * @property {number} quantity
 */

/**
 * @typedef {object} OrderSummary
 * The authoritative record of the order. PDF generation and PDF validation are
 * both driven from this, so expected values always originate from the
 * application rather than from constants.
 *
 * @property {{firstName: string, lastName: string, postalCode: string}} customer
 * @property {OrderLine[]} items
 * @property {string} subtotalText
 * @property {number} subtotalCents
 * @property {string} taxText
 * @property {number} taxCents
 * @property {string} totalText
 * @property {number} totalCents
 * @property {string} paymentInformation
 * @property {string} shippingInformation
 * @property {Date} capturedAt
 */

/**
 * The two-step SauceDemo checkout.
 *
 * Both steps live in one page object because they form a single indivisible
 * transaction: the overview cannot be reached without the information step, and
 * no test needs one without the other. Methods are grouped per step so the
 * boundary stays explicit.
 */
class CheckoutPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);

    // Step one: customer information
    this.firstNameInput = page.getByTestId('firstName');
    this.lastNameInput = page.getByTestId('lastName');
    this.postalCodeInput = page.getByTestId('postalCode');
    this.continueButton = page.getByTestId('continue');
    this.cancelButton = page.getByTestId('cancel');
    this.errorMessage = page.getByTestId('error');

    // Step two: order overview
    this.summaryContainer = page.getByTestId('checkout-summary-container');
    this.summaryItems = page.getByTestId('inventory-item');
    this.paymentInformationValue = page.getByTestId('payment-info-value');
    this.shippingInformationValue = page.getByTestId('shipping-info-value');
    this.subtotalLabel = page.getByTestId('subtotal-label');
    this.taxLabel = page.getByTestId('tax-label');
    this.totalLabel = page.getByTestId('total-label');
    this.finishButton = page.getByTestId('finish');
  }

  // --- Step one: customer information ---

  async expectInformationStepLoaded() {
    await expect(this.page, 'Checkout should open the information step').toHaveURL(
      /\/checkout-step-one\.html$/,
    );
    await this.expectPageTitle(expectedText.checkoutInformationTitle);
    await expect(this.firstNameInput, 'First name field should be visible').toBeVisible();
    await expect(this.lastNameInput, 'Last name field should be visible').toBeVisible();
    await expect(this.postalCodeInput, 'Postal code field should be visible').toBeVisible();
  }

  /**
   * Each value is read back, which proves the form is genuinely usable rather
   * than merely present.
   */
  async fillCustomerInformation(customerDetails) {
    await this.firstNameInput.fill(customerDetails.firstName);
    await this.lastNameInput.fill(customerDetails.lastName);
    await this.postalCodeInput.fill(customerDetails.postalCode);

    await expect(this.firstNameInput, 'First name should hold the entered value').toHaveValue(
      customerDetails.firstName,
    );
    await expect(this.lastNameInput, 'Last name should hold the entered value').toHaveValue(
      customerDetails.lastName,
    );
    await expect(this.postalCodeInput, 'Postal code should hold the entered value').toHaveValue(
      customerDetails.postalCode,
    );
  }

  async continueToOverview() {
    await this.continueButton.click();
  }

  // --- Step two: order overview ---

  async expectOverviewStepLoaded() {
    await expect(this.page, 'Continue should advance to the order overview').toHaveURL(
      /\/checkout-step-two\.html$/,
    );
    await this.expectPageTitle(expectedText.checkoutOverviewTitle);
    await expect(this.summaryContainer, 'Checkout summary container should be visible').toBeVisible();
    await expect(this.subtotalLabel, 'Item total should be displayed').toBeVisible();
    await expect(this.taxLabel, 'Tax should be displayed').toBeVisible();
    await expect(this.totalLabel, 'Order total should be displayed').toBeVisible();
    await expect(this.finishButton, 'Finish button should be enabled').toBeEnabled();
  }

  /**
   * Must be called BEFORE finishing: SauceDemo discards all line item and total
   * information once the order is submitted, so the overview is the only place
   * the order exists in full.
   *
   * @returns {Promise<OrderSummary>}
   */
  async captureOrderSummary(customerDetails) {
    await this.expectOverviewStepLoaded();

    const rawItems = await this.summaryItems.evaluateAll((rows) =>
      rows.map((row) => ({
        name: row.querySelector('[data-test="inventory-item-name"]')?.textContent?.trim() ?? '',
        priceText: row.querySelector('[data-test="inventory-item-price"]')?.textContent?.trim() ?? '',
        quantityText: row.querySelector('[data-test="item-quantity"]')?.textContent?.trim() ?? '',
      })),
    );

    const items = rawItems.map((item) => ({
      name: item.name,
      priceText: item.priceText,
      priceCents: parseMoneyToCents(item.priceText),
      quantity: parseQuantity(item.quantityText, item.name),
    }));

    const subtotalText = (await this.subtotalLabel.innerText()).trim();
    const taxText = (await this.taxLabel.innerText()).trim();
    const totalText = (await this.totalLabel.innerText()).trim();

    return {
      customer: { ...customerDetails },
      items,
      subtotalText,
      subtotalCents: parseMoneyToCents(subtotalText),
      taxText,
      taxCents: parseMoneyToCents(taxText),
      totalText,
      totalCents: parseMoneyToCents(totalText),
      paymentInformation: (await this.paymentInformationValue.innerText()).trim(),
      shippingInformation: (await this.shippingInformationValue.innerText()).trim(),
      capturedAt: new Date(),
    };
  }

  /**
   * All arithmetic is in integer cents, which makes these comparisons exact
   * despite the floating point noise SauceDemo renders in the item total.
   *
   * @param {OrderSummary} order
   * @param {Array<{name: string, priceCents: number}>} expectedProducts
   */
  assertOrderTotals(order, expectedProducts) {
    expect(order.items, 'Overview should list the expected number of products').toHaveLength(
      expectedProducts.length,
    );

    const actualByName = new Map(order.items.map((item) => [item.name, item]));
    for (const expectedProduct of expectedProducts) {
      const actualItem = actualByName.get(expectedProduct.name);
      expect(
        actualItem,
        `Overview should list "${expectedProduct.name}". Listed: ${order.items.map((i) => i.name).join(', ')}`,
      ).toBeDefined();
      expect(
        actualItem.priceCents,
        `Overview price for "${expectedProduct.name}" should be ${formatCents(expectedProduct.priceCents)}`,
      ).toBe(expectedProduct.priceCents);
    }

    const expectedSubtotalCents = sumCents(order.items.map((item) => item.priceCents * item.quantity));
    expect(
      order.subtotalCents,
      `Item total should equal the sum of line items (${formatCents(expectedSubtotalCents)}) ` +
        `but the application rendered "${order.subtotalText}"`,
    ).toBe(expectedSubtotalCents);

    const expectedTaxCents = Math.round(order.subtotalCents * businessRules.taxRate);
    expect(
      Math.abs(order.taxCents - expectedTaxCents),
      `Tax ${formatCents(order.taxCents)} should equal ${businessRules.taxRate * 100}% of ` +
        `${formatCents(order.subtotalCents)} (expected ~${formatCents(expectedTaxCents)})`,
    ).toBeLessThanOrEqual(businessRules.taxToleranceCents);

    // The fundamental accounting identity.
    expect(
      order.totalCents,
      `Total should equal item total + tax: ${formatCents(order.subtotalCents)} + ` +
        `${formatCents(order.taxCents)} = ${formatCents(order.subtotalCents + order.taxCents)}, ` +
        `but the application rendered "${order.totalText}"`,
    ).toBe(order.subtotalCents + order.taxCents);
  }

  async finishOrder() {
    await this.finishButton.click();
  }
}

module.exports = { CheckoutPage };
