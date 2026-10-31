import fs from "fs";
import path from "path";
import prisma from "@/lib/prisma";
import type { BackupInfo } from "@/lib/types";
import { getBackupsDir } from "@/lib/paths";

/**
 * Offline database backup utilities.
 *
 * Backups are produced with SQLite's `VACUUM INTO`, which writes a complete,
 * transactionally-consistent copy of the live database even while the shop is
 * mid-bill. Files land in the persistent backups folder.
 */

export const BACKUPS_DIR = getBackupsDir();

/** The newest backups that survive a sweep — manual downloads included. */
const BACKUP_KEEP = 30;

async function doCreateBackupFile(): Promise<BackupInfo> {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(
    now.getMinutes(),
  )}${pad(now.getSeconds())}`;

  let filename = `milan-grocery-backup-${stamp}.db`;
  let filepath = path.join(BACKUPS_DIR, filename);
  let counter = 1;
  while (fs.existsSync(filepath)) {
    filename = `milan-grocery-backup-${stamp}-${counter}.db`;
    filepath = path.join(BACKUPS_DIR, filename);
    counter += 1;
  }

  // Checkpoint and truncate the WAL journal so all pending in-flight writes
  // are consolidated before the snapshot is produced.
  try {
    await prisma.$queryRawUnsafe(`PRAGMA wal_checkpoint(TRUNCATE)`);
  } catch {
    // If checkpoint fails due to another active read transaction, VACUUM INTO
    // still produces a transactionally-consistent snapshot.
  }

  // Escape single quotes for the raw SQL literal; VACUUM INTO fails if the
  // target file already exists, which the uniqueness loop above prevents.
  const sqlPath = filepath.split(path.sep).join("/").replace(/'/g, "''");
  await prisma.$executeRawUnsafe(`VACUUM INTO '${sqlPath}'`);

  // Every snapshot — auto or a burst of manual downloads — prunes to the same
  // cap, so the backups folder can't grow without bound between Reports opens.
  for (const old of listBackups().slice(BACKUP_KEEP)) {
    try {
      fs.unlinkSync(path.join(BACKUPS_DIR, old.filename));
    } catch {
      // An undeletable old backup is harmless — keep going.
    }
  }

  const sizeBytes = fs.statSync(filepath).size;
  return { filename, sizeBytes, createdAt: now.toISOString() };
}

// VACUUM INTO refuses an existing target, and two callers picking the same
// name between the existsSync check and the write used to 500 the loser.
// Serializing every snapshot through one promise chain makes the check honest.
let lastBackupRun: Promise<unknown> = Promise.resolve();

export function createBackupFile(): Promise<BackupInfo> {
  const run = lastBackupRun.then(doCreateBackupFile, doCreateBackupFile);
  lastBackupRun = run;
  return run;
}

export function listBackups(): BackupInfo[] {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  return fs
    .readdirSync(BACKUPS_DIR)
    .filter((file) => file.endsWith(".db"))
    .map((file) => {
      const full = path.join(BACKUPS_DIR, file);
      const stats = fs.statSync(full);
      return { filename: file, sizeBytes: stats.size, createdAt: stats.mtime.toISOString() };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/** Take an automatic snapshot at most once every 20 hours; snapshots prune
 *  themselves to the newest 30 (createBackupFile owns the sweep). */
const AUTO_BACKUP_MIN_INTERVAL_MS = 20 * 60 * 60 * 1000;

/**
 * Runs when the Reports page is opened (the shop's nightly closing stop): if
 * the newest backup is stale, quietly snapshot the database. Best-effort — a
 * failure never blocks the page, the manual button still works.
 *
 * Two requests can render Reports at once (a refresh and a prefetch), and each
 * would see the same stale backup and both start a VACUUM. The in-flight
 * promise makes the second one wait for the first instead of writing a
 * duplicate snapshot.
 */
let inFlightBackup: Promise<BackupInfo | null> | null = null;

export async function autoBackupIfNeeded(): Promise<BackupInfo | null> {
  if (inFlightBackup) return inFlightBackup;
  inFlightBackup = runAutoBackup().finally(() => {
    inFlightBackup = null;
  });
  return inFlightBackup;
}

async function runAutoBackup(): Promise<BackupInfo | null> {
  try {
    const newest = listBackups()[0];
    const fresh = newest && Date.now() - new Date(newest.createdAt).getTime() < AUTO_BACKUP_MIN_INTERVAL_MS;
    if (fresh) return null;
    return await createBackupFile();
  } catch {
    return null;
  }
}
