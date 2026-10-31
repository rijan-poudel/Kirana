#!/usr/bin/env node
/**
 * Standalone Disaster Recovery CLI for Kirana.
 * Can be run independently without launching the web server.
 *
 * Usage:
 *   node --import ./scripts/register-alias.mjs scripts/recover-db.mjs <path-to-archive.kirana>
 */

import fs from "node:fs";
import path from "node:path";
import { restore321BackupArchive } from "../lib/backup-321.ts";
import { getDatabasePath } from "../lib/paths.ts";

const archivePath = process.argv[2];

if (!archivePath) {
  console.error("Usage: node scripts/recover-db.mjs <path-to-kirana-backup.kirana>");
  process.exit(1);
}

const resolvedPath = path.resolve(archivePath);

if (!fs.existsSync(resolvedPath)) {
  console.error(`Error: Archive file not found at ${resolvedPath}`);
  process.exit(1);
}

console.log("=== Kirana Disaster Recovery Engine ===");
console.log(`Source archive: ${resolvedPath}`);
console.log(`Target database: ${getDatabasePath()}`);
console.log("\nStarting disaster recovery sequence...");

try {
  const result = await restore321BackupArchive(resolvedPath);

  if (!result.ok) {
    console.error(`\n❌ Recovery failed: ${result.error}`);
    process.exit(1);
  }

  console.log("\n✅ Recovery successfully completed!");
  if (result.quarantinePath) {
    console.log(`Previous live state safely quarantined to: ${result.quarantinePath}`);
  }

  if (result.restoredManifest) {
    const m = result.restoredManifest;
    console.log("\n--- Restored Manifest ---");
    console.log(`App Version:      ${m.appVersion}`);
    console.log(`Backup Timestamp: ${m.timestamp}`);
    console.log(`Products:         ${m.database.productCount} items`);
    console.log(`Customers:        ${m.database.customerCount} regulars`);
    console.log(`Transactions:     ${m.database.transactionCount} bills`);
    console.log(`Stock Movements:  ${m.database.stockMoveCount} ledger entries`);
    console.log(`Bill Photos:      ${m.billPhotosCount} photos`);
    console.log(`Product Uploads:  ${m.productUploadsCount} images`);
    console.log("-------------------------\n");
  }

  console.log("Database integrity verified. Ready to start Kirana.");
} catch (err) {
  console.error("\n❌ Fatal error during recovery:", err);
  process.exit(1);
}
