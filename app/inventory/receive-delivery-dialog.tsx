"use client";

import { NativeSelect } from "@/components/ui/native-select";
import type { BooksAction } from "@/components/use-books-action";

import { useId, useMemo, useRef, useState } from "react";
import { Camera, Plus, ScanLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { receiveStock } from "@/actions/shop-actions";
import ScanBillDialog from "@/app/bills/scan-bill-dialog";
import ScanDialog from "@/app/scan-dialog";
import SupplierPicker from "@/app/supplier-picker";
import { FormField } from "@/components/form-field";
import { useLanguage } from "@/components/language";
import { Button } from "@/components/ui/button";
import { ChoiceInput } from "@/components/ui/choice-input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InfoTip } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { packUse, sellingUnits, requiresWholeQuantity, catalogSellingRate } from "@/lib/selling-units";
import { BASE_UNITS } from "@/lib/constants";
import { newOperationId } from "@/lib/operation-id";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import type { ProductCardData, SupplierOption } from "@/lib/types";
import { parseVatQr } from "@/lib/vat-qr";

const emptyLine = { name: "", quantity: "", unit: "", cost: "", retail: "", sellingUnit: "", packSize: "" };
const emptyDraft = { supplierId: "", number: "", raw: "", total: "", date: "", paid: "", lines: [emptyLine], operationId: "" };
type DeliveryDraft = typeof emptyDraft & { costMode?: "line" | "pack" };
const MAX_ITEMS = 50;

export type ReceiptOrder = {
  id: string;
  supplierId: string;
  lines: { productId: string; remaining: number; unitName: string; unitFactor: number }[];
};

function hasItemDetails(line: typeof emptyLine) {
  return Object.values(line).some((value) => value?.trim());
}

export function ReceiveDeliveryDialog({ products, suppliers, initialProduct, initialQuantity, initialUnit, order, run, onClose, onSaved }: {
  products: ProductCardData[];
  initialProduct?: ProductCardData;
  initialQuantity?: number;
  initialUnit?: string;
  suppliers: SupplierOption[];
  order?: ReceiptOrder;
  /** Carrying a cost means the shop now owes the vendor, so saving waits for
   *  the owner's PIN — this answers that refusal with the shared prompt. */
  run: BooksAction;
  onClose: () => void;
  onSaved: () => void;
}) {
  const id = useId();
  const { t } = useLanguage();
  const { nameCounts, productByName, productByBarcode, names } = useMemo(() => {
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
    const productByBarcode = new Map(products.flatMap((product) => product.barcode ? [[product.barcode, product] as const] : []));
    return { nameCounts, productByName, productByBarcode, names: [...productByName.keys()] };
  }, [products]);
  const receivingUnits = initialProduct ? [{ name: initialProduct.baseUnit, factor: 1 }, ...initialProduct.units] : [];
  const chosenUnit = receivingUnits.find((unit) => unit.name === initialUnit)?.name
    ?? initialProduct?.units.find((unit) => packUse(unit) === "PURCHASE")?.name
    ?? initialProduct?.units.find((unit) => unit.factor >= 1)?.name
    ?? (initialProduct ? sellingUnits(initialProduct)[0]?.name : undefined)
    ?? initialProduct?.baseUnit ?? "";
  const orderedLines = new Map(order?.lines.map((line) => [line.productId, line]));
  const orderRows = [...productByName].flatMap(([name, product]) => {
    const line = orderedLines.get(product.id);
    if (!line || line.remaining <= 0) return [];
    return [{ ...emptyLine, name, unit: line.unitName || product.baseUnit }];
  });
  const initial: DeliveryDraft = order ? {
    ...emptyDraft, supplierId: order.supplierId, lines: orderRows.slice(0, MAX_ITEMS),
  } : initialProduct ? { ...emptyDraft,
    supplierId: initialProduct.supplierId ?? "",
    lines: [{ ...emptyLine,
      name: [...productByName].find(([, product]) => product.id === initialProduct.id)?.[0] ?? initialProduct.name,
      unit: chosenUnit,
      quantity: initialQuantity ? String(initialQuantity) : "",
    }],
  } : emptyDraft;
  const draft = useEntryDraft<DeliveryDraft>(order ? `receive-order:${order.id}` : initialProduct ? `receive-delivery:${initialProduct.id}` : "receive-delivery", initial);
  const { supplierId, number, raw, total, lines, operationId } = draft.value;
  const [scan, setScan] = useState(false);
  const [scanItem, setScanItem] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState("");
  const [invalidItem, setInvalidItem] = useState<number | null>(null);
  const [addedSuppliers, setAddedSuppliers] = useState<SupplierOption[]>([]);
  const qr = raw ? parseVatQr(raw).fields : null;
  const hasBillDetails = Boolean(number.trim() || raw || total.trim());
  function isActive(line: typeof emptyLine) {
    const product = findProduct(line.name);
    if (product && orderedLines.has(product.id) && !line.quantity.trim() && !line.cost.trim() && !line.retail.trim()) return false;
    return hasItemDetails(line);
  }
  const activeLines = lines.filter(isActive);
  const itemCount = activeLines.filter((line) => line.name.trim() && Number(line.quantity) > 0).length;

  function findProduct(value: string) {
    const name = value.trim().toLowerCase();
    return productByName.get(value.trim()) ?? productByBarcode.get(value.trim()) ?? products.find((item) =>
      nameCounts.get(name) === 1 && item.name.toLowerCase() === name);
  }

  const costMode = draft.value.costMode ?? "line";
  function itemCost(line: typeof emptyLine) {
    return round2(Number(line.cost) * (costMode === "pack" ? Number(line.quantity) : 1));
  }

  const lineTotal = round2(activeLines.reduce((sum, line) => sum + (itemCost(line) || 0), 0));

  function setLine(index: number, change: Partial<typeof emptyLine>) {
    draft.update((current) => ({ ...current, lines: current.lines.map((line, row) => index === row ? { ...line, ...change } : line) }));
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

  function checkItem(line: typeof emptyLine, index: number, checkPrice = true) {
    const product = findProduct(line.name);
    const field = !line.name.trim() ? "product" :
      !Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0 ||
      (requiresWholeQuantity(line.unit || product?.baseUnit || "packet") && !Number.isSafeInteger(Number(line.quantity))) ? "qty" :
      !product && line.sellingUnit && (!Number.isSafeInteger(Number(line.packSize)) || Number(line.packSize) < 2 ||
        line.sellingUnit.toLowerCase() === (line.unit || "packet").toLowerCase()) ? "pack-size" :
      checkPrice && (!product || line.retail.trim()) && !(Number(line.retail) > 0) ? "retail" : null;
    if (field === null) return true;
    setInvalidItem(index);
    setError(field === "product" ? "Choose or enter a product." : field === "qty" ?
      "Enter a positive quantity using whole packs." : field === "pack-size" ? "Choose a different selling pack and enter how many come in one buying pack." : "Enter a positive selling price.");
    document.getElementById(`${id}-${index}-${field}`)?.focus();
    return false;
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (savingRef.current || !activeLines.length || !supplierId) return;
    setError("");
    setInvalidItem(null);
    if (lines.some((line, index) => isActive(line) && !checkItem(line, index))) return;
    const missingCost = lines.findIndex(line => isActive(line) && (!Number.isFinite(itemCost(line)) || itemCost(line) <= 0));
    if (missingCost !== -1) {
      setInvalidItem(missingCost);
      setError(t("Enter the purchase cost, including VAT and bill charges.", "भ्याट र बिल शुल्कसहित खरिद लागत लेख्नुहोस्।"));
      document.getElementById(`${id}-${missingCost}-cost`)?.focus();
      return;
    }
    if (total.trim() && Math.abs(Number(total) - lineTotal) > 0.01) return setError("Item costs must add up to the bill total.");
    if (Number(draft.value.paid) > lineTotal) return setError("Amount paid cannot exceed the bill total.");
    const attemptId = operationId || newOperationId();
    draft.set("operationId", attemptId);
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await run(() => receiveStock(activeLines.map((line) => {
        const product = findProduct(line.name);
        const sellingPack = product && (sellingUnits(product).find((unit) => unit.name === line.sellingUnit) ?? sellingUnits(product)[0]);
        return {
          name: product?.name ?? line.name,
          productId: product?.id,
          quantity: Number(line.quantity),
          unitName: line.unit || product?.baseUnit || "packet",
          baseUnit: !product && line.sellingUnit ? line.sellingUnit : line.unit || "packet",
          buyingPackSize: !product && line.sellingUnit ? Number(line.packSize) : undefined,
          sellingPrice: line.retail ? Number(line.retail) : undefined,
          sellingUnitName: sellingPack?.name,
          sellingUnitFactor: sellingPack?.factor,
          costTotal: itemCost(line),
        };
      }), {
        supplierId,
        supplierBillNo: number,
        bill: { operationId: attemptId, raw, total: total.trim() ? Number(total) : undefined, date: draft.value.date || undefined },
        paidAmount: Number(draft.value.paid) || 0,
        supplierOrderId: order?.id,
      }));
      if (!result.ok) return setError(result.error);
      draft.clear(initial);
      toast.success(supplierId ? "Stock and purchase bill saved." : "Stock received. See Stock history for the receipt.");
      onSaved();
      onClose();
    } catch {
      setError("Couldn’t confirm the save. Retry to check the same delivery.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent glance="workspace" className="purchase-entry-dialog">
        <form className="bulk-entry-workspace" onSubmit={save}>
          <DialogHeader className="bulk-entry-header">
            <DialogTitle>{t("Record a purchase bill", "खरिद बिल दर्ता")}</DialogTitle>
            <DialogDescription>{t("Saving receives these goods and records what you owe the supplier.", "सुरक्षित गर्दा सामान स्टकमा थपिन्छ र सप्लायरलाई तिर्न बाँकी रकम दर्ता हुन्छ।")}</DialogDescription>
          </DialogHeader>
          <div className="delivery-entry-body">
          {draft.saved && <Button type="button" variant="outline" onClick={() => {
            draft.resume();
          }}>Continue draft</Button>}
          <fieldset disabled={saving} className="min-w-0 space-y-5">
            <div className="border-b border-border pb-4">
              <div id={`${id}-bill-details`}>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 basis-56 flex-1">
                      {order ? <p className="py-2 text-sm"><span className="mr-2 text-ink-muted">Supplier</span><strong>{suppliers.find((supplier) => supplier.id === order.supplierId)?.name}</strong></p> : <SupplierPicker
                        suppliers={[...suppliers, ...addedSuppliers.filter((added) => !suppliers.some((supplier) => supplier.id === added.id))]}
                        selectedId={supplierId}
                        onSelect={(value) => draft.set("supplierId", value ?? "")}
                        onSupplierCreated={(supplier) => setAddedSuppliers((previous) => [...previous, supplier])}
                        label="Choose supplier"
                      />}
                    </div>
                    <Button type="button" variant="outline" onClick={() => setScan(true)}><ScanLine size={16} /> Scan bill QR</Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="Supplier bill number" htmlFor={`${id}-number`}>
                      <Input id={`${id}-number`} required value={number} onChange={(event) => draft.set("number", event.target.value)} />
                    </FormField>
                    <FormField label="Bill total (Rs.)" htmlFor={`${id}-total`}>
                      <Input id={`${id}-total`} type="number" min="0" step="0.01" value={total}
                        placeholder="Use sum of line costs" onChange={(event) => draft.set("total", event.target.value)} />
                    </FormField>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="Bill date (AD)" htmlFor={`${id}-date`}><Input id={`${id}-date`} type="date" value={draft.value.date} onChange={(event) => draft.set("date", event.target.value)} /></FormField>
                  </div>

                  {raw && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-muted p-3 text-sm">
                      <span>{[qr?.vendorName, qr?.vendorPan && `PAN ${qr.vendorPan}`, qr?.billDateBs || qr?.billDateAd,
                        qr?.vatAmount !== undefined && `VAT ${formatNPR(qr.vatAmount)}`].filter(Boolean).join(" · ") || "QR captured. Check the bill number and total."}</span>
                      <InfoTip label="View scanned QR text"><pre className="whitespace-pre-wrap break-all">{raw}</pre></InfoTip>
                      <Button type="button" variant="ghost" size="sm" onClick={() => draft.set("raw", "")}>Remove QR</Button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Items received</h3>
                <label className="flex items-center gap-2 text-sm text-ink-muted">
                  Costs on invoice
                  <NativeSelect value={costMode} onChange={(event) => {
                    const next = event.target.value === "pack" ? "pack" : "line";
                    draft.update((current) => ({
                      ...current, costMode: next,
                      lines: current.lines.map((line) => {
                        const qty = Number(line.quantity);
                        if (!line.cost || !(qty > 0) || !Number.isFinite(qty)) return line;
                        const total = itemCost(line);
                        return { ...line, cost: String(next === "pack" ? total / qty : total) };
                      }),
                    }));
                  }}>
                    <option value="line">Line total</option>
                    <option value="pack">Per buying pack</option>
                  </NativeSelect>
                </label>
              </div>

              {order && <p className="text-sm text-ink-muted">Enter only what arrived on this invoice. Leave quantity and cost blank for items still due.{orderRows.length > MAX_ITEMS && " Up to 50 lines can be received on an invoice."}</p>}
              {lines.map((line, index) => {
                const product = findProduct(line.name);
                const ordered = product && orderedLines.get(product.id);
                const pack = ordered?.unitName && ordered.unitName === line.unit
                  ? { factor: ordered.unitFactor }
                  : product?.units.find((unit) => unit.name === line.unit);
                const baseFactor = !product && line.sellingUnit ? Number(line.packSize) : 1;
                const added = Number(line.quantity) * (pack?.factor ?? baseFactor);
                const isNew = !product && Boolean(line.name.trim());
                const saleUnits = product ? sellingUnits(product) : [];
                const saleUnit = saleUnits.find((unit) => unit.name === line.sellingUnit) ?? saleUnits[0];
                const currentPrice = product && saleUnit ? catalogSellingRate(product, saleUnit.name) : 0;
                const proposedPrice = line.retail.trim() ? Number(line.retail) : currentPrice;
                const costPerSellingPack = added > 0 ? itemCost(line) / added * (saleUnit?.factor ?? 1) : 0;
                const belowCost = costPerSellingPack > 0 && proposedPrice > 0 && proposedPrice < round2(costPerSellingPack);
                const rowId = `${id}-${index}`;
                return (
                  <div key={index} className="min-w-0 space-y-3 border-b border-border-subtle pb-4">
                    <div className="flex items-end gap-2">
                      <FormField className="min-w-0 flex-1" label={`Product ${index + 1}`} htmlFor={`${rowId}-product`}>
                        <ChoiceInput id={`${rowId}-product`} value={line.name} options={names}
                          placeholder="Search name or barcode"
                          matchesOption={(option, term) => Boolean(productByName.get(option)?.barcode?.includes(term))}
                          onChange={(name) => setLine(index, { name, unit: "", retail: "", sellingUnit: "", packSize: "" })} />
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
                        {ordered && <>Due <strong>{formatQuantity(ordered.remaining / (ordered.unitFactor || 1))} {ordered.unitName || product.baseUnit}</strong> · </>}
                        On hand <strong>{formatQuantity(product.stockQuantity)} {product.baseUnit}</strong>
                        {added > 0 && Number.isFinite(added) && <> · Receiving <strong>{formatQuantity(added)} {product.baseUnit}</strong></>}
                      </p>
                    )}
                    {product && added > 0 && Number.isFinite(added) && <p className="text-sm font-medium">
                      {t("Stock after saving", "सुरक्षित गरेपछि स्टक")}: <strong>{formatQuantity(product.stockQuantity + added)} {product.baseUnit}</strong>
                    </p>}
                    {isNew && <p className="text-xs text-ink-muted">New product · Added to Stock on save</p>}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <FormField label="Quantity" htmlFor={`${rowId}-qty`}>
                        <Input id={`${rowId}-qty`} data-after-choice={`${rowId}-product`} type="number" inputMode={requiresWholeQuantity(line.unit || product?.baseUnit || "packet") ? "numeric" : "decimal"} min="0" step={requiresWholeQuantity(line.unit || product?.baseUnit || "packet") ? "1" : "any"}
                          value={line.quantity} onChange={(event) => setLine(index, { quantity: event.target.value })}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                            if (event.repeat) { event.preventDefault(); return; }
                            event.preventDefault();
                            if (checkItem(line, index, false)) document.getElementById(`${rowId}-cost`)?.focus();
                          }} />
                      </FormField>
                      <FormField label="Buying pack" htmlFor={`${rowId}-unit`}>
                        {product ? (
                          <NativeSelect id={`${rowId}-unit`} value={line.unit || product.baseUnit} className="h-10 w-full rounded-xl border border-control-border bg-surface px-3"
                            onChange={(event) => setLine(index, { unit: event.target.value })}>
                            <option value={product.baseUnit}>{product.baseUnit}</option>
                            {ordered?.unitName && ordered.unitName !== product.baseUnit && <option value={ordered.unitName}>{ordered.unitName} (×{ordered.unitFactor}, ordered)</option>}
                            {product.units.filter((unit) => unit.name !== ordered?.unitName).map((unit) => <option key={unit.id} value={unit.name}>{unit.name} (×{unit.factor})</option>)}
                          </NativeSelect>
                        ) : <ChoiceInput id={`${rowId}-unit`} value={line.unit || "packet"} options={BASE_UNITS} onChange={(unit) => setLine(index, { unit })} />}
                      </FormField>
                      {(product || isNew) && (
                        <FormField className="col-span-2 sm:col-span-1" label={costMode === "pack" ? "Cost per buying pack (Rs.)" : "Total cost for this item (Rs.)"} htmlFor={`${rowId}-cost`}>
                          <Input id={`${rowId}-cost`} type="number" inputMode="decimal" min="0" step={costMode === "pack" ? "any" : "0.01"} value={line.cost}
                            onChange={(event) => setLine(index, { cost: event.target.value })}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                              event.preventDefault();
                              if (event.repeat || !checkItem(line, index, false)) return;
                              if (!(Number(line.cost) > 0)) {
                                setInvalidItem(index);
                                setError("Enter the total cost for this item.");
                                return;
                              }
                              if (isNew && !line.retail.trim()) {
                                document.getElementById(`${rowId}-retail`)?.focus();
                              } else if (order && index + 1 < lines.length) {
                                document.getElementById(`${id}-${index + 1}-qty`)?.focus();
                              } else {
                                addItem();
                              }
                            }} />
                        </FormField>
                      )}
                    </div>
                    {invalidItem === index && <p role="alert" className="text-sm text-destructive">{error}</p>}
                    {isNew && <details className="text-sm">
                      <summary className="cursor-pointer text-brand-ink">Sell in a smaller pack</summary>
                      <div className="mt-2 grid grid-cols-2 gap-3">
                        <FormField label="Selling pack" htmlFor={`${rowId}-smaller-pack`}>
                          <NativeSelect id={`${rowId}-smaller-pack`} value={line.sellingUnit || ""}
                            onChange={(event) => setLine(index, { sellingUnit: event.target.value, retail: "" })}>
                            <option value="">Same as buying pack</option>
                            {BASE_UNITS.filter((name) => name.toLowerCase() !== (line.unit || "packet").toLowerCase())
                              .map((name) => <option key={name}>{name}</option>)}
                          </NativeSelect>
                        </FormField>
                        {line.sellingUnit && <FormField label="Per buying pack" htmlFor={`${rowId}-pack-size`}>
                          <Input id={`${rowId}-pack-size`} type="number" inputMode="numeric" min="2"
                            value={line.packSize ?? ""} onChange={(event) => setLine(index, { packSize: event.target.value })} />
                        </FormField>}
                      </div>
                      {line.sellingUnit && added > 0 && <p className="mt-2 text-xs text-ink-muted">{formatQuantity(added)} {line.sellingUnit} will be added to Stock.</p>}
                    </details>}
                    {(isNew || saleUnit) && (
                      <div className="space-y-2">
                        <FormField className="sm:max-w-xs" label={isNew && !line.sellingUnit ? "Selling price / pack (Rs.)" : `Selling price per ${saleUnit?.name ?? line.sellingUnit} (Rs.)`} htmlFor={`${rowId}-retail`}>
                          <Input id={`${rowId}-retail`} type="number" inputMode="decimal" min="0" step="0.01"
                            value={line.retail} placeholder={currentPrice > 0 ? String(currentPrice) : "0.00"}
                            onChange={(event) => setLine(index, { retail: event.target.value })} />
                        </FormField>
                        {saleUnits.length > 1 && <label className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                          Selling pack
                          <NativeSelect value={saleUnit?.name} onChange={(event) => setLine(index, { sellingUnit: event.target.value, retail: "" })}>
                            {saleUnits.map((unit) => <option key={unit.name} value={unit.name}>{unit.name}</option>)}
                          </NativeSelect>
                        </label>}
                        {saleUnit && <p className="text-xs text-ink-muted">Leave blank to keep the current selling price.</p>}
                        {belowCost && <p className="text-sm text-status-warning-text">This is below this delivery’s cost of {formatNPR(round2(costPerSellingPack))} per {saleUnit?.name ?? (line.sellingUnit || line.unit || "packet")}.</p>}
                      </div>
                    )}
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" disabled={lines.length >= MAX_ITEMS} onClick={addItem}><Plus size={16} /> Add item</Button>
                <span className="hidden text-xs text-ink-muted sm:inline">Enter moves from quantity to cost, then to the next item.</span>
              </div>
            </div>

            <section className="space-y-3" aria-labelledby={`${id}-payment`}>
              <h3 id={`${id}-payment`} className="font-semibold">{t("Supplier payment", "सप्लायरलाई भुक्तानी")}</h3>
              <FormField className="sm:max-w-xs" label={t("Paid now (Rs.)", "अहिले तिरेको (रु.)")} htmlFor={`${id}-paid`} hint={t("Leave zero for a credit purchase.", "उधारो खरिदमा शून्य राख्नुहोस्।")}><Input id={`${id}-paid`} type="number" min="0" max={lineTotal} step="0.01" value={draft.value.paid} placeholder="0.00" onChange={(event) => draft.set("paid", event.target.value)} /></FormField>
              {total.trim() && <p role="status" className="text-sm font-medium">{Math.abs(Number(total) - lineTotal) <= 0.01 ? t("Item costs match the invoice.", "सामानको लागत बिलसँग मिल्यो।") : `${t("Invoice difference", "बिलसँगको फरक")}: ${formatNPR(round2(Number(total) - lineTotal))}`}</p>}
            </section>
          </fieldset>
          {!supplierId && hasBillDetails && <p className="text-sm text-ink-muted">Choose a supplier to save the bill details.</p>}
          {error && invalidItem === null && <p role="alert" className="text-destructive">{error}</p>}
          </div>
          <DialogFooter showCloseButton={!saving} className="bulk-entry-footer">
            <div className="text-sm text-ink-muted sm:mr-auto">
              <strong className="text-ink">{formatNPR(lineTotal)}</strong> total
              {itemCount > 0 && <> · {t("Owed to supplier", "सप्लायरलाई तिर्न बाँकी")} {formatNPR(Math.max(0, lineTotal - (Number(draft.value.paid) || 0)))}</>}
            </div>
            <Button type="submit" aria-busy={saving} disabled={saving || !activeLines.length || !supplierId}>
              {saving ? t("Saving…", "सुरक्षित हुँदैछ…") : t("Save purchase & receive stock", "खरिद सुरक्षित गरी स्टक थप्नुहोस्")}
            </Button>
          </DialogFooter>
        </form>
        {scanItem !== null && (
          <ScanDialog open onOpenChange={(open) => { if (!open) setScanItem(null); }} onDetected={(code) => {
            const product = productByBarcode.get(code);
            if (product) {
              const name = names.find((option) => productByName.get(option)?.id === product.id) ?? product.name;
              setLine(scanItem, { name, unit: "", retail: "", sellingUnit: "", packSize: "" });
              requestAnimationFrame(() => document.getElementById(`${id}-${scanItem}-qty`)?.focus());
            } else {
              toast.error(t("Barcode not found. Add the product to Stock with this barcode first.", "बारकोड भेटिएन। पहिले यो बारकोडसहित सामान स्टकमा थप्नुहोस्।"));
            }
            setScanItem(null);
          }} />
        )}
        <ScanBillDialog allowPhotoAttachment={false} open={scan} onOpenChange={setScan} onCaptured={(text) => {
          const result = parseVatQr(text);
          if (result.kind === "payment") {
            toast.error(t("Scan the invoice QR printed on the bill.", "बिलमा छापिएको इनभ्वाइस QR स्क्यान गर्नुहोस्।"));
            setScan(false);
            return;
          }
          const supplier = suppliers.find((item) => item.name.toLowerCase() === result.fields.vendorName?.toLowerCase());
          draft.update((current) => ({ ...current, raw: text, number: result.fields.billNumber ?? current.number,
            total: result.fields.totalAmount?.toString() ?? current.total, supplierId: current.supplierId || supplier?.id || "" }));
          setScan(false);
        }} />
      </DialogContent>
    </Dialog>
  );
}
