// Vercel runs this after compiling the production deployment. Preview builds
// can share production credentials and must never upgrade the shop database.
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";

if (process.env.VERCEL_ENV !== "production") process.exit(0);
const url = process.env.TURSO_DATABASE_URL?.trim();
if (!url) throw new Error("Production deployments require TURSO_DATABASE_URL.");

const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
const migrations = [
  ["20261129000000_pan_sales_register", "Transaction", "receiptSnapshot"],
  ["20261129010000_billing_operators", "BillingOperator", "id"],
  ["20261130000000_return_retry", "ReturnRecord", "requestFingerprint"],
  ["20261130010000_return_drawer", "ReturnRecord", "cashShiftRecorded"],
  ["20261207000000_product_archive", "Product", "archivedAt"],
];
try {
  const tx = await client.transaction("write");
  try {
    for (const [directory, table, marker] of migrations) {
      const columns = await tx.execute(`PRAGMA table_info("${table}")`);
      // A freshly provisioned shop already has the complete current schema.
      if (columns.rows.some((column) => column.name === marker)) continue;
      const sql = await readFile(new URL(`../prisma/migrations/${directory}/migration.sql`, import.meta.url), "utf8");
      await tx.executeMultiple(sql);
    }
    // Fail before promotion if a manually migrated shop has an incomplete schema.
    await tx.execute('SELECT cancelledAt, cancelReason, receiptSnapshot, printCount, lastPrintAt, lastPrintedBy, cancelledBy, operatorVerified, printOperatorVerified FROM "Transaction" LIMIT 0');
    await tx.execute('SELECT pan FROM Customer LIMIT 0');
    await tx.execute('SELECT id, name, pinHash, salt, failures, lockedUntil, disabled FROM BillingOperator LIMIT 0');
    await tx.execute('SELECT tokenHash, operatorId, expiresAt FROM BillingSession LIMIT 0');
    await tx.execute('SELECT requestFingerprint, cashShiftId, cashShiftRecorded FROM ReturnRecord LIMIT 0');
    await tx.execute('SELECT archivedAt FROM Product LIMIT 0');
    await tx.commit();
    console.log("Hosted billing schema verified.");
  } finally {
    tx.close();
  }
} finally {
  client.close();
}
