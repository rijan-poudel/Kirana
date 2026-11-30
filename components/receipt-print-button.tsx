"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { prepareReceiptPrint } from "@/actions/receipt-actions";
import Receipt from "@/app/receipt";
import ReceiptPrintPortal from "@/app/receipt-print";
import type { ReceiptData } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/language";

export function ReceiptPrintButton({ id, widthMm, paymentQrDataUrl, tenderedAmount, changeAmount }: {
  id: string; widthMm?: number; paymentQrDataUrl?: string | null; tenderedAmount?: number; changeAmount?: number;
}) {
  const router = useRouter();
  const { t } = useLanguage();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<{ receipt: ReceiptData; label: string } | null>(null);

  async function print() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await prepareReceiptPrint(id);
      if (!result.ok) { toast.error(result.error); return; }
      flushSync(() => setJob(result.data));
      window.print();
      router.refresh();
    } catch {
      toast.error(t("Could not open the print dialog.", "प्रिन्ट खोल्न सकिएन।"));
    } finally {
      setJob(null);
      setBusy(false);
      pending.current = false;
    }
  }

  return <>
    <Button variant="outline" disabled={busy} onClick={print}><Printer />{t("Print Receipt", "रसिद छाप्नुहोस्")}</Button>
    {job && <ReceiptPrintPortal widthMm={widthMm}>
      <p className="text-center text-xs font-bold">{job.label}</p>
      <Receipt data={job.receipt} tenderedAmount={tenderedAmount} changeAmount={changeAmount} paymentQrDataUrl={paymentQrDataUrl} />
    </ReceiptPrintPortal>}
  </>;
}
