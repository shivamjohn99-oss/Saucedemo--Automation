'use strict';

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { formatCents } = require('./money');
const { paths } = require('./testData');

/**
 * Framework-side order-summary PDF generation.
 *
 * PROVENANCE: SauceDemo produces its own order receipt from the confirmation
 * page, and that application-generated file is downloaded and validated
 * separately. THIS module is the framework's own, independent rendering.
 *
 * It exists so the captured order is written and read back through a separate
 * toolchain (pdfkit for writing, pdf.js for reading), which exercises the
 * validator against a second, differently-produced document.
 *
 * The layout reuses the application's field labels so one validator serves both.
 */

const LABELS = Object.freeze({
  itemTotal: 'Item total',
  tax: 'Tax',
  total: 'Total',
});

const LAYOUT = Object.freeze({
  margin: 50,
  labelColumnX: 50,
  amountColumnX: 380,
  amountColumnWidth: 165,
});

/**
 * Every value written comes from the supplied order, which was read off the
 * application's checkout overview. Nothing is hardcoded.
 *
 * @param {import('../pages/CheckoutPage').OrderSummary} order
 * @param {object} [options]
 * @param {string} [options.filePath]
 * @param {string} [options.orderReference]
 * @param {Date}   [options.orderDate]
 * @returns {Promise<{filePath: string, sizeBytes: number, orderReference: string, orderDate: Date}>}
 */
async function generateOrderSummaryPdf(order, options = {}) {
  validateOrderInput(order);

  const orderDate = options.orderDate ?? order.capturedAt ?? new Date();
  const orderReference = options.orderReference ?? buildOrderReference(orderDate);
  const filePath =
    options.filePath ?? path.join(paths.generatedPdfs, `framework-order-summary-${timestamp(orderDate)}.pdf`);

  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const document = new PDFDocument({
    size: 'A4',
    margin: LAYOUT.margin,
    info: {
      Title: `Swag Labs Order Summary ${orderReference}`,
      Author: 'SauceDemo E2E Automation Framework',
      Subject: 'Order summary generated from the completed SauceDemo purchase',
      Creator: 'saucedemo-e2e-automation',
    },
  });

  const writeStream = fs.createWriteStream(filePath);

  // Surfaces a write failure as a rejected promise instead of a silent
  // zero-byte file: a PDF that cannot be written must fail the test.
  const finished = new Promise((resolve, reject) => {
    writeStream.on('finish', resolve);
    writeStream.on('error', reject);
    document.on('error', reject);
  });

  document.pipe(writeStream);
  renderDocument(document, order, { orderReference, orderDate });
  document.end();

  await finished;

  const sizeBytes = fs.statSync(filePath).size;
  if (sizeBytes === 0) {
    throw new Error(`Order summary PDF was written but is empty: ${filePath}`);
  }

  return { filePath, sizeBytes, orderReference, orderDate };
}

/** Fails fast and loudly when the order is not complete enough to render. */
function validateOrderInput(order) {
  if (!order || typeof order !== 'object') {
    throw new Error('generateOrderSummaryPdf requires a captured order object.');
  }
  if (!Array.isArray(order.items) || order.items.length === 0) {
    throw new Error('Cannot generate an order summary PDF: the order contains no line items.');
  }
  for (const field of ['subtotalCents', 'taxCents', 'totalCents']) {
    if (!Number.isInteger(order[field])) {
      throw new Error(`Cannot generate an order summary PDF: "${field}" must be an integer of cents.`);
    }
  }
  if (!order.customer || !order.customer.firstName || !order.customer.lastName) {
    throw new Error('Cannot generate an order summary PDF: customer details are missing.');
  }
}

function renderDocument(document, order, meta) {
  document.fontSize(22).font('Helvetica-Bold').text('Swag Labs', { align: 'left' });
  document.fontSize(14).font('Helvetica').text('Order Summary', { align: 'left' });
  document.moveDown(1);

  sectionHeading(document, 'Order Details');
  labelledLine(document, 'Order Reference', meta.orderReference);
  labelledLine(document, 'Order Date', formatOrderDate(meta.orderDate));
  labelledLine(document, 'Payment Information', order.paymentInformation ?? 'Not provided');
  labelledLine(document, 'Shipping Information', order.shippingInformation ?? 'Not provided');
  document.moveDown(1);

  sectionHeading(document, 'Ship To');
  document
    .fontSize(11)
    .font('Helvetica')
    .text(`${order.customer.firstName} ${order.customer.lastName}`, LAYOUT.labelColumnX);
  document.text(String(order.customer.postalCode), LAYOUT.labelColumnX);
  document.moveDown(1);

  sectionHeading(document, 'Items');
  amountRow(document, 'DESCRIPTION', 'PRICE', { bold: true });
  horizontalRule(document);
  for (const item of order.items) {
    const description = item.quantity > 1 ? `${item.name} x${item.quantity}` : item.name;
    amountRow(document, description, formatCents(item.priceCents * item.quantity));
  }
  horizontalRule(document);

  amountRow(document, LABELS.itemTotal, formatCents(order.subtotalCents));
  amountRow(document, LABELS.tax, formatCents(order.taxCents));
  amountRow(document, LABELS.total, formatCents(order.totalCents), { bold: true });

  document.moveDown(2);
  document
    .fontSize(10)
    .font('Helvetica-Oblique')
    .text(
      'Thank you for your order! It has been dispatched, and will arrive just as fast as the pony can get there.',
      LAYOUT.labelColumnX,
      document.y,
      { width: 495 },
    );

  document.moveDown(1);
  document
    .fontSize(8)
    .font('Helvetica')
    .text(
      'Generated by the SauceDemo automation framework from the order captured on the checkout overview page.',
      LAYOUT.labelColumnX,
      document.y,
      { width: 495 },
    );
}

function sectionHeading(document, text) {
  document.fontSize(12).font('Helvetica-Bold').text(text.toUpperCase(), LAYOUT.labelColumnX);
  document.moveDown(0.3);
}

function labelledLine(document, label, value) {
  document.fontSize(11).font('Helvetica').text(`${label}: ${value}`, LAYOUT.labelColumnX);
}

/**
 * Both cells share a baseline so text extraction recovers them as one logical
 * line, e.g. "Item total $57.98".
 */
function amountRow(document, description, amount, { bold = false } = {}) {
  const font = bold ? 'Helvetica-Bold' : 'Helvetica';
  const y = document.y;

  document.fontSize(11).font(font).text(description, LAYOUT.labelColumnX, y, { width: 300 });
  document.fontSize(11).font(font).text(amount, LAYOUT.amountColumnX, y, {
    width: LAYOUT.amountColumnWidth,
    align: 'right',
  });

  document.moveDown(0.4);
}

function horizontalRule(document) {
  const y = document.y + 2;
  document
    .moveTo(LAYOUT.labelColumnX, y)
    .lineTo(LAYOUT.amountColumnX + LAYOUT.amountColumnWidth, y)
    .lineWidth(0.5)
    .stroke();
  document.moveDown(0.5);
}

function buildOrderReference(date) {
  return `SD-${timestamp(date)}`;
}

function timestamp(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

/** Unambiguous and parseable, so the validator can check it against the run time. */
function formatOrderDate(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

module.exports = {
  generateOrderSummaryPdf,
  buildOrderReference,
  LABELS,
};
