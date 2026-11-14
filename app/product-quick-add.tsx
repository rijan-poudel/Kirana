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
import { ChoiceInput } from "@/components/ui/choice-input";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { BASE_UNITS, DEFAULT_LOW_STOCK_AT } from "@/lib/constants";
import { FormField, parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { createProduct } from "@/actions/shop-actions";
import type { ProductCardData, ProductInput, SellAs } from "@/lib/types";

/** Safe numeric coercion using the parse helper — returns 0 for invalid/empty input. */
function num(s: string): number {
  const r = parseOptionalNumber(s);
  return "error" in r || r.value === null ? 0 : r.value;
}

type QuickAddProps = {
  open: boolean;
  barcode: string;
  initialName?: string;
  existingCategories: string[];
  onCreated: (product: ProductCardData, addToBill: boolean) => void;
  onCancel: () => void;
  resumeScan: boolean;
};

export default function ProductQuickAddDialog(props: QuickAddProps) {
  if (!props.open) return null;
  return <QuickAddForm key={props.barcode || props.initialName || "new"} {...props} />;
}

function QuickAddForm({
  open,
  barcode,
  initialName = "",
  existingCategories,
  onCreated,
  onCancel,
  resumeScan: _resumeScan,
}: QuickAddProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const initial = { name: initialName, retailStr: "", baseUnit: "pcs", category: "", sellAs: "BOTH" as SellAs,
    costStr: "", wholesaleStr: "", openingStock: "1" };
  const draft = useEntryDraft(`counter-product:${barcode || initialName || "new"}`, initial);
  const { name, retailStr, baseUnit, category, sellAs, costStr, wholesaleStr, openingStock } = draft.value;
  const [showMore, setShowMore] = useState(false);
  function set<K extends keyof typeof initial>(key: K, value: (typeof initial)[K]) {
    draft.update((current) => ({ ...current, [key]: value }));
  }

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => nameRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
  }, [open]);

  function validate(addToBill: boolean): boolean {
    const errs: Record<string, string> = {};
    if (!name.trim()) {
      errs.name = t("Product name is required", "सामानको नाम लेख्नुहोस्");
    }
    const rp = parseInputNumber(retailStr);
    if ("error" in rp || rp.value < 0) {
      errs.retail = t("Enter a valid selling price", "बिक्री मूल्य लेख्नुहोस्");
    }
    for (const [field, text, label] of [
      ["cost", costStr, t("cost per unit", "प्रति एकाइ लागत")],
      ["wholesale", wholesaleStr, t("wholesale price", "थोक मूल्य")],
      ["stock", openingStock, t("opening stock", "सुरुको स्टक")],
    ]) {
      const parsed = parseOptionalNumber(text);
      if ("error" in parsed || ("value" in parsed && (parsed.value ?? 0) < 0)) {
        errs[field] = t(`Enter a valid ${label}.`, `मान्य ${label} लेख्नुहोस्।`);
      }
    }
    if (addToBill && !(Number(costStr) > 0)) errs.cost = t("Enter the buying cost before adding this item to a sale.", "बिलमा थप्नुअघि खरिद लागत लेख्नुहोस्।");
    if (addToBill && !(Number(openingStock) > 0)) errs.stock = t("Enter the stock available to sell.", "बेच्न मिल्ने स्टक लेख्नुहोस्।");
    if (errs.wholesale) setShowMore(true);
    setErrors(errs);
    const firstError = Object.keys(errs)[0];
    if (firstError) requestAnimationFrame(() => {
      const fieldIds: Record<string, string> = { name: "quick-name", retail: "quick-price", cost: "quick-cost", wholesale: "quick-wholesale", stock: "quick-stock" };
      document.getElementById(fieldIds[firstError])?.focus();
    });
    return !firstError;
  }

  async function submit(addToBill: boolean) {
    if (busy || !validate(addToBill)) return;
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
      draft.clear(initial);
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
        if (!next && !busy) onCancel();
      }}
    >
      <DialogContent glance>
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-ink">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/10 text-brand-ink shrink-0">
                <Plus size={18} strokeWidth={2.5} />
              </span>
              <span>{t("Quick Add Item", "नयाँ सामान थप्नुहोस्")}</span>
            </DialogTitle>
            {barcode && (
              <span className="inline-flex max-w-full items-center gap-1 break-all rounded-md border border-border bg-surface-muted px-2 py-0.5 font-mono text-xs font-semibold text-ink-muted">
                <ScanBarcode size={12} className="text-ink-muted" />
                {barcode}
              </span>
            )}
          </div>
          <DialogDescription className="sr-only">
            {t("Enter product name and price to add it to stock and bill", "सामानको नाम र मूल्य राखेर स्टक र बिलमा थप्नुहोस्")}
          </DialogDescription>
        </DialogHeader>
        {draft.saved && <Button variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(true);
          }}
          className="space-y-3.5 py-1"
        >
          {/* ── 1. Product Name ── */}
          <div className="space-y-2">
            <label htmlFor="quick-name" className="text-sm font-medium text-ink flex items-center justify-between">
              <span>{t("Product Name", "सामानको नाम")}</span>
              <span className="text-xs font-normal text-muted-foreground">{t("Required", "अनिवार्य")}</span>
            </label>
            <Input
              id="quick-name"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "quick-name-error" : undefined}
              ref={nameRef}
              value={name}
              onChange={(e) => {
                set("name", e.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  if (e.repeat) { e.preventDefault(); return; }
                  e.preventDefault();
                  priceRef.current?.focus();
                }
              }}
              placeholder={t("e.g. Wai Wai Chicken, Sunlight Soap…", "जस्तै: वाइवाइ चाउचाउ, साबुन…")}
              className="h-11 text-base font-medium rounded-xl border-border focus:border-ring"
              required
            />
            {errors.name && <p id="quick-name-error" role="alert" className="text-xs font-semibold text-status-danger-text">{errors.name}</p>}
          </div>

          {/* ── 2. Selling Price & Quick Unit Selection ── */}
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 sm:items-start">
            <div className="space-y-2 min-w-0">
              <label htmlFor="quick-price" className="text-sm font-medium text-ink flex items-center justify-between">
                <span>{t("Selling Price", "बिक्री मूल्य")} (रु.)</span>
                <span className="text-xs font-normal text-muted-foreground">{t("Required", "अनिवार्य")}</span>
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-ink-muted">
                  Rs.
                </span>
                <Input
                  id="quick-price"
                  aria-invalid={Boolean(errors.retail)}
                  aria-describedby={errors.retail ? "quick-price-error" : undefined}
                  ref={priceRef}
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  value={retailStr}
                  onChange={(e) => {
                    set("retailStr", e.target.value);
                    if (errors.retail) setErrors((prev) => ({ ...prev, retail: "" }));
                  }}
                  placeholder="0.00"
                  className="h-11 pl-11 text-base font-bold text-ink rounded-xl border-border focus:border-ring"
                  required
                />
              </div>
              {errors.retail && <p id="quick-price-error" role="alert" className="text-xs font-semibold text-status-danger-text">{errors.retail}</p>}
            </div>

            <div className="space-y-2">
              <label htmlFor="quick-unit" className="block text-sm font-medium">{t("Base unit", "मुख्य एकाइ")}</label>
              <ChoiceInput id="quick-unit" aria-describedby="quick-unit-help" value={baseUnit} options={BASE_UNITS} onChange={(value) => set("baseUnit", value)} />
              <p id="quick-unit-help" className="text-xs text-ink-muted">{t("Type any stock unit, such as packet, bottle or tray.", "प्याकेट, बोतल वा ट्रे जस्ता कुनै पनि स्टक एकाइ लेख्नुहोस्।")}</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField htmlFor="quick-cost" label={t(`Cost per ${baseUnit} (Rs.)`, `प्रति ${baseUnit} लागत (रु.)`)} error={errors.cost}>
              <Input id="quick-cost" type="number" min={0} step="any" inputMode="decimal"
                value={costStr} onChange={(event) => set("costStr", event.target.value)} />
            </FormField>
            <FormField htmlFor="quick-stock" label={t(`Opening stock (${baseUnit})`, `सुरुको स्टक (${baseUnit})`)} error={errors.stock}>
              <Input id="quick-stock" type="number" min={0} step="any" inputMode="decimal"
                value={openingStock} onChange={(event) => set("openingStock", event.target.value)} />
            </FormField>
          </div>

          {/* ── 3. Progressive Disclosure (Optional details) ── */}
          <div className="pt-1">
            <button
              type="button"
              aria-expanded={showMore}
              onClick={() => setShowMore((prev) => !prev)}
              className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink transition-colors py-1 cursor-pointer"
            >
              <ChevronDown size={14} className={cn("transition-transform duration-200", showMore && "rotate-180")} />
              <span>{showMore ? t("Hide optional details", "थप विवरण लुकाउनुहोस्") : t("Category and wholesale price", "वर्ग र थोक मूल्य")}</span>
            </button>

            {showMore && (
              <div className="mt-2.5 rounded-xl border border-border bg-surface-muted/60 p-3 space-y-3">
                {/* Category selector */}
                <div className="space-y-2">
                  <label htmlFor="quick-category" className="block text-sm font-medium text-ink">
                    {t("Category", "सामानको वर्ग")}
                  </label>
                  <ChoiceInput id="quick-category" value={category} options={existingCategories} onChange={(value) => set("category", value)} />
                </div>

                <FormField htmlFor="quick-wholesale" label={t(`Wholesale price per ${baseUnit} (Rs.)`, `प्रति ${baseUnit} थोक मूल्य (रु.)`)} error={errors.wholesale}>
                  <Input id="quick-wholesale" type="number" min={0} step="any" inputMode="decimal"
                    value={wholesaleStr} onChange={(event) => set("wholesaleStr", event.target.value)}
                    placeholder={retailStr || "0.00"} />
                </FormField>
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
            <div className="flex flex-wrap items-center gap-2">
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
