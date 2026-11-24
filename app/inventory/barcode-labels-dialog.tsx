"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Minus,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from "lucide-react";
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
import { Chip, Segmented, SegmentedItem } from "@/components/ui/chip";
import type { ProductCardData } from "@/lib/types";
import { sellingPrice } from "@/lib/selling-units";
import { formatNPR } from "@/lib/format";
import { generateBarcodeSvg } from "@/lib/barcode-svg";
import { useShopProfile } from "@/components/shop-profile";
import { useLanguage } from "@/components/language";
import { cn } from "@/lib/utils";

type LabelPreset = "50x25" | "38x25" | "a4";

export function BarcodeLabelsDialog({
  products,
  open,
  initialProductId,
  onClose,
}: {
  products: ProductCardData[];
  open: boolean;
  initialProductId?: string | null;
  onClose: () => void;
}) {
  const shop = useShopProfile();
  const { lang, t } = useLanguage();
  const [selectedIds, setSelectedIds] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [preset, setPreset] = useState<LabelPreset>("50x25");
  const [printing, setPrinting] = useState(false);
  const cleanupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (open) {
      if (initialProductId && products.some((product) => product.id === initialProductId && product.barcode && sellingPrice(product))) {
        setSelectedIds({ [initialProductId]: 1 });
      } else {
        setSelectedIds({});
      }
      setQuery(products.find((product) => product.id === initialProductId)?.name ?? "");
    }
  }, [open, initialProductId, products]);

  // Filter products by search
  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category?.toLowerCase().includes(q) ||
        p.barcode?.toLowerCase().includes(q)
    );
  }, [products, query]);

  // Set default count = 1 when selecting a product
  function toggleProduct(id: string) {
    setSelectedIds((prev) => {
      const copy = { ...prev };
      if (copy[id]) {
        delete copy[id];
      } else {
        copy[id] = 1;
      }
      return copy;
    });
  }

  function updateCount(id: string, delta: number) {
    setSelectedIds((prev) => {
      const current = prev[id] ?? 0;
      const next = Math.max(0, current + delta);
      const copy = { ...prev };
      if (next === 0) {
        delete copy[id];
      } else {
        copy[id] = next;
      }
      return copy;
    });
  }

  function selectAllFiltered() {
    setSelectedIds((prev) => {
      const copy = { ...prev };
      for (const p of filteredProducts) {
        if (p.barcode && sellingPrice(p) && !copy[p.id]) copy[p.id] = 1;
      }
      return copy;
    });
  }

  function clearAll() {
    setSelectedIds({});
  }

  // Selected items array with counts
  const itemsToPrint = useMemo(() => {
    const list: { product: ProductCardData; count: number }[] = [];
    for (const [id, count] of Object.entries(selectedIds)) {
      if (count > 0) {
        const prod = products.find((p) => p.id === id);
        if (prod && prod.barcode && sellingPrice(prod)) list.push({ product: prod, count });
      }
    }
    return list;
  }, [products, selectedIds]);

  const totalStickersCount = useMemo(
    () => itemsToPrint.reduce((sum, item) => sum + item.count, 0),
    [itemsToPrint]
  );

  // Print execution effect
  useEffect(() => {
    if (!printing) return;
    document.body.classList.add("print-sheet");
    function finish() {
      setPrinting(false);
      if (cleanupTimer.current) {
        clearTimeout(cleanupTimer.current);
        cleanupTimer.current = null;
      }
    }
    window.addEventListener("afterprint", finish);
    cleanupTimer.current = setTimeout(finish, 5000);
    const raf = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(raf);
      document.body.classList.remove("print-sheet");
      window.removeEventListener("afterprint", finish);
      if (cleanupTimer.current) clearTimeout(cleanupTimer.current);
    };
  }, [printing]);

  if (!open) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tag className="h-5 w-5 text-brand-ink" />
              <span>{lang === "ne" ? "बारकोड तथा मूल्य स्टिकर प्रिन्ट" : "Print Barcode & Price Labels"}</span>
            </DialogTitle>
            <DialogDescription>
              {lang === "ne"
                ? "सामानको सेल्फ स्टिकर वा प्याकेटमा टाँस्नका लागि मूल्य र बारकोड प्रिन्ट गर्नुहोस्।"
                : "Print thermal shelf edge labels or product packaging barcode stickers."}
            </DialogDescription>
          </DialogHeader>

          {/* Preset format selector & quick actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-ink-muted uppercase">
                {lang === "ne" ? "साइज:" : "Label Size:"}
              </span>
              <Segmented aria-label={lang === "ne" ? "साइज" : "Label Size"}>
                <SegmentedItem checked={preset === "50x25"} onClick={() => setPreset("50x25")}>
                  50 × 25 mm (Shelf)
                </SegmentedItem>
                <SegmentedItem checked={preset === "38x25"} onClick={() => setPreset("38x25")}>
                  38 × 25 mm (Small)
                </SegmentedItem>
                <SegmentedItem checked={preset === "a4"} onClick={() => setPreset("a4")}>
                  A4 Sheet (Grid)
                </SegmentedItem>
              </Segmented>
            </div>

            <div className="flex items-center gap-2">
              <Button size="xs" variant="outline" onClick={selectAllFiltered}>
                {lang === "ne" ? "सबै छान्नुहोस्" : "Select Filtered"}
              </Button>
              {totalStickersCount > 0 && (
                <Button size="xs" variant="ghost" onClick={clearAll}>
                  {lang === "ne" ? "खाली गर्नुहोस्" : "Clear All"}
                </Button>
              )}
            </div>
          </div>

          {/* Main 2-column chooser: Products selection on left, preview on right */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 min-h-0 overflow-hidden py-1">
            {/* Left: Product Selector */}
            <div className="flex flex-col min-h-0 border border-border rounded-2xl p-3 bg-surface-muted/20">
              <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={lang === "ne" ? "सामान वा बारकोड खोज्नुहोस्..." : "Search product to label..."}
                  className="pl-8 h-8.5 text-xs"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-1 pr-1">
                {filteredProducts.map((p) => {
                  const price = sellingPrice(p);
                  const canPrint = Boolean(price && p.barcode);
                  const count = selectedIds[p.id] ?? 0;
                  const isSelected = count > 0;
                  return (
                    <div
                      key={p.id}
                      className={cn(
                        "flex items-center justify-between p-2 rounded-xl border text-xs transition-colors cursor-pointer",
                        isSelected
                          ? "bg-brand/10 border-brand text-ink"
                          : "bg-surface border-border hover:border-brand/40 text-ink"
                      )}
                    >
                      <button type="button" aria-label={`Select ${p.name} for labels`} aria-pressed={isSelected}
                        disabled={!canPrint} onClick={() => toggleProduct(p.id)} className="min-w-0 flex-1 rounded-lg pr-2 text-left focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default">
                        <p className="font-bold truncate">{p.name}</p>
                        <p className="text-[11px] text-ink-muted">
                          {p.barcode ? `#${p.barcode} • ` : ""}
                          {price ? `${formatNPR(price.price)} / ${price.unit}` : t("Set a selling pack in Stock first", "पहिले स्टकमा बिक्री प्याक राख्नुहोस्")}
                        </p>
                        {!p.barcode && <p className="mt-1 text-[11px] text-ink-muted">{t("Add a barcode in Stock before printing.", "प्रिन्ट गर्नुअघि स्टकमा बारकोड राख्नुहोस्।")}</p>}
                      </button>

                      {isSelected ? (
                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            aria-label={`Remove one label for ${p.name}`}
                            onClick={() => updateCount(p.id, -1)}
                            className="h-6 w-6 flex items-center justify-center rounded-lg border border-border bg-surface hover:bg-brand-soft"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="font-mono font-bold text-xs w-5 text-center">
                            {count}
                          </span>
                          <button
                            type="button"
                            aria-label={`Add one label for ${p.name}`}
                            onClick={() => updateCount(p.id, 1)}
                            className="h-6 w-6 flex items-center justify-center rounded-lg border border-border bg-surface hover:bg-brand-soft"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Add labels for ${p.name}`}
                          disabled={!canPrint}
                          onClick={() => toggleProduct(p.id)}
                          className="h-6 w-6 flex items-center justify-center rounded-lg border border-border bg-surface text-ink-muted hover:text-brand-ink"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Live Label Preview */}
            <div className="flex flex-col min-h-0 border border-border rounded-2xl p-3 bg-surface">
              <div className="flex items-center justify-between pb-2 border-b border-border/60">
                <span className="text-xs font-bold text-ink-muted uppercase">
                  {lang === "ne" ? "स्टिकर नमुना (Live Preview)" : "Label Preview"}
                </span>
                <span className="text-xs font-bold text-brand-ink">
                  {totalStickersCount} {lang === "ne" ? "स्टिकरहरू" : totalStickersCount === 1 ? "label total" : "labels total"}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto py-3 flex flex-col items-center justify-center">
                {itemsToPrint.length === 0 ? (
                  <div className="text-center text-ink-muted text-xs p-6">
                    <Tag className="h-8 w-8 mx-auto mb-2 opacity-40 text-brand-ink" />
                    <p>{lang === "ne" ? "प्रिन्ट गर्न देब्रेपट्टीबाट सामान छान्नुहोस्।" : "Select products on the left to preview labels."}</p>
                  </div>
                ) : (
                  <div className="space-y-3 w-full max-w-[280px]">
                    {itemsToPrint.slice(0, 3).map(({ product }) => (
                      <SingleLabelPreview key={product.id} product={product} preset={preset} />
                    ))}
                    {itemsToPrint.length > 3 && (
                      <p className="text-center text-xs text-ink-muted font-medium">
                        + {itemsToPrint.length - 3} {lang === "ne" ? "अन्य सामानहरू..." : "more products selected..."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="sm:justify-between border-t border-border pt-3">
            <span className="text-xs font-medium text-ink-muted">
              {totalStickersCount} {lang === "ne" ? "स्टिकर प्रिन्ट हुनेछ" : totalStickersCount === 1 ? "label ready to print" : "labels ready to print"}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={onClose}>
                {lang === "ne" ? "रद्द" : "Cancel"}
              </Button>
              <Button
                disabled={totalStickersCount === 0}
                onClick={() => setPrinting(true)}
                className="gap-1.5"
              >
                <Printer className="h-4 w-4" />
                <span>{lang === "ne" ? "स्टिकर प्रिन्ट गर्नुहोस्" : "Print Labels"}</span>
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── PORTALLED PRINT SHEET FOR PHYSICAL PRINTER ── */}
      {printing &&
        createPortal(
          <div id="print-sheet" className="font-sans text-paper-ink">
            <style dangerouslySetInnerHTML={{ __html: PRINT_LABEL_STYLES }} />
            <div className={cn("labels-container", `preset-${preset}`)}>
              {itemsToPrint.map(({ product, count }) =>
                Array.from({ length: count }).map((_, i) => (
                  <div key={`${product.id}-${i}`} className="label-card">
                    <div className="label-header">
                      <span className="shop-name">{shop.name}</span>
                      <span className="location">{shop.address}</span>
                    </div>
                    <div className="product-title">{product.name}</div>
                    <div className="barcode-box">
                      <div
                        dangerouslySetInnerHTML={{
                          __html: generateBarcodeSvg(product.barcode!, {
                            height: preset === "38x25" ? 22 : 28,
                            barWidth: 1.2,
                            showText: true,
                          }),
                        }}
                      />
                    </div>
                    <div className="label-footer">
                      <span className="unit-info">Per {sellingPrice(product)?.unit}</span>
                      <span className="price-tag">{formatNPR(sellingPrice(product)?.price ?? 0)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function SingleLabelPreview({
  product,
  preset,
}: {
  product: ProductCardData;
  preset: LabelPreset;
}) {
  const shop = useShopProfile();
  const code = product.barcode!;

  return (
    <div className="border border-border shadow-xs rounded-xl p-2.5 bg-paper text-paper-ink font-sans select-none">
      <div className="flex justify-between items-center text-[10px] text-ink-muted border-b border-border/40 pb-1">
        <span className="font-bold text-ink uppercase tracking-wider">{shop.name}</span>
        <span>{shop.address}</span>
      </div>
      <div className="my-1.5">
        <p className="font-bold text-xs text-ink line-clamp-1">{product.name}</p>
        <div
          className="my-1 flex justify-center overflow-hidden"
          dangerouslySetInnerHTML={{
            __html: generateBarcodeSvg(code, {
              height: preset === "38x25" ? 22 : 28,
              barWidth: 1.1,
              showText: true,
            }),
          }}
        />
      </div>
      <div className="flex justify-between items-baseline border-t border-border/40 pt-1">
        <span className="text-[10px] text-ink-muted">Per {sellingPrice(product)?.unit}</span>
        <span className="text-sm font-extrabold text-brand-ink font-mono">
          {formatNPR(sellingPrice(product)?.price ?? 0)}
        </span>
      </div>
    </div>
  );
}

const PRINT_LABEL_STYLES = `
  @media print {
    body.print-sheet {
      margin: 0 !important;
      padding: 0 !important;
      background: var(--paper) !important;
    }

    .labels-container.preset-50x25 {
      display: flex;
      flex-direction: column;
      align-items: center;
      margin: 0;
      padding: 0;
    }

    .preset-50x25 .label-card {
      width: 50mm;
      height: 25mm;
      padding: 1.5mm 2mm;
      box-sizing: border-box;
      page-break-after: always;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    }

    .preset-38x25 .label-card {
      width: 38mm;
      height: 25mm;
      padding: 1mm 1.5mm;
      box-sizing: border-box;
      page-break-after: always;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    }

    .preset-a4 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 3mm;
      padding: 5mm;
    }

    .preset-a4 .label-card {
      border: 1px dashed color-mix(in srgb, var(--paper-ink) 20%, var(--paper));
      padding: 2mm;
      height: 28mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      box-sizing: border-box;
    }

    .label-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 7pt;
      font-weight: bold;
      border-bottom: 0.5pt solid color-mix(in srgb, var(--paper-ink) 80%, var(--paper));
      padding-bottom: 0.5mm;
    }

    .product-title {
      font-size: 8.5pt;
      font-weight: bold;
      line-height: 1.1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 0.5mm;
    }

    .barcode-box {
      display: flex;
      justify-content: center;
      margin: 0.5mm 0;
    }

    .barcode-box svg {
      max-width: 100%;
      height: auto;
    }

    .label-footer {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-top: 0.5pt solid color-mix(in srgb, var(--paper-ink) 80%, var(--paper));
      padding-top: 0.5mm;
    }

    .unit-info {
      font-size: 6.5pt;
      color: color-mix(in srgb, var(--paper-ink) 73%, var(--paper));
    }

    .price-tag {
      font-size: 10.5pt;
      font-weight: 900;
      font-family: monospace;
    }
  }
`;
