'use strict';

const fs = require('fs');
const PDFDocument = require('pdfkit');

// Deliberately imports the base runner rather than the project fixtures: these
// are browser-free unit tests and must not pay for a browser context.
const { test, expect } = require('@playwright/test');

const { readPdf, buildOrderChecks, extractLineItems, parseOrderDate } = require('../utils/pdfValidator');
const { parseMoneyToCents, formatCents, isWellFormedCurrency } = require('../utils/money');

/**
 * Self-tests for the PDF validator and the money utility.
 *
 * A validator that only ever sees correct documents proves nothing. These tests
 * feed it deliberately tampered receipts and assert that it REJECTS them, so the
 * suite carries executable evidence that its most important assertion is real
 * rather than a rubber stamp.
 *
 * Two of these cases (swapped prices, phantom line item) were passing silently
 * before the final audit and drove the validator to be rewritten to parse the
 * PDF's own line items.
 */

/** The order the application is deemed to have placed. */
const REFERENCE_ORDER = Object.freeze({
  customer: { firstName: 'Test', lastName: 'User', postalCode: '560001' },
  items: [
    { name: 'Sauce Labs Onesie', priceText: '$7.99', priceCents: 799, quantity: 1 },
    { name: 'Sauce Labs Fleece Jacket', priceText: '$49.99', priceCents: 4999, quantity: 1 },
  ],
  subtotalText: 'Item total: $57.98',
  subtotalCents: 5798,
  taxText: 'Tax: $4.64',
  taxCents: 464,
  totalText: 'Total: $62.62',
  totalCents: 6262,
  paymentInformation: 'SauceCard #31337',
  shippingInformation: 'Free Pony Express Delivery!',
});

/**
 * Writes a receipt-shaped PDF with arbitrary content, so a document can be made
 * deliberately inconsistent with the order.
 *
 * @param {Array<[string, string]>} lineItems  [description, price] pairs.
 */
function writeReceiptPdf(filePath, lineItems, totals) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ size: 'A4', margin: 50 });
    const stream = fs.createWriteStream(filePath);
    stream.on('finish', resolve);
    stream.on('error', reject);
    document.on('error', reject);
    document.pipe(stream);

    const row = (left, right, bold = false) => {
      const font = bold ? 'Helvetica-Bold' : 'Helvetica';
      const y = document.y;
      document.font(font).fontSize(11).text(left, 50, y, { width: 300 });
      document.font(font).fontSize(11).text(right, 380, y, { width: 165, align: 'right' });
      document.moveDown(0.4);
    };

    document.fontSize(20).text('Swag Labs');
    document.fontSize(12).text('Order Receipt');
    document.moveDown();
    document.text('ORDER DETAILS');
    document.text('Order Date: 2026-09-04 01:21:00');
    document.moveDown();
    document.text('SHIP TO');
    document.text('Test User');
    document.text('560001');
    document.moveDown();
    document.text('ITEMS');
    row('DESCRIPTION', 'PRICE', true);
    for (const [name, price] of lineItems) {
      row(name, price);
    }
    row('Item total', totals.itemTotal);
    row('Tax', totals.tax);
    row('Total', totals.total, true);

    document.end();
  });
}

/** Builds the checks for a crafted PDF and returns the ones that failed. */
async function failedChecksFor(filePath, order = REFERENCE_ORDER) {
  const pdf = await readPdf(filePath);
  const checks = buildOrderChecks(pdf, order);
  return { checks, failed: checks.filter((check) => !check.passed) };
}

const CORRECT_LINE_ITEMS = [
  ['Sauce Labs Onesie', '$7.99'],
  ['Sauce Labs Fleece Jacket', '$49.99'],
];
const CORRECT_TOTALS = { itemTotal: '$57.98', tax: '$4.64', total: '$62.62' };

test.describe('PDF validator self-tests', () => {
  test('accepts a receipt that faithfully represents the order', async ({}, testInfo) => {
    const filePath = testInfo.outputPath('faithful-receipt.pdf');
    await writeReceiptPdf(filePath, CORRECT_LINE_ITEMS, CORRECT_TOTALS);

    const { checks, failed } = await failedChecksFor(filePath);

    expect(failed, `A faithful receipt must pass every check.\n${JSON.stringify(failed, null, 2)}`).toEqual([]);
    expect(checks.length, 'A meaningful number of checks should run').toBeGreaterThan(10);
  });

  test('rejects a receipt whose prices are swapped between two products', async ({}, testInfo) => {
    const filePath = testInfo.outputPath('swapped-prices.pdf');
    await writeReceiptPdf(
      filePath,
      [
        ['Sauce Labs Onesie', '$49.99'],
        ['Sauce Labs Fleece Jacket', '$7.99'],
      ],
      CORRECT_TOTALS,
    );

    const { failed } = await failedChecksFor(filePath);
    const failedLabels = failed.map((check) => check.label);

    expect(failed.length, 'Swapped prices must be detected').toBeGreaterThan(0);
    expect(failedLabels).toContain('Price on the "Sauce Labs Onesie" line');
    expect(failedLabels).toContain('Price on the "Sauce Labs Fleece Jacket" line');
  });

  test('rejects a receipt carrying a line item the totals do not account for', async ({}, testInfo) => {
    const filePath = testInfo.outputPath('phantom-line-item.pdf');
    await writeReceiptPdf(
      filePath,
      [...CORRECT_LINE_ITEMS, ['Sauce Labs Backpack', '$29.99']],
      CORRECT_TOTALS,
    );

    const { failed } = await failedChecksFor(filePath);
    const failedLabels = failed.map((check) => check.label);

    expect(failedLabels).toContain('PDF line item count');
    expect(failedLabels).toContain('PDF item total equals the sum of the PDF line items');
  });

  test('rejects a receipt whose totals do not match the order', async ({}, testInfo) => {
    const filePath = testInfo.outputPath('wrong-totals.pdf');
    await writeReceiptPdf(filePath, CORRECT_LINE_ITEMS, {
      itemTotal: '$57.98',
      tax: '$9.99',
      total: '$67.97',
    });

    const { failed } = await failedChecksFor(filePath);
    const failedLabels = failed.map((check) => check.label);

    expect(failedLabels).toContain('Tax');
    expect(failedLabels).toContain('Total');
  });

  test('rejects a valid receipt when the expected order data is wrong', async ({}, testInfo) => {
    const filePath = testInfo.outputPath('valid-receipt.pdf');
    await writeReceiptPdf(filePath, CORRECT_LINE_ITEMS, CORRECT_TOTALS);

    const wrongOrder = {
      ...REFERENCE_ORDER,
      customer: { firstName: 'Wrong', lastName: 'Person', postalCode: '999999' },
      items: [
        { name: 'Sauce Labs Backpack', priceText: '$29.99', priceCents: 2999, quantity: 1 },
        { name: 'Sauce Labs Fleece Jacket', priceText: '$49.99', priceCents: 4999, quantity: 1 },
      ],
      subtotalCents: 7998,
      taxCents: 640,
      totalCents: 8638,
    };

    const { failed } = await failedChecksFor(filePath, wrongOrder);

    expect(failed.length, 'Mismatched order data must be detected').toBeGreaterThanOrEqual(5);
  });

  test('rejects a file that is not a PDF', async ({}, testInfo) => {
    const filePath = testInfo.outputPath('not-a-pdf.pdf');
    fs.writeFileSync(filePath, 'this is plain text, not a PDF');

    await expect(readPdf(filePath)).rejects.toThrow(/is not a PDF/);
  });

  test('reports a missing PDF clearly', async ({}, testInfo) => {
    await expect(readPdf(testInfo.outputPath('does-not-exist.pdf'))).rejects.toThrow(/was not found/);
  });
});

test.describe('Line item and date extraction', () => {
  test('extracts line items and stops at the totals block', () => {
    const lines = [
      'ITEMS',
      'DESCRIPTION PRICE',
      'Sauce Labs Onesie $7.99',
      'Sauce Labs Fleece Jacket $49.99',
      'Item total $57.98',
      'Tax $4.64',
      'Total $62.62',
    ];

    const items = extractLineItems(lines);

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ name: 'Sauce Labs Onesie', priceCents: 799 });
    expect(items[1]).toMatchObject({ name: 'Sauce Labs Fleece Jacket', priceCents: 4999 });
  });

  test('parses both order date renderings', () => {
    const applicationStyle = parseOrderDate('Order Date September 4, 2026 at 1:21 AM');
    const frameworkStyle = parseOrderDate('Order Date: 2026-09-04 01:21:00');

    expect(applicationStyle, 'application receipt date should parse').not.toBeNull();
    expect(frameworkStyle, 'framework document date should parse').not.toBeNull();
    expect(applicationStyle.getFullYear()).toBe(2026);
    expect(frameworkStyle.getFullYear()).toBe(2026);
  });

  test('returns null for an unparseable order date', () => {
    expect(parseOrderDate('Order Date: not a date at all')).toBeNull();
  });
});

test.describe('Money utility', () => {
  test('parses the currency amount, not the first number in the label', () => {
    expect(parseMoneyToCents('Item total (2 items): $57.98')).toBe(5798);
  });

  test('treats a comma as a thousands separator', () => {
    expect(parseMoneyToCents('$1,234.56')).toBe(123456);
  });

  test('normalises floating point noise to exact cents', () => {
    expect(parseMoneyToCents('Item total: $57.980000000000004')).toBe(5798);
  });

  test('round-trips cents through the display format', () => {
    for (const cents of [0, 99, 799, 5798, 123456]) {
      expect(parseMoneyToCents(formatCents(cents))).toBe(cents);
    }
  });

  test('throws rather than guessing when no amount is present', () => {
    expect(() => parseMoneyToCents('no money here')).toThrow(/No monetary amount/);
  });

  test('distinguishes well formed currency from the applications defective rendering', () => {
    expect(isWellFormedCurrency('$57.98')).toBe(true);
    expect(isWellFormedCurrency('$57.980000000000004')).toBe(false);
  });
});
