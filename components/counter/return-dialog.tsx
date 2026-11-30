"use client";

import { requiresWholeQuantity } from "@/lib/selling-units";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useEffect, useRef, useState } from "react";
import {
  RotateCcw,
  Search,
  Loader2,
  Banknote,
  BookUser,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatNPR, round2 } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { useLanguage } from "@/components/language";
import type { BooksAction } from "@/components/use-books-action";
import { searchReturnableBills, processReturn } from "@/actions/shop-actions";

import { newOperationId } from "@/lib/operation-id";
import type { ProcessReturnInput } from "@/lib/types";

const pendingKey = "kirana-pending-return-v1";
type PendingReturn = ProcessReturnInput & { operationId: string };

interface ReturnableBill {
  id: string;
  billNumber: string | null;
  createdAt: string;
  customerName: string | null;
  customerId: string | null;
  totalAmount: number;
  paymentStatus: string;
  items: {
    id: string;
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    unitName: string;
    returnUnitName?: string;
    returnUnitFactor?: number;
  }[];
}

interface ReturnSelection {
  basePrice?: number;
  factor?: number;
  unitName?: string;
  productId: string;
  quantity: number;
  maxQuantity: number;
  quantityText?: string;
  unitPrice: number;
  productName: string;
  restock: boolean;
}

function selectionFor(item: ReturnableBill["items"][number]): ReturnSelection {
  const factor = item.returnUnitFactor ?? 1;
  const unitName = item.returnUnitName ?? item.unitName;
  const available = item.quantity / factor;
  return {
    productId: item.productId, productName: item.productName,
    quantity: 0, maxQuantity: requiresWholeQuantity(unitName) ? Math.floor(available + 1e-9) : available,
    unitPrice: item.unitPrice * factor, basePrice: item.unitPrice, factor, unitName, restock: true,
  };
}

function returnLine(item: ReturnSelection) {
  const factor = item.factor ?? 1;
  return {
    productId: item.productId,
    quantity: round2(item.quantity * factor),
    unitPrice: item.basePrice ?? item.unitPrice / factor,
    restock: item.restock,
  };
}

function refundSubtotal(item: ReturnSelection) {
  const { quantity, unitPrice } = returnLine(item);
  return round2(quantity * unitPrice);
}

function invalidSelection(item: ReturnSelection, fallbackUnit = "packet"): boolean {
  return item.quantity < 0 || item.quantity > item.maxQuantity ||
    (requiresWholeQuantity(item.unitName ?? fallbackUnit) && !Number.isSafeInteger(item.quantity));
}

export function CounterReturnDialog({
  isOpen,
  initialBillId,
  run,
  onClose,
  onSuccess,
}: {
  isOpen: boolean;
  initialBillId?: string | null;
  /** A refund puts stock back and can move khata money, so it is owner-gated.
   *  This is what turns that refusal into the shared PIN prompt + retry. */
  run: BooksAction;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { lang, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [bills, setBills] = useState<ReturnableBill[]>([]);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const initial = {
    selectedBill: null as ReturnableBill | null, returnItems: {} as Record<string, ReturnSelection>,
    refundMethod: "CASH" as "CASH" | "KHATA", reason: "",
  };
  const draft = useEntryDraft("customer-return", initial);
  const { selectedBill, returnItems, refundMethod, reason } = draft.value;
  const [submitting, setSubmitting] = useState(false);

  const [pending, setPending] = useState<PendingReturn | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const sending = useRef(false);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(pendingKey);
      const saved = raw && JSON.parse(raw) as PendingReturn;
      if (saved && /^[a-f0-9]{32}$/.test(saved.operationId) && Array.isArray(saved.items)) {
        setPending(saved);
        setNeedsConfirmation(true);
      }
    } catch { /* The open dialog can still retry in memory. */ }
  }, []);

  function rememberPending(value: PendingReturn | null) {
    setPending(value);
    if (!value) setNeedsConfirmation(false);
    try {
      if (value) sessionStorage.setItem(pendingKey, JSON.stringify(value));
      else sessionStorage.removeItem(pendingKey);
    } catch { /* Keep the request in memory when storage is unavailable. */ }
  }

  async function handleSearch() {
    if (!searchQuery.trim() || searching) return;
    setSearching(true);
    setSearchError("");
    setBills([]);
    try {
      const res = await searchReturnableBills(searchQuery.trim());
      if (res.ok) {
        setBills(res.data);
        setSearched(true);
      } else {
        setSearchError(res.error);
      }
    } catch {
      setSearchError(t("Couldn’t search bills. Try again.", "बिल खोज्न सकिएन। फेरि प्रयास गर्नुहोस्।"));
    } finally {
      setSearching(false);
    }
  }

  function handleSelectBill(bill: ReturnableBill) {
    const selections: Record<string, ReturnSelection> = {};
    for (const item of bill.items) {
      selections[item.productId] = selectionFor(item);
    }
    draft.update({ selectedBill: bill, returnItems: selections, refundMethod: bill.customerId ? "KHATA" : "CASH", reason: "" });
  }

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery("");
    setBills([]);
    setSearched(false);
    setSearchError("");
    setSearching(Boolean(initialBillId));
    if (!initialBillId) return;

    let active = true;
    void searchReturnableBills(initialBillId).then((result) => {
      if (!active) return;
      const bill = result.ok ? result.data.find((candidate) => candidate.id === initialBillId) : null;
      if (bill) handleSelectBill(bill);
      else setSearchError(t("Couldn’t open that bill. Search for it below.", "बिल खोल्न सकिएन। तल खोज्नुहोस्।"));
    }).catch(() => {
      if (active) setSearchError(t("Couldn’t open that bill. Search for it below.", "बिल खोल्न सकिएन। तल खोज्नुहोस्।"));
    }).finally(() => {
      if (active) setSearching(false);
    });
    return () => { active = false; };
    // `t` is stable per language, so listing it costs nothing and keeps the
    // failure message from staying in the language the fetch started in.
    // handleSelectBill is deliberately absent: it is rebuilt every render, so
    // depending on it would re-run this fetch in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialBillId, t]);

  const selectedList = Object.values(returnItems).filter((item) => item.quantity > 0);
  const invalidQuantity = Object.values(returnItems).some((item) => invalidSelection(item,
    selectedBill?.items.find((line) => line.productId === item.productId)?.unitName));
  const totalRefund = round2(selectedList.reduce((sum, item) => sum + refundSubtotal(item), 0));

  async function handleSubmitReturn() {
    if (sending.current || (!pending && invalidQuantity)) return;
    if (!pending && selectedList.length === 0) {
      toast.error(t("Select at least one item to return.", "फिर्ता गर्ने सामान छान्नुहोस्।"));
      return;
    }
    const input: PendingReturn = pending ?? {
      operationId: newOperationId(), transactionId: selectedBill?.id ?? null,
      customerId: selectedBill?.customerId ?? null, items: selectedList.map(returnLine),
      refundMethod, reason: reason.trim() || null,
    };
    sending.current = true;
    setSubmitting(true);
    rememberPending(input);
    try {
      const res = await run(async () => {
        const response = await processReturn(input);
        // A lost response leaves the exact submitted request available to retry.
        if (!response.ok && response.code === "RETURN_REFUSED") rememberPending(null);
        return response;
      }, { onDone: (result) => {
        rememberPending(null);
        toast.success(t(`Return of ${formatNPR(result.totalRefund)} processed.`, `${formatNPR(result.totalRefund)} को फिर्ता सम्पन्न भयो।`));
        draft.clear(initial);
        onSuccess();
        onClose();
      } });
      if (!res.ok) {
        if (res.code !== "RETURN_REFUSED") setNeedsConfirmation(true);
        if (res.code !== "LOCKED") toast.error(res.error);
      }
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  }

  if (!isOpen) return null;

  if (pending && needsConfirmation) return <Dialog open onOpenChange={open => !open && !submitting && onClose()}>
    <DialogContent><DialogHeader>
      <DialogTitle>{t("Confirm return", "फिर्ता पुष्टि गर्नुहोस्")}</DialogTitle>
      <DialogDescription>{t("Retry this request to confirm whether the refund was recorded. Retrying uses the same return reference.",
        "फिर्ता रकम दर्ता भएको पुष्टि गर्न यही अनुरोध फेरि पठाउनुहोस्। उही फिर्ता सन्दर्भ प्रयोग हुन्छ।")}</DialogDescription>
    </DialogHeader>
    <p className="font-semibold">{formatNPR(round2(pending.items.reduce((sum, item) => sum + round2(item.quantity * item.unitPrice), 0)))} · {pending.refundMethod}</p>
    <Button onClick={handleSubmitReturn} disabled={submitting}>{submitting ? t("Checking…", "जाँच हुँदैछ…") : t("Retry return", "फिर्ता पुनः प्रयास गर्नुहोस्")}</Button>
    </DialogContent>
  </Dialog>;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent glance>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-ink">
            <RotateCcw className="h-5 w-5 text-brand-ink" />
            <span>{lang === "ne" ? "सामान फिर्ता तथा सट्टापट्टा" : "Return & Exchange"}</span>
          </DialogTitle>
          <DialogDescription>
            {lang === "ne"
              ? "पहिले जारी गरिएको बिल खोजेर पूरा प्याक फिर्ता गर्नुहोस्। रकम सोही बिलको मूल्यमा फिर्ता हुन्छ।"
              : "Find the original bill and return whole recorded packs. The refund uses the price paid on that bill."}
          </DialogDescription>
        </DialogHeader>
        {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue return", "फिर्ता मस्यौदा जारी राख्नुहोस्")}</Button>}

        <div className="space-y-4 py-2">
          {/* Step 1: Search Bill */}
          {!selectedBill ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
                  <Input
                    value={searchQuery}
                    disabled={searching}
                    aria-label={t("Search returnable bills", "फिर्ता गर्न मिल्ने बिल खोज्नुहोस्")}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setBills([]);
                      setSearched(false);
                      setSearchError("");
                    }}
                    onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                    placeholder={
                      lang === "ne"
                        ? "बिल नं. (#1001) वा ग्राहकको नाम..."
                        : "Bill number, customer, phone, or amount…"
                    }
                    className="pl-9"
                    autoFocus
                  />
                </div>
                <Button onClick={handleSearch} disabled={searching || !searchQuery.trim()}>
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  <span>{lang === "ne" ? "खोज्नुहोस्" : "Search"}</span>
                </Button>
              </div>
              {searchError && <p role="alert" className="text-sm text-destructive">{searchError}</p>}
              {!searching && searched && !searchError && bills.length === 0 && (
                <p role="status" className="text-sm text-ink-muted">{t("No matching bills. Try the receipt number or customer name.", "मिल्ने बिल भेटिएन। बिल नम्बर वा ग्राहकको नाम खोज्नुहोस्।")}</p>
              )}

              {/* Bills List */}
              {bills.length > 0 && (
                <div className="rounded-2xl border border-border bg-surface-muted/30 p-2 space-y-2 max-h-60 overflow-y-auto">
                  {bills.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => handleSelectBill(b)}
                      className="flex w-full items-center justify-between rounded-xl text-left border border-border bg-surface p-3 hover:border-brand/40 hover:bg-brand-soft cursor-pointer transition-colors"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-ink">
                            #{b.billNumber || "—"}
                          </span>
                          <span className="text-xs font-semibold text-ink">
                            {b.customerName || (lang === "ne" ? "नगद ग्राहक" : "Walk-in Cash")}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5">
                          {b.items.length} {lang === "ne" ? "सामानहरू" : b.items.length === 1 ? "item" : "items"} ·{" "}
                          {new Date(b.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <Amount value={b.totalAmount} size="sm" color="brand" weight="bold" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Step 2: Select Items to Return */
            <div className="space-y-4">
              {/* Selected Bill Header */}
              <div className="flex items-center justify-between rounded-xl border border-border bg-surface-muted p-3 text-xs">
                <div>
                  <p className="font-bold text-ink">
                    {lang === "ne" ? "छानिएको बिल:" : "Selected Bill:"} #{selectedBill.billNumber}
                  </p>
                  <p className="text-ink-muted">
                    {selectedBill.customerName || (lang === "ne" ? "नगद ग्राहक" : "Walk-in")} ·{" "}
                    {formatNPR(selectedBill.totalAmount)}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  onClick={() => draft.clear(initial)}
                  className="text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{lang === "ne" ? "अर्को बिल रोज्नुहोस्" : "Change Bill"}</span>
                </Button>
              </div>

              {/* Items List with Stepper & Restock Toggle */}
              {selectedBill.items.length === 0 && (
                <p className="text-sm text-ink-muted">{t("There are no items left to return on this bill.", "यो बिलमा फिर्ता गर्न बाँकी सामान छैन।")}</p>
              )}
              <div className="space-y-2">
                <label className="text-xs font-bold text-ink-muted uppercase">
                  {lang === "ne" ? "फिर्ता हुने सामानहरू" : "Items to Return"}
                </label>
                <div className="divide-y divide-border/60 rounded-xl border border-border overflow-hidden">
                  {selectedBill.items.map((item) => {
                    const sel = returnItems[item.productId] ?? selectionFor(item);

                    return (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 bg-surface p-3 text-xs">
                        <div className="flex-1">
                          <p className="font-semibold text-ink text-sm">{item.productName}</p>
                          <p className="text-ink-muted text-xs mt-0.5">
                            {sel.maxQuantity} {sel.unitName || item.unitName} @ {formatNPR(sel.unitPrice)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          {/* Restock Toggle */}
                          <label className="flex items-center gap-1.5 text-xs text-ink-muted cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sel.restock}
                              onChange={(e) =>
                                draft.set("returnItems", (prev) => ({
                                  ...prev,
                                  [item.productId]: { ...sel, restock: e.target.checked },
                                }))
                              }
                              className="rounded border-border"
                            />
                            <span>{lang === "ne" ? "स्टक थप्ने" : "Restock"}</span>
                          </label>

                          {/* Quantity Selector */}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={t(`Decrease return quantity for ${item.productName}`, `${item.productName} फिर्ता मात्रा घटाउनुहोस्`)}
                              onClick={() =>
                                draft.set("returnItems", (prev) => ({
                                  ...prev,
                                  [item.productId]: {
                                    ...sel,
                                    quantity: Math.min(sel.maxQuantity, Math.max(0, round2(sel.quantity - 1))),
                                    quantityText: undefined,
                                  },
                                }))
                              }
                              className="flex size-9 items-center justify-center rounded-md border border-border bg-surface-muted text-ink font-bold hover:bg-brand-soft"
                            >
                              -
                            </button>
                            <Input
                              type="number"
                              min="0"
                              max={sel.maxQuantity}
                              step={requiresWholeQuantity(sel.unitName ?? item.unitName) ? "1" : "any"}
                              inputMode={requiresWholeQuantity(sel.unitName ?? item.unitName) ? "numeric" : "decimal"}
                              aria-label={t(`Return quantity for ${item.productName}`, `${item.productName} फिर्ता मात्रा`)}
                              aria-invalid={invalidSelection(sel, item.unitName)}
                              value={sel.quantityText ?? sel.quantity}
                              onFocus={(event) => event.target.select()}
                              onChange={(event) => {
                                const raw = event.target.value;
                                const value = Number(raw);
                                if (!Number.isFinite(value)) return;
                                draft.set("returnItems", (previous) => ({
                                  ...previous,
                                  [item.productId]: { ...sel, quantity: value, quantityText: raw },
                                }));
                              }}
                              className="h-9 w-16 text-center"
                            />
                            <button
                              type="button"
                              aria-label={t(`Increase return quantity for ${item.productName}`, `${item.productName} फिर्ता मात्रा बढाउनुहोस्`)}
                              onClick={() =>
                                draft.set("returnItems", (prev) => ({
                                  ...prev,
                                  [item.productId]: {
                                    ...sel,
                                    quantity: Math.min(sel.maxQuantity, Math.max(0, round2(sel.quantity + 1))),
                                    quantityText: undefined,
                                  },
                                }))
                              }
                              className="flex size-9 items-center justify-center rounded-md border border-border bg-surface-muted text-ink font-bold hover:bg-brand-soft"
                            >
                              +
                            </button>
                          </div>

                          <div className="w-20 text-right">
                            <Amount value={refundSubtotal(sel)} size="sm" color="default" weight="bold" />
                          </div>
                        </div>
                        {invalidSelection(sel, item.unitName) && (
                          <p role="alert" className="w-full text-xs text-destructive">{t(`Enter a valid quantity from 0 to ${sel.maxQuantity} ${sel.unitName ?? item.unitName}. Use whole packs.`, `० देखि ${sel.maxQuantity} ${sel.unitName ?? item.unitName} सम्मको मान्य मात्रा लेख्नुहोस्। पूरा प्याक मात्र फिर्ता हुन्छ।`)}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Refund Method & Notes */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink-muted uppercase">
                    {lang === "ne" ? "फिर्ता विधि" : "Refund Method"}
                  </label>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant={refundMethod === "CASH" ? "default" : "outline"}
                      size="sm"
                      onClick={() => draft.set("refundMethod", "CASH")}
                      className="flex-1 text-xs"
                    >
                      <Banknote size={13} />
                      {lang === "ne" ? "नगद" : "Cash"}
                    </Button>
                    <Button
                      type="button"
                      variant={refundMethod === "KHATA" ? "default" : "outline"}
                      size="sm"
                      disabled={!selectedBill.customerId}
                      onClick={() => draft.set("refundMethod", "KHATA")}
                      className="flex-1 text-xs"
                    >
                      <BookUser size={13} />
                      {lang === "ne" ? "खाता" : "Khata"}
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink-muted uppercase">
                    {lang === "ne" ? "फिर्ताको कारण" : "Return Reason"}
                  </label>
                  <Input
                    value={reason}
                    onChange={(e) => draft.set("reason", e.target.value)}
                    placeholder={lang === "ne" ? "जस्तै, बिग्रेको सामान" : "e.g. Expired, wrong item"}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              {/* Total Refund Banner */}
              <div className="flex items-center justify-between rounded-xl bg-surface-muted p-3">
                <span className="text-xs font-bold text-ink">
                  {lang === "ne" ? "कुल फिर्ता रकम:" : "Total Refund Due:"}
                </span>
                <span className="font-mono text-base font-bold text-brand-ink">
                  {formatNPR(totalRefund)}
                </span>
              </div>
            </div>
          )}
        </div>

        <DialogFooter showCloseButton={!submitting}>
          {selectedBill && (
            <Button
              onClick={handleSubmitReturn}
              disabled={submitting || invalidQuantity || selectedList.length === 0}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              <span>
                {lang === "ne" ? "फिर्ता दर्ता गर्नुहोस्" : "Confirm Return"} ({formatNPR(totalRefund)})
              </span>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
