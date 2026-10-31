import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBackupsDir } from "@/lib/paths";
import { STARTER_PRODUCTS } from "@/lib/starter-catalog";

export interface MigrationResult {
  ok: boolean;
  appliedCount: number;
  snapshotPath?: string;
  error?: string;
}

/**
 * Ensures table `_prisma_migrations` exists and is compatible with Prisma.
 */
function ensurePrismaMigrationsTable(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "checksum" TEXT NOT NULL,
      "finished_at" DATETIME,
      "migration_name" TEXT NOT NULL,
      "logs" TEXT,
      "rolled_back_at" DATETIME,
      "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    );
  `);
}

/**
 * Returns list of applied migration names from `_prisma_migrations`.
 */
function getAppliedMigrations(db: DatabaseSync): string[] {
  try {
    const rows = db.prepare(`SELECT migration_name FROM _prisma_migrations WHERE rolled_back_at IS NULL AND finished_at IS NOT NULL ORDER BY started_at ASC;`).all() as { migration_name: string }[];
    return rows.map((r) => r.migration_name);
  } catch {
    return [];
  }
}

/**
 * Verifies the integrity of a SQLite database file using PRAGMA integrity_check.
 */
export function verifyDatabaseIntegrity(dbPath: string): { ok: boolean; message: string } {
  try {
    const testDb = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const rows = testDb.prepare("PRAGMA integrity_check;").all() as { integrity_check?: string }[];
      if (rows.length > 0 && rows[0].integrity_check === "ok") {
        return { ok: true, message: "ok" };
      }
      return { ok: false, message: JSON.stringify(rows) };
    } finally {
      testDb.close();
    }
  } catch (err: any) {
    return { ok: false, message: err?.message || String(err) };
  }
}

/**
 * Executes safe pre-flight database migrations:
 * 1. Blocks writers & flushes WAL.
 * 2. Creates a timestamped pre-migration snapshot.
 * 3. Validates snapshot integrity via PRAGMA integrity_check.
 * 4. Checks for downgrade attempts (refuses to run against newer DBs).
 * 5. Applies versioned migrations transactionally.
 * 6. If migration fails, rolls back to snapshot and clears stale sidecars.
 */
export function runPreFlightMigrations(
  dbPath: string,
  migrationsDir: string = path.join(process.cwd(), "prisma", "migrations")
): MigrationResult {
  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const backupsDir = getBackupsDir();
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  const isBrandNewDb = !fs.existsSync(dbPath) || fs.statSync(dbPath).size === 0;

  // Open database connection
  const db = new DatabaseSync(dbPath);
  let snapshotPath: string | undefined;

  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
    `);

    // 1. If existing database, checkpoint WAL and take pre-migration snapshot
    if (!isBrandNewDb) {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE);");

      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      snapshotPath = path.join(backupsDir, `pre-migration-${stamp}.db`);

      const escapedSnapshotPath = snapshotPath.split(path.sep).join("/").replace(/'/g, "''");
      db.exec(`VACUUM INTO '${escapedSnapshotPath}';`);

      // Validate snapshot integrity
      const validation = verifyDatabaseIntegrity(snapshotPath);
      if (!validation.ok) {
        throw new Error(`Pre-migration snapshot failed integrity check: ${validation.message}`);
      }
    }

    // 2. Discover available versioned migrations on disk
    if (!fs.existsSync(migrationsDir)) {
      db.close();
      return { ok: true, appliedCount: 0, snapshotPath };
    }

    const availableMigrations = fs
      .readdirSync(migrationsDir)
      .filter((entry) => {
        const full = path.join(migrationsDir, entry);
        return fs.statSync(full).isDirectory() && fs.existsSync(path.join(full, "migration.sql"));
      })
      .sort();

    ensurePrismaMigrationsTable(db);
    const applied = getAppliedMigrations(db);

    // 3. Downgrade Check: are there migrations in DB that are unknown to this app?
    const unknownInDb = applied.filter((m) => !availableMigrations.includes(m));
    if (unknownInDb.length > 0) {
      throw new Error(
        `Downgrade prevented: Database contains ${unknownInDb.length} migration(s) from a newer Kirana version (${unknownInDb.join(
          ", "
        )}). Please use a newer version of the application.`
      );
    }

    // 4. Baseline Check: for an existing DB without _prisma_migrations records
    // Check if tables like 'Product' already exist
    const hasProductTable = (db.prepare(`SELECT count(*) as cnt FROM sqlite_master WHERE type='table' AND name='Product';`).get() as { cnt: number }).cnt > 0;
    if (hasProductTable && applied.length === 0 && availableMigrations.includes("20261031120000_init")) {
      // Mark baseline migration as applied
      const initMigration = "20261031120000_init";
      db.prepare(`
        INSERT INTO "_prisma_migrations" (
          "id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count"
        ) VALUES (
          hex(randomblob(16)), 'baseline', datetime('now'), ?, 'Baselined existing database', NULL, datetime('now'), 1
        );
      `).run(initMigration);
      applied.push(initMigration);
    }

    // 5. Apply pending migrations
    const pending = availableMigrations.filter((m) => !applied.includes(m));
    let appliedCount = 0;

    for (const migrationName of pending) {
      const sqlFile = path.join(migrationsDir, migrationName, "migration.sql");
      const sql = fs.readFileSync(sqlFile, "utf-8");

      db.exec("BEGIN IMMEDIATE;");
      try {
        db.exec(sql);
        db.prepare(`
          INSERT INTO "_prisma_migrations" (
            "id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count"
          ) VALUES (
            hex(randomblob(16)), 'applied', datetime('now'), ?, 'Applied offline', NULL, datetime('now'), 1
          );
        `).run(migrationName);
        db.exec("COMMIT;");
        appliedCount += 1;
      } catch (migrationErr) {
        db.exec("ROLLBACK;");
        throw migrationErr;
      }
    }

    // 6. If brand new database with 0 products, seed starter staple catalog
    try {
      const prodCountRow = db.prepare(`SELECT count(*) as cnt FROM "Product";`).get() as { cnt: number } | undefined;
      if (isBrandNewDb && (!prodCountRow || prodCountRow.cnt === 0)) {
        db.exec("BEGIN IMMEDIATE;");
        const insertProd = db.prepare(`
          INSERT INTO "Product" (
            "id", "name", "category", "barcode", "retailPrice", "wholesalePrice",
            "costPrice", "sellAs", "stockQuantity", "baseUnit", "lowStockAt",
            "createdAt", "updatedAt"
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'BOTH', ?, ?, ?, datetime('now'), datetime('now'));
        `);
        const insertUnit = db.prepare(`
          INSERT INTO "ProductUnit" ("id", "productId", "name", "factor")
          VALUES (?, ?, ?, ?);
        `);

        for (const p of STARTER_PRODUCTS) {
          insertProd.run(
            p.id,
            p.name,
            p.category,
            p.barcode,
            p.retailPrice,
            p.wholesalePrice,
            p.costPrice,
            p.stockQuantity,
            p.baseUnit,
            p.lowStockAt
          );
          for (const u of p.units) {
            insertUnit.run(u.id, p.id, u.name, u.factor);
          }
        }
        db.exec("COMMIT;");
      }
    } catch (seedErr) {
      // Non-fatal if seed fails
      console.warn("Could not seed starter catalog on clean database:", seedErr);
    }

    db.close();
    return { ok: true, appliedCount, snapshotPath };
  } catch (error: any) {
    db.close();

    // If migration failed on an existing DB, restore from the verified snapshot
    if (snapshotPath && fs.existsSync(snapshotPath)) {
      try {
        // Clean up WAL and SHM sidecars
        if (fs.existsSync(`${dbPath}-wal`)) fs.unlinkSync(`${dbPath}-wal`);
        if (fs.existsSync(`${dbPath}-shm`)) fs.unlinkSync(`${dbPath}-shm`);
        fs.copyFileSync(snapshotPath, dbPath);
      } catch (restoreErr) {
        console.error("Critical: Failed to restore snapshot after migration error:", restoreErr);
      }
    }

    return {
      ok: false,
      appliedCount: 0,
      snapshotPath,
      error: error?.message || String(error),
    };
  }
}
