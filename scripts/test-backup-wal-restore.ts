import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

// Set isolated scratch database for WAL backup & restore test
const scratch = path.join(os.tmpdir(), `kirana-wal-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${scratch}`;
execSync("node scripts/db-push.mjs --skip-generate", {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "pipe",
  env: process.env,
});

const prisma = (await import("@/lib/prisma")).default;
const { BACKUPS_DIR, createBackupFile } = await import("@/lib/backup");

async function run() {
  console.log("backup & restore safety under WAL mode");

  const testKey = `wal-test-${Date.now()}`;
  const testProductName = `WAL Immediate Product ${testKey}`;

  // 1. Write data into the live DB under WAL mode
  const created = await prisma.product.create({
    data: {
      name: testProductName,
      category: "TestWAL",
      barcode: `WAL-${Date.now()}`,
      baseUnit: "pcs",
      retailPrice: 99.5,
      wholesalePrice: 90,
      costPrice: 75,
      sellAs: "BOTH",
      lowStockAt: 5,
      stockQuantity: 42,
    },
  });
  assert.ok(created.id, "product must be created in live db");
  console.log("  ok   immediate write in live DB completed");

  // 2. Immediately execute backup (testing PRAGMA wal_checkpoint(TRUNCATE) + VACUUM INTO)
  const backup = await createBackupFile();
  const backupPath = path.join(BACKUPS_DIR, backup.filename);
  assert.ok(fs.existsSync(backupPath), "backup file must exist on disk");
  console.log(`  ok   backup generated: ${backup.filename} (${backup.sizeBytes} bytes)`);

  // 3. Simulate Restore into an isolated temporary database
  const tempDbName = `temp-restore-test-${Date.now()}.db`;
  const tempDbPath = path.join(process.cwd(), "backups", tempDbName);

  // Copy candidate into place and remove any stale sidecars
  fs.copyFileSync(backupPath, tempDbPath);
  fs.rmSync(`${tempDbPath}-wal`, { force: true });
  fs.rmSync(`${tempDbPath}-shm`, { force: true });
  assert.ok(fs.existsSync(tempDbPath), "restored temp DB must exist");

  // 4. Verify integrity and query restored data using a fresh probe client
  const probe = new PrismaClient({
    datasources: { db: { url: `file:${tempDbPath}` } },
  });

  try {
    const check = await probe.$queryRawUnsafe<any[]>(`PRAGMA integrity_check;`);
    const status = check?.[0]?.integrity_check;
    assert.equal(status, "ok", "restored database must pass integrity check");
    console.log("  ok   restored database integrity check passed (ok)");

    // Query the product written immediately before backup
    const restoredProduct = await probe.product.findUnique({
      where: { id: created.id },
    });
    assert.ok(restoredProduct, "latest write must be present in restored database");
    assert.equal(restoredProduct?.name, testProductName, "restored product name must match");
    assert.equal(restoredProduct?.stockQuantity, 42, "restored stockQuantity must match");
    assert.equal(restoredProduct?.retailPrice, 99.5, "restored retailPrice must match");
    console.log("  ok   latest WAL write verified present and intact in restored DB");
  } finally {
    await probe.$disconnect();
    // Cleanup temporary restore files
    fs.rmSync(tempDbPath, { force: true });
    fs.rmSync(`${tempDbPath}-wal`, { force: true });
    fs.rmSync(`${tempDbPath}-shm`, { force: true });
  }

  // 5. Clean up live DB test product and created backup
  await prisma.product.delete({ where: { id: created.id } });
  if (fs.existsSync(backupPath)) {
    fs.unlinkSync(backupPath);
  }
  console.log("  ok   cleaned up test data and temporary files");

  console.log("all backup & restore safety tests passed\n");
}

run()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    fs.rmSync(scratch, { force: true });
    fs.rmSync(`${scratch}-wal`, { force: true });
    fs.rmSync(`${scratch}-shm`, { force: true });
  });
