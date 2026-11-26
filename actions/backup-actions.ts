"use server";

import fs from "fs";
import { DatabaseSync } from "node:sqlite";
import path from "path";
import { PrismaClient } from "@prisma/client";
import prisma from "@/lib/prisma";
import { assertBooksUnlocked } from "@/lib/pin";
import { BACKUPS_DIR, listBackups } from "@/lib/backup";
import { getDatabasePath } from "@/lib/paths";
import { writeAudit } from "@/lib/audit";
import { errorMessage } from "@/lib/utils";
import type { ActionResult } from "@/lib/types";

/**
 * Restore the books from a snapshot (ROADMAP #24). The chosen file must
 * already sit in backups/ — the owner copies a pen-drive snapshot there, picks
 * it from the list, and the app does the rest:
 *
 *   1. verify — a throwaway Prisma client runs PRAGMA integrity_check on the
 *      candidate and confirms it actually is a shop database;
 *   2. safety copy — the live database (WAL folded in first) is preserved as
 *      pre-restore-<stamp>.db in the same folder, so a restore can be undone;
 *   3. swap — the candidate is copied next to the live file and atomically
 *      renamed into place, stale -wal/-shm sides removed.
 *
 * The running server keeps its old file handle until restart, so the owner is
 * told to restart the app — the standard "do this at closing time" flow. Both
 * sides of the swap write an audit row: the old books record that a restore
 * was made (that row survives in the safety copy), the restored books record
 * what they were restored from.
 */

const REQUIRED_TABLES = ["Product", "Customer", "Transaction", "AppSetting"];

export async function verifyBackup(filename: string): Promise<ActionResult<{ checkedAt: string }>> {
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  const snapshot = listBackups().find((backup) => backup.filename === filename);
  if (!snapshot || path.basename(filename) !== filename) return { ok: false, error: "That backup is no longer available." };

  try {
    const db = new DatabaseSync(path.join(BACKUPS_DIR, filename), { readOnly: true });
    try {
      const result = db.prepare("PRAGMA integrity_check").all();
      const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
      if (result.length !== 1 || result[0].integrity_check !== "ok" || REQUIRED_TABLES.some((table) => !tables.has(table))) {
        return { ok: false, error: "This snapshot did not pass the shop database check. Try another backup." };
      }
    } finally {
      db.close();
    }
    const checkedAt = new Date().toISOString();
    const value = JSON.stringify({ filename, checkedAt });
    await prisma.appSetting.upsert({ where: { key: "lastBackupCheck" }, update: { value }, create: { key: "lastBackupCheck", value } });
    return { ok: true, data: { checkedAt } };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

export async function restoreBackup(filename: string): Promise<ActionResult<{ restoredFrom: string; safetyCopy: string }>> {
  // Swapping the books is the most owner-only thing in the app.
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return guard;
  try {
    const known = listBackups().find((b) => b.filename === filename);
    if (!known) {
      throw new Error("That file is not in the backups folder — copy the snapshot there first.");
    }
    const candidatePath = path.join(BACKUPS_DIR, filename);
    if (path.basename(candidatePath) !== filename || !fs.existsSync(candidatePath)) {
      throw new Error("That backup file could not be found on disk.");
    }

    // ── 1. Verify the candidate is a healthy shop database ──
    const probe = new PrismaClient({ datasources: { db: { url: `file:${candidatePath}` } } });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    let checkResult = "";
    try {
      const check = await probe.$queryRaw<{ integrity_check: string }[]>`PRAGMA integrity_check`;
      checkResult = check[0]?.integrity_check ?? "";
      if (checkResult !== "ok") {
        throw new Error(`The snapshot failed SQLite's integrity check (${checkResult || "unknown"}) — refusing to restore a damaged file.`);
      }
      const tables = await probe.$queryRaw<{ name: string }[]>`
        SELECT name FROM sqlite_master WHERE type = 'table'`;
      const names = tables.map((t) => t.name);
      const missing = REQUIRED_TABLES.filter((t) => !names.includes(t));
      if (missing.length > 0) {
        throw new Error(`That file is not a shop backup (missing ${missing.join(", ")}) — nothing was changed.`);
      }

      // The restored books should remember where they came from — written into
      // the candidate before the swap, so the row arrives with the data.
      // Snapshots taken before the audit trail existed simply skip this.
      if (names.includes("AuditLog")) {
        await probe.auditLog.create({
          data: { action: "restore", summary: `Books restored from backup ${filename}` },
        });
      }
    } finally {
      await probe.$disconnect();
    }

    // ── 2. Safety copy of the live books (WAL folded in first) ──
    // Resolve the live file the same way the rest of the app does. A packaged
    // install keeps its books in KIRANA_DATA_DIR, not in prisma/ beside the
    // source, so the old hardcoded path either missed the real database or —
    // worse — swapped a stale file while Prisma kept serving the live one.
    const dbPath = getDatabasePath();
    if (!fs.existsSync(dbPath)) {
      throw new Error("The live database file was not found where the app expects it — restore manually instead.");
    }
    try {
      await prisma.$queryRawUnsafe(`PRAGMA wal_checkpoint(TRUNCATE)`);
    } catch {
      // Best-effort checkpoint before copying
    }
    const safetyName = `pre-restore-${stamp}.db`;
    fs.copyFileSync(dbPath, path.join(BACKUPS_DIR, safetyName));
    await writeAudit("restore", `A restore from ${filename} was made — the books as they were are saved as ${safetyName}`);

    // ── 3. Atomic swap: copy beside the live file, rename into place ──
    const tempPath = `${dbPath}.restore-${stamp}`;
    try {
      fs.copyFileSync(candidatePath, tempPath);
      fs.rmSync(`${dbPath}-wal`, { force: true });
      fs.rmSync(`${dbPath}-shm`, { force: true });
      fs.renameSync(tempPath, dbPath);
    } catch (swapError) {
      fs.rmSync(tempPath, { force: true });
      throw swapError;
    }

    return {
      ok: true,
      data: { restoredFrom: filename, safetyCopy: safetyName },
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
