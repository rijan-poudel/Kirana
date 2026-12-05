import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert";
import { mock } from "node:test";
import { packTarGz, unpackTarGz } from "../lib/tar-archive.ts";
import { DatabaseSync } from "node:sqlite";
import { create321BackupArchive, restore321BackupArchive } from "../lib/backup-321.ts";
import { getDatabasePath, getBillPhotosDir, getProductUploadsDir } from "../lib/paths.ts";

const TEST_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-backup321-tests-"));

process.env.KIRANA_DATA_DIR = TEST_DIR;
const dbPath = path.join(TEST_DIR, "custom ledger.db");
process.env.DATABASE_URL = `file:${dbPath}?connection_limit=1`;

console.log("=== Testing Kirana 3-2-1 Backup & Disaster Recovery Engine ===");

// 1. Create a test SQLite database
assert.strictEqual(getDatabasePath(), dbPath, "Full backups must follow the database used by the shop");
const db = new DatabaseSync(dbPath);
db.exec(`
  CREATE TABLE "Product" ("id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "retailPrice" REAL NOT NULL);
  CREATE TABLE "Customer" ("id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "currentBalance" REAL NOT NULL);
  CREATE TABLE "Transaction" ("id" TEXT PRIMARY KEY, "totalAmount" REAL NOT NULL);
  CREATE TABLE "StockMove" ("id" TEXT PRIMARY KEY, "delta" REAL NOT NULL);

  INSERT INTO "Product" VALUES ('p1', 'Sugar 1kg', 105.0), ('p2', 'Salt 1kg', 25.0);
  INSERT INTO "Customer" VALUES ('c1', 'Hari Prasad', 450.0);
  INSERT INTO "Transaction" VALUES ('t1', 130.0);
  INSERT INTO "StockMove" VALUES ('sm1', -1.0);
`);
db.close();

// 2. Create sample bill photo and product image
const billPhotosDir = getBillPhotosDir();
fs.mkdirSync(billPhotosDir, { recursive: true });
fs.writeFileSync(path.join(billPhotosDir, "bill-101.jpg"), "sample-bill-photo-bytes-test");

const productUploadsDir = getProductUploadsDir();
fs.mkdirSync(productUploadsDir, { recursive: true });
fs.writeFileSync(path.join(productUploadsDir, "sugar-thumb.webp"), "sample-product-image-bytes-test");

// 3. Test Archive Creation
console.log("-> Test 1: Full 3-2-1 archive generation");
const backup = await create321BackupArchive();
assert.strictEqual(backup.ok, true, `Backup failed: ${backup.error}`);
assert(fs.existsSync(backup.filePath), "Archive file must exist on disk");
assert.strictEqual(backup.manifest.database.productCount, 2, "Manifest must reflect 2 products");
assert.strictEqual(backup.manifest.database.customerCount, 1, "Manifest must reflect 1 customer");
assert.strictEqual(backup.manifest.billPhotosCount, 1, "Manifest must reflect 1 bill photo");
assert.strictEqual(backup.manifest.productUploadsCount, 1, "Manifest must reflect 1 product upload");
console.log(`   ✓ Archive created: ${backup.fileName} (${(backup.sizeBytes / 1024).toFixed(1)} KB)`);
const { default: prisma } = await import("../lib/prisma.ts");
await prisma.$disconnect();

// Keep one reader on an older WAL snapshot while a second connection commits
// a new product. Checkpointing cannot fold that write into the main file yet.
console.log("-> Test 1b: Committed WAL data survives a blocked checkpoint");
const originalArchive = fs.readFileSync(backup.filePath);
const writer = new DatabaseSync(dbPath);
writer.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;");
const reader = new DatabaseSync(dbPath, { readOnly: true });
try {
  reader.exec("BEGIN;");
  assert.strictEqual((reader.prepare('SELECT count(*) as c FROM "Product"').get() as { c: number }).c, 2);
  writer.exec(`INSERT INTO "Product" VALUES ('p3', 'Fresh WAL product', 75.0);`);
  assert(fs.statSync(`${dbPath}-wal`).size > 0, "The latest write must be in WAL");
  assert.strictEqual((reader.prepare('SELECT count(*) as c FROM "Product"').get() as { c: number }).c, 2, "The reader must retain its older snapshot");
  const latest = await create321BackupArchive();
  assert.strictEqual(latest.manifest.database.productCount, 3);
  // Relative destinations (and Windows drive-root-relative paths) must be
  // resolved before comparing them with the absolute extraction boundary.
  const extracted = path.relative(process.cwd(), path.join(TEST_DIR, "wal-snapshot"));
  fs.mkdirSync(extracted);
  unpackTarGz(latest.filePath, extracted);
  const snapshot = new DatabaseSync(path.join(extracted, "db", "shop.db"), { readOnly: true });
  try {
    assert.strictEqual((snapshot.prepare('SELECT count(*) as c FROM "Product"').get() as { c: number }).c, 3);
    assert.strictEqual((snapshot.prepare('SELECT name FROM "Product" WHERE id = ?').get("p3") as { name: string }).name, "Fresh WAL product");
  } finally { snapshot.close(); }
} finally {
  await prisma.$disconnect();
  reader.exec("ROLLBACK;");
  reader.close();
  writer.close();
}

console.log("-> Test 1c: Full archives never share a same-second filename");
mock.timers.enable({ apis: ["Date"], now: Date.now() });
try {
  const first = await create321BackupArchive();
  const firstBytes = fs.readFileSync(first.filePath);
  const second = await create321BackupArchive();
  assert.notStrictEqual(first.filePath, second.filePath, "Two exports in the same second need separate archives");
  assert.deepStrictEqual(fs.readFileSync(first.filePath), firstBytes, "Later exports must not replace an earlier archive");
} finally { mock.timers.reset(); }
assert.deepStrictEqual(fs.readFileSync(backup.filePath), originalArchive, "The original recovery archive must remain intact");
await prisma.$disconnect();

// Issue a later bill and replace a photo after the archive was created.
const live = new DatabaseSync(dbPath);
live.exec(`INSERT INTO "Transaction" VALUES ('t2', 51.0)`);
fs.writeFileSync(path.join(billPhotosDir, "bill-101.jpg"), "newer-live-photo");
const restore = await restore321BackupArchive(backup.filePath);
assert(restore.ok && restore.recoveredDirectory, restore.error);
assert.equal(live.prepare('SELECT count(*) AS c FROM "Transaction"').get()?.c, 2);
live.close();
assert.equal(fs.readFileSync(path.join(billPhotosDir, "bill-101.jpg"), "utf8"), "newer-live-photo");

const restoredDb = new DatabaseSync(path.join(restore.recoveredDirectory, "shop.db"), { readOnly: true });
const prodRows = restoredDb.prepare(`SELECT * FROM "Product" ORDER BY id;`).all() as { id: string; name: string }[];
assert.strictEqual(prodRows.length, 2);
assert.strictEqual(prodRows[0].name, "Sugar 1kg");
assert.strictEqual(prodRows[1].name, "Salt 1kg");

const custRows = restoredDb.prepare(`SELECT * FROM "Customer";`).all() as { name: string; currentBalance: number }[];
assert.strictEqual(custRows.length, 1);
assert.strictEqual(custRows[0].name, "Hari Prasad");
assert.strictEqual(custRows[0].currentBalance, 450.0);

const bills = restoredDb.prepare(`SELECT id, totalAmount FROM "Transaction";`).all();
assert.strictEqual(bills.length, 1);
assert.strictEqual(bills[0].id, "t1");
assert.strictEqual(bills[0].totalAmount, 130.0);

const stockMoves = restoredDb.prepare(`SELECT id, delta FROM "StockMove";`).all();
assert.strictEqual(stockMoves.length, 1);
assert.strictEqual(stockMoves[0].id, "sm1");
assert.strictEqual(stockMoves[0].delta, -1.0);
restoredDb.close();
console.log("   ✓ Restored database verified with 100% data fidelity");

// 7. Verify restored bill photos and product uploads
assert(fs.existsSync(path.join(restore.recoveredDirectory, "data", "bill-photos", "bill-101.jpg")), "Restored bill photo must exist");
assert.strictEqual(fs.readFileSync(path.join(restore.recoveredDirectory, "data", "bill-photos", "bill-101.jpg"), "utf-8"), "sample-bill-photo-bytes-test");
assert(fs.existsSync(path.join(restore.recoveredDirectory, "uploads", "products", "sugar-thumb.webp")), "Restored product upload must exist");
assert.strictEqual(fs.readFileSync(path.join(restore.recoveredDirectory, "uploads", "products", "sugar-thumb.webp"), "utf-8"), "sample-product-image-bytes-test");
console.log("   ✓ Restored photos and image uploads verified");

// A readable database with an inconsistent manifest must not produce a recovered copy.
const damagedDir = path.join(TEST_DIR, "inconsistent");
const files = unpackTarGz(backup.filePath, damagedDir);
const manifest = { ...backup.manifest, database: { ...backup.manifest.database, transactionCount: 99 } };
const damagedArchive = path.join(TEST_DIR, "inconsistent.kirana");
packTarGz(files.map(name => ({
  name: name.split(path.sep).join("/"),
  buffer: name === "backup-manifest.json" ? Buffer.from(JSON.stringify(manifest)) : fs.readFileSync(path.join(damagedDir, name)),
})), damagedArchive);
const rejected = await restore321BackupArchive(damagedArchive);
assert.equal(rejected.ok, false);
assert.match(rejected.error ?? "", /Transaction count/);
assert.deepEqual(fs.readdirSync(path.join(TEST_DIR, "recovery")), [path.basename(restore.recoveredDirectory)]);

// Clean up
fs.rmSync(TEST_DIR, { recursive: true, force: true });
console.log("\nAll 3-2-1 backup and disaster recovery tests passed successfully!\n");
