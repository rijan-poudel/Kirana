import fs from "node:fs";
import path from "node:path";
import assert from "node:assert";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createUpdateSnapshot, runPreFlightMigrations, verifyDatabaseIntegrity } from "../lib/migrate.ts";

import { checkDesktopUpdate, downloadDesktopUpdate, findWindowsUpdate, prepareWindowsUpdateFile, UpdateAccessError, verifyStagedUpdate } from "../electron/desktop-update.ts";

const TEST_DIR = "/tmp/kirana-migration-tests";
fs.rmSync(TEST_DIR, { recursive: true, force: true });
fs.mkdirSync(TEST_DIR, { recursive: true });

process.env.KIRANA_DATA_DIR = TEST_DIR;

console.log("=== Testing Kirana Versioned Migration Engine ===");

// Earlier retry-aware inserts used SQLite UTC text, while register ranges bind milliseconds.
const refunds = new DatabaseSync(":memory:");
try {
  refunds.exec(`CREATE TABLE ReturnRecord (id TEXT PRIMARY KEY, createdAt DATETIME, requestFingerprint TEXT, totalRefund REAL);
    INSERT INTO ReturnRecord VALUES ('older', '2026-11-29 18:15:00', 'fingerprint', 100),
      ('numeric', 1795976100123, NULL, 20);`);
  refunds.exec(fs.readFileSync(new URL("../prisma/migrations/20261130010000_return_drawer/migration.sql", import.meta.url), "utf8"));
  assert.equal(refunds.prepare("SELECT createdAt FROM ReturnRecord WHERE id='older'").get()?.createdAt, Date.parse("2026-11-29T18:15:00Z"));
  assert.equal(refunds.prepare("SELECT createdAt FROM ReturnRecord WHERE id='numeric'").get()?.createdAt, 1795976100123);
  assert.equal(refunds.prepare("SELECT sum(totalRefund) AS total FROM ReturnRecord").get()?.total, 120);
} finally { refunds.close(); }

// Archive migration is additive: an existing catalogue remains active and retains its keys.
const catalogue = new DatabaseSync(":memory:");
try {
  catalogue.exec('CREATE TABLE Product (id TEXT PRIMARY KEY, barcode TEXT UNIQUE, stockQuantity REAL); INSERT INTO Product VALUES (\'old\', \'123\', 5);');
  catalogue.exec(fs.readFileSync(new URL("../prisma/migrations/20261207000000_product_archive/migration.sql", import.meta.url), "utf8"));
  assert.deepEqual({ ...catalogue.prepare("SELECT * FROM Product").get() }, { id: "old", barcode: "123", stockQuantity: 5, archivedAt: null });
} finally { catalogue.close(); }

// 1. Setup mock migrations directory
const mockMigrationsDir = path.join(TEST_DIR, "migrations");
fs.mkdirSync(mockMigrationsDir, { recursive: true });

const initMigrationDir = path.join(mockMigrationsDir, "20261031120000_init");
fs.mkdirSync(initMigrationDir, { recursive: true });
fs.writeFileSync(
  path.join(initMigrationDir, "migration.sql"),
  `
  CREATE TABLE "AppSetting" (
    "key" TEXT PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
  );
  CREATE TABLE "Product" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "retailPrice" REAL NOT NULL
  );
  `
);

const v2MigrationDir = path.join(mockMigrationsDir, "20261101000000_add_barcode");
fs.mkdirSync(v2MigrationDir, { recursive: true });
fs.writeFileSync(
  path.join(v2MigrationDir, "migration.sql"),
  `
  ALTER TABLE "Product" ADD COLUMN "barcode" TEXT;
  `
);

// Test Scenario 1: Fresh Database Initialization
console.log("-> Test 1: Fresh database initialization");
const testDb1 = path.join(TEST_DIR, "test1.db");
const res1 = runPreFlightMigrations(testDb1, mockMigrationsDir);
assert.strictEqual(res1.ok, true, `Expected ok, got: ${res1.error}`);
assert.strictEqual(res1.appliedCount, 2, "Expected 2 migrations applied on fresh DB");

const db1 = new DatabaseSync(testDb1);
const cols1 = db1.prepare(`PRAGMA table_info("Product");`).all() as { name: string }[];
const colNames1 = cols1.map((c) => c.name);
assert(colNames1.includes("id"));
assert(colNames1.includes("name"));
assert(colNames1.includes("barcode"));
assert.strictEqual(db1.prepare(`SELECT value FROM AppSetting WHERE key='setupRequired'`).get()?.value, "true", "Fresh installs need onboarding even when a starter catalog is seeded");
db1.close();
console.log("   ✓ Fresh DB initialized with both migrations applied");

// Test Scenario 2: Existing Database Baselining
console.log("-> Test 2: Existing database baselining");
const testDb2 = path.join(TEST_DIR, "test2.db");
const db2 = new DatabaseSync(testDb2);
db2.exec(`
  CREATE TABLE "Product" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "retailPrice" REAL NOT NULL
  );
  INSERT INTO "Product" VALUES ('p1', 'Basmati Rice', 120.0);
`);
db2.close();

// Run migrations on existing DB (only v2 should apply since init is baselined)
const res2 = runPreFlightMigrations(testDb2, mockMigrationsDir);
assert.strictEqual(res2.ok, true, `Expected ok, got: ${res2.error}`);
assert.strictEqual(res2.appliedCount, 1, "Expected 1 migration applied (v2) after baselining init");
assert(res2.snapshotPath && fs.existsSync(res2.snapshotPath), "Pre-migration snapshot must exist");

const checkDb2 = new DatabaseSync(testDb2);
const row2 = checkDb2.prepare(`SELECT * FROM "Product" WHERE id='p1';`).get() as { name: string; retailPrice: number };
assert.strictEqual(row2.name, "Basmati Rice");
assert.strictEqual(row2.retailPrice, 120.0);
checkDb2.close();
console.log("   ✓ Existing data preserved and baselined cleanly");

const repeat = runPreFlightMigrations(testDb2, mockMigrationsDir);
assert.strictEqual(repeat.ok, true);
assert.strictEqual(repeat.appliedCount, 0);
assert.strictEqual(repeat.snapshotPath, undefined, "An up-to-date database needs no upgrade snapshot");

// Test Scenario 3: Pre-migration Snapshot Integrity
console.log("-> Test 3: Snapshot integrity validation");
const validation = verifyDatabaseIntegrity(res2.snapshotPath!);
assert.strictEqual(validation.ok, true, "Snapshot must pass PRAGMA integrity_check");
console.log("   ✓ Snapshot verified with PRAGMA integrity_check");

// Test Scenario 4: Downgrade Protection Gate
console.log("-> Test 4: Downgrade protection");
const downgradeMigrationsDir = path.join(TEST_DIR, "old_migrations");
fs.mkdirSync(downgradeMigrationsDir, { recursive: true });
// Copy only init migration (simulating older app version)
fs.cpSync(initMigrationDir, path.join(downgradeMigrationsDir, "20261031120000_init"), { recursive: true });

// Attempt to run older app migrations against testDb2 (which has v2 applied)
const res4 = runPreFlightMigrations(testDb2, downgradeMigrationsDir);
assert.strictEqual(res4.ok, false, "Older app must refuse to run against newer DB");
assert(res4.error?.includes("Downgrade prevented"), `Error must state downgrade prevented, got: ${res4.error}`);
console.log("   ✓ Downgrade successfully detected and blocked");

// Test Scenario 5: Faulty Migration Rollback to Snapshot
console.log("-> Test 5: Broken migration rollback");
const validMigrationDir = path.join(mockMigrationsDir, "20261102000000_valid");
fs.mkdirSync(validMigrationDir, { recursive: true });
fs.writeFileSync(path.join(validMigrationDir, "migration.sql"), 'CREATE TABLE "EarlierChange" ("id" TEXT);');
const faultyMigrationDir = path.join(mockMigrationsDir, "20261103000000_broken");
fs.mkdirSync(faultyMigrationDir, { recursive: true });
fs.writeFileSync(
  path.join(faultyMigrationDir, "migration.sql"),
  `
  CREATE TABLE "ValidTable" ("id" TEXT PRIMARY KEY);
  THIS IS INVALID SQL ERROR SYNTAX;
  `
);

const res5 = runPreFlightMigrations(testDb2, mockMigrationsDir);
assert.strictEqual(res5.ok, false, "Faulty migration must fail");

// Verify that testDb2 is still intact and does not have ValidTable
const checkDb5 = new DatabaseSync(testDb2);
const hasValidTable = (checkDb5.prepare(`SELECT count(*) as cnt FROM sqlite_master WHERE type='table' AND name IN ('ValidTable', 'EarlierChange');`).get() as { cnt: number }).cnt > 0;
assert.strictEqual(hasValidTable, false, "Rolled-back database must not retain partial tables");
const row5 = checkDb5.prepare(`SELECT * FROM "Product" WHERE id='p1';`).get() as { name: string };
assert.strictEqual(row5.name, "Basmati Rice", "Existing data must remain untouched after rollback");
checkDb5.close();
console.log("   ✓ Broken migration rolled back safely to pre-migration snapshot");

console.log("-> Update preparation and automatic database backup");
const releaseDirectory = path.join(TEST_DIR, "release");
fs.mkdirSync(releaseDirectory);
const setupName = "Kirana-POS-v1.0.2-Windows-Setup.exe";
const setupFile = path.join(releaseDirectory, setupName);
const bytes = Buffer.from("fake installer used only for checksum validation");
const digest = createHash("sha256").update(bytes).digest("hex");
fs.writeFileSync(setupFile, bytes);
fs.writeFileSync(path.join(releaseDirectory, "SHA256SUMS.txt"), `${digest}  ${setupName}\n`);
const staged = path.join(TEST_DIR, "staged");
assert.equal(findWindowsUpdate({ tag_name: "v1.0.2", prerelease: true }, "1.0.1"), null);
assert.equal(findWindowsUpdate({ tag_name: "v1.0.1" }, "1.0.2"), null);
assert.throws(() => findWindowsUpdate({
  tag_name: "v1.0.2",
  assets: [{ name: setupName, browser_download_url: "https://example.com/setup.exe", size: bytes.length }],
}, "1.0.1"), /verifiable/);
await assert.rejects(prepareWindowsUpdateFile(setupFile, "1.0.2", staged), /newer version/);
const prepared = await prepareWindowsUpdateFile(setupFile, "1.0.1", staged);
assert.equal(prepared.version, "1.0.2");
assert.deepEqual(fs.readFileSync(prepared.installer), bytes);
fs.writeFileSync(setupFile, "changed");
await assert.rejects(prepareWindowsUpdateFile(setupFile, "1.0.1", staged), /integrity check/);
assert.equal(fs.existsSync(path.join(staged, "download.partial")), false);

const dmgName = "Kirana-POS-v1.0.2-macOS-AppleSilicon.dmg";
const releaseBase = "https://github.com/rijan-poudel/Kirana/releases/download/v1.0.2/";
const manifest = `${digest}  ${setupName}\n${digest}  ${dmgName}\n`;
const privateRelease = {
  tag_name: "v1.0.2",
  assets: [
    { id: 1, name: setupName, browser_download_url: releaseBase + setupName, size: bytes.length },
    { id: 2, name: dmgName, browser_download_url: releaseBase + dmgName, size: bytes.length },
    { id: 3, name: "SHA256SUMS.txt", browser_download_url: releaseBase + "SHA256SUMS.txt", size: Buffer.byteLength(manifest) },
  ],
};
const originalFetch = globalThis.fetch;
let binaryDownloads = 0;
globalThis.fetch = async (input, options) => {
  const url = new URL(String(input));
  const headers = new Headers(options?.headers);
  if (url.pathname.endsWith("/releases/latest")) {
    return headers.get("authorization") === "Bearer test-token" ? Response.json(privateRelease) : new Response(null, { status: 404 });
  }
  if (url.hostname === "api.github.com") {
    assert.equal(headers.get("authorization"), "Bearer test-token");
    assert.equal(headers.get("accept"), "application/octet-stream");
    return new Response(null, { status: 302, headers: { Location: `https://release-assets.githubusercontent.com/${url.pathname.split("/").at(-1)}` } });
  }
  assert.equal(url.hostname, "release-assets.githubusercontent.com");
  assert.equal(headers.has("authorization"), false);
  if (url.pathname === "/3") return new Response(manifest);
  binaryDownloads += 1;
  return new Response(bytes);
};
try {
  await assert.rejects(checkDesktopUpdate("1.0.1", "darwin"), UpdateAccessError);
  for (const platform of ["darwin", "win32"] as const) {
    const release = await checkDesktopUpdate("1.0.1", platform, "test-token");
    assert(release);
    const ready = await downloadDesktopUpdate(release, path.join(TEST_DIR, platform), "test-token");
    assert.equal(ready.version, "1.0.2");
    await verifyStagedUpdate(ready);
    await downloadDesktopUpdate(release, path.join(TEST_DIR, platform), "test-token");
    fs.writeFileSync(ready.installer, "corrupt");
    await assert.rejects(verifyStagedUpdate(ready), /changed/);
  }
  assert.equal(binaryDownloads, 2, "verified installers are reused");
} finally {
  globalThis.fetch = originalFetch;
}

const updateSnapshot = createUpdateSnapshot(testDb2, path.join(TEST_DIR, "backups"));
assert(verifyDatabaseIntegrity(updateSnapshot).ok);
const preserved = new DatabaseSync(updateSnapshot, { readOnly: true });
assert.equal(preserved.prepare('SELECT "name" FROM "Product" WHERE id = ?').get("p1")?.name, "Basmati Rice");
preserved.close();
assert.throws(() => createUpdateSnapshot(path.join(TEST_DIR, "missing.db"), path.join(TEST_DIR, "backups")));
console.log("   ✓ Update version, checksum, and backup safeguards verified");

// Clean up test directory
fs.rmSync(TEST_DIR, { recursive: true, force: true });
console.log("\nAll 5/5 migration engine tests passed successfully!\n");
