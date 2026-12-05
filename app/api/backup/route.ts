import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import path from "path";
import { NextResponse } from "next/server";
import { BACKUPS_DIR, createBackupFile } from "@/lib/backup";
import { create321BackupArchive } from "@/lib/backup-321";
import { errorMessage } from "@/lib/utils";
import { getPinStatus } from "@/lib/pin";

export const dynamic = "force-dynamic";

async function downloadBackup(filePath: string, filename: string, sizeBytes: number) {
  const file = await open(filePath, "r");
  const stream = file.createReadStream();
  return new NextResponse(Readable.toWeb(stream, {
    strategy: { highWaterMark: stream.readableHighWaterMark, size: (chunk: Buffer) => chunk.byteLength },
  }) as ReadableStream<Uint8Array>, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(sizeBytes),
      "Cache-Control": "no-store",
    },
  });
}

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
      return await downloadBackup(fullArchive.filePath, fullArchive.fileName, fullArchive.sizeBytes);
    }

    const backup = await createBackupFile();
    return await downloadBackup(path.join(BACKUPS_DIR, backup.filename), backup.filename, backup.sizeBytes);
  } catch (error) {
    return NextResponse.json({ error: `Backup failed: ${errorMessage(error)}` }, { status: 500 });
  }
}
