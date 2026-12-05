"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { DatabaseBackup, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { saveBackup } from "@/actions/shop-actions";
import { verifyBackup } from "@/actions/backup-actions";
import { formatBytes, formatDateTime } from "@/lib/format";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import type { KiranaDesktopAPI } from "@/electron/preload";
import type { BackupInfo } from "@/lib/types";

export default function BackupPanel({ backups, lastCheck }: { backups: BackupInfo[]; lastCheck?: string }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [operation, setOperation] = useState<"save" | "export" | { filename: string } | null>(null);
  const busyRef = useRef(false);
  const busy = operation !== null;
  const saving = operation === "save";
  const exporting = operation === "export";
  const [isDesktop, setIsDesktop] = useState(false);

  function desktopApi() {
    return (window as Window & { kiranaDesktop?: KiranaDesktopAPI }).kiranaDesktop;
  }

  useEffect(() => { setIsDesktop(Boolean(desktopApi()?.isDesktop)); }, []);

  function begin(next: NonNullable<typeof operation>) {
    if (busyRef.current) return false;
    busyRef.current = true;
    setOperation(next);
    return true;
  }
  function finish() {
    busyRef.current = false;
    setOperation(null);
  }

  async function onExportUsb() {
    const api = desktopApi();
    if (!api || !begin("export")) return;
    try {
      const response = await api.exportBackupToUSB();
      if (response.ok) {
        toast.success(t(`Full backup exported to: ${response.fileName}`, `पूर्ण ब्याकअप सुरक्षित गरियो: ${response.fileName}`));
        router.refresh();
      } else if (response.error && response.error !== "Export cancelled by user") {
        toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally { finish(); }
  }

  async function onSave() {
    if (!begin("save")) return;
    try {
      const response = await saveBackup();
      if (response.ok) {
        toast.success(t(`Backup saved: ${response.data.filename} (${formatBytes(response.data.sizeBytes)})`, `ब्याकअप सुरक्षित भयो: ${response.data.filename} (${formatBytes(response.data.sizeBytes)})`));
        router.refresh();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally { finish(); }
  }

  const [verification, setVerification] = useState(() => {
    try {
      const data = JSON.parse(lastCheck || "null");
      return typeof data?.filename === "string" && typeof data.checkedAt === "string"
        ? { filename: data.filename as string, checkedAt: data.checkedAt as string }
        : null;
    } catch { return null; }
  });

  async function onVerify(filename: string) {
    if (!begin({ filename })) return;
    try {
      const result = await verifyBackup(filename);
      if (result.ok) setVerification({ filename, checkedAt: result.data.checkedAt });
      else toast.error(result.error);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally { finish(); }
  }

  return (
    <div className="mt-4" aria-busy={busy}>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onSave} disabled={busy}>
          {saving ? <Loader2 className="animate-spin" /> : <DatabaseBackup />}
          {saving ? t("Saving…", "सुरक्षित हुँदै…") : t("Save backup", "ब्याकअप सुरक्षित गर्नुहोस्")}
        </Button>
        <Button variant="outline" nativeButton={false} disabled={busy} render={<a href="/api/backup" download />}>
          <Download /> {t("Download database", "डाटाबेस डाउनलोड")}
        </Button>
        <Button variant="outline" nativeButton={false} disabled={busy} render={<a href="/api/backup?full=true" download />}>
          <Download /> {t("Download full backup", "पूर्ण ब्याकअप डाउनलोड")}
        </Button>
        {isDesktop && (
          <Button variant="secondary" onClick={onExportUsb} disabled={busy}>
            {exporting ? <Loader2 className="animate-spin" /> : <DatabaseBackup />} {exporting ? t("Exporting…", "पठाउँदै…") : t("Export to USB Drive", "USB मा ब्याकअप पठाउनुहोस्")}
          </Button>
        )}
      </div>

      <p className="mt-3 text-sm text-ink-muted">
        {t("Database downloads contain the shop records. Full backups also include bill photos and product images.", "डाटाबेस डाउनलोडमा पसलका रेकर्ड हुन्छन्। पूर्ण ब्याकअपमा बिलका फोटो र सामानका चित्र पनि हुन्छन्।")}
      </p>
      {backups[0] ? <p className="mt-2 text-sm font-medium text-ink" role="status">
        {t("Latest saved snapshot", "पछिल्लो सुरक्षित ब्याकअप")}: {formatDateTime(backups[0].createdAt)}
      </p> : <p className="mt-3 rounded-xl border border-dashed border-border p-4 text-sm text-ink-muted">
        {t("No saved snapshots yet. Save a backup to keep a recovery copy of the shop’s records.", "सुरक्षित ब्याकअप छैन। पसलका रेकर्डको प्रति राख्न ब्याकअप सुरक्षित गर्नुहोस्।")}
      </p>}

      {verification && <p role="status" className="mt-2 text-sm text-ink-muted">
        {t("Last database check passed", "पछिल्लो डाटाबेस जाँच सफल भयो")} · {formatDateTime(verification.checkedAt)}
        <span className="block break-all text-xs">{verification.filename}</span>
      </p>}
      {backups.length > 0 && (
        <div className="mt-4 min-w-0">
          <ul aria-label={t("Saved backups", "सुरक्षित ब्याकअपहरू")} className="divide-y divide-border rounded-xl border border-border">
            {backups.map((backup) => {
              const checking = typeof operation === "object" && operation?.filename === backup.filename;
              return (
                <li key={backup.filename} className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="font-mono text-xs [overflow-wrap:anywhere]">{backup.filename}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(backup.createdAt)} · {formatBytes(backup.sizeBytes)}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => void onVerify(backup.filename)}>
                    {checking && <Loader2 className="animate-spin" />}
                    {checking ? t("Checking…", "जाँच हुँदैछ…") : t("Check backup", "ब्याकअप जाँच गर्नुहोस्")}
                  </Button>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            {t(
              "Recover backups in a separate data directory and reconcile the latest bill and print numbers before reopening the counter.",
              "ब्याकअप छुट्टै फोल्डरमा खोल्नुहोस्। काउन्टर खोल्नुअघि अन्तिम बिल नम्बर र प्रिन्ट अभिलेख मिलाउनुहोस्।"
            )}
          </p>
        </div>
      )}
    </div>
  );
}
