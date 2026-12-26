'use strict';

const fs = require('fs');
const { expect } = require('@playwright/test');
const { parseMoneyToCents, formatCents, sumCents } = require('./money');

/**
 * PDF reading and order-summary validation.
 *
 * Source agnostic on purpose: the same validator verifies the PDF SauceDemo
 * generates and the one this framework renders. Expected values always come
 * from the order captured off the application, never from constants.
 *
 * Checks are built first and asserted second so a failure reports every
 * mismatch at once rather than stopping at the first.
 */

const MINIMUM_PDF_BYTES = 512;

const TOTAL_LABEL_PATTERNS = Object.freeze({
  subtotal: /^item\s*total\b/i,
  tax: /^tax\b/i,
  total: /^total\b/i,
});

/** A line that starts the totals block, and therefore ends the line-item list. */
const TOTALS_LABEL_PATTERN = /^(item\s*total|sub\s*total|tax|total)\b/i;

const ITEMS_HEADER_PATTERN = /^description\b.*\bprice$/i;

const ITEM_LINE_PATTERN = /^(.*\S)\s+(\$\s*-?\d[\d,]*(?:\.\d+)?)$/;

/** Collapses whitespace so the receipt's letter-spaced headings still match. */
const normaliseName = (value) => String(value).replace(/\s+/g, '').toLowerCase();

/**
 * @typedef {object} PdfContent
 * @property {string} text
 * @property {string[]} lines         Trimmed, non-empty lines.
 * @property {string} collapsedText   Whitespace removed, lowercased.
 * @property {number} pageCount
 * @property {object} info
 * @property {number} sizeBytes
 */

/**
 * @param {string} filePath
 * @returns {Promise<PdfContent>}
 */
async function readPdf(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Expected PDF was not found at "${filePath}".`);
  }

  const buffer = fs.readFileSync(filePath);
  if (buffer.length === 0) {
    throw new Error(`PDF at "${filePath}" is empty (0 bytes).`);
  }

  // Checked up front so a broken artifact fails with a clear message rather
  // than surfacing later as a confusing parser error.
  const header = buffer.subarray(0, 5).toString('latin1');
  if (header !== '%PDF-') {
    throw new Error(`File at "${filePath}" is not a PDF (header was "${header}").`);
  }

  // pdf-parse v2 is ESM-only; a dynamic import keeps this module CommonJS.
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buffer) });

  try {
    const info = await parser.getInfo();
    const textResult = await parser.getText();
    const text = textResult.text ?? '';

    return {
      text,
      lines: text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== ''),
      collapsedText: text.replace(/\s+/g, '').toLowerCase(),
      pageCount: textResult.pages?.length ?? info.total ?? 0,
      info: info.info ?? {},
      sizeBytes: buffer.length,
    };
  } finally {
    await parser.destroy();
  }
}

/**
 * Finds the amount belonging to a label.
 *
 * Anchoring the label at the start of a line is what stops "Total" matching
 * "Item total".
 *
 * @returns {{raw: string, cents: number, line: string}|null}
 */
function findAmountForLabel(lines, labelPattern) {
  const amountPattern = /\$\s*-?\d[\d,]*(?:\.\d+)?/;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const labelMatch = line.match(labelPattern);
    if (!labelMatch) {
      continue;
    }

    const sameLine = line.slice(labelMatch[0].length).match(amountPattern);
    if (sameLine) {
      return { raw: sameLine[0], cents: parseMoneyToCents(sameLine[0]), line };
    }

    // Covers documents that place the amount in a separate text run. Only a
    // line that IS an amount qualifies, so an unrelated line is never taken.
    const nextLine = lines[index + 1];
    if (nextLine && new RegExp(`^${amountPattern.source}$`).test(nextLine)) {
      return {
        raw: nextLine,
        cents: parseMoneyToCents(nextLine),
        line: `${line} / ${nextLine}`,
      };
    }
  }

  return null;
}

/**
 * Extracts the line items the document itself lists.
 *
 * Reading the PDF rather than reusing the expected order is what lets the
 * validator detect a receipt whose products, prices or item count disagree
 * with the order that was placed.
 *
 * @returns {Array<{name: string, priceText: string, priceCents: number}>}
 */
function extractLineItems(lines) {
  const headerIndex = lines.findIndex((line) => ITEMS_HEADER_PATTERN.test(line));
  const items = [];

  for (let index = headerIndex >= 0 ? headerIndex + 1 : 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (TOTALS_LABEL_PATTERN.test(line)) {
      break;
    }

    const match = line.match(ITEM_LINE_PATTERN);
    if (match) {
      items.push({
        name: match[1].trim(),
        priceText: match[2].replace(/\s+/g, ''),
        priceCents: parseMoneyToCents(match[2]),
      });
    }
  }

  return items;
}

/**
 * Handles both renderings in play: "Order Date September 4, 2026 at 1:21 AM"
 * and "Order Date: 2026-09-04 01:21:00".
 *
 * @returns {Date|null} null when the value cannot be parsed.
 */
function parseOrderDate(line) {
  const value = line
    .replace(/^.*?order\s*date\s*:?\s*/i, '')
    .replace(/\bat\b/i, ' ')
    .trim();

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * @typedef {object} PdfCheck
 * @property {string} label
 * @property {*} expected
 * @property {*} actual
 * @property {boolean} passed
 */

/**
 * @param {PdfContent} pdf
 * @param {import('../pages/CheckoutPage').OrderSummary} order
 * @param {object} [options]
 * @param {string} [options.expectedOrderReference]
 * @param {Date} [options.orderDateReference]
 * @param {number} [options.orderDateToleranceMs]
 * @returns {PdfCheck[]}
 */
function buildOrderChecks(pdf, order, options = {}) {
  const checks = [];
  const record = (label, expected, actual, passed) => checks.push({ label, expected, actual, passed });

  const containsCollapsed = (value) => pdf.collapsedText.includes(String(value).replace(/\s+/g, '').toLowerCase());

  record('PDF page count', '>= 1', pdf.pageCount, pdf.pageCount >= 1);
  record('PDF size (bytes)', `>= ${MINIMUM_PDF_BYTES}`, pdf.sizeBytes, pdf.sizeBytes >= MINIMUM_PDF_BYTES);
  record('PDF contains extractable text', 'non-empty', `${pdf.text.trim().length} chars`, pdf.text.trim().length > 0);

  // Prices are verified ON the line naming the product. A document-wide "does
  // this amount appear somewhere" check passes a receipt whose prices have been
  // swapped between two products.
  const pdfLineItems = extractLineItems(pdf.lines);

  record(
    'PDF line item count',
    order.items.length,
    `${pdfLineItems.length}${pdfLineItems.length ? ` (${pdfLineItems.map((i) => i.name).join(', ')})` : ''}`,
    pdfLineItems.length === order.items.length,
  );

  for (const item of order.items) {
    const pdfItem = pdfLineItems.find((candidate) => normaliseName(candidate.name) === normaliseName(item.name));
    const expectedPriceCents = item.priceCents * item.quantity;

    record(
      `Product name "${item.name}"`,
      'listed as a PDF line item',
      pdfItem ? 'listed' : 'MISSING',
      Boolean(pdfItem),
    );
    record(
      `Price on the "${item.name}" line`,
      formatCents(expectedPriceCents),
      pdfItem ? `${pdfItem.priceText} (${formatCents(pdfItem.priceCents)})` : 'LINE NOT FOUND',
      Boolean(pdfItem) && pdfItem.priceCents === expectedPriceCents,
    );
  }

  const subtotal = findAmountForLabel(pdf.lines, TOTAL_LABEL_PATTERNS.subtotal);
  const tax = findAmountForLabel(pdf.lines, TOTAL_LABEL_PATTERNS.tax);
  const total = findAmountForLabel(pdf.lines, TOTAL_LABEL_PATTERNS.total);

  record(
    'Item total (subtotal)',
    formatCents(order.subtotalCents),
    subtotal ? `${subtotal.raw} (${formatCents(subtotal.cents)})` : 'NOT FOUND',
    Boolean(subtotal) && subtotal.cents === order.subtotalCents,
  );
  record(
    'Tax',
    formatCents(order.taxCents),
    tax ? `${tax.raw} (${formatCents(tax.cents)})` : 'NOT FOUND',
    Boolean(tax) && tax.cents === order.taxCents,
  );
  record(
    'Total',
    formatCents(order.totalCents),
    total ? `${total.raw} (${formatCents(total.cents)})` : 'NOT FOUND',
    Boolean(total) && total.cents === order.totalCents,
  );

  if (subtotal && tax && total) {
    record(
      'PDF arithmetic: item total + tax = total',
      formatCents(subtotal.cents + tax.cents),
      formatCents(total.cents),
      subtotal.cents + tax.cents === total.cents,
    );
  }

  // Summing the PDF's own parsed lines, not the expected order, is what catches
  // a receipt carrying a line item the totals do not account for.
  if (subtotal && pdfLineItems.length > 0) {
    const pdfLineSum = sumCents(pdfLineItems.map((item) => item.priceCents));
    record(
      'PDF item total equals the sum of the PDF line items',
      `${formatCents(pdfLineSum)} (${pdfLineItems.map((i) => `${i.name} ${i.priceText}`).join(' + ')})`,
      formatCents(subtotal.cents),
      pdfLineSum === subtotal.cents,
    );
  }

  const customerName = `${order.customer.firstName} ${order.customer.lastName}`;
  record(
    'Customer name',
    customerName,
    containsCollapsed(customerName) ? 'present' : 'MISSING',
    containsCollapsed(customerName),
  );
  record(
    'Customer postal code',
    order.customer.postalCode,
    containsCollapsed(order.customer.postalCode) ? 'present' : 'MISSING',
    containsCollapsed(order.customer.postalCode),
  );

  const orderDateLine = pdf.lines.find((line) => /order\s*date/i.test(line));
  record(
    'Order date present',
    'an "Order Date" entry',
    orderDateLine ?? 'NOT FOUND',
    Boolean(orderDateLine),
  );

  if (orderDateLine) {
    const printedDate = parseOrderDate(orderDateLine);
    record(
      'Order date is a parseable date',
      'a valid date',
      printedDate ? printedDate.toISOString() : `UNPARSEABLE ("${orderDateLine}")`,
      Boolean(printedDate),
    );

    // The receipt prints local time with no timezone, so an exact match is not
    // assertable; a generous tolerance keeps the check meaningful, not brittle.
    const referenceDate = options.orderDateReference ?? order.capturedAt;
    if (printedDate && referenceDate instanceof Date) {
      const toleranceMs = options.orderDateToleranceMs ?? 24 * 60 * 60 * 1000;
      const differenceMs = Math.abs(printedDate.getTime() - referenceDate.getTime());
      record(
        'Order date is consistent with the order run time',
        `within ${Math.round(toleranceMs / 3_600_000)}h of ${referenceDate.toISOString()}`,
        `${printedDate.toISOString()} (difference ${(differenceMs / 3_600_000).toFixed(2)}h)`,
        differenceMs <= toleranceMs,
      );
    }
  }

  if (options.expectedOrderReference) {
    record(
      'Order reference',
      options.expectedOrderReference,
      containsCollapsed(options.expectedOrderReference) ? options.expectedOrderReference : 'MISSING',
      containsCollapsed(options.expectedOrderReference),
    );
  }

  return checks;
}

function formatChecks(checks) {
  const status = (check) => (check.passed ? 'PASS' : 'FAIL');
  return checks
    .map((check) => `[${status(check)}] ${check.label}\n        expected: ${check.expected}\n        actual:   ${check.actual}`)
    .join('\n');
}

/**
 * Asserts a PDF faithfully represents the captured order. The file is left on
 * disk for inspection when this fails.
 *
 * @param {string} filePath
 * @param {import('../pages/CheckoutPage').OrderSummary} order
 * @param {object} [options]
 * @returns {Promise<{pdf: PdfContent, checks: PdfCheck[]}>}
 */
async function assertOrderPdfMatches(filePath, order, options = {}) {
  const sourceLabel = options.sourceLabel ?? 'order summary PDF';
  const pdf = await readPdf(filePath);
  const checks = buildOrderChecks(pdf, order, options);
  const failed = checks.filter((check) => !check.passed);

  expect(
    failed,
    `${failed.length} validation(s) failed for the ${sourceLabel} at "${filePath}".\n` +
      `${formatChecks(checks)}\n\n--- extracted PDF text ---\n${pdf.text}`,
  ).toEqual([]);

  return { pdf, checks };
}

module.exports = {
  readPdf,
  buildOrderChecks,
  assertOrderPdfMatches,
  formatChecks,
  findAmountForLabel,
  extractLineItems,
  parseOrderDate,
  MINIMUM_PDF_BYTES,
};
