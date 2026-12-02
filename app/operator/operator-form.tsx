"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { manageOperator, operatorLogin, operatorLogout } from "@/actions/operator-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language";

export function OperatorForm({ manage = false, current }: { manage?: boolean; current?: string | null }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "reset" | "disable">("create");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return <form className="surface-card grid max-w-md gap-3 p-5" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const name = String(fields.get("name") || "");
      const pin = String(fields.get("pin") || "");
      const result = manage ? await manageOperator(name, pin, mode)
        : current ? await operatorLogout() : await operatorLogin(name, pin);
      if (!result.ok) { setMessage(result.error); return; }
      form.reset();
      if (manage) setMessage(t("Operator account saved.", "कर्मचारीको खाता सुरक्षित भयो।"));
      else if (!current) router.push("/");
      router.refresh();
    } catch { setMessage(t("Could not reach the shop computer.", "पसलको कम्प्युटरसँग सम्पर्क भएन।")); }
    finally { setBusy(false); }
  }}>
    {manage && <label>{t("Account action", "खाता व्यवस्थापन")}
      <select className="block w-full border p-2" value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
        <option value="create">{t("Add operator", "कर्मचारी थप्नुहोस्")}</option>
        <option value="reset">{t("Reset PIN and enable", "पिन फेरेर सक्रिय गर्नुहोस्")}</option>
        <option value="disable">{t("Disable operator", "कर्मचारीको पहुँच बन्द गर्नुहोस्")}</option>
      </select></label>}
    {current && !manage ? <p>{t("Signed in as", "लगइन भएको नाम")} <strong>{current}</strong></p> : <>
      <label>{t("Operator name", "कर्मचारीको नाम")}<Input name="name" maxLength={60} required autoComplete="username" /></label>
      {(!manage || mode !== "disable") && <label>{t("Personal PIN (6–8 digits)", "व्यक्तिगत पिन (६–८ अंक)")}
        <Input name="pin" type="password" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8}
          required autoComplete={manage ? "new-password" : "current-password"} /></label>}
    </>}
    <Button type="submit" disabled={busy}>{manage ? t("Save account", "खाता सुरक्षित गर्नुहोस्") : current ? t("Sign out", "लगआउट") : t("Sign in", "लगइन")}</Button>
    {message && <p role="status">{message}</p>}
  </form>;
}
