import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

/**
 * Cross-platform test runner for Kirana POS & ERP.
 * Executes the core test suites across Windows, macOS, and Linux without shell divergence.
 */

const ROOT_DIR = path.resolve(import.meta.dirname, "..");
// Node ESM --import requires a valid file:// URL on Windows to avoid ERR_UNSUPPORTED_ESM_URL_SCHEME ('d:')
const REGISTER_ALIAS = pathToFileURL(path.join(ROOT_DIR, "scripts", "register-alias.mjs")).href;

const testSuites = [
  { name: "Design System Consistency", file: "scripts/check-design-system.mjs", alias: false },
  { name: "Entry Form Draft Recovery", file: "scripts/test-entry-draft.ts", alias: false },
  { name: "Held Bill Draft Recovery", file: "scripts/test-held-bill-draft.ts", alias: true },
  { name: "Saved Cart Draft Recovery", file: "scripts/test-cart-draft.ts", alias: false },
  { name: "Offline Service Worker Recovery", file: "scripts/test-service-worker.mjs", alias: false },
  { name: "Wholesale Purchase & Sales Workflow", file: "scripts/test-wholesale-workflow.ts", alias: true },
  { name: "PAN sales register", file: "scripts/test-sales-register.ts", alias: true },
  { name: "Named counter operators", file: "scripts/test-billing-operators.ts", alias: true },
  { name: "First-time Shop Setup & Identity", file: "scripts/test-shop-setup.ts", alias: true },
  { name: "Steady Counter Price Display", file: "scripts/test-cart-price-display.ts", alias: true },
  { name: "Complete Supplier Order History", file: "scripts/test-supplier-order-history.ts", alias: true },
  { name: "Shop Product Entry Conversions", file: "scripts/test-product-entry.ts", alias: false },
  { name: "VAT QR Parser & Validator", file: "scripts/test-vat-qr.ts", alias: false },
  { name: "Calendar Date & Bill Numbering", file: "scripts/test-calendar-date.ts", alias: false },
  { name: "Owner PIN Cryptography & Cookie", file: "scripts/test-pin-crypto.ts", alias: false },
  { name: "Phone Connection Addresses", file: "scripts/test-network-addresses.ts", alias: false },
  { name: "Format & Rounding Helpers", file: "scripts/test-format.ts", alias: false },
  { name: "GS1 Price/Weight Barcode Parser", file: "scripts/test-barcode-parser.ts", alias: false },
  { name: "Multi-Tab Collision Lock Simulation", file: "scripts/test-tab-lock.ts", alias: false },
  { name: "Code 128-B SVG Barcode Generator", file: "scripts/test-barcode-svg.ts", alias: true },
  { name: "Nepali Bikram Sambat Date Engine", file: "scripts/test-nepali-date.ts", alias: true },
  { name: "Checkout & Bill Void Money Reversals", file: "scripts/test-checkout-void.ts", alias: true },
  { name: "Khata Advance Balance Math", file: "scripts/test-khata-advance.ts", alias: true },
  { name: "WhatsApp Recipient Digit Preservation", file: "scripts/test-whatsapp-recipient.ts", alias: true },
  { name: "Split Tender Payment Transactions", file: "scripts/test-split-payments.ts", alias: true },
  { name: "Physical inventory movements", file: "scripts/test-physical-stock.ts", alias: true },
  { name: "Stock Returns & Restock Ledger", file: "scripts/test-returns.ts", alias: true },
  { name: "SQLite WAL Mode & Null Barcode Hardening", file: "scripts/test-hardening.ts", alias: true },
  { name: "Live WAL Checkpoint & Disaster Recovery Restore", file: "scripts/test-backup-wal-restore.ts", alias: true },
  { name: "Customer Credit Limits & Owner PIN Override", file: "scripts/test-credit-limit.ts", alias: true },
  { name: "Owner Lock on Money Paths", file: "scripts/test-books-lock.ts", alias: true },
  { name: "Returns, Voids & Split Payment Consistency", file: "scripts/test-returns-void-consistency.ts", alias: true },
  { name: "Versioned Database Migration Engine", file: "scripts/test-migration-engine.ts", alias: true },
  { name: "3-2-1 Backup Engine & Recovery Archive", file: "scripts/test-backup-321.ts", alias: true },
  { name: "Proprietary Real-Data Safety Verification", file: "scripts/verify-real-data.ts", alias: true },
];

console.log(`\n======================================================`);
console.log(`  Starting Kirana Test Suite (${testSuites.length} Suites)`);
console.log(`  Platform: ${process.platform} (${process.arch})`);
console.log(`======================================================\n`);

let passedCount = 0;

for (let i = 0; i < testSuites.length; i++) {
  const suite = testSuites[i];
  const args = [];

  if (suite.alias) {
    args.push("--import", REGISTER_ALIAS);
  }
  args.push(suite.file);

  const env = {
    ...process.env,
    KIRANA_TEST_STUBS: "1",
    DATABASE_URL: process.env.DATABASE_URL || "file:./prisma/shop.db",
  };

  const result = spawnSync(process.execPath, args, {
    cwd: ROOT_DIR,
    env,
    stdio: "inherit",
  });

  if (result.status === 0) {
    passedCount++;
  } else {
    console.error(`\n[FAIL] Test suite failed: ${suite.name} (${suite.file}) with exit code ${result.status}\n`);
    process.exit(result.status || 1);
  }
}

console.log(`\n======================================================`);
console.log(`  All ${passedCount}/${testSuites.length} test suites passed successfully!`);
console.log(`======================================================\n`);
process.exit(0);
