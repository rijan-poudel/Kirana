"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, LockKeyhole, ShieldCheck, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { unlockOwnerPin } from "@/actions/security-actions";

/**
 * The wall the owner sees on the books while the PIN lock is on — Reports
 * shows no numbers, exports are refused, and the counter keeps working.
 */
export default function PinLockScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const result = await unlockOwnerPin(pin.trim());
      if (!result.ok) {
        toast.error(result.error);
        setPin("");
        return;
      }
      toast.success(t("The books are open.", "खाता खुल्यो।"));
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-8 text-center shadow-md">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-warning/20 text-warning-foreground">
          <LockKeyhole size={28} />
        </span>
        <h1 className="mt-4 text-xl font-bold text-ink">
          {t("The books are locked", "खाता तालिएको छ")}
        </h1>
        <p className="mt-2 text-sm text-ink-muted leading-relaxed">
          {t(
            "Reports, CSV exports and database backups open with the owner's PIN. Billing from the Counter keeps working for everyone.",
            "रिपोर्ट, CSV र ब्याकअप मालिकको PIN ले खुल्छ। काउन्टरको बिक्री सबैका लागि खुला रहन्छ।"
          )}
        </p>
        <form onSubmit={submit} className="mt-6 flex flex-col items-center gap-3">
          <Input
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, "").slice(0, 8))}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            placeholder={t("Owner PIN", "मालिकको PIN")}
            aria-label="Owner PIN"
            className="h-12 max-w-[200px] rounded-xl text-center text-lg font-bold tracking-[0.4em]"
            autoFocus
          />
          <Button
            type="submit"
            className="pill-primary w-48 shadow-sm"
            disabled={busy || pin.length < 4}
          >
            {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck size={16} />}
            {t("Unlock Books", "खोल्नुहोस्")}
          </Button>
        </form>
        <div className="mt-6 border-t border-border/60 pt-4">
          <Button
            variant="ghost"
            size="sm"
            className="pill-secondary text-xs text-ink-muted"
            nativeButton={false}
            render={<Link href="/" />}
          >
            <Store size={14} /> {t("Return to Counter", "काउन्टरमा फर्कनुहोस्")}
          </Button>
        </div>
      </div>
    </div>
  );
}
