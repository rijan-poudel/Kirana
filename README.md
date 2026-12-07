# Kirana

**Offline-first stock management and counter billing for small retailers and wholesalers in Nepal.**

Know what is on the shelf, what came in, what went out and what needs ordering. Kirana brings physical inventory, purchases, supplier orders and stock counts into one workspace, alongside a full sales counter, khata (customer credit), deliveries and reporting. Stock management is the starting point, not a replacement for billing: sales update inventory automatically, and physical stock can be received or issued without creating a bill.

Designed for a real shop: runs locally without an internet connection, supports English and Nepali, and works on a shop computer or a phone connected to the same network.

[Download the desktop app](https://github.com/rijan-poudel/Kirana/releases/latest) · [Operator guide](CLIENT_SETUP_GUIDE.md) · [Release notes](CHANGELOG.md) · [Stock management plan](docs/STOCK_MANAGEMENT_PLAN.md)

[Engineering case study — design decisions, walkthrough and verification](docs/CASE_STUDY.md)

## What you can do

| Workspace | Purpose |
| --- | --- |
| **Stock overview** | Start with shortages, low stock, open supplier orders and recent movements. |
| **Product catalogue** | Find products by name or barcode, manage categories, selling packs, thresholds and archived products. |
| **Receive / issue stock** | Record physical stock in or out with a reason, even without an invoice or selling price. |
| **Stock count** | Compare shelf quantities with recorded quantities and save the differences. |
| **Movement history** | Review dated stock movements and export filtered records to CSV. |
| **Replenishment** | Review low-stock items and recent demand, group orders by supplier and track open orders. |
| **Purchases** | Record supplier invoices, goods, costs, payments and balances; optionally archive bill documents. |
| **Sales / billing counter** | Barcode-assisted counter billing, whole-pack prices, held bills, cash, QR, credit and split payments. |
| **Khata and deliveries** | Record customer credit, repayments and delivery status; review customer statements. |
| **Reports and closing** | Review sales and returns, export records, reconcile cash and inspect stock health. |

## See the application

Actual application screenshots from v1.2.0, generated using a disposable demonstration catalogue. No live shop records are shown.

### Stock overview

![Stock overview with shortage indicators, shortcuts and recent movements](docs/screenshots/stock-overview.png)

### Inventory and stock intake

| Product catalogue | Receive stock |
| --- | --- |
| ![Inventory product list with stock levels and selling packs](docs/screenshots/inventory.png) | ![Physical stock intake without a purchase bill](docs/screenshots/receive-stock.png) |

### Stock counts and reorder planning

| Count the shelf | Plan supplier orders |
| --- | --- |
| ![Stock count sheet](docs/screenshots/stock-count.png) | ![Reorder planning with suggested quantities](docs/screenshots/reorder.png) |

### Billing and mobile inventory

| Counter billing | Mobile inventory |
| --- | --- |
| ![Counter billing workspace](docs/screenshots/counter.png) | <img src="docs/screenshots/inventory-mobile.png" width="220" alt="Mobile stock management interface"> |

[Reproduce these screenshots](docs/screenshots/README.md).

## Daily stock workflow

1. Add a product and choose the smallest unit in which the shop tracks stock.
2. Receive stock when goods arrive; record a purchase separately when the supplier invoice and payment need to be tracked.
3. Record stock issues, damage or corrections. Counter sales deduct quantities automatically.
4. Count the shelf and reconcile differences against the recorded quantity.
5. Review movements, shortages and open supplier orders before replenishing.

A box containing 12 tracked packets has a conversion factor of 12. Receiving two boxes adds 24 packets. An archived product stays in historical records and can be restored later; it is excluded from active stock workflows.

See the [wholesale workflow](WHOLESALE_WORKFLOW.md) for pack setup, purchase costs and supplier balances.

## Install the desktop app

Download the latest **published** installer from [GitHub Releases](https://github.com/rijan-poudel/Kirana/releases/latest).

| Platform | Installer |
| --- | --- |
| macOS, Apple Silicon | `Kirana-POS-v<version>-macOS-AppleSilicon.dmg` |
| Windows 10/11, 64-bit | `Kirana-POS-v<version>-Windows-Setup.exe` |

The desktop installer bundles the runtime. Intel macOS is not included. macOS builds are ad-hoc signed, not Apple-notarized. Check the release's SHA256 checksums before installing.

**Before updating:** finish outstanding work and export a full backup from Shop settings → Backups. Packaged installations keep records in their persistent app data folder. Download the next installer or use Shop settings → Updates if configured.

The v1.2.0 source introduces the inventory-first workflow. Its installer release remains a candidate until the desktop workflow publishes verified assets.

## Billing and Nepal-specific workflows

Kirana supports NPR, English and Nepali, Nepal-date reporting, saved receipts, supplier PAN details and fiscal-year exports. Supported purchase-invoice QR formats are decoded locally; uncertain fields require manual confirmation.

**Tax invoices:** this release is not represented as IRD-approved billing software. Tax invoice issuance is unavailable; existing historical records remain available for review. Verify applicable requirements with your accountant before relying on exports for tax filing.

## Run locally from source

Requires Node.js 22.18 or newer and npm.

```bash
npm ci
npm run setup
npm run dev
```

Open `http://localhost:3000`. First-run setup asks for shop identity, optional logo, contact details and receipt paper size.

For a fresh demonstration catalogue, run `npm run setup -- --demo` instead of the normal setup. Seed data is skipped when products already exist.

For production mode:

```bash
npm run build
npm start
```

Development defaults to `prisma/shop.db`. Use `DATABASE_URL` to select a different SQLite database. Never point test or demo processes at live shop records.

## Use from a phone

Phones on the same trusted Wi-Fi use the shop computer's database. Each browser keeps its own active cart.

| Command | Purpose |
| --- | --- |
| `npm run dev:lan` | Local-network HTTP access during development |
| `npm run phone` | HTTPS proxy for phone camera scanning during development |
| `npm run start:phone` | HTTPS proxy for the production build |

Settings → Phone setup displays the LAN address and QR code. Browser camera access requires HTTPS; USB and Bluetooth barcode scanners can also be used at the counter. Do not expose the local shop server directly to the public internet.

## Architecture

| Layer | Technology |
| --- | --- |
| Interface | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS 4, Base UI |
| Business logic | Server Actions and shared stock/ledger services |
| Local database | Prisma and SQLite with WAL |
| Desktop | Electron, platform-specific Prisma engines, electron-builder |
| Hosted mode | Vercel and Turso/libSQL |
| Verification | ESLint, TypeScript, regression suites, Playwright and accessibility checks |

```mermaid
flowchart TD
    A[Desktop or phone interface] --> B[Next.js server actions]
    B --> C[Stock and ledger services]
    C --> D[Prisma]
    D --> E[Local SQLite]
    D --> F[Hosted Turso]
```

Stock mutations update the product balance and movement ledger together in a database transaction. Sales and purchases also record their related money and credit events in their transaction. The stock movement service supports independent physical movements and safeguards repeated submissions. Product archival preserves historical references.

Local and hosted databases represent **separate books**, not synchronized replicas.

## Hosted deployment

The optional Vercel deployment uses Turso because serverless local storage is ephemeral.

1. Provision a Turso database.
2. Configure `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` as private environment variables in Vercel.
3. Initialize an empty hosted database with `npm run db:push:hosted`. Use `--dry-run` to inspect SQL first.
4. Deploy. Production builds apply the supported additive schema upgrades; previews skip the upgrade.

`GET /api/health` returns 204 when the hosted database is reachable and 503 otherwise. Local file backups and uploads are intended for the desktop/local installation. Do not use a public, unauthenticated deployment for real shop records without appropriate access controls.

## Data safety and recovery

- Use the owner PIN for protected operations, and configure billing operators when needed.
- Stock counts, movements, purchases, returns and voids retain history for reconciliation.
- Export a local database snapshot or full `.kirana` archive (including saved images and bill photos).
- Check saved backups and rehearse recovery on a separate machine or directory.
- Keep live databases, credentials, uploads and backup archives out of version control.

See the [operator guide](CLIENT_SETUP_GUIDE.md) for backup verification, recovery, printing, deployment and update procedures.

## Development and verification

| Command | Purpose |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript checks (build first for generated route types) |
| `npm test` | Core correctness and design-system tests |
| `npm run test:e2e` | Browser smoke tests |
| `npm run test:workflows` | Isolated browser workflow and accessibility checks |
| `npm run build:electron` | Compile the desktop process |
| `npm run build:standalone` | Produce the desktop server bundle |
| `npm run verify` | Combined development verification |

Tests use disposable data. Release CI also verifies packaged upgrades on macOS and Windows before publishing installers and checksums.

## Project documentation

- [Stock management implementation plan](docs/STOCK_MANAGEMENT_PLAN.md)
- [Wholesale workflow](WHOLESALE_WORKFLOW.md)
- [Shop operator and recovery guide](CLIENT_SETUP_GUIDE.md)
- [Contributor guidance](AGENTS.md)
- [Changelog](CHANGELOG.md)

Kirana was built around the daily needs of a Nepalese family-run kirana and wholesale shop. Its priority is accurate physical stock, straightforward daily operations and preserving existing shop records.
