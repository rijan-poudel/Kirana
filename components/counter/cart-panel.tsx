"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BadgePercent,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Keyboard,
  Minus,
  Pause,
  Percent,
  Plus,
  Receipt,
  RotateCcw,
  Scale,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CartDiscountState, CustomerOption, PriceMode, ProductCardData } from "@/lib/types";
import type { CartLine } from "@/hooks/use-cart";
import { packUse, sellingUnits } from "@/lib/selling-units";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { NprFlow } from "@/components/number-flow";
import { Amount } from "@/components/ui/amount";
import { cartLineTotal, quoteAllowsPayment } from "@/hooks/use-cart";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language";

export type { CartDiscountState };

export function CartPanel({
  cart,
  products,
  customers,
  pinnedCustomerId,
  mode = "retail",
  onClearPinnedCustomer,
  onOpenCustomerPicker,
  onUpdateQuantity,
  onUpdateRate,
  pricingReady,
  pricingError,
  onRefreshPricing,
  onChangeUnit,
  onRemoveLine,
  onClearCart,
  onHoldBill,
  onOpenCheckout,
  onRestoreCart,
  discount,
  onUpdateDiscount,
  lastAddedKey,
  selectedLineKey,
  onSelectLine,
  readOnly = false,
  previewBillNo,
  className,
}: {
  cart: CartLine[];
  products: ProductCardData[];
  customers: CustomerOption[];
  pinnedCustomerId: string | null;
  mode?: PriceMode;
  onClearPinnedCustomer: () => void;
  onOpenCustomerPicker: () => void;
  onUpdateQuantity: (productId: string, unitName: string, val: number, isAbsolute?: boolean) => void;
  onUpdateRate: (productId: string, unitName: string, rate: number, selection?: CartLine["priceSelection"]) => void;
  pricingReady: boolean;
  pricingError?: string;
  onRefreshPricing: () => void;
  onChangeUnit: (productId: string, oldUnit: string, newUnit: string) => void;
  onRemoveLine: (productId: string, unitName: string) => void;
  onClearCart: () => void;
  onHoldBill: () => void;
  onOpenCheckout: () => void;
  onRestoreCart?: (restored: CartLine[]) => void;
  discount?: CartDiscountState;
  onUpdateDiscount?: (discount: CartDiscountState) => void;
  lastAddedKey: string | null;
  selectedLineKey?: string | null;
  onSelectLine?: (key: string) => void;
  readOnly?: boolean;
  previewBillNo?: string | null;
  className?: string;
}) {
  const { lang } = useLanguage();

  // Local discount drawer state (if parent doesn't fully manage or for quick adjustments)
  const [discountOpen, setDiscountOpen] = useState(false);
  const [customDiscountVal, setCustomDiscountVal] = useState("");
  const [discountTypeLocal, setDiscountTypeLocal] = useState<"flat" | "percent">("flat");

  // Weight & loose item calculator
  const [weightCalcLine, setWeightCalcLine] = useState<CartLine | null>(null);
  const [portionMode, setPortionMode] = useState<"quantity" | "amount">("quantity");
  const [portionValue, setPortionValue] = useState("");

  // Keep a buffer of the most recently cleared cart for 1-tap Undo protection
  const lastClearedCartRef = useRef<CartLine[] | null>(null);

  // Auto-scroll to newly added items in the register
  const lineItemRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (lastAddedKey && lineItemRefs.current[lastAddedKey]) {
      lineItemRefs.current[lastAddedKey]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [lastAddedKey]);

  // Find pinned customer details
  const pinnedCustomer = useMemo(
    () => customers.find((c) => c.id === pinnedCustomerId),
    [customers, pinnedCustomerId]
  );

  // Gross items total
  const grossAmount = useMemo(
    () => round2(cart.reduce((sum, l) => sum + cartLineTotal(l), 0)),
    [cart]
  );

  // Total quantity count (e.g. 5.5 units)
  const totalItemsCount = useMemo(
    () => round2(cart.reduce((sum, l) => sum + l.quantity, 0)),
    [cart]
  );

  // Discount computation
  const activeDiscount = discount ?? { type: "none", value: 0 };
  const discountAmount = useMemo(() => {
    if (activeDiscount.type === "none" || activeDiscount.value <= 0) return 0;
    if (activeDiscount.type === "flat") {
      return Math.min(grossAmount, round2(activeDiscount.value));
    }
    if (activeDiscount.type === "percent") {
      return Math.min(grossAmount, round2((grossAmount * activeDiscount.value) / 100));
    }
    return 0;
  }, [grossAmount, activeDiscount]);

  // Net payable total
  const netAmount = useMemo(
    () => Math.max(0, round2(grossAmount - discountAmount)),
    [grossAmount, discountAmount]
  );

  // Quick round-off options (e.g. round 354.50 to 350, saving 4.50)
  const roundOffDiscount = useMemo(() => {
    if (grossAmount <= 0) return 0;
    const remainder = grossAmount % 10;
    if (remainder > 0 && remainder < 10) {
      return round2(remainder);
    }
    const remainder5 = grossAmount % 5;
    if (remainder5 > 0) {
      return round2(remainder5);
    }
    return 0;
  }, [grossAmount]);

  function handleApplyRoundOff() {
    if (!onUpdateDiscount || roundOffDiscount <= 0) return;
    onUpdateDiscount({
      type: "flat",
      value: roundOffDiscount,
      note: lang === "ne" ? "राउन्ड अफ" : "Round off",
    });
    toast.success(
      lang === "ne"
        ? `रु. ${roundOffDiscount} राउन्ड अफ छुट लागू भयो`
        : `Applied Rs. ${roundOffDiscount} round-off discount`
    );
  }

  function handleApplyQuickDiscount(val: number, type: "flat" | "percent") {
    if (!onUpdateDiscount) return;
    onUpdateDiscount({
      type,
      value: val,
      note: type === "percent" ? `${val}%` : `रु. ${val}`,
    });
    setDiscountOpen(false);
  }

  function handleClearDiscount() {
    if (!onUpdateDiscount) return;
    onUpdateDiscount({ type: "none", value: 0 });
    setCustomDiscountVal("");
    setDiscountOpen(false);
  }

  // Safe clear with Undo toast
  function handleSafeClearCart() {
    if (cart.length === 0) return;
    lastClearedCartRef.current = [...cart];
    const saved = [...cart];
    onClearCart();
    toast.info(
      lang === "ne" ? "बिल खाली गरियो" : "Bill register cleared",
      {
        duration: 5000,
        action: {
          label: lang === "ne" ? "पुन: फिर्ता (Undo)" : "Undo",
          onClick: () => {
            if (onRestoreCart && saved.length > 0) {
              onRestoreCart(saved);
              toast.success(lang === "ne" ? "बिल पुन: ल्याइयो" : "Bill restored");
            }
          },
        },
      }
    );
  }

  const portionInGrams = weightCalcLine?.unitName.trim().toLowerCase() === "kg";
  const enteredPortion = Number(portionValue);
  const portionQuantity = weightCalcLine && Number.isFinite(enteredPortion) && enteredPortion > 0
    ? portionMode === "amount"
      ? (weightCalcLine.rate > 0 ? round2(enteredPortion / weightCalcLine.rate) : 0)
      : round2(enteredPortion / (portionInGrams ? 1000 : 1))
    : 0;

  if (readOnly) {
    return (
      <section aria-label={lang === "ne" ? "चालु बिल" : "Current bill"} className="flex max-h-[36dvh] min-h-0 flex-col gap-3 rounded-[22px] border border-border bg-surface p-3 md:h-full md:max-h-none md:p-4">
        <h2 className="shrink-0 font-heading font-bold text-ink">{lang === "ne" ? "चालु बिल" : "Current bill"}</h2>
        {cart.length > 0 ? (
          <>
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto" tabIndex={0} aria-label={lang === "ne" ? "बिलका सामान" : "Bill items"}>
              {cart.map((line) => (
                <li key={`${line.productId}:${line.unitName}`} className="flex justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold [overflow-wrap:anywhere]">{products.find((product) => product.id === line.productId)?.name ?? line.productId}</p>
                    <p className="text-xs text-ink-muted">{formatQuantity(line.quantity)} {line.unitName} × {formatNPR(line.rate)}</p>
                  </div>
                  <span className="shrink-0 font-semibold">{formatNPR(cartLineTotal(line))}</span>
                </li>
              ))}
            </ul>
            <dl className="shrink-0 space-y-1 border-t border-border pt-2 text-sm">
              <div className="flex justify-between"><dt>{lang === "ne" ? "उपजम्मा" : "Subtotal"}</dt><dd>{formatNPR(grossAmount)}</dd></div>
              <div className="flex justify-between"><dt>{lang === "ne" ? "छुट" : "Discount"}</dt><dd>{formatNPR(discountAmount)}</dd></div>
              <div className="flex justify-between font-bold"><dt>{lang === "ne" ? "कुल" : "Total"}</dt><dd>{formatNPR(netAmount)}</dd></div>
            </dl>
          </>
        ) : (
          <p className="text-sm text-ink-muted">{lang === "ne" ? "बिल सुरक्षित भयो।" : "Bill saved."}</p>
        )}
      </section>
    );
  }

  return (
    <div
      className={cn(
        "flex h-full flex-col justify-between rounded-[22px] border border-border bg-surface shadow-xs min-h-0 overflow-hidden",
        className
      )}
    >
      {/* ── 1. CART HEADER (Pinned, High-Precision Register Bar) ── */}
      <div className="shrink-0 flex flex-col gap-2 border-b border-border/70 p-3 sm:p-3.5 bg-surface-muted/30">
        <div className="flex items-center justify-between gap-2">
          {/* Bill ID & Item Count */}
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-accent shadow-2xs">
              <Receipt className="h-4 w-4" />
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-heading text-sm font-bold text-ink">
                  {lang === "ne" ? "चालु बिल" : "Live Bill"}
                </span>
                {previewBillNo && (
                  <span className="rounded-full bg-surface border border-border px-2 py-0.5 text-xs font-mono font-semibold text-ink-muted">
                    #{previewBillNo}
                  </span>
                )}
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-semibold uppercase",
                    mode === "wholesale"
                      ? "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300"
                      : "bg-brand/10 text-brand"
                  )}
                >
                  {mode === "wholesale"
                    ? lang === "ne" ? "थोक" : "Wholesale"
                    : lang === "ne" ? "खुद्रा" : "Retail"}
                </span>
              </div>
              <p className="text-xs text-ink-muted font-medium">
                {cart.length} {lang === "ne" ? "सामान" : "items"} • {totalItemsCount} {lang === "ne" ? "एकाइ" : "units"}
              </p>
            </div>
          </div>

          {/* Action Tools: Hold Bill & Safe Clear */}
          {cart.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onHoldBill}
                className="flex h-7.5 items-center gap-1.5 rounded-full border border-status-warning-border bg-status-warning-bg/40 px-2.5 text-xs font-bold text-status-warning-text hover:bg-status-warning-bg/70 transition-colors cursor-pointer active:scale-95"
                title="Hold current bill (F8)"
              >
                <Pause className="h-3 w-3" />
                <span>{lang === "ne" ? "थाँती" : "Hold"}</span>
                <span className="pointer-coarse:hidden font-mono text-xs opacity-70">(F8)</span>
              </button>

              <button
                type="button"
                onClick={handleSafeClearCart}
                className="flex h-7.5 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-xs font-semibold text-ink-muted hover:text-status-danger-text hover:border-status-danger-border transition-colors cursor-pointer active:scale-95"
                title="Empty current bill with undo"
              >
                <Trash2 className="h-3 w-3" />
                <span>{lang === "ne" ? "खाली" : "Clear"}</span>
              </button>
            </div>
          )}
        </div>

        {/* Regular Customer Pin Chip & Khata Balance */}
        <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <UserRound className="h-3.5 w-3.5 text-brand shrink-0" />
            {pinnedCustomer ? (
              <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
                <span className="font-bold text-ink truncate text-sm">
                  {pinnedCustomer.name}
                </span>
                {pinnedCustomer.address && (
                  <span className="text-xs text-ink-muted truncate hidden sm:inline">
                    ({pinnedCustomer.address})
                  </span>
                )}
                {/* Khata Balance Badge */}
                {pinnedCustomer.currentBalance > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-status-warning-bg text-status-warning-text border border-status-warning-border px-2 py-0.5 text-xs font-bold">
                    <Amount value={pinnedCustomer.currentBalance} size="xs" color="warning" />
                    <span>{lang === "ne" ? "बाँकी" : "due"}</span>
                  </span>
                ) : pinnedCustomer.currentBalance < 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-status-success-bg text-status-success-text border border-status-success-border px-2 py-0.5 text-xs font-bold">
                    <Amount value={Math.abs(pinnedCustomer.currentBalance)} size="xs" color="success" />
                    <span>{lang === "ne" ? "अग्रिम" : "adv"}</span>
                  </span>
                ) : (
                  <span className="rounded-full bg-surface-muted text-ink-muted px-2 py-0.5 text-xs font-medium">
                    {lang === "ne" ? "हिसाब शून्य" : "Nil"}
                  </span>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenCustomerPicker}
                className="text-ink-muted hover:text-brand font-semibold text-left cursor-pointer truncate flex items-center gap-1 transition-colors text-xs"
              >
                <span>+</span>
                <span>{lang === "ne" ? "नियमित / उधारो ग्राहक छान्नुहोस्" : "Add customer to bill"}</span>
              </button>
            )}
          </div>

          {pinnedCustomer && (
            <div className="flex items-center gap-1 shrink-0 ml-1">
              <button
                type="button"
                onClick={onOpenCustomerPicker}
                className="text-xs text-brand hover:underline cursor-pointer font-bold px-1"
                title="Switch customer"
              >
                {lang === "ne" ? "फेर्नुहोस्" : "Change"}
              </button>
              <button
                type="button"
                onClick={onClearPinnedCustomer}
                className="rounded-full p-0.5 text-ink-muted hover:text-status-danger-text cursor-pointer transition-colors"
                title="Unpin customer"
                aria-label="Unpin customer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── 2. CART ITEMS REGISTER (Independently Scrollable with Auto-Scroll) ── */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 sm:p-3 space-y-2 pr-1.5 scrollbar-thin [scrollbar-gutter:stable]">
        {!pricingReady && cart.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-ink-muted" role="status">
            {pricingError ?? "Checking current prices…"}
            {pricingError && <Button type="button" variant="outline" size="sm" onClick={onRefreshPricing}>Retry</Button>}
          </div>
        )}
        {cart.map((line, idx) => {
          const product = products.find((p) => p.id === line.productId);
          if (!product) return null;

          const lineKey = `${line.productId}:${line.unitName}`;
          const isHighlighted = lineKey === (selectedLineKey ?? lastAddedKey);
          const options = sellingUnits(product, mode);
          const selectedUnit = options.find((unit) => unit.name === line.unitName);
          const wholePack = !!selectedUnit && packUse(selectedUnit) !== null;
          const lineTotal = cartLineTotal(line);
          const quote = line.quote;
          const candidate = quote?.suggestedRate ?? null;
          const suggestedTotal = candidate === null ? lineTotal : cartLineTotal({ ...line, rate: candidate });
          const proposedGross = round2(grossAmount - lineTotal + suggestedTotal);
          const proposedDiscount = activeDiscount.type === "percent"
            ? round2(proposedGross * activeDiscount.value / 100)
            : activeDiscount.type === "flat" ? activeDiscount.value : 0;
          const proposedNet = Math.max(0, round2(proposedGross - proposedDiscount));
          const suggestionSafe = candidate !== null && cart.every((other, otherIndex) =>
            quoteAllowsPayment(other.quote, idx === otherIndex ? suggestedTotal : cartLineTotal(other), proposedGross, proposedNet)
          );

          return (
            <div
              key={lineKey}
              ref={(el) => {
                lineItemRefs.current[lineKey] = el;
              }}
              className={cn(
                "group relative flex flex-col gap-1.5 rounded-[16px] border p-2.5 transition-all duration-150 bg-surface",
                isHighlighted
                  ? "border-accent ring-2 ring-accent/30 bg-accent/5 shadow-2xs"
                  : "border-border hover:border-brand/30"
              )}
            >
              {/* Line Header: S.No, Name & Remove button */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <span className="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-mono font-bold text-ink-muted mt-0.5">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <button
                      type="button"
                      aria-pressed={isHighlighted}
                      onClick={() => onSelectLine?.(lineKey)}
                      className="block max-w-full truncate text-left font-heading text-sm font-bold leading-tight text-ink focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {product.name}
                    </button>
                    <p className="text-xs text-ink-muted font-medium mt-0.5">
                      {product.category || "General"} • {formatQuantity(product.stockQuantity)} {product.baseUnit} {lang === "ne" ? "स्टक" : "stock"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveLine(line.productId, line.unitName)}
                  className="rounded-full p-1 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text transition-colors cursor-pointer shrink-0"
                  title="Remove item"
                  aria-label={`Remove ${product.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Line Controls: Unit, High-Precision Stepper, Rate, Total */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/40 pt-1.5 text-xs">
                {/* Unit Selector */}
                {options.length > 1 ? (
                  <select
                    value={line.unitName}
                    onChange={(e) => onChangeUnit(line.productId, line.unitName, e.target.value)}
                    className="h-7 rounded-full border border-border bg-surface-muted/60 px-2.5 text-xs font-bold text-ink outline-none hover:border-brand/40 cursor-pointer"
                  >
                    {options.map((u) => (
                      <option key={u.name} value={u.name}>
                        {u.name} {u.factor !== 1 ? `(×${u.factor})` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-ink-muted">
                    {line.unitName}
                  </span>
                )}

                {/* Tactile Quantity Stepper */}
                <div className="flex items-center gap-0.5 rounded-full border border-border bg-surface-muted/40 p-0.5">
                  <button
                    type="button"
                    onClick={() => line.quantity <= 1 ? onRemoveLine(line.productId, line.unitName) : onUpdateQuantity(line.productId, line.unitName, -1, false)}
                    className="flex h-6.5 w-6.5 items-center justify-center rounded-full bg-surface text-ink hover:bg-border [@media(pointer:coarse)]:size-12 transition-colors cursor-pointer active:scale-95"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    min={wholePack ? 1 : 0.01}
                    step={wholePack ? 1 : "any"}
                    value={line.quantity}
                    aria-label={lang === "ne" ? `${product.name} को मात्रा` : `Quantity for ${product.name}`}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val) && val > 0) {
                        onUpdateQuantity(line.productId, line.unitName, val, true);
                      }
                    }}
                    className="w-12 text-center font-mono text-xs sm:text-sm font-bold text-ink bg-transparent outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(line.productId, line.unitName, 1, false)}
                    className="flex h-6.5 w-6.5 items-center justify-center rounded-full bg-surface text-ink hover:bg-border [@media(pointer:coarse)]:size-12 transition-colors cursor-pointer active:scale-95"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Weight & Loose Price Calculator Trigger */}
                <button
                  type="button"
                  onClick={() => {
                    setWeightCalcLine(line);
                    setPortionMode("quantity");
                    setPortionValue("");
                  }}
                  className="flex h-6.5 w-6.5 items-center justify-center rounded-full border border-border bg-surface text-ink-muted hover:text-brand hover:border-brand/40 transition-colors cursor-pointer"
                  aria-label={lang === "ne" ? "तौल वा रकम लेख्नुहोस्" : "Enter weight or amount"}
                  title={lang === "ne" ? "तौल वा रकम लेख्नुहोस्" : "Enter weight or amount"}
                >
                  <Scale className="h-3.5 w-3.5" />
                </button>

                {/* Rate per unit */}
                <div className="flex items-center gap-1 text-xs text-ink-muted font-medium">
                  <span>@</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={line.rate}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val) && val >= 0) {
                        onUpdateRate(line.productId, line.unitName, val);
                      }
                    }}
                    className="w-14 rounded-md border border-border/80 bg-surface px-1.5 py-0.5 font-mono text-xs font-semibold text-ink text-right outline-none focus:border-brand"
                  />
                </div>

                {/* Line Total */}
                <Amount value={lineTotal} size="md" color="brand" weight="bold" />
              </div>
              {quote && (
                <div className="space-y-1 border-t border-border pt-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <button
                      type="button"
                      className="font-semibold underline-offset-2 hover:underline"
                      onClick={() => onUpdateRate(line.productId, line.unitName, quote.normalRate, { kind: "standard" })}
                    >
                      {quote.source} · {formatNPR(quote.normalRate)}
                    </button>
                    {suggestionSafe && candidate !== null && (
                      <button
                        type="button"
                        aria-pressed={line.priceSelection?.kind === "suggested"}
                        title={quote.suggestionBasis ?? undefined}
                        className="rounded-md bg-status-success-surface px-2 py-1 font-semibold text-status-success-text"
                        onClick={() => onUpdateRate(line.productId, line.unitName, candidate, { kind: "suggested", token: quote.token })}
                      >
                        {line.priceSelection?.kind === "suggested" ? "Suggestion applied" : "Use suggested"} · {formatNPR(candidate)}
                      </button>
                    )}
                    {quote.floorRate !== null && <span className="text-ink-muted">Minimum {formatNPR(quote.floorRate)}</span>}
                  </div>
                  {quote.issue && <p className="text-danger">{quote.issue}</p>}
                  {line.suggestionExpired && <p className="text-ink-muted">The previous suggestion expired. The normal price is selected.</p>}
                  {candidate !== null && !suggestionSafe && <p className="text-ink-muted">Suggestion unavailable with the current bill prices and discount.</p>}
                  {line.priceSelection?.kind === "manual" && (
                    <input
                      aria-label={`Reason for changing ${product.name}'s price`}
                      placeholder="Price change reason (optional)"
                      maxLength={200}
                      className="w-full rounded border border-border bg-surface px-2 py-1"
                      value={line.priceSelection.reason ?? ""}
                      onChange={(event) => onUpdateRate(line.productId, line.unitName, line.rate, { kind: "manual", reason: event.target.value })}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Empty State */}
        {cart.length === 0 && (
          <div className="flex flex-col items-center justify-center py-10 text-center text-ink-muted">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-ink-muted mb-2">
              <ShoppingBag className="h-6 w-6" />
            </span>
            <p className="text-xs font-bold text-ink">
              {lang === "ne" ? "बिल खाली छ" : "The bill is empty"}
            </p>
            <p className="mt-1 text-xs text-ink-muted max-w-[220px] leading-relaxed">
              {lang === "ne"
                ? "सामान थप्न बायाँको सूची छुनुहोस् वा बारकोड स्क्यान गर्नुहोस्।"
                : "Tap items on the left or scan a barcode to add to bill."}
            </p>
          </div>
        )}
      </div>

      {/* ── 3. CART SUMMARY & CHECKOUT FOOTER (Pinned at Bottom) ── */}
      <div className="shrink-0 border-t border-border/70 p-3 sm:p-3.5 bg-surface-muted/20 space-y-2.5">
        {/* Quick Discount & Rounding Bar */}
        {cart.length > 0 && onUpdateDiscount && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              {/* Discount / Round-off trigger button */}
              <button
                type="button"
                id="pos-discount-toggle"
                aria-expanded={discountOpen}
                onClick={() => setDiscountOpen((prev) => !prev)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer",
                  discountAmount > 0
                    ? "border-accent bg-accent/15 text-accent-foreground font-bold"
                    : "border-border bg-surface text-ink-muted hover:border-brand/40 hover:text-ink"
                )}
              >
                <Tag className="h-3 w-3" />
                <span>
                  {discountAmount > 0 ? (
                    <>
                      <span>{lang === "ne" ? "छुट:" : "Discount:"} </span>
                      <Amount value={-discountAmount} size="xs" color="danger" weight="bold" />
                    </>
                  ) : (
                    lang === "ne" ? "+ छुट / राउन्ड अफ" : "+ Discount / Round-off"
                  )}
                </span>
                {discountOpen ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>

              {/* 1-Tap Round Off Quick Chip */}
              {roundOffDiscount > 0 && discountAmount === 0 && (
                <button
                  type="button"
                  onClick={handleApplyRoundOff}
                  className="rounded-full border border-dashed border-border bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink-muted hover:border-brand hover:text-brand transition-colors cursor-pointer"
                  title="Round off to nearest denomination"
                >
                  {lang === "ne" ? `राउन्ड अफ (-रु. ${roundOffDiscount})` : `Round (-Rs. ${roundOffDiscount})`}
                </button>
              )}
            </div>

            {/* Expandable Discount Drawer */}
            {discountOpen && (
              <div className="rounded-xl border border-border bg-surface p-2.5 space-y-2 animate-in fade-in duration-150 text-xs">
                <div className="flex items-center justify-between font-bold text-ink text-xs">
                  <span>{lang === "ne" ? "छुट रकम प्रविष्ट गर्नुहोस्:" : "Apply bill discount:"}</span>
                  {discountAmount > 0 && (
                    <button
                      type="button"
                      onClick={handleClearDiscount}
                      className="text-status-danger-text hover:underline text-xs cursor-pointer font-semibold"
                    >
                      {lang === "ne" ? "छुट हटाउनुहोस्" : "Remove discount"}
                    </button>
                  )}
                </div>

                {/* Preset Chips */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[10, 20, 50, 100].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => handleApplyQuickDiscount(amt, "flat")}
                      className="rounded-full border border-border bg-surface-muted/50 px-2.5 py-0.5 text-xs font-semibold text-ink hover:bg-surface-muted hover:border-brand/40 transition-colors cursor-pointer"
                    >
                      -रु. {amt}
                    </button>
                  ))}
                  {[5, 10].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => handleApplyQuickDiscount(pct, "percent")}
                      className="rounded-full border border-border bg-surface-muted/50 px-2.5 py-0.5 text-xs font-semibold text-ink hover:bg-surface-muted hover:border-brand/40 transition-colors cursor-pointer"
                    >
                      -{pct}%
                    </button>
                  ))}
                </div>

                {/* Custom Discount Input */}
                <div className="flex items-center gap-1.5 pt-1 border-t border-border/40">
                  <div className="flex items-center rounded-lg border border-border bg-surface-muted/30 p-0.5">
                    <button
                      type="button"
                      onClick={() => setDiscountTypeLocal("flat")}
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-xs font-bold cursor-pointer transition-all",
                        discountTypeLocal === "flat" ? "bg-brand text-brand-foreground" : "text-ink-muted"
                      )}
                    >
                      रु.
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountTypeLocal("percent")}
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-xs font-bold cursor-pointer transition-all",
                        discountTypeLocal === "percent" ? "bg-brand text-brand-foreground" : "text-ink-muted"
                      )}
                    >
                      %
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Amount"
                    value={customDiscountVal}
                    onChange={(e) => setCustomDiscountVal(e.target.value)}
                    className="flex-1 h-8 rounded-lg border border-border bg-surface px-2 text-xs font-mono font-bold text-ink outline-none focus:border-brand"
                  />
                  <Button
                    size="sm"
                    onClick={() => {
                      const v = parseFloat(customDiscountVal);
                      if (!isNaN(v) && v > 0) {
                        handleApplyQuickDiscount(v, discountTypeLocal);
                      }
                    }}
                    className="h-8 px-2.5 rounded-lg text-xs font-bold"
                  >
                    {lang === "ne" ? "लागू" : "Apply"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Quantities & Net Grand Total */}
        <div className="space-y-1">
          {discountAmount > 0 && (
            <div className="flex items-baseline justify-between text-xs text-ink-muted">
              <span>{lang === "ne" ? "मूल रकम (Subtotal):" : "Gross Total:"}</span>
              <Amount value={grossAmount} size="sm" color="muted" className="line-through" />
            </div>
          )}

          <div className="flex items-baseline justify-between">
            <span className="font-heading text-sm font-bold text-ink">
              {lang === "ne" ? "कुल रकम (Payable):" : "Grand Total:"}
            </span>
            <Amount value={netAmount} size="xl" color="brand" weight="bold" animated />
          </div>
        </div>

        {/* Primary Checkout CTA Button */}
        <Button
          size="lg"
          disabled={cart.length === 0 || !pricingReady}
          onClick={onOpenCheckout}
          className="min-h-12 w-full justify-between shadow-2xs font-bold"
        >
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-foreground font-bold text-xs">
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
            <span>{lang === "ne" ? "बिल भुक्तानी गर्नुहोस्" : "Proceed to Payment"}</span>
            <span className="hidden [@media(min-width:640px)_and_(pointer:fine)]:inline rounded-full bg-white/20 px-1.5 py-0.5 text-xs font-mono font-semibold">
              F2
            </span>
          </div>
          <Amount value={netAmount} size="md" color="default" className="text-brand-foreground" />
        </Button>

        {/* Subtle Hotkeys Helper Strip */}
        <div className="hidden [@media(min-width:640px)_and_(pointer:fine)]:flex items-center justify-between text-xs font-semibold text-ink-muted/70 px-1 pt-0.5">
          <span><kbd className="font-mono">F2</kbd> {lang === "ne" ? "भुक्तानी" : "Pay"}</span>
          <span>•</span>
          <span><kbd className="font-mono">F4</kbd> {lang === "ne" ? "मोड फेर्नुहोस्" : "Mode"}</span>
          <span><kbd className="font-mono">F6</kbd> {lang === "ne" ? "ग्राहक" : "Customer"}</span>
          <span><kbd className="font-mono">F7</kbd> {lang === "ne" ? "छुट" : "Discount"}</span>
          <span><kbd className="font-mono">F8</kbd> {lang === "ne" ? "थाँती" : "Hold"}</span>
          <span>•</span>
          <span><kbd className="font-mono">/</kbd> {lang === "ne" ? "खोज्नुहोस्" : "Search"}</span>
        </div>
      </div>

      {/* ── WEIGHT & LOOSE PRICE CALCULATOR MODAL ── */}
      {weightCalcLine && (
        <Dialog open={Boolean(weightCalcLine)} onOpenChange={(open) => !open && setWeightCalcLine(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Scale className="h-5 w-5 text-brand" />
                <span>{lang === "ne" ? "तौल तथा मूल्य क्यालकुलेटर" : "Weight & Price Calculator"}</span>
              </DialogTitle>
              <DialogDescription>
                {(() => {
                  const prod = products.find((p) => p.id === weightCalcLine.productId);
                  return `${prod?.name || "Item"} • @ ${formatNPR(weightCalcLine.rate)} per ${weightCalcLine.unitName}`;
                })()}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant={portionMode === "quantity" ? "default" : "outline"} aria-pressed={portionMode === "quantity"} onClick={() => { setPortionMode("quantity"); setPortionValue(""); }}>
                  {portionInGrams ? (lang === "ne" ? "तौल" : "Weight") : (lang === "ne" ? "मात्रा" : "Quantity")}
                </Button>
                <Button type="button" variant={portionMode === "amount" ? "default" : "outline"} aria-pressed={portionMode === "amount"} disabled={weightCalcLine.rate <= 0} onClick={() => { setPortionMode("amount"); setPortionValue(""); }}>
                  {lang === "ne" ? "रकम" : "Amount"}
                </Button>
              </div>
              <label className="block text-sm font-semibold" htmlFor="counter-portion">
                {portionMode === "amount" ? (lang === "ne" ? "रकम (रु.)" : "Amount (Rs.)")
                  : portionInGrams ? (lang === "ne" ? "तौल (ग्राम)" : "Weight (g)")
                  : `${lang === "ne" ? "मात्रा" : "Quantity"} (${weightCalcLine.unitName})`}
              </label>
              <Input id="counter-portion" autoFocus inputMode="decimal" type="number" min="0" step="any" value={portionValue} onChange={(event) => setPortionValue(event.target.value)} />
              {(portionMode === "amount" || portionInGrams) && (
                <div className="flex flex-wrap gap-2">
                  {(portionMode === "amount" ? [20, 40, 50, 100] : [100, 250, 500, 1000]).map((preset) => (
                    <Button key={preset} size="sm" variant="outline" onClick={() => setPortionValue(String(preset))}>
                      {portionMode === "amount" ? `Rs. ${preset}` : `${preset} g`}
                    </Button>
                  ))}
                </div>
              )}
              <p className="min-h-5 text-sm font-semibold text-ink" aria-live="polite">
                {portionQuantity > 0 && `${formatQuantity(portionQuantity)} ${weightCalcLine.unitName} · ${formatNPR(round2(portionQuantity * weightCalcLine.rate))}`}
              </p>
              <Button
                className="min-h-12 w-full"
                disabled={portionQuantity <= 0 || !Number.isFinite(portionQuantity)}
                onClick={() => {
                  onUpdateQuantity(weightCalcLine.productId, weightCalcLine.unitName, portionQuantity, true);
                  setWeightCalcLine(null);
                }}
              >
                {lang === "ne" ? "बिलमा राख्नुहोस्" : "Apply to bill"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
