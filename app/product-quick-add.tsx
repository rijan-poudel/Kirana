"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, Loader2, Plus, ScanBarcode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DEFAULT_LOW_STOCK_AT } from "@/lib/constants";
import { parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { createProduct } from "@/actions/shop-actions";
import type { ProductCardData, ProductInput, SellAs } from "@/lib/types";

/** Safe numeric coercion using the parse helper — returns 0 for invalid/empty input. */
function num(s: string): number {
  const r = parseOptionalNumber(s);
  return "error" in r || r.value === null ? 0 : r.value;
}

/**
 * Fast-add product dialog — opens when an unknown barcode is scanned or
 * typed at the counter. Redesigned for pure speed:
 * - Only Name & Price are needed to ring up the customer immediately.
 * - Quick one-tap unit chips for bulk items (Kg, Liter, Pcs).
 * - Optional details (Cost, Wholesale, Category, Stock) tucked into a clean disclosure.
 * - Enter key on price directly saves and adds 1 to the current bill.
 */
export default function ProductQuickAddDialog({
  open,
  barcode,
  initialName = "",
  existingCategories,
  onCreated,
  onCancel,
  resumeScan: _resumeScan,
}: {
  open: boolean;
  barcode: string;
  initialName?: string;
  existingCategories: string[];
  onCreated: (product: ProductCardData, addToBill: boolean) => void;
  onCancel: () => void;
  resumeScan: boolean;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  /* ── Core fields ── */
  const [name, setName] = useState("");
  const [retailStr, setRetailStr] = useState("");
  const [baseUnit, setBaseUnit] = useState<"pcs" | "kg" | "liter">("pcs");

  /* ── Optional fields (hidden under disclosure) ── */
  const [showMore, setShowMore] = useState(false);
  const [category, setCategory] = useState("");
  const [sellAs, setSellAs] = useState<SellAs>("BOTH");
  const [costStr, setCostStr] = useState("");
  const [wholesaleStr, setWholesaleStr] = useState("");
  const [openingStock, setOpeningStock] = useState("1");

  /* ── Reset on open ── */
  useEffect(() => {
    if (!open) return;
    setBusy(false);
    setErrors({});
    setName(initialName || "");
    setRetailStr("");
    setBaseUnit("pcs");
    setShowMore(false);
    setCategory("");
    setSellAs("BOTH");
    setCostStr("");
    setWholesaleStr("");
    setOpeningStock("1");
  }, [open, barcode, initialName]);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => nameRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
  }, [open]);

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!name.trim()) {
      errs.name = t("Product name is required", "सामानको नाम लेख्नुहोस्");
    }
    const rp = parseInputNumber(retailStr);
    if ("error" in rp || rp.value < 0) {
      errs.retail = t("Enter a valid selling price", "बिक्री मूल्य लेख्नुहोस्");
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function submit(addToBill: boolean) {
    if (!validate()) return;
    setBusy(true);

    const retailPrice = num(retailStr);
    const wholesalePrice = wholesaleStr.trim() ? num(wholesaleStr) : retailPrice;
    const costPrice = costStr.trim() ? num(costStr) : 0;
    const stockQty = openingStock.trim() ? num(openingStock) : 1;
    const cat = category.trim() || "General";

    const input: ProductInput = {
      name: name.trim(),
      category: cat,
      barcode,
      retailPrice,
      wholesalePrice,
      costPrice,
      sellAs,
      baseUnit,
      lowStockAt: DEFAULT_LOW_STOCK_AT,
      openingStock: stockQty,
      units: [],
    };

    let result: Awaited<ReturnType<typeof createProduct>>;
    try {
      result = await createProduct(input);
    } catch (error) {
      toast.error(errorMessage(error));
      setBusy(false);
      return;
    }
    setBusy(false);

    if (result.ok) {
      toast.success(t(`${name.trim()} added.`, `${name.trim()} थपियो.`));
      onCreated(
        {
          id: result.data.id,
          name: name.trim(),
          category: cat,
          barcode,
          retailPrice,
          wholesalePrice,
          costPrice,
          sellAs,
          stockQuantity: stockQty,
          baseUnit,
          lowStockAt: DEFAULT_LOW_STOCK_AT,
          manufacturingDate: null,
          expiryDate: null,
          units: [],
        },
        addToBill,
      );
    } else {
      toast.error(result.error);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-ink">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/10 text-brand shrink-0">
                <Plus size={18} strokeWidth={2.5} />
              </span>
              <span>{t("Quick Add Item", "नयाँ सामान थप्नुहोस्")}</span>
            </DialogTitle>
            {barcode && (
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted px-2 py-0.5 font-mono text-xs font-semibold text-ink-muted shrink-0">
                <ScanBarcode size={12} className="text-ink-muted" />
                {barcode}
              </span>
            )}
          </div>
          <DialogDescription className="sr-only">
            {t("Enter product name and price to add it to stock and bill", "सामानको नाम र मूल्य राखेर स्टक र बिलमा थप्नुहोस्")}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(true);
          }}
          className="space-y-3.5 py-1"
        >
          {/* ── 1. Product Name ── */}
          <div className="space-y-1.5">
            <label htmlFor="quick-name" className="text-xs font-bold text-ink uppercase tracking-wide flex items-center justify-between">
              <span>{t("Product Name", "सामानको नाम")}</span>
              <span className="text-xs font-normal text-muted-foreground">{t("Required", "अनिवार्य")}</span>
            </label>
            <Input
              id="quick-name"
              ref={nameRef}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  priceRef.current?.focus();
                }
              }}
              placeholder={t("e.g. Wai Wai Chicken, Sunlight Soap…", "जस्तै: वाइवाइ चाउचाउ, साबुन…")}
              className="h-11 text-base font-medium rounded-xl border-border focus:border-brand"
              required
            />
            {errors.name && <p className="text-xs font-semibold text-rose-600">{errors.name}</p>}
          </div>

          {/* ── 2. Selling Price & Quick Unit Selection ── */}
          <div className="grid grid-cols-[1fr_auto] gap-2.5 items-end">
            <div className="space-y-1.5 min-w-0">
              <label htmlFor="quick-price" className="text-xs font-bold text-ink uppercase tracking-wide flex items-center justify-between">
                <span>{t("Selling Price", "बिक्री मूल्य")} (रु.)</span>
                <span className="text-xs font-normal text-muted-foreground">{t("Required", "अनिवार्य")}</span>
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-ink-muted">
                  Rs.
                </span>
                <Input
                  id="quick-price"
                  ref={priceRef}
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  value={retailStr}
                  onChange={(e) => {
                    setRetailStr(e.target.value);
                    if (errors.retail) setErrors((prev) => ({ ...prev, retail: "" }));
                  }}
                  placeholder="0.00"
                  className="h-11 pl-11 text-base font-bold text-ink rounded-xl border-border focus:border-brand"
                  required
                />
              </div>
              {errors.retail && <p className="text-xs font-semibold text-rose-600">{errors.retail}</p>}
            </div>

            {/* Quick Unit Chips for Bulk & Packets */}
            <div className="space-y-1.5 shrink-0">
              <label className="text-xs font-bold text-ink uppercase tracking-wide block">
                {t("Unit", "एकाइ")}
              </label>
              <div className="flex items-center gap-1 bg-surface-muted p-1 rounded-xl border border-border">
                {(["pcs", "kg", "liter"] as const).map((u) => {
                  const active = baseUnit === u;
                  const label = u === "pcs" ? t("Pcs", "गोटा") : u === "kg" ? t("Kg (Bulk)", "केजी") : t("Liter", "लिटर");
                  return (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setBaseUnit(u)}
                      className={cn(
                        "px-2.5 py-1.5 text-xs font-bold rounded-lg transition-all coarse:min-h-9 cursor-pointer",
                        active
                          ? "bg-brand text-brand-foreground shadow-2xs"
                          : "text-ink-muted hover:text-ink",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ── 3. Progressive Disclosure (Optional details) ── */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowMore((prev) => !prev)}
              className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink transition-colors py-1 cursor-pointer"
            >
              <ChevronDown size={14} className={cn("transition-transform duration-200", showMore && "rotate-180")} />
              <span>{showMore ? t("Hide optional details", "थप विवरण लुकाउनुहोस्") : t("+ More details (Cost, Wholesale, Category, Stock)", "+ थप विवरण (लागत, थोक, वर्ग, स्टक)")}</span>
            </button>

            {showMore && (
              <div className="mt-2.5 rounded-xl border border-border bg-surface-muted/60 p-3 space-y-3">
                {/* Category selector */}
                <div className="space-y-1.5">
                  <label htmlFor="quick-category" className="text-xs font-bold text-ink">
                    {t("Category", "सामानको वर्ग")}
                  </label>
                  <Input
                    id="quick-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder={t("General", "सामान्य")}
                    className="h-9 text-sm rounded-lg bg-surface border-border text-ink"
                    list="q-categories"
                  />
                  <datalist id="q-categories">
                    {existingCategories.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                  {/* Category suggestion chips */}
                  {existingCategories.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {existingCategories.slice(0, 5).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCategory(c)}
                          className={cn(
                            "rounded-md border px-2 py-0.5 text-xs font-medium transition-colors cursor-pointer",
                            category === c
                              ? "border-brand bg-brand text-brand-foreground"
                              : "border-border bg-surface text-ink-muted hover:bg-surface-muted",
                          )}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cost Price & Wholesale Price */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label htmlFor="quick-cost" className="text-xs font-bold text-ink">
                      {t("Cost Price", "लागत मूल्य")}
                    </label>
                    <Input
                      id="quick-cost"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      value={costStr}
                      onChange={(e) => setCostStr(e.target.value)}
                      placeholder="0.00"
                      className="h-9 text-sm rounded-lg bg-surface border-border text-ink"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="quick-wholesale" className="text-xs font-bold text-ink">
                      {t("Wholesale Price", "थोक मूल्य")}
                    </label>
                    <Input
                      id="quick-wholesale"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      value={wholesaleStr}
                      onChange={(e) => setWholesaleStr(e.target.value)}
                      placeholder={retailStr || "0.00"}
                      className="h-9 text-sm rounded-lg bg-surface border-border text-ink"
                    />
                  </div>
                </div>

                {/* Initial Stock */}
                <div className="space-y-1.5">
                  <label htmlFor="quick-stock" className="text-xs font-bold text-ink">
                    {t("Initial Stock on Shelf", "सुरुको मौज्दात (स्टक)")}
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="quick-stock"
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      value={openingStock}
                      onChange={(e) => setOpeningStock(e.target.value)}
                      className="h-9 w-20 text-sm font-bold rounded-lg bg-surface border-border text-ink"
                    />
                    <div className="flex items-center gap-1">
                      {[1, 5, 10, 24].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setOpeningStock(String(count))}
                          className={cn(
                            "px-2 py-1 text-xs font-bold rounded-md border transition-colors cursor-pointer",
                            openingStock === String(count)
                              ? "border-brand bg-brand text-brand-foreground"
                              : "border-border bg-surface text-ink-muted hover:bg-surface-muted",
                          )}
                        >
                          {count}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-3 border-t border-border">
            <Button
              type="button"
              variant="ghost"
              onClick={onCancel}
              disabled={busy}
              className="coarse:min-h-10 cursor-pointer"
            >
              {t("Cancel", "रद्द")}
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => submit(false)}
                disabled={busy}
                className="coarse:min-h-10 cursor-pointer"
              >
                {busy ? <Loader2 className="animate-spin" size={14} /> : null}
                {t("Save Only", "स्टकमा मात्र थप्नुहोस्")}
              </Button>
              <Button
                type="button"
                onClick={() => submit(true)}
                disabled={busy}
                className="bg-brand hover:bg-brand-hover text-brand-foreground font-bold shadow-xs coarse:min-h-10 cursor-pointer"
              >
                {busy ? <Loader2 className="animate-spin" size={14} /> : <CheckCircle2 size={16} />}
                {t("Save & Add to Bill", "सुरक्षित गरी बिलमा थप्नुहोस्")}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
