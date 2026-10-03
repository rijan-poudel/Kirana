"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DatabaseBackup, Download, Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { saveBackup } from "@/actions/shop-actions";
import { restoreBackup } from "@/actions/backup-actions";
import { formatBytes, formatDateTime } from "@/lib/format";
import { errorMessage } from "@/lib/utils";
import type { BackupInfo } from "@/lib/types";

export default function BackupPanel({ backups }: { backups: BackupInfo[] }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  // Two-step restore: pick a snapshot, then confirm it on the row itself —
  // one mis-tap must never be able to replace the books.
  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | null>(null);
  const [restoring, setRestoring] = useState(false);

  async function onSave() {
    setSaving(true);
    let response: Awaited<ReturnType<typeof saveBackup>>;
    try {
      response = await saveBackup();
    } catch (error) {
      toast.error(errorMessage(error));
      setSaving(false);
      return;
    }
    setSaving(false);
    if (response.ok) {
      toast.success(`Backup saved: ${response.data.filename} (${formatBytes(response.data.sizeBytes)})`);
      router.refresh();
    } else {
      toast.error(response.error);
    }
  }

  async function onRestore() {
    if (!restoreTarget || restoring) return;
    setRestoring(true);
    try {
      const response = await restoreBackup(restoreTarget.filename);
      if (response.ok) {
        toast.success(
          `Books restored from ${response.data.restoredFrom}. The books as they were are saved as ${response.data.safetyCopy}. Restart the app to load them.`,
          { duration: 12000 },
        );
        setRestoreTarget(null);
        router.refresh();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        <Button onClick={onSave} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : <DatabaseBackup />}
          {saving ? "Saving…" : "Save backup to backups/ folder"}
        </Button>
        <Button variant="outline" nativeButton={false} render={<a href="/api/backup" />}>
          <Download /> Download database backup
        </Button>
      </div>

      {backups.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs tracking-wide text-muted-foreground uppercase">
                <th className="py-2 font-semibold">File</th>
                <th className="py-2 font-semibold">Created</th>
                <th className="py-2 text-right font-semibold">Size</th>
                <th className="py-2 text-right font-semibold">
                  <span className="sr-only">Restore</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {backups.map((b) => {
                const confirming = restoreTarget?.filename === b.filename;
                return (
                  <tr key={b.filename} className="border-b border-border/40 last:border-0">
                    <td className="py-2 font-mono text-xs whitespace-nowrap">{b.filename}</td>
                    <td className="py-2 text-muted-foreground whitespace-nowrap">{formatDateTime(b.createdAt)}</td>
                    <td className="py-2 text-right text-muted-foreground whitespace-nowrap">{formatBytes(b.sizeBytes)}</td>
                    <td className="py-2 pl-3 text-right whitespace-nowrap">
                      {confirming ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="text-xs font-semibold text-amber-700">
                            Replace everything with this snapshot?
                          </span>
                          <Button variant="destructive" size="sm" onClick={onRestore} disabled={restoring}>
                            {restoring ? <Loader2 className="animate-spin" /> : <TriangleAlert />}
                            {restoring ? "Restoring…" : "Restore"}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setRestoreTarget(null)} disabled={restoring}>
                            Keep current
                          </Button>
                        </span>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => setRestoreTarget(b)}>
                          <RotateCcw /> Restore
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted-foreground">
            Restoring replaces the whole books with the snapshot (a safety copy of what is live now is kept as
            pre-restore-…). Do it at closing time, then restart the app so it opens the restored file. To bring a copy
            from a pen drive, drop the .db file into the backups/ folder first.
          </p>
        </div>
      )}
    </div>
  );
}
