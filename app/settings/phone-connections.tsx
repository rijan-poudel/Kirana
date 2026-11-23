"use client";

import { NativeSelect } from "@/components/ui/native-select";

import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language";

type Connection = { address: string; billingUrl: string; scannerUrl: string; billingQr: string; scannerQr: string };

export function PhoneConnections({ choices, hasLanAddress }: { choices: Connection[]; hasLanAddress: boolean }) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState(choices[0].address);
  const connection = choices.find((choice) => choice.address === selected) ?? choices[0];
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); toast.success(t("Link copied", "लिङ्क कपी भयो")); }
    catch { toast.error(t("Select the address and copy it manually.", "ठेगाना छानेर आफैँ कपी गर्नुहोस्।")); }
  }
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-bold">{t("Open on phone", "फोनमा खोल्नुहोस्")}</h2>
        <p className="mt-1 text-sm text-ink-muted">{t("Keep the shop computer on and connect both devices to the same Wi-Fi. Scan a QR or copy the address below.", "पसलको कम्प्युटर चलाइराख्नुहोस् र दुवै उपकरण एउटै Wi-Fi मा जोड्नुहोस्। तलको QR स्क्यान गर्नुहोस् वा ठेगाना कपी गर्नुहोस्।")}</p>
      </div>
      {!hasLanAddress && <p role="status" className="rounded-xl bg-status-warning-bg p-3 text-sm text-status-warning-text">{t("No local network address was found. Connect the shop computer to Wi-Fi or Ethernet first.", "स्थानीय नेटवर्क ठेगाना भेटिएन। पहिले कम्प्युटर Wi-Fi वा नेटवर्क तारमा जोड्नुहोस्।")}</p>}
      {choices.length > 1 && <label className="grid max-w-sm gap-1.5 text-sm font-medium">
        {t("Shop computer address", "पसलको कम्प्युटरको ठेगाना")}
        <NativeSelect value={connection.address} onChange={(event) => setSelected(event.target.value)} className="min-h-11 rounded-xl border border-control-border bg-surface px-3 text-ink">
          {choices.map((choice) => <option key={choice.address} value={choice.address}>{choice.address}</option>)}
        </NativeSelect>
        <span className="text-xs text-ink-muted">{t("If one address doesn’t connect, try another.", "एउटा ठेगानाले नजोडिए अर्को रोज्नुहोस्।")}</span>
      </label>}
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        {[
          { title: t("Billing", "बिलिङ"), url: connection.billingUrl, qr: connection.billingQr, label: t("Billing address", "बिलिङ ठेगाना"), button: t("Copy billing link", "बिलिङ लिङ्क कपी"), hint: t("Search products, make bills, and check stock.", "सामान खोज्नुहोस्, बिल बनाउनुहोस् र स्टक हेर्नुहोस्।") },
          { title: t("Camera scanner", "क्यामेरा स्क्यानर"), url: connection.scannerUrl, qr: connection.scannerQr, label: t("Scanner address", "स्क्यानर ठेगाना"), button: t("Copy scanner link", "स्क्यानर लिङ्क कपी"), hint: t("Requires the secure phone connection on the computer.", "कम्प्युटरमा सुरक्षित फोन जडान चलिरहेको हुनुपर्छ।") },
        ].map((item) => <div key={item.label} className="flex min-w-0 flex-col items-center gap-3 rounded-xl border border-border p-3 text-center">
          <h3 className="font-semibold">{item.title}</h3>
          <img src={item.qr} alt={`${item.title} QR code`} width={132} height={132} className="rounded-lg border border-border bg-paper p-1" />
          <Input aria-label={item.label} value={item.url} readOnly className="text-center font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
          <Button variant="outline" size="sm" onClick={() => void copy(item.url)}><Copy />{item.button}</Button>
          <p className="text-xs text-ink-muted">{item.hint}</p>
        </div>)}
      </div>
      <details className="rounded-xl bg-surface-muted/50 p-3 text-sm">
        <summary className="cursor-pointer font-semibold">{t("Set up camera scanning", "क्यामेरा स्क्यानिङ सेटअप")}</summary>
        <p className="mt-2 text-ink-muted">{t("For a web installation, run this on the shop computer, then open the secure address on the phone:", "वेब संस्करणमा कम्प्युटरमा यो चलाएर फोनमा सुरक्षित ठेगाना खोल्नुहोस्:")}</p>
        <code className="mt-2 block rounded-lg bg-surface p-2 font-mono text-xs">npm run phone</code>
      </details>
    </section>
  );
}
