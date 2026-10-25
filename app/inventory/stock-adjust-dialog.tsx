"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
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
import { Segmented, SegmentedItem } from "@/components/ui/chip";
import { parseInputNumber } from "@/components/form-field";
import type { ProductCardData, SupplierOption } from "@/lib/types";
import { formatNPR, formatQuantity } from "@/lib/format";
import { useLanguage } from "@/components/language";
import { adjustStock, receiveStock } from "@/actions/shop-actions";
import SupplierPicker from "@/app/supplier-picker";

type Reason = "PURCHASE" | "DAMAGE" | "RETURN" | "ADJUST";

export function StockAdjustDialog({
  product,
  suppliers,
  initialQuantity,
  initialUnit,
  onClose,
  onSaved,
}: {
  product: ProductCardData | null;
  suppliers: SupplierOption[];
  initialQuantity?: number;
  initialUnit?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { lang } = useLanguage();
  const [reason, setReason] = useState<Reason>("PURCHASE");
  const [quantity, setQuantity] = useState(initialQuantity ? String(initialQuantity) : "");
  const [unitName, setUnitName] = useState(initialUnit || "");
  const [supplierId, setSupplierId] = useState("");
  const [supplierBillNo, setSupplierBillNo] = useState("");
  const [costTotal, setCostTotal] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!product) return;
    setQuantity(initialQuantity ? String(initialQuantity) : "");
    setUnitName(initialUnit || product.baseUnit);
    setSupplierId("");
    setSupplierBillNo("");
    setCostTotal("");
    setNote("");
  }, [product, initialQuantity, initialUnit]);

  if (!product) return null;

  const unitOptions = [
    { name: product.baseUnit, factor: 1 },
    ...product.units.map((u) => ({ name: u.name, factor: u.factor })),
  ];

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || !product) return;

    const parsedQty = parseInputNumber(quantity);
    if ("error" in parsedQty || parsedQty.value <= 0) {
      toast.error(lang === "ne" ? "परिमाण ० भन्दा बढी हुनुपर्छ।" : "Quantity must be greater than zero.");
      return;
    }

    setSubmitting(true);
    try {
      const totalCost = costTotal.trim() ? parseInputNumber(costTotal) : null;
      const res = await adjustStock({
        productId: product.id,
        mode: reason,
        quantity: parsedQty.value,
        unitName: unitName === product.baseUnit ? undefined : unitName,
        note: note.trim() || undefined,
        costTotal: totalCost && !("error" in totalCost) ? totalCost.value : undefined,
        supplierId: reason === "PURCHASE" && supplierId ? supplierId : undefined,
        supplierBillNo: reason === "PURCHASE" && supplierBillNo.trim() ? supplierBillNo.trim() : undefined,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(
        lang === "ne"
          ? `स्टक परिवर्तन सुरक्षित भयो (${reason})`
          : `Stock adjusted for ${product.name} (${reason})`
      );

      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to adjust stock");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(product)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {lang === "ne" ? "स्टक थप / मिलान" : "Adjust Product Stock"}
            </DialogTitle>
            <DialogDescription>
              {product.name} • {lang === "ne" ? "हालको स्टक:" : "Current Stock:"}{" "}
              <span className="font-bold text-ink">
                {formatQuantity(product.stockQuantity)} {product.baseUnit}
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            {/* Reason Pill Selector */}
            <div className="space-y-1">
              <label className="font-semibold text-ink-muted uppercase">
                {lang === "ne" ? "परिवर्तनको कारण *" : "Movement Reason *"}
              </label>
              <Segmented aria-label="Reason" className="w-full">
                <SegmentedItem checked={reason === "PURCHASE"} onClick={() => setReason("PURCHASE")}>
                  {lang === "ne" ? "खरिद (Purchase)" : "Purchase"}
                </SegmentedItem>
                <SegmentedItem checked={reason === "DAMAGE"} onClick={() => setReason("DAMAGE")}>
                  {lang === "ne" ? "नोक्सानी (Damage)" : "Damage"}
                </SegmentedItem>
                <SegmentedItem checked={reason === "RETURN"} onClick={() => setReason("RETURN")}>
                  {lang === "ne" ? "फिर्ता (Return)" : "Return"}
                </SegmentedItem>
                <SegmentedItem checked={reason === "ADJUST"} onClick={() => setReason("ADJUST")}>
                  {lang === "ne" ? "मिलान (Adjust)" : "Adjust"}
                </SegmentedItem>
              </Segmented>
            </div>

            {/* Quantity & Unit */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="font-semibold text-ink-muted uppercase">
                  {lang === "ne" ? "परिमाण *" : "Quantity *"}
                </label>
                <Input
                  required
                  autoFocus
                  type="number"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="0"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-ink-muted uppercase">
                  {lang === "ne" ? "एकाइ (Unit) *" : "Unit *"}
                </label>
                <select
                  value={unitName}
                  onChange={(e) => setUnitName(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border bg-surface px-3 font-semibold text-ink outline-none"
                >
                  {unitOptions.map((u) => (
                    <option key={u.name} value={u.name}>
                      {u.name} {u.factor !== 1 ? `(×${u.factor} ${product.baseUnit})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Purchase specific fields: Supplier, Bill No, Cost Total */}
            {reason === "PURCHASE" && (
              <div className="space-y-2.5 rounded-2xl border border-border bg-surface-muted/40 p-3">
                <div className="space-y-1">
                  <label className="font-semibold text-ink-muted uppercase">
                    {lang === "ne" ? "सप्लायर (विक्रेता)" : "Supplier (Vendor)"}
                  </label>
                  <SupplierPicker
                    suppliers={suppliers}
                    selectedId={supplierId}
                    onSelect={(id) => setSupplierId(id ?? "")}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="font-semibold text-ink-muted uppercase">
                      {lang === "ne" ? "सप्लायर बिल नं." : "Vendor Bill #"}
                    </label>
                    <Input
                      value={supplierBillNo}
                      onChange={(e) => setSupplierBillNo(e.target.value)}
                      placeholder="e.g. INV-1049"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-ink-muted uppercase">
                      {lang === "ne" ? "जम्मा खरिद लागत (रु.)" : "Total Cost (Rs.)"}
                    </label>
                    <Input
                      type="number"
                      step="any"
                      value={costTotal}
                      onChange={(e) => setCostTotal(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Note */}
            <div className="space-y-1">
              <label className="font-semibold text-ink-muted uppercase">
                {lang === "ne" ? "कैफियत / विवरण" : "Note / Reason Details"}
              </label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Restocked batch, torn pack, customer exchange"
              />
            </div>
          </div>

          <DialogFooter showCloseButton>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{lang === "ne" ? "स्टक सुरक्षित गर्नुहोस्" : "Save Stock Movement"}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
