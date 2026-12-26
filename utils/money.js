'use strict';

/**
 * Currency helpers.
 *
 * Every monetary value is normalised to integer cents at the parsing boundary
 * and compared as an integer from then on. SauceDemo itself shows why: its
 * checkout overview renders an item total of "$57.980000000000004".
 */

/**
 * Anchoring on the "$" is deliberate. Matching the first number in the string
 * would return 2 for a label such as "Item total (2 items): $57.98".
 */
const CURRENCY_PATTERN = /\$\s*(-?\d[\d,]*(?:\.\d+)?)/;

const BARE_NUMBER_PATTERN = /^-?\d[\d,]*(?:\.\d+)?$/;

/**
 * @param {string} rawValue e.g. "$7.99", "Item total: $57.980000000000004"
 * @returns {number} Amount in whole cents.
 */
function parseMoneyToCents(rawValue) {
  if (typeof rawValue !== 'string' || rawValue.trim() === '') {
    throw new Error(`Cannot parse money from a non-string/empty value: ${JSON.stringify(rawValue)}`);
  }

  const normalised = rawValue.replace(/\s+/g, ' ').trim();
  const currencyMatch = normalised.match(CURRENCY_PATTERN);

  let numericText;
  if (currencyMatch) {
    numericText = currencyMatch[1];
  } else if (BARE_NUMBER_PATTERN.test(normalised)) {
    numericText = normalised;
  } else {
    throw new Error(`No monetary amount found in "${rawValue}".`);
  }

  // en-US formatting: "," groups thousands, so it is stripped rather than
  // treated as a decimal point.
  const amount = Number.parseFloat(numericText.replace(/,/g, ''));
  if (!Number.isFinite(amount)) {
    throw new Error(`Parsed a non-finite monetary amount from "${rawValue}".`);
  }

  // Rounding here is what collapses 57.980000000000004 to exactly 5798.
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Monetary amount "${rawValue}" does not fit in a safe integer of cents.`);
  }
  return cents;
}

/** @param {number} cents @returns {string} e.g. "$57.98" */
function formatCents(cents) {
  if (!Number.isInteger(cents)) {
    throw new Error(`formatCents expects an integer, received ${cents}.`);
  }
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  return `${sign}$${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

/** @param {number[]} centsList @returns {number} */
function sumCents(centsList) {
  return centsList.reduce((total, value) => {
    if (!Number.isInteger(value)) {
      throw new Error(`sumCents expects integers, received ${value}.`);
    }
    return total + value;
  }, 0);
}

/** Detects currency FORMATTING defects, independently of the value itself. */
function isWellFormedCurrency(rawValue) {
  return /^\$\d{1,3}(?:,\d{3})*\.\d{2}$/.test(String(rawValue).trim());
}

/**
 * Returns the currency token exactly as rendered, e.g. "$57.980000000000004".
 * The raw representation is the thing under test in formatting checks, so it
 * must not be normalised away.
 */
function extractCurrencyToken(rawValue) {
  const match = String(rawValue).match(/\$\s*-?\d[\d,]*(?:\.\d+)?/);
  if (!match) {
    throw new Error(`No currency token found in "${rawValue}".`);
  }
  return match[0].replace(/\s+/g, '');
}

module.exports = {
  parseMoneyToCents,
  formatCents,
  sumCents,
  isWellFormedCurrency,
  extractCurrencyToken,
};
