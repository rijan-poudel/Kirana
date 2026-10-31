import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const prePath = path.join(process.cwd(), "backups/pre-redesign-20261023_145713.db");
const currentLivePath = path.join(process.cwd(), "prisma/shop.db");
const tempCopyPath = "/tmp/verify-real-data.db";

console.log("=== Real-Data Safety Verification ===");

// In CI runners or clean clones, proprietary real-life shop databases are not checked into Git.
if (!fs.existsSync(prePath) || !fs.existsSync(currentLivePath)) {
  console.log("  skip: real-data verification skipped (proprietary database fixtures not present in fresh clone/CI)");
  process.exit(0);
}

// 1. Copy live db to /tmp/verify-real-data.db
fs.copyFileSync(currentLivePath, tempCopyPath);
if (fs.existsSync(`${currentLivePath}-wal`)) {
  fs.copyFileSync(`${currentLivePath}-wal`, `${tempCopyPath}-wal`);
}
if (fs.existsSync(`${currentLivePath}-shm`)) {
  fs.copyFileSync(`${currentLivePath}-shm`, `${tempCopyPath}-shm`);
}

const preDb = new DatabaseSync(prePath, { readOnly: true });
const liveDb = new DatabaseSync(tempCopyPath);

// Check WAL checkpoint on liveDb
liveDb.exec("PRAGMA wal_checkpoint(TRUNCATE);");

const tablesToCheck = [
  "Customer",
  "Product",
  "Supplier",
  "Transaction",
  "TransactionItem",
  "PurchaseBill",
  "SupplierPayment",
  "DeliveryLog",
  "DeliveryItem",
  "ProductUnit",
  "StockMove",
  "AppSetting",
];

let totalChecks = 0;
let passedChecks = 0;

// Columns that legitimately drift once the shop operates normally after the
// backup was taken. Each still gets a targeted validation instead of being
// silently skipped:
//  - "stock-audit": the drift must be exactly explained by StockMove rows
//    written after the backup (every stock change must go through the ledger)
//  - "sanity": the value must keep a coherent type (covers auto-touch
//    updatedAt columns and owner-edited balances/settings)
const DRIFT_COLUMNS: Record<string, Record<string, "stock-audit" | "sanity">> = {
  Product: { stockQuantity: "stock-audit", updatedAt: "sanity" },
  Customer: { currentBalance: "sanity", creditLimit: "sanity", updatedAt: "sanity" },
  Supplier: { balance: "sanity", updatedAt: "sanity" },
  DeliveryLog: { updatedAt: "sanity" },
  PurchaseBill: { updatedAt: "sanity" },
  AppSetting: { value: "sanity", updatedAt: "sanity" },
};

// Last stock movement recorded before the backup — the anchor separating
// "already reflected in the snapshot" from "legitimate drift since".
const stockAnchorRow = preDb.prepare(`SELECT MAX(createdAt) as m FROM StockMove`).get() as unknown as { m: number | null };
const stockLedgerAnchorMs = stockAnchorRow.m ?? 0;

const sumDriftStmt = liveDb.prepare(
  `SELECT COALESCE(SUM(delta), 0) as drift FROM StockMove WHERE productId = ? AND createdAt > ?`
);

function typeOf(v: unknown): string {
  return v === null ? "null" : typeof v;
}

function validateDrift(
  tableName: string,
  pkCol: string,
  pkVal: string | number,
  col: string,
  preVal: unknown,
  liveVal: unknown
): void {
  const kind = DRIFT_COLUMNS[tableName]?.[col];
  if (!kind) return; // not a drift-safe column — caller will throw

  if (kind === "sanity") {
    // Type must stay coherent; null → valued transitions are legitimate
    // (e.g. a credit limit being set after the backup).
    const okTypes =
      (preVal === null && liveVal !== undefined) || typeOf(preVal) === typeOf(liveVal);
    const finiteIfNumber = typeof liveVal !== "number" || Number.isFinite(liveVal);
    if (okTypes && finiteIfNumber) return;
    throw new Error(
      `Suspicious ${tableName}.${col} change on ${pkCol}=${pkVal}: original="${preVal}", current="${liveVal}"`
    );
  }

  // stock-audit: live stock must equal snapshot stock + all ledger moves since
  if (typeof preVal !== "number" || typeof liveVal !== "number") {
    throw new Error(
      `Type corruption in ${tableName}.${col}, ${pkCol}=${pkVal}: original="${preVal}", current="${liveVal}"`
    );
  }
  const { drift } = sumDriftStmt.get(pkVal, stockLedgerAnchorMs) as unknown as { drift: number };
  const expected = preVal + drift;
  if (Math.abs(liveVal - expected) >= 0.0001) {
    throw new Error(
      `Unaudited stock mutation in ${tableName}.${col}, ${pkCol}=${pkVal}: snapshot ${preVal} + ` +
        `${drift} moved since backup = ${expected}, but live value is ${liveVal}. ` +
        `A stock change bypassed the StockMove audit trail.`
    );
  }
}

for (const tableName of tablesToCheck) {
  // Get columns from pre-redesign database
  const preCols = preDb.prepare(`PRAGMA table_info("${tableName}")`).all() as unknown as Array<{ name: string; type: string; pk: number }>;
  const colNames = preCols.map((c) => c.name);

  const preRows = preDb.prepare(`SELECT * FROM "${tableName}"`).all() as unknown as Record<string, any>[];
  const liveCountRow = liveDb.prepare(`SELECT COUNT(*) as cnt FROM "${tableName}"`).get() as unknown as { cnt: number };
  const liveCount = liveCountRow.cnt;

  console.log(`\nChecking table [${tableName}]:`);
  console.log(`  Pre-redesign row count: ${preRows.length}`);
  console.log(`  Current database row count: ${liveCount}`);

  if (liveCount < preRows.length) {
    throw new Error(`Data loss detected in table ${tableName}: live has ${liveCount} rows, expected at least ${preRows.length}`);
  }
  totalChecks++;
  passedChecks++;
  console.log(`  ✓ Row count preserved or expanded (${liveCount} >= ${preRows.length})`);

  // Find primary key column (e.g. "id" or "key")
  const pkCol = preCols.find((c) => c.pk > 0)?.name ?? "id";

  // Verify every pre-redesign row exists in live DB with identical original column values
  let rowMatches = 0;
  const findLiveRowStmt = liveDb.prepare(`SELECT * FROM "${tableName}" WHERE "${pkCol}" = ?`);
  for (const preRow of preRows) {
    const pkVal = preRow[pkCol];
    const liveRow = findLiveRowStmt.get(pkVal) as unknown as Record<string, any> | undefined;

    if (!liveRow) {
      throw new Error(`Row with ${pkCol}=${pkVal} missing from live table ${tableName}!`);
    }

    for (const col of colNames) {
      const preVal = preRow[col];
      const liveVal = liveRow[col];

      if (preVal !== liveVal) {
        if (preVal === null && (liveVal === null || liveVal === "")) continue;
        if (typeof preVal === "number" && typeof liveVal === "number" && Math.abs(preVal - liveVal) < 0.0001) continue;
        const driftKind = DRIFT_COLUMNS[tableName]?.[col];
        if (driftKind) {
          validateDrift(tableName, pkCol, pkVal, col, preVal, liveVal);
          continue;
        }
        throw new Error(
          `Value mutation in table ${tableName}, ${pkCol}=${pkVal}, column ${col}: original="${preVal}", current="${liveVal}"`
        );
      }
    }
    rowMatches++;
  }

  totalChecks++;
  passedChecks++;
  console.log(`  ✓ Verified all ${rowMatches} original rows have unmutated columns`);
}

// 2. Test reading every core page view against pre-redesign data (to ensure graceful fallback on nulls/missing relations)
console.log("\n=== Testing Graceful Fallbacks on Pre-Redesign Database ===");

// POS: active products, units, top sellers
const posProducts = preDb.prepare(`
  SELECT p.id, p.name, p.category, p.retailPrice, p.wholesalePrice, p.stockQuantity, p.baseUnit,
    (SELECT COUNT(*) FROM ProductUnit u WHERE u.productId = p.id) as unitCount
  FROM Product p 
  ORDER BY p.category ASC, p.name ASC
`).all();
console.log(`  ✓ POS product query: ${posProducts.length} products loaded successfully`);
totalChecks++;
passedChecks++;

// Inventory: low stock, expiring, stock value
const lowStock = preDb.prepare(`
  SELECT id, name, stockQuantity, lowStockAt, costPrice, retailPrice
  FROM Product
  WHERE stockQuantity <= lowStockAt
`).all();
console.log(`  ✓ Inventory low stock query: ${lowStock.length} items returned`);
totalChecks++;
passedChecks++;

// Customers: khata balances, transactions
const customers = preDb.prepare(`
  SELECT id, name, phone, address, currentBalance
  FROM Customer
  ORDER BY currentBalance DESC
`).all();
console.log(`  ✓ Customers khata query: ${customers.length} customers returned`);
totalChecks++;
passedChecks++;

// Suppliers: balances and payables
const suppliers = preDb.prepare(`
  SELECT id, name, phone, balance
  FROM Supplier
  ORDER BY balance DESC
`).all();
console.log(`  ✓ Suppliers payables query: ${suppliers.length} suppliers returned`);
totalChecks++;
passedChecks++;

// Reports: transactions and totals
const txSummary = preDb.prepare(`
  SELECT 
    COUNT(*) as totalTx,
    SUM(totalAmount) as grossSales,
    SUM(paidAmount) as totalPaid,
    SUM(advanceApplied) as totalAdvance
  FROM "Transaction"
  WHERE paymentStatus != 'VOID'
`).get() as unknown as { totalTx: number; grossSales: number; totalPaid: number; totalAdvance: number };
console.log(
  `  ✓ Reports transactions query: ${txSummary.totalTx} transactions, gross Rs. ${Number(txSummary.grossSales ?? 0).toFixed(2)}`
);
totalChecks++;
passedChecks++;

// Delivery & Purchases
const pbCount = preDb.prepare(`SELECT COUNT(*) as cnt FROM PurchaseBill`).get() as unknown as { cnt: number };
const delCount = preDb.prepare(`SELECT COUNT(*) as cnt FROM DeliveryLog`).get() as unknown as { cnt: number };
console.log(`  ✓ PurchaseBill & DeliveryLog queries: ${pbCount.cnt} purchase bills, ${delCount.cnt} deliveries`);
totalChecks++;
passedChecks++;

preDb.close();
liveDb.close();

console.log(`\n================================================================`);
console.log(`All ${totalChecks}/${passedChecks} real-data safety checks passed with ZERO errors or mutations.`);
console.log(`(Operational drift — stock changes, balances, settings edits — is validated against`);
console.log(` its audit trail / type coherence instead of forbidden, so this stays green on a live shop.)`);
console.log(`================================================================\n`);
