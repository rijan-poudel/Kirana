# Working on Kirana

Kirana records wholesale sales, supplier purchases, stock movements and customer credit for a shop in Nepal. Follow a change from its entry screen through the server action to its effects on stock, cash, khata and the printed or exported record.

## Product direction

Stock management is the primary focus, but the sales counter and billing are core features, not candidates for removal. Preserve direct counter access at `/`, the `/billing` alias, the Sales navigation entry, checkout, receipts, returns, customer credit and payments. Stock operations must also work independently of billing. Verify that completing or reversing a sale updates the associated stock and financial records together. Preserve existing billing compliance safeguards.

## Find the right entry point

| Work | Start here |
| --- | --- |
| Products, purchases, selling packs and stock counts | [Wholesale workflow](WHOLESALE_WORKFLOW.md), then the corresponding screen in `app/` and mutation in `actions/` |
| Desktop setup, printer, updates and recovery | [Shop operator guide](CLIENT_SETUP_GUIDE.md), `electron/`, `lib/paths.ts` and `lib/backup-321.ts` |
| Reports and exports | `app/reports/` and `app/api/export/route.ts`. Check date boundaries, reversals and totals against the recorded sale. |
| Shared UI | `components/ui/`, `app/globals.css` and nearby English and Nepali labels. Check phone width, keyboard operation and both themes. |
| Schema changes | `prisma/`, the packaged startup migrations and the hosted upgrade path. Exercise an existing database as well as a fresh installation. |

## Develop and verify

Use Node.js 22.18 or later. In a fresh development checkout run `npm ci`, `npm run setup` and `npm run dev`. For a sample catalog use `npm run setup -- --demo`. Keep tests and recovery rehearsals on disposable data.

Run the closest regression check while editing. Use `npm test` for the correctness suites and `npm run test:workflows` for the browser workflows. Install Chromium once with `npx playwright install chromium`. For the full check, run `npm run verify`. It builds the app before checking generated route types. CI and desktop release steps live in `.github/workflows/`.

## Preserve existing books

- Keep stock movements, money and ledger entries for one operation together. Check repeated submissions, cancellations and partial returns when changing a transaction.
- Keep older units, receipt history and fiscal-year serial numbers readable. Use the saved sale values for historical documents. The operator guide records the build’s billing status and outstanding review items.
- Use the configured data directory for desktop files. The development SQLite path, packaged shop database and hosted Turso database can refer to different books.
- Rehearse recovery in a separate directory. Compare issued numbers, cancellations, print counts, stock and customer balances before reopening the counter.

When a workflow changes, update the guide used by the person performing it. Keep installer names and platform claims consistent with the release workflow and published assets.
