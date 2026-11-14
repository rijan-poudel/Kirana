"use client";

import { NativeSelect } from "@/components/ui/native-select";

import { useId, useState } from "react";
import { Camera, Plus, ScanLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { receiveStock } from "@/actions/shop-actions";
import ScanBillDialog from "@/app/bills/scan-bill-dialog";
import ScanDialog from "@/app/scan-dialog";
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
import { formatNPR, formatQuantity } from "@/lib/format";
import type { ProductCardData, SupplierOption } from "@/lib/types";
import { parseVatQr } from "@/lib/vat-qr";

const emptyLine = { name: "", quantity: "", unit: "", cost: "", retail: "" };
const initial = { supplierId: "", number: "", raw: "", total: "", lines: [emptyLine], operationId: "" };
type DeliveryDraft = typeof initial & { useCurrentCost?: boolean };
const MAX_ITEMS = 50;

function hasItemDetails(line: typeof emptyLine) {
  return Object.values(line).some((value) => value.trim());
}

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
  const draft = useEntryDraft<DeliveryDraft>("receive-delivery", initial);
  const { supplierId, number, raw, total, lines, operationId, useCurrentCost } = draft.value;
  const [scan, setScan] = useState(false);
  const [scanItem, setScanItem] = useState<number | null>(null);
  const [showBillDetails, setShowBillDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [invalidItem, setInvalidItem] = useState<number | null>(null);
  const [addedSuppliers, setAddedSuppliers] = useState<SupplierOption[]>([]);
  const names = [...productByName.keys()];
  const productByBarcode = new Map(products.flatMap((product) => product.barcode ? [[product.barcode, product] as const] : []));
  const qr = raw ? parseVatQr(raw).fields : null;
  const hasBillDetails = Boolean(number.trim() || raw || total.trim());
  const activeLines = lines.filter(hasItemDetails);
  const itemCount = activeLines.filter((line) => line.name.trim() && Number(line.quantity) > 0).length;

  function findProduct(value: string) {
    const name = value.trim().toLowerCase();
    return productByName.get(value.trim()) ?? productByBarcode.get(value.trim()) ?? products.find((item) =>
      nameCounts.get(name) === 1 && item.name.toLowerCase() === name);
  }

  const missingCosts = activeLines.filter((line) => line.name.trim() && !(Number(line.cost) > 0));
  const canEstimateCost = (line: typeof emptyLine) => !line.cost.trim() && (findProduct(line.name)?.costPrice ?? 0) > 0;
  const canEstimateAnyCost = missingCosts.some(canEstimateCost);
  const unknownCosts = missingCosts.some((line) => !useCurrentCost || !canEstimateCost(line));

  function setLine(index: number, change: Partial<typeof emptyLine>) {
    draft.update({ ...draft.value, lines: lines.map((line, row) => index === row ? { ...line, ...change } : line) });
    if (invalidItem === index) {
      setInvalidItem(null);
      setError("");
    }
  }

  function addItem() {
    const blank = lines.findIndex((line) => !hasItemDetails(line));
    if (blank === -1 && lines.length >= MAX_ITEMS) return;
    const index = blank === -1 ? lines.length : blank;
    if (blank === -1) draft.set("lines", [...lines, emptyLine]);
    requestAnimationFrame(() => document.getElementById(`${id}-${index}-product`)?.focus());
  }

  function checkItem(line: typeof emptyLine, index: number) {
    const product = findProduct(line.name);
    const field = !line.name.trim() ? "product" :
      !Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0 ? "qty" :
      !product && !(Number(line.retail) > 0) ? "retail" : null;
    if (field === null) return true;
    setInvalidItem(index);
    setError(field === "product" ? "Choose or enter a product." : field === "qty" ?
      "Enter a quantity greater than zero." : "Enter a selling price for this new product.");
    document.getElementById(`${id}-${index}-${field}`)?.focus();
    return false;
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !activeLines.length || (!supplierId && hasBillDetails)) return;
    setError("");
    setInvalidItem(null);
    if (lines.some((line, index) => hasItemDetails(line) && !checkItem(line, index))) return;
    const attemptId = operationId || newOperationId();
    draft.update({ ...draft.value, operationId: attemptId });
    setSaving(true);
    try {
      const result = await receiveStock(activeLines.map((line) => {
        const product = findProduct(line.name);
        return {
          name: product?.name ?? line.name,
          productId: product?.id,
          quantity: Number(line.quantity),
          unitName: line.unit || product?.baseUnit,
          baseUnit: line.unit || "pcs",
          retailPrice: line.retail ? Number(line.retail) : undefined,
          costTotal: line.cost ? Number(line.cost) : undefined,
        };
      }), supplierId ? {
        supplierId,
        supplierBillNo: number,
        bill: { operationId: attemptId, raw, total: total.trim() ? Number(total) : undefined },
        ...(useCurrentCost ? { useCurrentCost: true } : {}),
      } : { operationId: attemptId, ...(useCurrentCost ? { useCurrentCost: true } : {}) });
      if (!result.ok) return setError(result.error);
      draft.clear(initial);
      toast.success(supplierId ? "Stock and purchase bill saved." : "Stock received. See Stock history for the receipt.");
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
      <DialogContent glance="workspace">
        <form className="bulk-entry-workspace" onSubmit={save}>
          <DialogHeader className="bulk-entry-header">
            <DialogTitle>Receive a delivery</DialogTitle>
            <DialogDescription>Find or scan each product and enter what arrived. Add supplier or bill details when you have them.</DialogDescription>
          </DialogHeader>
          <div className="delivery-entry-body">
          {draft.saved && <Button type="button" variant="outline" onClick={() => {
            setShowBillDetails(Boolean(draft.saved?.supplierId || draft.saved?.number || draft.saved?.raw || draft.saved?.total));
            draft.resume();
          }}>Continue draft</Button>}
          <fieldset disabled={saving} className="min-w-0 space-y-5">
            <div className="space-y-3">
              <h3 className="font-semibold">Items received</h3>
              {lines.map((line, index) => {
                const product = findProduct(line.name);
                const pack = product?.units.find((unit) => unit.name === line.unit);
                const added = Number(line.quantity) * (pack?.factor ?? 1);
                const isNew = !product && Boolean(line.name.trim());
                const rowId = `${id}-${index}`;
                return (
                  <div key={index} className="min-w-0 space-y-3 rounded-xl border border-border p-3">
                    <div className="flex items-end gap-2">
                      <FormField className="min-w-0 flex-1" label={`Product ${index + 1}`} htmlFor={`${rowId}-product`}>
                        <ChoiceInput id={`${rowId}-product`} value={line.name} options={names} autoFocus={index === 0}
                          placeholder="Search name or barcode"
                          matchesOption={(option, term) => Boolean(productByName.get(option)?.barcode?.includes(term))}
                          onChange={(name) => setLine(index, { name, unit: "" })} />
                      </FormField>
                      <Button type="button" variant="outline" size="icon" aria-label={`Scan barcode for item ${index + 1}`}
                        onClick={() => setScanItem(index)}><Camera size={16} /></Button>
                      <Button type="button" variant="ghost" size="icon" disabled={lines.length === 1} aria-label={`Remove item ${index + 1}`}
                        onClick={() => {
                          draft.set("lines", lines.filter((_, row) => row !== index));
                          setInvalidItem(null);
                          setError("");
                        }}>
                        <Trash2 size={16} />
                      </Button>
                    </div>
                    {product && (
                      <p className="text-sm text-ink-muted">
                        On hand <strong>{formatQuantity(product.stockQuantity)} {product.baseUnit}</strong>
                        {added > 0 && Number.isFinite(added) && <> · Receiving <strong>{formatQuantity(added)} {product.baseUnit}</strong></>}
                      </p>
                    )}
                    {isNew && <p className="text-sm text-ink-muted">New product · Enter a selling price to add it to Stock.</p>}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <FormField label="Quantity" htmlFor={`${rowId}-qty`}>
                        <Input id={`${rowId}-qty`} data-after-choice={`${rowId}-product`} type="number" inputMode="decimal" min="0" step="any"
                          value={line.quantity} onChange={(event) => setLine(index, { quantity: event.target.value })}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                            if (event.repeat) { event.preventDefault(); return; }
                            event.preventDefault();
                            if (checkItem(line, index)) addItem();
                          }} />
                      </FormField>
                      <FormField label="Unit" htmlFor={`${rowId}-unit`}>
                        {product ? (
                          <NativeSelect id={`${rowId}-unit`} value={line.unit || product.baseUnit} className="h-10 w-full rounded-xl border border-control-border bg-surface px-3"
                            onChange={(event) => setLine(index, { unit: event.target.value })}>
                            <option value={product.baseUnit}>{product.baseUnit}</option>
                            {product.units.map((unit) => <option key={unit.id} value={unit.name}>{unit.name} (×{unit.factor})</option>)}
                          </NativeSelect>
                        ) : <ChoiceInput id={`${rowId}-unit`} value={line.unit || "pcs"} options={BASE_UNITS} onChange={(unit) => setLine(index, { unit })} />}
                      </FormField>
                      {isNew && (
                        <FormField label="Retail per unit (Rs.)" htmlFor={`${rowId}-retail`}>
                          <Input id={`${rowId}-retail`} type="number" min="0" step="0.01" value={line.retail} onChange={(event) => setLine(index, { retail: event.target.value })} />
                        </FormField>
                      )}
                    </div>
                    {invalidItem === index && <p role="alert" className="text-sm text-destructive">{error}</p>}
                    {(product || isNew) && (
                      <details open={line.cost.trim() ? true : undefined} className="text-sm">
                        <summary className="cursor-pointer py-1 text-ink-muted">
                          {line.cost.trim() ? `Purchase cost · ${formatNPR(Number(line.cost))}` : "Add purchase cost"}
                        </summary>
                        <FormField className="mt-2 sm:max-w-xs" label="Total cost for this item (Rs.)" htmlFor={`${rowId}-cost`}
                          hint={supplierId ? "This amount is added to the supplier balance." : "Used to calculate stock cost. Choose a supplier to track what you owe."}>
                          <Input id={`${rowId}-cost`} type="number" inputMode="decimal" min="0" step="0.01" value={line.cost}
                            onChange={(event) => setLine(index, { cost: event.target.value })} />
                        </FormField>
                      </details>
                    )}
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" disabled={activeLines.length >= MAX_ITEMS} onClick={addItem}><Plus size={16} /> Add item</Button>
                <span className="hidden text-xs text-ink-muted sm:inline">Press Enter in Quantity to add the next item.</span>
              </div>
            </div>
            <div className="rounded-xl border border-border p-3">
              <Button type="button" variant="ghost" aria-expanded={showBillDetails} aria-controls={`${id}-bill-details`}
                onClick={() => setShowBillDetails(!showBillDetails)}>
                Supplier &amp; bill details{supplierId ? " · supplier selected" : " (optional)"}
              </Button>
              <div id={`${id}-bill-details`} hidden={!showBillDetails}>
                <div className="space-y-3 pt-3">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 basis-56 flex-1">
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
                </div>
              </div>
            </div>
          </fieldset>
          {!supplierId && hasBillDetails && <p className="text-sm text-ink-muted">Choose a supplier to save the bill details.</p>}
          {canEstimateAnyCost && (
            <label className="flex items-start gap-2 rounded-lg border border-border p-2.5 text-sm">
              <input type="checkbox" checked={useCurrentCost === true} disabled={saving} className="mt-0.5 size-4 shrink-0 accent-brand"
                onChange={(event) => draft.set("useCurrentCost", event.target.checked)} />
              <span>
                <strong>Use existing stock costs as estimates</strong>
                <span className="block text-xs text-ink-muted">Applies to items with a known stock cost and a blank purchase cost. Estimates appear in Stock History and don’t add to the supplier balance.</span>
              </span>
            </label>
          )}
          {unknownCosts && (
            <p className="rounded-lg border border-status-warning-border bg-status-warning-bg p-2.5 text-sm text-status-warning-text">
              Items saved without a purchase cost stay in Stock, but sales are paused until their cost is entered.
            </p>
          )}
          {error && invalidItem === null && <p role="alert" className="text-destructive">{error}</p>}
          </div>
          <DialogFooter showCloseButton={!saving} className="bulk-entry-footer">
            <span className="self-center text-sm text-ink-muted sm:mr-auto">{itemCount} {itemCount === 1 ? "item" : "items"} to receive</span>
            <Button type="submit" aria-busy={saving} disabled={saving || !activeLines.length || (!supplierId && hasBillDetails)}>
              {saving ? "Saving…" : supplierId ? "Save stock and bill" : "Save stock"}
            </Button>
          </DialogFooter>
        </form>
        {scanItem !== null && (
          <ScanDialog open onOpenChange={(open) => { if (!open) setScanItem(null); }} onDetected={(code) => {
            const product = productByBarcode.get(code);
            if (product) {
              const name = names.find((option) => productByName.get(option)?.id === product.id) ?? product.name;
              setLine(scanItem, { name, unit: "" });
              requestAnimationFrame(() => document.getElementById(`${id}-${scanItem}-qty`)?.focus());
            } else {
              toast.error("Barcode not found. Add the product to Stock with this barcode first.");
            }
            setScanItem(null);
          }} />
        )}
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
