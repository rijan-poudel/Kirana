"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  Delete,
  HandCoins,
  Loader2,
  Printer,
  QrCode,
  RotateCcw,
  Sparkles,
  UserCheck,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Segmented, SegmentedItem } from "@/components/ui/chip";
import { Badge } from "@/components/ui/badge";
import type { CheckoutInput, CheckoutResult, CustomerOption, PriceMode, ProductCardData, ReceiptData } from "@/lib/types";
import type { CartLine } from "@/hooks/use-cart";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { checkout } from "@/actions/shop-actions";
import { NprFlow } from "@/components/number-flow";
import CustomerPicker from "@/app/customer-picker";
import Receipt from "@/app/receipt";
import ReceiptPrintPortal from "@/app/receipt-print";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

type PaymentMethod = "CASH" | "UDHARO" | "PARTIAL";

export function PaymentPanel({
  cart,
  products,
  customers,
  pinnedCustomerId,
  mode,
  panMode,
  isOpen,
  onClose,
  onSaleComplete,
  paymentQrDataUrl,
  receiptWidthMm,
  className,
}: {
  cart: CartLine[];
  products: ProductCardData[];
  customers: CustomerOption[];
  pinnedCustomerId: string | null;
  mode: PriceMode;
  panMode: boolean;
  isOpen: boolean;
  onClose: () => void;
  onSaleComplete: () => void;
  paymentQrDataUrl?: string | null;
  receiptWidthMm?: number;
  className?: string;
}) {
  const { lang } = useLanguage();

  // State
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(pinnedCustomerId);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [tenderedStr, setTenderedStr] = useState<string>("");
  const [discountType, setDiscountType] = useState<"none" | "flat" | "percent">("none");
  const [discountValStr, setDiscountValStr] = useState<string>("");
  const [discountNote, setDiscountNote] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [completedResult, setCompletedResult] = useState<CheckoutResult | null>(null);

  // Sync pinned customer
  useEffect(() => {
    if (pinnedCustomerId) setSelectedCustomerId(pinnedCustomerId);
  }, [pinnedCustomerId]);

  // Gross items total
  const grossTotal = useMemo(
    () => round2(cart.reduce((sum, l) => sum + l.quantity * l.rate, 0)),
    [cart]
  );

  // Discount computation
  const discountAmount = useMemo(() => {
    if (discountType === "none") return 0;
    const v = parseFloat(discountValStr) || 0;
    if (discountType === "flat") return Math.min(grossTotal, round2(v));
    if (discountType === "percent") return Math.min(grossTotal, round2((grossTotal * v) / 100));
    return 0;
  }, [grossTotal, discountType, discountValStr]);

  // Net bill total
  const netTotal = useMemo(
    () => Math.max(0, round2(grossTotal - discountAmount)),
    [grossTotal, discountAmount]
  );

  // Auto-fill tendered when switching methods
  useEffect(() => {
    if (paymentMethod === "CASH") {
      setTenderedStr(netTotal > 0 ? String(netTotal) : "");
    } else if (paymentMethod === "UDHARO") {
      setTenderedStr("0");
    }
  }, [paymentMethod, netTotal]);

  const tenderedAmount = parseFloat(tenderedStr) || 0;
  const changeDue = round2(Math.max(0, tenderedAmount - netTotal));
  const udharoAdded = round2(Math.max(0, netTotal - tenderedAmount));

  // Quick cash options
  const quickCashOptions = useMemo(() => {
    const list = [netTotal];
    const n50 = Math.ceil(netTotal / 50) * 50;
    const n100 = Math.ceil(netTotal / 100) * 100;
    const n500 = Math.ceil(netTotal / 500) * 500;
    const n1000 = Math.ceil(netTotal / 1000) * 1000;

    for (const v of [n50, n100, n500, n1000]) {
      if (v > netTotal && !list.includes(v)) list.push(v);
    }
    return list.slice(0, 4);
  }, [netTotal]);

  // Selected customer object
  const activeCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId),
    [customers, selectedCustomerId]
  );

  // Handle keypad clicks
  function handleKeypadPress(val: string) {
    if (val === "CLEAR") {
      setTenderedStr("");
      return;
    }
    if (val === "BACK") {
      setTenderedStr((prev) => prev.slice(0, -1));
      return;
    }
    if (val === "." && tenderedStr.includes(".")) return;
    setTenderedStr((prev) => prev + val);
  }

  // Complete checkout action
  async function handleCompleteSale() {
    if (cart.length === 0 || loading) return;

    if (paymentMethod === "UDHARO" && !selectedCustomerId) {
      toast.error(
        lang === "ne"
          ? "उधारो बिलका लागि ग्राहक छान्नुहोस्।"
          : "Please select a customer for Udharo billing."
      );
      return;
    }

    if (paymentMethod === "PARTIAL" && !selectedCustomerId) {
      toast.error(
        lang === "ne"
          ? "आंशिक भुक्तानीका लागि ग्राहक छान्नुहोस्।"
          : "Please select a customer for partial payment."
      );
      return;
    }

    setLoading(true);

    try {
      const itemsPayload = cart.map((line) => {
        const prod = products.find((p) => p.id === line.productId);
        const baseUnit = prod?.baseUnit ?? "pcs";
        // Calculate factor
        const factor =
          prod?.units.find((u) => u.name === line.unitName)?.factor ?? 1;
        const unitPrice = round2(line.rate / factor);

        return {
          productId: line.productId,
          quantity: line.quantity,
          unitName: line.unitName === baseUnit ? undefined : line.unitName,
          unitPrice,
        };
      });

      const actualPaid =
        paymentMethod === "UDHARO"
          ? 0
          : Math.min(netTotal, round2(tenderedAmount));

      const input: CheckoutInput = {
        type: mode === "wholesale" ? "WHOLESALE" : "RETAIL",
        customerId: selectedCustomerId,
        newCustomer: null,
        items: itemsPayload,
        paidAmount: actualPaid,
        discount:
          discountType !== "none" && discountAmount > 0
            ? {
                type: discountType,
                value: parseFloat(discountValStr) || 0,
                note: discountNote || null,
              }
            : null,
        isPanBill: panMode,
      };

      const res = await checkout(input);

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      setCompletedResult(res.data);
      toast.success(
        lang === "ne"
          ? `बिक्री सम्पन्न भयो! बिल नं. ${res.data.billNumber || ""}`
          : `Sale completed! Bill #${res.data.billNumber || ""}`
      );
    } catch (err: any) {
      toast.error(err.message || "Checkout failed");
    } finally {
      setLoading(false);
    }
  }

  // Handle keyboard Enter for rapid checkout
  useEffect(() => {
    if (!isOpen || completedResult) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        const target = e.target as HTMLElement | null;
        if (target?.tagName !== "TEXTAREA") {
          e.preventDefault();
          handleCompleteSale();
        }
      } else if (e.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, completedResult, cart, selectedCustomerId, paymentMethod, tenderedAmount, netTotal]);

  function handleResetNewSale() {
    setCompletedResult(null);
    setTenderedStr("");
    setDiscountType("none");
    setDiscountValStr("");
    onSaleComplete();
    onClose();
  }

  // Build receipt printable object if sale is completed
  const receiptData: ReceiptData | null = useMemo(() => {
    if (!completedResult) return null;
    return {
      id: completedResult.transactionId,
      billNumber: completedResult.billNumber,
      isPanBill: completedResult.isPanBill,
      createdAt: new Date().toISOString(),
      type: completedResult.type,
      totalAmount: completedResult.totalAmount,
      discountAmount: completedResult.discountAmount,
      discountNote: completedResult.discountNote,
      paidAmount: completedResult.paidAmount,
      advanceApplied: completedResult.advanceApplied,
      paymentStatus: completedResult.paymentStatus,
      customerLabel: activeCustomer ? activeCustomer.name : null,
      items: completedResult.lines.map((l) => ({
        name: l.name,
        quantity: l.quantity,
        unitName: l.unitName,
        baseUnit: l.baseUnit,
        unitPrice: l.unitPrice,
        subtotal: l.subtotal,
      })),
    };
  }, [completedResult, activeCustomer]);

  if (!isOpen) return null;

  return (
    <div
      className={cn(
        "absolute inset-0 z-30 flex flex-col justify-between rounded-[24px] border border-brand/30 bg-surface p-4 sm:p-5 shadow-xl animate-in fade-in-0 duration-200",
        className
      )}
    >
      {/* ── COMPLETED RECEIPT SCREEN ── */}
      {completedResult && receiptData ? (
        <div className="flex h-full flex-col justify-between items-center text-center py-6 space-y-6">
          <div className="space-y-3">
            <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-status-success-bg text-status-success-text shadow-xs">
              <CheckCircle2 className="h-9 w-9" />
            </span>
            <h3 className="font-heading text-2xl font-bold text-ink">
              {lang === "ne" ? "बिक्री सम्पन्न भयो!" : "Sale Completed!"}
            </h3>
            <p className="font-mono text-xs font-bold text-ink-muted">
              {completedResult.isPanBill
                ? `PAN Bill #${completedResult.billNumber}`
                : `Receipt #${completedResult.billNumber}`}
            </p>
          </div>

          <div className="w-full max-w-sm rounded-[22px] border border-border bg-surface-muted/40 p-4 space-y-2 text-xs">
            <div className="flex justify-between font-semibold">
              <span className="text-ink-muted">{lang === "ne" ? "कुल रकम:" : "Total Charged:"}</span>
              <span className="font-bold text-ink">{formatNPR(completedResult.totalAmount)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span className="text-ink-muted">{lang === "ne" ? "प्राप्त रकम:" : "Cash Tendered:"}</span>
              <span className="font-bold text-emerald-600">{formatNPR(tenderedAmount)}</span>
            </div>
            {changeDue > 0 && (
              <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-emerald-600">
                <span>{lang === "ne" ? "फिर्ता दिनुपर्ने रकम:" : "Change to return:"}</span>
                <span>{formatNPR(changeDue)}</span>
              </div>
            )}
            {activeCustomer && (
              <div className="border-t border-border pt-2 text-left">
                <span className="text-ink-muted">{lang === "ne" ? "ग्राहक:" : "Customer:"} </span>
                <span className="font-bold text-ink">{activeCustomer.name}</span>
                <span className="block text-[11px] text-ink-muted">
                  {lang === "ne" ? "हालको बाँकी:" : "Outstanding balance:"} {formatNPR(activeCustomer.currentBalance)}
                </span>
              </div>
            )}
          </div>

          {/* Action buttons: Print & New Sale */}
          <div className="w-full max-w-sm space-y-2.5">
            <ReceiptPrintPortal widthMm={receiptWidthMm}>
              <Receipt
                data={receiptData}
                tenderedAmount={tenderedAmount}
                changeAmount={changeDue}
                paymentQrDataUrl={paymentQrDataUrl}
              />
            </ReceiptPrintPortal>

            <Button
              variant="outline"
              size="lg"
              onClick={() => window.print()}
              className="w-full justify-center"
            >
              <Printer className="h-4 w-4" />
              <span>{lang === "ne" ? "बिल प्रिन्ट गर्नुहोस्" : "Print Receipt"}</span>
            </Button>

            <Button
              size="lg"
              onClick={handleResetNewSale}
              className="w-full justify-center"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{lang === "ne" ? "नयाँ बिल (New Sale)" : "New Sale"}</span>
            </Button>
          </div>
        </div>
      ) : (
        /* ── INLINE SLIDE-IN PAYMENT PANEL ── */
        <div className="flex h-full flex-col justify-between overflow-y-auto">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-ink-muted hover:text-ink cursor-pointer"
                title="Back to bill items"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <h3 className="font-heading text-base font-bold text-ink">
                {lang === "ne" ? "भुक्तानी तथा बिलिङ" : "Tender & Checkout"}
              </h3>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1 text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="my-3 space-y-4">
            {/* Big Net Total Banner */}
            <div className="rounded-[22px] border border-brand/20 bg-brand-soft/40 dark:bg-brand-soft/10 p-4 text-center">
              <p className="text-xs font-semibold text-ink-muted uppercase">
                {lang === "ne" ? "भुक्तानी गर्नुपर्ने कुल रकम" : "Total Amount to Pay"}
              </p>
              <div className="mt-1 font-mono text-3xl sm:text-4xl font-bold tracking-tight text-brand">
                <NprFlow value={netTotal} />
              </div>
              {discountAmount > 0 && (
                <p className="mt-1 text-xs font-bold text-emerald-600">
                  {lang === "ne" ? `छुट: ${formatNPR(discountAmount)}` : `Discount: ${formatNPR(discountAmount)}`}
                </p>
              )}
            </div>

            {/* Payment Method Switch: Cash / Udharo / Partial */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "भुक्तानी विधि" : "Payment Method"}
              </label>
              <Segmented aria-label="Payment Method" className="w-full">
                <SegmentedItem
                  checked={paymentMethod === "CASH"}
                  onClick={() => setPaymentMethod("CASH")}
                >
                  {lang === "ne" ? "नगद (Cash)" : "Cash"}
                </SegmentedItem>
                <SegmentedItem
                  checked={paymentMethod === "UDHARO"}
                  onClick={() => setPaymentMethod("UDHARO")}
                >
                  {lang === "ne" ? "उधारो (Khata)" : "Udharo"}
                </SegmentedItem>
                <SegmentedItem
                  checked={paymentMethod === "PARTIAL"}
                  onClick={() => setPaymentMethod("PARTIAL")}
                >
                  {lang === "ne" ? "आंशिक (Partial)" : "Partial"}
                </SegmentedItem>
              </Segmented>
            </div>

            {/* Customer Picker */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "ग्राहक" : "Customer"}
                {(paymentMethod === "UDHARO" || paymentMethod === "PARTIAL") && (
                  <span className="text-status-danger-text ml-1">*</span>
                )}
              </label>
              <CustomerPicker
                customers={customers}
                selectedId={selectedCustomerId}
                onSelect={(id) => setSelectedCustomerId(id)}
              />
            </div>

            {/* Cash Tendered Input & Keypad (for Cash & Partial) */}
            {paymentMethod !== "UDHARO" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-ink-muted uppercase">
                    {lang === "ne" ? "प्राप्त नगद रकम" : "Cash Received"}
                  </label>
                  {changeDue > 0 && (
                    <span className="text-xs font-bold text-emerald-600">
                      {lang === "ne" ? "फिर्ता:" : "Change:"} {formatNPR(changeDue)}
                    </span>
                  )}
                  {paymentMethod === "PARTIAL" && udharoAdded > 0 && (
                    <span className="text-xs font-bold text-status-warning-text">
                      {lang === "ne" ? "उधारो:" : "Udharo:"} {formatNPR(udharoAdded)}
                    </span>
                  )}
                </div>

                {/* Quick Cash Chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1">
                  {quickCashOptions.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTenderedStr(String(amt))}
                      className="rounded-full border border-border bg-surface px-3 py-1 font-mono text-xs font-semibold text-ink hover:border-brand/40 hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
                    >
                      {formatNPR(amt)}
                    </button>
                  ))}
                </div>

                {/* Numeric Tender Display & Touch Keypad */}
                <div className="rounded-[20px] border border-border bg-surface-muted/40 p-3 space-y-2">
                  <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2 font-mono text-lg font-bold text-ink">
                    <span>Rs.</span>
                    <span>{tenderedStr || "0"}</span>
                  </div>

                  {/* 4x3 Keypad */}
                  <div className="grid grid-cols-4 gap-1.5 text-xs font-bold">
                    {["1", "2", "3", "CLEAR"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKeypadPress(k)}
                        className="h-10 rounded-xl border border-border bg-surface text-ink hover:bg-surface-muted active:scale-95 transition-all cursor-pointer"
                      >
                        {k === "CLEAR" ? "C" : k}
                      </button>
                    ))}
                    {["4", "5", "6", "BACK"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKeypadPress(k)}
                        className="h-10 rounded-xl border border-border bg-surface text-ink hover:bg-surface-muted active:scale-95 transition-all cursor-pointer"
                      >
                        {k === "BACK" ? "⌫" : k}
                      </button>
                    ))}
                    {["7", "8", "9", "00"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKeypadPress(k)}
                        className="h-10 rounded-xl border border-border bg-surface text-ink hover:bg-surface-muted active:scale-95 transition-all cursor-pointer"
                      >
                        {k}
                      </button>
                    ))}
                    {["0", ".", "000", "EXACT"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          if (k === "EXACT") setTenderedStr(String(netTotal));
                          else handleKeypadPress(k);
                        }}
                        className="h-10 rounded-xl border border-border bg-surface text-ink hover:bg-surface-muted active:scale-95 transition-all cursor-pointer"
                      >
                        {k === "EXACT" ? "=" : k}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Complete CTA */}
          <div className="border-t border-border/70 pt-3 space-y-2">
            <Button
              size="lg"
              disabled={loading || (paymentMethod !== "CASH" && !selectedCustomerId)}
              onClick={handleCompleteSale}
              className="w-full justify-center"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{lang === "ne" ? "बिल बनाउँदै..." : "Processing Sale..."}</span>
                </>
              ) : (
                <>
                  <span>{lang === "ne" ? "बिक्री पूरा गर्नुहोस् (Enter)" : "Complete Sale (Enter)"}</span>
                </>
              )}
            </Button>

            <button
              type="button"
              onClick={onClose}
              className="w-full text-center text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer py-1"
            >
              {lang === "ne" ? "रद्द गर्नुहोस् / फिर्ता" : "Cancel / Return to cart"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
