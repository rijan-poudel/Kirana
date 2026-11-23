"use client";

import { NativeSelect } from "@/components/ui/native-select";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useId } from "react";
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
import { InfoTip } from "@/components/ui/info-tip";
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
import type { PendingCheckout } from "@/lib/pending-checkout";
import { verifyOwnerPinAction } from "@/actions/security-actions";
import type {
  CheckoutResult,
  CustomerOption,
  PriceMode,
  ProductCardData,
  ReceiptData,
  SplitPaymentLine,
  SplitPaymentMethod,
} from "@/lib/types";
import { cartLineTotal, quoteAllowsPayment, type CartLine } from "@/hooks/use-cart";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { useEntryDraft } from "@/hooks/use-entry-draft";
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
  onPanModeChange,
  isOpen,
  onClose,
  onSaleComplete,
  onSaleSaved,
  pendingCheckout,
  onPendingCheckoutChange,
  onCustomerCreated,
  pricingReady,
  onPricingChanged,
  onCustomerChange,
  paymentQrDataUrl,
  receiptWidthMm,
  receiptLogoUrl,
  initialDiscount,
  onDiscountChange,
  className,
}: {
  cart: CartLine[];
  products: ProductCardData[];
  customers: CustomerOption[];
  pinnedCustomerId: string | null;
  mode: PriceMode;
  panMode: boolean;
  onPanModeChange: (enabled: boolean) => void;
  isOpen: boolean;
  onClose: () => void;
  onSaleComplete: () => void;
  onSaleSaved: () => void;
  pendingCheckout: PendingCheckout | null;
  onPendingCheckoutChange: (attempt: PendingCheckout | null) => void;
  onCustomerCreated?: (customer: CustomerOption) => void;
  pricingReady: boolean;
  onPricingChanged: () => void;
  onCustomerChange: (customerId: string | null) => void;
  paymentQrDataUrl?: string | null;
  receiptWidthMm?: number;
  receiptLogoUrl?: string | null;
  onDiscountChange?: (discount: { type: "none" | "flat" | "percent"; value: number; note?: string }) => void;
  initialDiscount?: { type: "none" | "flat" | "percent"; value: number; note?: string } | null;
  className?: string;
}) {
  const { lang, t } = useLanguage();
  const paymentId = useId();
  const paymentViewportRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = paymentViewportRef.current;
    if (!isOpen || !panel || pendingCheckout) return;
    const viewport = window.visualViewport;
    const header = document.getElementById("shop-header");
    function update() {
      if (!panel || window.innerWidth >= 768) return;
      const offset = viewport?.offsetTop ?? 0;
      const top = Math.max(offset, header?.getBoundingClientRect().bottom ?? 0) + 8;
      const height = Math.max(240, (viewport?.height ?? window.innerHeight) + offset - top - 12);
      panel.style.setProperty("--checkout-top", `${top}px`);
      panel.style.setProperty("--checkout-height", `${height}px`);
    }
    update();
    const observer = new ResizeObserver(update);
    if (header) observer.observe(header);
    window.addEventListener("resize", update);
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, [isOpen, pendingCheckout]);


  const billDiscount = pendingCheckout?.input.discount ?? initialDiscount;
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    pendingCheckout ? pendingCheckout.input.customerId : pinnedCustomerId
  );
  const discountType = billDiscount?.type ?? "none";
  const discountValStr = billDiscount?.value?.toString() ?? "";
  const discountNote = billDiscount?.note ?? "";
  const signature = JSON.stringify([mode, discountType, discountValStr, cart.map((line) =>
    [line.productId, line.unitName, line.quantity, line.rate]
  )]);
  const initialPayment = {
    signature,
    paymentMethod: pendingCheckout?.paymentMethod ?? ("CASH" as PaymentMethod),
    tendered: pendingCheckout?.cashTendered?.toString() ?? null,
    pan: panMode,
    splitLines: pendingCheckout?.paymentMethod === "SPLIT"
      ? pendingCheckout.input.payments?.map((line) => ({ ...line, amount: String(line.amount), reference: line.reference ?? undefined })) ?? []
      : [{ method: "CASH", amount: "" }, { method: "FONEPAY", amount: "" }] as SplitLineState[],
  };
  const paymentDraft = useEntryDraft("counter-payment", initialPayment);
  const { paymentMethod, splitLines, tendered } = paymentDraft.value;
  const hasPaymentDraft = paymentDraft.saved?.signature === signature;

  function setPaymentMethod(value: PaymentMethod) {
    paymentDraft.update((current) => ({ ...current, signature, paymentMethod: value, tendered: null }));
  }
  function setSplitLines(change: (current: SplitLineState[]) => SplitLineState[]) {
    paymentDraft.update((current) => ({ ...current, signature, splitLines: change(current.splitLines) }));
  }
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [completedResult, setCompletedResult] = useState<CheckoutResult | null>(null);
  const [completedTendered, setCompletedTendered] = useState<number | null>(null);

  const [creditOverridePin, setCreditOverridePin] = useState<string | null>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinVerifying, setPinVerifying] = useState(false);

  // Keep the completed bill's customer when the active cart is cleared.
  useEffect(() => {
    if (!pendingCheckout && !completedResult) setSelectedCustomerId(pinnedCustomerId);
  }, [pinnedCustomerId, pendingCheckout, completedResult]);

  // Gross items total
  const grossTotal = useMemo(
    () => round2(cart.reduce((sum, l) => sum + cartLineTotal(l), 0)),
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

  const tenderedStr = tendered ?? (paymentMethod === "UDHARO" ? "0" : netTotal > 0 ? String(netTotal) : "");
  function setTenderedStr(change: string | ((value: string) => string)) {
    paymentDraft.update((current) => ({
      ...current, signature, tendered: typeof change === "string" ? change : change(current.tendered ?? tenderedStr),
    }));
  }

  const tenderedAmount = parseFloat(tenderedStr) || 0;
  const changeDue = round2(Math.max(0, tenderedAmount - netTotal));
  const udharoAdded = round2(Math.max(0, netTotal - tenderedAmount));

  const splitAmounts = splitLines.map((line) => ({ ...line, value: line.amount.trim() === "" ? 0 : round2(Number(line.amount)) }));
  const invalidSplit = splitAmounts.some((line) => !Number.isFinite(line.value) || line.value < 0 || Number(line.amount) < 0);
  const splitTotal = round2(splitAmounts.reduce((total, line) => total + (Number.isFinite(line.value) ? line.value : 0), 0));
  const splitRemaining = round2(netTotal - splitTotal);
  const splitCredit = round2(splitAmounts.reduce((total, line) => line.method === "UDHARO" && line.value > 0 ? total + line.value : total, 0));
  const digitalLines = paymentMethod === "QR"
    ? [{ method: "FONEPAY", value: netTotal }]
    : paymentMethod === "SPLIT"
      ? splitAmounts.filter((line) => line.method !== "CASH" && line.method !== "UDHARO" && line.value > 0)
      : [];
  const digitalTotal = round2(digitalLines.reduce((total, line) => total + line.value, 0));
  const qrAmount = round2(digitalLines.reduce((total, line) =>
    ["FONEPAY", "ESEWA", "KHALTI"].includes(line.method) ? total + line.value : total, 0));
  const paymentSignature = JSON.stringify([paymentMethod, netTotal, digitalLines]);
  const [verifiedPayment, setVerifiedPayment] = useState<string | null>(null);
  const paymentConfirmed = digitalTotal <= 0 || verifiedPayment === paymentSignature;
  useEffect(() => { setVerifiedPayment(null); }, [paymentSignature]);

  const blockedLine = cart.find((line) => line.quote && (
    (line.priceSelection?.kind === "standard" && !!line.quote.issue) ||
    !quoteAllowsPayment(line.quote, cartLineTotal(line), grossTotal, netTotal)
  ));
  let pricingIssue: string | null = null;
  if (blockedLine) {
    const name = products.find((product) => product.id === blockedLine.productId)?.name ?? t("this item", "यो सामान");
    pricingIssue = blockedLine.quote?.floorRate === null
      ? t(`Enter the cost price for ${name} in Stock before taking payment.`, `भुक्तानी लिनुअघि स्टकमा ${name} को लागत मूल्य राख्नुहोस्।`)
      : t(`Review the price or discount for ${name} before taking payment.`, `भुक्तानी लिनुअघि ${name} को मूल्य वा छुट जाँच गर्नुहोस्।`);
  }
  if (blockedLine?.quote?.minimumSubtotal != null && discountAmount > 0 && grossTotal > 0) {
    const allocated = cartLineTotal(blockedLine) / grossTotal * netTotal;
    if (allocated + 1e-9 < blockedLine.quote.minimumSubtotal) {
      const name = products.find((product) => product.id === blockedLine.productId)?.name ?? t("this item", "यो सामान");
      pricingIssue = t(
        `The discount leaves ${name} at ${formatNPR(allocated)}, below its minimum of ${formatNPR(blockedLine.quote.minimumSubtotal)}. Reduce or remove the discount.`,
        `छुटपछि ${name} को रकम ${formatNPR(allocated)} हुन्छ, जुन न्यूनतम ${formatNPR(blockedLine.quote.minimumSubtotal)} भन्दा कम छ। छुट घटाउनुहोस् वा हटाउनुहोस्।`
      );
    }
  }
  const pricingBlocked = !pricingReady || !!pricingIssue;

  const nextRoundCash = Math.max(1500, (Math.floor(netTotal / 500) + 1) * 500);
  const quickCashOptions = [100, 200, 500, 1000, nextRoundCash, nextRoundCash + 500, nextRoundCash + 1000, nextRoundCash + 1500]
    .filter((amount) => amount > netTotal).slice(0, 2);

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
        ? splitCredit
        : paymentMethod === "CASH"
        ? udharoAdded
        : 0;

    const projectedTotal = round2(activeCustomer.currentBalance + projectedUdharo);
    const isExceeded = projectedUdharo > 0 && projectedTotal >= limit;
    const isNearLimit = !isExceeded && projectedTotal >= limit * 0.8;

    return {
      limit,
      projectedTotal,
      isExceeded,
      isNearLimit,
    };
  }, [activeCustomer, paymentMethod, netTotal, splitCredit, udharoAdded]);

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

  async function submitAttempt(attempt: PendingCheckout, pin?: string | null) {
    try {
      const result = await checkout({ ...attempt.input, creditOverridePin: pin });
      if (!result.ok) {
        playErrorBuzz();
        if (result.code === "SALE_VOIDED") {
          paymentDraft.clear(initialPayment);
          onSaleSaved();
          onPendingCheckoutChange(null);
          onSaleComplete();
        } else if (result.code !== "SALE_UNCERTAIN") {
          onPendingCheckoutChange(null);
        }
        if (result.code === "PRICING_CHANGED") onPricingChanged();
        toast.error(result.error);
        return;
      }

      setSelectedCustomerId(attempt.input.customerId);
      setCompletedTendered(attempt.cashTendered);
      setCompletedResult(result.data);
      paymentDraft.clear(initialPayment);
      onSaleSaved();
      onPendingCheckoutChange(null);
      playSuccessChime();
      toast.success(t(`Sale saved · Bill #${result.data.billNumber ?? ""}`, `बिक्री सुरक्षित · बिल #${result.data.billNumber ?? ""}`));
    } catch {
      playErrorBuzz();
      toast.error(t("The sale response was interrupted. Check this sale before starting another bill.", "बिक्रीको जवाफ रोकियो। अर्को बिल अघि यो बिक्री जाँच्नुहोस्।"));
    }
  }

  async function retryPendingCheckout() {
    if (!pendingCheckout || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      await submitAttempt(pendingCheckout);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  // Complete checkout action
  async function handleCompleteSale() {
    if (cart.length === 0 || pricingBlocked || submitting.current || completedResult || pendingCheckout) return;

    if ((paymentMethod === "UDHARO" || (paymentMethod === "CASH" && udharoAdded > 0)) && !selectedCustomerId) {
      playErrorBuzz();
      toast.error(
        lang === "ne"
          ? "उधारो बिलका लागि ग्राहक छान्नुहोस्।"
          : "Please select a customer for Udharo billing."
      );
      return;
    }

    if (paymentMethod === "SPLIT") {
      if (invalidSplit || splitRemaining !== 0) {
        playErrorBuzz();
        toast.error(
          lang === "ne"
            ? `रकम मिलेन। बाँकी: ${formatNPR(splitRemaining)}`
            : `Split amounts must match bill total. Difference: ${formatNPR(splitRemaining)}`
        );
        return;
      }
      if (splitCredit > 0 && !selectedCustomerId) {
        playErrorBuzz();
        toast.error(
          lang === "ne"
            ? "उधारो अंशका लागि ग्राहक छान्नुहोस्।"
            : "Please select a customer for the Udharo portion."
        );
        return;
      }
    }

    if (!paymentConfirmed) {
      toast.error(t("Confirm the digital payment before saving the sale.", "बिक्री सुरक्षित गर्नुअघि डिजिटल भुक्तानी पुष्टि गर्नुहोस्।"));
      return;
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

    submitting.current = true;
    setLoading(true);

    try {
      const itemsPayload = cart.map((line) => {
        const prod = products.find((p) => p.id === line.productId);
        const baseUnit = prod?.baseUnit ?? "pcs";
        const factor = line.quote?.factor ?? prod?.units.find((u) => u.name === line.unitName)?.factor ?? 1;
        const unitPrice = line.rate / factor;

        return {
          productId: line.productId,
          quantity: line.quantity,
          unitName: line.unitName === baseUnit ? undefined : line.unitName,
          unitPrice,
          pricing: line.quote && line.priceSelection ? {
            token: line.quote.token,
            choice: line.priceSelection.kind,
            reason: line.priceSelection.kind === "manual" ? line.priceSelection.reason : undefined,
          } : undefined,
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
        actualPaid = round2(splitTotal - splitCredit);
        paymentsPayload = splitAmounts.filter((line) => line.value > 0).map((line) => ({
          method: line.method,
          amount: line.value,
          reference: line.reference?.trim() || null,
        }));
      }

      const input: PendingCheckout["input"] = {
        attemptId: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join(""),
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
      };
      const attempt: PendingCheckout = { input, paymentMethod, cashTendered: paymentMethod === "CASH" ? tenderedAmount : null };
      onPendingCheckoutChange(attempt);
      await submitAttempt(attempt, creditOverridePin);
    } catch {
      toast.error(t("Could not prepare the sale. Try again.", "बिक्री तयार गर्न सकिएन। फेरि प्रयास गर्नुहोस्।"));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  // Update shortcuts with the rendered payment method before another key can
  // use stale cash/QR verification state.
  useLayoutEffect(() => {
    if (!isOpen) return;

    function onKeyDown(e: KeyboardEvent) {
      if (pendingCheckout || submitting.current || e.defaultPrevented || e.isComposing || e.repeat) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest("[role=dialog]")) return;
      const isTyping = target?.tagName === "TEXTAREA" || target?.tagName === "INPUT" || target?.isContentEditable;

      // When completed: Enter, Space, Escape, or 'N' starts a New Sale
      if (completedResult) {
        if ((e.key === "Enter" && !isTyping && !(target?.closest("button, a"))) || e.key === "Escape" || (e.key.toLowerCase() === "n" && !isTyping)) {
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

      if (!isTyping && !target?.closest("button, a, select")) {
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
  });

  // Construct receipt data for printing
  const receiptData: ReceiptData | null = useMemo(() => {
    if (!completedResult) return null;
    return {
      id: completedResult.transactionId,
      billNumber: completedResult.billNumber,
      createdAt: completedResult.createdAt ?? new Date().toISOString(),
      type: completedResult.type,
      customerLabel: activeCustomer?.name ?? null,
      paymentStatus: completedResult.paymentStatus,
      payments: completedResult.payments,
      items: completedResult.lines.map((line) => ({
        name: line.name,
        quantity: line.quantity,
        unitName: line.unitName === line.baseUnit ? "" : line.unitName,
        baseUnit: line.baseUnit,
        unitPrice: line.quantity > 0 ? line.subtotal / line.quantity : line.unitPrice,
        subtotal: line.subtotal,
      })),
      discountAmount: completedResult.discountAmount,
      totalAmount: completedResult.totalAmount,
      paidAmount: completedResult.paidAmount,
      isPanBill: completedResult.isPanBill,
      taxableAmount: completedResult.taxableAmount,
      vatAmount: completedResult.vatAmount,
      operatorName: completedResult.operatorName,
      logoUrl: receiptLogoUrl,
    };
  }, [completedResult, activeCustomer, receiptLogoUrl]);

  function handleResetNewSale() {
    setCompletedResult(null);
    onSaleComplete();
  }

  if (!isOpen) return null;
  if (pendingCheckout) {
    return (
      <section className="flex h-full min-h-56 flex-col items-start justify-center gap-3 rounded-panel border border-border bg-surface p-5">
        <h2 className="font-heading text-xl font-bold">{t("Confirm this sale", "यो बिक्री पुष्टि गर्नुहोस्")}</h2>
        <p className="text-sm text-ink-muted">
          {t("The last reply was interrupted. Check whether this bill was saved before starting another.", "बिक्रीको जवाफ रोकियो। अर्को बिल सुरु गर्नुअघि यो बिल सुरक्षित भयो कि जाँच्नुहोस्।")}
        </p>
        <Button className="min-h-12" onClick={retryPendingCheckout} disabled={loading}>
          {loading && <Loader2 className="animate-spin" />}
          {loading ? t("Checking sale…", "बिक्री जाँच हुँदैछ…") : t("Check or finish sale", "बिक्री जाँच वा पूरा गर्नुहोस्")}
        </Button>
      </section>
    );
  }

  const completedChange = completedResult && completedTendered !== null
    ? round2(Math.max(0, completedTendered - completedResult.totalAmount))
    : 0;

  const keyClass = "h-9 coarse:min-h-11 rounded-lg bg-surface-muted text-sm tabular-nums text-ink hover:bg-brand-soft active:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ring transition-colors cursor-pointer";
  return (
    <div
      ref={paymentViewportRef}
      data-payment-panel
      className={cn(
        "surface-card fixed inset-x-3 z-40 top-[var(--checkout-top,7rem)] flex h-[var(--checkout-height,calc(100dvh-8rem))] min-h-0 flex-col overflow-hidden p-3 sm:p-4 md:static md:z-auto md:h-full",
        className
      )}
    >
      {completedResult && receiptData ? (
        /* ── IN-PANEL SUCCESS & THERMAL RECEIPT PREVIEW ── */
        <div className="flex h-full flex-col items-center justify-between gap-6 overflow-y-auto py-2 text-center">
          <div className="w-full max-w-sm space-y-4">
          <div className="flex flex-col items-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/15 text-success">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <h3 className="mt-2 text-lg font-bold text-ink">
              {lang === "ne" ? "बिक्री सम्पन्न भयो!" : "Sale Completed!"}
            </h3>
            <p className="font-mono text-xs font-semibold text-ink-muted">
              {completedResult.isPanBill
                ? `PAN Bill #${completedResult.billNumber}`
                : `Receipt #${completedResult.billNumber}`}
            </p>
          </div>

          {(completedChange > 0 || completedResult.dueAmount > 0) && (
            <div role="status" className="w-full max-w-sm rounded-card border border-border bg-brand-soft p-4 text-left" data-testid="sale-payment-result">
              <p className="text-sm font-semibold text-brand-ink">
                {completedChange > 0 ? t("Change to return:", "फिर्ता दिनुपर्ने रकम:") : t("Added to khata:", "खातामा थपिएको:")}
              </p>
              <p className="mt-2 break-words text-3xl font-bold tabular-nums text-ink">
                {formatNPR(completedChange > 0 ? completedChange : completedResult.dueAmount)}
              </p>
              {completedChange > 0 && completedResult.dueAmount > 0 && <p className="mt-2 text-sm text-ink-muted">{t("Added to khata:", "खातामा थपिएको:")} {formatNPR(completedResult.dueAmount)}</p>}
            </div>
          )}

          <div className="w-full max-w-sm rounded-2xl bg-surface-muted p-4 space-y-2 text-sm">
            <div className="flex justify-between items-center font-semibold">
              <span className="text-ink-muted">{lang === "ne" ? "कुल रकम:" : "Total Charged:"}</span>
              <Amount value={completedResult.totalAmount} size="md" color="default" weight="bold" />
            </div>
            {completedResult.paidAmount !== completedResult.totalAmount && <div className="flex justify-between items-center font-semibold">
              <span className="text-ink-muted">{lang === "ne" ? "प्राप्त रकम:" : "Paid:"}</span>
              <Amount value={completedResult.paidAmount} size="md" color="default" weight="bold" />
            </div>}
            {activeCustomer && (
              <div className="border-t border-border pt-2 text-left">
                <span className="text-ink-muted">{lang === "ne" ? "ग्राहक:" : "Customer:"} </span>
                <span className="font-bold text-ink">{activeCustomer.name}</span>

              </div>
            )}
          </div>

          </div>

          {/* Action buttons: Print & New Sale */}
          <div className="sticky bottom-0 w-full max-w-sm shrink-0 space-y-2.5 bg-surface py-2">
            <ReceiptPrintPortal widthMm={receiptWidthMm}>
              <Receipt
                data={receiptData}
                tenderedAmount={completedTendered ?? undefined}
                changeAmount={completedChange}
                paymentQrDataUrl={paymentQrDataUrl}
              />
            </ReceiptPrintPortal>

            <Button
              size="lg"
              onClick={handleResetNewSale}
              className="min-h-12 w-full justify-center shadow-xs"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{lang === "ne" ? "नयाँ बिल (New Sale)" : "New Sale"}</span>
            </Button>

            <Button
              variant="outline"
              size="lg"
              onClick={() => window.print()}
              className="w-full justify-center"
            >
              <Printer className="h-4 w-4" />
              <span>{lang === "ne" ? "बिल प्रिन्ट गर्नुहोस्" : "Print Receipt"}</span>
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
                disabled={loading}
                className="flex size-9 coarse:size-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink-muted hover:text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={lang === "ne" ? "चालु बिलमा फर्कनुहोस्" : "Back to bill items"}
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <h3 className="text-base font-bold text-ink">
                {lang === "ne" ? "भुक्तानी तथा बिलिङ" : "Tender & Checkout"}
              </h3>
            </div>


          </div>

            {/* Compact Net Total Summary Card */}
            <div className="rounded-card bg-surface-muted mt-3 shrink-0 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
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
                  <p className="mt-0.5 text-xs font-medium text-ink-muted">
                    {lang === "ne" ? `छुट: -${formatNPR(discountAmount)}` : `Disc: -${formatNPR(discountAmount)}`}
                  </p>
                )}
              </div>
              <Amount value={netTotal} size="2xl" color="default" weight="semibold" />
            </div>

          <div inert={loading} aria-busy={loading} className="min-h-0 flex-1 overflow-y-auto my-2 space-y-2.5 pr-1 scrollbar-thin [scrollbar-gutter:stable]">
            {hasPaymentDraft && (
              <Button type="button" variant="outline" onClick={() => {
                onPanModeChange(paymentDraft.saved!.pan);
                paymentDraft.resume();
              }}>{t("Continue payment draft", "भुक्तानीको मस्यौदा जारी राख्नुहोस्")}</Button>
            )}
            {/* Payment Method Switch: Cash / QR / Udharo / Split */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span id={`${paymentId}-method-label`} className="text-xs font-bold text-ink-muted uppercase">
                  {t("Payment Method", "भुक्तानी विधि")}
                </span>
                <InfoTip label={t("About payment methods", "भुक्तानी विधिबारे जानकारी")}>
                  <p className="text-sm leading-relaxed text-ink-muted">
                    {paymentMethod === "CASH" ? t("Enter the cash received. Any change or unpaid balance is shown below.", "प्राप्त नगद लेख्नुहोस्। फिर्ता वा तिर्न बाँकी रकम तल देखिन्छ।")
                      : paymentMethod === "QR" ? t("Check the payment in your banking app, then confirm it below.", "बैंकिङ एपमा भुक्तानी जाँचेर तल पुष्टि गर्नुहोस्।")
                      : paymentMethod === "UDHARO" ? t("Choose a customer to record this bill in their khata.", "यो बिल खातामा राख्न ग्राहक छान्नुहोस्।")
                      : t("Divide the total between methods. The amounts must add up to the bill.", "जम्मा रकम विभिन्न विधिमा बाँड्नुहोस्। बाँडिएको रकम बिलसँग मिल्नुपर्छ।")}
                  </p>
                </InfoTip>
              </div>
              <Segmented aria-labelledby={`${paymentId}-method-label`} className="grid w-full grid-cols-2 sm:flex">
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

            {/* CASH: Tender Input & Keypad */}
            {paymentMethod === "CASH" && (
              <div className="space-y-2.5">
                <label htmlFor="checkout-cash-received" className="block text-xs font-bold text-ink-muted uppercase">
                  {lang === "ne" ? "प्राप्त नगद रकम" : "Cash Received"}
                </label>

                  <div className="relative text-sm font-semibold text-ink">
                    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 z-10 flex items-center text-ink-muted">Rs.</span>
                    <Input
                      id="checkout-cash-received"
                      aria-label={lang === "ne" ? "प्राप्त नगद रकम" : "Cash received"}
                      inputMode="decimal"
                      value={tenderedStr}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => {
                        if (/^\d*(?:\.\d{0,2})?$/.test(event.target.value)) setTenderedStr(event.target.value);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.repeat && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                          void handleCompleteSale();
                        }
                      }}
                      className="h-14 w-full pl-12 text-right text-2xl! font-semibold tabular-nums coarse:h-14"
                    />
                  </div>

                {/* Quick Cash Chips */}
                <div className="grid grid-cols-3 gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setTenderedStr(String(netTotal))} className="min-h-12">
                    {lang === "ne" ? "ठ्याक्कै" : "Exact"}
                  </Button>
                  {quickCashOptions.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTenderedStr(String(amt))}
                      className="min-h-12 min-w-0 rounded-full border border-control-border bg-surface px-2 text-sm font-semibold text-ink hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Amount value={amt} size="xs" color="default" weight="semibold" className="block whitespace-normal [overflow-wrap:anywhere]" />
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  <details className="rounded-control border border-border p-2.5">
                    <summary className="cursor-pointer text-sm font-medium text-ink-muted">{t("Number pad", "अङ्क पाटी")}</summary>
                  <div className="mt-2 grid grid-cols-4 gap-1 text-xs font-bold">
                    {["1", "2", "3", "CLEAR"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        aria-label={k === "CLEAR" ? t("Clear cash amount", "नगद रकम खाली गर्नुहोस्") : undefined}
                        onClick={() => handleKeypadPress(k)}
                        className={keyClass}
                      >
                        {k === "CLEAR" ? "C" : k}
                      </button>
                    ))}
                    {["4", "5", "6", "BACK"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        aria-label={k === "BACK" ? t("Delete last digit", "अन्तिम अङ्क हटाउनुहोस्") : undefined}
                        onClick={() => handleKeypadPress(k)}
                        className={keyClass}
                      >
                        {k === "BACK" ? "⌫" : k}
                      </button>
                    ))}
                    {["7", "8", "9", "00"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKeypadPress(k)}
                        className={keyClass}
                      >
                        {k}
                      </button>
                    ))}
                    {["0", ".", "000", "EXACT"].map((k) => (
                      <button
                        key={k}
                        type="button"
                        aria-label={k === "EXACT" ? t("Use exact cash amount", "ठ्याक्कै नगद रकम राख्नुहोस्") : undefined}
                        onClick={() => {
                          if (k === "EXACT") setTenderedStr(String(netTotal));
                          else handleKeypadPress(k);
                        }}
                        className={keyClass}
                      >
                        {k === "EXACT" ? "=" : k}
                      </button>
                    ))}
                  </div>
                  </details>
                </div>
              </div>
            )}

            {/* Customer Picker */}
            <details open={activeCustomer || paymentMethod === "UDHARO" || (paymentMethod === "CASH" && udharoAdded > 0) || (paymentMethod === "SPLIT" && splitCredit > 0) ? true : undefined} className="rounded-card border border-border p-3">
              <summary className="min-h-8 cursor-pointer text-sm font-semibold text-ink">{t("Customer", "ग्राहक")} <span className="font-normal text-ink-muted">· {paymentMethod === "UDHARO" || (paymentMethod === "CASH" && udharoAdded > 0) || (paymentMethod === "SPLIT" && splitCredit > 0) ? t("Required", "अनिवार्य") : t("Optional", "वैकल्पिक")}</span></summary>
              <div className="mt-2 space-y-2">
              <label htmlFor="payment-customer-input" className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "ग्राहक" : "Customer"}
                <span className="ml-1.5 font-normal normal-case">{paymentMethod === "UDHARO" || (paymentMethod === "CASH" && udharoAdded > 0) || (paymentMethod === "SPLIT" && splitCredit > 0) ? t("Required", "अनिवार्य") : t("Optional", "वैकल्पिक")}</span>
              </label>
              <CustomerPicker
                id="payment-customer-input"
                customers={customers}
                selectedId={selectedCustomerId}
                onCustomerCreated={onCustomerCreated}
                allowClear
                onSelect={(id) => {
                  setSelectedCustomerId(id);
                  onCustomerChange(id);
                  setCreditOverridePin(null);
                }}
              />

              {activeCustomer && activeCustomer.currentBalance !== 0 && (
                <p className="rounded-lg bg-surface-muted px-2.5 py-2 text-sm">
                  {activeCustomer.currentBalance < 0
                    ? (lang === "ne" ? "ग्राहकको अग्रिम" : "Customer advance")
                    : (lang === "ne" ? "हालको बाँकी उधारो" : "Current outstanding")}{" "}
                  <strong>{formatNPR(Math.abs(activeCustomer.currentBalance))}</strong>
                </p>
              )}

              {/* Credit Limit Alert Banner */}
              {creditLimitStatus && (creditLimitStatus.isNearLimit || creditLimitStatus.isExceeded) && (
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
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-semibold">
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
                        <div className="flex items-center justify-between text-brand-ink font-semibold">
                          <span className="flex items-center gap-1.5 text-xs">
                            <CheckCircle2 size={14} className="text-brand-ink" />
                            {lang === "ne" ? "मालिकको PIN द्वारा ओभरराइड स्वीकृत" : "Owner PIN Override Approved"}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setCreditOverridePin(null);
                            }}
                            className="text-xs text-ink-muted hover:text-danger underline cursor-pointer"
                          >
                            {lang === "ne" ? "रद्द" : "Reset"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-danger text-xs">
                            {lang === "ne" ? "उधारो सीमा नाघ्यो (१००%)" : "Limit Reached (100%)"}
                          </span>
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => {
                              setPinInput("");
                              setPinError(null);
                              setPinModalOpen(true);
                            }}
                            className="bg-brand text-brand-foreground hover:bg-brand-hover"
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
            </details>


            {qrAmount > 0 && !pricingBlocked && (
              <section className="space-y-2 rounded-2xl bg-surface-muted p-3 text-center">
                <h4 className="font-semibold text-ink">{t("Amount to pay by QR", "QR बाट तिर्ने रकम")}</h4>
                <Amount value={qrAmount} size="2xl" color="brand" weight="bold" />
                {paymentQrDataUrl ? (
                  <img src={paymentQrDataUrl} alt={t("Shop payment QR", "पसलको भुक्तानी QR")} className="mx-auto h-32 w-32 rounded-xl border border-border" />
                ) : (
                  <p className="text-sm text-ink-muted">{t("Use the shop’s printed QR code.", "पसलको छापिएको QR प्रयोग गर्नुहोस्।")}</p>
                )}
              </section>
            )}

            {/* SPLIT PAY: Multi-tender List */}
            {paymentMethod === "SPLIT" && (
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-ink">{t("Split payment", "भुक्तानी बाँड्नुहोस्")}</h4>

                <div className="space-y-2">
                  {splitLines.map((line, idx) => (
                    <fieldset key={idx} className="grid min-w-0 grid-cols-2 gap-3 border-t border-border py-2">
                      <legend className="px-1 text-xs font-semibold text-ink-muted">{t(`Payment ${idx + 1}`, `भुक्तानी ${idx + 1}`)}</legend>
                      <label className="grid min-w-0 content-start gap-1.5 text-xs font-medium">
                        {t("Method", "विधि")}
                        <NativeSelect
                          aria-label={t(`Payment method ${idx + 1}`, `भुक्तानी विधि ${idx + 1}`)}
                          value={line.method}
                          onChange={(e) => updateSplitLine(idx, { method: e.target.value as SplitPaymentMethod })}
                          className="w-full"
                        >
                          <option value="CASH">{t("Cash", "नगद")}</option>
                          <option value="FONEPAY">Fonepay QR</option>
                          <option value="ESEWA">eSewa</option>
                          <option value="KHALTI">Khalti</option>
                          <option value="CARD">{t("POS Card", "POS कार्ड")}</option>
                          <option value="BANK">{t("Bank Transfer", "बैंक ट्रान्सफर")}</option>
                          <option value="UDHARO">{t("Udharo (Khata)", "उधारो (खाता)")}</option>
                        </NativeSelect>
                      </label>
                      <label className="grid min-w-0 content-start gap-1.5 text-xs font-medium">
                        {t("Amount (Rs.)", "रकम (रु.)")}
                        <Input
                          type="number" inputMode="decimal" min="0" step="0.01"
                          aria-label={t(`Payment amount ${idx + 1}`, `भुक्तानी रकम ${idx + 1}`)}
                          aria-invalid={!Number.isFinite(splitAmounts[idx].value) || Number(line.amount) < 0}
                          aria-describedby={!Number.isFinite(splitAmounts[idx].value) || Number(line.amount) < 0 ? `${paymentId}-split-error-${idx}` : undefined}
                          value={line.amount}
                          onChange={(e) => updateSplitLine(idx, { amount: e.target.value })}
                          placeholder="0.00" className="text-right tabular-nums"
                        />
                      </label>
                      {(!Number.isFinite(splitAmounts[idx].value) || Number(line.amount) < 0) && <p id={`${paymentId}-split-error-${idx}`} className="col-span-2 text-xs text-status-danger-text">{t("Enter zero or a positive amount.", "शून्य वा धनात्मक रकम लेख्नुहोस्।")}</p>}
                      <div className="col-span-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                        <Button type="button" variant="outline" size="sm"
                          aria-label={t(`Fill remaining on payment ${idx + 1}`, `बाँकी रकम भुक्तानी ${idx + 1} मा राख्नुहोस्`)}
                          onClick={() => updateSplitLine(idx, { amount: String(Math.max(0, round2(splitRemaining + (splitAmounts[idx]?.value || 0)))) })}>
                          {t("Fill balance", "बाँकी राख्नुहोस्")}
                        </Button>
                        {splitLines.length > 1 && <Button type="button" variant="ghost" size="icon-sm"
                          onClick={() => removeSplitLine(idx)}
                          aria-label={t(`Remove payment ${idx + 1}`, `भुक्तानी ${idx + 1} हटाउनुहोस्`)}
                          className="text-status-danger-text"><Trash2 size={15} /></Button>}
                      </div>
                    </fieldset>
                  ))}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addSplitLine}
                  className="w-full text-xs"
                >
                  <Plus size={13} />
                  {lang === "ne" ? "थप भुक्तानी विधि जोड्नुहोस्" : "Add Payment Method"}
                </Button>
              </div>
            )}
            <details open={panMode || undefined} className="rounded-control border border-border px-3 py-2">
              <summary className="min-h-8 cursor-pointer rounded-control py-1 text-sm font-medium text-ink-muted focus-visible:outline-2 focus-visible:outline-ring">{t("Invoice options", "बिलका विकल्पहरू")}</summary>
            <label className="flex min-h-9 cursor-pointer items-center gap-2 px-1 text-sm text-ink">
              <input
                type="checkbox"
                checked={panMode}
                disabled={loading}
                onChange={(event) => {
                  const pan = event.target.checked;
                  onPanModeChange(pan);
                  paymentDraft.update((current) => ({ ...current, signature, pan }));
                }}
                className="h-4 w-4 accent-brand"
              />
              {lang === "ne" ? "प्यान बिल जारी गर्नुहोस्" : "Issue a PAN invoice"}
            </label>

            </details>
          </div>

          {/* Footer Complete CTA */}
          <div className="shrink-0 border-t border-border/70 pt-3 space-y-2">
            {paymentMethod === "CASH" && (
              <div role="status" aria-live="polite" aria-atomic="true" data-testid="cash-payment-feedback" className="flex min-h-16 items-center justify-between gap-3 rounded-control bg-surface-muted px-3 py-2">
                <span className="min-w-0 text-sm font-medium text-ink-muted">
                  {changeDue > 0 ? t("Change to return", "फिर्ता दिनुपर्ने")
                    : udharoAdded > 0 ? t("Still due", "तिर्न बाँकी")
                    : t("Cash matches bill", "नगद बिलसँग मिल्यो")}
                </span>
                <strong className="min-w-0 max-w-[65%] text-right text-lg tabular-nums [overflow-wrap:anywhere]">
                  {changeDue > 0 ? formatNPR(changeDue) : udharoAdded > 0 ? formatNPR(udharoAdded) : "✓"}
                </strong>
              </div>
            )}
            {paymentMethod === "SPLIT" && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-1 rounded-lg bg-surface-muted px-2.5 py-1.5 text-sm">
                <span className="font-semibold">
                  {invalidSplit ? t("Enter valid amounts", "मान्य रकम लेख्नुहोस्")
                    : splitRemaining > 0 ? t("Still to allocate", "बाँड्न बाँकी")
                    : splitRemaining < 0 ? t("Over the bill total", "बिलभन्दा बढी")
                    : t("Split matches the bill", "बाँडिएको रकम बिलसँग मिल्यो")}
                </span>
                {!invalidSplit && splitRemaining !== 0 && <strong>{formatNPR(Math.abs(splitRemaining))}</strong>}
                {!invalidSplit && splitTotal > 0 && (
                  <p className="w-full text-xs text-ink-muted">
                    {t("Collected now", "अहिले प्राप्त")} {formatNPR(splitTotal - splitCredit)}
                    {splitCredit > 0 && ` · ${t("Udharo / advance", "उधारो / अग्रिम")} ${formatNPR(splitCredit)}`}
                  </p>
                )}
                {splitCredit > 0 && !selectedCustomerId && (
                  <span className="w-full text-xs font-semibold text-status-warning-text">{t("Choose a customer for the udharo portion.", "उधारोका लागि ग्राहक छान्नुहोस्।")}</span>
                )}
              </div>
            )}
            {pricingBlocked && <div className="space-y-2">
              <p role="status" className="text-xs font-semibold text-status-warning-text">{pricingIssue ?? "Checking current prices…"}</p>
              {pricingIssue && !pendingCheckout && <Button type="button" variant="outline" className="w-full" onClick={() => {
                if (discountAmount > 0 && onDiscountChange) onDiscountChange({ type: "none", value: 0 });
                else onClose();
              }}>{discountAmount > 0 && onDiscountChange ? t("Remove discount", "छुट हटाउनुहोस्") : t("Review item prices", "सामानको मूल्य जाँच गर्नुहोस्")}</Button>}
            </div>}
            {digitalTotal > 0 && !pricingBlocked && (
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={paymentConfirmed}
                  onChange={(event) => setVerifiedPayment(event.target.checked ? paymentSignature : null)}
                  className="h-4 w-4 shrink-0 accent-brand"
                />
                {t(`I verified ${formatNPR(digitalTotal)} was received digitally`, `${formatNPR(digitalTotal)} डिजिटल रूपमा प्राप्त भएको जाँचेँ`)}
              </label>
            )}
            {paymentMethod === "CASH" && udharoAdded > 0 && !selectedCustomerId && (
              <p className="text-xs font-semibold text-status-warning-text">
                {lang === "ne" ? "पूरा नगद लेख्नुहोस् वा बाँकी उधारोका लागि ग्राहक छान्नुहोस्।" : "Enter the full cash amount or choose a customer for the balance."}
              </p>
            )}
            <Button
              size="lg"
              aria-busy={loading}
              disabled={
                loading || pricingBlocked ||
                ((paymentMethod === "UDHARO" || (paymentMethod === "CASH" && udharoAdded > 0)) && !selectedCustomerId) ||
                (paymentMethod === "SPLIT" && (invalidSplit || splitRemaining !== 0 || (splitCredit > 0 && !selectedCustomerId))) ||
                !paymentConfirmed ||
                (creditLimitStatus?.isExceeded && !creditOverridePin)
              }
              onClick={handleCompleteSale}
              className="w-full justify-center shadow-xs"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{lang === "ne" ? "बिल बनाउँदै..." : "Processing Sale..."}</span>
                </>
              ) : (
                <>
                  <span>{lang === "ne" ? "बिक्री पूरा गर्नुहोस्" : "Complete Sale"}</span>
                  <span className="pointer-coarse:hidden font-mono text-xs">(Enter)</span>
                </>
              )}
            </Button>


          </div>
        </div>
      )}

      {/* Owner PIN Verification Modal for Credit Limit Override */}
      <Dialog open={pinModalOpen} onOpenChange={setPinModalOpen}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-bold">
              <LockKeyhole size={16} className="text-brand-ink" />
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
                className="text-xs"
              >
                {lang === "ne" ? "रद्द" : "Cancel"}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={pinInput.length < 4 || pinVerifying}
                className="text-xs"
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
