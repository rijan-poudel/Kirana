"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateProductPrices } from "@/actions/shop-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/components/language";
import type { ProductCardData } from "@/lib/types";

export default function PriceEditorDialog({ product, onClose }: { product: ProductCardData; onClose: () => void }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [price, setPrice] = useState(String(product.wholesalePrice));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await updateProductPrices(product.id, { wholesalePrice: Number(price), retailPrice: Number(price) });
      if (!response.ok) return setError(response.error);
      toast.success(t("Selling price saved.", "बिक्री मूल्य सुरक्षित भयो।"));
      router.refresh();
      onClose();
    } catch { setError(t("Could not save. Try again.", "सुरक्षित भएन। फेरि प्रयास गर्नुहोस्।")); }
    finally { setSaving(false); }
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent glance><form onSubmit={save} className="space-y-5">
      <DialogHeader><DialogTitle>{product.name}</DialogTitle><DialogDescription>{t("Update the selling price. Larger pack prices can be edited in Stock.", "बिक्री मूल्य बदल्नुहोस्। ठूला प्याकको मूल्य स्टकमा बदल्न सकिन्छ।")}</DialogDescription></DialogHeader>
      <label className="grid gap-2 text-sm font-medium">{t(`Selling price / ${product.baseUnit} (Rs.)`, `बिक्री मूल्य / ${product.baseUnit} (रु.)`)}
        <Input autoFocus type="number" min="0" step="0.01" required value={price} onChange={(event) => setPrice(event.target.value)} className="h-12 text-lg" />
      </label>
      {error && <p role="alert" className="text-sm text-status-danger-text">{error}</p>}
      <DialogFooter><Button type="button" variant="outline" disabled={saving} onClick={onClose}>{t("Cancel", "रद्द")}</Button><Button type="submit" disabled={saving}>{saving ? t("Saving…", "सुरक्षित हुँदै…") : t("Save price", "मूल्य सुरक्षित")}</Button></DialogFooter>
    </form></DialogContent>
  </Dialog>;
}
