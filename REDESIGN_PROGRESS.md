# Milan Kirana POS — Redesign v2 Progress

**Branch**: `redesign/v2`  
**Current Phase**: Phase 1 (Design System + Shell)  
**Status**: In Progress  

---

## Phases Overview

- [x] **Phase 1: Design System + Shell**
  - [x] Color tokens & dark theme in `app/globals.css` (canvas `#F3F5F8`, surface `#FFFFFF`, brand `#1E4D43`, accent `#A6E86A`, status pastels)
  - [x] Plus Jakarta Sans & Noto Sans Devanagari typography with balanced scale
  - [x] `components/theme-provider.tsx` (next-themes integration)
  - [x] `lib/category-colors.ts` (centralized category pastel map)
  - [x] `components/app-shell.tsx` (top pill nav + circular icons + avatar dropdown + mobile bottom bar)
  - [x] `components/sub-nav.tsx` (secondary pill tabs with lime accent)
  - [x] `components/stat-card.tsx` (metrics cards with variant tints & trends)
  - [x] `components/status-pill.tsx` (standardized pastel status chips)
  - [x] `components/row-actions-menu.tsx` (kebab ⋮ popover menu)
  - [x] `components/data-table.tsx` (accessible responsive table with sticky headers and zebra striping)
  - [x] Restyled `components/ui/*` (Button, Badge, Card, Dialog, Input, Tabs, Chip)
  - [x] `components/page-header.tsx` v2
  - [x] Temporary `/design-preview` route (light + dark preview of all shared components)
  - [x] Playwright screenshots in `redesign-screenshots/phase-1/` (desktop 1440, tablet 1024, phone 390; light + dark)
  - [x] Lint + type-check + tests passing
  - [x] Commit + tag `phase-1-done`

- [x] **Phase 2: Counter (Core Billing Engine)**
  - [x] Split `counter-client.tsx` (reduced from 2,121 lines to 407 lines) into modular hooks (`useCart`, `useScanner`, `useHeldBills`, `useTabLock`) and components (`ProductShelf`, `CartPanel`, `PaymentPanel`, `HeldBillsBar`, `ScannerSheet`)
  - [x] Tablet-first two-pane layout: Product shelf on the left, live bill on the right simultaneously from 768px up (`md:`)
  - [x] Slide-in inline payment panel replacing modal: large total, quick-cash chips, numeric touch keypad, customer picker, Complete Sale (<3 taps/keys)
  - [x] In-panel receipt preview, printable thermal receipt & "New Sale" workflow
  - [x] Category-tinted tiles with centralized `lib/category-colors.ts`, quick-sellers row, sticky search with scan flash
  - [x] Persisted scan beep sound toggle with Web Audio feedback
  - [x] Playwright screenshots in `redesign-screenshots/phase-2/` (desktop 1440, tablet 1024, phone 390; light + dark)
  - [x] All 6 test suites and `tsc` passing
  - [x] Commit + tag `phase-2-done`

- [x] **Phase 3: Restyle All Other Pages**
  - [x] Udharo Khata (`/khata`) + split `khata-client.tsx` into `KhataCustomerDialog`, `KhataPaymentDialog`, `KhataHistoryDialog`
  - [x] Inventory (`/inventory`, `/count`, `/reorder`) + split `inventory-client.tsx` into `ProductDialog`, `StockAdjustDialog`, `StockMovesTable` with `InventorySubNav`
  - [x] Suppliers (`/suppliers`) & Bills (`/bills`) modernized with `SuppliersSubNav`, `StatCard`, `StatusPill`
  - [x] Deliveries (`/delivery`) + split `delivery-client.tsx` into `DispatchForm` and `delivery-dialogs.tsx` (`ProofDialog`, `SettleDialog`, `ReturnDialog`, `DeleteDeliveryDialog`)
  - [x] Reports (`/reports`, `/closing`) with pill tabs, clean metric stat cards, and restyled `PinLockScreen`
  - [x] Offline page (`/offline`) & PWA fallback
  - [x] Removed deprecated `sidebar.tsx`, `inventory-nav.tsx`, `suppliers-nav.tsx`
  - [x] Playwright screenshots in `redesign-screenshots/phase-3/` (24 captures: desktop 1440, tablet 1024, phone 390; light + dark across 8 pages)
  - [x] Verification (`tsc` clean + all 6 unit test suites passing)
  - [x] Commit + tag `phase-3-done`

- [ ] **Phase 4: New Functionality**
  - [ ] Pre-schema database backup (`backups/pre-redesign-<timestamp>.db`)
  - [ ] 4.1 `/dashboard` route with KPIs, top products, low-stock/expiring alerts, recharts sales trend & category breakdown
  - [ ] 4.2 Split tender & payment method tagging (Cash, Fonepay QR, eSewa, Khalti, Card, Bank, Udharo), additive `Payment` model, day-closing breakdown + tests
  - [ ] 4.3 Quick returns/exchanges from Counter with `ReturnRecord`/`ReturnItem` + stock/ledger reversal + tests
  - [ ] 4.4 Customer credit limit (warning @ 80%, stop/override @ 100%)
  - [ ] 4.5 Cashier shifts (`CashierShift` model, open/close counted vs expected variance)
  - [ ] 4.6 Itemized 13% VAT toggle on sales for PAN bills
  - [ ] 4.7 Product images upload (local WebP compression) + tile display
  - [ ] 4.8 Smarter reorder sheet (grouped by supplier + WhatsApp share)
  - [ ] 4.9 Notification bell dropdown (low stock, expiring <= 15d, khata over limit, overdue payables, backup reminder)
  - [ ] 4.10 Nice-to-haves: GS1 barcode parsing, receipt logo upload, scale/drive backup evaluation

- [ ] **Phase 5: Polish & Hardening**
  - [ ] Dark mode QA across all screens, WCAG AA compliance
  - [ ] Fix empty-string barcode unique error (sanitize `""` to `null`)
  - [ ] Fix SQLite locked (WAL mode + busy_timeout)
  - [ ] Virtualize/paginate product list & customer picker for 1000+ items
  - [ ] Update Playwright smoke tests, delete `/design-preview`
  - [ ] Final builds, documentation updates, commit + tag `phase-5-done`

---

## Decisions Made
- Starting autonomous execution on branch `redesign/v2`.
- Preserving all business logic in protected files (`checkout`, `voidTransaction`, `editTransaction`, `vat-qr`, etc.).
- Using next/font self-hosted `Plus_Jakarta_Sans` + `Noto_Sans_Devanagari` without external CDN dependencies.
