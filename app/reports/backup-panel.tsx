"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DatabaseBackup, Download, Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { saveBackup } from "@/actions/shop-actions";
import { restoreBackup } from "@/actions/backup-actions";
import { formatBytes, formatDateTime } from "@/lib/format";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import type { BackupInfo } from "@/lib/types";

export default function BackupPanel({ backups }: { backups: BackupInfo[] }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  // Two-step restore: pick a snapshot, then confirm it on the row itself —
  // one mis-tap must never be able to replace the books.
  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | null>(null);
  const [restoring, setRestoring] = useState(false);

  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && (window as any).kiranaDesktop?.isDesktop) {
      setIsDesktop(true);
    }
  }, []);

  async function onExportUsb() {
    try {
      const res = await (window as any).kiranaDesktop.exportBackupToUSB();
      if (res.ok) {
        toast.success(t(`Full 3-2-1 backup exported to: ${res.fileName}`, `पूर्ण ३-२-१ ब्याकअप सुरक्षित गरियो: ${res.fileName}`));
      } else if (res.error && res.error !== "Export cancelled by user") {
        toast.error(res.error);
      }
    } catch (err: any) {
      toast.error(errorMessage(err));
    }
  }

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
          {saving ? t("Saving…", "सुरक्षित हुँदै…") : t("Save backup", "ब्याकअप सुरक्षित गर्नुहोस्")}
        </Button>
        <Button variant="outline" nativeButton={false} render={<a href="/api/backup" />}>
          <Download /> {t("Download database", "डाटाबेस डाउनलोड")}
        </Button>
        <Button variant="outline" nativeButton={false} render={<a href="/api/backup?full=true" />}>
          <Download /> {t("Download full backup", "पूर्ण ब्याकअप डाउनलोड")}
        </Button>
        {isDesktop && (
          <Button variant="secondary" onClick={onExportUsb}>
            <DatabaseBackup /> {t("Export to USB Drive", "USB मा ब्याकअप पठाउनुहोस्")}
          </Button>
        )}
      </div>

      {backups.length > 0 && (
        <div className="mt-4 min-w-0">
          <ul aria-label={t("Saved backups", "सुरक्षित ब्याकअपहरू")} className="divide-y divide-border rounded-xl border border-border">
            {backups.map((backup) => {
              const confirming = restoreTarget?.filename === backup.filename;
              return (
                <li key={backup.filename} className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="font-mono text-xs [overflow-wrap:anywhere]">{backup.filename}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(backup.createdAt)} · {formatBytes(backup.sizeBytes)}
                    </p>
                  </div>
                  {confirming ? (
                    <div className="w-full space-y-2 rounded-lg bg-status-warning-bg p-2 text-status-warning-text">
                      <p className="text-xs font-semibold">{t("Replace the current records with this backup?", "अहिलेको रेकर्ड यो ब्याकअपले फेर्ने?")}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="destructive" size="sm" onClick={onRestore} disabled={restoring}>
                          {restoring ? <Loader2 className="animate-spin" /> : <TriangleAlert />}
                          {restoring ? t("Restoring…", "फेर्दै…") : t("Restore backup", "ब्याकअप पुनर्स्थापना गर्नुहोस्")}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setRestoreTarget(null)} disabled={restoring}>
                          {t("Cancel", "रद्द गर्नुहोस्")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setRestoreTarget(backup)}>
                      <RotateCcw /> {t("Restore", "फेर्नुहोस्")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            {t(
              "Restoring replaces the shop’s records and saves a copy of the current records first. Restart the app after restoring.",
              "पुनर्स्थापना गर्दा अहिलेको रेकर्डको प्रति राखेर पसलको रेकर्ड फेरिन्छ। त्यसपछि एप फेरि खोल्नुहोस्।"
            )}
          </p>
        </div>
      )}
    </div>
  );
}
