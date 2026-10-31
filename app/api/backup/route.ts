import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { BACKUPS_DIR, createBackupFile } from "@/lib/backup";
import { create321BackupArchive } from "@/lib/backup-321";
import { errorMessage } from "@/lib/utils";
import { getPinStatus } from "@/lib/pin";

export const dynamic = "force-dynamic";

/**
 * GET /api/backup
 * Query parameters:
 *   ?full=true -> Produces a complete 3-2-1 archive (SQLite + Bill Photos + Product Images + Manifest)
 *   (default)  -> Produces a timestamped copy of the SQLite database in backups/
 *
 * Streams the file to the browser as a download. Works fully offline.
 * Behind the owner PIN lock.
 */
export async function GET(req: Request) {
  try {
    const { pinSet, unlocked } = await getPinStatus();
    if (pinSet && !unlocked) {
      return NextResponse.json({ error: "The books are locked — unlock Reports with the owner PIN first." }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    if (searchParams.get("full") === "true") {
      const fullArchive = await create321BackupArchive();
      const buffer = fs.readFileSync(fullArchive.filePath);
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": `attachment; filename="${fullArchive.fileName}"`,
          "Content-Length": String(fullArchive.sizeBytes),
          "Cache-Control": "no-store",
        },
      });
    }

    const backup = await createBackupFile();
    const buffer = fs.readFileSync(path.join(BACKUPS_DIR, backup.filename));
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${backup.filename}"`,
        "Content-Length": String(backup.sizeBytes),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: `Backup failed: ${errorMessage(error)}` }, { status: 500 });
  }
}
