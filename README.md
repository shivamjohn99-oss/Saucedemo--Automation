# SauceDemo — End-to-End Purchase Flow Automation

Playwright + Page Object Model automation framework for the complete purchase
journey on [saucedemo.com](https://www.saucedemo.com), including generation and
**content validation** of the order-summary PDF.

---

## Project Overview

The framework automates and validates the full business journey:

1. Log in with valid credentials.
2. Verify the Inventory page is displayed.
3. Sort products by **Price (low to high)** and verify the sort actually applied.
4. Determine the **cheapest** and **most expensive** products dynamically from
   the rendered prices, and add them to the cart.
5. Verify the cart count and the cart contents.
6. Complete the two-step checkout.
7. Verify the order confirmation page.
8. Retry failed tests and capture failure screenshots.
9. Produce an order-summary PDF and **verify its contents** against the real order.

The distinguishing characteristic of this suite is that nothing is assumed.
Products are chosen by price rather than by name, monetary values are compared as
integer cents, and the PDF is not merely checked for existence — it is parsed and
every product, price, subtotal, tax and total inside it is asserted against the
order data captured from the application.

---

## Technology Stack

| Concern | Choice | Why |
| --- | --- | --- |
| Browser automation | **Playwright** `1.62.1` | Auto-waiting and web-first assertions remove the need for arbitrary sleeps. |
| Test runner | **@playwright/test** | Built-in retries, fixtures, HTML reporting, traces and video. |
| Language | **JavaScript (CommonJS) + JSDoc** | No build step; JSDoc gives editor type-hints without a TypeScript toolchain. |
| Package manager | **npm** | |
| PDF generation | **pdfkit** `^0.15.2` | Renders the framework's own order summary. |
| PDF parsing | **pdf-parse** `^2.4.5` (pdf.js) | Extracts text from a PDF for real content validation. |
| Config / secrets | **dotenv** | Credentials and URLs come from the environment. |

---

## Project Structure

```
.
├── tests/
│   ├── purchase-flow.spec.js            # The end-to-end purchase journey + a negative login test
│   ├── pdf-validator.spec.js            # Browser-free self-tests: proves the validator rejects tampered PDFs
│   ├── known-defects.spec.js            # Documents a real defect found in SauceDemo
│   └── failure-artifacts.demo.spec.js   # Proves retries + failure screenshots work (skipped by default)
├── pages/
│   ├── BasePage.js                      # Shared header, cart badge, page-title helpers
│   ├── LoginPage.js
│   ├── InventoryPage.js                 # Sorting + dynamic cheapest/most-expensive selection
│   ├── CartPage.js
│   ├── CheckoutPage.js                  # Both checkout steps + order capture and totals assertions
│   └── ConfirmationPage.js              # Confirmation + application PDF download
├── utils/
│   ├── testData.js                      # Single source of truth: config, credentials, business rules
│   ├── money.js                         # Currency parsing/formatting in integer cents
│   ├── pdfGenerator.js                  # Renders the framework's order-summary PDF
│   └── pdfValidator.js                  # Reads a PDF and asserts it against the captured order
├── fixtures/
│   └── test-fixtures.js                 # Page-object injection + failure screenshot capture
├── scripts/
│   ├── clean-artifacts.js               # Removes regenerable output
│   └── run-failure-demo.js              # Runs the deliberate-failure demonstration
├── generated-pdfs/                      # Both order-summary PDFs
├── screenshots/                         # Failure screenshots (predictable location)
├── test-results/                        # JSON + JUnit reports, traces, videos
├── playwright-report/                   # HTML report
├── evidence/                            # Isolated artifacts from the failure demonstration
├── playwright.config.js
├── .env.example
└── package.json
```

---

## Prerequisites

* **Node.js 18 or newer** (developed and verified on Node `v22.23.2`, npm `10.9.8`).
* Internet access to `https://www.saucedemo.com`.

---

## Installation

```bash
npm install
npx playwright install chromium
```

`npm install` pulls the dependencies; `npx playwright install chromium` downloads
the matching browser build (skipped automatically if already cached).

Optionally, copy the environment template and adjust it:

```bash
cp .env.example .env
```

---

## Execution

| Command | What it does |
| --- | --- |
| `npm test` | Runs the whole suite (the deliberate-failure demo is skipped). |
| `npm run test:purchase` | Runs only the end-to-end purchase flow. |
| `npm run test:defects` | Runs only the known-defect characterization test. |
| `npm run test:unit` | Runs the browser-free validator/money self-tests (~4s). |
| `npm run test:headed` | Runs with a visible browser window. |
| `npm run test:debug` | Opens the Playwright inspector. |
| `npm run demo:failure` | Runs the deliberate-failure spec to prove retries + screenshots. |
| `npm run report` | Opens the HTML report. |
| `npm run clean` | Deletes all regenerable artifacts. |

---

## Browser Configuration

* Runs **headless Chromium** by default (`Desktop Chrome` device profile, 1440×900).
* Set `HEADLESS=false` (in `.env` or the environment) or use `npm run test:headed`
  to watch the run.
* `acceptDownloads` is enabled because the confirmation page delivers its PDF as
  a blob download.
* The suite runs with **one worker, serially** (`fullyParallel: false`). SauceDemo
  keeps cart state per account, and every test shares the same demo account, so
  parallel execution would make cart-count assertions non-deterministic. This is a
  deliberate correctness trade-off, not an oversight.

---

## Retry

Configured in [playwright.config.js](playwright.config.js) via `retries`.

* **Number of retries:** `2` by default, so a failing test is attempted **3 times**.
  Override with the `RETRIES` environment variable.
* **When retries occur:** only when a test fails. A retry re-runs the test in a
  brand-new browser context, so no state leaks between attempts.
* **Why they are useful:** SauceDemo is a public, shared instance reached over the
  internet. Transient network latency or a slow blob download can fail an
  otherwise-correct run; retrying absorbs that noise.
* **How failures are reported:**
  * Fails every attempt → reported **FAILED**, and the process exits non-zero.
  * Fails then passes → reported **FLAKY**, so instability stays visible.
  * Retries never convert a deterministic failure into a pass.

Retries are deliberately *not* used to paper over defects: the floating-point
formatting defect found in SauceDemo is documented in `known-defects.spec.js`
rather than retried away.

---

## Screenshots

Failure screenshots are produced by two complementary mechanisms:

1. **Playwright's built-in** `screenshot: 'only-on-failure'`, attached to the HTML
   report and stored under `test-results/`.
2. **A custom auto-fixture** in [fixtures/test-fixtures.js](fixtures/test-fixtures.js)
   that writes a full-page screenshot to the predictable **`screenshots/`**
   directory, named:

   ```
   <test-title>-attempt<N>-<YYYYMMDD-HHMMSS>.png
   ```

   One file per attempt, so a flaky failure is instantly distinguishable from a
   deterministic one.

Alongside these, `video: 'retain-on-failure'` and `trace: 'on-first-retry'` capture
a video of every failed attempt and a full Playwright trace on the first retry.

**Verification.** The mechanism was executed, not merely configured. Run:

```bash
npm run demo:failure
```

This runs a spec that deliberately asserts an incorrect cart count after reaching
a real application state. It produced three screenshots (one per attempt), three
videos, a trace, and a final **FAILED** result. Its artifacts are written to
`evidence/` so they never overwrite the passing suite's report.

> Generated reports, PDFs and screenshots are not stored in this repository.
> Each run creates them locally.

---

## Reporting

Four reporters are configured:

| Reporter | Location | Use |
| --- | --- | --- |
| `list` | console | Live progress. |
| `html` | `playwright-report/index.html` | Full report: steps, annotations, attachments, traces. |
| `json` | `test-results/test-results.json` | Machine-readable results. |
| `junit` | `test-results/junit-results.xml` | CI integration. |

Open the HTML report with:

```bash
npm run report
```

The report shows each business step as a named `test.step`, so it reads as an
execution narrative. It also carries the attachments that make the PDF validation
auditable: both PDF files, the extracted text of each, and a pass/fail table of
every PDF check.

---

## PDF

This was the most important part of the assignment, and inspecting the
application changed how it was implemented.

### SauceDemo generates a real order PDF

The confirmation page exposes a **"Generate PDF order"** button
(`data-test="generate-pdf-order"`) that produces a genuine order receipt as a blob
download (`%PDF-1.3`, produced by `react-pdf`). The framework therefore validates
the **application's own PDF** rather than only a document it made itself. This is
stated explicitly because provenance matters: the primary artifact is produced by
the application under test, not by the test.

### Two PDFs are produced

| File | Produced by | Purpose |
| --- | --- | --- |
| `generated-pdfs/app-order-receipt-*.pdf` | **SauceDemo** | The application's own receipt — the primary artifact. |
| `generated-pdfs/framework-order-summary-*.pdf` | **This framework** (pdfkit) | An independent rendering of the same order. |

**On what each comparison actually proves — stated precisely, because it is easy
to overstate:**

* **Application receipt vs captured UI order — independent.** The document is
  produced by the application; the expected values come from the checkout
  overview. A disagreement is a real application defect. This is the check that
  satisfies the assignment.
* **Framework document vs captured UI order — circular by construction.** The
  document is *generated from* the same order object it is then validated
  against, so it cannot detect an application defect. What it does prove is that
  the generation and extraction toolchain is sound: it would catch a generator
  that dropped a line item, mangled a currency value, or produced an unreadable
  PDF, and it exercises the validator against a second, differently-produced
  document (PDFKit rather than react-pdf).
* **Application receipt vs framework document — direct.** Step 13 re-reads both
  files and compares their line items and totals against each other.

### How the data flows

```
SauceDemo checkout overview  (products, prices, item total, tax, total)
        │  captured BEFORE clicking Finish — the app discards it afterwards
        ▼
   OrderSummary object   ← the single source of expected values
        ├──────────────► SauceDemo "Generate PDF order" ──► app-order-receipt.pdf
        └──────────────► utils/pdfGenerator.js (pdfkit) ──► framework-order-summary.pdf
                                                                    │
                                        utils/pdfValidator.js (pdf-parse / pdf.js)
                                                                    ▼
                                              extracted text ──► expected vs actual
                                                                    ▼
                                                              assertions
```

Expected values are never hardcoded — they originate from the application.

### What is validated inside the PDF

The same source-agnostic validator checks **both** documents:

* PDF header is `%PDF-`, file is non-empty and at least 512 bytes.
* Page count ≥ 1 and text is actually extractable.
* **Line items are parsed out of the document** (`extractLineItems`) rather than
  assumed, then:
  * **Line item count** equals the number of products ordered — this is what
    catches a receipt carrying a product the totals do not account for.
  * **Every product name** is listed as a line item.
  * **Every product price is checked on the line that names that product**, so
    prices swapped between two products are detected.
* **Item total (subtotal)**, **Tax** and **Total** each match the order, compared
  in integer cents.
* **Internal arithmetic:** the document's own `item total + tax = total`.
* **Self-reconciliation:** the sum of the document's *own parsed line items*
  equals the item total it states.
* **Customer name** and **postal code**.
* **Order date** is present, parses to a valid date, and falls within 24 hours of
  when the order was placed.
* **Order reference** (framework document only).

A failure reports the complete expected-vs-actual table plus the full extracted
text, and the PDF is left on disk for inspection.

**The validator is negative-tested, not assumed.** Three adversarial cases are
exercised against it:

| Tampered input | Detected by |
| --- | --- |
| Wrong order data vs a valid PDF | 8 failing checks (names, prices, all three totals, customer) |
| Prices **swapped** between the two products | `Price on the "<product>" line` fails for both |
| A **phantom** `$29.99` line item the totals ignore | `PDF line item count` and `PDF item total equals the sum of the PDF line items` fail |

The last two originally passed. They were found during the final audit and the
validator was strengthened until they failed; see **Known Issues**.

### Verified output

Text extracted from the application's PDF during a recorded run
(`generated-pdfs/app-order-receipt-*.pdf`; the timestamp suffix changes per run):

```
Swag Labs
Order Receipt
O R D E R  D E TA I L S
Order Date September 4, 2026 at 1:21 AM
S H I P  TO
Test User
560001
I T E M S
DESCRIPTION PRICE
Sauce Labs Onesie $7.99
Sauce Labs Fleece Jacket $49.99
Item total $57.98
Tax $4.64
Total $62.62
```

(The section headings are letter-spaced in the source document, which is why the
validator compares whitespace-insensitively for text presence.)

---

## Test Coverage

### `purchase-flow.spec.js` — end-to-end purchase

| Step | Assertions |
| --- | --- |
| Login | Redirects to `/inventory.html`. |
| Inventory | URL, page title "Products", container visible, ≥1 product, sort control enabled, cart starts empty. |
| Sorting | Dropdown value and active label update; **displayed prices are genuinely ascending**. |
| Product selection | First item carries the true minimum price; last carries the true maximum; the two are distinct products. |
| Add to cart | Each product's button flips to "Remove", proving the app accepted the action. |
| Cart count | Badge shows exactly `2`. |
| Cart contents | Exactly 2 lines; both expected products present at the expected prices; quantity 1 each. |
| Checkout info | Page title; every field accepts and retains its value. |
| Order overview | Page title; lists exactly the expected products at the expected prices; `subtotal = Σ line items`; `tax ≈ 8% of subtotal` (±1 cent); **`subtotal + tax = total` exactly**. |
| Confirmation | URL, title "Checkout: Complete!", "Thank you for your order!", dispatch message, graphic visible, **cart emptied**. |
| Application PDF | Download event fires; suggested filename matches `swag-labs-order-*.pdf`; file non-empty; **all content checks above**; exactly 1 page. |
| Framework PDF | Generated from captured order; **all content checks above** plus order reference. |
| Reconciliation | Application receipt independently re-verified to list both products and the order total. |

### `purchase-flow.spec.js` — negative login

Locked-out user is rejected with the exact error message and never reaches the
inventory page.

### `pdf-validator.spec.js` — validator self-tests (16 tests, browser-free)

Proves the PDF validation is real by feeding it tampered documents and asserting
it rejects them: swapped prices, a phantom line item, wrong totals, wrong order
data, a non-PDF file, a missing file. Also covers line-item extraction, order-date
parsing in both renderings, and the money utility's edge cases (thousands
separators, digit-bearing labels, floating-point noise, cents round-tripping).

These run in ~4 seconds with no browser, so there is no reason not to run them.

### `known-defects.spec.js` — defect found in SauceDemo

**KNOWN DEFECT — the checkout overview renders an unrounded floating-point item total.**

```
Expected: "Item total: $57.98"
Actual:   "Item total: $57.980000000000004"
```

The application sums line-item prices as IEEE-754 doubles
(`7.99 + 49.99 = 57.980000000000004`) and prints the result without rounding to two
decimal places. The defect is **presentation only** — Tax and Total are formatted
correctly and the arithmetic is right, which is why the main flow (which
normalises to integer cents) passes.

This is written as a **characterization test**: it asserts the defective symptom,
so it passes while the defect exists and fails loudly if SauceDemo fixes it.
`test.fail()` was deliberately avoided — it would also pass if the test broke for an
unrelated reason, masking a genuine regression.

### `failure-artifacts.demo.spec.js` — retry and screenshot proof

Skipped by default; run with `npm run demo:failure`. See **Screenshots** above.

---

## Design Decisions

**Dynamic product selection, never hardcoded.**
Prices are read from the DOM, parsed to cents, verified to be ascending, and the
first and last entries are taken. Positional selection also resolves the tie
SauceDemo actually contains — *Sauce Labs Bolt T-Shirt* and
*Test.allTheThings() T-Shirt (Red)* are both `$15.99` — where selecting purely by
price value would be ambiguous. It also guarantees two **distinct** products.
The edge case of the cheapest and most expensive being the same item is asserted
against explicitly.

**All money handled as integer cents.**
Every monetary value is normalised exactly once, at the parsing boundary
(`utils/money.js`), and compared as an integer thereafter. This is what makes the
suite immune to the application's own floating-point display defect while still
detecting genuine arithmetic errors.

**Order data captured before the order is submitted.**
SauceDemo discards line items and totals once Finish is clicked. The checkout
overview is the only place the complete order exists, so it is captured there and
becomes the single source of expected values for every downstream assertion.

**One `CheckoutPage` covering both checkout steps.**
The information step and the overview step form a single indivisible transaction;
no test needs one without the other. Methods are grouped and named per step so the
boundary stays explicit.

**Locator strategy.**
SauceDemo exposes `data-test` attributes throughout, so `testIdAttribute` is set to
`data-test` and `getByTestId()` is used as the primary strategy, with accessible
roles (`getByRole('button', { name: /add to cart/i })`) second. No nth-child
selectors, no generated class names, no XPath. All locators live in page objects.

Product cards are resolved by **exact name** rather than by index, so a reference
stays valid even if the list re-renders between reading and clicking. The
add-to-cart button's `data-test` value is a slug of the product name
(`add-to-cart-test.allthethings()-t-shirt-(red)`); building that slug in test code
would be fragile, so the button is located *within* its card instead.

**No arbitrary waits.**
There is not a single `waitForTimeout` in the suite. Sorting is confirmed with
web-first assertions on the dropdown value and the active-option label; the PDF
download is awaited via Playwright's `download` event rather than by polling the
filesystem.

**Assertions validate business outcomes.**
Adding to the cart asserts the button flipped to "Remove"; completing the order
asserts the cart was emptied; the overview asserts the accounting identity
`subtotal + tax = total`. Element existence is never the strongest available check.

**Failures are never swallowed.**
PDF generation and parsing errors propagate. `utils/pdfGenerator.js` rejects on a
write-stream error rather than leaving a zero-byte file. The failure-screenshot
fixture catches only screenshot errors, and logs them, so it can never mask the
real failure.

---

## Known Issues

1. **SauceDemo floating-point item total** — described above; an application
   defect, documented and tracked in `known-defects.spec.js`.
2. **Chromium only.** The suite is configured for Chromium. The application's PDF
   arrives as a blob download, which is the one behaviour most likely to differ
   across engines; it has not been verified on Firefox or WebKit, so no
   cross-browser claim is made.
3. **Serial execution.** Because all tests share one demo account, the suite runs
   with a single worker. Parallelising would require distinct accounts.
4. **Screenshots accumulate.** `screenshots/` is intentionally outside Playwright's
   `outputDir` so evidence survives between runs; `npm run clean` empties it.
5. **Order date tolerance is 24 hours.** The receipt prints a local-time string
   with no timezone, so an exact comparison is not assertable. The check confirms
   the date parses and is same-day; it would not catch an error of a few hours.

## Audit history

A final self-audit found two false positives in the PDF validator that had been
passing silently. Both are fixed and are now covered by permanent regression
tests in `pdf-validator.spec.js`:

* **Prices were checked document-wide, not per line.** A receipt with the two
  products' prices swapped passed all 15 checks. The validator now parses the
  document's own line items and checks each price *on the line naming that
  product*.
* **The "sum of line items" check never read the PDF.** It re-summed the UI order
  object, duplicating the subtotal check. A receipt carrying a phantom
  `$29.99` line item the totals ignored passed all 15 checks. It now sums the
  document's own parsed lines.

The same audit fixed two silent bugs in `money.js` (`$1,234.56` parsed as 123
cents; `"Item total (2 items): $57.98"` parsed as 200 cents), made the
known-defect test skip rather than misdiagnose when catalogue prices cannot
expose the defect, and replaced a step that claimed to reconcile the two PDFs but
only re-validated one of them.
