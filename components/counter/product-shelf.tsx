"use client";

import { canAddSellingUnit, catalogSellingRate, preferredSellingUnit, sellingUnits } from "@/lib/selling-units";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes,
  Camera,
  Flame,
  Mic,
  MicOff,
  Ellipsis,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Chip, Segmented, SegmentedItem } from "@/components/ui/chip";
import type { PriceMode, ProductCardData } from "@/lib/types";
import { formatNPR, formatQuantity } from "@/lib/format";
import { InfoTip } from "@/components/ui/info-tip";
import { Amount } from "@/components/ui/amount";
import { getCategoryTheme } from "@/lib/category-colors";
import { playScanBeep } from "@/lib/scan-sound";
import { pillControl } from "@/lib/pill-styles";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/language";

type VoiceResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type VoiceRecognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onresult: ((event: VoiceResult) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type VoiceWindow = Window & {
  SpeechRecognition?: new () => VoiceRecognition;
  webkitSpeechRecognition?: new () => VoiceRecognition;
};

export function ProductShelf({
  disabled,
  products,
  quickIds,
  mode,
  onModeChange,
  onAddToCart,
  availableStock,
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
  onAddToCart: (product: ProductCardData, unit?: string) => boolean;
  availableStock: ReadonlyMap<string, number>;
  onOpenScanner: () => void;
  scannerOpen?: boolean;
  onOpenReturn?: () => void;
  onOpenQuickAdd?: (name?: string) => void;
  onOpenRecentBills?: () => void;
  scanFlash: boolean;
  className?: string;
}) {
  const { lang, t } = useLanguage();
  const [packProductId, setPackProductId] = useState<string | null>(null);
  const packProduct = products.find((product) => product.id === packProductId);
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [displayLimit, setDisplayLimit] = useState(80);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<VoiceRecognition | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onend = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.abort();
    }
  }, []);

  function clearSearch() {
    setQuery("");
    searchRef.current?.focus();
  }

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
    const voiceWindow = window as VoiceWindow;
    const SpeechRecognition = voiceWindow.SpeechRecognition ?? voiceWindow.webkitSpeechRecognition;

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

      recognition.onresult = (event: VoiceResult) => {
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

  // Normalize once per catalog update, rather than for every keystroke.
  const searchIndex = useMemo(() => products.map((product) => ({
    product,
    text: `${product.name}\n${product.category ?? ""}\n${product.barcode ?? ""}`.toLowerCase(),
  })), [products]);
  const term = query.trim().toLowerCase();
  const catalogMatches = useMemo(() => term
    ? searchIndex.filter((entry) => entry.text.includes(term)).map((entry) => entry.product)
    : products, [products, searchIndex, term]);
  const modeMatches = useMemo(() => catalogMatches.filter((product) =>
    product.sellAs === "BOTH" || product.sellAs === (mode === "retail" ? "RETAIL" : "WHOLESALE"),
  ), [catalogMatches, mode]);
  const filteredProducts = useMemo(() => selectedCategory === "all" ? modeMatches :
    modeMatches.filter((product) => product.category === selectedCategory), [modeMatches, selectedCategory]);
  const otherMode = mode === "retail" ? "wholesale" : "retail";

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, displayLimit),
    [filteredProducts, displayLimit]
  );

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.repeat) {
      e.preventDefault();
      if (!term) return;
      const barcodeMatch = catalogMatches.find((product) => product.barcode?.trim().toLowerCase() === term);
      const exactNames = catalogMatches.filter((product) => product.name.trim().toLowerCase() === term);
      const match = barcodeMatch ?? (exactNames.length === 1 ? exactNames[0] :
        exactNames.length === 0 && filteredProducts.length === 1 ? filteredProducts[0] : undefined);
      if (match && !modeMatches.includes(match)) {
        toast.info(otherMode === "wholesale"
          ? t("This item is available in Wholesale.", "यो सामान थोकमा उपलब्ध छ।")
          : t("This item is available in Retail.", "यो सामान खुद्रामा उपलब्ध छ।"));
        return;
      }
      if (exactNames.length > 1 && !barcodeMatch) {
        setSelectedCategory("all");
        toast.info(t("More than one product has that name. Choose the correct item.", "यो नामका धेरै सामान छन्। सही सामान छान्नुहोस्।"));
        return;
      }
      if (match && onAddToCart(match)) setQuery("");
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
              ref={searchRef}
              id="pos-search-input"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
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
                    : "Search or scan barcode"
              }
              className={cn(
                "h-11 w-full rounded-xl border bg-surface-muted/50 pl-10 pr-20 text-base md:text-sm font-medium text-ink placeholder:text-ink-muted transition-all outline-none focus:border-ring focus:bg-surface focus:ring-3 focus:ring-ring/20",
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
                  onClick={clearSearch}
                  className="flex size-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={toggleVoiceSearch}
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full transition-all cursor-pointer",
                  listening
                    ? "bg-status-danger-text text-white animate-pulse"
                    : "text-ink-muted hover:text-brand-ink hover:bg-surface"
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
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {/* Camera Scanner Trigger */}
            <button
              type="button"
              onClick={onOpenScanner}
              className={cn(
                pillControl,
                "flex items-center gap-1.5 transition-colors cursor-pointer",
                scannerOpen
                  ? "border-brand bg-brand/10 text-brand-ink font-bold"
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
              <Camera className="h-4 w-4 text-brand-ink" />
              <span className="hidden sm:inline">{lang === "ne" ? "क्यामेरा" : "Camera"}</span>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger className={cn(pillControl, "flex items-center gap-1.5 border-border bg-surface text-ink hover:bg-surface-muted")}>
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
            <InfoTip label={t("Retail and wholesale prices", "खुद्रा र थोक मूल्य")}>
              <p className="font-semibold">{t("Retail", "खुद्रा")}</p>
              <p>{t("Uses the product’s regular selling price.", "सामानको सामान्य बिक्री मूल्य प्रयोग हुन्छ।")}</p>
              <p className="mt-3 font-semibold">{t("Wholesale", "थोक")}</p>
              <p>{t("Uses wholesale item or full-pack prices. The unit shown beside the price is what one tap adds to the bill.", "थोक एकाइ वा पूरा प्याकको मूल्य प्रयोग हुन्छ। मूल्यसँग देखाइएको एकाइ एकपटक थिच्दा बिलमा थपिन्छ।")}</p>
            </InfoTip>
          </div>
        </div>

        {/* Category Filter Chips Horizontal Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin py-0.5">
          <Chip
            pressed={selectedCategory === "all"}
            onClick={() => setSelectedCategory("all")}
          >
            {lang === "ne" ? "सबै" : "All"} ({products.length})
          </Chip>
          {categories.map((cat) => {
            const theme = getCategoryTheme(cat);
            const active = selectedCategory === cat;
            return (
              <Chip key={cat} pressed={active} onClick={() => setSelectedCategory(cat)}>
                <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", active ? "bg-accent" : theme.dot)} />
                <span>{cat}</span>
              </Chip>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 px-1 text-xs text-ink-muted">
        <p role="status" aria-live="polite" aria-atomic="true">
          {filteredProducts.length} {t("products", "सामान")}
          {selectedCategory !== "all" && ` · ${selectedCategory}`}
        </p>
        {(query || selectedCategory !== "all") ? (
          <button type="button" className="min-h-8 px-2 font-semibold text-brand-ink hover:underline dark:text-accent" onClick={() => { setSelectedCategory("all"); clearSearch(); }}>
            {t("Reset filters", "फिल्टर हटाउनुहोस्")}
          </button>
        ) : <span>{t("Tap a product to add", "बिलमा थप्न सामान थिच्नुहोस्")}</span>}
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
            <div className="flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 xl:grid-cols-4">
              {quickProducts.map((p) => {
                const theme = getCategoryTheme(p.category);
                const unit = preferredSellingUnit(p, mode);
                const price = catalogSellingRate(p, unit, mode);
                const quickUnit = sellingUnits(p, mode).find((entry) => entry.name === unit);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!quickUnit || !canAddSellingUnit(availableStock.get(p.id) ?? p.stockQuantity, quickUnit)}
                    onClick={() => onAddToCart(p)}
                    className={cn(
                      "group grid disabled:opacity-50 disabled:cursor-not-allowed w-40 shrink-0 sm:w-auto min-h-12 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-xl border px-2.5 py-1.5 text-left text-xs hover:shadow-xs focus-visible:ring-2 focus-visible:ring-ring",
                      theme.bg,
                      theme.border
                    )}
                  >
                    <span className="font-semibold text-ink [overflow-wrap:anywhere]">{p.name}{unit !== p.baseUnit ? ` · ${unit}` : ""}</span>
                    <span aria-hidden="true" className="row-span-2 flex h-4 w-4 items-center justify-center rounded-full bg-brand/10 text-brand-ink group-hover:bg-brand group-hover:text-brand-foreground transition-colors">
                      <Plus className="h-3 w-3" />
                    </span>
                    <Amount value={price} size="sm" color="brand" weight="bold" />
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
            const unit = preferredSellingUnit(product, mode);
            const price = catalogSellingRate(product, unit, mode);
            const options = sellingUnits(product, mode);
            const defaultUnit = options.find((entry) => entry.name === unit);
            const available = availableStock.get(product.id) ?? product.stockQuantity;
            const isOut = !defaultUnit || !canAddSellingUnit(available, defaultUnit);
            const isLowStock = available <= product.lowStockAt;

            return (
              <div
                key={product.id}
                className={cn(
                  "group relative flex flex-col justify-between rounded-2xl border p-2.5 sm:p-3 transition-colors duration-150 select-none",
                  "bg-surface border-border",
                  isOut
                    ? "border-dashed"
                    : "hover:shadow-xs hover:border-brand/40 focus-within:border-ring"
                )}
              >
                {/* Top row: Category tag & stock status */}
                <div className="pointer-events-none flex items-start justify-between gap-2">
                  <span className={cn("min-w-0 break-words rounded-full px-2 py-0.5 text-xs font-semibold", theme.badgeBg)}>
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
                <div className="pointer-events-none my-2 flex items-start gap-2.5 min-h-[44px]">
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
                    {options.length > 1 && (
                      <button
                        type="button"
                        className="pointer-events-auto relative z-10 mt-1 inline-flex min-h-8 coarse:min-h-11 items-center gap-1 rounded border border-border px-1.5 text-xs font-medium text-ink hover:bg-surface-muted"
                        aria-label={t(`Choose a selling unit for ${product.name}`, `${product.name} को बिक्री एकाइ छान्नुहोस्`)}
                        onClick={(event) => {
                          event.stopPropagation();
                          setPackProductId(product.id);
                        }}
                      >
                        <Boxes size={13} />
                        {t("Choose unit", "एकाइ छान्नुहोस्")}
                      </button>
                    )}
                  </div>
                </div>

                {/* Bottom: Price & Quick Add Button */}
                <div className="pointer-events-none flex items-end justify-between border-t border-border/40 pt-2">
                  <div>
                    <Amount value={price} size="lg" color="brand" weight="bold" />{unit !== product.baseUnit && <span className="text-xs text-ink-muted"> / {unit}</span>}
                    <div className="mt-0.5 text-xs font-medium text-ink-muted">
                      {formatQuantity(Math.max(0, available))} {product.baseUnit} {t("left", "बाँकी")}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isOut}
                    onClick={() => onAddToCart(product)}
                    title={isOut ? t("Out of stock", "स्टक सकियो") : `Add 1 ${unit} to bill`}
                    aria-label={t(`Add one ${unit} of ${product.name}`, `${product.name} को एक ${unit} थप्नुहोस्`)}
                    className={cn(
                      "pointer-events-auto flex size-8 items-center justify-center rounded-full outline-none transition-colors after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-brand focus-visible:after:ring-offset-2 focus-visible:after:ring-offset-surface disabled:pointer-events-none",
                      isOut ? "bg-surface-muted text-ink-muted" : "bg-brand-soft text-brand-ink group-hover:bg-brand group-hover:text-brand-foreground"
                    )}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {packProduct && (
          <Dialog open onOpenChange={(open) => { if (!open) setPackProductId(null); }}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>{packProduct.name}</DialogTitle>
                <DialogDescription>
                  {t("Choose one unit to add to this bill. Each price is for the whole unit shown.", "बिलमा थप्ने एकाइ छान्नुहोस्। देखाइएको मूल्य सोही पूरा एकाइको हो।")}
                </DialogDescription>
              </DialogHeader>
              <p className="text-xs text-ink-muted">
                {t("Available after this cart", "यो बिलपछि उपलब्ध")}{" "}
                <strong>{formatQuantity(Math.max(0, availableStock.get(packProduct.id) ?? packProduct.stockQuantity))} {packProduct.baseUnit}</strong>
              </p>
              <p className="text-xs font-semibold text-brand-ink">{mode === "wholesale" ? t("Wholesale prices", "थोक मूल्य") : t("Retail prices", "खुद्रा मूल्य")}</p>
              <div className="grid max-h-[50vh] gap-2 overflow-y-auto">
                {sellingUnits(packProduct, mode).map((unit) => {
                  const canAdd = canAddSellingUnit(availableStock.get(packProduct.id) ?? packProduct.stockQuantity, unit);
                  return (
                    <Button
                      key={unit.name}
                      variant="outline"
                      disabled={!canAdd}
                      className="h-auto min-h-14 justify-between gap-3 rounded-xl px-3 py-2 text-left whitespace-normal"
                      onClick={() => { if (onAddToCart(packProduct, unit.name)) setPackProductId(null); }}
                    >
                      <span className="min-w-0 break-words">
                        <span className="block">1 {unit.name}</span>
                        {unit.factor !== 1 && <span className="mt-0.5 block text-xs font-normal text-ink-muted">{formatQuantity(unit.factor)} {packProduct.baseUnit}</span>}
                      </span>
                      <span className="shrink-0 text-right tabular-nums">{canAdd
                        ? formatNPR(catalogSellingRate(packProduct, unit.name, mode))
                        : t("Insufficient stock", "स्टक अपर्याप्त")}</span>
                    </Button>
                  );
                })}
              </div>
            </DialogContent>
          </Dialog>
        )}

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
              {modeMatches.length > 0 ? t("Matches are in another category.", "मिल्ने सामान अर्को वर्गमा छन्।") :
                catalogMatches.length > 0 ? t("Matches are available in the other selling mode.", "मिल्ने सामान अर्को बिक्री मोडमा छन्।") :
                t("Try another search or add a new product.", "अर्को शब्द खोज्नुहोस् वा नयाँ सामान थप्नुहोस्।")}
            </p>
            {catalogMatches.length > 0 ? (
              <Button variant="outline" className="mt-4" onClick={() => {
                setSelectedCategory("all");
                if (modeMatches.length === 0) onModeChange(otherMode);
              }}>
                {modeMatches.length > 0 ? t("Search all categories", "सबै वर्गमा खोज्नुहोस्") : otherMode === "wholesale" ?
                  t("Switch to Wholesale", "थोकमा जानुहोस्") : t("Switch to Retail", "खुद्रामा जानुहोस्")}
              </Button>
            ) : onOpenQuickAdd && (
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
