# UI and usability review — 11 November 2026

This pass reviewed the main shop routes at phone and laptop widths, plus the everyday workflows for billing, stock, khata, suppliers, deliveries, reports, closing, and settings.

## Changes delivered

- Cleaner product cards with color confined to category labels; prices have better contrast in dark mode.
- Product tiles support pointer, Enter, and Space through native buttons, with a visible keyboard focus ring and a separate unit picker.
- Stock remaining reflects quantities already in the bill. Frequent-item buttons disable when their default unit cannot be added.
- Search now shows result counts and offers one-step filter reset, restoring focus for the next scan. Catalog search text is normalized once per catalog update.
- Frequent items use a single scrolling row on phones. Stock workflow navigation also stays on one row, leaving more room for actual records.
- Phone form inputs use readable text sizes to avoid automatic zoom. Loading screens show translated status and a layout placeholder.
- Scanner, product creation, returns, recent bills, and cashier-shift code load when those tools are opened. Alert polling pauses while the app is hidden and cancels on navigation.
- Frequent products are ranked from the last 30 days of sales rather than the entire ledger.
- `npm run setup` creates local settings and initializes SQLite; `--demo` optionally seeds starter products. Existing settings and products are preserved. Database initialization explicitly creates a missing file before invoking Prisma, resolving fresh-install and test failures.
- Browser tests always run a separate server with a temporary database and backups directory. They cannot attach to a running shop server.

## Verification

- All 19 existing test suites passed; the proprietary-data comparison was skipped because its private fixtures are absent.
- 26 distinct browser checks passed across the workflow run and focused rerun. These cover 15 routes at phone/laptop widths, billing, receipt completion, mobile checkout, khata advances, stock receipt and counting, reorders, return/void review, closing, reload recovery, navigation, and the new counter interactions.
- Fresh setup and repeated setup were verified in a temporary project: 20 demo products, no duplicate seeding, existing settings preserved.
- Type checking and optimized production build passed. The Electron host also compiles successfully.
- Production counter first-load JavaScript: **269 KB before → 236 KB after** (about 12% smaller), measured with the same installed dependencies. This is a bundle-size comparison, not a hardware speed benchmark.

## Follow-up pass

- Stock renders the first 60 results and progressively reveals more. Search still covers the full catalog, and changing filters resets the visible batch.
- Stock cards on phones now show retail and wholesale prices. Empty searches offer a direct clear-filter action, and clearing restores search focus.
- Stock receipt, product editing, stock adjustment, barcode labels, scanner, and bulk-entry forms load on demand. Invalid stock-filter values are handled without an unsafe type cast.
- Negative margins use the danger color instead of the success color. Row action controls, menus, and filter pills have larger targets on touch devices.
- Number shortcuts ignore open dialogs and menus. Every new key cancels a pending digit shortcut, preventing a barcode stream from navigating away from the current task.
- Phone-scanner polling pauses while the tab is hidden, avoids overlapping requests, and resumes on return without advancing past unprocessed scans.
- Counter keyboard listeners update before the browser accepts input after rendering, so F2 follows the same payment readiness as the visible checkout button.
- Keyboard help uses the shared accessible dialog with managed focus, a close button, and Escape support. Opening it from the profile no longer causes errors in keyboard listeners, and its screen shortcut list correctly says 1–6.
- Optimized stock first-load JavaScript: **287 KB → 213 KB** (about 26% smaller than after the first pass). Both figures use the same installed dependencies.
- The follow-up passed the 19-suite test runner and production build. Thirty distinct browser checks passed across the stock, workflow, counter, and billing runs. Three affected keyboard/payment flows were also repeated three times successfully. Large-catalog checks use a disposable 120-product database; the immediate-F2 regression and profile-help check passed in the final counter run.

## Customer and checkout pass — 12 November 2026

- Customer selection now follows the visibly highlighted result. An exact name elsewhere in the list can no longer override the selection when pressing Enter. Input composition and held Enter keys are ignored while choosing a customer.
- Escape cancels inline customer creation without also closing the payment screen. Customer search labels, empty messages, and draft actions are localized; credit limits accept decimal amounts.
- Payment keyboard listeners update with the rendered payment method, keeping immediate Enter presses subject to the current digital-payment verification rules. Cash keypad buttons have larger touch targets.
- Cart pricing uses a memoized product lookup rather than searching the entire catalog for every bill line.
- Khata shows 60 accounts initially, searches every account, and progressively reveals more. Customer creation, bulk entry, statements, payments, and refunds load only when opened. Filter reset returns focus to search.
- The primary Add Customer action comes first, with a shorter secondary bulk-entry label to fit phone screens.
- Khata first-load JavaScript: **259 KB → 207 KB**, approximately 20% smaller with the same installed dependencies. This measures download size rather than elapsed hardware performance.
- All 19 existing test suites passed (the private-data comparison remains skipped without its fixtures). Eighteen browser checks passed in the final customer and billing run. The optimized production build passed. Customer checks use an isolated 102-customer database and cover highlight selection, input composition, form cancellation, full-list search, and immediate QR verification enforcement.

## Purchase bills and deliveries pass — 12 November 2026

- Bills and deliveries initially render 60 matching records, with a Show more action. Search still covers the complete list, and bill totals and CSV exports use every matching bill rather than only the visible batch.
- Bill scanning/review and delivery entry/proof/settlement/return/delete tools load on demand. Closing and reopening entry forms preserves drafts.
- Empty delivery searches offer Search all stages, retaining the search term while including history. Empty-stage views can show all deliveries, and clear-search actions restore focus.
- Upcoming now excludes settled, returned, and canceled deliveries. Status advances show Updating and disable competing action buttons during the request.
- Delivery cards have specific accessible names, item toggles expose expanded state, and item details can be scrolled horizontally with the keyboard on phones without overflowing the page.
- Initial JavaScript downloads: purchase bills **222 KB → 207 KB**; deliveries **220 KB → 209 KB**, with the same installed dependencies. These are bundle measurements rather than elapsed speed benchmarks.
- The isolated operations fixture contains 120 purchase bills and 80 deliveries. All 12 targeted browser checks passed, covering all-record totals/CSV, batching, search into history, upcoming filtering, status feedback, phone item scrolling, saved drafts, and the existing route/accessibility checks. The optimized production build passed.

## Backup and recovery pass — 12 November 2026

- Backup links explicitly download files, and page progress ignores API/download requests. Downloading a database or full archive no longer leaves the navigation indicator running. Progress labels follow the selected language and nested SVG link clicks are handled safely.
- Settings awaits its first automatic snapshot before listing backups, displays the latest snapshot, and explains the difference between database-only downloads and full archives.
- Saving, restoring, and USB export share an immediate busy guard. Conflicting controls disable during these operations, repeated save clicks are ignored, and failures release the controls. Restore still requires a separate confirmation; cancellation was tested without replacing records.
- Full archives now use SQLite VACUUM INTO to capture committed WAL data, then read both database bytes and manifest counts from the same verified snapshot. Previously a blocked checkpoint could leave recent committed records outside the copied main file.
- Full archive filenames include a unique identifier so two exports in the same second cannot replace each other's files.
- All 19 test suites passed, including new blocked-checkpoint and same-second archive regressions. The private-data comparison remains skipped without its fixtures. Four backup UI checks and four offline/recovery checks passed; downloads were checked for a valid SQLite header and a decompressible full archive. The production build passed.

## Broader workflow integration — 12 November 2026

- Suppliers now load their forms and history tools on demand, render accounts in batches of 60, search addresses as well as names and phone numbers, and restore search focus when filters are cleared. Failed history requests offer Retry; incomplete history cannot be copied as a statement. Clipboard failures show usable feedback, and payments refresh the open history.
- Reports render transactions in batches while preserving full-list receipt navigation. Bill searches accept a leading # and mixed case. Preview and printing share the same complete receipt data, including recorded VAT, taxable amount, operator and advance applied. Date changes show loading feedback, retain the selected tab, and reject future dates. Dates use fresh document navigation to avoid a stuck transition during initial page setup; Back and Forward restore usable controls.
- Closing states explain whether cash matched, was short, or was over. Closing and reorder forms load on demand, and supplier-order search resets restore focus.
- Settings navigation stays in one scrolling row on phones and keeps the selected section visible. Phone setup offers copyable billing and camera links, QR codes, alternate local addresses and a missing-network message. Physical network interfaces take priority over VPNs; URL handling preserves the correct ports and secure connections.
- Integration testing exposed a live database concurrency fault when a full archive opened the shop database through a second SQLite implementation. Full exports now take their snapshot through the existing Prisma connection and await its initialization. Snapshot inspection uses only the separate snapshot file. A browser regression repeatedly downloads full archives and opens stock, reports and khata afterward.
- `npm run verify` checks core correctness, desktop compilation, the production build, types and every browser workflow group. `npm run test:workflows` builds once and runs the browser groups against the optimized app, each with a disposable database and its own representative records. This avoids development compilation and automatic reloads interrupting active forms. CI uses the same workflow runner.
- Final verification passed: all 20 core suites, desktop compilation, the optimized production build, explicit type checking and all 57 browser checks (37 everyday workflows, 4 large-catalog checks, 4 customer checks, 5 purchase/delivery checks and 7 supplier/report/settings checks). The proprietary real-data comparison skips when its fixtures are absent. Phone screenshots of suppliers, backups and phone setup were visually reviewed. No live shop records were used.

## Product entry and notification refinement — 12 November 2026

- Researched item identification and inventory unit conversions using the official [Odoo unit-of-measure documentation](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/product_management/configure/uom.html), [Zoho Inventory unit groups](https://www.zoho.com/en-fr/inventory/help/settings/uom.html), [Vyapar inventory guidance](https://vyaparapp.in/videos/how-to-manage-inventory), and [GS1 product identification guidance](https://resources.gs1ie.org/helpdesk/how-do-i-identify-my-products-and-cases). The design distinguishes a sealed packet as one item from loose weight or liquid, and converts buying packs into the single stock unit. The product flow applies these documented inventory patterns to the existing shop ledger.
- Product entry asks what is sold, how stock arrives and what customers pay. It offers item/weight/volume choices with examples, product-specific pack sizes, whole-pack plus loose stock entry and purchase cost per buying pack. A summary shows the resulting stock, stock-unit cost and actual selling unit/price, including pack-only products. Wholesale, category/barcode and photo/expiry options are grouped separately.
- Buying-only packs are the default. The backend now accepts positive fractional and one-unit buying packs, such as a 500 ml bottle containing 0.5 liter. Existing whole-pack sale validation remains in place. Receiving defaults to the configured buying pack and continues to use the existing stock ledger.
- Existing products keep their stock unit. The former editable stock quantity in product editing was ignored by the update operation; the revised form shows current stock and explains Receive stock versus Count stock. Drafts retain the original quantity and cost entries, with compatibility for older drafts. Renaming or removing a pack preserves the stock and cost. Conversion tests cover decimal rounding and partial-pack boundaries.
- Product validation errors appear inside the dialog and receive keyboard focus. Product entry uses a conventional dialog; floating preview controls no longer cover the fields. The phone footer uses a compact action layout.
- Temporary notifications use solid theme surfaces, readable text, status icons and an internal dismiss button. A shared notification row above main content replaces the overlapping toast position. Hold/restore updates reuse the same notification. Phone and desktop checks verify that notifications do not overlap main content and do not steal search focus.
- Scrollbar tracks are hidden globally while preserving scrolling and existing keyboard-scrollable containers. Browser checks verify that the product shelf still scrolls. The isolated browser server now defaults to port 3317, keeping it separate from the user preview on 3315.
- Final `npm run verify` passed with the user preview running separately: 21 core suites, desktop compilation, production build, type checking and all 69 browser checks (49 daily/product/notification workflows plus the 20 larger-data and supplier/report checks). The private-data comparison skips without its fixtures. Notification and product-entry screenshots were visually reviewed at phone and desktop widths. The preview retains its previous demo database records.

## Phone navigation refinement — 12 November 2026

- Followed the user's preference for cleaner Android-style bottom tabs, informed by the official [Android navigation bar guidance](https://developer.android.com/develop/ui/compose/components/navigation-bar). The phone bar now has four destinations: Counter, Khata, Stock and More. Icons are 24 px, touch targets are at least 48 px, and the selected icon has a separate indicator with a quiet label below it. Dark-mode selection and icons use a brighter accent for contrast.
- More opens a bottom sheet containing the remaining screens with larger link targets. Its heading and close button remain visible while scrolling on short screens. Escape returns focus to More, route selection closes the sheet, and resizing to desktop closes it. Scanning is available as a top-bar quick action and within More. Desktop Workflows keeps its existing presentation.
- A shared navigation inset reserves space for content and the floating checkout shortcut, including the bottom safe area. A viewport/focus listener hides navigation and floating checkout while a phone keyboard reduces the visible typing area, without treating small browser-toolbar changes as a keyboard. Header sizing and notification positioning remain aligned.
- Final verification passed: 21 core suites, desktop compilation, production build, explicit type checking and all 75 browser checks. Six new checks cover 320/390/820 px navigation, tab selection, the bottom sheet and focus, checkout separation, simulated keyboard resizing, Nepali labels, dark mode and a short landscape screen. Dark sheet icon contrast is checked against the 3:1 non-text threshold. The proprietary-data comparison remains skipped without its fixtures. Keyboard behavior was simulated in Chromium; physical phone keyboard and gesture testing remain outside these checks.

## Scanner theme and component consistency — 12 November 2026

- Removed the phone scanner's always-dark page skin and its separate sticky header. It now uses the shared PageHeader, Button, Badge, Amount and EmptyState components with semantic surface, border, ink and status tokens. Camera permission/startup errors follow the selected site theme; live video retains a contrasting camera overlay.
- Aligned the minimized counter scanner's frame, title bar, controls and parked/error states with the shared theme. The shared empty-state icon treatment now has a readable dark-mode accent, improving empty screens elsewhere too.
- Separated scanner result/history rendering from camera behavior. The scanner query selects only the catalog fields used by this screen, and barcode lookup uses an indexed map. Product prices follow the same selling-unit rules as the counter, including full-pack prices.
- Sound and destination changes use current callback state without restarting the camera. Camera errors offer an explicit retry. Error copy and controls follow the selected language.
- Delivery feedback has separate local, sending, sent and failed states. Sent reports acceptance by the local scan endpoint; the counter must remain open to consume it. Failed requests do not display success, and a late response cannot replace a newer scan's current status. History keeps input order even when requests complete in a different order. Price-check mode does not send scan requests.
- Final verification passed: all 21 core suites, desktop compilation, production build, type checking and all 85 browser checks. Ten scanner regressions cover both themes at phone/desktop widths, live theme switching, camera retry and stable controls, successful/failed delivery, late responses and minimized scanner surfaces. Camera permission and delivery responses were mocked; physical camera/torch operation remains outside these checks. The private-data comparison still skips without its fixtures. The updated preview was visually checked in light/dark mode with no client errors, using price checks only and preserving demo records.

## Shared visual polish and accessibility — 12 November 2026

- Added a shared readable brand-text token, separate from filled-button colors. Links, amounts, section labels and notification icons now follow the active theme. Focus borders use the same theme-aware ring color. Removed faded placeholders and shortcut hints where they reduced readability.
- Standardized native dropdowns through a small shared control, retaining native phone pickers, form values and existing handlers while sharing focus, disabled and touch styling.
- Populated bills now label their selling-unit and price controls. Applied discounts retain readable dark-mode text. Sold-out shelf tiles use a dashed border and an explicit status rather than fading the whole card and its stock details.
- Quick navigation uses a softer selected-row surface so descriptions and icons remain readable in both themes, with the same dark backdrop treatment as other dialogs and clear margins on phones. Shortcut badges keep white text readable in resting and hover states, including the extra badges on wide desktop navigation.
- Reports expose a visible receipt button on phones and a native keyboard receipt action in desktop rows. Charts use semantic theme colors, unique gradient identifiers, a dashed profit line and the device's reduced-motion preference. Shared CSS also respects reduced motion.
- Missing-page and error recovery share one themed layout, with native navigation links and clear recovery actions. Error details remain in logs; the regular error view retains the instruction to check a saved record before submitting again.
- Added development-only automated accessibility checks to the normal workflow checks, covering both themes, phone/desktop widths, populated bills, discounts and product entry, plus 320 px missing-page recovery and reduced-motion dialogs. Separate report checks exercise keyboard entry, focus return and steady charts.

- Validation passed: all 21 core suites, desktop compilation, optimized build, explicit type checking and all 95 browser workflows. The final shared-screen checks were rerun after the quick-navigation styling changes. A separate automated audit covered 98 page/form/hover states across 390/1366 px in both themes, plus four wide-navigation screens per theme at 1600 px, with zero detected violations. It includes populated, sold-out and discounted bills, product/customer/delivery/payment entry and missing-page recovery. Tests check WCAG A/AA rules that the automated engine can evaluate; this is not a claim of complete conformance. The private-data comparison skips without its proprietary fixtures.
- Phone and desktop screenshots were visually reviewed. The final preview on port 3315 returned successful scanner responses in both themes, with no client errors or horizontal overflow. Phone quick navigation retains side margins. Demo records were preserved; camera access was mocked during browser checks.

## Stock counting refinement — 13 November 2026

- Count sheets initially render 60 matching products and reveal more on demand. Search covers the full catalog; reviews, variance totals and saved drafts retain all entered counts. The existing fill-visible-blanks tool applies only to the displayed batch.
- Enter advances through the full filtered sheet and reveals the next batch before moving focus. Empty-search recovery restores search focus. Invalid quantities hidden by a search or a collapsed batch are revealed and focused before review; sheets containing only invalid entries can now invoke that validation.
- Count scanner and save shortcuts ignore other open dialogs and menus. Held Enter and input composition do not increment counts or advance quantity fields.
- Added four browser regressions to the existing large-catalog workflow group for batching/draft/review consistency, keyboard progression, hidden invalid entries and dialog shortcut isolation. All 21 core suites passed, and production compilation and type checking passed. Browser execution was attempted but blocked by this session's local-server restriction (`listen EPERM` on 127.0.0.1:3317); the new browser checks are not claimed as passed. No live shop records or schema changes were involved.

## Reorder planning and complete order history — 13 November 2026

- Reorder plans display 60 products initially and reveal more on demand. Product search reaches the full matching catalog; overall and supplier review actions retain every matching candidate rather than only the displayed batch. Supplier counts continue to describe the full group.
- Reorder view controls use the shared keyboard-operable segmented control. Stock/category filters expose selected state through shared chips, narrow-screen controls wrap, search uses the shared phone-readable input, and clearing search or filters restores focus. Empty suggestions offer a direct action to show all low-stock products.
- Supplier selection loads when an order review opens. Optimized reorder first-load JavaScript fell from 215 KB to 178 KB, approximately 17%, with the same installed dependencies. This is a download-size measurement, not a hardware timing benchmark.
- Closed supplier-order history is now paged in the database with 20 orders per request. Searches cover the complete archive by supplier or product, including records beyond the initial page. Staff can load older records without changing screens. Requests show loading and retry states, reject invalid parameters, suppress stale results after search changes and avoid overlapping load-more requests.
- A new disposable SQLite regression verifies complete archive search, pagination at equal timestamps, closed-only results, serialization and invalid search inputs. The complete 22-suite core runner passed; the proprietary-data check still skips without private fixtures. Production build and type checking passed. Four browser regressions were added for reorder batching/full reviews, small-phone keyboard/filter recovery and archive loading/retry. Browser execution remains subject to the local test-server restriction noted above.
- An attempted Git checkpoint was blocked because this session cannot create `.git/index.lock`. No commit or push has completed; existing work remains in the working tree.

## Glance bulk-entry workspace — 14 November 2026

- Bulk products and customers open in a nearly full-viewport floating workspace, with safe-area margins, fixed header/footer actions and expand/restore controls. Other Glance dialogs keep their existing sizing.
- Desktop product entry includes a live preview beside the editor, with stock, cost, retail/wholesale pack prices and the cost of opening stock for complete rows. The preview follows the focused row and links back to it. Narrow layouts stack the preview below the editor.
- Extra fields expand directly beneath the relevant row. Custom stock units have an explicit helper. Enter/Shift+Enter move through entry fields; the last field can add a row. Ctrl/Cmd+Enter explicitly submits or reviews the batch, while composition and held Enter keys do not trigger repeated actions. An immediate guard prevents overlapping submissions.
- Camera code loads only when scanning is requested. Six browser checks cover workspace size, actions on long phone sheets, expand/restore, preview values, keyboard progression and inline row details; the existing draft/pack regression remains included in the targeted run.

## Steady counter price refresh — 14 November 2026

- Routine price refreshes no longer insert a Checking current prices row above the bill. Existing price details stay visible while new quantities are entered, and the checkout control retains its visual weight during background checks. Actual errors still show retry feedback.
- The last verified rate is kept provisionally for the same product/unit and customer/mode/VAT context. Display-only quotes never act as current verification; pending totals use the latest quantity, and checkout remains blocked until the new response arrives. Manual rates and explicitly selected suggestions retain their intended behavior.
- A dedicated regression covers current-quantity totals, packs, manual and legacy prices, expired suggestions, and rejection of display-only or persisted quotes as payment authorization. A browser regression holds the price request open during rapid additions and checks stable price details and row height.
- The production build and type checking passed. The full 23-suite core runner passed, including the new display regression; the proprietary-data check skipped because its private fixtures are absent. Browser execution could now start the isolated server, but the standard Playwright browser is absent. An installed Chromium-based alternative aborted before loading any test pages, so browser checks are not claimed as passed.

## Product and receiving workspace refinement — 14 November 2026

- Single-product entry now uses the large Glance workspace. Header and Save/Cancel actions stay outside the scrolling form. Wide screens show a sticky live summary, product name, stock, cost, selling unit and pack conversions. Section shortcuts scroll to and focus the relevant inputs. Expand/restore preserves entered data. Collapsed details open before native validation focuses an invalid field.
- Delivery receiving uses the same spacious workspace with a fixed header and action footer. Long receipts keep the item count and Save/Close accessible. Repeated Enter and input composition no longer advance delivery quantity entry. Narrow product-name controls can shrink within a receipt row.
- Bulk entry labels its full-pack price as Wholesale / pack, explains which counter mode uses it, and shows its equivalent per-stock-unit rate. Pack sizes use the more general Units per pack wording. Single-product buying packs show conversion and wholesale price guidance too. No pricing rules or database schema were changed.
- The counter explains retail and wholesale through on-demand help. Selling-unit choices distinguish 1 pack from its contained quantity and total price. Long unit labels wrap, category labels can break across lines, and the phone search field uses a readable 16px font.
- Quick Add stacks price/unit fields on small phones, explains custom units, associates name/price errors with their inputs and focuses the first invalid field. Long barcode badges wrap. Shared custom-unit/category dropdowns now forward helper/error accessibility attributes, translate custom-value and trigger labels, and provide larger touch options. Shared info controls have larger touch targets; phone entry controls use 16px fonts to avoid browser focus zoom.
- Added nine browser regressions covering 320/390/820/1440px product workspaces, live pack rates, help associations, long delivery receipts, Quick Add validation and counter pricing guidance. Updated existing bulk-entry checks for the clearer labels. All 23 core suites passed (the proprietary-data check skips without its fixtures). Production build and type checking passed. Browser discovery lists the targeted tests, but execution is unverified: the isolated test server cannot bind 127.0.0.1:3317 (EPERM), the normal Playwright browser is absent, and downloading it to a writable temporary directory fails DNS resolution.
- Git staging was attempted and failed because the workspace cannot create .git/index.lock. No commit or push completed.

## Checkout and recent-bill refinement — 14 November 2026

- Checkout keeps the total above its scrolling entry area. Phone payment choices use a two-column grid with short explanations for Cash, QR, Udharo and Split. Back/Close/Cancel controls have clearer focus and touch treatment.
- Split payments use numbered groups with visible Method and Amount labels, shared phone-readable controls, larger removal actions, inline negative/invalid amount feedback and linked error descriptions. Fill-balance arithmetic and payment validation rules are unchanged. The entry area is inert while a sale request is processing, and composing text in Cash received does not submit checkout.
- Recent bills now open in a large Glance workspace with fixed search/header/footer areas. Refreshing the same query preserves the last loaded list, its layout and scroll position, with progress in a reserved header status area. Failed refreshes retain correctly matched results and allow reprinting, while return/void actions wait for a successful refresh. A different query never displays the previous query's bills as its results; errors retain retry controls.
- Added three browser regressions for 320/1366px split-payment entry, fixed desktop totals, invalid amount correction, and recent-bill refresh/failure/search isolation. Playwright discovers all 16 counter checks. Browser execution remains blocked by the previously recorded local-port restriction and missing browser; no visual or browser pass is claimed. All 23 core suites passed, with proprietary-data verification skipped without its fixtures. Type checking and production compilation passed. No shop schema or payment calculation changes were made.

## Stock and customer account entry refinement — 14 November 2026

- Single-product stock receiving/adjustment, customer payments/refunds and customer details now share the larger Glance workspace, fixed header/footer actions and a desktop side preview. Phone layouts stack fields and previews in the scrolling body while keeping actions visible.
- Stock entry previews current stock, the increase/decrease, pack conversion, projected stock and entered purchase costs. Quantity errors explain negative stock, fractional full packs, invalid values and supplier-order limits next to the input. Purchase and landed-cost fields expose invalid amounts. A disabled Save now has field-level feedback. Existing stock arithmetic and request payloads are retained.
- Customer payment/refund previews remain present while the amount changes and distinguish current debt/advance, money received/refunded and the projected balance. Invalid amounts and refunds above the available advance have linked field errors. Full-balance shortcuts return focus to the amount field. Pending requests disable entry controls.
- Customer details use linked inline errors for missing name/phone and invalid credit limits, focus the first invalid field, show a live profile preview and explain the optional credit limit outside the placeholder. Save & Add Another returns focus after resetting the form. Phone/name/address fields expose appropriate autocomplete hints.
- Added six browser regressions covering stock receipts at 320/1440px, negative-stock recovery, customer validation and repeated entry, payment preview and advance-refund limits. Playwright discovers the targeted tests; browser execution remains unverified because of the previously recorded local-server/browser restrictions. All 23 core suites passed (private fixture verification skips without its data), and production build/type checking passed. No schema or underlying account-calculation changes were made.

## Supplier and purchase-bill entry refinement — 14 November 2026

- Supplier add/edit, supplier payments and purchase-bill review use the larger Glance workspace with fixed header/footer actions, scrolling fields and desktop side previews. Long names, addresses and amounts can wrap in the shared preview area.
- Supplier details preview name/contact information while typing. Missing names show a linked inline error and receive focus. Create and Save & Add Another share one save path; repeated entry resets and restores name focus. Pending operations disable the form, and save failures use a focused alert instead of marking the supplier name invalid for an unrelated server error.
- Supplier payments preview current debt/advance, the entered payment and the resulting balance. Quick-amount controls have larger touch targets and return focus to the amount. Empty/invalid amounts receive linked errors; request failures restore the controls and show a focused alert. Existing balance arithmetic, operation identifiers and payment calls are retained.
- Purchase bills show a live vendor/type/tax/total preview. Validation focuses the vendor, PAN, date or amount requiring correction and associates the message with that field. General request failures use a focused alert, and duplicate-bill feedback receives focus so it is visible even after scrolling down a long entry. Existing VAT checks, duplicate decisions and saved inputs are unchanged.
- Added five browser regressions for supplier entry at 320px, supplier payment previews at 320/1440px and purchase-bill validation/fixed actions at 320/1440px. Playwright discovers these checks, but execution remains unverified under the previously recorded browser/server restrictions. All 23 core suites passed, with the private-fixture check skipped without its data. Production build and type checking passed. No schema changes were made.

## Dispatch entry and customer statements — 14 November 2026

- New dispatches use the larger Glance workspace with fixed header/actions and a desktop destination/driver/value preview. Selected products become readable cards on phones, retaining the table on larger screens. Quantity controls have visible unit labels, linked errors and larger remove actions. Missing-field validation focuses the relevant field, and request failures focus their alert.
- Wholesale product search exposes a combobox/listbox relationship. Arrow keys highlight matches; Enter adds the chosen match while preserving the existing exact-barcode/single-match behavior. Composition and held Enter do not add products. Escape clears an active search before closing the dialog. Adding/removing a product returns focus to search. Customer destination errors now reach the shared customer's actual combobox input.
- Customer statements use the large workspace with fixed toolbar/Close and a separate lifetime-totals panel. The UI distinguishes the latest loaded entries (the existing 100-entry cap) from database-aggregated lifetime totals. Copy statement summary uses the existing text builder (latest 30 entries plus totals); it and Print remain disabled until a successful current-customer history response.
- Reminder/statement clipboard failures have caught, localized feedback instead of unhandled promise rejections. Reminder text follows the selected language. New tabs opened by the existing WhatsApp action use noopener/noreferrer. No messages were sent during this work.
- Added four browser regressions for keyboard dispatch selection, small-phone selected items and fixed actions, dispatch error focus, statement clipboard failures and history retry/readiness. Browser checks are discovered but remain unexecuted under the previously recorded local-server/browser restrictions. All 23 core suites passed (private-fixture verification skips without its data), and build/type checking passed. No schema, dispatch calculations or account totals were changed.

## Sales workspace polish — 19 November 2026

- Simplified navigation and profile controls. Language is an explicit English/Nepali choice, scan sound uses a compact toggle, and alerts expand on demand. Shop settings, shifts and keyboard help remain available in the profile menu, including short phone screens.
- Product cards emphasize the selling price and unit and offer 44px add actions. Products without a selling pack appear after configured products in a separate Needs setup section with a direct stock-setup link. This ordering does not change as quantities are added to a bill.
- Recent and frequent products share one horizontally scrolling row. Empty held-bill spacing and extra counter top padding are removed. Phone product/bill controls use larger targets and simpler labels; camera scanning remains visibly labeled.
- The mobile checkout shortcut now formats the payable amount consistently and applies the current bill discount. A regression follows a percentage discount from the bill through the shortcut into payment, with 320px fit checks.
- Added sales layout/setup regressions at 320, 390 and 1366px and registered them with the workflow runner. Existing keyboard, recovery, navigation and sale-completion checks are retained.

- Verification: all 55 selected browser checks passed across the full run and focused rerun, including the complete sale/receipt flow, recovery, account/stock/reorder workflows, 14-page fit checks at four widths and automated WCAG checks. Type checking and the optimized production build passed. The core runner completed successfully; proprietary-data verification skipped because private fixtures are absent. Screenshots were reviewed at desktop and phone sizes.

## Stock, accounts and operations refinement — 19 November 2026

- Stock, customer accounts, suppliers, purchases and deliveries expose compact summaries without requiring the detailed disclosure to be opened. Stock attention counts and account/delivery balances act as filter shortcuts. Purchase totals explicitly cover all matching records rather than only the visible batch.
- Supplier advances are separate from settled accounts. The settled filter and count now agree with the balance badge: negative balances are advances, and only balances within the existing zero tolerance are settled. Customer and supplier summaries use explicit wording about who owes whom.
- Six workspaces share consistent search fields with 44px clear controls, phone-readable 16px text, keyboard focus recovery and Escape-to-clear behavior. A visible reset is available while filtering accounts, suppliers and purchase bills. Empty customer/purchase lists offer a direct first-entry action.
- Customer, supplier, purchase, delivery and report search text is normalized once when the records change. Supplier balance counts are memoized. Existing rendering batches, full-catalog search and full-result CSV/totals are retained. Report searches also accept numeric or formatted bill amounts while preserving hash-prefixed bill lookup.
- Phone stock controls use a compact header and an expandable category/supplier filter area, keeping products nearer the top. Initial supplier filters open that area automatically. Stock cards show cost per selling unit, and expiry dates are visible in both phone cards and desktop product details.
- Added eight focused browser regressions for actionable summaries, supplier advances after a real payment, full-result purchase totals, amount search, phone stock controls, focus recovery and automated accessibility at 320/1366px. Registered the fixture-specific checks with the customer, operations and supplier workflow groups.
- Production compilation, type checking and the core test runner passed. The private-data suite skips without proprietary fixtures. Focused browser verification passed across populated supplier/report, customer, purchase/delivery and large-catalog fixtures, and the all-page fit/accessibility checks passed. Development-preview interference was avoided by running the final checks against the optimized build with disposable databases. Phone and desktop screenshots were inspected.

## Practical limits

Real camera permission flows, USB scanner hardware, receipt printers, and packaged desktop installation were not exercised. Browser checks use Chromium and demo records. Changes are in the working tree; no release has been published.

## UI stability pass — 19 November 2026

- Removed button press scaling and popup zoom/slide effects. Interactive surfaces retain color feedback and visible keyboard focus without moving their targets. Broad `transition-all` rules now transition colors, avoiding accidental animation when a control changes size.
- Bill auto-scroll now changes only the register's scroll position, before paint. It does not scroll the surrounding page or queue smooth scrolling while products are scanned rapidly.
- Notifications float at the bottom right and occupy no layout space. They stay above phone navigation and the counter payment controls, retain their dismiss controls and descriptions, and allow long messages to scroll. The former reserved status strip has been removed.
- Financial values render their actual formatted totals immediately, including server-rendered report values. Removed count-up and chart entrance animations, and corrected the contrast of the outstanding-account total.
- Saved language initializes both server and client rendering. Nepali users no longer see the interface start in English and change after hydration.
- Shared popovers stay within the available viewport and scroll on short screens. Browser regressions cover page widths, control clipping, notification geometry, rapid bill entry, short-screen profile actions, initial language rendering, accessibility and dialog positions across animation frames.
- Browser verification can select a separate Next build directory with `KIRANA_NEXT_DIST_DIR`, preventing a concurrent production build from replacing an active verification server's scripts and styles.

Verification completed with an optimized isolated build and explicit type checking. All 29 core suites passed (the proprietary-data comparison skips without its private fixtures). Across the isolated browser runs, 166 distinct test cases passed, covering all workflow groups; the final run repeated the affected counter, sale-card, purchasing and stability cases and completed the large-catalog, customer, delivery and supplier/report groups. All 14 main screens passed the accessibility scan. Layout checks cover 320, 820, 1024 and 1366 px widths, with additional Nepali navigation checks at 320, 1024 and 1366 px. No live shop records were used. Physical camera, touch-keyboard and desktop-device behavior remain outside these browser checks.


## Rounded bill rows and floating feedback — 19 November 2026

- Selected and unselected bill lines share rounded 16 px corners, a consistent border and internal padding. Selection changes color without changing row dimensions. The bill register leaves enough inset for the rows and keyboard focus treatment.
- Product names wrap instead of being truncated. Quantity and price fields have visible focus, price fields allow more digits, and remove/calculator actions have larger touch targets. Corrected the suggested-price background token and used the shared wholesale status colors.
- Removed the notification/status row from page layout. Notifications now float at the bottom right with a bounded width, readable solid surface, internal dismiss button and no entrance translation. Counter placement measures the actual payment footer, including an expanded discount drawer, and keeps payment and phone navigation controls clear.

- The bill header now wraps Hold/Clear onto another line when needed. Payment text wraps without squeezing its amount, totals and discount actions can wrap, and keyboard hints no longer overflow narrow tablet panels. Regression checks inspect controls inside the bill panel, including content hidden by an overflow boundary.

- Tablet shelf search uses a full row so its text is not squeezed between camera and tools actions.

Follow-up verification: optimized build and explicit type checking passed. All 46 targeted browser checks passed; after the tablet search adjustment, all 19 affected stability and sale-card checks passed again. Visual touch-layout checks at 320, 820 and 1366 px found no bill controls clipped by the panel boundary. Tests confirm that notifications occupy no page layout space, selected rows keep their dimensions, restored-bill notifications clear the payment footer, and all 14 main screens remain accessible.

## Released-layout refinement

The starting point is the packaged v1.1.1 release. Keep its layout and brand palette; avoid replacing the navigation or introducing a new visual theme during small usability fixes.

- Desktop: Sales, Khata and Stock stay at the top right. Secondary destinations belong in Workflows. Keep navigation at the top on phones and tablets too; do not restore bottom tabs.
- Geometry: 8px inset controls, 12px fields, 16px item cards and popovers, 24px panels and dialogs. Pills and circles remain intentional for actions, chips, avatars and the minimized scanner. Both `card` and `surface-card` use the shared panel treatment.
- Keep ordinary monetary totals neutral. Use the existing semantic status tokens for actual errors and stock warnings. Charts use the shared palette and distinguish profit with a dashed line.
- Page explanations and price controls open from accessible info buttons. Keep pricing failures and other actionable errors visible.
- Held bills and discounts open in overlays without moving the counter. The shop title must contract before header controls leave a narrow screen.
- Minimized scanning preserves the same preview element and stream. Camera startup has a deadline and explicit retry; video is never mirrored.

Verification: production build, TypeScript checks, desktop compilation and 29 core suites passed. The final isolated browser run passed 188 checks across all seven workflow groups; 12 fixture-specific repeats were skipped in groups where they do not apply. The proprietary real-data fixture was unavailable, so live shop data was not used. Visual review covered the annotated 1090×823 counter and the narrow phone header.


### Scanner and saved-bill recovery refinement

- The expanded scanner stays over the product side on wider screens, keeping bill totals and payment visible. It animates into a circular bottom-right dock, preserves the live stream, and supports Ctrl+Shift+B. Respect reduced motion.
- Front-facing previews use natural mirrored hand tracking by default, rear previews remain direct, and the flip control overrides either choice. Decoding always reads original frames.
- Missing saved products remain visible with an explicit remove action. Do not silently discard bill lines or permit checkout with missing items.
- Use `npm run preview:ui` after a production build for UI previews. It retains a separate demonstration catalog in ignored `data/ui-preview`; restarting disposable test servers as the user-facing preview changes product IDs and breaks saved browser drafts. Tests continue using disposable databases.

Validation for this refinement: all 200 isolated workflow checks passed. After the final scanner-to-payment shortcut fix and stock-refresh recovery update, the production build and 32 focused scanner, navigation and billing checks passed. A preview restart retained the exact demo product IDs. The scanner stops when entering checkout, and the dock clears the measured payment footer.

### Held bills in the bill toolbar

Held bills belong in the current bill's top-right toolbar, using a circular stack icon with a count badge. Do not move this control into global navigation or a floating page-level bar. Keep the toolbar height stable as bills are held, restored or removed. Narrow screens use compact actions and a held-count indicator on the Current Bill tab. The held list groups each bill name with its amount, and desktop hold/restore returns focus to search. Hold confirmations are brief, without a redundant description.

Validation: production build and 48 focused browser checks passed, covering held-bill switching and recovery, six screen widths, keyboard scanning, accessible controls and layout stability. An earlier pass also verified the product-row alignment and shared design accessibility checks.

### Checkout, Stock and Khata daily flow

- Checkout keeps the amount and completion action visible on narrow screens while the form scrolls. A local viewport observer follows the header and visual viewport. Keep one clear Back action; method guidance belongs in an accessible info popover, invoice options in an expandable section, and critical validation beside the affected action. Customer selection is explicitly Optional or Required for the current tender.
- Stock keeps Record purchase and Add product prominent. Import and printing live in Stock summary & tools. Category/supplier filters are expandable at every width, with an applied-filter count. Product barcode and pack metadata live behind an info button; supplier identity, expiry, quantities and prices remain visible. Row actions stay on one line, positive margins use compact percentages, and zero-count stock filters are neutral.
- Khata uses its balance overview for the main account filters, with a compact regular-customer toggle beside search. Bulk entry lives with account tools. Normal balances use neutral typography, with credit-limit details shown in the list near the limit and editable from customer settings.

Validation: all 212 isolated workflow checks passed. After the final action-row and compact-search refinements, the production build and 55 focused billing, workspace, accessibility, bulk-entry and keyboard checks passed. Financial calculations, confirmation requirements and owner-PIN checks were preserved.

### Report interaction follow-up

- Selected tabs retain their colors on hover; report tab labels wrap on narrow screens.
- Workflows uses the existing dark brand color when the current page belongs to it.
- Range view opens date selection over the existing report; a loading announcement no longer inserts a row above date controls.
- Reports show Gregorian dates only. The current BS date was cross-checked against Hamro Patro, but the entire handwritten conversion table has not been independently verified, so it is not presented as universally verified.
- Category strips include stationary previous/next buttons. Shift+wheel scrolls category strips and table containers with a non-passive listener, preventing simultaneous page movement.
- Category chart containers retain the loading placeholder height to avoid shifting later sections after loading.

### Green color roles and navigation motion

- Brand `#173B20`: selected navigation, tabs, filters, segmented controls and ordinary primary buttons; white foreground.
- Accent `#CEFF40`: main Pay action. Do not use as a competing selected-navigation fill.
- Soft brand `#E8EFE8`: subdued contextual surfaces and menu focus; dark foreground. This replaces the yellow-green tint.
- Neutral surfaces: inactive controls and close buttons. Status colors retain their meaning for warnings and errors.
- Top navigation shares one measured sliding highlight; resize and translated labels are remeasured. Reduced motion disables its transition. No page content is translated.
- Scrollbar tracks are hidden globally; scrolling is retained, including category arrows and Shift+wheel handling for horizontal strips/tables.

### Pill navigation and hover refinement

- Top navigation buttons and their sliding highlight use full pill radii.
- Neutral button, row, card and navigation hover states use the shared soft-brand tint across routes. Dark selected controls remain distinct; destructive actions retain warning semantics.
- Text selection uses the same soft-brand tint instead of translucent neon.

### Checkout and after-sale simplification

- Keep amount due, tender methods, cash entry and completion visible. Show Exact plus two useful cash suggestions.
- Number pad is opt-in. Optional customer details are collapsed; credit and short-cash workflows reveal the required picker automatically.
- Do not show zero outstanding balances or healthy credit-limit banners. Near-limit warnings and owner approval remain intact.
- Confirmation prioritizes New Sale before Print Receipt; avoid repeating Paid when it equals the total. Keep after-sale actions at the bottom of the panel.
- Cost-floor recovery and interrupted-checkout safeguards remain in place.

### Mouse access beyond Sales

- Stock, counting and reorder category strips share the Sales arrow controls and Shift+wheel behavior.
- Arrows remain stationary and disable at the beginning/end, including after resizing or revealing collapsed filters.
- Short stock, supplier, count and report transaction filters wrap instead of hiding choices horizontally.
- Khata's Regulars filter uses the same dark selected state as the other filters.

### Popup reachability and title spacing

- Ordinary scrolling popups keep their Close control visible instead of letting it scroll away.
- Single-control dialog titles reserve only the needed width; preview/workspace dialogs keep room for both controls.
- Keyboard help stacks keys and descriptions on narrow screens and includes the barcode-camera shortcut.

### Empty-result recovery and action-menu safety

- Khata, supplier and purchase-bill empty results offer Clear filters beside the message; supplier/purchase lists avoid duplicating the same reset button above and below.
- Stock history can reset query/type while preserving the selected product scope.
- Shared empty states wrap long unbroken search text and their action labels on narrow screens.
- Row action menus separate destructive actions and forward their semantic variant to the menu primitive, preserving warning colors during keyboard focus.

### History readability and table scrolling

- Stock history keeps product, movement reason, date and signed quantity visible; cost, notes and purchase links expand on demand.
- Phone records align product details and quantity in a stable two-column header. Direction is communicated with signs/arrows rather than unrelated green/red number colors.
- Shared stock/history tables and report transaction tables support Shift+wheel, including after an empty search unmounts and remounts the table.

### Screen search, Settings and quiet delivery summaries

- Screen search includes a mouse-friendly Close control, a direct empty-result reset, and a fresh query on reopening; remove repeated shop identity/address from the search surface.
- Settings sections use the shared pill track, dark selected state, and light-green hover treatment; phones retain the compact section selector.
- Zero unsettled delivery value stays neutral. Warning colors appear when there is a positive amount to collect.
- Run the full correctness, desktop compilation, production build and isolated workflow verification against the accumulated changes.

### Confirmation accuracy follow-up

- A completed sale must not present the customer snapshot loaded before checkout as the current account balance.
- Show the saved bill's `dueAmount` as Added to khata when positive; keep customer identity and receipt totals visible.
- Verify this follow-up with a newly created customer and a completed credit sale against an isolated database.

### Verification — 21 November 2026

- Full verification passed: 29 correctness suites, desktop compilation, production build, type check and 244 isolated workflow checks.
- Corrected the populated category chart's hidden keyboard focus and aligned the scrollbar regression check with the requested hidden-track behavior.
- The final confirmation follow-up was then rebuilt and passed 11 focused checkout checks, including a completed credit sale with the customer name and authoritative bill due amount preserved.

### Customer-list flow and spacing refinement

- Top navigation uses equal desktop padding and icon gaps; compact phone spacing keeps every item inside the viewport.
- Collection summaries share consistent inset padding and baseline alignment without artificial label-height spacers.
- Customer rows show name, balance and one money action. Opening the row reveals contact information, totals and statement tools; the separate Statement button is removed from the row.
- On wider screens the statement is a nonmodal adjacent preview: the list/search remain usable, switching customers cancels stale requests, Escape/Close restores row focus, and saving payment refreshes the selected account.
- Preview height follows available viewport space. Phones retain an accessible modal statement.
- Search uses its own field rather than another nested card. Matching counts remain announced to assistive technology instead of adding a redundant visual row.

- Account-flow validation: 15 customer/preview checks and 10 navigation, responsive-layout and billing checks passed. Five unrelated fixture-only cases were skipped in the customer group.
- Actual local customer previews at 320px and 838px passed WCAG A/AA accessibility checks with no violations; visual inspection confirmed the panel fits the remaining viewport and keeps the list/search available.

### Clearly separate controls from totals

- Khata's default overview is a compact set of outlined filter buttons. Only the selected filter is filled; monetary totals are available inside Account summary & tools.
- Shared collection overviews on Stock, supplier, delivery and purchase screens use separate cards with visible gaps. Actionable cards have control-strength borders; static metrics retain quieter borders.

### Floating account overlays — no page reflow

- Replace the adjacent split layout with a fixed, nonmodal floating statement on wider screens; opening it no longer narrows or moves customer rows.
- Account summary & tools also opens in a floating popover instead of expanding the page. Bulk-entry dialogs mount outside that popover so they stay open independently.
- Give selected and unselected customer filters the same border width so choosing a filter does not resize its button.
- Preserve Escape priority for nested payment dialogs, popovers and menus, and restore focus to the selected customer when the statement closes.
- Verified 37 customer, popup, filter and responsive checks, including unchanged list bounds/scroll and bulk-entry opening from the summary.

### Pre-push verification

The final staged interface passed npm run verify: 29 correctness suites, desktop compilation, production build, type checking and 253 isolated workflow checks. Runtime uploads and shop databases are excluded from Git.

### Checkout cash feedback follow-up

- Cash change and remaining balance now share a reserved footer status above Complete Sale, keeping feedback visible without expanding the cash input label row.
- Exact cash has an explicit confirmation; cash input has an associated visible label.
- Verified five isolated checkout browser cases, including change arithmetic and stable input position at 320, 838, and 1366 pixels, discount recovery, and completed-sale actions. Typecheck passed. Visually inspected the 320 and 838 pixel screenshots.

### Required-first forms and clearer payment results

- Customer entry starts with name and phone. Address and credit limit live in a named optional section; blank optional values no longer fill its preview. Invalid credit limits reveal their section before receiving focus and keep their field-level error.
- Supplier entry starts with its required name; contact details are optional. Dispatch keeps driver contact and vehicle details together in an optional section.
- Existing draft storage remains intact. Restoring populated optional details reveals them; required-only supplier entry and customer/dispatch optional-field draft recovery have browser coverage.
- Cash received is a full-width, 24px amount above cash shortcuts. Amount due remains above the scrollable form, and change/remaining balance stays above Complete Sale.
- Completed sales emphasize change to return or the saved bill's credit amount before receipt details. New Sale remains the primary action with printing available below it. Completion content is grouped rather than distributed into large gaps.
- Final validation: production build and typecheck passed; 63 release-mode browser checks passed (41 checkout/forms/stock/smoke, 7 delivery/purchase operations, 15 supplier/report workflows). Customer-dialog WCAG accessibility scan reported zero violations across 24 passing rules. Reviewed final phone checkout, completed-sale, and customer-form screenshots.

### Floating stock controls

- Category/supplier filters and Stock summary & tools float above the inventory instead of expanding the page and moving product rows.
- Filters retain mouse-friendly category arrows, supplier selection, a scoped reset, Done, and an explicit Close. Escape restores focus to the trigger. Supplier-filter links retain their selected filter without automatically opening an overlay.
- Import and label dialogs open after dismissing stock tools. The import workspace mounts outside the tools popup so it survives popup dismissal and handles Escape independently.
- Added browser checks for stable product position, category/reset behavior, focus recovery, and import dialog handoff at 320, 838, and 1366 pixels.
- Validation: production build/typecheck passed; 27 affected browser checks passed, with five unrelated fixture-specific cases skipped. Stock-filter WCAG scan reported zero violations and 28 passing rules. Reviewed the phone stock-summary and tablet stock-filter screenshots.

### Product entry validation follow-up

- Name, selling price, purchase cost, and low-stock alert errors appear beside their inputs and are associated with those controls for assistive technology.
- Validation focuses the first invalid field and reveals a collapsed parent section before focus. Low-stock alerts reject negative quantities in the form.
- Editing clears that field's previous message. Other values and existing product draft recovery remain intact; pack validation and server failures retain their existing form-level feedback.
- Added phone/desktop checks for required-field focus, accessible error descriptions, hidden-field recovery, correction, and successful product save.
- Restoring a draft or completing Save & Add Another clears obsolete field errors. The first invalid control scrolls with its whole field group, so the explanation remains above the fixed action bar on phones.
- Final validation: production build/typecheck and 34 release-mode browser checks passed. Reviewed the final phone error state with its full explanation visible. Product-form WCAG scan reported zero violations and 26 passing rules.

### v1.1.2 production-readiness pass

- Supplier, delivery, and purchase summaries now float without moving the workspace. Purchase tools dismiss before opening the filing/scanning editor, with draft recovery kept independent.
- Added phone/tablet/desktop checks for stable workspace position, closing/focus recovery, and purchase-editor handoff.
- Corrected the Linux scrolling regression test to use an overflowing viewport; a short report fitting the viewport is valid behavior. Updated purchase tests for the floating tools interaction.
- Reviewed 20 main-screen renders across phone and desktop sizes. Automated WCAG scans reported no violations or horizontal overflow in those views.
- Local validation covered 29 correctness suites, desktop compilation, production build/typecheck, and 271 successful workflow cases across the complete groups and corrected purchase rerun. The new summary and cross-platform scroll checks also passed separately.
- Application, installer, lockfile, and release tag versions align at 1.1.2. Desktop publication remains gated on CI, both platform builds, packaged upgrade checks, and installer checksums.

### Packaged-upgrade fixture correction

- v1.1.2 passed the complete exact-version local verification. The Mac bundle built and verified, but its upgrade test opened a fresh v1.1.1 installation without completing shop onboarding; the Updates button was therefore unavailable. The candidate remained unpublished and its release run was canceled.
- A shared upgrade-test helper now completes onboarding only when the disposable previous-version app requires it. A fresh-database browser check confirms setup completion and that an already-configured shop is not modified.
- v1.1.3 is a fresh release candidate with the same application improvements and the corrected upgrade fixture. Existing release tags remain unchanged; publication still requires both packaged upgrade checks.

### Counter semantics, labels, and result feedback — 24 November 2026

- Product names are level-three headings below the Products section, removing the skipped heading level on the Sales screen.
- Counter controls now announce their visible text: the camera action reads “Camera — scan barcode”, and quantity buttons name the product they change. Hold, clear, search, voice-search, profile, and scan-sound labels follow the selected language.
- Search and category filters show a live result count and a Reset filters action; the count and reset target stay inside phone widths.
- The bill total is a polite live region, so quantity and discount changes are announced without moving focus.
- Alert summaries use singular wording for a single alert, low-stock item, over-limit customer, or overdue supplier bill.
- Verification: TypeScript passed; the affected counter, navigation, accessibility, scanner, held-bill, and layout checks passed; Lighthouse reported 100 for accessibility, best practices, and SEO.

### Complete bilingual coverage and landmark cleanup — 24 November 2026

- Remaining English-only counter and stock messages now follow the language toggle: scanner controls and torch messages, bulk entry fields, bill-QR capture, supplier payment results, bill-photo cleanup, stock receive errors, report edit-bill errors, return failures, and the owner-PIN prompt.
- Bulk entry’s row-error parser accepts both “Row” and “पंक्ति”, so invalid Nepali rows still focus and highlight correctly.
- Singular wording fixed for photo cleanup, scanned item counts, product rows, reorder groups, sticker labels, and return lines.
- The offline fallback gained a `main` landmark, and print-summary buttons announce their localized names.
- Language helpers (`t`, `setLang`, context value) are now stable callbacks, so memoized translations no longer recompute on every render.
- Verification: TypeScript passed; counter, scanner, keyboard, bulk-entry, and navigation suites passed (34/34); all routes stayed free of Axe A/AA violations and horizontal overflow at 320 px and 1366 px in both languages.
