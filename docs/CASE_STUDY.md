# Engineering case study: Kirana

Kirana is an offline-first stock management and counter billing application for small retailers and wholesalers in Nepal.

## The problem

A shop needs to know what is physically available even when goods arrive without an invoice or leave without a sale. Billing, supplier balances and customer credit must remain intact while stock workflows become simpler. Internet access cannot be a prerequisite for routine work.

## Design decisions

| Decision | Why |
| --- | --- |
| Physical movements independent of invoices | Receiving and issuing stock need not imply a financial transaction. |
| Canonical stock units and pack conversions | A carton and individual packets represent the same underlying balance. |
| Transaction-scoped stock and ledger changes | A failed operation must not leave a sale recorded with unchanged inventory. |
| SQLite locally; Turso for optional hosted deployment | Local shops can work without internet; hosted and local books are explicitly separate. |
| Product archival rather than erasing history | Historical movements and bills retain their references. |

## Walk through the product

Use a disposable demonstration database, not a real shop database.

```sh
npm ci
npm run setup -- --demo
npm run dev
```

1. Open the stock overview and identify a low-stock item.
2. Receive a quantity without entering an invoice.
3. Open the movement history to inspect the recorded change.
4. Count the shelf and review a discrepancy.
5. Open the billing counter and observe how a completed sale changes stock.

[Actual application screenshots and reproduction instructions](screenshots/README.md) · [Operator guide](../CLIENT_SETUP_GUIDE.md)

## Engineering evidence

- [Architecture and transaction boundaries](../README.md#architecture)
- [Stock workflow design and future integrity roadmap](STOCK_MANAGEMENT_PLAN.md)
- [Regression, browser and accessibility verification commands](../README.md#development-and-verification)
- [Release history](../CHANGELOG.md)

## Trade-offs and limits

This is not a synchronized multi-location inventory system. Local and hosted books are separate. The README documents tax-invoice limitations; the application is not represented as IRD-approved. Deployment must protect real records with appropriate access controls. The roadmap distinguishes proposed lot/location and precision improvements from shipped functionality.

No measured performance or adoption claims are made here.
