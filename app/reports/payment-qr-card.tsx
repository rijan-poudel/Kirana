"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
// Aliased so this icon is not mistaken for an <img> element — both by readers
// and by jsx-a11y's alt-text rule, which keys on the name.
import { Image as ImageIcon, Loader2, QrCode, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { savePaymentQrUrl, saveReceiptLogoUrl, saveReceiptWidthMm } from "@/actions/payment-qr-actions";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";

/**
 * Owner settings for what prints on receipts: the payment QR (paste the
 * Fonepay / Khalti / eSewa static-QR link once, customers scan-to-pay),
 * the brand logo printed at the top of receipts, and the paper width (58/76/80 mm).
 */
export default function PaymentQrCard({
  currentUrl,
  currentLogoUrl = null,
  widthMm = 76,
}: {
  currentUrl: string | null;
  currentLogoUrl?: string | null;
  widthMm?: number;
}) {
  const router = useRouter();
  const { t } = useLanguage();
  const [value, setValue] = useState(currentUrl ?? "");
  const [logoUrl, setLogoUrl] = useState(currentLogoUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [savingLogo, setSavingLogo] = useState(false);
  const [width, setWidth] = useState(widthMm);

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error(t("Logo image must be under 2MB.", "लोगो फाइल २MB भन्दा सानो हुनुपर्छ।"));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      setLogoUrl(dataUrl);
      setSavingLogo(true);
      try {
        const res = await saveReceiptLogoUrl(dataUrl);
        if (res.ok) {
          toast.success(t("Receipt logo uploaded and saved.", "रसिदको लोगो सुरक्षित भयो।"));
          router.refresh();
        } else {
          toast.error(res.error);
        }
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setSavingLogo(false);
      }
    };
    reader.readAsDataURL(file);
  }

  async function removeLogo() {
    setSavingLogo(true);
    try {
      const res = await saveReceiptLogoUrl(null);
      if (res.ok) {
        setLogoUrl("");
        toast.success(t("Receipt logo removed.", "रसिदको लोगो हटाइयो।"));
        router.refresh();
      } else {
        toast.error(res.error);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingLogo(false);
    }
  }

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
    <section className="surface-card p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
        <QrCode size={18} /> {t("Receipts", "रसिद")}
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
      {/* Receipt Logo Upload Section */}
      <div className="mt-5 border-t border-border/70 pt-4">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink uppercase tracking-wider">
          <ImageIcon size={14} className="text-brand-ink" />
          {t("Shop Brand Logo for Thermal Receipts", "थर्मल रसिदका लागि पसलको लोगो")}
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t(
            "Upload your shop logo to display prominently at the top of every printed thermal receipt (PNG/JPG, max 2MB).",
            "काउन्टरबाट छापिने हरेक रसिदको माथि पसलको लोगो राख्न यहाँ फोटो अपलोड गर्नुहोस् (PNG/JPG, बढीमा २MB)।"
          )}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          {logoUrl ? (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-muted p-2">
              <img src={logoUrl} alt="Logo" className="h-10 max-w-[120px] object-contain" />
              <button
                type="button"
                onClick={removeLogo}
                disabled={savingLogo}
                className="flex items-center gap-1 rounded-full bg-danger/10 hover:bg-danger/20 text-danger text-xs font-bold px-2.5 py-1 transition-colors cursor-pointer"
              >
                <Trash2 size={12} />
                <span>{t("Remove", "हटाउनुहोस्")}</span>
              </button>
            </div>
          ) : (
            <label className="flex items-center gap-2 rounded-full border border-border bg-surface hover:bg-brand-soft text-ink px-4 py-2 text-xs font-bold shadow-2xs transition-colors cursor-pointer">
              <Upload size={14} />
              <span>{savingLogo ? t("Saving...", "सुरक्षित गर्दै...") : t("Upload Logo Image", "लोगो फोटो अपलोड गर्नुहोस्")}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoUpload}
                disabled={savingLogo}
                className="sr-only"
              />
            </label>
          )}
        </div>
      </div>
    </section>
  );
}
