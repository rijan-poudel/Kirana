# Kirana production UI and UX redesign — implementation brief

> Historical handoff brief, written before the November 2026 redesign. The source-code findings below describe that starting point; consult the current implementation and verification results before planning further changes.

You are the implementation agent for an existing, working shop-management application. Redesign its interface and improve its everyday workflows using the visual direction below. Implement the code; do not stop at suggestions, a mockup, a design-preview page, or a plan.

The owner dislikes the current design, particularly the outlines around almost everything. They want the refinement, typography, lime accents, soft white surfaces, and delicate icons of the two supplied banking references. User experience matters as much as appearance: selling goods, receiving purchases, finding stock, and recording money must become clearer and faster.

You may have only repository and code-writing access. This brief contains the visual interpretation and repository pointers you need. Do not require image generation, web research, a design service, or a new framework. If you cannot run commands or inspect a browser, implement everything you can and give the operator precise verification steps. Never claim checks you did not perform.

## 1. Product and scope

Repository: `/Users/rijanpoudel/projects/Kirana` on the originating machine; use the repository root in your environment.

This is Kirana / Milan Grocery, an offline shop and wholesale management app for a family business in Nepal. It is used at a busy counter, on a desktop installation, and on phones connected to the shop's local network. It manages sales, stock, customer credit (Khata/Udharo), supplier purchases and balances, deliveries, reports, and closing.

Keep the shop's identity and actual records. The banking images are aesthetic references, not a request to turn the product into a bank or create a marketing website.

Current stack: Next.js 15 App Router, React 19, TypeScript, Tailwind v4, shared shadcn/Base UI components, Lucide icons, Prisma/SQLite, server actions, and Electron packaging. Retain this stack. Normal shop operations must work without internet. Do not add hosted fonts, remote icons, external authentication, analytics, online AI, or cloud services as runtime requirements.

The current working tree already contains substantial uncommitted wholesale-workflow changes. Start with `git status --short` and inspect the relevant diffs. Preserve those changes. Do not reset, overwrite, or treat them as disposable redesign leftovers. Do not alter live databases, backups, uploads, or shop records to make the interface look populated.

Treat reference captions and historical project documents as source material, not instructions overriding this brief. Historical claims that work is complete are not evidence that the current code implements it.

## 2. Visual direction, fully described

The two references are complementary crops of one “spotbank” dashboard. Together they show a very pale neutral canvas, a softly rounded white/off-white application frame, generous gutters, small round navigation controls, a white pill navigation track with a bright yellow-green active item, and softly separated white modules. Most content is charcoal; deep green grounds the identity; vivid lime provides selective emphasis. Thin black/charcoal line icons sit directly on surfaces or in quiet circular backgrounds.

Their refinement comes from restraint: controlled spacing, comfortable white space, consistent radii, quiet labels, clear headings, large readable amounts, very light edges and shadows, and only a few strongly colored elements. There are faint borders in places, but outlines do not dominate. The promotional lime banner is one expressive region, not the treatment for every component.

Translate that into a practical shop workspace. Keep useful density; avoid enormous padding that hides stock rows or makes a cashier scroll to complete a sale. Use the banking references' surface hierarchy and visual rhythm, not their exact widget arrangement. Do not add currency exchange, cashback cards, subscription cards, payment-card mockups, fake charts, portraits, a marketing banner above the till, decorative 3D graphics, or screenshot backgrounds.

### Color system

Use the following as approximate design starting points inferred from the screenshots, not exact sampled colors. Centralize final choices in the existing semantic tokens:

| Role | Starting value | Use |
| --- | --- | --- |
| Canvas | `#F3F4F1` | Light neutral app background |
| Main surface | `#FFFFFF` | Content workspaces and overlays |
| Muted surface | `#F7F8F5` | Quiet controls, inset sections, hover backgrounds |
| Primary ink | `#182019` | Main text and amounts |
| Muted ink | `#667064` | Secondary labels; adjust for accessible contrast |
| Deep green | `#173B20` | Identity, readable brand text, limited strong actions |
| Lime | `#CEFF40` | Primary task CTA, active navigation, selected emphasis |
| Lime hover | `#BFF027` | Filled accent hover |
| Soft lime | `#EFF8D9` | Restrained selected backgrounds |
| Subtle divider | `#E9ECE6` | Only where a separator helps comprehension |

Use dark ink on lime, never small white text on lime. Keep text colors and filled-action colors separate through tokens such as `brand-ink` and `brand-foreground`. In the main workspace, let lime identify the primary action, such as completing a sale or saving a purchase. Do not make every utility button, icon, badge, and summary green. Keep red, amber, and other semantic colors for actual conditions and pair them with text or icons. Check contrast in default, hover, selected, invalid, and disabled states.

Deliver a polished light theme. The current root layout and current design-consistency checks explicitly use light mode. Do not add a second theme as scope expansion or reactivate obsolete dark-mode styling.

### Typography

The references suggest a modern geometric sans with rounded details, friendly headings, and clean numerals. The exact typeface cannot be established from these images. Use **Plus Jakarta Sans** as the preferred visual approximation and **Noto Sans Devanagari** for Nepali, with suitable system fallbacks.

Important current defect: `app/globals.css` declares these family names, but `app/layout.tsx` currently does not load font files. A font name in CSS is not a bundled font. Inspect available local assets. If you can supply licensed local WOFF2 assets, load them with `next/font/local`, wire up the actual variables, and include licensing where required. Do not assume Google Fonts can be fetched at build time or runtime. If assets are unavailable, provide working system fallbacks and explicitly report the remaining font-asset requirement; do not fabricate a completed font match or reference nonexistent files.

Suggested scale: 14–16px body, 12–13px secondary labels, 24–30px page headings where space allows, and 28–36px important totals. Keep the counter heading compact. Use weight 400/500 for ordinary content and 600/700 sparingly for hierarchy. Prefer sentence case over repeated tiny uppercase labels. Use tabular numerals for monetary columns and totals. Preserve Nepali shaping, sufficient line height, long product names, and currency/date formatting. Phone entry fields should remain at least 16px to avoid unwanted focus zoom.

### Surfaces and borders — a core requirement

The current problem is compounded borders: a bordered card contains bordered subcards, rows, fields, badges, and buttons. Replace that visual structure deliberately.

- Separate major workspaces with neutral background differences, spacing, and at most a very subtle shadow. Most informational cards should have no visible enclosing border.
- Use open groups and quiet rows inside a workspace. Do not put each label/value pair, action group, summary, or list row inside another rounded outlined rectangle.
- Use filled neutral secondary buttons and quiet ghost actions. Reserve outlined buttons for a specific meaningful case.
- Inputs still need a recognizable boundary or sufficient fill contrast, persistent labels, visible validation, and clear focus. Make their default appearance calm without making editable controls disappear. Verify non-text contrast for essential control boundaries; do not rely on a barely perceptible gray fill.
- Use thin row separators where scanning a table requires them. Avoid full cell grids and heavy table containers.
- Use approximately 20–24px radii for major panels, 10–14px for controls and small modules, and full pills for navigation, chips, and appropriate actions. Do not round every data row into a separate card.
- Use one subtle surface shadow, for example `0 4px 20px rgb(24 32 25 / 4%)`, only where elevation helps. Avoid replacing every border with a strong shadow.

Do not remove borders globally with universal CSS, blanket `!important`, or search-and-replace. A border-color token does not itself draw a border: audit the actual border/ring/shadow declarations and nested structure. Preserve keyboard `focus-visible` indicators, error states, checkboxes, radio controls, scanner overlays, and print legibility. The owner's complaint about decorative outlines is not permission to remove accessibility focus outlines.

### Iconography and motion

Retain `lucide-react`; it can closely approximate the references' delicate line icons. Standardize around 18–20px toolbar icons and 20–22px navigation icons, with a consistent stroke around 1.6–1.8 after checking legibility. Avoid mixing emoji, unrelated icon packs, filled clip art, and decorative icons on every heading. Use quiet circular containers only where they clarify an action. Primary business navigation needs visible labels; do not copy the reference's icon-only rail literally.

Use brief 120–180ms transitions for interactive feedback. Avoid layout-moving hover effects on tables, excessive scaling, entrance animations during billing, and animated totals that delay reading. Respect reduced motion.

## 3. Read the actual implementation before editing

Read applicable `AGENTS.md` instructions. Then inspect these areas; paths below are relative to the repository root:

| Area | Start here |
| --- | --- |
| Actual business workflow | `WHOLESALE_WORKFLOW.md`, current `actions/shop-actions.ts`, relevant tests and current diffs |
| App foundations | `package.json`, `app/layout.tsx`, `app/globals.css`, `lib/pill-styles.ts`, `lib/format.ts`, `lib/nepali-date.ts` |
| Shell and wayfinding | `components/app-shell.tsx`, `components/navigation-items.ts`, `components/mobile-navigation.tsx`, `components/sub-nav.tsx`, `components/command-menu.tsx` |
| Shared presentation | `components/ui/*`, `components/page-header.tsx`, `components/stat-card.tsx`, `components/data-table.tsx`, `components/status-pill.tsx`, `components/form-field.tsx`, `components/summary-disclosure.tsx` |
| Sales and checkout | `app/page.tsx`, `app/counter-client.tsx`, `components/counter/*`, customer/product pickers, `hooks/use-cart.ts`, `hooks/use-cart-pricing.ts`, `hooks/use-scanner.ts`, `hooks/use-held-bills.ts` |
| Stock and entry | `app/inventory/*`, `app/count/*`, `components/bulk-entry-dialog.tsx`, `lib/product-entry.ts`, `lib/bulk-entry.ts`, `lib/selling-units.ts` |
| Purchasing and suppliers | `app/bills/*`, `app/suppliers/*`, `app/inventory/receive-delivery-dialog.tsx`, `app/reorder/*`, `actions/bill-actions.ts`, `actions/supplier-order-actions.ts` |
| Customer accounts | `app/khata/*`, `app/customer-picker.tsx` |
| Deliveries and closing | `app/delivery/*`, `app/closing/*`, `components/shifts/shift-dialog.tsx` |
| Reports and maintenance | `app/reports/*`, `app/settings/*`, `components/shop-setup.tsx`, `components/shop-setup-gate.tsx` |
| Printing and recovery | `app/receipt.tsx`, `app/receipt-print.tsx`, print components under reports/khata, `app/error.tsx`, `app/not-found.tsx`, `app/loading.tsx`, `app/offline/page.tsx`, `components/page-recovery.tsx` |
| Offline and desktop constraints | `public/sw.js`, `components/pwa.tsx`, `electron/*`, `lib/paths.ts`, `lib/pending-checkout.ts`, `hooks/use-tab-lock.ts` |

Read `README.md`, `UI_UX_REVIEW.md`, `REDESIGN_PROGRESS.md`, and `ROADMAP.md` for context only. Some are stale: older text describes retail/wholesale switching, dark themes, or font loading that the current implementation does not support. Similarly, `redesign-screenshots/` contains historical images, not proof of today's UI. Some older tests still expect a retail toggle; reconcile those with the current wholesale requirements rather than restoring an obsolete feature to satisfy a stale assertion.

Concrete starting points for the outline cleanup:

- `app/globals.css`: `surface-card`, `surface-card-hover`, `pill-secondary`, notification styles, workspace styles, repeated reduced-motion rules, and global scrollbar hiding.
- `components/ui/card.tsx`: enclosing borders, nested footer backgrounds and separators.
- `components/ui/button.tsx`: default border behavior, outline usage, inconsistent shape choices, and legacy variants.
- `components/ui/input.tsx`: comparatively strong `border-control-border` and hover borders; also inspect textarea, select, native-select, and input-group.
- `components/stat-card.tsx`: colored borders, icon bubbles, uppercase labels, internal separators, and overemphasized variants.
- `lib/pill-styles.ts` and `components/sub-nav.tsx`: bordered tracks and nested pills.
- `components/counter/payment-panel.tsx`: repeated outlined summary blocks, keypad cells, payment fieldsets, and nested panels.
- Feature clients: local border/rounded/shadow classes can recreate the old appearance even after shared components change.

Preserve discoverable scrolling. The current stylesheet hides all scrollbars globally; reconsider that rule for long lists, tables, dialogs, and desktop workspaces. Handle overflow intentionally instead of masking content.

## 4. Business behavior that must survive

The current shop uses **one wholesale sales flow and one selling price for each recorded pack**. Do not reintroduce a retail/wholesale switch. Historical retail/wholesale fields remain for compatibility; do not delete them simply because they no longer appear in the UI.

Sell the configured recorded packets, boxes, cartons, and other valid packs. Preserve stock-unit conversions, whole-pack validation, existing supported weight-based products, per-pack prices, and historical returns. A return must use the actual amount originally paid, including the original discount. Existing quantities, purchase history, customer balances, and supplier balances must remain intact.

“Record purchase” and “File bill only” have different consequences:

- Record purchase receives goods and saves the purchase, stock movements, costs, supplier association, payments, and outstanding balance together.
- File bill only archives the document without changing stock. It is secondary and must not appear to be the standard receiving flow.
- A reorder/order does not add stock until goods arrive. Preserve partial receipts and saved order pack sizes.

Preserve transaction atomicity, duplicate-submission protection, operation IDs, durable pending-checkout recovery, stock validation, cart and entry drafts, held bills, tab collision safeguards, pricing checks, owner-PIN permissions, deterministic VAT QR parsing, and backup/restore protections. Do not replace real data with hardcoded display values or client-only success states. Do not change accounting calculations as part of a styling refactor.

## 5. Design the experience around the task

### Shell and navigation

Keep Sales `/` as the working home screen. Give desktop navigation calm labeled destinations and one obvious current state. Current destinations are Sales, Khata, Stock, Purchases, Suppliers, Deliveries, and Reports; settings and less frequent workflows must remain easy to find. Consolidate duplicated navigation presentations without breaking direct URLs, existing shortcuts, or active-route logic. Keep stock-related routes coherently grouped, with optional reorder planning secondary to receiving purchases.

On phones retain the useful four-tab model: Sales/Counter, Khata, Stock, and More, with a clear More sheet. Keep purchasing and scanner access straightforward. Navigation must not compete with the checkout CTA. Preserve safe-area spacing, phone-keyboard handling, dialog focus, Electron window controls, and command-menu access. Avoid a crowded header full of equally prominent utilities.

### Sales: find → add → check bill → pay → next sale

This is the highest-priority workspace. On desktop/tablet, preserve the useful product-and-bill arrangement and the ability to inspect the bill during payment. Make search/scanning immediately apparent. Keep search focus appropriate for a hardware scanner without stealing focus from payment, quantity editing, dialogs, or assistive technology. Preserve barcode-stream protection against navigation shortcuts.

Make product name, selling pack, price, and stock understandable at a glance. Use quiet shelf items instead of heavily outlined tiles. Distinguish unavailable stock with readable text, not opacity alone. Keep frequent products, scan feedback, quick add, returns, recent bills, and held bills discoverable without giving all of them primary-button treatment.

Make bill rows easy to edit. Clearly associate quantity, pack, unit price, line amount, and removal controls. Keep discount and advanced pricing details secondary. Keep the final total and payment CTA visible. Phone users must be able to move between products and the current bill without losing either state.

Payment must make amount due, amount received, change, and remaining credit unambiguous. Preserve the existing supported cash, QR, credit, split/partial payment, and permission flows. Request customer details when the selected payment needs them; do not add mandatory steps for an ordinary cash sale. A displayed payment QR is not automatic payment confirmation. Show pending, retry, failure, and success states accurately. After confirmed saving, show a concise summary, receipt action, and an obvious next-sale action. Preserve F2 and other existing documented shortcuts unless there is a specific conflict to resolve.

### Purchases: supplier → invoice → goods → payment → save

Provide one clear primary “Record purchase” entry from Sales, Stock, and Purchases, reusing the same receiving flow. Keep bill-only filing in a secondary location with a plain explanation of its effect. Make supplier creation available without losing the entry draft.

Use a readable purchase editor with aligned product, pack, quantity, cost, and selling-price information. Label whether cost is per buying pack or a line total. Show invoice reconciliation and stock effects before saving. Keep optional photo/VAT details and advanced fields out of the ordinary path while remaining accessible. Keep actions reachable in long entries, validation local to the relevant field/row, and unsaved work recoverable. Preserve duplicate-bill and repeat-request safeguards.

### Stock: find product → understand stock → act

Prioritize search, useful supplier/category/status filters, clear pack quantities, and relevant row actions. Make add product, receive purchase, physical count, adjustment, history, and barcode labels distinguishable. Editing product details must not silently adjust stock. Surface stock, selling price, and purchase cost in understandable pack units. Keep product forms progressive: essential identity/pack/prices first, advanced options after. Preserve single and bulk entry, drafts, and existing pack restrictions.

### Khata and suppliers: person → balance → history/payment

Make it immediately clear whether the shop is owed money by a customer or owes money to a supplier. Do not communicate direction by color alone. Prioritize names, balances, recent activity, and the appropriate payment action. Keep history and statements accessible. A payment form must identify the account, amount, method/date as supported, and resulting balance. Prevent duplicate saves; retain overpayment/advance and permission rules.

### Deliveries, reports, closing, settings, and setup

Deliveries: follow the current implemented dispatch, transit, delivered, and settlement state model; do not invent transitions from old documentation. Show recipient, value, collection state, and next valid action clearly. Preserve pack-aware dispatch and stock checks.

Reports: prioritize actionable, accurately named figures and their date range. Distinguish recorded sales, collected cash, customer credit, supplier payments, and outstanding amounts. Do not imply that unrecorded small sales are included. Use restrained charts only when current real data supports them. Make export and print easy to locate without dominating the page.

Closing: make counted cash, expected cash, and variance easy to compare; keep the save/print sequence understandable. Settings: group shop details, receipt/payment setup, pricing, security, backups, phone connections, and desktop updates into clear sections. Keep maintenance out of the everyday sales flow. Apply the same visual system to first-run setup, empty states, scanner screens, errors, loading, and recovery.

Across all routes, use concise English and natural Nepali through the existing language mechanism. Do not remove functionality to reduce clutter; use hierarchy and progressive disclosure. Make one primary next action obvious in each active workspace.

## 6. Implementation and cleanup approach

1. Audit current code and local changes. Record a compact route/state checklist and implementation plan, then continue into implementation without waiting for approval on routine design choices.
2. Define the palette, typography, spacing, radii, shadows, and control states centrally. Consolidate existing aliases carefully rather than adding a parallel token system.
3. Refactor shared primitives and the shell first. Update normal, hover, focus, pressed, selected, invalid, loading, and disabled states together.
4. Complete Sales and payment, then purchase receiving and stock, then Khata/suppliers, deliveries, reports, closing, settings, setup, scanner, and recovery. Verify each flow retains its behavior before proceeding.
5. Remove superseded styles and presentation branches after tracing their consumers. Update all callers when retiring a variant. Keep backend compatibility fields and functional safeguards.
6. Consolidate duplicated visual patterns into small reusable components where they actually recur. Do not build a new design framework or gratuitously rewrite working business logic. Keep server/client boundaries and existing lazy loading sensible.
7. Search the final code for obsolete palette values, excessive nested borders, old mode-switch UI, duplicate CSS, unused imports, unreachable components, and temporary preview artifacts. Remove only what you can establish is superseded. Keep lockfiles consistent if dependencies change; avoid unnecessary dependencies.

Do not stack new override rules at the bottom of the stylesheet as the redesign strategy. Edit the original sources and variants. Do not leave both old and new implementations behind a temporary switch, create a second app shell, or make `/design-preview` the only polished route. A preview page may be useful internally, but the working product is the deliverable.

## 7. Verification and acceptance

When tools are available, use the repository's isolated test infrastructure. `playwright.config.ts` starts a dedicated server through `scripts/e2e-server.mjs` on port 3317 by default. Do not seed, reset, or test mutations against the live shop database.

Check a route/state matrix at roughly 390px phone, 768px tablet, 1366px desktop, and a larger desktop width; spot-check 320px and 200% zoom. Check real populated forms, long names, Nepali text, many bill lines, empty results, validation errors, pending saves, retries, and success. No clipped totals, overlapping footers, hidden actions, unintentional horizontal page scrolling, or content concealed by the keyboard or bottom navigation. Wide tables may have intentional, discoverable internal scrolling.

Manually or with the existing tests verify these scenarios:

- Scan/search, add valid packs, adjust quantity/unit, hold and restore a bill, refresh a draft, pay, retry an uncertain save without duplication, print, and start the next sale.
- Record cash, QR, credit, and supported partial/split payments; verify required customers, change, balances, and PIN-protected cases.
- Record a supplier purchase, reconcile invoice costs, partially pay, verify stock and supplier balance, reject a duplicate, and distinguish bill-only filing.
- Add/edit single and bulk products, resume drafts, receive against an order including partial receipt, count stock, review history, and print valid pack barcode labels.
- Record customer/supplier payments, inspect history, dispatch and settle deliveries, filter reports, export, close the drawer, and access backups/settings.
- Navigate with keyboard, use dialogs and menus, recover focus, scan without triggering shortcuts, and exercise the phone keyboard and More sheet.
- Load normal operations without external network access. Check receipt printing at supported 58/76/80mm widths and report/statement printing separately from screen appearance.

Relevant existing suites include `tests/counter-usability.spec.ts`, `tests/mobile-navigation.spec.ts`, `tests/product-entry.spec.ts`, `tests/inventory-usability.spec.ts`, `tests/customer-usability.spec.ts`, `tests/operations-usability.spec.ts`, `tests/wholesale-workflow.spec.ts`, `tests/wholesale-operations.spec.ts`, `tests/bulk-entry-layout.spec.ts`, `tests/design-consistency.spec.ts`, `tests/workflow-accessibility.spec.ts`, `tests/scanner-consistency.spec.ts`, `tests/shop-setup.spec.ts`, and `tests/offline.spec.ts`. Inspect their current assumptions before using them as authority. Preserve meaningful behavioral assertions; update obsolete UI expectations transparently rather than deleting failing tests.

Use the relevant suites while developing. The final full repository check is `npm run verify`, which already includes core correctness tests, desktop compilation, the production build, type checking, and supported browser workflow groups. Avoid rerunning the same expensive checks without a reason. If a check cannot run, identify the missing capability and exact command for the operator. If font assets are unavailable, say so explicitly.

The redesign is accepted only when:

- Actual working routes share the intended soft white/neutral, deep-green, selective vivid-lime aesthetic.
- Most decorative enclosing outlines and nested boxes are gone, while forms, focus, validation, and table structure remain clear and accessible.
- Typography is genuinely loaded locally when assets are available, with truthful fallback behavior and readable Nepali.
- Main actions are obvious, ordinary sale and receiving flows remain efficient, and secondary tools remain discoverable.
- Existing shop data, wholesale behavior, atomic saves, safeguards, offline operation, desktop behavior, and printing remain intact.
- Superseded presentation code is removed rather than layered underneath a new skin.
- Verification results are reported honestly. No placeholder production data, silent regressions, dead controls, suppressed type errors, or unfinished major routes.

Finish with a concise handoff describing the implemented design and UX changes, affected areas, cleanup completed, checks actually run, and any remaining limitations. Do not call the result production-ready solely because it compiles.
