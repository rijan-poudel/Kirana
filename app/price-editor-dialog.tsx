"use client";

import { useEffect, useRef, useState } from "react";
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
  const [retailText, setRetailText] = useState(product.retailPrice ? String(product.retailPrice) : "");
  const [wholesaleText, setWholesaleText] = useState(product.wholesalePrice ? String(product.wholesalePrice) : "");
  const [saving, setSaving] = useState(false);
  const retailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => retailRef.current?.select(), 50);
    return () => window.clearTimeout(id);
  }, []);

  const retail = Number.parseFloat(retailText);
  const wholesale = Number.parseFloat(wholesaleText);
  const retailInvalid = retailText.trim() !== "" && (!Number.isFinite(retail) || retail < 0);
  const wholesaleInvalid = wholesaleText.trim() !== "" && (!Number.isFinite(wholesale) || wholesale < 0);
  const changed =
    (Number.isFinite(retail) && round2(retail) !== product.retailPrice) ||
    (Number.isFinite(wholesale) && round2(wholesale) !== product.wholesalePrice);

  async function save() {
    if (retailInvalid || wholesaleInvalid) return;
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
        toast.success(`${product.name} — today's prices saved.`);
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
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-sm" showCloseButton={!saving}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag size={16} className="text-eager-green" /> {product.name}
          </DialogTitle>
          <DialogDescription>
            Per {product.baseUnit}. Stock on hand: {product.stockQuantity} {product.baseUnit}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-extrabold tracking-wider text-pencil-gray uppercase">Retail rate</span>
            <Input
              ref={retailRef}
              value={retailText}
              onChange={(e) => setRetailText(e.target.value)}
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
            <span className="mt-1 block text-xs text-pencil-gray">Walk-in counter price per {product.baseUnit}.</span>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-extrabold tracking-wider text-pencil-gray uppercase">Wholesale rate</span>
            <Input
              value={wholesaleText}
              onChange={(e) => setWholesaleText(e.target.value)}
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
            <span className="mt-1 block text-xs text-pencil-gray">Bulk / bora buyers per {product.baseUnit}.</span>
          </label>

          {Number.isFinite(retailValue) && (
            <div className="rounded-xl border border-charcoal/10 bg-storybook-green/30 px-3 py-2.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between font-bold text-charcoal">
                <span>New shelf price:</span>
                <span className="text-sm font-black text-eager-green">{formatNPR(retailValue)} / {product.baseUnit}</span>
              </div>
              {product.costPrice > 0 && (
                <>
                  <div className="flex items-center justify-between text-pencil-gray text-xs pt-1 border-t border-charcoal/10">
                    <span>Purchase cost:</span>
                    <span className="font-semibold text-charcoal">{formatNPR(product.costPrice)} / {product.baseUnit}</span>
                  </div>
                  <div className="flex items-center justify-between font-bold text-xs">
                    <span>Retail margin:</span>
                    {retailValue < product.costPrice ? (
                      <span className="text-destructive font-extrabold flex items-center gap-1">
                        <TriangleAlert size={13} aria-hidden />
                        Loss {formatNPR(product.costPrice - retailValue)} ({Math.round(((retailValue - product.costPrice) / product.costPrice) * 100)}%)
                      </span>
                    ) : (
                      <span className="text-green-700">
                        +{formatNPR(retailValue - product.costPrice)} ({Math.round(((retailValue - product.costPrice) / (retailValue || 1)) * 100)}% margin)
                      </span>
                    )}
                  </div>
                  {Number.isFinite(wholesale) && wholesale > 0 && wholesale !== retailValue && (
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-pencil-gray">Wholesale margin:</span>
                      {wholesale < product.costPrice ? (
                        <span className="text-destructive font-extrabold flex items-center gap-1">
                          <TriangleAlert size={13} aria-hidden />
                          Loss {formatNPR(product.costPrice - wholesale)}
                        </span>
                      ) : (
                        <span className="text-green-700">
                          +{formatNPR(wholesale - product.costPrice)} ({Math.round(((wholesale - product.costPrice) / (wholesale || 1)) * 100)}% margin)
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
              Enter a valid amount (0 or more).
            </p>
          )}
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || retailInvalid || wholesaleInvalid} className="min-w-28">
            {saving ? <Loader2 className="animate-spin" /> : null} Save prices
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
