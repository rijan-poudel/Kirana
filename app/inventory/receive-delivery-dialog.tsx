"use client";

import { useId, useState } from "react";
import { ScanLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { receiveStock } from "@/actions/shop-actions";
import ScanBillDialog from "@/app/bills/scan-bill-dialog";
import SupplierPicker from "@/app/supplier-picker";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { ChoiceInput } from "@/components/ui/choice-input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InfoTip } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { BASE_UNITS } from "@/lib/constants";
import { newOperationId } from "@/lib/operation-id";
import { formatNPR } from "@/lib/format";
import type { ProductCardData, SupplierOption } from "@/lib/types";
import { parseVatQr } from "@/lib/vat-qr";

const emptyLine = { name: "", quantity: "", unit: "", cost: "", retail: "" };
const initial = { supplierId: "", number: "", raw: "", total: "", lines: [emptyLine], operationId: "" };

export function ReceiveDeliveryDialog({ products, suppliers, onClose, onSaved }: {
  products: ProductCardData[];
  suppliers: SupplierOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const id = useId();
  const nameCounts = new Map<string, number>();
  for (const product of products) {
    const name = product.name.toLowerCase();
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }
  const productByName = new Map(products.map((product) => [
    (nameCounts.get(product.name.toLowerCase()) ?? 0) > 1
      ? `${product.name} · ${product.category} · ${product.barcode || product.id.slice(-6)}`
      : product.name,
    product,
  ]));
  const draft = useEntryDraft("receive-delivery", initial);
  const { supplierId, number, raw, total, lines, operationId } = draft.value;
  const [scan, setScan] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [addedSuppliers, setAddedSuppliers] = useState<SupplierOption[]>([]);
  const names = [...productByName.keys()];
  const qr = raw ? parseVatQr(raw).fields : null;

  function setLine(index: number, change: Partial<typeof emptyLine>) {
    draft.update({ ...draft.value, lines: lines.map((line, row) => index === row ? { ...line, ...change } : line) });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const attemptId = operationId || newOperationId();
    draft.update({ ...draft.value, operationId: attemptId });
    setSaving(true);
    setError("");
    try {
      const result = await receiveStock(lines.map((line) => {
        const product = productByName.get(line.name.trim()) ?? products.find((item) =>
          nameCounts.get(item.name.toLowerCase()) === 1 && item.name.toLowerCase() === line.name.trim().toLowerCase());
        return {
          name: product?.name ?? line.name,
          productId: product?.id,
          quantity: Number(line.quantity),
          unitName: line.unit || product?.baseUnit,
          baseUnit: line.unit || "pcs",
          retailPrice: line.retail ? Number(line.retail) : undefined,
          costTotal: line.cost ? Number(line.cost) : undefined,
        };
      }), {
        supplierId,
        supplierBillNo: number,
        bill: { operationId: attemptId, raw, total: total.trim() ? Number(total) : undefined },
      });
      if (!result.ok) return setError(result.error);
      draft.clear(initial);
      toast.success("Stock and purchase bill saved.");
      onSaved();
      onClose();
    } catch {
      setError("Couldn’t confirm the save. Retry to check the same delivery.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent glance>
        <form className="space-y-5" onSubmit={save}>
          <DialogHeader>
            <DialogTitle>Receive a delivery</DialogTitle>
            <DialogDescription>Enter the items on one supplier bill. Stock and the purchase bill save together.</DialogDescription>
          </DialogHeader>
          {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>Continue draft</Button>}
          <fieldset disabled={saving} className="space-y-5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-56 flex-1">
                <SupplierPicker
                  suppliers={[...suppliers, ...addedSuppliers.filter((added) => !suppliers.some((supplier) => supplier.id === added.id))]}
                  selectedId={supplierId}
                  onSelect={(value) => draft.update({ ...draft.value, supplierId: value ?? "" })}
                  onSupplierCreated={(supplier) => setAddedSuppliers((previous) => [...previous, supplier])}
                  label="Choose supplier"
                />
              </div>
              <Button type="button" variant="outline" onClick={() => setScan(true)}><ScanLine size={16} /> Scan bill QR</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Supplier bill number" htmlFor={`${id}-number`}>
                <Input id={`${id}-number`} value={number} onChange={(event) => draft.update({ ...draft.value, number: event.target.value })} />
              </FormField>
              <FormField label="Bill total (Rs.)" htmlFor={`${id}-total`}>
                <Input id={`${id}-total`} type="number" min="0" step="0.01" value={total}
                  placeholder="Use sum of line costs" onChange={(event) => draft.update({ ...draft.value, total: event.target.value })} />
              </FormField>
            </div>
            {raw && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-muted p-3 text-sm">
                <span>{[qr?.vendorName, qr?.vendorPan && `PAN ${qr.vendorPan}`, qr?.billDateBs || qr?.billDateAd,
                  qr?.vatAmount !== undefined && `VAT ${formatNPR(qr.vatAmount)}`].filter(Boolean).join(" · ") || "QR captured. Check the bill number and total."}</span>
                <InfoTip label="View scanned QR text"><pre className="whitespace-pre-wrap break-all">{raw}</pre></InfoTip>
                <Button type="button" variant="ghost" size="sm" onClick={() => draft.update({ ...draft.value, raw: "" })}>Remove QR</Button>
              </div>
            )}
            <div className="space-y-3">
              <h3 className="font-semibold">Items received</h3>
              {lines.map((line, index) => {
                const product = productByName.get(line.name.trim());
                const rowId = `${id}-${index}`;
                return (
                  <div key={index} className="space-y-3 rounded-xl border border-border p-3">
                    <div className="flex items-end gap-2">
                      <FormField className="flex-1" label={`Product ${index + 1}`} htmlFor={`${rowId}-product`}>
                        <ChoiceInput id={`${rowId}-product`} value={line.name} options={names}
                          onChange={(name) => setLine(index, { name, unit: "" })} />
                      </FormField>
                      <Button type="button" variant="ghost" size="icon" disabled={lines.length === 1} aria-label={`Remove item ${index + 1}`}
                        onClick={() => draft.update({ ...draft.value, lines: lines.filter((_, row) => row !== index) })}>
                        <Trash2 size={16} />
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <FormField label="Quantity" htmlFor={`${rowId}-qty`}>
                        <Input id={`${rowId}-qty`} data-after-choice={`${rowId}-product`} required type="number" min="0.01" step="any"
                          value={line.quantity} onChange={(event) => setLine(index, { quantity: event.target.value })} />
                      </FormField>
                      <FormField label="Unit" htmlFor={`${rowId}-unit`}>
                        {product ? (
                          <select id={`${rowId}-unit`} value={line.unit || product.baseUnit} className="h-10 w-full rounded-xl border border-border bg-surface px-3"
                            onChange={(event) => setLine(index, { unit: event.target.value })}>
                            {[product.baseUnit, ...product.units.map((unit) => unit.name)].map((unit) => <option key={unit}>{unit}</option>)}
                          </select>
                        ) : <ChoiceInput id={`${rowId}-unit`} value={line.unit || "pcs"} options={BASE_UNITS} onChange={(unit) => setLine(index, { unit })} />}
                      </FormField>
                      <FormField label="Line cost (Rs.)" htmlFor={`${rowId}-cost`}>
                        <Input id={`${rowId}-cost`} type="number" min="0" step="0.01" value={line.cost} onChange={(event) => setLine(index, { cost: event.target.value })} />
                      </FormField>
                      {!product && (
                        <FormField label="Retail per unit (Rs.)" htmlFor={`${rowId}-retail`}>
                          <Input id={`${rowId}-retail`} type="number" min="0" step="0.01" value={line.retail} onChange={(event) => setLine(index, { retail: event.target.value })} />
                        </FormField>
                      )}
                    </div>
                  </div>
                );
              })}
              <Button type="button" variant="outline" disabled={lines.length >= 50} onClick={() => draft.update({ ...draft.value, lines: [...lines, emptyLine] })}>Add item</Button>
            </div>
          </fieldset>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <DialogFooter showCloseButton={!saving}>
            <Button type="submit" disabled={saving || !supplierId || lines.some((line) => !line.name.trim())}>
              {saving ? "Saving…" : "Save stock and bill"}
            </Button>
          </DialogFooter>
        </form>
        <ScanBillDialog allowPhotoAttachment={false} open={scan} onOpenChange={setScan} onCaptured={(text) => {
          const result = parseVatQr(text);
          if (result.kind === "payment") {
            toast.error("Scan the invoice QR printed on the bill.");
            setScan(false);
            return;
          }
          const supplier = suppliers.find((item) => item.name.toLowerCase() === result.fields.vendorName?.toLowerCase());
          draft.update({ ...draft.value, raw: text, number: result.fields.billNumber ?? number,
            total: result.fields.totalAmount?.toString() ?? total, supplierId: supplierId || supplier?.id || "" });
          setScan(false);
        }} />
      </DialogContent>
    </Dialog>
  );
}
