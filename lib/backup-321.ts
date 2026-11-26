import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  getDataDir,
  getBackupsDir,
  getDatabasePath,
  getBillPhotosDir,
  getProductUploadsDir,
} from "./paths";
import { packTarGz, unpackTarGz } from "./tar-archive";
import { verifyDatabaseIntegrity } from "./migrate";

export interface BackupManifest {
  version: string;
  timestamp: string;
  appVersion: string;
  database: {
    fileName: string;
    sizeBytes: number;
    sha256: string;
    productCount: number;
    customerCount: number;
    transactionCount: number;
    stockMoveCount: number;
  };
  billPhotosCount: number;
  productUploadsCount: number;
}

export interface Backup321Result {
  ok: boolean;
  filePath: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  manifest: BackupManifest;
  error?: string;
}

export interface Restore321Result {
  ok: boolean;
  quarantinePath?: string;
  restoredManifest?: BackupManifest;
  error?: string;
}

function calculateSha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * Creates a comprehensive 3-2-1 backup archive containing:
 * - A consistent SQLite database snapshot (`shop.db`)
 * - All vendor bill photos (`data/bill-photos/*`)
 * - All uploaded product shelf images (`uploads/products/*`)
 * - An integrity manifest with SHA-256 checksums and table row counts
 */
export async function create321BackupArchive(
  customDestinationDir?: string
): Promise<Backup321Result> {
  const dbPath = getDatabasePath();
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Cannot backup: database not found at ${dbPath}`);
  }

  // VACUUM INTO includes committed WAL records even when a reader prevents
  // checkpointing. Read both bytes and manifest counts from that same snapshot.
  const snapshotDir = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-full-backup-"));
  const snapshotPath = path.join(snapshotDir, "shop.db");
  let dbBuffer: Buffer;
  let productCount = 0;
  let customerCount = 0;
  let transactionCount = 0;
  let stockMoveCount = 0;
  try {
    // Use the shop's existing SQLite engine for the live file. Opening and
    // closing another SQLite implementation in this process can release WAL
    // locks still owned by Prisma and break concurrent shop requests.
    const { default: prisma, prismaReady } = await import("./prisma");
    await prismaReady;
    const sqlPath = snapshotPath.split(path.sep).join("/").replace(/'/g, "''");
    await prisma.$executeRawUnsafe(`VACUUM INTO '${sqlPath}'`);

    const integrity = verifyDatabaseIntegrity(snapshotPath);
    if (!integrity.ok) throw new Error(`Backup snapshot failed integrity check: ${integrity.message}`);
    dbBuffer = fs.readFileSync(snapshotPath);
    const snapshot = new DatabaseSync(snapshotPath, { readOnly: true });
    try {
      productCount = Number((snapshot.prepare('SELECT count(*) as c FROM "Product"').get() as { c: number }).c);
      customerCount = Number((snapshot.prepare('SELECT count(*) as c FROM "Customer"').get() as { c: number }).c);
      transactionCount = Number((snapshot.prepare('SELECT count(*) as c FROM "Transaction"').get() as { c: number }).c);
      stockMoveCount = Number((snapshot.prepare('SELECT count(*) as c FROM "StockMove"').get() as { c: number }).c);
    } finally { snapshot.close(); }
  } finally {
    fs.rmSync(snapshotDir, { recursive: true, force: true });
  }
  const dbSha256 = calculateSha256(dbBuffer);

  // 3. Collect bill photos
  const billPhotosDir = getBillPhotosDir();
  const tarEntries: Array<{ name: string; buffer: Buffer; mtime?: Date }> = [];
  let billPhotosCount = 0;

  if (fs.existsSync(billPhotosDir)) {
    for (const file of fs.readdirSync(billPhotosDir)) {
      const full = path.join(billPhotosDir, file);
      const stat = fs.statSync(full);
      if (stat.isFile()) {
        tarEntries.push({
          name: `data/bill-photos/${file}`,
          buffer: fs.readFileSync(full),
          mtime: stat.mtime,
        });
        billPhotosCount += 1;
      }
    }
  }

  // 4. Collect product uploads
  const productUploadsDir = getProductUploadsDir();
  let productUploadsCount = 0;

  if (fs.existsSync(productUploadsDir)) {
    for (const file of fs.readdirSync(productUploadsDir)) {
      const full = path.join(productUploadsDir, file);
      const stat = fs.statSync(full);
      if (stat.isFile()) {
        tarEntries.push({
          name: `uploads/products/${file}`,
          buffer: fs.readFileSync(full),
          mtime: stat.mtime,
        });
        productUploadsCount += 1;
      }
    }
  }

  // 5. Add database file to archive
  tarEntries.push({
    name: "db/shop.db",
    buffer: dbBuffer,
  });

  // 6. Build manifest
  const now = new Date();
  const manifest: BackupManifest = {
    version: "1.0",
    timestamp: now.toISOString(),
    appVersion: "1.0.0",
    database: {
      fileName: "shop.db",
      sizeBytes: dbBuffer.length,
      sha256: dbSha256,
      productCount,
      customerCount,
      transactionCount,
      stockMoveCount,
    },
    billPhotosCount,
    productUploadsCount,
  };

  const manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2), "utf-8");
  tarEntries.push({
    name: "backup-manifest.json",
    buffer: manifestBuffer,
    mtime: now,
  });

  // 7. Output archive path
  const targetDir = customDestinationDir || getBackupsDir();
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  // Independent downloads must never overwrite an earlier archive from the same second.
  const fileName = `kirana-321-backup-${stamp}-${crypto.randomUUID()}.kirana`;
  const filePath = path.join(targetDir, fileName);

  packTarGz(tarEntries, filePath);

  const archiveBuffer = fs.readFileSync(filePath);
  const archiveSha256 = calculateSha256(archiveBuffer);

  return {
    ok: true,
    filePath,
    fileName,
    sizeBytes: archiveBuffer.length,
    sha256: archiveSha256,
    manifest,
  };
}

/**
 * Restores a full 3-2-1 backup archive.
 * Quarantines current live state before overwriting so no data is permanently lost.
 */
export async function restore321BackupArchive(
  archivePath: string
): Promise<Restore321Result> {
  if (!fs.existsSync(archivePath)) {
    return { ok: false, error: `Backup archive file not found: ${archivePath}` };
  }

  const dataDir = getDataDir();
  const tempExtractDir = path.join(dataDir, `restore-staging-${Date.now()}`);

  try {
    // 1. Unpack into staging directory
    unpackTarGz(archivePath, tempExtractDir);

    const manifestPath = path.join(tempExtractDir, "backup-manifest.json");
    if (!fs.existsSync(manifestPath)) {
      throw new Error("Invalid backup archive: missing backup-manifest.json");
    }

    const manifest: BackupManifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));

    const stagedDbPath = path.join(tempExtractDir, "db", "shop.db");
    if (!fs.existsSync(stagedDbPath)) {
      throw new Error("Invalid backup archive: missing db/shop.db");
    }

    // 2. Validate database integrity of the staged DB
    const validation = verifyDatabaseIntegrity(stagedDbPath);
    if (!validation.ok) {
      throw new Error(`Database inside backup failed integrity check: ${validation.message}`);
    }

    // 3. Checksum verification
    const stagedDbSha256 = calculateSha256(fs.readFileSync(stagedDbPath));
    if (stagedDbSha256 !== manifest.database.sha256) {
      throw new Error(`Database checksum mismatch! Expected ${manifest.database.sha256}, got ${stagedDbSha256}`);
    }

    // 4. Quarantine current live state
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const quarantinePath = path.join(dataDir, "quarantine", `live-state-${stamp}`);
    fs.mkdirSync(quarantinePath, { recursive: true });

    const liveDbPath = getDatabasePath();
    if (fs.existsSync(liveDbPath)) {
      fs.copyFileSync(liveDbPath, path.join(quarantinePath, "shop.db"));
      if (fs.existsSync(`${liveDbPath}-wal`)) fs.copyFileSync(`${liveDbPath}-wal`, path.join(quarantinePath, "shop.db-wal"));
      if (fs.existsSync(`${liveDbPath}-shm`)) fs.copyFileSync(`${liveDbPath}-shm`, path.join(quarantinePath, "shop.db-shm"));
    }

    // 5. Clean up live sidecars and swap in new database
    if (fs.existsSync(`${liveDbPath}-wal`)) fs.unlinkSync(`${liveDbPath}-wal`);
    if (fs.existsSync(`${liveDbPath}-shm`)) fs.unlinkSync(`${liveDbPath}-shm`);
    fs.copyFileSync(stagedDbPath, liveDbPath);

    // 6. Restore bill photos
    const stagedPhotosDir = path.join(tempExtractDir, "data", "bill-photos");
    const livePhotosDir = getBillPhotosDir();
    if (fs.existsSync(stagedPhotosDir)) {
      if (!fs.existsSync(livePhotosDir)) fs.mkdirSync(livePhotosDir, { recursive: true });
      for (const file of fs.readdirSync(stagedPhotosDir)) {
        fs.copyFileSync(path.join(stagedPhotosDir, file), path.join(livePhotosDir, file));
      }
    }

    // 7. Restore product uploads
    const stagedUploadsDir = path.join(tempExtractDir, "uploads", "products");
    const liveUploadsDir = getProductUploadsDir();
    if (fs.existsSync(stagedUploadsDir)) {
      if (!fs.existsSync(liveUploadsDir)) fs.mkdirSync(liveUploadsDir, { recursive: true });
      for (const file of fs.readdirSync(stagedUploadsDir)) {
        fs.copyFileSync(path.join(stagedUploadsDir, file), path.join(liveUploadsDir, file));
      }
    }

    return {
      ok: true,
      quarantinePath,
      restoredManifest: manifest,
    };
  } catch (err) {
    return {
      ok: false,
      error: (err as Error)?.message || String(err),
    };
  } finally {
    // Clean up temporary extraction directory
    try {
      if (fs.existsSync(tempExtractDir)) {
        fs.rmSync(tempExtractDir, { recursive: true, force: true });
      }
    } catch {
      // Non-critical cleanup
    }
  }
}

/**
 * Lists available 3-2-1 backup archives in the backups folder.
 */
export function list321Archives(): Array<{ fileName: string; filePath: string; sizeBytes: number; createdAt: string }> {
  const backupsDir = getBackupsDir();
  if (!fs.existsSync(backupsDir)) return [];

  return fs
    .readdirSync(backupsDir)
    .filter((file) => file.endsWith(".kirana") || file.endsWith(".tar.gz"))
    .map((file) => {
      const full = path.join(backupsDir, file);
      const stat = fs.statSync(full);
      return {
        fileName: file,
        filePath: full,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
