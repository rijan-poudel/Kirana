"use client";

import Link from "next/link";
import { canAddSellingUnit, catalogSellingRate, preferredSellingUnit, sellingUnits } from "@/lib/selling-units";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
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
import { Chip } from "@/components/ui/chip";
import type { PriceMode, ProductCardData } from "@/lib/types";
import { formatNPR, formatQuantity } from "@/lib/format";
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
    const eligible = products.filter((product) => product.stockQuantity > 0 && sellingUnits(product, mode).length > 0);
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
  const modeMatches = catalogMatches;
  const filteredProducts = useMemo(() => selectedCategory === "all" ? modeMatches :
    modeMatches.filter((product) => product.category === selectedCategory), [modeMatches, selectedCategory]);

  const visibleProducts = useMemo(() => {
    const ready: ProductCardData[] = [];
    const needsSetup: ProductCardData[] = [];
    for (const product of filteredProducts) {
      (sellingUnits(product, mode).length > 0 ? ready : needsSetup).push(product);
    }
    return [...ready, ...needsSetup].slice(0, displayLimit);
  }, [filteredProducts, displayLimit, mode]);

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.repeat) {
      e.preventDefault();
      if (!term) return;
      const barcodeMatch = catalogMatches.find((product) => product.barcode?.trim().toLowerCase() === term);
      const exactNames = catalogMatches.filter((product) => product.name.trim().toLowerCase() === term);
      const match = barcodeMatch ?? (exactNames.length === 1 ? exactNames[0] :
        exactNames.length === 0 && filteredProducts.length === 1 ? filteredProducts[0] : undefined);
      if (exactNames.length > 1 && !barcodeMatch) {
        setSelectedCategory("all");
        toast.info(t("More than one product has that name. Choose the correct item.", "यो नामका धेरै सामान छन्। सही सामान छान्नुहोस्।"));
        return;
      }
      if (match && onAddToCart(match)) setQuery("");
    }
  }

  return (
    <div inert={disabled} className={cn("surface-card flex flex-col md:h-full md:min-h-0 md:overflow-hidden gap-3 p-3 sm:p-4", className)}>
      {/* ── SEARCH & CONTROL HEADER (Pinned) ── */}
      <div className="shrink-0 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Search Box with Scan Flash Cue & Voice Search */}
          <div className="relative min-w-0 basis-full xl:basis-0 flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted pointer-events-none" />
            <input
              ref={searchRef}
              id="pos-search-input"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              aria-label={lang === "ne" ? "सामान खोज्नुहोस्" : "Search products by name or barcode"}
              type="text"
              disabled={disabled}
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
                "h-12 w-full rounded-xl border bg-surface-muted/50 pl-10 pr-24 text-base md:text-sm font-medium text-ink placeholder:text-ink-muted transition-colors outline-none focus:border-ring focus:bg-surface focus:ring-3 focus:ring-ring/20",
                listening
                  ? "border-status-danger-text ring-4 ring-status-danger-text/20 bg-status-danger-bg/40 animate-pulse"
                  : scanFlash
                    ? "border-accent ring-4 ring-accent/30 bg-accent/10"
                    : "border-control-border hover:border-brand"
              )}
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {query && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="flex size-9 coarse:size-11 items-center justify-center rounded-lg text-ink-muted hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-ring"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={toggleVoiceSearch}
                className={cn(
                  "flex size-9 coarse:size-11 items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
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
          <div className="flex w-full xl:w-auto items-center justify-between gap-1.5 shrink-0">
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
              <span>{lang === "ne" ? "क्यामेरा" : "Camera"}</span>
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
          <button type="button" className="min-h-8 px-2 font-semibold text-brand-ink hover:underline " onClick={() => { setSelectedCategory("all"); clearSearch(); }}>
            {t("Reset filters", "फिल्टर हटाउनुहोस्")}
          </button>
        ) : <span>{t("Tap to add one full pack", "बिलमा थप्न सामान थिच्नुहोस्")}</span>}
      </div>
      {/* ── INDEPENDENT SCROLLABLE ITEM GRID CONTAINER ── */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 space-y-3 scrollbar-thin [scrollbar-gutter:stable]">
        {/* ── TOP-SELLERS / QUICK-ITEMS ROW (Pinned when active) ── */}
        {quickProducts.length > 0 && !query && selectedCategory === "all" && (
          <div className="shrink-0 pb-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted px-1 mb-1.5">
              <Flame className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span>{lang === "ne" ? "हालै र धेरै बिक्री भएका सामान" : "Recent & frequent"}</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {quickProducts.map((p) => {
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
                      "group grid disabled:cursor-not-allowed w-40 shrink-0 min-h-12 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-xl bg-surface-muted px-3 py-2 text-left text-xs hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-ring"
                    )}
                  >
                    <span className="font-semibold text-ink [overflow-wrap:anywhere]">{p.name}{unit !== p.baseUnit ? ` · ${unit}` : ""}</span>
                    <span aria-hidden="true" className="row-span-2 flex h-4 w-4 items-center justify-center rounded-full bg-brand/10 text-brand-ink group-hover:bg-brand group-hover:text-brand-foreground transition-colors">
                      <Plus className="h-3 w-3" />
                    </span>
                    {quickUnit && canAddSellingUnit(availableStock.get(p.id) ?? p.stockQuantity, quickUnit) ? <Amount value={price} size="sm" weight="medium" /> : <span>{t("Unavailable", "उपलब्ध छैन")}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── PRODUCT TILES GRID ── */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {visibleProducts.map((product, index) => {
            const unit = preferredSellingUnit(product, mode);
            const price = catalogSellingRate(product, unit, mode);
            const options = sellingUnits(product, mode);
            const defaultUnit = options.find((entry) => entry.name === unit);
            const available = availableStock.get(product.id) ?? product.stockQuantity;
            const isOut = !defaultUnit || !canAddSellingUnit(available, defaultUnit);
            const isLowStock = available <= product.lowStockAt;
            const stockLabel = defaultUnit
              ? `${formatQuantity(defaultUnit.factor === 1 ? available : Math.floor(available / defaultUnit.factor))} ${unit}`
              : `${formatQuantity(available)} ${product.baseUnit}`;

            return (
              <Fragment key={product.id}>
              {!defaultUnit && (index === 0 || sellingUnits(visibleProducts[index - 1], mode).length > 0) && <div className="col-span-full pt-3 pb-1">
                <h3 className="text-sm font-medium text-ink">{t("Needs setup", "सेटअप आवश्यक")}</h3>
                <p className="mt-1 text-xs text-ink-muted">{t("Choose a selling pack in Stock before adding these items to a bill.", "यी सामान बिलमा थप्नुअघि स्टकमा बिक्री प्याक राख्नुहोस्।")}</p>
              </div>}
              <div
                data-product-card={product.id}
                className={cn(
                  "group relative flex min-w-0 flex-col justify-between rounded-xl border p-3 transition-colors duration-150 select-none",
                  !defaultUnit ? "border-dashed border-control-border bg-surface" : isOut ? "border-border bg-surface-muted" : "border-transparent bg-surface-muted hover:border-brand/20 hover:bg-brand-soft"
                )}
              >
                {/* Top row: Category tag & stock status */}
                <div className="pointer-events-none flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate text-xs font-medium text-ink-muted">
                    {product.category || "General"}
                  </span>

                  {isOut ? (
                    defaultUnit && <span className="shrink-0 rounded-md bg-status-danger-bg px-1.5 text-xs font-medium text-status-danger-text">
                      {available <= 0 ? t("Sold out", "सकियो") : t("Low stock", "कम स्टक")}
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
                    <h4 className="font-heading text-sm font-semibold text-ink [overflow-wrap:anywhere] leading-snug">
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
                <div className="pointer-events-none flex flex-wrap items-end justify-between gap-2 pt-1">
                  <div>
                    {defaultUnit ? <p className="text-base font-semibold tabular-nums leading-snug text-ink">{formatNPR(price)}<span className="block text-xs font-normal text-ink-muted">{t(`per ${unit}`, `प्रति ${unit}`)}</span></p> : <Link href={`/inventory?search=${encodeURIComponent(product.name)}`} className="pointer-events-auto relative z-10 inline-flex min-h-11 items-center text-xs font-medium text-brand-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">{t("Set up selling pack", "बिक्री प्याक राख्नुहोस्")}</Link>}
                    <div className="mt-0.5 text-xs font-medium text-ink-muted">
                      {stockLabel} {t("left", "बाँकी")}
                    </div>
                  </div>

                  {defaultUnit && <button
                    type="button"
                    disabled={isOut}
                    onClick={() => onAddToCart(product)}
                    title={isOut ? t("Insufficient stock for this pack", "यो प्याकका लागि स्टक अपर्याप्त") : `Add 1 ${unit} to bill`}
                    aria-label={t(`Add one ${unit} of ${product.name}`, `${product.name} को एक ${unit} थप्नुहोस्`)}
                    className={cn(
                      "pointer-events-auto flex size-11 items-center justify-center rounded-full outline-none transition-colors after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-brand focus-visible:after:ring-offset-2 focus-visible:after:ring-offset-surface disabled:pointer-events-none",
                      isOut ? "bg-surface-muted text-ink-muted" : "bg-brand-soft text-brand-ink group-hover:bg-brand group-hover:text-brand-foreground"
                    )}
                  >
                    <Plus className="size-5" aria-hidden="true" />
                  </button>}
                </div>
              </div>
              </Fragment>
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
              <p className="text-xs font-semibold text-brand-ink">{t("Selling prices · per full pack", "बिक्री मूल्य · प्रति पूरा प्याक")}</p>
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

                t("Try another search or add a new product.", "अर्को शब्द खोज्नुहोस् वा नयाँ सामान थप्नुहोस्।")}
            </p>
            {catalogMatches.length > 0 ? (
              <Button variant="outline" className="mt-4" onClick={() => {
                setSelectedCategory("all");

              }}>
                {t("Search all categories", "सबै वर्गमा खोज्नुहोस्")}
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
