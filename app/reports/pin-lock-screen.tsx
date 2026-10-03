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
      toast.success("The books are open.");
      router.refresh();
    } catch (error) {
      // A dropped call must not leave the wall un-unlockable until a reload.
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <LockKeyhole size={26} />
        </span>
        <h1 className="mt-4 font-heading text-xl font-bold text-foreground">{t("The books are locked", "खाता तालिएको छ")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Reports, CSV exports and database backups open with the owner's PIN. Billing from the Counter keeps working for everyone.", "रिपोर्ट, CSV र ब्याकअप मालिकको PIN ले खुल्छ। काउन्टरको बिक्री सबैका लागि खुला रहन्छ.")}
        </p>
        <form onSubmit={submit} className="mt-5 flex flex-col items-center gap-3">
          <Input
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, "").slice(0, 8))}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            placeholder={t("Owner PIN", "मालिकको PIN")}
            aria-label="Owner PIN"
            className="h-12 max-w-[200px] text-center text-lg font-bold tracking-[0.4em]"
            autoFocus
          />
          <Button type="submit" className="w-40" disabled={busy || pin.length < 4}>
            {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
            {t("Unlock", "खोल्नुहोस्")}
          </Button>
        </form>
        <Button
          variant="ghost"
          size="sm"
          className="mt-6 text-muted-foreground"
          nativeButton={false}
          render={<Link href="/" />}
        >
          <Store /> {t("Go to Counter", "काउन्टरमा जानुहोस्")}
        </Button>
      </div>
    </div>
  );
}
