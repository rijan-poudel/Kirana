import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
// Test the daily-use build, avoiding dev compilation and HMR interruptions.
if (process.env.KIRANA_E2E_BUILD_READY !== "1") {
  const build = spawnSync(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "build"], { cwd: root, env: process.env, stdio: "inherit" });
  if (build.error) console.error(build.error.message);
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const cleanEnv = { ...process.env, KIRANA_E2E_PRODUCTION: "1" };
for (const key of ["KIRANA_E2E_LARGE_CATALOG", "KIRANA_E2E_CUSTOMERS", "KIRANA_E2E_OPERATIONS", "KIRANA_E2E_BROAD", "KIRANA_E2E_SETUP"]) delete cleanEnv[key];
const groups = [
  { name: "Packaged upgrade onboarding", files: ["packaged-upgrade-setup"], env: { KIRANA_E2E_SETUP: "1" } },
  { name: "First-time shop setup", files: ["shop-setup"], env: { KIRANA_E2E_SETUP: "1" } },
  { name: "Daily billing, stock, settings and offline recovery", files: ["entry-draft-recovery", "held-bill-recovery", "held-bill-toolbar", "cart-recovery", "wholesale-workflow", "wholesale-operations", "smoke", "workflow-accessibility", "counter-usability", "daily-flow-refinement", "physical-stock", "stock-floating-controls", "clean-counter", "bill-row-alignment", "sales-polish", "mobile-navigation", "scanner-consistency", "design-consistency", "product-entry", "product-inline-errors", "bulk-entry-layout", "profile-popup", "backup-usability", "offline"] },
  // Layout checks need stocked products; stock-count and sales workflows above
  // deliberately change the shared catalog, including selling products out.
  { name: "Screen and bill layout with fresh stock", files: ["color-navigation", "counter-navigation-warmup", "khata-filter-clarity", "screen-search-usability", "dialog-reachability", "mouse-friendly-filters", "report-interactions", "report-readability", "pan-register", "table-wheel-recovery", "ui-stability"] },
  { name: "List search recovery", files: ["list-recovery"] },
  { name: "Checkout simplicity", files: ["checkout-simplicity", "checkout-confirmation-balance", "optional-form-details"] },
  { name: "Checkout discount recovery", files: ["checkout-discount-recovery"] },
  { name: "Large stock catalog", files: ["inventory-usability", "reorder-usability"], env: { KIRANA_E2E_LARGE_CATALOG: "1" } },
  { name: "Customer selection and payments", files: ["customer-usability", "khata-list-preview", "workspace-usability"], env: { KIRANA_E2E_CUSTOMERS: "1" } },
  { name: "Purchase bills and deliveries", files: ["operations-usability", "workspace-usability"], env: { KIRANA_E2E_OPERATIONS: "1" } },
  { name: "Suppliers, reports, closing and phone setup", files: ["broad-review", "history-readability", "workspace-usability", "floating-workflow-summaries"], env: { KIRANA_E2E_BROAD: "1" } },
];
for (const group of groups) {
  console.log(`\nChecking: ${group.name}\n`);
  const result = spawnSync(process.execPath, [path.join(root, "node_modules/@playwright/test/cli.js"), "test", ...group.files.map((name) => `tests/${name}.spec.ts`)], {
    cwd: root, env: { ...cleanEnv, ...group.env }, stdio: "inherit",
  });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log("\nAll shop workflow groups passed using disposable databases.\n");
