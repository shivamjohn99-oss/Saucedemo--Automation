# SauceDemo online store tests

Automated tests that buy products from a demo online store, the way a real customer would, and check that every price is right. Built with Playwright and JavaScript.

## Bug found

The checkout page shows the item total as **$57.980000000000004** instead of **$57.98**.

![Checkout page showing an item total of $57.980000000000004](docs/item-total-bug.png)

- **Effect:** the customer sees a broken price just before paying. The tax and final total are correct.
- **Cause:** the store adds decimal prices and shows the result without rounding it.
- **Fix:** round the item total to two decimal places before showing it.

## What is tested

| Area | Checks |
| --- | --- |
| Login | A valid user can log in, and a locked user cannot |
| Products | Sorting by price puts products in the right order |
| Cart | The right products are added, at the right prices |
| Checkout | Item total + tax = final total |
| Order | The confirmation page appears and the cart is emptied |
| PDF receipt | Names, prices, tax, total and date inside the PDF match the order |

There are 19 tests. Sixteen of them check the PDF and price checkers themselves, using wrong receipts on purpose, to prove that mistakes are caught.

## Run it

You need Node.js 20.16 or newer.

```bash
npm install
npx playwright install chromium
npm test
npm run report
```

The last command opens a report showing each step. One extra test is skipped by default. It fails on purpose to show how failure screenshots work, and you can run it with `npm run demo:failure`.

## Limits

- Tested in Chromium only, not Firefox or Safari.
- The tests need internet access, because they use the public site at [saucedemo.com](https://www.saucedemo.com).

## More

See [technical details](docs/DETAILS.md) for the project structure, settings and design decisions.
