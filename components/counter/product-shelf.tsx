"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  Camera,
  Check,
  Flame,
  Mic,
  MicOff,
  Ellipsis,
  Plus,
  ReceiptText,
  RotateCcw,
  ScanBarcode,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Chip, Segmented, SegmentedItem } from "@/components/ui/chip";
import { Badge } from "@/components/ui/badge";
import type { PriceMode, ProductCardData } from "@/lib/types";
import { formatNPR, formatQuantity } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { getCategoryTheme } from "@/lib/category-colors";
import { playScanBeep } from "@/lib/scan-sound";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

export function ProductShelf({
  disabled,
  products,
  quickIds,
  mode,
  onModeChange,
  onAddToCart,
  onOpenScanner,
  scannerOpen,
  onOpenReturn,
  onOpenQuickAdd,
  onOpenRecentBills,
  scanFlash,
  className,
}: {
  disabled?: boolean;
  products: ProductCardData[];
  quickIds: string[];
  mode: PriceMode;
  onModeChange: (m: PriceMode) => void;
  onAddToCart: (p: ProductCardData) => void;
  onOpenScanner: () => void;
  scannerOpen?: boolean;
  onOpenReturn?: () => void;
  onOpenQuickAdd?: (name?: string) => void;
  onOpenRecentBills?: () => void;
  scanFlash: boolean;
  className?: string;
}) {
  const { lang } = useLanguage();
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [displayLimit, setDisplayLimit] = useState(80);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  function toggleVoiceSearch() {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    if (typeof window === "undefined") return;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error(
        lang === "ne"
          ? "यो ब्राउजरमा आवाज पहिचान उपलब्ध छैन (Chrome प्रयोग गर्नुहोस्)।"
          : "Voice recognition is not supported in this browser (Use Chrome)."
      );
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.lang = lang === "ne" ? "ne-NP" : "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => setListening(true);
      recognition.onend = () => setListening(false);
      recognition.onerror = () => setListening(false);

      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setQuery(transcript);
          const match = products.find(
            (p) =>
              p.name.toLowerCase().includes(transcript.toLowerCase()) &&
              p.stockQuantity > 0
          );
          if (match) {
            playScanBeep();
            toast.success(
              lang === "ne"
                ? `"${transcript}" भेटियो र छानियो`
                : `Matched "${transcript}"`
            );
          }
        }
      };

      recognition.start();
    } catch {
      setListening(false);
    }
  }

  // Reset display limit when query/category/mode changes
  useEffect(() => {
    setDisplayLimit(80);
  }, [query, selectedCategory, mode]);

  // Derive all unique categories present in the products catalog
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort();
  }, [products]);

  const quickProducts = useMemo(() => {
    const eligible = products.filter((product) => product.stockQuantity > 0 &&
      (product.sellAs === "BOTH" || product.sellAs === (mode === "retail" ? "RETAIL" : "WHOLESALE")));
    const byId = new Map(eligible.map((product) => [product.id, product]));
    const ranked = quickIds.map((id) => byId.get(id)).filter((product): product is ProductCardData => Boolean(product));
    return (ranked.length > 0 ? ranked : eligible).slice(0, 8);
  }, [products, quickIds, mode]);

  // Filtered products list
  const filteredProducts = useMemo(() => {
    let list = products;

    // Filter by mode
    if (mode === "retail") {
      list = list.filter((p) => p.sellAs === "RETAIL" || p.sellAs === "BOTH");
    } else {
      list = list.filter((p) => p.sellAs === "WHOLESALE" || p.sellAs === "BOTH");
    }

    // Filter by category
    if (selectedCategory !== "all") {
      list = list.filter((p) => p.category === selectedCategory);
    }

    // Filter by search query (name, barcode, category)
    if (query.trim()) {
      const q = query.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category?.toLowerCase().includes(q) ||
          p.barcode?.toLowerCase().includes(q)
      );
    }

    return list;
  }, [products, mode, selectedCategory, query]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, displayLimit),
    [filteredProducts, displayLimit]
  );

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.repeat) {
      e.preventDefault();
      const trimmed = query.trim();
      if (!trimmed) return;

      // 1. Check exact barcode match first
      const barcodeMatch = products.find(
        (p) => p.barcode?.trim().toLowerCase() === trimmed.toLowerCase() &&
          (p.sellAs === "BOTH" || p.sellAs === (mode === "retail" ? "RETAIL" : "WHOLESALE"))
      );
      if (barcodeMatch) {
        if (barcodeMatch.stockQuantity <= 0) {
          toast.warning(
            lang === "ne"
              ? `${barcodeMatch.name} स्टकमा छैन (० ${barcodeMatch.baseUnit})। पहिले स्टक थप्नुहोस्।`
              : `${barcodeMatch.name} is out of stock (0 ${barcodeMatch.baseUnit}). Please receive stock in Inventory.`
          );
          return;
        }
        playScanBeep();
        onAddToCart(barcodeMatch);
        setQuery("");
        return;
      }

      // 2. Check exact name match
      const exactNameMatch = filteredProducts.find(
        (p) => p.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (exactNameMatch) {
        if (exactNameMatch.stockQuantity <= 0) {
          toast.warning(
            lang === "ne"
              ? `${exactNameMatch.name} स्टकमा छैन (० ${exactNameMatch.baseUnit})। पहिले स्टक थप्नुहोस्।`
              : `${exactNameMatch.name} is out of stock (0 ${exactNameMatch.baseUnit}). Please receive stock in Inventory.`
          );
          return;
        }
        playScanBeep();
        onAddToCart(exactNameMatch);
        setQuery("");
        return;
      }

      // 3. If there is exactly 1 visible product matching the search
      if (filteredProducts.length === 1) {
        const singleMatch = filteredProducts[0];
        if (singleMatch.stockQuantity <= 0) {
          toast.warning(
            lang === "ne"
              ? `${singleMatch.name} स्टकमा छैन (० ${singleMatch.baseUnit})।`
              : `${singleMatch.name} is out of stock (0 ${singleMatch.baseUnit}).`
          );
          return;
        }
        playScanBeep();
        onAddToCart(singleMatch);
        setQuery("");
        return;
      }
    }
  }

  return (
    <div inert={disabled} className={cn("flex flex-col md:h-full md:min-h-0 md:overflow-hidden gap-2.5", className)}>
      {/* ── SEARCH & CONTROL HEADER (Pinned) ── */}
      <div className="shrink-0 flex flex-col gap-2 rounded-2xl border border-border bg-surface p-2.5 sm:p-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Search Box with Scan Flash Cue & Voice Search */}
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted pointer-events-none" />
            <input
              id="pos-search-input"
              aria-label={lang === "ne" ? "सामान खोज्नुहोस्" : "Search products by name or barcode"}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={
                listening
                  ? lang === "ne"
                    ? "आवाज सुन्दैछ... बोल्नुहोस्"
                    : "Listening... speak now"
                  : lang === "ne"
                    ? "सामानको नाम वा बारकोड स्क्यान गर्नुहोस्..."
                    : "Scan barcode or search product ( / )..."
              }
              className={cn(
                "h-9.5 w-full rounded-full border bg-surface-muted/50 pl-10 pr-16 text-xs font-semibold text-ink placeholder:text-ink-muted/60 transition-all outline-none focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/20",
                listening
                  ? "border-status-danger-text ring-4 ring-status-danger-text/20 bg-status-danger-bg/40 animate-pulse"
                  : scanFlash
                    ? "border-accent ring-4 ring-accent/30 bg-accent/10"
                    : "border-border hover:border-brand/40"
              )}
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="text-ink-muted hover:text-ink cursor-pointer p-0.5"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={toggleVoiceSearch}
                className={cn(
                  "flex h-6.5 w-6.5 items-center justify-center rounded-full transition-all cursor-pointer",
                  listening
                    ? "bg-status-danger-text text-white animate-pulse"
                    : "text-ink-muted hover:text-brand hover:bg-surface"
                )}
                title={
                  listening
                    ? "Listening (Tap to stop)"
                    : lang === "ne"
                      ? "आवाजद्वारा खोज्नुहोस् (Voice Search)"
                      : "Voice Search"
                }
                aria-label="Voice Search"
              >
                {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Quick Action Tools Group */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Camera Scanner Trigger */}
            <button
              type="button"
              onClick={onOpenScanner}
              className={cn(
                "flex h-9.5 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold shadow-2xs transition-all active:scale-95 cursor-pointer",
                scannerOpen
                  ? "border-brand bg-brand/10 text-brand font-bold"
                  : "border-border bg-surface text-ink hover:border-brand/40 hover:bg-surface-muted"
              )}
              aria-label={lang === "ne" ? "बारकोड स्क्यान गर्नुहोस्" : "Scan barcode"}
              aria-pressed={scannerOpen ?? false}
              title={
                scannerOpen
                  ? (lang === "ne" ? "क्यामेरा बन्द गर्नुहोस् (Esc)" : "Close Camera Scanner (Esc)")
                  : (lang === "ne" ? "क्यामेरा खोल्नुहोस्" : "Open Camera Scanner")
              }
            >
              <Camera className="h-4 w-4 text-brand" />
              <span className="hidden sm:inline">{lang === "ne" ? "क्यामेरा" : "Camera"}</span>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger className="flex h-9.5 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring">
                <Ellipsis className="h-4 w-4" aria-hidden="true" />
                {lang === "ne" ? "बिक्रीका काम" : "Sales tools"}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {onOpenRecentBills && (
                  <DropdownMenuItem onClick={onOpenRecentBills} className="px-2 py-2">
                    <ReceiptText /> {lang === "ne" ? "हालैका बिल र पुनः प्रिन्ट" : "Find or reprint a bill"}
                  </DropdownMenuItem>
                )}
                {onOpenReturn && (
                  <DropdownMenuItem onClick={onOpenReturn} className="px-2 py-2">
                    <RotateCcw /> {lang === "ne" ? "सामान फिर्ता" : "Return an item"}
                  </DropdownMenuItem>
                )}
                {onOpenQuickAdd && (
                  <DropdownMenuItem onClick={() => onOpenQuickAdd(query)} className="px-2 py-2">
                    <Plus /> {lang === "ne" ? "नयाँ सामान थप्नुहोस्" : "Add a new product"}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Mode Switch: Retail ⇄ Wholesale */}
            <Segmented aria-label="Pricing Mode">
              <SegmentedItem
                checked={mode === "retail"}
                onClick={() => onModeChange("retail")}
              >
                {lang === "ne" ? "खुद्रा" : "Retail"}
              </SegmentedItem>
              <SegmentedItem
                checked={mode === "wholesale"}
                onClick={() => onModeChange("wholesale")}
              >
                {lang === "ne" ? "थोक" : "Wholesale"}
              </SegmentedItem>
            </Segmented>
          </div>
        </div>

        {/* Category Filter Chips Horizontal Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
          <Chip
            size="sm"
            pressed={selectedCategory === "all"}
            onClick={() => setSelectedCategory("all")}
          >
            {lang === "ne" ? "सबै" : "All"} ({products.length})
          </Chip>
          {categories.map((cat) => {
            const theme = getCategoryTheme(cat);
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all duration-150 active:scale-98 cursor-pointer",
                  active
                    ? "bg-brand text-brand-foreground border-brand shadow-2xs font-bold"
                    : `${theme.bg} ${theme.border} text-ink hover:opacity-90`
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", active ? "bg-accent" : theme.dot)} />
                <span>{cat}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── INDEPENDENT SCROLLABLE ITEM GRID CONTAINER ── */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 space-y-3 scrollbar-thin [scrollbar-gutter:stable]">
        {/* ── TOP-SELLERS / QUICK-ITEMS ROW (Pinned when active) ── */}
        {quickProducts.length > 0 && !query && selectedCategory === "all" && (
          <div className="shrink-0 rounded-2xl border border-border/80 bg-surface-muted/30 p-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-ink-muted px-1 mb-1.5">
              <Flame className="h-3.5 w-3.5 text-amber-500" />
              <span>{lang === "ne" ? "हालै र धेरै बिक्री भएका सामान" : "Recent & frequent"}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {quickProducts.map((p) => {
                const theme = getCategoryTheme(p.category);
                const price = mode === "wholesale" ? p.wholesalePrice : p.retailPrice;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onAddToCart(p)}
                    className={cn(
                      "group flex min-h-12 min-w-0 flex-wrap items-center justify-between gap-x-2 rounded-xl border px-2.5 py-1.5 text-left text-xs hover:shadow-xs focus-visible:ring-2 focus-visible:ring-ring",
                      theme.bg,
                      theme.border
                    )}
                  >
                    <span className="font-semibold text-ink [overflow-wrap:anywhere]">{p.name}</span>
                    <Amount value={price} size="sm" color="brand" weight="bold" />
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-brand/10 text-brand group-hover:bg-brand group-hover:text-brand-foreground transition-colors">
                      <Plus className="h-3 w-3" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── PRODUCT TILES GRID ── */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {visibleProducts.map((product) => {
            const theme = getCategoryTheme(product.category);
            const price = mode === "wholesale" ? product.wholesalePrice : product.retailPrice;
            const isLowStock = product.stockQuantity <= product.lowStockAt;
            const isOut = product.stockQuantity <= 0;

            return (
              <div
                key={product.id}
                onClick={() => {
                  if (isOut) {
                    toast.warning(
                      lang === "ne"
                        ? `${product.name} स्टकमा छैन (० ${product.baseUnit})। पहिले स्टक थप्नुहोस्।`
                        : `${product.name} is out of stock (0 ${product.baseUnit}). Please receive stock in Inventory before selling.`
                    );
                    return;
                  }
                  onAddToCart(product);
                }}
                className={cn(
                  "group relative flex flex-col justify-between rounded-2xl border p-2.5 sm:p-3 transition-all duration-150 select-none cursor-pointer",
                  theme.bg,
                  theme.border,
                  isOut
                    ? "opacity-60 hover:border-danger/40"
                    : "hover:scale-[1.02] hover:shadow-xs hover:border-brand/40 active:scale-[0.98]"
                )}
              >
                {/* Top row: Category tag & stock status */}
                <div className="flex items-start justify-between gap-2">
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", theme.badgeBg)}>
                    {product.category || "General"}
                  </span>

                  {isOut ? (
                    <span className="rounded-full bg-status-danger-bg text-status-danger-text px-1.5 py-0.5 text-xs font-bold">
                      {lang === "ne" ? "सकियो" : "Out"}
                    </span>
                  ) : isLowStock ? (
                    <span className="rounded-full bg-status-warning-bg text-status-warning-text px-1.5 py-0.5 text-xs font-bold">
                      {lang === "ne" ? "कम" : "Low"}
                    </span>
                  ) : null}
                </div>

                {/* Middle: Product Name & Packs (with thumbnail if present) */}
                <div className="my-2 flex items-start gap-2.5 min-h-[44px]">
                  {product.imageUrl ? (
                    <img
                      loading="lazy"
                      decoding="async"
                      src={product.imageUrl}
                      alt={product.name}
                      className="h-10 w-10 shrink-0 rounded-xl object-cover border border-border/80 bg-surface shadow-2xs"
                    />
                  ) : null}
                  <div className="flex-1 min-w-0">
                    <h4 className="font-heading text-sm font-bold text-ink line-clamp-2 leading-snug">
                      {product.name}
                    </h4>
                    {product.units.length > 0 && (
                      <p className="mt-0.5 text-xs text-ink-muted line-clamp-1">
                        {product.units.map((u) => `${u.name}×${u.factor}`).join(", ")}
                      </p>
                    )}
                  </div>
                </div>

                {/* Bottom: Price & Quick Add Button */}
                <div className="flex items-end justify-between border-t border-border/40 pt-2">
                  <div>
                    <Amount value={price} size="lg" color="brand" weight="bold" />
                    <div className="mt-0.5 text-xs font-medium text-ink-muted">
                      {formatQuantity(product.stockQuantity)} {product.baseUnit}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isOut) {
                        toast.warning(
                          lang === "ne"
                            ? `${product.name} स्टकमा छैन (० ${product.baseUnit})।`
                            : `${product.name} is out of stock (0 ${product.baseUnit}).`
                        );
                        return;
                      }
                      onAddToCart(product);
                    }}
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-full shadow-2xs transition-transform cursor-pointer",
                      isOut
                        ? "bg-surface-muted text-ink-muted opacity-60"
                        : "bg-brand text-brand-foreground group-hover:scale-110 active:scale-95"
                    )}
                    title={isOut ? "Out of stock" : `Add 1 ${product.baseUnit} to bill`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Show more button if list is paginated */}
        {filteredProducts.length > displayLimit && (
          <div className="flex justify-center pt-2 pb-2">
            <Button
              variant="outline"
              onClick={() => setDisplayLimit((prev) => prev + 80)}
              className="rounded-full border-border bg-surface text-ink hover:bg-surface-muted px-6 text-xs font-bold shadow-2xs cursor-pointer"
            >
              {lang === "ne"
                ? `थप सामान देखाउनुहोस् (${filteredProducts.length - displayLimit} बाँकी)`
                : `Load more items (${filteredProducts.length - displayLimit} remaining)`}
            </Button>
          </div>
        )}

        {filteredProducts.length === 0 && (
          <div className="rounded-[22px] border border-dashed border-border bg-surface p-8 text-center my-4">
            <p className="text-base font-bold text-ink">
              {lang === "ne" ? "कुनै सामान भेटिएन" : "No products found"}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {lang === "ne"
                ? "यो सामान क्याटलगमा भेटिएन। सिधै यहाँबाट दर्ता गरी बिलमा थप्न सक्नुहुन्छ:"
                : "This item is not in your catalog yet. You can add it directly to store & bill:"}
            </p>
            {onOpenQuickAdd && (
              <div className="mt-4 flex justify-center">
                <Button
                  onClick={() => onOpenQuickAdd(query)}
                  className="rounded-full bg-brand text-brand-foreground shadow-xs hover:bg-brand/90 px-5 text-xs font-bold"
                >
                  <Plus className="h-4 w-4 mr-1" />
                  <span>
                    {lang === "ne"
                      ? query
                        ? `"${query}" क्याटलग र बिलमा थप्नुहोस्`
                        : "नयाँ सामान थप्नुहोस्"
                      : query
                        ? `Add "${query}" to Store & Bill`
                        : "Add New Product"}
                  </span>
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
