"use client";

import { catalogSellingRate, sellingUnits } from "@/lib/selling-units";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useId, useMemo, useRef, useState } from "react";
import { BadgePercent, IndianRupee, Loader2, Minus, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Segmented, SegmentedItem } from "@/components/ui/chip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField, parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import type { BillDiscount, CustomerOption, ProductCardData, ReportRowData } from "@/lib/types";
import { formatNPR, round2 } from "@/lib/format";
import { receiptLabel } from "@/lib/bill-number";
import { useLanguage } from "@/components/language";
import { editTransaction } from "@/actions/shop-actions";
import type { BooksAction } from "@/components/use-books-action";
import CustomerPicker from "../customer-picker";

/** Safe numeric coercion using the parse helper — 0 for invalid/empty input. */
function num(s: string): number {
  const r = parseOptionalNumber(s);
  return "error" in r || r.value === null ? 0 : r.value;
}

/** Per-line rate per base unit, for the ledger — mirrors the counter's math,
 *  kept at full precision so round2(rate × qty) charges what was shown. */
function lineUnitPrice(rate: number, factor: number): number {
  return factor === 1 ? round2(rate) : rate / factor;
}

/**
 * One editable line of a saved bill, faithfully restored from what was actually
 * charged (the rate on the bill is the contract) rather than today's shelf.
 */
type LineDraft = {
  productId: string;
  name: string;
  baseUnit: string;
  unitName: string;
  factor: number;
  /** Rate per unitName exactly as billed — freely editable, reset to shelf price with one tap. */
  rate: number;
  /** Quantity in unitName. */
  quantity: number;
  soldBase: number; // original base units on the bill — sets the stock ceiling
};

type DiscountKind = "none" | "flat" | "percent";

function unitOptions(product: ProductCardData) {
  return [{ name: product.baseUnit, factor: 1 }, ...product.units.map((u) => ({ name: u.name, factor: u.factor }))];
}

/**
 * Fixes a wrongly-entered bill IN PLACE (same receipt number): edit the
 * quantities / rates / units / customer / bill discount, and
 * the action reverses the original lines and re-writes the record, adjusting
 * stock and khata by the exact deltas — a cleaner story than void + re-ring-up,
 * and nothing is lost.
 */
type EditBillProps = {
  open: boolean;
  bill: ReportRowData | null;
  products: ProductCardData[];
  customers: CustomerOption[];
  onOpenChange: (next: boolean) => void;
  onSaved: () => void;
  run: BooksAction;
};

export default function EditBillDialog(props: EditBillProps) {
  if (!props.open || !props.bill) return null;
  return <EditBillForm key={props.bill.id} {...props} bill={props.bill} />;
}

function EditBillForm({
  open,
  bill,
  products,
  customers,
  onOpenChange,
  onSaved,
  run,
}: Omit<EditBillProps, "bill"> & { bill: ReportRowData }) {
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<{ discount?: string }>({});
  const discountAmountId = useId();
  const discountInputRef = useRef<HTMLInputElement>(null);

  const isWholesale = true;

  /** Numbers a corrected line turns into — shared by the sheet and the save. */
  function lineNumbers(l: LineDraft) {
    const subtotal = round2(l.quantity * l.rate);
    return { subtotal, baseQty: round2(l.quantity * l.factor) };
  }

  function initialForm() {
    const lines: LineDraft[] = [];
    for (const item of bill.items) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) continue;
      const options = unitOptions(product);
      const unit = options.find((u) => u.name === item.unitName) ?? options[0];
      const quantity = round2(item.quantity / unit.factor);
      // The rate stored on the bill (per base unit) back-converts to what the
      // customer saw per unitName — that's the contract being fixed, not today's price.
      const rate = round2(item.unitPrice * unit.factor);
      lines.push({
        productId: product.id,
        name: product.name,
        baseUnit: product.baseUnit,
        unitName: unit.name,
        factor: unit.factor,
        rate,
        quantity,
        soldBase: item.quantity,
      });
    }
    const gross = round2(bill.items.reduce((sum, item) => sum + item.subtotal, 0));
    const percent = gross > 0 ? (bill.discountAmount / gross) * 100 : 0;
    const roundedPercent = round2(percent);
    const proportional = roundedPercent > 0 && roundedPercent <= 100 && Math.abs(percent - roundedPercent) < 0.005;
    return {
      lines, customerId: bill.customerId,
      discountType: (bill.discountAmount <= 0 ? "none" : proportional ? "percent" : "flat") as DiscountKind,
      discountText: bill.discountAmount > 0 ? String(proportional ? roundedPercent : bill.discountAmount) : "",
      discountNote: bill.discountNote ?? "",
      cellDraft: null as { key: string; field: "qty" | "rate"; value: string } | null,
      version: JSON.stringify([bill.customerId, bill.discountAmount, bill.discountNote, bill.items]),
    };
  }
  const initial = initialForm();
  const draft = useEntryDraft(`edit-sale:${bill.id}`, initial);
  const { lines, customerId, discountType, discountText, discountNote, cellDraft } = draft.value;

  const grossTotal = useMemo(() => round2(lines.reduce((sum, l) => sum + lineNumbers(l).subtotal, 0)), [lines]);

  const discountAmount = useMemo(() => {
    if (discountType === "none") return 0;
    const raw = num(discountText);
    if (raw < 0) return 0;
    if (discountType === "percent") return round2((grossTotal * Math.min(raw, 100)) / 100);
    return Math.min(round2(raw), grossTotal);
  }, [discountType, discountText, grossTotal]);

  const newTotal = round2(grossTotal - discountAmount);
  const alreadyPaid = bill?.paidAmount ?? 0;
  const newPaid = Math.min(alreadyPaid, newTotal);
  const newDue = round2(newTotal - newPaid);
  // A bigger bill with money already collected means the rest goes on khata —
  // which needs a customer to owe it (the action enforces this; mirror it here
  // so the shop hears it before the save fails).
  const needsCustomerForDue = newDue > 0 && !customerId;
  const anyDraftInvalid =
    lines.length === 0 || needsCustomerForDue || lines.some((l) => !Number.isFinite(l.quantity) || l.quantity <= 0 || l.rate < 0);
  const overStockCount = lines.filter((l) => {
    const product = products.find((p) => p.id === l.productId);
    if (!product) return false;
    return lineNumbers(l).baseQty > product.stockQuantity + l.soldBase;
  }).length;

  function setLineQuantity(line: LineDraft, value: number) {
    draft.set("lines", (prev) => prev.map((l) => (l === line ? { ...l, quantity: value } : l)));
  }

  function setLineRate(line: LineDraft, rate: number) {
    const safe = Number.isFinite(rate) && rate >= 0 ? round2(rate) : 0;
    draft.set("lines", (prev) => prev.map((l) => (l === line ? { ...l, rate: safe } : l)));
  }

  function setLineUnit(line: LineDraft, unitName: string) {
    const product = products.find((p) => p.id === line.productId);
    if (!product) return;
    const target = unitOptions(product).find((u) => u.name === unitName);
    if (!target) return;
    draft.set("lines", (prev) =>
      prev.map((l) =>
        l === line
          ? {
              ...l,
              unitName: target.name,
              factor: target.factor,
              quantity: round2((l.quantity * l.factor) / target.factor),
              // Keep the same per-base rate — re-packaging a line shouldn't reprice it.
              rate: round2(lineUnitPrice(l.rate, l.factor) * target.factor),
            }
          : l,
      ),
    );
  }

  async function save() {
    if (!bill) return;
    if (needsCustomerForDue) {
      toast.error(t(`The corrected bill is ${formatNPR(newDue)} more than was paid — pick a customer so it goes on their khata.`, `सच्याइएको बिल तिरेको भन्दा ${formatNPR(newDue)} बढी भयो — ग्राहक छान्नुहोस् ताकि यो उधारोमा जाओस्।`));
      return;
    }
    if (anyDraftInvalid) {
      toast.error(t("Every line needs a quantity greater than zero.", "हरेक लाइनको मात्रा शून्यभन्दा बढी हुनुपर्छ।"));
      return;
    }
    if (overStockCount > 0) {
      toast.error(t("One or more lines go above what's available on the shelf — reduce the quantity.", "एक वा बढी लाइन स्टकमा भएकोभन्दा बढी छन् — मात्रा घटाउनुहोस्।"));
      return;
    }
    const dErr: { discount?: string } = {};
    let discountValue = 0;
    if (discountType !== "none" && discountText.trim() !== "") {
      const parsed = parseInputNumber(discountText);
      if ("error" in parsed) dErr.discount = parsed.error;
      else if (parsed.value < 0) dErr.discount = "Cannot be negative.";
      else if (discountType === "percent" && parsed.value > 100) dErr.discount = "Percent cannot exceed 100.";
      else discountValue = discountType === "percent" ? Math.min(parsed.value, 100) : parsed.value;
    }
    if (dErr.discount) {
      setErrors(dErr);
      requestAnimationFrame(() => discountInputRef.current?.focus());
      return;
    }
    setErrors({});
    setSubmitting(true);
    const discount: BillDiscount | null =
      discountType === "none" || discountAmount <= 0
        ? null
        : {
            type: discountType === "percent" ? "percent" : "flat",
            value: discountValue,
            note: discountNote.trim() || null,
          };
    const response = await run(
      () =>
        editTransaction({
          transactionId: bill.id,
          items: lines.map((l) => ({
            productId: l.productId,
            quantity: l.quantity,
            unitName: l.unitName,
            // The corrected rate travels to the ledger exactly as edited.
            unitPrice: lineUnitPrice(l.rate, l.factor),
          })),
          customerId: customerId,
          discount,
        }),
      {
        what: "Correcting this bill",
        onDone: (result) => {
          toast.success(
            `Bill #${receiptLabel(bill.billNumber, bill.id)} corrected — ${formatNPR(result.totalAmount)}${newDue > 0 ? `, ${formatNPR(newDue)} on khata` : " settled"}.`,
          );
          draft.clear(initial);
          onSaved();
        },
      },
    );
    setSubmitting(false);
    if (!response.ok && response.code !== "LOCKED") {
      toast.error(response.error);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!submitting) onOpenChange(next); }}>
      <DialogContent glance>
        <DialogHeader>
          <DialogTitle>{t("Edit bill", "बिल सच्याउनुहोस्")} #{bill ? receiptLabel(bill.billNumber, bill.id) : ""}</DialogTitle>
          <DialogDescription>
            Fix the lines below — the same receipt number is kept, and stock + khata adjust by exactly the difference.
            Rates start as they were charged; tap the ↺ next to a rate to use today&apos;s shelf price.
          </DialogDescription>
        </DialogHeader>
        {draft.saved?.version === initial.version && <Button variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

        {bill && (
          <div className="space-y-4">
            <FormField label={`Lines (selling price)`}>
              <div className="space-y-2">
                {lines.map((line) => {
                  const product = products.find((p) => p.id === line.productId);
                  const n = lineNumbers(line);
                  const ceiling = product ? product.stockQuantity + line.soldBase : Infinity;
                  const overCeiling = n.baseQty > ceiling;
                  const shelfRate = product ? catalogSellingRate(product, line.unitName, isWholesale ? "wholesale" : "retail") : line.rate;
                  const lineKey = `${line.productId}-${line.unitName}`;
                  const qtyValue = cellDraft?.key === lineKey && cellDraft.field === "qty" ? cellDraft.value : String(line.quantity);
                  const rateValue = cellDraft?.key === lineKey && cellDraft.field === "rate" ? cellDraft.value : String(line.rate);
                  const commit = () => draft.set("cellDraft", null);
                  return (
                    <div key={lineKey} className="rounded-lg border border-border/70 px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="min-w-0 truncate text-sm font-semibold text-foreground">{line.name}</p>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${line.name}`}
                          onClick={() => draft.set("lines", (prev) => prev.filter((l) => l !== line))}
                          className="text-muted-foreground/60 hover:text-status-danger-text"
                        >
                          <Trash2 size={15} />
                        </Button>
                      </div>
                      <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2 sm:grid sm:grid-cols-[auto_auto_minmax(0,1fr)_6.5rem] sm:gap-2">
                        <div className="shrink-0">
                          <span className="mb-1 block text-xs font-semibold tracking-wider text-ink-muted uppercase">Qty</span>
                          <div className="flex shrink-0 items-center rounded-lg border border-border bg-surface">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Decrease ${line.name}`}
                              onClick={() =>
                                setLineQuantity(line, line.quantity > 0 ? round2(line.quantity - 1) : 0)
                              }
                              className="size-9 rounded-l-lg text-ink-muted"
                            >
                              <Minus size={14} />
                            </Button>
                            <input
                              value={qtyValue}
                              inputMode="decimal"
                              aria-label={`Quantity of ${line.name} in ${line.unitName}`}
                              onChange={(e) => {
                                const raw = e.target.value;
                                draft.set("cellDraft", { key: lineKey, field: "qty", value: raw });
                                const value = num(raw);
                                if (value > 0) setLineQuantity(line, value);
                                else setLineQuantity(line, 0);
                              }}
                              onFocus={(e) => e.currentTarget.select()}
                              onBlur={commit}
                              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                              className="h-9 w-14 border-x border-border text-center text-sm font-semibold text-ink focus:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Increase ${line.name}`}
                              onClick={() => setLineQuantity(line, line.quantity + 1)}
                              className="size-9 rounded-r-lg text-ink-muted"
                            >
                              <Plus size={14} />
                            </Button>
                          </div>
                        </div>
                        <div className="w-28 shrink-0 sm:w-auto">
                          <span className="mb-1 block text-xs font-semibold tracking-wider text-ink-muted uppercase">Unit</span>
                          <Select value={line.unitName} onValueChange={(v) => v && setLineUnit(line, v)}>
                            <SelectTrigger size="sm" className="h-9 w-full gap-1 bg-surface" aria-label={`Unit for ${line.name}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {product && !isWholesale && !sellingUnits(product, "retail").some((unit) => unit.name === line.unitName) && (
                                <SelectItem value={line.unitName}>{line.unitName}</SelectItem>
                              )}
                              {product &&
                                sellingUnits(product, isWholesale ? "wholesale" : "retail").map((u) => (
                                   <SelectItem key={u.name} value={u.name}>
                                    {u.name}
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="min-w-[120px] flex-1 sm:min-w-0 sm:flex-initial">
                          <span className="mb-1 block truncate text-xs font-semibold tracking-wider text-ink-muted uppercase">
                            Rate / {line.unitName}
                          </span>
                          <div className="flex items-center gap-1">
                            <input
                              value={rateValue}
                              inputMode="decimal"
                              aria-label={`Rate for ${line.name} per ${line.unitName}`}
                              placeholder="rate"
                              onChange={(e) => {
                                const raw = e.target.value;
                                draft.set("cellDraft", { key: lineKey, field: "rate", value: raw });
                                const parsed = num(raw);
                                if (parsed >= 0) setLineRate(line, parsed);
                              }}
                              onFocus={(e) => e.currentTarget.select()}
                              onBlur={commit}
                              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                              className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-right text-sm font-bold text-ink tabular-nums focus:border-ring focus:outline-none"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Use shelf price for ${line.name}`}
                              title={`Shelf price: ${formatNPR(shelfRate)} per ${line.unitName}`}
                              onClick={() => setLineRate(line, round2(shelfRate))}
                              className="shrink-0 text-ink-muted hover:text-brand-ink"
                            >
                              <RotateCcw size={13} />
                            </Button>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-ink-muted">shelf {formatNPR(shelfRate)}</p>
                        </div>
                        <div className="min-w-[90px] text-right ml-auto sm:ml-0">
                          <span className="mb-1 block text-xs font-semibold tracking-wider text-ink-muted uppercase">Total</span>
                          <div className="text-sm font-bold text-foreground">{formatNPR(n.subtotal)}</div>
                          <div className="text-xs text-muted-foreground">
                            {line.factor !== 1 ? `= ${n.baseQty} ${line.baseUnit}` : `${line.unitName}`}
                            {overCeiling ? " • exceeds shelf!" : ""}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {lines.length === 0 && (
                  <p className="rounded-lg border border-border bg-muted/40 px-3 py-3 text-sm text-muted-foreground">
                    All lines removed — a bill needs at least one.
                  </p>
                )}
              </div>
            </FormField>

            <FormField label="Customer">
              <CustomerPicker
                customers={customers}
                selectedId={customerId}
                onSelect={(id) => draft.set("customerId", id)}
                allowClear
                label="Search or pick the customer"
                popoverWidth="100%"
              />
            </FormField>

            <FormField label="Bhaansi">
              <Segmented aria-label={t("Discount type", "छुटको प्रकार")} className="grid grid-cols-3">
                <SegmentedItem
                  type="button"
                  checked={discountType === "none"}
                  onClick={() => {
                    draft.set("discountType", "none");
                    draft.set("discountText", "");
                    setErrors({});
                  }}
                >
                  None
                </SegmentedItem>
                <SegmentedItem
                  type="button"
                  checked={discountType === "flat"}
                  onClick={() => {
                    draft.set("discountType", "flat");
                    setErrors({});
                  }}
                >
                  <IndianRupee size={15} /> Rs.
                </SegmentedItem>
                <SegmentedItem
                  type="button"
                  checked={discountType === "percent"}
                  onClick={() => {
                    draft.set("discountType", "percent");
                    setErrors({});
                  }}
                >
                  <BadgePercent size={15} /> %
                </SegmentedItem>
              </Segmented>
              {discountType !== "none" && (
                <div className="space-y-2">
                  <div className="flex items-end gap-2">
                    <FormField htmlFor={discountAmountId} error={errors.discount} label={discountType === "percent" ? "Discount percent" : "Discount in rupees"}>
                      <Input
                        id={discountAmountId}
                        ref={discountInputRef}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={discountType === "percent" ? 100 : undefined}
                        step="any"
                        value={discountText}
                        onChange={(e) => {
                          draft.set("discountText", e.target.value);
                          setErrors({});
                        }}
                        placeholder={discountType === "percent" ? "e.g. 5" : "e.g. 50"}
                      />
                    </FormField>
                    <span className="w-20 shrink-0 self-start pt-7 text-right text-xs font-semibold text-muted-foreground">
                      −{formatNPR(discountAmount)}
                    </span>
                  </div>
                  <Input
                    value={discountNote}
                    onChange={(e) => draft.set("discountNote", e.target.value)}
                    placeholder="Note (optional) — regular customer, damaged pack…"
                    aria-label={t("Discount note", "छुट टिप्पणी")}
                  />
                </div>
              )}
            </FormField>

            <div className="rounded-xl bg-primary p-4 text-sm text-primary-foreground">
              <div className="flex items-baseline justify-between">
                <span>New total</span>
                <span className="text-3xl font-bold">{formatNPR(newTotal)}</span>
              </div>
              <div className="mt-1 flex justify-between text-xs opacity-80">
                <span>Was paid on the original bill: {formatNPR(alreadyPaid)}</span>
                {newDue > 0 ? <span>{formatNPR(newDue)} on khata</span> : <span>settled</span>}
              </div>
              {newTotal < alreadyPaid && (
                <p className="mt-2 rounded-lg bg-primary-foreground/10 px-2 py-1.5 text-xs">
                  The bill is now smaller than the {formatNPR(alreadyPaid)} already received — the{" "}
                  {formatNPR(alreadyPaid - newTotal)} difference was settled separately.
                </p>
              )}
              {needsCustomerForDue && (
                <p className="mt-2 rounded-lg bg-status-danger-bg text-status-danger-text px-2 py-1.5 text-xs font-semibold">
                  The bill grew by {formatNPR(newDue)} over what was already paid — pick a customer above so the difference sits on their khata, or lower the bill.
                </p>
              )}
              {overStockCount > 0 && (
                <p className="mt-2 rounded-lg bg-status-danger-bg text-status-danger-text px-2 py-1.5 text-xs font-semibold">
                  A line goes above what&apos;s on the shelf after this correction — lower it before saving.
                </p>
              )}
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={save} disabled={submitting || anyDraftInvalid}>
                {submitting ? <Loader2 className="animate-spin" /> : <Save />} Save changes
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
