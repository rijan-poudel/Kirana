"use client";

import { NativeSelect } from "@/components/ui/native-select";

import { useId, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FormField, parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import type { ProductCardData, SupplierOption } from "@/lib/types";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { useLanguage } from "@/components/language";
import { adjustStock } from "@/actions/shop-actions";
import type { BooksAction } from "@/components/use-books-action";
import SupplierPicker from "@/app/supplier-picker";
import { packUse, requiresWholeQuantity } from "@/lib/selling-units";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { newOperationId } from "@/lib/operation-id";

export function StockAdjustDialog({
  product, workflow, suppliers, initialQuantity, initialUnit, initialSupplierId, orderLine, onClose, onSaved, runBooksAction,
}: {
  product: Pick<ProductCardData, "id" | "name" | "stockQuantity" | "baseUnit" | "units" | "supplierId">;
  workflow: "receive" | "adjust";
  suppliers: SupplierOption[];
  initialQuantity?: number;
  initialUnit?: string;
  initialSupplierId?: string;
  orderLine?: { id: string; remaining: number };
  onClose: () => void;
  onSaved: () => void;
  runBooksAction: BooksAction;
}) {
  const { t } = useLanguage();
  const id = useId();
  const receiving = workflow === "receive";
  const unitOptions = [{ name: product.baseUnit, factor: 1 }, ...product.units];
  const initial = {
    adjustment: "DAMAGE" as "DAMAGE" | "RETURN" | "INCREASE" | "DECREASE",
    quantity: initialQuantity ? String(initialQuantity) : "",
    unitName: initialUnit && unitOptions.some((unit) => unit.name === initialUnit) ? initialUnit :
      (receiving ? product.units.find((unit) => packUse(unit) === "PURCHASE")?.name : undefined) ?? product.baseUnit,
    supplierId: suppliers.some((supplier) => supplier.id === initialSupplierId) ? initialSupplierId! : product.supplierId ?? "",
    supplierBillNo: "", costTotal: "", landedCost: "", note: "",
    purchasePayment: "CREDIT" as "CREDIT" | "PAID",
    attempt: null as { id: string } | null,
  };
  const draft = useEntryDraft(`stock:${workflow}:${product.id}:${orderLine?.id ?? ""}`, initial);
  const { adjustment, quantity, unitName, supplierId, supplierBillNo, costTotal, landedCost, purchasePayment, note, attempt } = draft.value;
  function set<K extends keyof typeof initial>(key: K, value: (typeof initial)[K]) {
    draft.update((current) => ({ ...current, [key]: value }));
  }
  const [newSuppliers, setNewSuppliers] = useState<SupplierOption[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const parsedQty = parseInputNumber(quantity);
  const parsedCost = parseOptionalNumber(costTotal);
  const parsedLandedCost = parseOptionalNumber(landedCost);
  const cost = "value" in parsedCost ? round2(parsedCost.value ?? 0) : 0;
  const selectedUnit = unitOptions.find((unit) => unit.name === unitName);
  const factor = selectedUnit?.factor ?? 1;
  const wholePack = !!selectedUnit && requiresWholeQuantity(selectedUnit.name);
  const direction = receiving || adjustment === "INCREASE" ? 1 : -1;
  const delta = "value" in parsedQty && parsedQty.value > 0 ? round2(parsedQty.value * factor * direction) : 0;
  const projected = round2(product.stockQuantity + delta);
  const tooMuch = Boolean(orderLine && delta > orderLine.remaining);
  const quantityError = !quantity.trim() ? null
    : "error" in parsedQty || parsedQty.value <= 0 || !Number.isFinite(delta) || delta === 0
      ? t("Enter a quantity greater than zero.", "शून्यभन्दा बढी मात्रा लेख्नुहोस्।")
      : wholePack && !Number.isSafeInteger(parsedQty.value)
        ? t("Enter a whole number of packs.", "प्याकको पूरा सङ्ख्या लेख्नुहोस्।")
        : tooMuch ? t("Enter a quantity within the amount still due.", "आउन बाँकी मात्राभित्रको परिमाण लेख्नुहोस्।")
          : !receiving && projected < 0 ? t("Stock can’t go below zero. Check the quantity or choose Add stock.", "स्टक शून्यभन्दा कम हुन सक्दैन। मात्रा जाँच्नुहोस् वा स्टक थप्ने विकल्प छान्नुहोस्।") : null;
  const selectedSuppliers = [...suppliers, ...newSuppliers.filter((added) => !suppliers.some((supplier) => supplier.id === added.id))];

  function fillRemaining() {
    if (!orderLine || orderLine.remaining <= 0) return;
    const inSelectedUnit = round2(orderLine.remaining / factor);
    const fitsSelectedUnit = round2(inSelectedUnit * factor) === orderLine.remaining && (!wholePack || Number.isSafeInteger(inSelectedUnit));
    draft.update((current) => ({
      ...current,
      quantity: String(fitsSelectedUnit ? inSelectedUnit : orderLine.remaining),
      unitName: fitsSelectedUnit ? unitName : product.baseUnit,
    }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting || quantityError) return;
    if ("error" in parsedQty || parsedQty.value <= 0 || delta === 0) {
      toast.error(t("Enter a quantity that changes stock.", "स्टक परिवर्तन हुने मात्रा लेख्नुहोस्।"));
      return;
    }
    if (wholePack && !Number.isSafeInteger(parsedQty.value)) {
      toast.error(t("Enter a whole number of packs.", "प्याकको पूरा सङ्ख्या लेख्नुहोस्।"));
      return;
    }
    if (receiving && ("error" in parsedCost || "error" in parsedLandedCost)) {
      toast.error(t("Enter valid amounts for the purchase and any additional landed costs.", "मान्य लागत लेख्नुहोस् वा खाली राख्नुहोस्।"));
      return;
    }
    if (!receiving && projected < 0) {
      toast.error(t("Stock can’t go below zero.", "स्टक शून्यभन्दा कम हुन सक्दैन।"));
      return;
    }

    const mode = receiving ? "PURCHASE" : adjustment === "DAMAGE" || adjustment === "RETURN" ? adjustment : "ADJUST";
    setSubmitting(true);
    try {
      const input: Parameters<typeof adjustStock>[0] = {
        productId: product.id,
        mode,
        quantity: mode === "ADJUST" ? parsedQty.value * direction : parsedQty.value,
        unitName,
        note: note.trim() || undefined,
        costTotal: receiving ? cost : undefined,
        landedCost: receiving && "value" in parsedLandedCost ? parsedLandedCost.value ?? 0 : undefined,
        supplierId: receiving ? supplierId || undefined : undefined,
        supplierBillNo: receiving && supplierId ? supplierBillNo.trim() : undefined,
        purchasePayment: receiving && supplierId && cost > 0 ? purchasePayment : undefined,
      };
      const current = attempt ?? { id: newOperationId() };
      set("attempt", current);
      if (orderLine) input.orderReceipt = { lineId: orderLine.id, id: current.id };
      else input.operationId = current.id;
      const result = await runBooksAction(() => adjustStock(input), {
        what: t("Recording a cash purchase", "नगद खरिद दर्ता"),
        onDone: ({ newStock }) => {
          draft.clear(initial);
          toast.success(t(`${product.name} now has ${formatQuantity(newStock)} ${product.baseUnit} in stock.`,
            `अब ${product.name} को स्टक ${formatQuantity(newStock)} ${product.baseUnit} छ।`));
          onSaved();
          onClose();
        },
      });
      if (!result.ok) {
        if (result.code === "LOCKED") onClose();
        else toast.error(result.error);
      }
    } catch {
      toast.error(t("Couldn’t save. Check stock history before trying again.", "सुरक्षित गर्न सकिएन। फेरि प्रयास गर्नुअघि स्टक इतिहास जाँच्नुहोस्।"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !submitting) onClose(); }}>
      <DialogContent glance="workspace">
        <form onSubmit={handleSubmit} className="product-entry-workspace">
          <DialogHeader className="bulk-entry-header">
            <DialogTitle>{receiving ? t("Receive stock", "स्टक थप्नुहोस्") : t("Adjust stock", "स्टक मिलाउनुहोस्")}</DialogTitle>
            <DialogDescription>
              {product.name} · {t("On hand", "मौज्दात")} {formatQuantity(product.stockQuantity)} {product.baseUnit}
              {orderLine && ` · ${t("Still due", "आउन बाँकी")} ${formatQuantity(orderLine.remaining)} ${product.baseUnit}`}
            </DialogDescription>
          </DialogHeader>
          <div className="product-entry-body">
          <fieldset disabled={submitting} className="product-entry-fields min-w-0 space-y-4 border-0 p-0">
          {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

          {!receiving && (
            <FormField label={t("What happened?", "के भयो?")} htmlFor={`${id}-reason`}>
              <NativeSelect id={`${id}-reason`} value={adjustment} onChange={(event) => set("adjustment", event.target.value as typeof adjustment)} className="h-10 w-full rounded-xl border border-control-border bg-surface px-3 text-sm">
                <option value="DAMAGE">{t("Damaged or expired", "बिग्रिएको वा म्याद सकिएको")}</option>
                <option value="RETURN">{t("Returned to supplier", "सप्लायरलाई फिर्ता")}</option>
                <option value="INCREASE">{t("Correction: add stock", "मिलान: स्टक थप्नुहोस्")}</option>
                <option value="DECREASE">{t("Correction: remove stock", "मिलान: स्टक घटाउनुहोस्")}</option>
              </NativeSelect>
            </FormField>
          )}

          <div className="grid grid-cols-2 gap-3">
            <FormField label={t("Quantity", "मात्रा")} htmlFor={`${id}-qty`} error={quantityError}
              hint={wholePack ? t("Enter full packs. Loose quantities use the stock unit.", "पूरा प्याकको सङ्ख्या लेख्नुहोस्। खुला मात्राका लागि स्टक एकाइ छान्नुहोस्।") : undefined}>
              <Input id={`${id}-qty`} required autoFocus type="number" inputMode={wholePack ? "numeric" : "decimal"} step={wholePack ? 1 : "any"} min="0" value={quantity} onChange={(event) => set("quantity", event.target.value)} />
            </FormField>
            <FormField label={t("Unit", "एकाइ")} htmlFor={`${id}-unit`}>
              <NativeSelect id={`${id}-unit`} value={unitName} onChange={(event) => set("unitName", event.target.value)} className="h-10 w-full rounded-xl border border-control-border bg-surface px-3 text-sm">
                {unitOptions.map((unit) => <option key={unit.name} value={unit.name}>{unit.name}{unit.factor !== 1 && ` (×${unit.factor} ${product.baseUnit})`}</option>)}
              </NativeSelect>
            </FormField>
          </div>

          {receiving && orderLine && orderLine.remaining > 0 && (
            <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={fillRemaining}>
              {t("Use remaining quantity", "बाँकी मात्रा राख्नुहोस्")} · {formatQuantity(orderLine.remaining)} {product.baseUnit}
            </Button>
          )}

          {receiving && (
            <details open={initialSupplierId ? true : undefined} className="rounded-xl border border-border bg-surface">
              <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-ink">{t("Purchase cost & supplier", "खरिद लागत र सप्लायर")}</summary>
              <div className="space-y-3 border-t border-border p-3">
                {orderLine
                  ? <p className="text-sm font-semibold">{suppliers.find((supplier) => supplier.id === supplierId)?.name}</p>
                  : <SupplierPicker suppliers={selectedSuppliers} selectedId={supplierId} onSelect={(value) => set("supplierId", value ?? "")} onSupplierCreated={(supplier) => setNewSuppliers((previous) => [...previous, supplier])} label={t("Choose a supplier", "सप्लायर छान्नुहोस्")} />}
                {supplierId && (
                  <FormField label={t("Supplier bill number", "सप्लायर बिल नम्बर")} htmlFor={`${id}-bill`}
                    hint={t("Stock will be linked to this purchase bill.", "स्टक यो खरिद बिलसँग जोडिनेछ।")}>
                    <Input id={`${id}-bill`} value={supplierBillNo} onChange={(event) => set("supplierBillNo", event.target.value)} />
                  </FormField>
                )}
                <FormField
                  label={t("Total paid to supplier for this receipt (Rs.)", "यो प्राप्तिको जम्मा खरिद लागत (रु.)")}
                  htmlFor={`${id}-cost`}
                  error={"error" in parsedCost ? t("Enter a valid amount, or leave it blank.", "मान्य रकम लेख्नुहोस् वा खाली राख्नुहोस्।") : null}
                  hint={cost > 0 && !supplierId
                    ? t("Choose a supplier to record payment or credit.", "भुक्तानी वा उधारो दर्ता गर्न सप्लायर छान्नुहोस्।")
                    : undefined}
                >
                  <Input id={`${id}-cost`} type="number" inputMode="decimal" step="any" min="0" value={costTotal} onChange={(event) => set("costTotal", event.target.value)} />
                </FormField>
                <FormField
                  label={t("Additional landed costs (Rs.)", "थप ढुवानी तथा अन्य लागत (रु.)")}
                  htmlFor={`${id}-landed`}
                  error={"error" in parsedLandedCost ? t("Enter a valid amount, or leave it blank.", "मान्य रकम लेख्नुहोस् वा खाली राख्नुहोस्।") : null}
                  hint={t("Enter transport and other costs allocated to this lot.", "यो खेपको ढुवानी र अन्य छुट्याइएका लागत लेख्नुहोस्।")}
                >
                  <Input id={`${id}-landed`} type="number" inputMode="decimal" step="0.01" min="0" value={landedCost} onChange={(event) => set("landedCost", event.target.value)} />
                </FormField>
                {delta > 0 && cost > 0 && "value" in parsedLandedCost && (
                  <p className="text-xs text-ink-muted">
                    {t("Cost of this receipt per", "यो प्राप्तिको प्रति एकाइ लागत")} {product.baseUnit}{" "}
                    <strong>{formatNPR((cost + (parsedLandedCost.value ?? 0)) / delta)}</strong>
                  </p>
                )}
                {supplierId && cost > 0 && (
                  <FormField
                    label={t("Supplier payment", "सप्लायर भुक्तानी")}
                    htmlFor={`${id}-payment`}
                    hint={purchasePayment === "PAID"
                      ? t(`${formatNPR(cost)} will be recorded as cash paid out.`, `${formatNPR(cost)} नगद भुक्तानी दर्ता हुन्छ।`)
                      : t(`${formatNPR(cost)} will be added to what you owe the supplier.`, `${formatNPR(cost)} सप्लायरलाई तिर्न बाँकीमा थपिन्छ।`)}
                  >
                    <NativeSelect id={`${id}-payment`} value={purchasePayment} onChange={(event) => set("purchasePayment", event.target.value as typeof purchasePayment)} className="h-10 w-full rounded-xl border border-control-border bg-surface px-3 text-sm">
                      <option value="CREDIT">{t("Pay later", "पछि तिर्ने")}</option>
                      <option value="PAID">{t("Paid in cash now", "अहिले नगद तिरेको")}</option>
                    </NativeSelect>
                  </FormField>
                )}
              </div>
            </details>
          )}

          <FormField label={t("Note (optional)", "कैफियत (वैकल्पिक)")} htmlFor={`${id}-note`}>
            <Input id={`${id}-note`} value={note} onChange={(event) => set("note", event.target.value)} />
          </FormField>

          {receiving && delta > 0 && cost <= 0 && (
            <p className="rounded-lg border border-status-warning-border bg-status-warning-bg p-2.5 text-sm text-status-warning-text">
              {t(
                "Saving without a purchase cost pauses sales of this item until its stock cost is entered.",
                "खरिद लागत नराखी सुरक्षित गर्दा स्टकको लागत राखेसम्म यो सामान बेच्न मिल्दैन।",
              )}
            </p>
          )}

          </fieldset>
          <aside className="product-entry-summary" aria-label={t("Stock change preview", "स्टक परिवर्तनको पूर्वावलोकन")}>
            <div className="space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4 text-sm">
              <div className="border-b border-border pb-3">
                <p className="text-xs font-semibold text-brand-ink">{t("BEFORE YOU SAVE", "सुरक्षित गर्नुअघि")}</p>
                <h3 className="mt-2 break-words text-lg font-bold">{product.name}</h3>
              </div>
              <div><p className="text-xs text-ink-muted">{t("Current stock", "हालको स्टक")}</p><p className="font-semibold">{formatQuantity(product.stockQuantity)} {product.baseUnit}</p></div>
              <div><p className="text-xs text-ink-muted">{receiving || adjustment === "INCREASE" ? t("Adding", "थपिने") : t("Removing", "घट्ने")}</p>
                <p className="font-semibold">{quantity.trim() && Number.isFinite(delta) && delta !== 0 ? `${formatQuantity(Math.abs(delta))} ${product.baseUnit}` : "—"}</p>
                {factor !== 1 && <p className="mt-1 break-words text-xs text-ink-muted">1 {unitName} = {formatQuantity(factor)} {product.baseUnit}</p>}
              </div>
              <p aria-live="polite" className="min-h-14 rounded-xl bg-surface p-3">
                {t("Stock after saving", "सुरक्षित गरेपछि स्टक")} <strong className="mt-1 block">{quantity.trim() && !quantityError && delta !== 0 ? `${formatQuantity(projected)} ${product.baseUnit}` : "—"}</strong>
              </p>
              {quantityError && <p className="text-xs text-status-danger-text">{t("Correct the quantity before saving.", "सुरक्षित गर्नुअघि मात्रा सच्याउनुहोस्।")}</p>}
              {receiving && cost > 0 && "value" in parsedLandedCost && <div className="border-t border-border pt-3"><p className="text-xs text-ink-muted">{t("Purchase & additional costs", "खरिद र थप लागत")}</p><p className="font-semibold">{formatNPR(cost + (parsedLandedCost.value ?? 0))}</p></div>}
              <p className="text-xs text-ink-muted">{t("This preview updates as you type. Stock changes when you save.", "लेख्दा पूर्वावलोकन बदलिन्छ। सुरक्षित गरेपछि मात्र स्टक बदलिन्छ।")}</p>
            </div>
          </aside>
          </div>
          <DialogFooter showCloseButton={!submitting} className="bulk-entry-footer">
            <Button type="submit" disabled={submitting || Boolean(quantityError) || delta === 0 || (receiving && ("error" in parsedCost || "error" in parsedLandedCost))}>
              {submitting && <Loader2 className="animate-spin" />}
              {receiving ? t("Save received stock", "थपिएको स्टक सुरक्षित गर्नुहोस्") : t("Save adjustment", "मिलान सुरक्षित गर्नुहोस्")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
