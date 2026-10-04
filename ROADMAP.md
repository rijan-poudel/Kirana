# Milan Grocery — Production Roadmap

Everything a real, published shop product needs, in one list. We work through it
**one item at a time** — small, verified steps. Items marked ✅ are done and
verified; ☐ items are next, roughly in priority order within each phase.

---

## Phase 1 — Fix what was visibly broken ✅ (2026-09-13)

- ✅ **Camera barcode scanning did not work on the phone.** Root cause: browsers
  hide the camera on plain `http://` (insecure context) — the phone was opened
  over the LAN address. Fixes:
  - `npm run phone` — self-signed HTTPS proxy (`scripts/phone.mjs`) on
    `https://<PC-IP>:3443` so the phone gets a secure context (accept the
    one-time certificate warning). `npm run start:phone` for production.
  - Scanner rewritten: native `BarcodeDetector` on Android Chrome (fast, reads
    EAN barcodes reliably), html5-qrcode fallback elsewhere; rear camera at
    720p+; torch toggle; **dialog stays open** so a whole basket can be scanned
    without re-opening the camera; manual "type the barcode" fallback; clear
    error screen when on http:// explaining exactly what to run.
  - Same scanner fills the **barcode field** on the product form (Stock screen).
- ✅ **Reports had no daily view and nothing was editable.** Now: date
  navigation (prev/next/pick-a-date), per-transaction actions — **Void bill**
  (restocks items, reverses khata dues/payments atomically, writes VOID ledger
  rows) and **Print receipt again**.
- ✅ **UI sizing/overflow problems**: product-card price/badge clipping,
  placeholder truncation, tables unusable on phones (Stock → card list on
  mobile, Reports table columns collapse on small screens), counter cart
  unreachable on phones (sticky bottom checkout bar).
- ✅ **Customer favorites ("regulars")**: star a customer in Khata; favorites
  float to the top of the khata list and the checkout customer picker; per-person
  totals (billed / paid / visits) in their history.
- ✅ Stock screen: category + In stock/Low/Out filters.

## Phase 2 — Daily-driver completeness (all ✅ — items 1–7 done)

1. ✅ **Bill discounts** — flat (Rs.) or % bhaansi off a whole bill from the
   checkout dialog: tap Rs. off / % off, type the amount, optional note
   ("regular customer", "damaged pack"). The discount folds into the total
   before payment, so the counter total and the cash drawer always agree.
   Receipts print a DISCOUNT line above the net TOTAL; the day report shows a
   per-bill Disc column, a "Discounts Given" metric, and the note in the void
   dialog. Stored on the transaction (`discountAmount` + `discountNote`), so
   voids reverse exactly what was charged.
2. ✅ **Cost price per product + profit view** — `costPrice` on every product
   (entered on the product form, or auto-mantained by weighted average whenever
   you record a purchase and type the total cost). Reports gains a **Profit
   today** card (net sales − cost of goods sold, with a margin % and a warning
   when some products sold today have no cost price), and Stock value now shows
   the cost side too. The stock table shows cost + markup per product.
3. ✅ **Held / parked bills** — a "Hold" button parks the half-built bill
   (labelled by its top item, with total + time held) and clears the counter for
   the next customer. Parked bills sit in a Held-bills panel on the counter with
   one-tap **Restore** (it even auto-parks the current bill first so nothing is
   lost), plus a remove button. Bills and held bills both survive refreshes/
   crashes via localStorage.
4. ✅ **Regular-customer quick billing** — pin a regular on the counter before
   building the bill (a chip in the cart card). Every sale then goes to them:
   the checkout dialog skips the customer step entirely, shows "Selling to
   Ram" with their due-amount reminder, and records even cash sales in their
   khata history. The pin survives refreshes and stays until explicitly
   cleared, so a busy regular's consecutive bills take one tap each.
5. ✅ **Searchable customer picker** in checkout (Command palette) — type-ahead
   by name/phone/area with favourites on top, arrows + Enter, balance badges,
   and one-tap clear — replacing the unusable <select> both in checkout and on
   the counter pin. (Also fixed a latent bug: a server-action revalidation
   rebuilt the `customers` array mid-checkout and silently wiped a completed
   receipt — the dialog now only resets on a closed→open transition.)
6. ✅ **Edit a saved bill's lines** (beyond void + re-entry) — fix a wrong
   quantity/price without deleting the record. The edit dialog restores each
   line from what was *actually* charged — the billed rate per unit (not
   today's shelf price) and any per-line bhaansi embedded in the saved subtotal —
   and makes both editable in-sheet with a one-tap "use shelf price" reset. The
   whole bill (lines, per-line disc, bill bhaansi, customer) is rewritten in
   place under the same receipt number, reversing the original StockMove/SALE
   rows and applying the new deltas atomically, so stock, khata, and the
   reports ledger always agree with the corrected total.
7. ✅ **Day summary print** — "Print day summary" on Reports prints an A4
   closing sheet for the drawer reconciliation file: the day's totals (cash
   from sales, credit payments, total cash in hand, udharo added, bhaansi
   given, khata outstanding) plus every transaction of the selected day, with
   count-the-drawer / difference / signature lines. The sheet is portalled to
   <body> and everything else is display:none while printing, so it prints as
   exactly the summary (no app chrome, no stray pages) and never collides with
   the receipt reprint flow.

## Phase 3 — Reports & records a real shop needs (items 8–11 done)

8. ✅ **Date-range reports + monthly closing** (2026-09-20): `/reports?from=&to=`
    range mode — week / month / last-month / 30-days presets plus custom span
    pickers; the six metrics computed across the range; a Day-by-day closing
    table (per-day bills/sales/bhaansi/cash/udharo/credit-payments + totals,
    days with activity, clickable to that day's report); "Print range summary"
    A4 sheet (day-by-day + totals + Prepared by/Checked by lines) sharing the
    portalled `#print-sheet` print mechanism with the day summary.
9. ✅ **"What sold"** (2026-09-20): per-product qty/revenue/cogs across the
    range sorted by revenue, category sub-total chips, per-product gross profit
    when cost prices are set; top 25 on screen, full set in the Products CSV.
10. ✅ **CSV export** (2026-09-20): `GET /api/export?from=&to=` streams the full
    range (no screen cap) — Transactions CSV (gross/discount+note/net/paid/due/
    status + PAYMENT rows) and `&kind=products` What-sold CSV; BOM + CRLF +
    quoted cells so Excel opens it cleanly; buttons in the Reports header.
11. ✅ **Vendor bill records — QR capture & VAT inbox** (2026-09-20): the new
    `/bills` screen. Scan the QR printed on a vendor's VAT bill (camera /
    photo / pasted text — native `BarcodeDetector` + html5-qrcode, no AI),
    `lib/vat-qr.ts` reads seller PAN, bill number, BS date, taxable/VAT/total
    deterministically from the payload (CBMS JSON, verification URLs, plain
    `key: value` text; EMV payment QRs rejected), a confirm form shows the
    pre-filled fields with a 13%-VAT arithmetic check, and the record is saved
    with a duplicate guard on the CBMS identity (vendor PAN + bill number).
    BS dates kept as printed, fiscal year derived (2082/83), input-VAT totals
    per fiscal year, CSV export, manual entry for plain kachcha bills. The
    storage answer: records are ~300 bytes and permanent; photos are optional,
    client-compressed to ~100 KB WebP, stored on disk (`data/bill-photos/`,
    served via `/api/bill-photo/[id]`), auto-pruned by a retention setting
    (default keep 1 year) while records stay forever. Tests:
    `node scripts/test-vat-qr.ts`.
 11c. ✅ **Automatic bill numbering** (2026-09-27): the shop files every vendor
     bill under its own number, assigned by the app and never typed — the form
     shows the number the bill will get before saving and the save toast
     confirms it. `PurchaseBill.billNumber` is now that reference (zero-padded
     `00001`, `00002`, … so it sorts numerically and can be read out to an
     accountant) with a database `UNIQUE` index behind it, so no two bills can
     ever share a number; editing a bill never renumbers it. Because that number
     is ours rather than the vendor's, the number printed on the paper bill
     moved to its own `vendorBillNo` field, still filled automatically from the
     QR scan and still optional for plain kachcha bills, so the CBMS identity
     (vendor PAN + that number) — and the duplicate guard built on it — is
     intact. Different vendors may reuse a printed number; our references still
     differ. The generator is `MAX(billNumber) + 1` plus, when two saves collide
     on the same number, a retry above the number just taken with jittered
     backoff so the retries cannot re-collide in lockstep; the unique index is
     the actual guarantee, the retries only stop a save being rejected for it.
 11d. ✅ **Sales bill numbers + a permanent counter bottom bar** (2026-09-27):
     the counter's **PAN bill** toggle used to ask the shopkeeper to type a bill
     number that was then thrown away — it was never saved, never printed and
     never checked, so two tax invoices could easily come out identical while the
     paper receipt showed a completely different number derived from the row id.
     Now `Transaction` carries `billNumber` (automatic, `UNIQUE`, same
     zero-padded series and shared `lib/bill-number.ts` helper as vendor bills)
     and `isPanBill`; the toggle shows the number the bill will be issued under
     instead of an input, the number is assigned inside the sale's own
     transaction, the 80mm receipt prints "Tax Invoice #00042" or
     "Receipt #00042" instead of a sliced id, and the day's bill list has a
     Bill no. column. The sale transaction also gets a 20s timeout instead of
     Prisma's 5s default, so a second till ringing up at the same moment cannot
     make a sale fail outright on SQLite's write lock. The counter's bottom
     actions are now permanent: from the counter's width up the bill panel is a
     viewport-height sticky column so the lines scroll inside it and the total
     and Hold/Checkout never drift below the fold, and on phones the bottom bar
     is always mounted (showing "Bill is empty" with the buttons disabled)
     instead of popping in and out as the cart fills, with the line/qty count
     and bhaansi mirrored above the buttons.
 11b. ✅ **Purchases in range** (2026-09-20): the range view totals vendor bills

    captured in the span (amount, input VAT, count) with a link to `/bills`, and
    the range print sheet gains a "Purchases recorded" totals line. (A fuller
    purchase register from stock-move notes can build on the Bills data if the
    shop needs supplier-level detail later.)

## Phase 4 — Stock depth

12. ✅ **Suppliers + purchase entries** (2026-09-27): a `Supplier` ledger of
    the vendors the shop buys from, with `balance` = what the *shop* still owes
    them (payables, the mirror of a customer's udharo) and a `SupplierPayment`
    trail for every rupee handed over. The Stock screen's **Receive stock** dialog
    and the per-product **Stock** dialog both take an optional supplier
    (searchable picker that can add a vendor inline from an unmatched name) plus
    the vendor's bill number; each PURCHASE line with a cost grows that supplier's
    payable and keeps its own cost on the ledger row, while the total cost still
    feeds the product's weighted-average cost price as before. Uncosted or
    unattributed purchases move stock but never invent a payable. New
    **`/suppliers`** screen: total owed across vendors, per-supplier balance
    (Owes / Advance / Settled), lifetime bought vs paid, a merged
    purchase-and-payment timeline with bill numbers, a **Record payment** modal
    (pre-filled to settle in full, with a live "still owed" line), and a
    delete guard that blocks removal while anything is owed. Removing a supplier
    keeps the purchase rows in the stock ledger — only the name is dropped.
    Shortcut `8`; also in the ⌘K menu.
13. ✅ **Reorder sheet** (shipped with the redesign, `/reorder`): everything at
    or below low stock with suggested order quantities from sales velocity
    (7-day lead time), search, print, and "order via delivery" actions.
14. ✅ **Barcode shelf-label printing**: pick products from stock, print a
    sheet of name + price + barcode labels on 50×25mm (default), 38×25mm or
    72×32mm thermal stock. Product names and prices are HTML-escaped before
    they reach the print window, so a `</script>`-style product name can't
    inject markup into the label sheet.
15. ✅ **Fast stock-count screen** (`/count`, shortcut `9`): every product is
    listed in shelf order with the system figure beside it, so the shopkeeper
    only types what is physically there. Enter jumps to the next uncounted
    product (barcode-scanner friendly), "Accept system figures" fills an
    unmoved shelf in one tap, and live differences show the shelf-value impact
    before saving. The whole sheet saves in one transaction and only real
    differences are written to the ledger as COUNT moves.
16. ✅ **Expiry tracking** (shipped with the redesign): products carry
    manufacturing/expiry dates; the stock list shows Expired / x-days-left
    badges next to stock so near-expiry stock is visible before it becomes a
    loss. (Batch-level lot tracking stays out of scope for a single-shop
    ledger until the shop actually needs it.)

## Phase 5 — Khata depth

17. ✅ **Customer statement** (2026-09-20): in the customer's history dialog —
    "Copy statement" (plain-text ledger for WhatsApp/SMS/Viber), "WhatsApp"
    (wa.me deep link with the statement pre-filled; phone normalized to
    +977, disabled with a hint when the customer has no phone), and "Print"
    (A4 statement sheet: entry table with bill/paid/due, totals, customer +
    shop signature lines) — all from the same statement builder
    (`lib/statement.ts`).
18. ✅ **Payment reminder** (2026-09-20): "Send payment reminder" on each
    customer card's ⋯ menu — opens WhatsApp with a polite pre-filled balance
    nudge (uses the same phone normalization; disabled when no phone).
19. ✅ **Advance (negative balance) flows** — a customer who overpays now has
    their credit treated as real money, not a silent negative number:
    - **Refund** ("Refund Advance" on their khata card) hands cash back, capped
      server-side to the advance actually held so the shop can never pay out
      more than it took in. Recorded as a new `PAYOUT` transaction, voidable,
      and printed on the statement as its own line.
    - **Adjusts on the next bill automatically** — advance comes off a counter
      sale or a khata delivery before any new credit is added, so a customer
      holding Rs. 200 doesn't pay cash for a Rs. 150 bill *and* keep the advance.
    - Cash-in reports subtract refunds and exclude advance-settled amounts, so
      a refund never inflates the day's cash. `Transaction.advanceApplied`
      records how much of each bill was settled from advance.
    - Statements, reminders and the A4 printout show "ADVANCE WITH YOU" instead
      of telling an advance holder their khata is clear, and the khata header
      shows total advance held.

## Phase 6 — Deployment hardening (publish-ready)

20. ◐ **Auto-start on boot** — ✅ `scripts/install-service.sh` installs a
    systemd **user** unit (`scripts/milan-grocery.service`) that builds once,
    starts the production server on boot, and restarts on crashes, with the
    README runbook (2026-09-20). ☐ still to do on the actual shop PC: run the
    script once + `sudo loginctl enable-linger $USER` (needs the owner's sudo).
21. ✅ **Auto-backup** — automatic daily snapshot when Reports is opened,
    keeping the newest 30 files (2026-09-13); the age badge shows how fresh the
    newest copy is, every snapshot (manual downloads included) self-prunes,
    and a systemd timer (`milan-grocery-backup.timer`, 21:30, Persistent) snapshots
    even when the PC was off at closing time (2026-10-03). Restoring is a
    two-tap flow from the same screen (#24).
22. ✅ **PIN lock** — a single 4–8 digit owner PIN (no user accounts: one
    shop, one owner) locks the books while the Counter stays open to everyone,
    which is the actual job split (2026-09-30).
    - *Storage*: scrypt hash + random salt in a new `AppSetting` table, so the
      PIN rides the same nightly backups as the data it protects. The PIN itself
      is never stored, and there's no recovery address — `npm run pin:reset` on
      the shop PC is deliberately the only way out of a forgotten one.
    - *Unlocking*: an HMAC-signed HttpOnly cookie carrying just an expiry (1h).
      No session store; survives reloads, dies with the browser or the TTL. The
      signature covers the expiry, so it can't be stretched.
    - *Gated*: `/reports` (lock screen renders before any number is queried),
      `GET /api/export` and `GET /api/backup` (403), and the six actions that
      rewrite the ledger — `voidTransaction`, `editTransaction`,
      `updateCustomer`, `deleteCustomer`, `recordPayment`,
      `recordCustomerPayout`. `createCustomer` stays open: a new empty khata line
      isn't a books change.
    - *A lock isn't a dead end*: `useBooksAction` turns a `LOCKED` refusal into
      a PIN prompt and replays the exact call afterwards, so the owner types the
      PIN once and the thing they were doing just happens.
    - Reports gains an Owner PIN card (set / change / Lock now / remove).
    - Verified: locked screen + 403s + unlock + forged/tampered cookies over real
      HTTP; crypto covered by `scripts/test-pin-crypto.ts` in `npm test`.
23. ✅ **Audit trail** (2026-10-03) — every books rewrite (voids, bill
    edits, payments, payouts, vendor payments, price/product changes, stock
    corrections, count sheets, vendor-bill delete/edit, PIN changes, restores)
    writes a plain-sentence AuditLog row — voids and edits inside the same
    transaction as the change — readable as the "Books change trail" on
    Reports.
24. ✅ Restore-from-backup (2026-10-03) — Reports → Backup → Restore on any
    snapshot in backups/: verifies it (integrity check + shop-table sanity),
    keeps a pre-restore-*.db safety copy of the live books, swaps atomically,
    and asks for one restart. PIN-gated, two-step confirm, audited.
25. ✅ **Friendly error pages** (2026-09-30): a crashed route shows the
    "This screen hit a snag" boundary with Try again / Go to Counter and the
    cart untouched (2026-09-20), and a lost URL now gets the shop's own 404
    (`app/not-found.tsx`, same shell and voice). Before a service worker
    exists, "server unreachable" stays the browser's own offline page.
26. ✅ mkcert flow (2026-10-03) — `npm run phone` prefers an installed
    mkcert (warning-free TLS once the phone trusts the root CA) and falls back
    to the self-signed cert otherwise; the proxy also marks requests
    x-forwarded-proto so the owner-PIN cookie goes Secure over TLS.

## Phase 7 — Long-term quality

27. ✅ Automated tests (2026-10-03) — `npm test` runs the VAT-QR/BS-date/PIN/
    format suites plus DB-backed money tests (checkout, advance, overpay, void,
    edit against a scratch SQLite — these caught the BigInt bill-number P0);
    `npm run test:e2e` is the Playwright smoke: a real billing round-trip
    (sell → receipt → void from Reports) on a scratch dev server.
28. ◐ Virtualize the product grid past ~200 products — the shelf tiles are
    memoized so typing stays instant at the shop's current size (~35 products);
    windowing only becomes worth it as the catalog grows past ~200.
29. ✅ Nepali language toggle (2026-10-03) — the EN/ने switch covers every
    interactive screen and the server-rendered Reports too (the choice rides a
    cookie that server components read). Stored audit-trail summaries stay in
    the record language, like ledger entries.
30. ☐ Dark mode (tokens already prepared).
31. ✅ App update runbook (2026-10-03) — the sidebar shows the running
    version (APP_VERSION in lib/constants.ts) and README has the safe-update
    steps plus the backup-timer install.

---

### Working rules for this roadmap

- One item at a time; verify in the browser before moving on.
- shadcn/base-nova components everywhere — no bespoke styling that fights the
  kit; design tweaks come later as a theme change.
- Every schema change: `prisma db push` + regenerate + restart the dev server
  (a running server keeps the old Prisma client — this bit us once already).
- `npx tsc --noEmit` + `next build` before calling an item done.
