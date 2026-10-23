"use client";

import { useState } from "react";
import {
  RotateCcw,
  Search,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  Package,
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
import { formatNPR } from "@/lib/format";
import { useLanguage } from "@/components/language";
import { searchReturnableBills, processReturn } from "@/actions/shop-actions";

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
  }[];
}

interface ReturnSelection {
  productId: string;
  quantity: number;
  maxQuantity: number;
  unitPrice: number;
  productName: string;
  restock: boolean;
}

export function CounterReturnDialog({
  isOpen,
  onClose,
  onSuccess,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { lang, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [bills, setBills] = useState<ReturnableBill[]>([]);
  const [selectedBill, setSelectedBill] = useState<ReturnableBill | null>(null);
  const [returnItems, setReturnItems] = useState<Record<string, ReturnSelection>>({});
  const [refundMethod, setRefundMethod] = useState<"CASH" | "KHATA">("CASH");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSearch() {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await searchReturnableBills(searchQuery.trim());
      if (res.ok) {
        setBills(res.data);
        if (res.data.length === 0) {
          toast.info(lang === "ne" ? "कुनै बिल भेटिएन।" : "No matching bills found.");
        }
      } else {
        toast.error(res.error);
      }
    } catch {
      toast.error("Failed to search bills.");
    } finally {
      setSearching(false);
    }
  }

  function handleSelectBill(bill: ReturnableBill) {
    setSelectedBill(bill);
    const initial: Record<string, ReturnSelection> = {};
    for (const item of bill.items) {
      initial[item.productId] = {
        productId: item.productId,
        quantity: 1,
        maxQuantity: item.quantity,
        unitPrice: item.unitPrice,
        productName: item.productName,
        restock: true,
      };
    }
    setReturnItems(initial);
    // If bill has a customer, default refund to Khata if customer has balance, or Cash
    if (bill.customerId) {
      setRefundMethod("KHATA");
    } else {
      setRefundMethod("CASH");
    }
  }

  const selectedList = Object.values(returnItems).filter((item) => item.quantity > 0);
  const totalRefund = selectedList.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);

  async function handleSubmitReturn() {
    if (selectedList.length === 0) {
      toast.error(lang === "ne" ? "फिर्ता गर्ने सामान छान्नुहोस्।" : "Select at least one item to return.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await processReturn({
        transactionId: selectedBill?.id ?? null,
        customerId: selectedBill?.customerId ?? null,
        items: selectedList.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          restock: i.restock,
        })),
        refundMethod,
        reason: reason.trim() || null,
      });

      if (res.ok) {
        toast.success(
          lang === "ne"
            ? `रु. ${formatNPR(res.data.totalRefund)} को फिर्ता सम्पन्न भयो!`
            : `Return of Rs. ${formatNPR(res.data.totalRefund)} processed!`
        );
        onSuccess();
        onClose();
      } else {
        toast.error(res.error);
      }
    } catch {
      toast.error("Failed to process return.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-ink">
            <RotateCcw className="h-5 w-5 text-brand" />
            <span>{lang === "ne" ? "सामान फिर्ता तथा सट्टापट्टा" : "Return & Exchange"}</span>
          </DialogTitle>
          <DialogDescription>
            {lang === "ne"
              ? "पहिले जारी गरिएको बिल खोज्नुहोस् र सामान फिर्ता वा सट्टापट्टा गर्नुहोस्।"
              : "Search a previous bill by number or customer name to process returns and restock items."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Step 1: Search Bill */}
          {!selectedBill ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                    placeholder={
                      lang === "ne"
                        ? "बिल नं. (#1001) वा ग्राहकको नाम..."
                        : "Search by bill number (e.g. 1001) or customer..."
                    }
                    className="pl-9"
                    autoFocus
                  />
                </div>
                <Button onClick={handleSearch} disabled={searching} className="pill-primary">
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  <span>{lang === "ne" ? "खोज्नुहोस्" : "Search"}</span>
                </Button>
              </div>

              {/* Bills List */}
              {bills.length > 0 && (
                <div className="rounded-2xl border border-border bg-surface-muted/30 p-2 space-y-2 max-h-60 overflow-y-auto">
                  {bills.map((b) => (
                    <div
                      key={b.id}
                      onClick={() => handleSelectBill(b)}
                      className="flex items-center justify-between rounded-xl border border-border bg-surface p-3 hover:border-brand/40 hover:bg-surface-muted/50 cursor-pointer transition-all"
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
                        <p className="text-[11px] text-ink-muted mt-0.5">
                          {b.items.length} {lang === "ne" ? "सामानहरू" : "items"} ·{" "}
                          {new Date(b.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-xs font-bold text-brand">
                          {formatNPR(b.totalAmount)}
                        </span>
                      </div>
                    </div>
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
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedBill(null);
                    setReturnItems({});
                  }}
                  className="pill-secondary text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{lang === "ne" ? "अर्को बिल रोज्नुहोस्" : "Change Bill"}</span>
                </Button>
              </div>

              {/* Items List with Stepper & Restock Toggle */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-ink-muted uppercase">
                  {lang === "ne" ? "फिर्ता हुने सामानहरू" : "Items to Return"}
                </label>
                <div className="divide-y divide-border/60 rounded-xl border border-border overflow-hidden">
                  {selectedBill.items.map((item) => {
                    const sel = returnItems[item.productId] ?? {
                      productId: item.productId,
                      quantity: 0,
                      maxQuantity: item.quantity,
                      unitPrice: item.unitPrice,
                      productName: item.productName,
                      restock: true,
                    };

                    return (
                      <div key={item.id} className="flex items-center justify-between p-3 text-xs bg-surface">
                        <div className="flex-1">
                          <p className="font-semibold text-ink">{item.productName}</p>
                          <p className="text-ink-muted text-[11px]">
                            {item.quantity} {item.unitName || "pcs"} @ {formatNPR(item.unitPrice)}
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          {/* Restock Toggle */}
                          <label className="flex items-center gap-1.5 text-[11px] text-ink-muted cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sel.restock}
                              onChange={(e) =>
                                setReturnItems((prev) => ({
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
                              onClick={() =>
                                setReturnItems((prev) => ({
                                  ...prev,
                                  [item.productId]: {
                                    ...sel,
                                    quantity: Math.max(0, sel.quantity - 1),
                                  },
                                }))
                              }
                              className="flex h-6 w-6 items-center justify-center rounded-md border border-border bg-surface-muted text-ink font-bold hover:bg-border"
                            >
                              -
                            </button>
                            <span className="w-8 text-center font-mono font-bold text-ink">
                              {sel.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setReturnItems((prev) => ({
                                  ...prev,
                                  [item.productId]: {
                                    ...sel,
                                    quantity: Math.min(sel.maxQuantity, sel.quantity + 1),
                                  },
                                }))
                              }
                              className="flex h-6 w-6 items-center justify-center rounded-md border border-border bg-surface-muted text-ink font-bold hover:bg-border"
                            >
                              +
                            </button>
                          </div>

                          <div className="w-16 text-right font-mono font-bold text-ink">
                            {formatNPR(sel.quantity * sel.unitPrice)}
                          </div>
                        </div>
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
                      onClick={() => setRefundMethod("CASH")}
                      className={`flex-1 text-xs ${refundMethod === "CASH" ? "pill-primary" : "pill-secondary"}`}
                    >
                      <Banknote size={13} />
                      {lang === "ne" ? "नगद" : "Cash"}
                    </Button>
                    <Button
                      type="button"
                      variant={refundMethod === "KHATA" ? "default" : "outline"}
                      size="sm"
                      disabled={!selectedBill.customerId}
                      onClick={() => setRefundMethod("KHATA")}
                      className={`flex-1 text-xs ${refundMethod === "KHATA" ? "pill-primary" : "pill-secondary"}`}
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
                    onChange={(e) => setReason(e.target.value)}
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
                <span className="font-mono text-base font-bold text-brand">
                  {formatNPR(totalRefund)}
                </span>
              </div>
            </div>
          )}
        </div>

        <DialogFooter showCloseButton>
          {selectedBill && (
            <Button
              onClick={handleSubmitReturn}
              disabled={submitting || selectedList.length === 0}
              className="pill-primary"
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
