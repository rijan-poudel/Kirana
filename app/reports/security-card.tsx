"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LockKeyhole, LockOpen, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { clearOwnerPin, lockOwnerPin, setOwnerPin } from "@/actions/security-actions";

/**
 * Owner-PIN management, shown in the Reports backup area — the owner's own
 * corner of the app. Set a PIN to lock the books against helpers; change or
 * remove it any time (this screen only exists while unlocked or unset).
 */
export default function SecurityCard({ pinSet }: { pinSet: boolean }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "set">("idle");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() {
    setMode("idle");
    setPin("");
    setConfirm("");
    setBusy(false);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    await run(async () => {
      const result = await setOwnerPin(pin.trim(), confirm.trim());
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t("PIN saved — the books are locked to the owner now.", "पिन सुरक्षित भयो — अब हिसाब मालिकमा सीमित छ।"));
      reset();
      router.refresh();
    });
  }

  async function lockNow() {
    await run(async () => {
      const result = await lockOwnerPin();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t("Locked — the books close until the PIN is typed again.", "लक भयो — पिन फेरि नहालिएसम्म हिसाब बन्द रहनेछ।"));
      router.refresh();
    });
  }

  async function remove() {
    await run(async () => {
      const result = await clearOwnerPin();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t("PIN removed — the books are open to everyone again.", "पिन हटाइयो — हिसाब फेरि सबैका लागि खुला छ।"));
      router.refresh();
    });
  }

  /** Every action gets the busy flag, a word on failure, and its spinner back —
   *  one rejected call used to wedge the card's buttons until a reload. */
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface-card mt-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
          <LockKeyhole size={18} /> {t("Owner PIN", "मालिकको PIN")}
        </h2>
        {pinSet && (
          <Button variant="outline" size="sm" onClick={() => run(lockNow)} disabled={busy}>
            <LockOpen size={14} /> {t("Lock now", "अहिले ताल्नुहोस्")}
          </Button>
        )}
      </div>

      {mode === "idle" ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            {pinSet
              ? "Unlocked. The books stay open for an hour, then ask for the PIN again. Change the PIN or remove it below."
              : "Set a 4–8 digit PIN so helpers can bill from the Counter, but Reports, CSV exports and database backups ask for the owner first. Leave it unset and the app stays open to everyone."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setPin("");
                setConfirm("");
                setMode("set");
              }}
              disabled={busy}
            >
              <ShieldCheck size={16} /> {pinSet ? t("Change PIN", "PIN बदल्नुहोस्") : t("Set owner PIN", "मालिकको PIN राख्नुहोस्")}
            </Button>
            {pinSet && (
              <Button variant="destructive" onClick={remove} disabled={busy}>
                {t("Remove PIN", "PIN हटाउनुहोस्")}
              </Button>
            )}
          </div>
          {pinSet && (
            <p className="mt-2 text-xs text-muted-foreground">
              Forgot the PIN? Stop the app, run{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">npm run pin:reset</code> on the shop
              PC, then start it again. Nothing else can open a forgotten PIN — the lock is offline by design.
            </p>
          )}
        </>
      ) : (
        <form onSubmit={save} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
            {t("New PIN (4–8 digits)", "नयाँ PIN (४–८ अंक)")}
            <Input
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, "").slice(0, 8))}
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              className="h-10 w-40 font-bold tracking-[0.3em]"
              autoFocus
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
            {t("Repeat it", "फेरि टाइप गर्नुहोस्")}
            <Input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value.replace(/[^0-9]/g, "").slice(0, 8))}
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              className="h-10 w-40 font-bold tracking-[0.3em]"
            />
          </label>
          <Button type="submit" disabled={busy || pin.length < 4 || confirm.length < 4}>
            {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
            {t("Save PIN", "PIN सुरक्षित")}
          </Button>
          <Button type="button" variant="ghost" onClick={reset} disabled={busy}>
            {t("Cancel", "रद्द")}
          </Button>
        </form>
      )}
    </section>
  );
}
