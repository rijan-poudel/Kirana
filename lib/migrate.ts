import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { getBackupsDir } from "./paths";
import { STARTER_PRODUCTS } from "./starter-catalog";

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
  } catch (err) {
    return { ok: false, message: (err as Error)?.message || String(err) };
  }
}

function createVerifiedSnapshot(db: DatabaseSync, directory: string, prefix: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const candidate = path.join(directory, `${prefix}-${stamp}-${randomUUID().slice(0, 8)}.db`);
  const escapedPath = candidate.split(path.sep).join("/").replace(/'/g, "''");
  try {
    db.exec(`VACUUM INTO '${escapedPath}';`);
    const validation = verifyDatabaseIntegrity(candidate);
    if (!validation.ok) throw new Error(validation.message);
    return candidate;
  } catch (error) {
    try { fs.rmSync(candidate, { force: true }); } catch {}
    throw error;
  }
}

export function createUpdateSnapshot(dbPath: string, directory: string): string {
  fs.mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 5000;");
    return createVerifiedSnapshot(db, directory, "pre-update");
  } finally {
    db.close();
  }
}

/**
 * Executes safe pre-flight database migrations:
 * Checks migration history, verifies a snapshot when an upgrade is needed,
 * and commits all pending schema changes and migration records together.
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
    const initMigration = "20261031120000_init";
    const baseline = hasProductTable && applied.length === 0 && availableMigrations.includes(initMigration);
    const pending = availableMigrations.filter(
      (name) => !applied.includes(name) && !(baseline && name === initMigration)
    );
    const needsMigration = baseline || pending.length > 0;

    if (needsMigration && !isBrandNewDb) {
      snapshotPath = createVerifiedSnapshot(db, backupsDir, "pre-migration");
    }

    if (needsMigration) {
      db.exec("BEGIN IMMEDIATE;");
      try {
        ensurePrismaMigrationsTable(db);
        const recordMigration = db.prepare(`
          INSERT INTO "_prisma_migrations" (
            "id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count"
          ) VALUES (hex(randomblob(16)), ?, datetime('now'), ?, ?, NULL, datetime('now'), 1);
        `);
        if (baseline) recordMigration.run("baseline", initMigration, "Baselined existing database");

        for (const name of pending) {
          db.exec(fs.readFileSync(path.join(migrationsDir, name, "migration.sql"), "utf-8"));
          recordMigration.run("applied", name, "Applied offline");
        }
        db.exec("COMMIT;");
      } catch (migrationError) {
        db.exec("ROLLBACK;");
        throw migrationError;
      }
    }

    // Persist before seeding: starter products must not hide first-run setup.
    if (isBrandNewDb) {
      db.prepare(`INSERT INTO "AppSetting" ("key", "value", "updatedAt")
        VALUES ('setupRequired', 'true', datetime('now'))
        ON CONFLICT("key") DO NOTHING;`).run();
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
      if (db.isTransaction) db.exec("ROLLBACK;");
      // Non-fatal if seed fails
      console.warn("Could not seed starter catalog on clean database:", seedErr);
    }

    db.close();
    return { ok: true, appliedCount: pending.length, snapshotPath };
  } catch (error) {
    db.close();

    return {
      ok: false,
      appliedCount: 0,
      snapshotPath,
      error: (error as Error)?.message || String(error),
    };
  }
}
