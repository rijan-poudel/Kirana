# Milan Grocery — Offline Shop Management (Gaindakot)

A 100% offline web app for a family-run Kirana & Wholesale shop in Gaindakot,
Nepal. It replaces the paper workflow: counter bills, wholesale deliveries, and
the nightly khata (credit ledger) closing.

The current workflow treats the shop as one wholesale business: record supplier purchase bills and sales of whole packets, boxes and cartons. Small piece sales handled outside the app are not part of these books. See [Wholesale workflow](WHOLESALE_WORKFLOW.md) for product setup, purchases, payments and upgrade details.

Runs entirely on one computer. **No internet connection is ever needed** — all
data lives in a single local SQLite file (`prisma/shop.db`). Phones on the same
WiFi can use it too (see *Using from a phone* below).

## Stable desktop release — v1.1.8

Download installers from [GitHub Releases](https://github.com/rijan-poudel/Kirana/releases/latest):

- **macOS, Apple Silicon (M-series):** `Kirana-POS-v1.1.8-macOS-AppleSilicon.dmg`. Open the disk image and drag **Kirana POS** to Applications. Intel Macs are not included in this release.
- **Windows 10/11, 64-bit:** `Kirana-POS-v1.1.8-Windows-Setup.exe`. Run the setup wizard and launch **Kirana POS** from the desktop or Start menu.

The desktop app includes its own runtime; Node.js is only needed for development. These installers are independently distributed; macOS is ad-hoc signed rather than Apple-notarized. Repository access is required while the GitHub project is private.

Before upgrading, save a full backup from **Shop settings → Backups**. Existing installations keep their database in the persistent Kirana app data folder. Connected desktop installations can use **Shop settings → Updates**; otherwise, close Kirana and install the newer version over the existing app. The release includes `SHA256SUMS.txt` for checking downloaded installers.

See [release notes](CHANGELOG.md) for the v1 improvements. A release stays a draft until the shop workflow checks and both packaged upgrade tests pass; installers and checksums are published together.

---

## Quick Start (first time)

Requires **Node.js 22.18 or newer** (the desktop backup engine uses Node's built-in SQLite).

```bash
npm ci
npm run setup     # creates local settings and initializes the database
npm run dev       # open http://localhost:3000
```

On a new installation, Kirana opens a three-step setup: enter your company name and an optional logo, add address / phone / PAN details and receipt paper size, then review a live receipt preview. English and Nepali are available. Incomplete setup details and your current step stay in this browser as a draft; the final review includes shortcuts to edit your shop identity and receipt details. Completed steps can be reopened from the progress bar, and phones have a quick receipt-preview dialog; completed details are stored with the shop database and its backups. Existing shops keep working without being forced through setup. Edit branding anytime in **Shop settings → Shop details**.

For a demo catalog, use `npm run setup -- --demo`. Demo seeding skips a database that already has products. Setup preserves existing settings and never resets your database; schema changes that could lose data stop for review.

For faster daily use, build once and run production mode:

```bash
npm run build
npm start
```

Keep the same `DATABASE_URL` in `.env` for development and production. Relative SQLite paths resolve from `prisma/`; the default `file:./shop.db` means `prisma/shop.db`. Packaged desktop installs manage their own persistent data directory automatically.

Full developer check: `npm run verify` runs lint, the correctness suites, desktop compilation, production build, type check, and all supported workflow groups. `npm run test:workflows` runs just the browser workflows. The fresh-install browser check is `KIRANA_E2E_SETUP=1 npx playwright test tests/shop-setup.spec.ts`. Individual checks remain available as `npm run lint`, `npm run typecheck`, `npm test`, and `npm run test:e2e`. Browser checks require `npx playwright install chromium` once. Browser checks automatically start an isolated server on port 3317 with a disposable demo database; your shop records are never used.

Use the semantic tokens in `app/globals.css` and the shared controls in `components/ui` when adding screens. Use `surface-card` for panels and `selected-pill` for a selected option. Print and camera surfaces have their own `paper` and `camera` tokens. `node scripts/check-design-system.mjs` checks color usage, contrast and the palette used by the startup, app icon and offline surfaces. It also runs as part of `npm test` and CI.

The workflow checks include automated accessibility checks in light and dark mode at phone and desktop widths, populated billing states, product entry, missing-page recovery, keyboard receipt access and reduced-motion behavior. Shared controls use theme tokens; `brand-ink` is the readable brand text color, while `brand` remains the filled-button color. Plain dropdowns use `NativeSelect` to retain the device's own picker with consistent focus and touch styling. Accessibility checks use a development-only dependency and add no application download cost.

## Main screens

| Screen | Who / When | What it does |
|---|---|---|
| **Sales** (`/`) | At the counter — the home screen | Search or scan a barcode, choose a configured whole selling pack, and add it to the bill. One wholesale flow with a single price per pack; no retail switch. Pay with cash, QR, Udharo or supported split payments. Hold and restore bills with their customer and discount, print a receipt, or press `F2` for checkout. Drafts survive refreshes and interrupted saves can be checked before starting another bill. |
| **Stock** (`/inventory`) | Restocking time | Find products, inspect pack quantities, and use **Receive stock** to open purchase entry. **Damage / Return / Correction** and **Count stock** record physical differences in the stock-movement ledger. Product editing preserves existing stock units and does not change stock. |
| **Udharo Khata** (`/khata`) | Credit tracking | Every customer's live outstanding balance, purchase history timeline, and a **Record Payment** modal for when they stop by to settle. |
| **Deliveries** (`/delivery`) | Dispatch days | Log goods leaving the shop (client, items summary, value) and move them through **PENDING → DELIVERED → SETTLED**. |
| **Purchases** (`/bills`) | Whenever goods arrive from a supplier | **Record purchase** saves the invoice, received goods, costs, supplier payment and remaining balance together. QR scanning can fill supported invoice fields without AI or internet. **File bill only** archives a document without changing stock. Includes fiscal-year VAT totals, search, CSV export, duplicate-bill checks and optional compressed photos. |
| **Reports** (`/reports`) | End of day | Today's cash from sales, udharo added, credit payments received, total cash in hand, full transaction list, stock health, and exports. Shop configuration lives in Settings. |
| **Closing** (`/closing`) | Closing time | Count the cash drawer, compare it with the expected amount, and print the closing summary. |
| **Settings** (`/settings`) | Owner setup & maintenance | Backups and restore, receipt printing, payment QR, pricing, owner PIN, updates, and phone setup. Open it from the profile menu. |


## Phone navigation

Phones use four bottom tabs: **Sales**, **Khata**, **Stock**, and **More**. The selected tab has an icon indicator and a short label. More opens a bottom sheet for purchasing, deliveries, reports, closing, settings and the phone scanner. The scanner is also available from the top bar and uses the shared light theme. Choose **Price check only** to look up an item without sending anything, or **Send to counter** while the shop counter is open. A sent status means the local scan endpoint accepted the barcode; pending and failed sends are shown separately.

Checkout stays above the tabs, with space for the phone’s safe area. When a typing field is focused and the visible viewport shrinks for a keyboard, the bottom tabs and floating checkout shortcut hide until there is room again. A small browser-toolbar resize does not hide navigation. Desktop navigation keeps its existing layout.

## Reorder planning and supplier orders

Reorder plans show 60 products at a time while searching all low-stock products. Reviews include every matching item for the selected supplier, including items beyond the visible batch. Use the view switch with arrow keys to move between supplier groups and the combined list.

Supplier orders keep open deliveries visible and load closed history in pages of 20. Search by supplier or product to find matching orders anywhere in the archive; use **Load older orders** to browse further. A failed history search offers Retry and keeps the search text.

## Adding products and stock

Start with how the customer buys the product: **By item** for sealed packets, bottles and pieces; **By weight** for loose goods in kg; or **By volume** for loose liquids in liters. Keep different sealed sizes as separate products and include the size in the name. A sealed 500 g packet counts as one item.

Define a buying pack only if you need it. Enter its actual contents; carton and sack sizes are specific to each product. You can enter current stock as whole buying packs plus loose stock and enter purchase cost per buying pack. The form calculates the stock-unit cost and shows a summary before saving.

| Product | Current stock entered | Stock saved | Purchase cost entered | Calculated cost |
|---|---|---|---|---|
| Sealed packets | 2 cartons of 24 + 3 loose packets | 51 items | Rs. 960 per carton | Rs. 40 per item |
| Loose rice | 2 bags of 25 kg + 3 loose kg | 53 kg | Rs. 2,500 per bag | Rs. 100 per kg |
| Loose oil | 6 bottles of 0.5 liter + 0.25 loose liter | 3.25 liters | Rs. 50 per bottle | Rs. 100 per liter |

Buying packs are receiving-only by default. If you also sell a full pack, choose its selling use and optionally enter a price for that whole pack. Wholesale options, category, barcode, photo and expiry are available without filling them for every ordinary product. Drafts retain pack quantities and the original purchase price.

After creating a product, use **Receive stock** for purchases or **Count stock** for a shelf count. Editing product details preserves its stock unit and does not alter stock. The distinction between stock units and buying/selling conversions follows the approach described by [Odoo](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/product_management/configure/uom.html) and [Zoho Inventory](https://www.zoho.com/en-fr/inventory/help/settings/uom.html).

## Bills & VAT records (why this stays small)

Nepali VAT bills (and many plain kachcha bills) carry a QR code. The Bills
screen decodes it three ways — live camera, a photo already taken, or pasted QR
text — and reads the vendor PAN, bill number, date, taxable amount, VAT and
total **straight from the QR's own data** (`lib/vat-qr.ts`). There is no AI and
no network: the same QR always produces the same fields, everything it can't
confidently read goes to the confirm form by hand, and payment QRs
(Khalti/eSewa/Fonepay) are detected and rejected. Bikram Sambat dates are kept
exactly as printed and the **fiscal year** (Shrawan–Ashadh, e.g. 2082/83) is
derived for VAT filing; a built-in arithmetic check flags any bill whose VAT
isn't ≈13% of its taxable amount before you save.

**Storage:** the record itself is ~300 bytes — ten thousand bills fit in a few
megabytes of `shop.db`, and that data is the permanent archive. Photos are the
only space hog, so they are optional (kept per-bill if you scan from a photo),
compressed on the phone to ~100 KB before upload, stored on disk (not in the
database, so backups stay small), and **auto-pruned** on a retention setting
(default: keep 1 year) while the records stay forever.

**For the accountant:** one-click **CSV export** of any fiscal-year slice with
fiscal year, BS/AD dates, vendor, PAN, bill number, taxable, VAT, total.

## Units: base units and packs

Stock is always counted in one **base unit** per product — `pcs`, `kg`, or
`liter`. Anything else is a **sell unit** with a conversion factor, configured
per product in Stock → Edit:

- Wai Wai Noodles: base `pcs`, sells in `Pack ×12` and `Carton ×30`
- Rice (Mansuli): base `kg`, sells in `Bora (25kg) ×25`
- Mustard Oil: base `liter`, sells in `Tin (15L) ×15`

Selling 1 Carton decrements 30 pcs of stock; prices are per base unit, so the
math always stays exact. Stock can also be *added* in packs (buy 2 Bora →
+50 kg).

## Barcode support

- **USB / Bluetooth scanner**: the counter search box is always focused — scan
  and the exact barcode match drops into the cart instantly.
- **Phone camera**: the "Scan camera" button on the Counter. The dialog stays
  open so a whole basket can be scanned without re-opening the camera; there is
  a torch toggle, and a "type the barcode" fallback when a code won't read.
  Uses the fast native `BarcodeDetector` on Android Chrome and html5-qrcode
  elsewhere. Camera access requires a secure context, so use HTTPS on the phone
  (below). The same scanner is available on the Stock screen to fill a
  product's barcode field.

## Using from a phone (same WiFi)

| Command | What you get |
|---|---|
| `npm run dev:lan` | App reachable at `http://<PC-IP>:3000` from any phone on the WiFi. Everything works except camera scanning (browsers block cameras on plain HTTP). |
| `npm run phone` | App (dev mode) behind a self-signed **HTTPS** proxy at `https://<PC-IP>:3443`. Accept the one-time certificate warning on the phone and camera scanning works. |
| `npm run start:phone` | Same HTTPS proxy for the production build (`npm run build` first). |

Settings → Phone setup shows a QR code with the LAN address — scan it from the phone
and open the counter there. The cart, stock and khata are shared live with the
PC (same database).

## Hosted deployment (Vercel + Turso)

The same app also runs on Vercel (auto-builds on every push to `main`). Vercel's
serverless filesystem is ephemeral, so the hosted site uses **Turso** — libSQL
over the network, SQLite-compatible, so the desktop schema works unchanged.

The hosted database is a **separate** shop: it never syncs with the shop PC's
`prisma/shop.db`, and the two will diverge if bills are recorded in both.
Backups (`VACUUM INTO` snapshots) and file uploads (product/bill photos) write
to the local disk, so those screens are shop-PC features only.

First-time setup:

1. `turso db create kirana`, then `turso db tokens create kirana`.
2. In the Vercel project → Settings → Environment Variables, set
   `TURSO_DATABASE_URL` to the `libsql://…` URL and `TURSO_AUTH_TOKEN` to the token.
3. Create the tables (safe: it refuses if the database already has any):
   `TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… npm run db:push:hosted`
   (add `--dry-run` to preview the SQL).
4. Deploy from Vercel. Production builds upgrade the existing billing schema in a write transaction before promotion. Preview builds skip the upgrade. `GET /api/health` answers **204** when the hosted
   database is reachable, 503 when it is not.

Locally, both variables also accept a `file:` URL, which is how the hosted
mode is tested without a Turso account.

## Data & Backups

- All data lives in **`prisma/shop.db`** (single SQLite file).
- **Automatic daily backup**: opening the Reports page takes a safety snapshot
  if the last one is older than ~20 hours (the newest 30 backups are kept).
- **Settings → Backups → "Save backup to backups/ folder"** writes a timestamped,
  consistent snapshot (`VACUUM INTO`) into **`backups/`** — even mid-sale.
- **"Download database backup"** saves a copy into `backups/` *and* downloads
  it to the browser (API route `GET /api/backup`).
- Copy the whole project folder (or at least `prisma/shop.db` + `backups/`) to
  a pen drive at least once a week.

**Restore from a backup:** close the app, replace `prisma/shop.db` with a
backup file (rename it to `shop.db`), start the app again.

## How a Sale Works (under the hood)

The checkout runs in one **Prisma interactive transaction**: create the
transaction + items, verify and decrement stock for every line (writing a
`StockMove` ledger entry), and — for udharo/partial — add the remaining due to
the customer's `currentBalance`. A power cut mid-bill can never leave the books
half-written. Purchases, damage, corrections and counts go through the same
ledger, so Stock always reconciles. Recorded khata payments are stored as
`PAYMENT` transactions so the day report totals are always auditable.

## Run automatically at boot (shop PC setup)

So the app is simply *always there* after a power cut, install it as a systemd
user service (builds once, then starts on boot and restarts on crashes):

```bash
bash scripts/install-service.sh     # install + start now
sudo loginctl enable-linger $USER   # optional: start even before anyone logs in
```

`bash scripts/install-service.sh --remove` undoes it. Logs: `journalctl --user -u milan-grocery`.
For phone camera access alongside it, run `npm run start:phone` (HTTPS proxy on :3443).

### Backups even when the PC was off (optional timer)

The app snapshots the database at least once a day whenever Reports is opened.
If the shop PC might be off at closing time, add the nightly timer as a second
net (21:30, catches up on the next boot if missed):

```bash
cp scripts/milan-grocery-backup.{service,timer} ~/.config/systemd/system/
systemctl --user daemon-reload
systemctl --user enable --now milan-grocery-backup.timer
```

Restoring: Settings → Backups → **Restore** on any snapshot. It verifies the
file, keeps a `pre-restore-…` copy of the live books, swaps the snapshot in,
and asks for one restart. To bring a copy from a pen drive, drop the `.db`
file into the `backups/` folder first — it appears in the list.

## Updating the app

Shop settings → Updates shows the running desktop version. A safe update, in
order, on the shop PC:

```bash
git pull                 # or copy the project folder from the dev machine
npm install              # only if package.json changed
npm run db:push         # only if the schema changed (it says so)
npm run build            # production build (dev-only changes skip this)
systemctl --user restart milan-grocery   # or just restart the running app
```

Never `git pull` over a running sale — finish the bill first, the cart
survives a restart. `npm test` runs the full money/parser test suite if
anything looks off. The version constant lives in `lib/constants.ts`
(`APP_VERSION`) — bump it with every release so the footer stays honest.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the app for development (http://localhost:3000) |
| `npm run dev:lan` | Start reachable from other devices on the WiFi (HTTP) |
| `npm run phone` | HTTPS for phones — camera scanning works (one-time cert warning) |
| `npm run start:phone` | HTTPS for phones, production build |
| `npm run build` && `npm start` | Optimized production mode (slightly faster pages) |
| `npm run db:push` | Apply schema changes to the database |
| `npm run db:push:hosted` | Apply the schema to the hosted Turso/libSQL database (set `TURSO_DATABASE_URL`) |
| `npm run db:seed` | Add the 20 staple starter products (skips if any exist) |
| `npm run db:studio` | Browse raw data in Prisma Studio (http://localhost:5555) |
| `node scripts/clean-test-data.js` | Wipe test transactions/customers, keep products |
| `node scripts/test-vat-qr.ts` | Run the deterministic bill-QR parser tests (plain node) |
| `npm run lint` | ESLint over the app, scripts and browser tests (`--fix` prunes dead imports) |
| `npm run typecheck` | TypeScript over the app and the Next-generated route types |
| `npm run test:e2e` | Everyday shop smoke tests on a disposable database |
| `npm run test:workflows` | Build once, then check all browser workflows with isolated large-list and recovery fixtures |
| `npm run verify` | Lint, core correctness, desktop compilation, production build, types and browser workflows |

## Troubleshooting

- **"Table does not exist" or empty screens** → run `npm run setup`.
- **Weird Prisma errors after an update** → run `npm install` (regenerates the
  Prisma client), then restart.
- **Slow first page load in dev** → normal; Next.js compiles each screen once.
- **Two copies of the app running at once** → don't. SQLite allows one writer;
  close one instance before using the other.
- **Camera button says the camera is unavailable** → you are on plain HTTP.
  Run `npm run phone` and open the **https://…:3443** address it prints on the
  phone; accept the certificate warning once. Only the camera needs https —
  billing works on the http:// address.
- **Browser shows an old price/stock** → press F5 (the cart is never lost on
  refresh — only a completed sale clears it).
- Dev and production builds live in separate folders (`.next-dev` /
  `.next-prod`), so a `next build` can no longer corrupt the dev server's
  assets. If a page ever loads unstyled or buttons do nothing, delete both
  folders and restart.

## Tech Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · shadcn/ui
(Base UI) · Prisma 6 · SQLite · lucide-react icons · html5-qrcode · qrcode.
Server Actions for all mutations. Zero runtime network dependencies. Plus Jakarta Sans
and Noto Sans Devanagari are bundled locally, with their licenses in `app/fonts/`.
