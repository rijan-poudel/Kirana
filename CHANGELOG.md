# Release notes

## v1.2.0 — Stock management first

- Make inventory the primary workspace, with stock overview, movements, counts and replenishment.
- Record physical receipts and issues independently of billing, including products without selling prices.
- Preserve product history when archiving or restoring products; filter and export stock history.
- Improve stock consistency, retry safety, reorder demand and database upgrade checks.
- Retain ordinary billing and saved receipt history; tax invoice issuance is unavailable in this release.
- Publish installers only after workflow and packaged upgrade verification.

## v1.1.8 — Customer statement navigation

- Keep the selected customer statement available after recording a payment or dismissing the payment dialog with Escape.

## v1.1.7 — Verified desktop upgrades and billing records

- Include the platform-specific database driver in the installer and verify it during packaging.
- Preserve the selected customer statement when closing its payment dialog.

## v1.1.6 — Issued receipts and sales reporting

- Reprint saved receipts and track cancellations in the PAN sales register.
- Record the signed-in billing operator and accept printed bill references with Nepali digits.
- Keep retried refunds from recording a second repayment and associate cash refunds with the drawer shift.

## v1.1.5 — Owner lock, bill numbering and phone inventory

- Stock history opens directly from the stock list or navigation bar and loads the latest movements for the selected product.
- Phone inventory keeps the product list within reach and groups stock overview filters under Stock summary & tools.
- Sales and purchases now keep separate persistent bill sequences across voids and deletions.
- Editing product details preserves a legacy retail price when its selling price stays the same.

### Money and records

- **Refunds now need the owner PIN.** Returning an item put stock back and could cut a customer's khata balance with no PIN at all, from any device on the shop WiFi. It now takes the same lock as voiding a bill, and the counter answers the refusal with the usual PIN prompt so a helper is never left at a dead end.
- **Stock intake takes the PIN only where money moves.** Recording a supplier cost — what the shop owes the vendor, or cash paid to them — is owner-gated like `Record supplier payment` already was. Taking stock in without a cost stays open to helpers.
- **Wrong PINs are counted everywhere, not just on the unlock form.** The 5-attempt lock could be sidestepped by verifying through the credit-limit override, which never counted the guess. Every path that accepts a PIN now shares one lock.
- **Editing a bill re-computes its VAT.** A corrected PAN bill kept the previous total's taxable/VAT figures, so the printed tax invoice and the accountant's CSV showed parts that no longer added up to the whole.
- **Restore swaps the database the app is actually using.** The live file was hardcoded to `prisma/shop.db`, which a packaged install does not use — restore failed, or worse, replaced a file the app was not serving from.
- **Vendor bill numbers survive past 99,999.** One numbering site compared the padded numbers as text, where `"100000"` sorts below `"99999"` and every later insert collided.

### Counter

- **"Save Only" no longer adds the product to the bill.** It stocked the shelf and billed the customer at the same time, leaving an item with no cost price that Checkout then refused to take.

### Nepali dates

- Bikram Sambat conversion no longer silently reports a year's first day for a date outside the month tables it covers, which mislabelled the whole of BS 2081's final day. Out-of-range days now stay inside their own year.

### Housekeeping

- Added ESLint (flat config, `npm run lint`, wired into CI and `verify`) and cleared the whole backlog: dead imports, unused state, and several places where a rule's advice would have changed behaviour are now recorded with the reason at the line.
- Removed three unreferenced modules and made `Badge` honour the `render` prop it advertises.

## v1.1.4 — Unpublished candidate

The installer upgrades passed, but release verification caught intermittent navigation failures entering Stock history. v1.1.5 includes the navigation fix.

## v1.1.3 — Workflow and interface refinement

- Consistent top navigation, dark-green selection, soft-green hover states, spacing, and corner radii.
- Quieter sales cards and bill rows, a held-bills control in the bill toolbar, and steady counter controls.
- Clearer checkout with prominent cash entry, visible change or credit recorded, and New Sale as the primary completed-sale action.
- Required-first customer, supplier, and delivery forms; preserved drafts; inline product errors with reliable focus and visible explanations on phones.
- Floating customer statements, stock filters, and workflow summaries that keep lists in place. Independent import, label, and purchase editors.
- Mouse-friendly category navigation and retained keyboard/wheel scrolling with hidden scrollbar tracks.
- Scanner startup recovery, compact minimization, and keyboard toggling.
- Cross-platform scrolling checks use an overflowing viewport rather than assuming every report needs scrolling.
- Packaged upgrade verification completes first-run onboarding in its disposable old-version installation before opening Updates. It leaves configured shops unchanged.

v1.1.2 was an unpublished candidate; its upgrade-test fixture stopped at first-run setup. v1.1.3 retains the application improvements and corrects that fixture.

Validation covered 29 core correctness suites, desktop compilation, production build/type checking, 272 workflow cases, and a 20-view accessibility/overflow audit. Both packaged upgrade checks remain required by the release workflow before publication.

## v1.1.1 — Stable v1

### Daily shop work

- Unified wholesale billing with configured selling packs, readable prices, discounts, held bills and interrupted-sale recovery.
- Clearer stock, purchase bills, customer accounts, supplier advances, deliveries, reports and closing screens.
- English and Nepali shop setup with receipt branding and a live preview.
- Faster searches and progressively loaded lists while totals and exports cover all matching records.

### Usability

- Responsive phone, tablet and desktop layouts with larger touch controls and accessible keyboard navigation.
- Rounded bill rows, immediate financial totals, steady controls and floating notifications that clear checkout.
- Improved form validation, focus recovery, saved drafts and empty-state actions.
- Consistent light/dark themes and initial rendering in the saved language.

### Desktop distribution

- macOS Apple Silicon disk image and Windows x64 setup wizard.
- Application, installer, dependency lock and tag versions checked together before release.
- Full shop workflow verification and both platform builds must pass before publication.
- Existing-installation upgrade tests verify both packaged apps before publication.
- Installers are staged in a draft release and published together with SHA-256 checksums, avoiding Actions artifact-storage limits.
- Backup extraction resolves its destination before checking archive boundaries, allowing valid relative destinations on Windows as well as macOS.

Save a full backup before upgrading. Existing shop data remains in the persistent Kirana app data folder. Intel macOS builds are not provided. Physical cameras, USB scanners and receipt printers require checks on the shop's own hardware.

### Release verification

The local release check passed all 29 core suites, Electron compilation, the optimized production build, TypeScript checking and 181 browser checks across all seven workflow groups. Twelve browser cases were skipped because they apply to other fixture groups; proprietary-data verification skipped without private fixtures. Release version consistency and GitHub Actions workflow validation also passed. Packaged macOS and Windows upgrade verification runs on their respective release runners before publication.
