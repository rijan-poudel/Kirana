"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BadgePercent,
  Banknote,
  CheckCircle2,
  HandCoins,
  IndianRupee,
  Loader2,
  Printer,
  UserPlus,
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
import { FormField, parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import type { CheckoutResult, CustomerOption, PriceMode } from "@/lib/types";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { errorMessage } from "@/lib/utils";
import { receiptLabel } from "@/lib/bill-number";
import { NprFlow } from "@/components/number-flow";
import { checkout } from "@/actions/shop-actions";
import Receipt from "./receipt";
import ReceiptPrintPortal from "./receipt-print";
import CustomerPicker from "./customer-picker";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

/** Safe numeric coercion using the parse helper — 0 for invalid/empty input. */
function num(s: string): number {
  const r = parseOptionalNumber(s);
  return "error" in r || r.value === null ? 0 : r.value;
}

export type CheckoutLine = {
  productId: string;
  name: string;
  quantity: number; // as entered
  unitName: string;
  factor: number;
  baseUnit: string;
  baseQuantity: number;
  unitPrice: number; // per base unit (after any counter rate override)
  subtotal: number;
  rate: number; // per chosen unit, exactly as shown on the bill
};

type PaymentChoice = "CASH" | "PARTIAL" | "UDHARO";
type CustomerChoice = "existing" | "new";
type DiscountKind = "none" | "flat" | "percent";

export default function CheckoutDialog({
  open,
  mode,
  total,
  lines,
  customers,
  presetCustomerId,
  isPanBill = false,
  paymentQrDataUrl,
  receiptWidthMm,
  onClose,
  onSuccess,
}: {
  open: boolean;
  mode: PriceMode;
  total: number;
  lines: CheckoutLine[];
  customers: CustomerOption[];
  presetCustomerId?: string | null;
  /** Issued as a tax invoice; the server still assigns the number. */
  isPanBill?: boolean;
  /** The shop's payment QR for the printed receipt. */
  paymentQrDataUrl?: string | null;
  /** Receipt paper width for the printer (58/76/80 mm). */
  receiptWidthMm?: number;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t } = useLanguage();
  const [choice, setChoice] = useState<PaymentChoice>("CASH");
  const [paidText, setPaidText] = useState("");
  const [customerChoice, setCustomerChoice] = useState<CustomerChoice>("existing");
  const [customerId, setCustomerId] = useState("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [discountType, setDiscountType] = useState<DiscountKind>("none");
  const [discountText, setDiscountText] = useState("");
  const [discountNote, setDiscountNote] = useState("");
  const [tenderedText, setTenderedText] = useState("");
  const [errors, setErrors] = useState<{ discount?: string; paid?: string }>({});

  // Fresh state every time the modal opens. Gated on the closed→open transition:
  // server actions re-validate the page while the dialog is open, which hands the
  // monkey a *fresh* `customers` array and would otherwise reset the form and wipe
  // a completed receipt mid-display.
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setChoice("CASH");
    setPaidText("");
    // Prefill the cash to collect: when the pinned customer holds advance, the
    // till needs only the difference, not the full bill.
    const preset = presetCustomerId ? customers.find((c) => c.id === presetCustomerId) ?? null : null;
    const presetAdvance = preset ? round2(Math.max(-preset.currentBalance, 0)) : 0;
    tenderedDirtyRef.current = false;
    setTenderedText(String(round2(Math.max(total - Math.min(presetAdvance, total), 0))));
    setDiscountType("none");
    setDiscountText("");
    setDiscountNote("");
    setCustomerChoice(customers.length > 0 ? "existing" : "new");
    // A customer pinned on the counter carries straight into checkout.
    setCustomerId(presetCustomerId && customers.some((c) => c.id === presetCustomerId) ? presetCustomerId : "");
    setNewName("");
    setNewPhone("");
    setNewAddress("");
    setSubmitting(false);
    setResult(null);
  }, [open, total, customers, presetCustomerId]);

  /** Rupees taken off the bill — from a flat amount or a % of the gross. */
  const discountAmount = useMemo(() => {
    if (discountType === "none") return 0;
    const raw = num(discountText);
    if (raw < 0) return 0;
    if (discountType === "percent") return round2((total * Math.min(raw, 100)) / 100);
    return Math.min(round2(raw), total);
  }, [discountType, discountText, total]);

  const discountedTotal = useMemo(() => round2(total - discountAmount), [total, discountAmount]);

  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;

  // The khata advance (negative balance) comes off the bill before cash is
  // collected — matching the server, which spends advance on any customer bill
  // with a due. Showing it here keeps the till figure honest: a regular with
  // Rs. 500 in advance buying Rs. 300 of goods pays nothing, not Rs. 300.
  const customerAdvance = selectedCustomer ? round2(Math.max(-selectedCustomer.currentBalance, 0)) : 0;
  const advanceUsed = useMemo(() => {
    if (customerAdvance <= 0) return 0;
    if (choice === "CASH") return round2(Math.min(customerAdvance, discountedTotal));
    const cashNow = choice === "PARTIAL" ? Math.max(num(paidText), 0) : 0;
    return round2(Math.min(customerAdvance, round2(Math.max(discountedTotal - cashNow, 0))));
  }, [choice, customerAdvance, discountedTotal, paidText]);
  const cashDue = round2(Math.max(discountedTotal - advanceUsed, 0));

  const suggestedTenders = useMemo(() => {
    if (cashDue <= 0) return [];
    const suggestions: number[] = [];
    const next50 = Math.ceil(cashDue / 50) * 50;
    if (next50 > cashDue && next50 % 100 !== 0) suggestions.push(next50);
    const next100 = Math.ceil(cashDue / 100) * 100;
    if (next100 > cashDue && next100 !== 500 && next100 !== 1000) suggestions.push(next100);
    if (cashDue < 500) suggestions.push(500);
    if (cashDue < 1000 && cashDue > 200) suggestions.push(1000);
    return Array.from(new Set(suggestions)).sort((a, b) => a - b).slice(0, 4);
  }, [cashDue]);

  const paidAmount = useMemo(() => {
    if (choice === "CASH") return cashDue;
    if (choice === "UDHARO") return 0;
    const value = num(paidText);
    if (value < 0) return 0;
    return Math.min(value, discountedTotal);
  }, [choice, paidText, discountedTotal, cashDue]);

  const tenderedAmount = useMemo(() => num(tenderedText), [tenderedText]);
  // The tendered field is prefilled to the cash due; until the shopkeeper
  // edits it, it follows the bill (a discount typed after opening used to
  // leave the old figure in place and suggest wrong change).
  const tenderedDirtyRef = useRef(false);
  useEffect(() => {
    if (open && choice === "CASH" && !tenderedDirtyRef.current) {
      setTenderedText(String(cashDue));
    }
  }, [open, choice, cashDue]);
  const changeAmount = useMemo(() => {
    return choice === "CASH" && tenderedAmount > cashDue ? round2(tenderedAmount - cashDue) : 0;
  }, [choice, tenderedAmount, cashDue]);

  const dueAmount = round2(Math.max(discountedTotal - paidAmount - advanceUsed, 0));
  const needsCustomer = dueAmount > 0;
  const customerLabel =
    customerChoice === "new" ? newName.trim() || "the new customer" : selectedCustomer?.name ?? "the customer";
  // The name only prints on the receipt when a customer is genuinely on the
  // bill — a walk-in cash sale used to print the literal placeholder below.
  const attachedCustomerName =
    customerId !== "" && selectedCustomer
      ? selectedCustomer.name
      : customerChoice === "new" && needsCustomer && newName.trim()
        ? newName.trim()
        : null;

  /** Validate discount + paid fields; returns null when everything is fine. */
  function validate(): boolean {
    const errs: { discount?: string; paid?: string } = {};
    if (discountType !== "none" && discountText.trim() !== "") {
      const parsed = parseInputNumber(discountText);
      if ("error" in parsed) errs.discount = parsed.error;
      else if (parsed.value < 0) errs.discount = "Cannot be negative.";
      else if (discountType === "percent" && parsed.value > 100) errs.discount = "Percent cannot exceed 100.";
    }
    if (choice === "PARTIAL" && paidText.trim() !== "") {
      const parsed = parseInputNumber(paidText);
      if ("error" in parsed) errs.paid = parsed.error;
      else if (parsed.value < 0) errs.paid = "Cannot be negative.";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function submit() {
    if (submitting) return;
    if (!validate()) return;
    if (choice === "PARTIAL" && paidAmount <= 0) {
      toast.error(t("For a partial payment, enter the cash received now.", "आंशिक भुक्तानीका लागि अहिले पाएको नगद लेख्नुहोस्."));
      return;
    }
    // A short cash tender must never silently book the full amount as
    // received — the day's "cash in" would disagree with the drawer. The
    // shortfall has to be made explicit (put on khata) or the amount fixed.
    if (choice === "CASH" && cashDue > 0 && tenderedAmount < cashDue) {
      toast.error(
        `${t("Cash received is short by", "नगद कम पर्यो")} ${formatNPR(round2(cashDue - tenderedAmount))} — ${t("tap Put on khata to record the shortfall, or fix the amount.", "खातामा राख्नुहोस् थिच्नुहोस् वा रकम मिलाउनुहोस्.")}`,
      );
      return;
    }
    if (needsCustomer && customerChoice === "existing" && !customerId) {
      toast.error(t("Select a customer for the udharo amount, or create a new one.", "उधारोका लागि ग्राहक छान्नुहोस् वा नयाँ बनाउनुहोस्."));
      return;
    }
    if (needsCustomer && customerChoice === "new" && !newName.trim()) {
      toast.error(t("Enter the new customer's name.", "नयाँ ग्राहकको नाम लेख्नुहोस्."));
      return;
    }

    setSubmitting(true);
    // The request itself can fail (offline blip, server restarting) — the
    // button must never stay stuck on "Saving…" with no word of what happened.
    // A customer pinned on the counter travels with the bill even on a cash
    // sale, so the regular's purchases build up history in the khata.
    const customerAttached = customerChoice === "existing" && customerId !== "" ? customerId : null;
    let response: Awaited<ReturnType<typeof checkout>>;
    try {
      response = await checkout({
        isPanBill,
        type: mode === "wholesale" ? "WHOLESALE" : "RETAIL",
        customerId: customerAttached,
        newCustomer:
          needsCustomer && customerChoice === "new"
            ? { name: newName.trim(), phone: newPhone.trim(), address: newAddress.trim() }
            : null,
        items: lines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          unitName: line.unitName,
          // The rate shown on the counter bill is the contract — send it so the
          // ledger charges exactly what the shopkeeper and customer agreed on.
          unitPrice: line.unitPrice,
        })),
        paidAmount,
        discount:
          discountAmount > 0
            ? {
                type: discountType === "percent" ? "percent" : "flat",
                // The voidable clamp already depends on this value — keep the
                // server's 0–100% guard in sync with what the dialog showed.
                value:
                  discountType === "percent"
                    ? Math.min(num(discountText), 100)
                    : num(discountText),
                note: discountNote.trim() || null,
              }
            : null,
      });
    } catch (error) {
      toast.error(errorMessage(error));
      return;
    } finally {
      setSubmitting(false);
    }

    if (response.ok) {
      setResult(response.data);
      const { totalAmount, paidAmount: paid, dueAmount: due, advanceApplied } = response.data;
      const cashNow = round2(paid - advanceApplied);
      toast.success(
        due > 0
          ? `Sale done — ${formatNPR(cashNow)} cash, ${formatNPR(due)} added to ${customerLabel}'s khata.`
          : advanceApplied > 0
            ? `Sale done — ${formatNPR(cashNow)} cash + ${formatNPR(advanceApplied)} from their advance.`
            : customerAttached
              ? `Sale done — ${formatNPR(totalAmount)} cash received for ${customerLabel}.`
              : `Sale done — ${formatNPR(totalAmount)} cash received.`,
      );
    } else {
      toast.error(response.error);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        if (result) onSuccess();
        else onClose();
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg" showCloseButton={!result}>
        {result ? (
          <>
            <ReceiptPrintPortal widthMm={receiptWidthMm}>
              <Receipt
                data={{
                  id: result.transactionId,
                  billNumber: result.billNumber,
                  isPanBill: result.isPanBill,
                  createdAt: new Date().toISOString(),
                  type: mode === "wholesale" ? "WHOLESALE" : "RETAIL",
                  totalAmount: result.totalAmount,
                  discountAmount: result.discountAmount,
                  discountNote: result.discountNote,
                  paidAmount: result.paidAmount,
                  advanceApplied: result.advanceApplied,
                  paymentStatus: result.paymentStatus,
                  customerLabel: attachedCustomerName,
                  items: result.lines.map((line) => ({
                    name: line.name,
                    // Print the line as it was billed — chosen unit and the
                    // rate per that unit — not the base-unit decomposition.
                    quantity: line.quantity,
                    unitName: line.unitName,
                    baseUnit: line.baseUnit,
                    unitPrice: line.quantity > 0 ? line.subtotal / line.quantity : line.unitPrice,
                    subtotal: line.subtotal,
                  })),
                }}
                tenderedAmount={choice === "CASH" && tenderedAmount > cashDue ? tenderedAmount : undefined}
                changeAmount={choice === "CASH" && tenderedAmount > cashDue ? round2(tenderedAmount - cashDue) : undefined}
                paymentQrDataUrl={paymentQrDataUrl}
              />
            </ReceiptPrintPortal>
            <div className="text-center">
              <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-100 shadow-lg shadow-green-600/15">
                <CheckCircle2 size={44} className="text-green-600" />
              </span>
              <DialogTitle render={<h2 className="mt-3 text-2xl font-bold text-foreground" />}>
                {t("Sale complete!", "बिक्री सम्पन्न!")}
              </DialogTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Receipt #{receiptLabel(result.billNumber, result.transactionId)}
              </p>

              <div className="mt-4 rounded-2xl border border-border bg-surface-muted/40 p-4 text-left">
                {result.lines.map((line) => (
                  <div key={`${line.productId}-${line.unitName}`} className="flex items-baseline justify-between py-1 text-sm">
                    <span className="min-w-0 text-muted-foreground">
                      {line.quantity === line.baseQuantity
                        ? `${formatNPR(line.unitPrice)} × ${formatQuantity(line.quantity)} ${line.unitName}`
                        : `${line.quantity} ${line.unitName} (${formatQuantity(line.baseQuantity)} ${line.baseUnit})`}
                      {" — "}
                      {line.name}
                    </span>
                    <span className="ml-2 shrink-0 font-semibold text-foreground">{formatNPR(line.subtotal)}</span>
                  </div>
                ))}
                <div className="mt-2 space-y-1 border-t border-dashed border-border pt-2 text-sm">
                  {result.discountAmount > 0 && (
                    <div className="flex justify-between text-rose-600">
                      <span>{t("Discount", "छूट")}{result.discountNote ? ` (${result.discountNote})` : ""}</span>
                      <span>−{formatNPR(result.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold text-foreground">
                    <span>{t("Total", "जम्मा")}</span>
                    <span>{formatNPR(result.totalAmount)}</span>
                  </div>
                  <div className="flex justify-between text-green-700">
                    <span>{t("Paid now", "अहिले तिरेको")} ({mode === "wholesale" ? t("Wholesale", "थोक") : t("Retail", "खुद्रा")})</span>
                    <span>{formatNPR(result.paidAmount - result.advanceApplied)}</span>
                  </div>
                  {choice === "CASH" && tenderedAmount > cashDue && (
                    <>
                      <div className="flex justify-between text-xs text-muted-foreground pt-1">
                        <span>{t("Cash tendered", "दिएको रकम")}</span>
                        <span>{formatNPR(tenderedAmount)}</span>
                      </div>
                      <div className="flex justify-between text-xs font-bold text-green-700 bg-green-50 px-2 py-1 rounded-md">
                        <span>{t("Change returned", "फिर्ता रकम")}</span>
                        <span>{formatNPR(tenderedAmount - cashDue)}</span>
                      </div>
                    </>
                  )}
                  {result.advanceApplied > 0 && (
                    <div className="flex justify-between font-semibold text-status-info-text">
                      <span>{t("Advance used from khata", "खाताको अग्रिमबाट")}</span>
                      <span>−{formatNPR(result.advanceApplied)}</span>
                    </div>
                  )}
                  {result.dueAmount > 0 && (
                    <div className="flex justify-between font-semibold text-status-danger-text">
                      <span>{t("Added to", "थपियो")} {customerLabel}{t("'s khata", "को खातामा")}</span>
                      <span>{formatNPR(result.dueAmount)}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <DialogFooter className="mt-4 gap-2 sm:grid-cols-2">
              <Button variant="outline" onClick={() => window.print()}>
                <Printer /> {t("Print receipt", "रसिद छाप्नुहोस्")}
              </Button>
              <Button autoFocus onClick={() => onSuccess()}>
                {t("New sale", "नयाँ बिक्री")} <span className="font-normal opacity-70">(Enter)</span>
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <DialogHeader className="pr-8">
              <div className="flex items-center justify-between">
                <DialogTitle>{t("Checkout", "भुक्तानी")}</DialogTitle>
                <Badge variant={mode === "wholesale" ? "wholesale" : "secondary"}>
                  {mode === "wholesale" ? t("Wholesale rate", "थोक दर") : t("Retail", "खुद्रा")}
                </Badge>
              </div>
              <DialogDescription>
                {lines.length} {t("items", "वटा सामान")}
              </DialogDescription>
            </DialogHeader>

            <div
              className={cn(
                "mt-4 overflow-hidden rounded-2xl p-4 text-white shadow-lg transition-all",
                mode === "wholesale"
                  ? "bg-gradient-to-br from-indigo-600 to-indigo-800 shadow-indigo-600/25"
                  : "bg-gradient-to-br from-green-600 to-green-700 shadow-green-600/25",
              )}
            >
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold opacity-80">
                  {discountAmount > 0 ? t("With discount", "छूटसहित") : t("Total", "जम्मा")}
                </span>
                <NprFlow value={discountedTotal} className="font-heading text-3xl font-bold tracking-tight" willChange />
              </div>
            </div>

            <div className="mt-4">
              <FormField label={t("Bhaansi", "भाँसी")}>
                <Segmented aria-label="Discount type" className="grid h-11 grid-cols-3">
                  <SegmentedItem
                    type="button"
                    checked={discountType === "none"}
                    onClick={() => {
                      setDiscountType("none");
                      setDiscountText("");
                      setErrors((prev) => ({ ...prev, discount: "" }));
                    }}
                  >
                    {t("None", "कुनै छैन")}
                  </SegmentedItem>
                  <SegmentedItem
                    type="button"
                    checked={discountType === "flat"}
                    onClick={() => {
                      setDiscountType("flat");
                      setErrors((prev) => ({ ...prev, discount: "" }));
                    }}
                  >
                    <IndianRupee size={15} /> {t("Rs. off", "रु. छूट")}
                  </SegmentedItem>
                  <SegmentedItem
                    type="button"
                    checked={discountType === "percent"}
                    onClick={() => {
                      setDiscountType("percent");
                      setErrors((prev) => ({ ...prev, discount: "" }));
                    }}
                  >
                    <BadgePercent size={15} /> {t("% off", "% छूट")}
                  </SegmentedItem>
                </Segmented>

                {discountType !== "none" && (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={discountType === "percent" ? 100 : undefined}
                        step="any"
                        value={discountText}
                        onChange={(e) => {
                          setDiscountText(e.target.value);
                          setErrors((prev) => ({ ...prev, discount: "" }));
                        }}
                        placeholder={discountType === "percent" ? "e.g. 5" : "e.g. 50"}
                        aria-label={discountType === "percent" ? "Discount percent" : "Discount in rupees"}
                        aria-invalid={!!errors.discount}
                        className="flex-1"
                      />
                      <span className="w-20 shrink-0 text-right text-xs font-semibold text-muted-foreground">
                        {discountType === "percent" ? `% off → −${formatNPR(discountAmount)}` : `Rs. −${formatNPR(discountAmount)}`}
                      </span>
                    </div>
                    {errors.discount && <p role="alert" className="text-sm font-normal text-destructive">{errors.discount}</p>}
                    <Input
                      value={discountNote}
                      onChange={(e) => setDiscountNote(e.target.value)}
                      placeholder={t("Note (optional)", "कैफियत (ऐच्छिक)")}
                      aria-label={t("Discount note", "छूट कैफियत")}
                    />
                  </div>
                )}
              </FormField>
            </div>

            <div className="mt-4">
              <FormField label={t("Payment", "भुक्तानी")}>
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant={choice === "CASH" ? "outline" : "ghost"}
                    size="lg"
                    aria-pressed={choice === "CASH"}
                    onClick={() => setChoice("CASH")}
                    className={cn(
                      "relative h-16 flex-col gap-0.5 text-sm font-bold",
                      choice === "CASH"
                        ? "border-green-600 bg-green-50 text-green-800 shadow-md shadow-green-600/15 hover:bg-green-50"
                        : "text-muted-foreground",
                    )}
                  >
                    {choice === "CASH" && (
                      <CheckCircle2 size={15} className="absolute top-1.5 right-1.5 text-green-600" />
                    )}
                    <span className="flex items-center gap-1.5"><Banknote size={17} /> {t("Cash", "नगद")}</span>
                  </Button>
                  <Button
                    type="button"
                    variant={choice === "PARTIAL" ? "outline" : "ghost"}
                    size="lg"
                    aria-pressed={choice === "PARTIAL"}
                    onClick={() => setChoice("PARTIAL")}
                    className={cn(
                      "relative h-16 flex-col gap-0.5 text-sm font-bold",
                      choice === "PARTIAL"
                        ? "border-amber-500 bg-amber-50 text-amber-800 shadow-md shadow-amber-500/15 hover:bg-amber-50"
                        : "text-muted-foreground",
                    )}
                  >
                    {choice === "PARTIAL" && (
                      <CheckCircle2 size={15} className="absolute top-1.5 right-1.5 text-amber-600" />
                    )}
                    <span className="flex items-center gap-1.5"><HandCoins size={17} /> {t("Partial", "आंशिक")}</span>
                  </Button>
                  <Button
                    type="button"
                    variant={choice === "UDHARO" ? "outline" : "ghost"}
                    size="lg"
                    aria-pressed={choice === "UDHARO"}
                    onClick={() => setChoice("UDHARO")}
                    className={cn(
                      "relative h-16 flex-col gap-0.5 text-sm font-bold",
                      choice === "UDHARO"
                        ? "border-red-500 bg-red-50 text-red-700 shadow-md shadow-red-500/15 hover:bg-red-50"
                        : "text-muted-foreground",
                    )}
                  >
                    {choice === "UDHARO" && (
                      <CheckCircle2 size={15} className="absolute top-1.5 right-1.5 text-red-600" />
                    )}
                    <span className="flex items-center gap-1.5"><AlertTriangle size={17} /> {t("Udharo", "उधारो")}</span>
                  </Button>
                </div>
              </FormField>
            </div>

            {choice === "CASH" && (
              <div className="mt-3.5 space-y-3 rounded-xl border border-green-200 bg-green-50/40 p-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="tendered-cash" className="text-xs font-bold text-foreground">
                      {t("Cash received", "नगद पाइयो")}
                    </label>
                    <span className="text-xs text-muted-foreground">
                      {t("Bill:", "बिल:")} <strong className="text-foreground">{formatNPR(discountedTotal)}</strong>
                      {advanceUsed > 0 && (
                        <>
                          {" · "}
                          {t("Advance", "अग्रिम")} <strong className="text-status-info-text">−{formatNPR(advanceUsed)}</strong>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      id="tendered-cash"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      autoFocus
                      value={tenderedText}
                      onChange={(e) => {
                        tenderedDirtyRef.current = true;
                        setTenderedText(e.target.value);
                      }}
                      onFocus={(e) => e.target.select()}
                      className="text-lg font-bold tabular-nums bg-white"
                      placeholder={String(cashDue)}
                      aria-label="Cash tendered by customer"
                    />
                    <Button
                      type="button"
                      variant={tenderedAmount === cashDue ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        tenderedDirtyRef.current = false;
                        setTenderedText(String(cashDue));
                      }}
                      className="shrink-0 font-bold"
                    >
                      {t("Exact", "ठ्याक्कै")}
                    </Button>
                  </div>

                  {suggestedTenders.length > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      <span className="text-xs font-bold text-green-800/80 shrink-0">
                        {t("Quick note:", "छिटो नोट:")}
                      </span>
                      {suggestedTenders.map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          onClick={() => {
                            tenderedDirtyRef.current = true;
                            setTenderedText(String(amount));
                          }}
                          className={cn(
                            "shrink-0 rounded-lg border px-2.5 py-1 text-xs font-bold transition-all cursor-pointer shadow-2xs coarse:min-h-9",
                            tenderedAmount === amount
                              ? "border-green-600 bg-green-600 text-white shadow-xs"
                              : "border-green-200 bg-white text-green-900 hover:bg-green-100/70 hover:border-green-300",
                          )}
                        >
                          {formatNPR(amount)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Change return calculation display */}
                {tenderedAmount > cashDue ? (
                  <div className="rounded-xl border border-green-500 bg-green-50 p-3 text-center shadow-sm">
                    <p className="text-xs font-bold text-green-800 uppercase tracking-wide">
                      {t("Change to return", "फिर्ता गर्ने")}
                    </p>
                    <p className="font-heading text-3xl font-extrabold text-green-700">
                      {formatNPR(changeAmount)}
                    </p>
                  </div>
                ) : tenderedAmount === cashDue ? (
                  <div className="rounded-lg border border-green-300 bg-green-100/60 py-2 px-3 text-center text-xs font-bold text-green-800">
                    <CheckCircle2 size={13} className="-mt-0.5 inline" aria-hidden /> {t("No change", "ठ्याक्कै भयो")}
                  </div>
                ) : tenderedAmount > 0 ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs">
                    <span className="font-bold text-amber-800">
                      {t("Short by", "कम पर्यो")} {formatNPR(cashDue - tenderedAmount)}
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      className="border-amber-400 bg-white text-amber-900 hover:bg-amber-100 shrink-0 font-bold"
                      onClick={() => {
                        setChoice("PARTIAL");
                        setPaidText(String(tenderedAmount));
                      }}
                    >
                      {t("Put on khata", "खातामा राख्नुहोस्")}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}

            {choice === "PARTIAL" && (
              <div className="mt-3">
                <FormField label={t("Cash received now", "अहिले नगद पाइयो")} htmlFor="paid-now" error={errors.paid}>
                  <Input
                    id="paid-now"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={discountedTotal}
                    step="0.01"
                    value={paidText}
                    onChange={(e) => {
                      setPaidText(e.target.value);
                      setErrors((prev) => ({ ...prev, paid: "" }));
                    }}
                    className="text-lg"
                    autoFocus
                    aria-invalid={!!errors.paid}
                  />
                </FormField>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t("Due after this payment:", "यो भुक्तानीपछि बाँकी:")} <strong className="text-amber-700">{formatNPR(dueAmount)}</strong>
                  {advanceUsed > 0 && (
                    <>
                      {" · "}
                      Advance <strong className="text-status-info-text">−{formatNPR(advanceUsed)}</strong> applied
                    </>
                  )}
                </p>
              </div>
            )}

            {choice === "UDHARO" && (
              <p className="mt-3 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-sm font-medium text-status-danger-text">
                {advanceUsed > 0
                  ? dueAmount > 0
                    ? `Advance of ${formatNPR(advanceUsed)} comes off first — the remaining ${formatNPR(dueAmount)} goes on ${customerLabel}'s khata.`
                    : `Their advance covers the whole bill — nothing goes on khata.`
                  : `The full ${formatNPR(discountedTotal)} goes on ${customerLabel}'s khata.`}
              </p>
            )}

            {needsCustomer && (
              <div className="mt-4 rounded-xl border border-status-danger-border bg-status-danger-bg/40 p-3">
                <FormField label={t("Khata customer", "खाता ग्राहक")}>
                  <Segmented aria-label="Khata customer" className="grid h-11 grid-cols-2">
                    <SegmentedItem
                      type="button"
                      disabled={customers.length === 0}
                      checked={customerChoice === "existing"}
                      onClick={() => setCustomerChoice("existing")}
                    >
                      {t("Existing customer", "पुरानो ग्राहक")}
                    </SegmentedItem>
                    <SegmentedItem
                      type="button"
                      checked={customerChoice === "new"}
                      onClick={() => setCustomerChoice("new")}
                    >
                      <UserPlus size={15} /> {t("New customer", "नयाँ ग्राहक")}
                    </SegmentedItem>
                  </Segmented>
                </FormField>

                {customerChoice === "existing" ? (
                  <div className="mt-3">
                    <CustomerPicker
                      customers={customers}
                      selectedId={customerId || null}
                      onSelect={(id) => setCustomerId(id ?? "")}
                      allowClear
                      label={t("Search or pick the khata customer", "खाता ग्राहक खोज्नुहोस्")}
                      popoverWidth="100%"
                    />
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    <FormField label={t("Customer name *", "ग्राहकको नाम *")}>
                      <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("Customer name *", "ग्राहकको नाम *")} />
                    </FormField>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        placeholder={t("Phone (optional)", "फोन (ऐच्छिक)")}
                        inputMode="tel"
                      />
                      <Input value={newAddress} onChange={(e) => setNewAddress(e.target.value)} placeholder={t("Ward / area", "वडा / क्षेत्र")} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {!needsCustomer && customerChoice === "existing" && customerId !== "" && (
              <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-foreground">
                    {t("Selling to", "बिक्री")} <span className="font-bold">{selectedCustomer?.name ?? t("the selected customer", "छानिएको ग्राहक")}</span>
                  </p>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => setCustomerId("")}
                    className="px-0 text-xs font-medium text-status-danger-text"
                  >
                    Remove from bill
                  </Button>
                </div>
                {selectedCustomer?.currentBalance != null && selectedCustomer.currentBalance > 0 && (
                  <p className="mt-1 text-xs font-medium text-status-warning-text">
                    {t("They already owe", "उनीहरूको बाँकी")} {formatNPR(selectedCustomer.currentBalance)} {t("on khata.", "खातामा छ.")}
                  </p>
                )}
                {selectedCustomer?.currentBalance != null && selectedCustomer.currentBalance < -0.01 && (
                  <p className="mt-1 text-xs font-medium text-status-info-text">
                    {t("They are holding", "उनीहरूसँग")} {formatNPR(-selectedCustomer.currentBalance)}{" "}
                    {t("in advance — it will come off this bill automatically, so only pay the difference in cash.", "अग्रिम छ — यो बिलबाट आफै घट्छ, त्यसैले फरक मात्र नगदमा तिर्नुहोस्.")}
                  </p>
                )}
                <div className="mt-2">
                  <CustomerPicker
                    customers={customers}
                    selectedId={customerId || null}
                    onSelect={(id) => setCustomerId(id ?? "")}
                    allowClear
                    popoverWidth="100%"
                  />
                </div>
              </div>
            )}

            <Button
              type="submit"
              disabled={submitting}
              className={cn(
                "mt-5 h-14 w-full text-lg font-black text-white shadow-md cursor-pointer",
                mode === "wholesale"
                  ? "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/25 border-indigo-600"
                  : "bg-green-600 hover:bg-green-700 shadow-green-600/25 border-green-600",
              )}
            >
              {submitting ? <Loader2 className="animate-spin" /> : null}
              {submitting
                ? t("Saving…", "सुरक्षित हुँदै…")
                : dueAmount > 0
                  ? `${t("Complete sale —", "बिक्री पूरा —")} ${formatNPR(discountedTotal)} (${formatNPR(dueAmount)} ${t("udharo", "उधारो")})`
                  : `${t("Complete sale —", "बिक्री पूरा —")} ${formatNPR(discountedTotal)}`}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

