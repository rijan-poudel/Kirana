"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DatabaseBackup, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { saveBackup } from "@/actions/shop-actions";
import { formatBytes, formatDateTime } from "@/lib/format";
import { errorMessage } from "@/lib/utils";
import type { BackupInfo } from "@/lib/types";

export default function BackupPanel({ backups }: { backups: BackupInfo[] }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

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
              </tr>
            </thead>
            <tbody>
              {backups.map((b) => (
                <tr key={b.filename} className="border-b border-border/40 last:border-0">
                  <td className="py-2 font-mono text-xs whitespace-nowrap">{b.filename}</td>
                  <td className="py-2 text-muted-foreground whitespace-nowrap">{formatDateTime(b.createdAt)}</td>
                  <td className="py-2 text-right text-muted-foreground whitespace-nowrap">{formatBytes(b.sizeBytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
