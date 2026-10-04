"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { savePaymentQrUrl, saveReceiptWidthMm } from "@/actions/payment-qr-actions";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";

/**
 * Owner setting for the payment QR printed on receipts: paste the Fonepay /
 * Khalti / eSewa static-QR link once and every receipt carries it, so
 * customers can scan-to-pay at the till.
 */
export default function PaymentQrCard({ currentUrl, widthMm = 76 }: { currentUrl: string | null; widthMm?: number }) {
  const router = useRouter();
  const { t } = useLanguage();
  const [value, setValue] = useState(currentUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [width, setWidth] = useState(widthMm);

  async function saveWidth(next: number) {
    setWidth(next);
    try {
      const response = await saveReceiptWidthMm(next);
      if (response.ok) {
        toast.success(t("Receipt width saved — the next printout uses it.", "रसिदको चौडाइ सुरक्षित — अर्को छापामा लागू हुन्छ."));
        router.refresh();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const response = await savePaymentQrUrl(value);
      if (response.ok) {
        toast.success(
          value.trim()
            ? t("Payment QR saved — receipts print it from now on.", "भुक्तानी QR सुरक्षित — अबका रसिदमा छापिनेछ.")
            : t("Payment QR removed from receipts.", "रसिदबाट भुक्तानी QR हटाइयो."),
        );
        router.refresh();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
        <QrCode size={18} /> {t("Payment QR on receipts", "रसिदमा भुक्तानी QR")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t(
          "Paste the shop's Fonepay / Khalti / eSewa QR link and every receipt prints the code, so customers can scan-to-pay at the till. Leave empty to print receipts without it.",
          "पसलको Fonepay/Khalti/eSewa QR लिंक टाँस्नुहोस् — हरेक रसिदमा कोड छापिन्छ, ग्राहकले स्क्यान गरी तिर्न मिल्छ। खाली छोडे रसिदमा छापिँदैन।",
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="https://fonepay.com/..."
          className="min-w-[240px] flex-1 font-mono text-xs"
          aria-label={t("Payment QR link", "भुक्तानी QR लिंक")}
        />
        <Button onClick={save} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : null} {t("Save", "सुरक्षित")}
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
          {t("Receipt paper width", "रसिद कागजको चौडाइ")}
        </span>
        <div className="flex gap-1.5">
          {[58, 76, 80].map((mm) => (
            <Button
              key={mm}
              size="sm"
              variant={width === mm ? "default" : "outline"}
              onClick={() => saveWidth(mm)}
              aria-pressed={width === mm}
            >
              {mm} mm
            </Button>
          ))}
        </div>
      </div>
    </section>
  );
}
