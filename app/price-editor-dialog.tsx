"use client";

import { useEffect, useRef, useState } from "react";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useRouter } from "next/navigation";
import { Loader2, Tag, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { updateProductPrices } from "@/actions/shop-actions";
import type { ProductCardData } from "@/lib/types";
import { formatNPR, round2 } from "@/lib/format";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";

/**
 * Today's-rate editor for the counter shelf. Sugar, potato and friends change
 * price every morning — tap the product's name on the shelf and fix both rates
 * here without walking to the Stock screen.
 */
export default function PriceEditorDialog({
  product,
  onClose,
}: {
  product: ProductCardData;
  onClose: () => void;
}) {
  const router = useRouter();
  const { t } = useLanguage();
  const initial = {
    retailText: product.retailPrice ? String(product.retailPrice) : "",
    wholesaleText: product.wholesalePrice ? String(product.wholesalePrice) : "",
  };
  const draft = useEntryDraft(`product-price:${product.id}`, initial);
  const { retailText, wholesaleText } = draft.value;
  const [saving, setSaving] = useState(false);
  const retailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => retailRef.current?.select(), 50);
    return () => window.clearTimeout(id);
  }, []);

  const retail = retailText.trim() ? Number(retailText) : NaN;
  const wholesale = wholesaleText.trim() ? Number(wholesaleText) : NaN;
  const retailInvalid = retailText.trim() !== "" && (!Number.isFinite(retail) || retail < 0);
  const wholesaleInvalid = wholesaleText.trim() !== "" && (!Number.isFinite(wholesale) || wholesale < 0);
  const changed =
    (Number.isFinite(retail) && round2(retail) !== product.retailPrice) ||
    (Number.isFinite(wholesale) && round2(wholesale) !== product.wholesalePrice);

  async function save() {
    if (saving || retailInvalid || wholesaleInvalid) return;
    if (!changed) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      const response = await updateProductPrices(product.id, {
        retailPrice: retailText.trim() === "" ? product.retailPrice : retail,
        wholesalePrice: wholesaleText.trim() === "" ? product.wholesalePrice : wholesale,
      });
      if (response.ok) {
        draft.clear(initial);
        toast.success(t(`${product.name} — today's prices saved.`, `${product.name} — आजका दर सुरक्षित भयो.`));
        router.refresh();
        onClose();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      // A dropped connection must not wedge the dialog on its spinner.
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const retailValue = retailText.trim() === "" ? product.retailPrice : retail;

  return (
    <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent glance showCloseButton={!saving}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag size={16} className="text-brand-ink" /> {product.name}
          </DialogTitle>
          <DialogDescription>
            {t("Per", "प्रति")} {product.baseUnit}. {t("Stock on hand:", "सेल्फमा:")} {product.stockQuantity} {product.baseUnit}.
          </DialogDescription>
        </DialogHeader>
        {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

        <div className="space-y-3">
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-ink">{t("Retail rate", "खुद्रा दर")}</span>
            <Input
              ref={retailRef}
              value={retailText}
              onChange={(e) => draft.set("retailText", e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  save();
                }
              }}
              inputMode="decimal"
              placeholder="e.g. 85"
              aria-invalid={retailInvalid}
              className={cn("h-11 text-lg font-bold", retailInvalid && "border-destructive")}
            />
            <span className="mt-1 block text-xs text-ink-muted">{t("Walk-in counter price per", "काउन्टरको खुद्रा दर प्रति")} {product.baseUnit}.</span>
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-ink">{t("Wholesale rate", "थोक दर")}</span>
            <Input
              value={wholesaleText}
              onChange={(e) => draft.set("wholesaleText", e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  save();
                }
              }}
              inputMode="decimal"
              placeholder="e.g. 80"
              aria-invalid={wholesaleInvalid}
              className={cn("h-11 text-lg font-bold", wholesaleInvalid && "border-destructive")}
            />
            <span className="mt-1 block text-xs text-ink-muted">{t("Bulk / bora buyers per", "थोक/बोरा किन्नेको दर प्रति")} {product.baseUnit}.</span>
          </label>

          {Number.isFinite(retailValue) && (
            <div className="rounded-xl border border-border bg-surface-muted px-3 py-2.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between font-bold text-ink">
                <span>{t("New shelf price:", "नयाँ सेल्फ दर:")}</span>
                <span className="text-sm font-bold text-brand-ink">{formatNPR(retailValue)} / {product.baseUnit}</span>
              </div>
              {product.costPrice > 0 && (
                <>
                  <div className="flex items-center justify-between text-ink-muted text-xs pt-1 border-t border-border">
                    <span>Purchase cost:</span>
                    <span className="font-semibold text-ink">{formatNPR(product.costPrice)} / {product.baseUnit}</span>
                  </div>
                  <div className="flex items-center justify-between font-bold text-xs">
                    <span>Retail margin:</span>
                    {retailValue < product.costPrice ? (
                      <span className="text-status-danger-text font-bold flex items-center gap-1">
                        <TriangleAlert size={13} aria-hidden />
                        Loss {formatNPR(product.costPrice - retailValue)} ({Math.round(((retailValue - product.costPrice) / product.costPrice) * 100)}%)
                      </span>
                    ) : (
                      <span className="text-status-success-text">
                        +{formatNPR(retailValue - product.costPrice)} ({Math.round(((retailValue - product.costPrice) / (retailValue || 1)) * 100)}% margin)
                      </span>
                    )}
                  </div>
                  {Number.isFinite(wholesale) && wholesale > 0 && wholesale !== retailValue && (
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-ink-muted">{t("Wholesale margin:", "थोक नाफा:")}</span>
                      {wholesale < product.costPrice ? (
                        <span className="text-status-danger-text font-bold flex items-center gap-1">
                          <TriangleAlert size={13} aria-hidden />
                          {t("Loss", "नोक्सानी")} {formatNPR(product.costPrice - wholesale)}
                        </span>
                      ) : (
                        <span className="text-status-success-text">
                          +{formatNPR(wholesale - product.costPrice)} ({Math.round(((wholesale - product.costPrice) / (wholesale || 1)) * 100)}% {t("margin", "नाफा")})
                        </span>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {(retailInvalid || wholesaleInvalid) && (
            <p role="alert" className="text-xs font-bold text-destructive">
              {t("Enter a valid amount (0 or more).", "मान्य रकम लेख्नुहोस् (० वा बढी).")}
            </p>
          )}
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {t("Cancel", "रद्द")}
          </Button>
          <Button onClick={save} disabled={saving || retailInvalid || wholesaleInvalid} className="min-w-28">
            {saving ? <Loader2 className="animate-spin" /> : null} {t("Save prices", "दर सुरक्षित")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
