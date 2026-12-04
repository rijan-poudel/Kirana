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
import { APP_VERSION } from "./constants";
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
  recoveredDirectory?: string;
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
    appVersion: APP_VERSION,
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

/** Materialize a verified copy beside the active installation for reconciliation. */
export async function restore321BackupArchive(archivePath: string): Promise<Restore321Result> {
  let staging: string | undefined;
  let destination: string | undefined;
  try {
    const parent = path.join(getDataDir(), "recovery");
    fs.mkdirSync(parent, { recursive: true });
    staging = fs.mkdtempSync(path.join(parent, ".staging-"));
    const entries = unpackTarGz(archivePath, staging).map(name => name.split(path.sep).join("/"));
    const photos = entries.filter(name => /^data\/bill-photos\/[^/]+$/.test(name));
    const uploads = entries.filter(name => /^uploads\/products\/[^/]+$/.test(name));
    if (!entries.includes("backup-manifest.json") || !entries.includes("db/shop.db") ||
        new Set(entries).size !== entries.length || entries.length !== photos.length + uploads.length + 2) {
      throw new Error("Invalid recovery archive contents.");
    }

    const manifest: BackupManifest = JSON.parse(fs.readFileSync(path.join(staging, "backup-manifest.json"), "utf8"));
    const stagedDb = path.join(staging, "db", "shop.db");
    const bytes = fs.readFileSync(stagedDb);
    if (manifest.database.sizeBytes !== bytes.length || calculateSha256(bytes) !== manifest.database.sha256) {
      throw new Error("Archived database size or checksum differs from its manifest.");
    }
    if (photos.length !== manifest.billPhotosCount || uploads.length !== manifest.productUploadsCount) {
      throw new Error("Archived photo or product image count differs from its manifest.");
    }
    const integrity = verifyDatabaseIntegrity(stagedDb);
    if (!integrity.ok) throw new Error(`Database integrity check failed: ${integrity.message}`);
    const snapshot = new DatabaseSync(stagedDb, { readOnly: true });
    try {
      for (const [table, expected] of [
        ["Product", manifest.database.productCount], ["Customer", manifest.database.customerCount],
        ["Transaction", manifest.database.transactionCount], ["StockMove", manifest.database.stockMoveCount],
      ] as const) {
        if (snapshot.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get()?.count !== expected) {
          throw new Error(`Archived ${table} count differs from its manifest.`);
        }
      }
    } finally { snapshot.close(); }

    destination = fs.mkdtempSync(path.join(parent, "restored-"));
    for (const folder of ["data", "uploads"]) {
      const source = path.join(staging, folder);
      if (fs.existsSync(source)) fs.renameSync(source, path.join(destination, folder));
    }
    // Publish the database only after its accompanying files are in place.
    fs.renameSync(stagedDb, path.join(destination, "shop.db"));
    return { ok: true, recoveredDirectory: destination, restoredManifest: manifest };
  } catch (error) {
    if (destination) fs.rmSync(destination, { recursive: true, force: true });
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    if (staging) fs.rmSync(staging, { recursive: true, force: true });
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
