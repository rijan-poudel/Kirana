"use client";

import { useMemo } from "react";
import {
  ArrowRight,
  Clock,
  Minus,
  Pause,
  Plus,
  Receipt,
  RotateCcw,
  ShoppingBag,
  Trash2,
  UserCheck,
  UserRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CustomerOption, PriceMode, ProductCardData } from "@/lib/types";
import type { CartLine } from "@/hooks/use-cart";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { NprFlow } from "@/components/number-flow";
import { unitOptions } from "@/hooks/use-cart";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

export function CartPanel({
  cart,
  products,
  customers,
  pinnedCustomerId,
  onClearPinnedCustomer,
  onOpenCustomerPicker,
  onUpdateQuantity,
  onUpdateRate,
  onChangeUnit,
  onRemoveLine,
  onClearCart,
  onHoldBill,
  onOpenCheckout,
  lastAddedKey,
  previewBillNo,
  className,
}: {
  cart: CartLine[];
  products: ProductCardData[];
  customers: CustomerOption[];
  pinnedCustomerId: string | null;
  onClearPinnedCustomer: () => void;
  onOpenCustomerPicker: () => void;
  onUpdateQuantity: (productId: string, unitName: string, val: number, isAbsolute?: boolean) => void;
  onUpdateRate: (productId: string, unitName: string, rate: number) => void;
  onChangeUnit: (productId: string, oldUnit: string, newUnit: string) => void;
  onRemoveLine: (productId: string, unitName: string) => void;
  onClearCart: () => void;
  onHoldBill: () => void;
  onOpenCheckout: () => void;
  lastAddedKey: string | null;
  previewBillNo?: string | null;
  className?: string;
}) {
  const { lang } = useLanguage();

  // Find pinned customer details
  const pinnedCustomer = useMemo(
    () => customers.find((c) => c.id === pinnedCustomerId),
    [customers, pinnedCustomerId]
  );

  // Subtotal of lines
  const totalAmount = useMemo(
    () => round2(cart.reduce((sum, l) => sum + l.quantity * l.rate, 0)),
    [cart]
  );

  const totalItemsCount = useMemo(
    () => round2(cart.reduce((sum, l) => sum + l.quantity, 0)),
    [cart]
  );

  return (
    <div
      className={cn(
        "flex h-full flex-col justify-between rounded-[24px] border border-border bg-surface shadow-xs",
        className
      )}
    >
      {/* ── CART HEADER ── */}
      <div className="flex flex-col gap-2.5 border-b border-border/70 p-3.5 sm:p-4 bg-surface-muted/30 rounded-t-[24px]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-accent">
              <Receipt className="h-4 w-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-heading text-sm font-bold text-ink">
                  {lang === "ne" ? "चालु बिल" : "Current Bill"}
                </span>
                {previewBillNo && (
                  <span className="rounded-full bg-surface border border-border px-2 py-0.2 text-[10px] font-mono font-bold text-ink-muted">
                    #{previewBillNo}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-ink-muted">
                {cart.length} {lang === "ne" ? "प्रकारका सामान" : "distinct items"}
              </p>
            </div>
          </div>

          {cart.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onHoldBill}
                className="flex h-7 items-center gap-1 rounded-full border border-status-warning-border bg-status-warning-bg/40 px-2.5 text-[11px] font-semibold text-status-warning-text hover:bg-status-warning-bg/70 transition-colors cursor-pointer"
                title="Hold bill for later"
              >
                <Pause className="h-3 w-3" />
                <span>{lang === "ne" ? "थाँती राख्नुहोस्" : "Hold"}</span>
              </button>

              <button
                type="button"
                onClick={onClearCart}
                className="flex h-7 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-[11px] font-semibold text-ink-muted hover:text-status-danger-text hover:border-status-danger-border transition-colors cursor-pointer"
                title="Empty current bill"
              >
                <Trash2 className="h-3 w-3" />
                <span>{lang === "ne" ? "खाली" : "Clear"}</span>
              </button>
            </div>
          )}
        </div>

        {/* Regular Customer Pin Chip */}
        <div className="flex items-center justify-between rounded-full border border-border bg-surface px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <UserRound className="h-3.5 w-3.5 text-brand shrink-0" />
            {pinnedCustomer ? (
              <span className="font-semibold text-ink truncate">
                {pinnedCustomer.name}{" "}
                <span className="font-normal text-ink-muted">({pinnedCustomer.address})</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={onOpenCustomerPicker}
                className="text-ink-muted hover:text-ink font-medium text-left cursor-pointer truncate"
              >
                {lang === "ne" ? "+ नियमित ग्राहक जोड्नुहोस्" : "+ Pin regular customer"}
              </button>
            )}
          </div>

          {pinnedCustomer && (
            <button
              type="button"
              onClick={onClearPinnedCustomer}
              className="ml-2 rounded-full p-0.5 text-ink-muted hover:text-status-danger-text cursor-pointer shrink-0"
              title="Unpin customer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* ── CART ITEMS REGISTER ── */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 min-h-[260px] max-h-[calc(100vh-380px)]">
        {cart.map((line, idx) => {
          const product = products.find((p) => p.id === line.productId);
          if (!product) return null;

          const lineKey = `${line.productId}:${line.unitName}`;
          const isHighlighted = lineKey === lastAddedKey;
          const options = unitOptions(product);
          const lineTotal = round2(line.quantity * line.rate);

          return (
            <div
              key={lineKey}
              className={cn(
                "group relative flex flex-col gap-2 rounded-[18px] border p-3 transition-all duration-150 bg-surface",
                isHighlighted
                  ? "border-accent ring-2 ring-accent/30 bg-accent/5"
                  : "border-border hover:border-brand/30"
              )}
            >
              {/* Line Header: S.No, Name & Remove button */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-muted text-[10px] font-mono font-bold text-ink-muted">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-heading text-xs font-bold text-ink leading-tight truncate">
                      {product.name}
                    </p>
                    <p className="text-[10px] text-ink-muted">
                      {product.category} • {formatQuantity(product.stockQuantity)} {product.baseUnit} on hand
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveLine(line.productId, line.unitName)}
                  className="rounded-full p-1 text-ink-muted hover:bg-status-danger-bg hover:text-status-danger-text transition-colors cursor-pointer"
                  title="Remove item"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Line Controls: Unit, Stepper, Rate, Total */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2 text-xs">
                {/* Unit Selector */}
                {options.length > 1 ? (
                  <select
                    value={line.unitName}
                    onChange={(e) => onChangeUnit(line.productId, line.unitName, e.target.value)}
                    className="h-7 rounded-full border border-border bg-surface-muted/60 px-2 text-[11px] font-bold text-ink outline-none hover:border-brand/40 cursor-pointer"
                  >
                    {options.map((u) => (
                      <option key={u.name} value={u.name}>
                        {u.name} {u.factor !== 1 ? `(×${u.factor})` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                    {line.unitName}
                  </span>
                )}

                {/* Quantity Stepper */}
                <div className="flex items-center gap-1 rounded-full border border-border bg-surface-muted/40 p-0.5">
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(line.productId, line.unitName, -1, false)}
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-surface text-ink hover:bg-border transition-colors cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={line.quantity}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val) && val > 0) {
                        onUpdateQuantity(line.productId, line.unitName, val, true);
                      }
                    }}
                    className="w-12 text-center font-mono text-xs font-bold text-ink bg-transparent outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(line.productId, line.unitName, 1, false)}
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-surface text-ink hover:bg-border transition-colors cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                {/* Rate per unit */}
                <div className="flex items-center gap-1 text-[11px] text-ink-muted">
                  <span>@</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={line.rate}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val) && val >= 0) {
                        onUpdateRate(line.productId, line.unitName, val);
                      }
                    }}
                    className="w-14 rounded-md border border-border/80 bg-surface px-1 py-0.5 font-mono text-xs font-semibold text-ink text-right outline-none focus:border-brand"
                  />
                </div>

                {/* Line Total */}
                <div className="font-mono text-xs font-bold text-brand">
                  {formatNPR(lineTotal)}
                </div>
              </div>
            </div>
          );
        })}

        {cart.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-center text-ink-muted">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-ink-muted mb-2">
              <ShoppingBag className="h-6 w-6" />
            </span>
            <p className="text-xs font-bold text-ink">
              {lang === "ne" ? "बिल खाली छ" : "The bill is empty"}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted max-w-[200px]">
              {lang === "ne"
                ? "सामान थप्न बायाँको सूची छुनुहोस् वा बारकोड स्क्यान गर्नुहोस्।"
                : "Tap items on the left or scan a barcode to add to bill."}
            </p>
          </div>
        )}
      </div>

      {/* ── CART SUMMARY & CHECKOUT FOOTER ── */}
      <div className="border-t border-border/70 p-4 bg-surface-muted/20 rounded-b-[24px] space-y-3">
        <div className="flex items-baseline justify-between text-xs">
          <span className="text-ink-muted">
            {lang === "ne" ? "जम्मा सामान:" : "Total Quantity:"}
          </span>
          <span className="font-mono font-bold text-ink">
            {totalItemsCount}
          </span>
        </div>

        <div className="flex items-baseline justify-between">
          <span className="font-heading text-sm font-bold text-ink">
            {lang === "ne" ? "कुल रकम:" : "Grand Total:"}
          </span>
          <span className="font-mono text-2xl font-bold tracking-tight text-brand">
            <NprFlow value={totalAmount} />
          </span>
        </div>

        {/* Primary Checkout CTA Button */}
        <Button
          size="lg"
          disabled={cart.length === 0}
          onClick={onOpenCheckout}
          className="w-full justify-between"
        >
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-foreground font-bold">
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
            <span>{lang === "ne" ? "बिल भुक्तानी गर्नुहोस्" : "Proceed to Payment"}</span>
          </div>
          <span className="font-mono text-sm font-bold">
            {formatNPR(totalAmount)}
          </span>
        </Button>
      </div>
    </div>
  );
}
