"use server";

import { DatabaseSync } from "node:sqlite";
import path from "path";
import prisma from "@/lib/prisma";
import { assertBooksUnlocked } from "@/lib/pin";
import { BACKUPS_DIR, listBackups } from "@/lib/backup";
import { errorMessage } from "@/lib/utils";
import type { ActionResult } from "@/lib/types";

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
