"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  HandCoins,
  KeyRound,
  Loader2,
  LockKeyhole,
  Printer,
  QrCode,
  RotateCcw,
  Sparkles,
  UserCheck,
  UserRound,
  X,
  Plus,
  Trash2,
  ShieldAlert,
  Smartphone,
  CreditCard,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Segmented, SegmentedItem } from "@/components/ui/chip";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { verifyOwnerPinAction } from "@/actions/security-actions";
import type {
  CheckoutInput,
  CheckoutResult,
  CustomerOption,
  PriceMode,
  ProductCardData,
  ReceiptData,
  SplitPaymentLine,
  SplitPaymentMethod,
} from "@/lib/types";
import type { CartLine } from "@/hooks/use-cart";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { checkout } from "@/actions/shop-actions";
import { NprFlow } from "@/components/number-flow";
import { Amount } from "@/components/ui/amount";
import CustomerPicker from "@/app/customer-picker";
import Receipt from "@/app/receipt";
import ReceiptPrintPortal from "@/app/receipt-print";
import { playSuccessChime, playErrorBuzz } from "@/lib/scan-sound";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

type PaymentMethod = "CASH" | "QR" | "UDHARO" | "SPLIT";

interface SplitLineState {
  method: SplitPaymentMethod;
  amount: string;
  reference?: string;
}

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
  receiptLogoUrl,
  initialDiscount,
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
  receiptLogoUrl?: string | null;
  initialDiscount?: { type: "none" | "flat" | "percent"; value: number; note?: string } | null;
  className?: string;
}) {
  const { lang, t } = useLanguage();

  // State
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(pinnedCustomerId);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [tenderedStr, setTenderedStr] = useState<string>("");
  const [discountType, setDiscountType] = useState<"none" | "flat" | "percent">(
    initialDiscount?.type && initialDiscount.type !== "none" ? initialDiscount.type : "none"
  );
  const [discountValStr, setDiscountValStr] = useState<string>(
    initialDiscount?.value && initialDiscount.value > 0 ? String(initialDiscount.value) : ""
  );
  const [discountNote, setDiscountNote] = useState<string>(initialDiscount?.note || "");
  const [loading, setLoading] = useState(false);
  const [completedResult, setCompletedResult] = useState<CheckoutResult | null>(null);

  // Split payment state
  const [splitLines, setSplitLines] = useState<SplitLineState[]>([
    { method: "CASH", amount: "" },
    { method: "FONEPAY", amount: "" },
  ]);
  const [overrideCreditLimit, setOverrideCreditLimit] = useState(false);
  const [creditOverridePin, setCreditOverridePin] = useState<string | null>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinVerifying, setPinVerifying] = useState(false);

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

  // Itemized 13% VAT for PAN mode
  const vatBreakdown = useMemo(() => {
    if (!panMode || netTotal <= 0) return null;
    const taxable = round2(netTotal / 1.13);
    const vat = round2(netTotal - taxable);
    return { taxable, vat };
  }, [panMode, netTotal]);

  // Auto-fill tendered when switching methods
  useEffect(() => {
    if (paymentMethod === "CASH" || paymentMethod === "QR") {
      setTenderedStr(netTotal > 0 ? String(netTotal) : "");
    } else if (paymentMethod === "UDHARO") {
      setTenderedStr("0");
    } else if (paymentMethod === "SPLIT") {
      // Split mode initializes the first line if empty
      setSplitLines((prev) => {
        if (prev[0] && !prev[0].amount && netTotal > 0) {
          const half = round2(netTotal / 2);
          return [
            { method: "CASH", amount: String(half) },
            { method: "FONEPAY", amount: String(round2(netTotal - half)) },
          ];
        }
        return prev;
      });
    }
  }, [paymentMethod, netTotal]);

  const tenderedAmount = parseFloat(tenderedStr) || 0;
  const changeDue = round2(Math.max(0, tenderedAmount - netTotal));
  const udharoAdded = round2(Math.max(0, netTotal - tenderedAmount));

  // Split lines calculations
  const splitTotal = useMemo(() => {
    return round2(splitLines.reduce((sum, l) => sum + (parseFloat(l.amount) || 0), 0));
  }, [splitLines]);
  const splitRemaining = round2(netTotal - splitTotal);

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

  // Customer Credit Limit Check
  const creditLimitStatus = useMemo(() => {
    if (!activeCustomer || !activeCustomer.creditLimit || activeCustomer.creditLimit <= 0) {
      return null;
    }
    const limit = activeCustomer.creditLimit;
    const projectedUdharo =
      paymentMethod === "UDHARO"
        ? netTotal
        : paymentMethod === "SPLIT"
        ? (splitLines.find((l) => l.method === "UDHARO")
            ? parseFloat(splitLines.find((l) => l.method === "UDHARO")!.amount) || 0
            : 0)
        : paymentMethod === "CASH"
        ? udharoAdded
        : 0;

    const projectedTotal = round2(activeCustomer.currentBalance + projectedUdharo);
    const isExceeded = projectedTotal >= limit;
    const isNearLimit = !isExceeded && projectedTotal >= limit * 0.8;

    return {
      limit,
      projectedTotal,
      isExceeded,
      isNearLimit,
    };
  }, [activeCustomer, paymentMethod, netTotal, splitLines, udharoAdded]);

  // Keypad clicks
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

  // Split line management
  function addSplitLine() {
    setSplitLines((prev) => [...prev, { method: "CASH", amount: "" }]);
  }

  function removeSplitLine(index: number) {
    setSplitLines((prev) => prev.filter((_, i) => i !== index));
  }

  function updateSplitLine(index: number, patch: Partial<SplitLineState>) {
    setSplitLines((prev) =>
      prev.map((line, i) => (i === index ? { ...line, ...patch } : line))
    );
  }

  // Complete checkout action
  async function handleCompleteSale() {
    if (cart.length === 0 || loading) return;

    if (paymentMethod === "UDHARO" && !selectedCustomerId) {
      playErrorBuzz();
      toast.error(
        lang === "ne"
          ? "उधारो बिलका लागि ग्राहक छान्नुहोस्।"
          : "Please select a customer for Udharo billing."
      );
      return;
    }

    if (paymentMethod === "SPLIT") {
      if (Math.abs(splitRemaining) > 0.05) {
        playErrorBuzz();
        toast.error(
          lang === "ne"
            ? `रकम मिलेन। बाँकी: ${formatNPR(splitRemaining)}`
            : `Split amounts must match bill total. Difference: ${formatNPR(splitRemaining)}`
        );
        return;
      }
      const hasUdharo = splitLines.some(
        (l) => l.method === "UDHARO" && (parseFloat(l.amount) || 0) > 0
      );
      if (hasUdharo && !selectedCustomerId) {
        playErrorBuzz();
        toast.error(
          lang === "ne"
            ? "उधारो अंशका लागि ग्राहक छान्नुहोस्।"
            : "Please select a customer for the Udharo portion."
        );
        return;
      }
    }

    // Check Credit Limit Enforcement
    if (creditLimitStatus?.isExceeded && !creditOverridePin) {
      toast.error(
        lang === "ne"
          ? `ग्राहकको उधारो सीमा (रु. ${creditLimitStatus.limit}) नाघ्यो! मालिकको PIN प्रमाणीकरण आवश्यक छ।`
          : `Credit limit (Rs. ${creditLimitStatus.limit}) reached! Owner PIN verification required.`
      );
      setPinModalOpen(true);
      return;
    }

    setLoading(true);

    try {
      const itemsPayload = cart.map((line) => {
        const prod = products.find((p) => p.id === line.productId);
        const baseUnit = prod?.baseUnit ?? "pcs";
        const factor = prod?.units.find((u) => u.name === line.unitName)?.factor ?? 1;
        const unitPrice = round2(line.rate / factor);

        return {
          productId: line.productId,
          quantity: line.quantity,
          unitName: line.unitName === baseUnit ? undefined : line.unitName,
          unitPrice,
        };
      });

      let actualPaid = 0;
      let paymentsPayload: SplitPaymentLine[] | undefined = undefined;

      if (paymentMethod === "CASH") {
        actualPaid = Math.min(netTotal, round2(tenderedAmount));
        paymentsPayload = [{ method: "CASH", amount: actualPaid }];
      } else if (paymentMethod === "QR") {
        actualPaid = netTotal;
        paymentsPayload = [{ method: "FONEPAY", amount: netTotal }];
      } else if (paymentMethod === "UDHARO") {
        actualPaid = 0;
        paymentsPayload = [{ method: "UDHARO", amount: netTotal }];
      } else if (paymentMethod === "SPLIT") {
        actualPaid = round2(
          splitLines
            .filter((l) => l.method !== "UDHARO")
            .reduce((sum, l) => sum + (parseFloat(l.amount) || 0), 0)
        );
        paymentsPayload = splitLines.map((l) => ({
          method: l.method,
          amount: round2(parseFloat(l.amount) || 0),
          reference: l.reference?.trim() || null,
        }));
      }

      const input: CheckoutInput = {
        type: mode === "wholesale" ? "WHOLESALE" : "RETAIL",
        customerId: selectedCustomerId,
        newCustomer: null,
        items: itemsPayload,
        paidAmount: actualPaid,
        payments: paymentsPayload,
        discount:
          discountType !== "none" && discountAmount > 0
            ? {
                type: discountType,
                value: parseFloat(discountValStr) || 0,
                note: discountNote || null,
              }
            : null,
        isPanBill: panMode,
        creditOverridePin: creditOverridePin || null,
      };

      const res = await checkout(input);

      if (!res.ok) {
        playErrorBuzz();
        toast.error(res.error);
        return;
      }

      playSuccessChime();
      setCompletedResult(res.data);
      toast.success(
        lang === "ne"
          ? `बिक्री सम्पन्न भयो! बिल नं. ${res.data.billNumber || ""}`
          : `Sale completed! Bill #${res.data.billNumber || ""}`
      );
    } catch (err: any) {
      playErrorBuzz();
      toast.error(err.message || "Checkout failed");
    } finally {
      setLoading(false);
    }
  }

  // Handle keyboard shortcuts for rapid checkout & new sale
  useEffect(() => {
    if (!isOpen) return;

    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping = target?.tagName === "TEXTAREA" || target?.tagName === "INPUT" || target?.isContentEditable;

      // When completed: Enter, Space, Escape, or 'N' starts a New Sale
      if (completedResult) {
        if (e.key === "Enter" || e.key === "Escape" || (e.key.toLowerCase() === "n" && !isTyping)) {
          e.preventDefault();
          handleResetNewSale();
        }
        return;
      }

      // When in checkout:
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (!isTyping) {
        if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          handleCompleteSale();
        } else if (e.key.toLowerCase() === "c") {
          e.preventDefault();
          setPaymentMethod("CASH");
        } else if (e.key.toLowerCase() === "q") {
          e.preventDefault();
          setPaymentMethod("QR");
        } else if (e.key.toLowerCase() === "u") {
          e.preventDefault();
          setPaymentMethod("UDHARO");
        } else if (e.key.toLowerCase() === "s") {
          e.preventDefault();
          setPaymentMethod("SPLIT");
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, completedResult, cart, paymentMethod, tenderedAmount, selectedCustomerId, splitLines, overrideCreditLimit]);

  // Construct receipt data for printing
  const receiptData: ReceiptData | null = useMemo(() => {
    if (!completedResult) return null;
    return {
      id: completedResult.transactionId,
      billNumber: completedResult.billNumber,
      createdAt: new Date().toISOString(),
      type: mode === "wholesale" ? "WHOLESALE" : "RETAIL",
      customerLabel: activeCustomer?.name ?? null,
      paymentStatus: completedResult.paymentStatus,
      items: cart.map((line) => {
        const prod = products.find((p) => p.id === line.productId);
        const baseUnit = prod?.baseUnit ?? "pcs";
        return {
          name: prod?.name ?? "Item",
          quantity: line.quantity,
          unitName: line.unitName === baseUnit ? "" : line.unitName,
          baseUnit,
          unitPrice: line.rate,
          subtotal: round2(line.quantity * line.rate),
        };
      }),
      discountAmount,
      totalAmount: completedResult.totalAmount,
      paidAmount: completedResult.paidAmount,
      isPanBill: panMode,
      taxableAmount: completedResult.taxableAmount,
      vatAmount: completedResult.vatAmount,
      operatorName: completedResult.operatorName,
      logoUrl: receiptLogoUrl,
    };
  }, [completedResult, activeCustomer, cart, products, discountAmount, mode, panMode, receiptLogoUrl]);

  function handleResetNewSale() {
    setCompletedResult(null);
    setTenderedStr("");
    setDiscountType("none");
    setDiscountValStr("");
    setDiscountNote("");
    setPaymentMethod("CASH");
    setOverrideCreditLimit(false);
    onSaleComplete();
  }

  if (!isOpen) return null;

  return (
    <div
      className={cn(
        "relative flex h-full md:min-h-0 md:overflow-hidden flex-col rounded-[22px] border border-border bg-surface p-3 sm:p-4 shadow-sm",
        className
      )}
    >
      {completedResult && receiptData ? (
        /* ── IN-PANEL SUCCESS & THERMAL RECEIPT PREVIEW ── */
        <div className="flex h-full flex-col items-center justify-between overflow-y-auto py-2 text-center space-y-4">
          <div className="flex flex-col items-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/15 text-success">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <h3 className="mt-2 text-lg font-bold text-ink">
              {lang === "ne" ? "बिक्री सम्पन्न भयो!" : "Sale Completed!"}
            </h3>
            <p className="font-mono text-xs font-semibold text-ink-muted">
              {panMode
                ? `PAN Bill #${completedResult.billNumber}`
                : `Receipt #${completedResult.billNumber}`}
            </p>
          </div>

          <div className="w-full max-w-sm rounded-2xl border border-border bg-surface-muted/40 p-4 space-y-2 text-xs">
            <div className="flex justify-between items-center font-semibold">
              <span className="text-ink-muted">{lang === "ne" ? "कुल रकम:" : "Total Charged:"}</span>
              <Amount value={completedResult.totalAmount} size="md" color="default" weight="bold" />
            </div>
            <div className="flex justify-between items-center font-semibold">
              <span className="text-ink-muted">{lang === "ne" ? "प्राप्त रकम:" : "Paid:"}</span>
              <Amount value={completedResult.paidAmount} size="md" color="success" weight="bold" />
            </div>
            {changeDue > 0 && paymentMethod === "CASH" && (
              <div className="flex justify-between items-center border-t border-border pt-2 text-sm font-bold">
                <span className="text-status-success-text">{lang === "ne" ? "फिर्ता दिनुपर्ने रकम:" : "Change to return:"}</span>
                <Amount value={changeDue} size="lg" color="success" weight="bold" />
              </div>
            )}
            {activeCustomer && (
              <div className="border-t border-border pt-2 text-left">
                <span className="text-ink-muted">{lang === "ne" ? "ग्राहक:" : "Customer:"} </span>
                <span className="font-bold text-ink">{activeCustomer.name}</span>
                <span className="flex items-center gap-1 text-xs text-ink-muted mt-0.5">
                  <span>{lang === "ne" ? "हालको बाँकी:" : "Outstanding balance:"}</span>
                  <Amount value={activeCustomer.currentBalance} size="xs" color="muted" />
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
              className="pill-secondary w-full justify-center"
            >
              <Printer className="h-4 w-4" />
              <span>{lang === "ne" ? "बिल प्रिन्ट गर्नुहोस्" : "Print Receipt"}</span>
            </Button>

            <Button
              size="lg"
              onClick={handleResetNewSale}
              className="pill-primary w-full justify-center shadow-xs"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{lang === "ne" ? "नयाँ बिल (New Sale)" : "New Sale"}</span>
            </Button>
          </div>
        </div>
      ) : (
        /* ── INLINE SLIDE-IN PAYMENT PANEL ── */
        <div className="flex h-full flex-col overflow-hidden">
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-border/70 pb-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-ink-muted hover:text-ink cursor-pointer"
                title="Back to bill items"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <h3 className="text-base font-bold text-ink">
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

          <div className="flex-1 overflow-y-auto my-2 space-y-2.5 pr-1 scrollbar-thin [scrollbar-gutter:stable]">
            {/* Compact Net Total Summary Card */}
            <div className="rounded-2xl border border-brand/20 bg-brand/5 px-3.5 py-2 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                  {lang === "ne" ? "भुक्तानी गर्नुपर्ने कुल रकम" : "Total Amount to Pay"}
                </p>
                {vatBreakdown && (
                  <p className="mt-0.5 text-xs text-ink-muted font-medium">
                    {lang === "ne" ? "करयोग्य:" : "Tax:"} {formatNPR(vatBreakdown.taxable)} + {formatNPR(vatBreakdown.vat)} VAT
                  </p>
                )}
                {discountAmount > 0 && (
                  <p className="mt-0.5 text-xs font-bold text-status-danger-text">
                    {lang === "ne" ? `छुट: -${formatNPR(discountAmount)}` : `Disc: -${formatNPR(discountAmount)}`}
                  </p>
                )}
              </div>
              <Amount value={netTotal} size="2xl" color="brand" weight="bold" animated />
            </div>

            {/* Payment Method Switch: Cash / QR / Udharo / Split */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "भुक्तानी विधि" : "Payment Method"}
              </label>
              <Segmented aria-label="Payment Method" className="w-full">
                <SegmentedItem
                  checked={paymentMethod === "CASH"}
                  onClick={() => setPaymentMethod("CASH")}
                >
                  <Banknote size={14} className="inline mr-1" />
                  {lang === "ne" ? "नगद" : "Cash"}
                </SegmentedItem>
                <SegmentedItem
                  checked={paymentMethod === "QR"}
                  onClick={() => setPaymentMethod("QR")}
                >
                  <QrCode size={14} className="inline mr-1" />
                  {lang === "ne" ? "QR पे" : "QR Pay"}
                </SegmentedItem>
                <SegmentedItem
                  checked={paymentMethod === "UDHARO"}
                  onClick={() => setPaymentMethod("UDHARO")}
                >
                  <HandCoins size={14} className="inline mr-1" />
                  {lang === "ne" ? "उधारो" : "Udharo"}
                </SegmentedItem>
                <SegmentedItem
                  checked={paymentMethod === "SPLIT"}
                  onClick={() => setPaymentMethod("SPLIT")}
                >
                  <CreditCard size={14} className="inline mr-1" />
                  {lang === "ne" ? "छुट्टाछुट्टै" : "Split"}
                </SegmentedItem>
              </Segmented>
            </div>

            {/* Customer Picker */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "ग्राहक" : "Customer"}
                {paymentMethod === "UDHARO" && (
                  <span className="text-danger ml-1">*</span>
                )}
              </label>
              <CustomerPicker
                customers={customers}
                selectedId={selectedCustomerId}
                onSelect={(id) => setSelectedCustomerId(id)}
              />

              {/* Credit Limit Alert Banner */}
              {creditLimitStatus && (
                <div
                  className={cn(
                    "mt-2 rounded-xl p-2.5 text-xs border",
                    creditLimitStatus.isExceeded
                      ? "border-danger/40 bg-danger/10 text-danger"
                      : creditLimitStatus.isNearLimit
                      ? "border-warning/40 bg-warning/10 text-warning-foreground"
                      : "border-border bg-surface-muted text-ink-muted"
                  )}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="flex items-center gap-1">
                      <ShieldAlert size={14} />
                      {lang === "ne" ? "उधारो सीमा:" : "Credit Limit:"} {formatNPR(creditLimitStatus.limit)}
                    </span>
                    <span>
                      {lang === "ne" ? "पुग्ने बाँकी:" : "New Total:"} {formatNPR(creditLimitStatus.projectedTotal)}
                    </span>
                  </div>

                  {creditLimitStatus.isExceeded && (
                    <div className="mt-2 border-t border-danger/20 pt-2">
                      {creditOverridePin ? (
                        <div className="flex items-center justify-between text-brand font-semibold">
                          <span className="flex items-center gap-1.5 text-xs">
                            <CheckCircle2 size={14} className="text-brand" />
                            {lang === "ne" ? "मालिकको PIN द्वारा ओभरराइड स्वीकृत" : "Owner PIN Override Approved"}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setCreditOverridePin(null);
                              setOverrideCreditLimit(false);
                            }}
                            className="text-xs text-ink-muted hover:text-danger underline cursor-pointer"
                          >
                            {lang === "ne" ? "रद्द" : "Reset"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-danger text-xs">
                            {lang === "ne" ? "उधारो सीमा नाघ्यो (१००%)" : "Limit Reached (100%)"}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setPinInput("");
                              setPinError(null);
                              setPinModalOpen(true);
                            }}
                            className="pill-primary text-xs h-7 px-2.5 bg-brand text-brand-foreground hover:bg-brand-hover"
                          >
                            <LockKeyhole size={12} className="mr-1" />
                            {lang === "ne" ? "मालिकको PIN प्रविष्ट गर्नुहोस्" : "Enter Owner PIN"}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* CASH: Tender Input & Keypad */}
            {paymentMethod === "CASH" && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-ink-muted uppercase">
                    {lang === "ne" ? "प्राप्त नगद रकम" : "Cash Received"}
                  </label>
                  {changeDue > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-status-success-text">
                      <span>{lang === "ne" ? "फिर्ता:" : "Change:"}</span>
                      <Amount value={changeDue} size="sm" color="success" weight="bold" />
                    </span>
                  )}
                </div>

                {/* Quick Cash Chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                  {quickCashOptions.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTenderedStr(String(amt))}
                      className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink hover:border-brand/40 hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
                    >
                      <Amount value={amt} size="xs" color="default" weight="semibold" />
                    </button>
                  ))}
                </div>

                {/* Keypad */}
                <div className="rounded-xl border border-border bg-surface-muted/40 p-2 space-y-1.5">
                  <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-1 font-mono text-base font-bold text-ink">
                    <span>Rs.</span>
                    <span>{tenderedStr || "0"}</span>
                  </div>

                  <div className="grid grid-cols-4 gap-1 text-xs font-bold">
                    {["1", "2", "3", "CLEAR"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKeypadPress(k)}
                        className="h-8 rounded-lg border border-border bg-surface text-ink hover:bg-surface-muted active:scale-95 transition-all cursor-pointer"
                      >
                        {k === "CLEAR" ? "C" : k}
                      </button>
                    ))}
                    {["4", "5", "6", "BACK"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKeypadPress(k)}
                        className="h-8 rounded-lg border border-border bg-surface text-ink hover:bg-surface-muted active:scale-95 transition-all cursor-pointer"
                      >
                        {k === "BACK" ? "⌫" : k}
                      </button>
                    ))}
                    {["7", "8", "9", "00"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKeypadPress(k)}
                        className="h-8 rounded-lg border border-border bg-surface text-ink hover:bg-surface-muted active:scale-95 transition-all cursor-pointer"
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
                        className="h-8 rounded-lg border border-border bg-surface text-ink hover:bg-surface-muted active:scale-95 transition-all cursor-pointer"
                      >
                        {k === "EXACT" ? "=" : k}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* QR PAY: Fast Fonepay / eSewa Online Modal */}
            {paymentMethod === "QR" && (
              <div className="rounded-2xl border border-border bg-surface p-4 text-center space-y-3">
                <div className="flex items-center justify-center gap-2 text-brand font-bold text-sm">
                  <Smartphone size={18} />
                  <span>{lang === "ne" ? "Fonepay / eSewa / बैंक QR" : "Fonepay / Online QR"}</span>
                </div>
                {paymentQrDataUrl ? (
                  <img
                    src={paymentQrDataUrl}
                    alt="Payment QR"
                    className="mx-auto h-36 w-36 rounded-xl border border-border shadow-xs"
                  />
                ) : (
                  <div className="flex h-32 w-32 mx-auto items-center justify-center rounded-xl border border-dashed border-border bg-surface-muted text-ink-muted text-xs">
                    <QrCode size={36} className="text-ink-muted/50" />
                  </div>
                )}
                <p className="text-xs text-ink-muted">
                  {lang === "ne"
                    ? `ग्राहकले रु. ${formatNPR(netTotal)} स्क्यान गरेपछि "Complete Sale" थिच्नुहोस्।`
                    : `Ask customer to scan Rs. ${formatNPR(netTotal)}, then press Complete Sale.`}
                </p>
              </div>
            )}

            {/* SPLIT PAY: Multi-tender List */}
            {paymentMethod === "SPLIT" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-bold text-ink-muted uppercase">
                    {lang === "ne" ? "भुक्तानीका अंशहरू" : "Split Tender Lines"}
                  </label>
                  <span
                    className={cn(
                      "font-bold",
                      Math.abs(splitRemaining) <= 0.05
                        ? "text-success"
                        : "text-danger"
                    )}
                  >
                    {Math.abs(splitRemaining) <= 0.05
                      ? lang === "ne"
                        ? "बराबर मिल्यो ✓"
                        : "Fully Settled ✓"
                      : `${lang === "ne" ? "बाँकी:" : "Remaining:"} ${formatNPR(splitRemaining)}`}
                  </span>
                </div>

                <div className="space-y-2">
                  {splitLines.map((line, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 rounded-xl border border-border bg-surface p-2"
                    >
                      <select
                        value={line.method}
                        onChange={(e) =>
                          updateSplitLine(idx, { method: e.target.value as SplitPaymentMethod })
                        }
                        className="rounded-lg border border-border bg-surface px-2 py-1 text-xs font-semibold text-ink"
                      >
                        <option value="CASH">Cash (नगद)</option>
                        <option value="FONEPAY">Fonepay QR</option>
                        <option value="ESEWA">eSewa</option>
                        <option value="KHALTI">Khalti</option>
                        <option value="CARD">POS Card</option>
                        <option value="BANK">Bank Transfer</option>
                        <option value="UDHARO">Udharo (Khata)</option>
                      </select>

                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={line.amount}
                        onChange={(e) => updateSplitLine(idx, { amount: e.target.value })}
                        placeholder="Amount"
                        className="h-8 flex-1 rounded-lg border border-border bg-surface px-2 text-right font-mono text-xs font-bold text-ink"
                      />

                      {splitLines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSplitLine(idx)}
                          className="text-danger hover:opacity-80 p-1"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addSplitLine}
                  className="pill-secondary w-full text-xs"
                >
                  <Plus size={13} />
                  {lang === "ne" ? "थप भुक्तानी विधि जोड्नुहोस्" : "Add Payment Method"}
                </Button>
              </div>
            )}
          </div>

          {/* Footer Complete CTA */}
          <div className="shrink-0 border-t border-border/70 pt-3 space-y-2">
            <Button
              size="lg"
              disabled={
                loading ||
                (paymentMethod === "UDHARO" && !selectedCustomerId) ||
                (paymentMethod === "SPLIT" && Math.abs(splitRemaining) > 0.05) ||
                (creditLimitStatus?.isExceeded && !creditOverridePin)
              }
              onClick={handleCompleteSale}
              className="pill-primary w-full justify-center shadow-xs"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{lang === "ne" ? "बिल बनाउँदै..." : "Processing Sale..."}</span>
                </>
              ) : (
                <>
                  <span>{lang === "ne" ? "बिक्री पूरा गर्नुहोस्" : "Complete Sale"}</span>
                  <span className="pointer-coarse:hidden font-mono text-xs opacity-70">(Enter)</span>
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

      {/* Owner PIN Verification Modal for Credit Limit Override */}
      <Dialog open={pinModalOpen} onOpenChange={setPinModalOpen}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-bold">
              <LockKeyhole size={16} className="text-brand" />
              {lang === "ne" ? "मालिकको PIN प्रविष्ट गर्नुहोस्" : "Enter Owner PIN"}
            </DialogTitle>
            <DialogDescription className="text-xs text-ink-muted">
              {lang === "ne"
                ? "ग्राहकको उधारो सीमा नाघ्न मालिकको PIN प्रमाणीकरण आवश्यक छ।"
                : "Owner PIN verification is required to authorize credit limit override."}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (pinInput.length < 4 || pinVerifying) return;
              setPinVerifying(true);
              setPinError(null);
              try {
                const res = await verifyOwnerPinAction(pinInput.trim());
                if (res.ok) {
                  setCreditOverridePin(pinInput.trim());
                  setOverrideCreditLimit(true);
                  setPinModalOpen(false);
                  setPinInput("");
                  toast.success(
                    lang === "ne" ? "मालिकको PIN प्रमाणित भयो।" : "Owner PIN verified successfully."
                  );
                } else {
                  setPinError(res.error || "Incorrect PIN");
                }
              } catch (err: any) {
                setPinError(err.message || "Failed to verify PIN");
              } finally {
                setPinVerifying(false);
              }
            }}
            className="space-y-3 pt-2"
          >
            <Input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={8}
              autoFocus
              placeholder="••••"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
              className="text-center text-lg tracking-widest font-mono"
            />
            {pinError && <p className="text-xs text-danger font-medium">{pinError}</p>}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPinModalOpen(false)}
                className="pill-secondary text-xs"
              >
                {lang === "ne" ? "रद्द" : "Cancel"}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={pinInput.length < 4 || pinVerifying}
                className="pill-primary text-xs"
              >
                {pinVerifying ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : (
                  <KeyRound size={12} className="mr-1" />
                )}
                {lang === "ne" ? "प्रमाणित गर्नुहोस्" : "Verify & Override"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
