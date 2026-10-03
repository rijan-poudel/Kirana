/**
 * Standalone database snapshot for the systemd timer — works even when the
 * app is not running (the timer fires at 21:30 whether or not Reports was
 * opened today). Same VACUUM INTO + keep-newest-30 sweep as the in-app backup.
 *
 *   node --import ./scripts/register-alias.mjs scripts/backup-cli.mjs
 */
import { createBackupFile, listBackups, BACKUPS_DIR } from "../lib/backup.ts";
import prisma from "@/lib/prisma";

const backup = await createBackupFile();
const kept = listBackups().length;
console.log(
  `[milan-grocery] snapshot ${backup.filename} (${(backup.sizeBytes / 1024).toFixed(0)} KB) — ${kept} kept in ${BACKUPS_DIR}`,
);
await prisma.$disconnect();
