'use strict';

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { expectedText, paths } = require('../utils/testData');

/**
 * The order confirmation page.
 *
 * Besides confirming the order, SauceDemo exposes a "Generate PDF order" button
 * that produces a real order receipt as a blob download; this page object owns
 * triggering it and persisting the file.
 */
class ConfirmationPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);

    this.completeContainer = page.getByTestId('checkout-complete-container');
    this.completeHeader = page.getByTestId('complete-header');
    this.completeText = page.getByTestId('complete-text');
    this.ponyExpressImage = page.getByTestId('pony-express');
    this.backHomeButton = page.getByTestId('back-to-products');
    this.generatePdfButton = page.getByTestId('generate-pdf-order');
  }

  async expectOrderConfirmed() {
    await expect(this.page, 'Finishing should land on the confirmation page').toHaveURL(
      /\/checkout-complete\.html$/,
    );
    await this.expectPageTitle(expectedText.checkoutCompleteTitle);
    await expect(this.completeContainer, 'Confirmation container should be visible').toBeVisible();
    await expect(this.completeHeader, 'Confirmation header should be visible').toBeVisible();
    await expect(this.completeHeader, 'Order confirmation message should match').toHaveText(
      expectedText.orderConfirmationHeader,
    );
    await expect(this.completeText, 'Order dispatch message should match').toHaveText(
      expectedText.orderConfirmationBody,
    );
    await expect(this.ponyExpressImage, 'Confirmation graphic should be displayed').toBeVisible();

    // A confirmation message alone does not prove the basket was consumed.
    await this.expectCartCount(0);
  }

  async expectPdfGenerationAvailable() {
    await expect(
      this.generatePdfButton,
      'Confirmation page should offer "Generate PDF order"',
    ).toBeVisible();
    await expect(this.generatePdfButton, 'PDF generation button should be enabled').toBeEnabled();
  }

  /**
   * @param {string} [fileName] Destination name inside generated-pdfs/.
   * @returns {Promise<{filePath: string, suggestedFileName: string, sizeBytes: number}>}
   */
  async downloadOrderPdf(fileName) {
    await this.expectPdfGenerationAvailable();

    // Awaiting the download event rather than polling the filesystem is what
    // keeps this free of arbitrary waits.
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      this.generatePdfButton.click(),
    ]);

    const suggestedFileName = download.suggestedFilename();
    const targetFileName = fileName ?? suggestedFileName;

    fs.mkdirSync(paths.generatedPdfs, { recursive: true });
    const filePath = path.join(paths.generatedPdfs, targetFileName);
    await download.saveAs(filePath);

    const failure = await download.failure();
    if (failure) {
      throw new Error(`SauceDemo PDF download failed: ${failure}`);
    }

    const sizeBytes = fs.statSync(filePath).size;
    if (sizeBytes === 0) {
      throw new Error(`SauceDemo produced an empty PDF at ${filePath}`);
    }

    return { filePath, suggestedFileName, sizeBytes };
  }
}

module.exports = { ConfirmationPage };
