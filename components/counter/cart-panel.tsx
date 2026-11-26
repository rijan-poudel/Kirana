"use client";

import { NativeSelect } from "@/components/ui/native-select";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Info,
  ChevronDown,
  ChevronUp,
  Minus,
  Pause,
  Plus,
  Receipt,
  Tag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import { Amount } from "@/components/ui/amount";
import CustomerPicker from "@/app/customer-picker";
import { cartLineTotal, quoteAllowsPayment } from "@/hooks/use-cart";
import { pillControl } from "@/lib/pill-styles";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language";

/** Shared identity for "no discount applied", so the discount memo below keeps
 *  a stable dependency instead of a new object on every render. */
const NO_DISCOUNT: CartDiscountState = { type: "none", value: 0 };

export type { CartDiscountState };

export function CartPanel({
  cart,
  products,
  customers,
  pinnedCustomerId,
  mode = "wholesale",
  onCustomerChange,
  onCustomerCreated,
  onUpdateQuantity,
  onUpdateRate,
  pricingReady,
  pricingError,
  onRefreshPricing,
  onChangeUnit,
  onRemoveLine,
  onClearCart,
  onHoldBill,
  heldBillsControl,
  onStartShopping,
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
  onCustomerChange: (id: string | null) => void;
  onCustomerCreated: (customer: CustomerOption) => void;
  onUpdateQuantity: (productId: string, unitName: string, val: number, isAbsolute?: boolean) => void;
  onUpdateRate: (productId: string, unitName: string, rate: number, selection?: CartLine["priceSelection"]) => void;
  pricingReady: boolean;
  pricingError?: string;
  onRefreshPricing: () => void;
  onChangeUnit: (productId: string, oldUnit: string, newUnit: string) => void;
  onRemoveLine: (productId: string, unitName: string) => void;
  onClearCart: () => void;
  onHoldBill: () => void;
  heldBillsControl?: React.ReactNode;
  onStartShopping?: () => void;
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
  const { lang, t } = useLanguage();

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

  // Scroll only the bill register. scrollIntoView also moves outer pages,
  // including the hidden phone bill, and smooth scrolling queues up on scans.
  const registerRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const lineItemRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Floating feedback clears the actual footer, including an open discount
  // drawer, rather than relying on a guessed height that clips payment tools.
  useLayoutEffect(() => {
    const footer = footerRef.current;
    if (!footer) return;
    const root = document.documentElement;
    const update = () => {
      const bounds = footer.getBoundingClientRect();
      if (bounds.width > 0 && bounds.height > 0) {
        const clearance = Math.max(24, window.innerHeight - bounds.top + 16);
        root.style.setProperty("--counter-toast-clearance", `${clearance}px`);
      } else root.style.removeProperty("--counter-toast-clearance");
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(footer);
    if (footer.parentElement) observer.observe(footer.parentElement);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty("--counter-toast-clearance");
    };
  }, [readOnly]);

  useLayoutEffect(() => {
    const register = registerRef.current;
    const line = lastAddedKey ? lineItemRefs.current[lastAddedKey] : null;
    if (!register || !line || !register.getClientRects().length) return;
    const bounds = register.getBoundingClientRect();
    const item = line.getBoundingClientRect();
    if (item.bottom > bounds.bottom) register.scrollTop += item.bottom - bounds.bottom;
    else if (item.top < bounds.top) register.scrollTop -= bounds.top - item.top;
  }, [lastAddedKey]);

  // Find pinned customer details


  // Gross items total
  const grossAmount = useMemo(
    () => round2(cart.reduce((sum, l) => sum + cartLineTotal(l), 0)),
    [cart]
  );

  // Discount computation. The no-discount fallback is a module constant so it
  // keeps one identity across renders — a fresh object literal here made the
  // memo below recompute on every render of the counter.
  const activeDiscount = discount ?? NO_DISCOUNT;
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
    setDiscountOpen(false);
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
      <section aria-label={lang === "ne" ? "बिल" : "Bill"} className="surface-card flex max-h-[36dvh] min-h-0 flex-col gap-3 p-3 md:h-full md:max-h-none md:p-4">
        <h2 className="shrink-0 font-heading font-bold text-ink">{lang === "ne" ? "बिल" : "Bill"}</h2>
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
            {discountAmount > 0 && (
              <dl className="shrink-0 space-y-1 border-t border-border pt-2 text-sm">
                <div className="flex justify-between"><dt>{lang === "ne" ? "उपजम्मा" : "Subtotal"}</dt><dd>{formatNPR(grossAmount)}</dd></div>
                <div className="flex justify-between"><dt>{lang === "ne" ? "छुट" : "Discount"}</dt><dd>{formatNPR(discountAmount)}</dd></div>
              </dl>
            )}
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
        "surface-card flex h-full flex-col justify-between min-h-0 overflow-hidden",
        className
      )}
    >
      {/* ── 1. CART HEADER (Pinned, High-Precision Register Bar) ── */}
      <div data-bill-toolbar className="@container/bill-toolbar shrink-0 border-b border-border-subtle bg-surface px-4 py-3">
        <div className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          {/* Bill ID & Item Count */}
          <div className="flex min-w-0 items-center gap-2">
            <div>
              <div className="flex flex-col gap-1">
                <h2 className="font-heading text-base font-semibold text-ink">
                  {lang === "ne" ? "चालु बिल" : "Current bill"}
                </h2>
                {previewBillNo && (
                  <span className="text-xs font-mono tracking-wider text-ink-muted">
                    #{previewBillNo}
                  </span>
                )}

              </div>

            </div>
          </div>

          {/* Action Tools: Hold Bill & Safe Clear */}
          <div className="flex shrink-0 items-center gap-1">
          {cart.length > 0 && (
            <>
              <button
                type="button"
                onClick={onHoldBill}
                className="inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-surface-muted text-ink transition-colors hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ring @min-[26rem]/bill-toolbar:w-auto @min-[26rem]/bill-toolbar:px-3"
                aria-label={t("Hold current bill", "हालको बिल थाँती राख्नुहोस्")}
                title={t("Hold current bill (F8)", "हालको बिल थाँती राख्नुहोस् (F8)")}
              >
                <Pause className="size-4" aria-hidden="true" />
                <span className="hidden @min-[26rem]/bill-toolbar:inline">{lang === "ne" ? "थाँती" : "Hold"}</span>

              </button>

              <button
                type="button"
                onClick={handleSafeClearCart}
                className="inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-ink-muted transition-colors hover:bg-brand-soft hover:text-status-danger-text focus-visible:outline-2 focus-visible:outline-ring @min-[26rem]/bill-toolbar:w-auto @min-[26rem]/bill-toolbar:px-3"
                aria-label={t("Clear current bill", "हालको बिल खाली गर्नुहोस्")}
                title={t("Empty current bill with undo", "फिर्ता गर्न मिल्ने गरी हालको बिल खाली गर्नुहोस्")}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                <span className="hidden @min-[26rem]/bill-toolbar:inline">{lang === "ne" ? "खाली" : "Clear"}</span>
              </button>
            </>
          )}
          {heldBillsControl}
          </div>
        </div>

      </div>
      <div className="shrink-0 border-b border-border bg-surface px-4 py-3">
        <CustomerPicker id="pos-customer-input" allowClear
          onEscape={() => document.getElementById("pos-search-input")?.focus({ preventScroll: true })} customers={customers} selectedId={pinnedCustomerId}
          label={lang === "ne" ? "ग्राहकको नाम लेख्नुहोस्" : "Type customer name"}
          onSelect={onCustomerChange} onCustomerCreated={onCustomerCreated} />
      </div>

      {/* ── 2. CART ITEMS REGISTER (Independently Scrollable with Auto-Scroll) ── */}
      <div ref={registerRef} role="region" aria-label={lang === "ne" ? "हालको बिलका सामान" : "Current bill items"} aria-busy={!pricingReady && cart.length > 0 && !pricingError}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 sm:p-3 space-y-2 scrollbar-thin [scrollbar-gutter:stable]">
        {pricingError && cart.length > 0 && cart.every(line => products.some(product => product.id === line.productId)) && (
          <div className="flex items-center gap-2 text-xs text-ink-muted" role="status">
            <span>{pricingError.includes("removed from the catalog") ? t("Stock changed. Refresh to review the saved items in this bill.", "स्टक फेरिएको छ। सुरक्षित बिल जाँच्न पुनः लोड गर्नुहोस्।") : pricingError}</span>
            <Button type="button" variant="outline" size="sm" onClick={onRefreshPricing}>{pricingError.includes("removed from the catalog") ? t("Refresh stock", "स्टक पुनः लोड") : t("Retry", "फेरि प्रयास")}</Button>
          </div>
        )}
        {cart.map((line, idx) => {
          const product = products.find((p) => p.id === line.productId);
          if (!product) return (
            <div key={`${line.productId}:${line.unitName}`} data-missing-cart-line className="space-y-3 rounded-card border border-status-warning-border bg-status-warning-bg/40 p-4">
              <div>
                <p className="text-sm font-semibold text-ink">{t("Saved item unavailable", "सुरक्षित सामान उपलब्ध छैन")}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">{t("This item is no longer in Stock. Remove it, then add the correct product to continue.", "यो सामान अब स्टकमा छैन। यसलाई हटाएर सही सामान थप्नुहोस्।")}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{formatQuantity(line.quantity)} {line.unitName}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => onRemoveLine(line.productId, line.unitName)}>{t("Remove unavailable item", "अनुपलब्ध सामान हटाउनुहोस्")}</Button>
              </div>
            </div>
          );

          const lineKey = `${line.productId}:${line.unitName}`;
          const isHighlighted = lineKey === (selectedLineKey ?? lastAddedKey);
          const options = sellingUnits(product, mode);
          const selectedUnit = options.find((unit) => unit.name === line.unitName);
          const wholePack = !!selectedUnit && packUse(selectedUnit) !== null;
          const lineTotal = cartLineTotal(line);
          const quote = line.quote ?? line.displayQuote;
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
              data-cart-line
              data-selected={isHighlighted || undefined}
              ref={(el) => {
                lineItemRefs.current[lineKey] = el;
              }}
              className={cn(
                "group relative flex min-w-0 flex-col gap-2 rounded-card border p-3 transition-colors duration-150",
                isHighlighted
                  ? "border-brand/20 bg-brand-soft"
                  : "border-border-subtle bg-surface"
              )}
            >
              <div data-line-header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <button
                  type="button"
                  aria-pressed={isHighlighted}
                  onClick={() => onSelectLine?.(lineKey)}
                  className="min-w-0 rounded-control py-1 text-left font-heading text-sm font-semibold leading-snug text-ink [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {product.name}
                </button>
                <div data-line-actions className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onRemoveLine(line.productId, line.unitName)}
                    className="grid size-8 shrink-0 place-items-center rounded-control text-ink-muted transition-colors hover:bg-status-danger-bg hover:text-status-danger-text focus-visible:outline-2 focus-visible:outline-ring coarse:size-11"
                    title="Remove item"
                    aria-label={`Remove ${product.name}`}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                  <div className="size-8 shrink-0 coarse:size-11">
              {quote && (
                <div data-price-details className="shrink-0 text-xs">
                  <Popover>
                    <PopoverTrigger aria-label={`Price details for ${product.name}`} title={lang === "ne" ? "मूल्य विवरण" : "Price details"} className="grid size-8 coarse:size-11 place-items-center rounded-control text-ink-muted hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ring"><Info className="size-4" aria-hidden="true" /></PopoverTrigger>
                    <PopoverContent align="end" className="w-80 rounded-card p-4 text-sm">
                    <p className="font-semibold">{product.name}</p>
                {/* Rate per unit */}
                <label className="grid gap-2 text-sm font-medium text-ink">
                  <span>{lang === "ne" ? `प्रति ${line.unitName} बिक्री मूल्य` : `Selling price per ${line.unitName}`}</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={line.rate}
                    aria-label={lang === "ne" ? `${product.name} को प्रति ${line.unitName} बिक्री मूल्य` : `Selling price per ${line.unitName} for ${product.name}`}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val) && val >= 0) {
                        onUpdateRate(line.productId, line.unitName, val);
                      }
                    }}
                    className="min-h-8 coarse:min-h-11 w-full rounded-control border border-control-border bg-surface px-2 py-1 font-mono text-xs font-semibold text-ink text-right outline-none focus:border-ring focus-visible:ring-2 focus-visible:ring-ring/20"
                  />
                </label>


                    <p className="text-ink-muted">{formatQuantity(product.stockQuantity)} {product.baseUnit} {lang === "ne" ? "स्टक" : "in stock"}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <button
                      type="button"
                      className="font-semibold underline-offset-2 hover:underline disabled:cursor-wait"
                      disabled={!line.quote || !pricingReady}
                      onClick={() => onUpdateRate(line.productId, line.unitName, quote.normalRate, { kind: "standard" })}
                    >
                      {quote.source} · {formatNPR(quote.normalRate)}
                    </button>
                    {candidate !== null && (
                      <button
                        type="button"
                        aria-pressed={line.priceSelection?.kind === "suggested"}
                        disabled={!line.quote || !pricingReady || !suggestionSafe}
                        title={quote.suggestionBasis ?? undefined}
                        className="rounded-control bg-status-success-bg px-2 py-1 font-semibold text-status-success-text"
                        onClick={() => onUpdateRate(line.productId, line.unitName, candidate, { kind: "suggested", token: quote.token })}
                      >
                        {line.priceSelection?.kind === "suggested" ? "Suggestion applied" : "Use suggested"} · {formatNPR(candidate)}
                      </button>
                    )}
                    {quote.floorRate !== null && <span className="text-ink-muted">Minimum {formatNPR(quote.floorRate)}</span>}
                  </div>
                  {line.suggestionExpired && <p className="text-ink-muted">The previous suggestion expired. The normal price is selected.</p>}
                  {line.quote && pricingReady && candidate !== null && !suggestionSafe && <p className="text-ink-muted">Suggestion unavailable with the current bill prices and discount.</p>}
                  {line.priceSelection?.kind === "manual" && (
                    <input
                      aria-label={`Reason for changing ${product.name}'s price`}
                      placeholder="Price change reason (optional)"
                      maxLength={200}
                      className="min-h-10 w-full rounded-control border border-control-border bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-ring"
                      value={line.priceSelection.reason ?? ""}
                      onChange={(event) => onUpdateRate(line.productId, line.unitName, line.rate, { kind: "manual", reason: event.target.value })}
                    />
                  )}
                    <button type="button" className="min-h-11 rounded-control px-2 text-left text-sm text-ink hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ring" onClick={() => { setWeightCalcLine(line); setPortionMode("quantity"); setPortionValue(""); }}>{lang === "ne" ? "तौल वा रकम लेख्नुहोस्" : "Enter weight or amount"}</button>
                    </PopoverContent>
                  </Popover>
                </div>
              )}
                  </div>
                </div>
              </div>

              {/* Unit stays above a stable quantity / amount row at every width. */}
              <div data-line-controls className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-xs">
                <div data-line-unit className="col-span-2 flex min-h-9 min-w-0 items-center">
                {/* Unit Selector */}
                {options.length > 1 ? (
                  <NativeSelect
                    aria-label={lang === "ne" ? `${product.name} को बिक्री एकाइ` : `Selling unit for ${product.name}`}
                    value={line.unitName}
                    onChange={(e) => onChangeUnit(line.productId, line.unitName, e.target.value)}
                    className="h-9 w-fit max-w-full rounded-control border-control-border bg-surface pl-2 py-1 text-sm font-medium cursor-pointer"
                  >
                    {options.map((u) => (
                      <option key={u.name} value={u.name}>
                        {u.name} {u.factor !== 1 ? `(×${u.factor})` : ""}
                      </option>
                    ))}
                  </NativeSelect>
                ) : (
                  <span className="min-w-0 py-1 text-sm text-ink-muted [overflow-wrap:anywhere]">
                    {line.unitName}
                  </span>
                )}

                </div>
                {/* Quantity stays left and the amount stays right, without flex wrapping. */}
                <div data-line-quantity className="grid w-32 max-w-full grid-cols-[2rem_minmax(0,1fr)_2rem] items-center rounded-control border border-border bg-surface-muted/40 p-1 coarse:w-36 coarse:grid-cols-[2.75rem_minmax(0,1fr)_2.75rem]">
                  <button
                    type="button"
                    onClick={() => line.quantity <= 1 ? onRemoveLine(line.productId, line.unitName) : onUpdateQuantity(line.productId, line.unitName, -1, false)}
                    className="flex size-8 items-center justify-center rounded-inset bg-surface text-ink hover:bg-brand-soft coarse:size-11 transition-colors cursor-pointer"
                    aria-label={line.quantity <= 1
                      ? t(`Remove ${product.name} from bill`, `${product.name} बिलबाट हटाउनुहोस्`)
                      : t(`Decrease quantity of ${product.name}`, `${product.name} को मात्रा घटाउनुहोस्`)}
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
                    className="h-8 coarse:h-11 w-full min-w-0 rounded-inset text-center font-mono text-xs sm:text-sm font-bold text-ink bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(line.productId, line.unitName, 1, false)}
                    className="flex size-8 items-center justify-center rounded-inset bg-surface text-ink hover:bg-brand-soft coarse:size-11 transition-colors cursor-pointer"
                    aria-label={t(`Increase quantity of ${product.name}`, `${product.name} को मात्रा बढाउनुहोस्`)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Line Total */}
                <div data-line-total className="min-w-0 self-center text-right">
                  <Amount value={lineTotal} size="md" color="default" weight="semibold" className="block whitespace-normal [overflow-wrap:anywhere]" />
                </div>
              </div>
              {quote?.issue && <p role="status" className="text-sm text-danger">{quote.issue}</p>}
            </div>
          );
        })}

        {/* Empty State */}
        {cart.length === 0 && (
          <div className="flex h-full min-h-64 flex-col items-center justify-center gap-5 px-5 py-10 text-center">
            <div aria-hidden="true" className="grid size-28 place-items-center rounded-3xl bg-brand-soft">
              <div className="grid h-20 w-16 place-items-center rounded-xl border border-brand/15 bg-surface-elevated shadow-panel"><Receipt className="size-10 text-brand" strokeWidth={1.4} /></div>
            </div>
            <p className="font-heading text-lg font-semibold text-brand">{lang === "ne" ? "बिल खाली छ" : "The bill is empty"}</p>
            <Button type="button" size="lg" onClick={onStartShopping ?? (() => document.getElementById("pos-search-input")?.focus())}>{lang === "ne" ? "पहिलो सामान छान्नुहोस्" : "Add first item"}</Button>
          </div>
        )}
      </div>

      {/* ── 3. CART SUMMARY & CHECKOUT FOOTER (Pinned at Bottom) ── */}
      <div ref={footerRef} data-cart-footer className="shrink-0 space-y-2.5 border-t border-border bg-surface-muted p-3 sm:p-3.5">
        {/* Quick Discount & Rounding Bar */}
        {cart.length > 0 && onUpdateDiscount && (
          <Popover open={discountOpen} onOpenChange={setDiscountOpen}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              {/* Discount / Round-off trigger button */}
              <PopoverTrigger
                type="button"
                id="pos-discount-toggle"
                aria-expanded={discountOpen}
                className={cn(
                  pillControl,
                  "flex items-center gap-1.5 transition-colors cursor-pointer",
                  discountAmount > 0
                    ? "border-brand bg-brand-soft text-brand-ink font-bold"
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
              </PopoverTrigger>


            </div>

            {/* Expandable Discount Drawer */}
              <PopoverContent align="start" side="top" className="w-80 rounded-card bg-surface p-4 space-y-3 text-sm" onKeyDown={(event) => {
                if (event.key === "F2" && !event.repeat && !event.nativeEvent.isComposing && !event.metaKey && !event.ctrlKey && !event.altKey) {
                  event.preventDefault();
                  event.stopPropagation();
                  if (pricingReady && cart.length > 0) { setDiscountOpen(false); onOpenCheckout(); }
                }
              }}>
              {/* 1-Tap Round Off Quick Chip */}
              {roundOffDiscount > 0 && discountAmount === 0 && (
                <button
                  type="button"
                  onClick={handleApplyRoundOff}
                  className="whitespace-nowrap rounded-control border border-dashed border-border bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink-muted hover:border-brand hover:text-brand-ink transition-colors cursor-pointer"
                  title="Round off to nearest denomination"
                >
                  {lang === "ne" ? `राउन्ड अफ (-रु. ${roundOffDiscount})` : `Round (-Rs. ${roundOffDiscount})`}
                </button>
              )}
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
                      className="rounded-control border border-border bg-surface-muted/50 px-2.5 py-0.5 text-xs font-semibold text-ink hover:bg-brand-soft hover:border-brand/40 transition-colors cursor-pointer"
                    >
                      -रु. {amt}
                    </button>
                  ))}
                  {[5, 10].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => handleApplyQuickDiscount(pct, "percent")}
                      className="rounded-control border border-border bg-surface-muted/50 px-2.5 py-0.5 text-xs font-semibold text-ink hover:bg-brand-soft hover:border-brand/40 transition-colors cursor-pointer"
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
                        "rounded-control px-1.5 py-0.5 text-xs font-bold cursor-pointer transition-colors",
                        discountTypeLocal === "flat" ? "selected-pill" : "text-ink-muted"
                      )}
                    >
                      रु.
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountTypeLocal("percent")}
                      className={cn(
                        "rounded-control px-1.5 py-0.5 text-xs font-bold cursor-pointer transition-colors",
                        discountTypeLocal === "percent" ? "selected-pill" : "text-ink-muted"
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
                    aria-label={lang === "ne" ? "बिल छुटको रकम" : "Bill discount amount"}
                    value={customDiscountVal}
                    onChange={(e) => setCustomDiscountVal(e.target.value)}
                    className="flex-1 h-8 rounded-control border border-border bg-surface px-2 text-xs font-mono font-bold text-ink outline-none focus:border-ring"
                  />
                  <Button
                    size="sm"
                    onClick={() => {
                      const v = parseFloat(customDiscountVal);
                      if (!isNaN(v) && v > 0) {
                        handleApplyQuickDiscount(v, discountTypeLocal);
                      }
                    }}
                    className="h-8 px-2.5 rounded-control text-xs font-bold"
                  >
                    {lang === "ne" ? "लागू" : "Apply"}
                  </Button>
                </div>
              </PopoverContent>
          </Popover>
        )}

        <div className="space-y-1">
          {discountAmount > 0 && (
            <div className="flex items-baseline justify-between text-xs text-ink-muted">
              <span>{lang === "ne" ? "मूल रकम (Subtotal):" : "Gross Total:"}</span>
              <Amount value={grossAmount} size="sm" color="muted" className="line-through" />
            </div>
          )}

          <div aria-live="polite" className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-heading text-sm font-bold text-ink">
              {lang === "ne" ? "कुल रकम (Payable):" : "Total"}
            </span>
            <Amount value={netAmount} size="2xl" color="default" weight="semibold" />
          </div>
        </div>

        {/* Primary Checkout CTA Button */}
        <Button
          size="lg"
          variant="accent"
          disabled={cart.length === 0 || !pricingReady}
          onClick={onOpenCheckout}
          aria-label={lang === "ne" ? "बिल भुक्तानी गर्नुहोस्" : "Proceed to Payment"}
          className={cn("h-auto min-h-12 w-full justify-between gap-3 py-3 font-bold shadow-xs ring-1 ring-inset ring-brand/15 disabled:bg-brand-soft disabled:text-brand-ink disabled:opacity-100 disabled:shadow-none", cart.length > 0 && !pricingError && "disabled:cursor-wait")}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">

            <span className="min-w-0 text-left whitespace-normal leading-snug">{lang === "ne" ? "भुक्तानी" : "Pay"}</span>
            <span className="hidden [@media(min-width:640px)_and_(pointer:fine)]:inline rounded-full bg-accent-foreground/10 px-1.5 py-0.5 text-xs font-mono font-semibold">
              F2
            </span>
          </div>

        </Button>


      </div>

      {/* ── WEIGHT & LOOSE PRICE CALCULATOR MODAL ── */}
      {weightCalcLine && (
        <Dialog open={Boolean(weightCalcLine)} onOpenChange={(open) => !open && setWeightCalcLine(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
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
