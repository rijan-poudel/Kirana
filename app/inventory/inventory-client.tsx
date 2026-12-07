"use client";

import { HorizontalScroll } from "@/components/horizontal-scroll";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Boxes,
  Camera,
  Clock,
  Layers,
  Package,
  PackageCheck,
  Plus,
  SlidersHorizontal,
  TriangleAlert,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Chip } from "@/components/ui/chip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NativeSelect } from "@/components/ui/native-select";
import { ListSearch } from "@/components/list-search";
import { CollectionSummary } from "@/components/collection-summary";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { SummaryDisclosure } from "@/components/summary-disclosure";
import { StatusPill } from "@/components/status-pill";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { DataTable } from "@/components/data-table";
import { Amount } from "@/components/ui/amount";
import type { ProductCardData, SupplierOption } from "@/lib/types";
import { catalogSellingRate, preferredSellingUnit, sellingUnits, sellingPricePerStockUnit, sellingPrice } from "@/lib/selling-units";
import { formatQuantity, round2 } from "@/lib/format";
import { formatCalendarDate } from "@/lib/calendar-date";
import { InfoTip } from "@/components/ui/info-tip";
import { useLanguage } from "@/components/language";
import { deleteProduct, setProductArchived } from "@/actions/shop-actions";
import { useBooksAction } from "@/components/use-books-action";
import { Tag } from "lucide-react";
import { cn } from "@/lib/utils";

const BulkEntryDialog = dynamic(() => import("@/components/bulk-entry-dialog").then((module) => module.BulkEntryDialog));
const ProductDialog = dynamic(() => import("./product-dialog").then((module) => module.ProductDialog));
const StockAdjustDialog = dynamic(() => import("./stock-adjust-dialog").then((module) => module.StockAdjustDialog));
const BarcodeLabelsDialog = dynamic(() => import("./barcode-labels-dialog").then((module) => module.BarcodeLabelsDialog));
const ScanDialog = dynamic(() => import("@/app/scan-dialog"));

const STOCK_FILTERS = ["all", "ok", "low", "out", "expiring", "restock", "setup", "archived"] as const;
type StockFilter = typeof STOCK_FILTERS[number];
const PAGE_SIZE = 60;

export default function InventoryClient({
  products: allProducts,
  initialSupplier = "",
  suppliers,
  initialFilter = "all",
  initialSearch = "",
  returnTo,
}: {
  products: ProductCardData[];
  initialSupplier?: string;
  suppliers: SupplierOption[];
  initialFilter?: string;
  initialSearch?: string;
  returnTo?: string;
}) {
  const router = useRouter();
  const books = useBooksAction();
  const { lang, t } = useLanguage();
  const products = useMemo(() => allProducts.filter(product => !product.archivedAt), [allProducts]);
  const archivedProducts = useMemo(() => allProducts.filter(product => !!product.archivedAt), [allProducts]);

  const [query, setQuery] = useState(initialSearch || "");
  const [scannedBarcode, setScannedBarcode] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState(initialSupplier);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [stockToolsOpen, setStockToolsOpen] = useState(false);
  const [extraFiltersOpen, setExtraFiltersOpen] = useState(false);
  const [stockFilter, setStockFilter] = useState<StockFilter>(
    STOCK_FILTERS.find((filter) => filter === initialFilter) ?? "all"
  );
  const [displayLimit, setDisplayLimit] = useState(PAGE_SIZE);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setDisplayLimit(PAGE_SIZE); }, [query, scannedBarcode, selectedCategory, stockFilter, selectedSupplier]);

  // Dialog targets
  const [bulkOpen, setBulkOpen] = useState(false);
  const [stockScanOpen, setStockScanOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductCardData | null>(null);
  const [lifecycleAction, setLifecycleAction] = useState<"delete" | "archive" | "restore">("delete");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [productFormTarget, setProductFormTarget] = useState<"new" | ProductCardData | null>(null);
  const [stockAdjustTarget, setStockAdjustTarget] = useState<ProductCardData | null>(null);
  const [labelsDialogOpen, setLabelsDialogOpen] = useState(false);
  const [selectedLabelProductId, setSelectedLabelProductId] = useState<string | null>(null);

  // Categories list
  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of allProducts) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort();
  }, [allProducts]);

  // Expiring items (within 15 days or past)
  const expiringProducts = useMemo(() => {
    const in15Days = Date.now() + 15 * 86400000;
    return products.filter((p) => p.expiryDate && new Date(p.expiryDate).getTime() <= in15Days);
  }, [products]);

  const setupCount = useMemo(() => products.filter((product) => sellingUnits(product).length === 0).length, [products]);

  // Statistics
  const totalProducts = products.length;
  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stockQuantity <= p.lowStockAt && p.stockQuantity > 0).length,
    [products]
  );
  const outOfStockProducts = useMemo(
    () => products.filter((p) => p.stockQuantity <= 0).length,
    [products]
  );
  const totalSellingValuation = useMemo(
    () => round2(products.reduce((sum, p) => sum + Math.max(0, p.stockQuantity) * sellingPricePerStockUnit(p), 0)),
    [products]
  );
  const totalCostValuation = useMemo(
    () => round2(products.reduce((sum, p) => sum + Math.max(0, p.stockQuantity) * p.costPrice, 0)),
    [products]
  );

  const stockSearchText = useMemo(() => new Map(allProducts.map((product) => [
    product.id, [product.name, product.category, product.supplierName, product.barcode].join("\n").toLowerCase(),
  ])), [allProducts]);

  // Filtered products list
  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const in15Days = Date.now() + 15 * 86400000;
    return (stockFilter === "archived" ? archivedProducts : products).filter((p) => {
      if (selectedSupplier && p.supplierId !== selectedSupplier) return false;
      if (scannedBarcode && p.barcode !== scannedBarcode) return false;
      if (selectedCategory !== "all" && p.category !== selectedCategory) return false;
      if (stockFilter === "setup" && sellingUnits(p).length > 0) return false;
      if (stockFilter === "low" && (p.stockQuantity > p.lowStockAt || p.stockQuantity <= 0)) return false;
      if (stockFilter === "out" && p.stockQuantity > 0) return false;
      if (stockFilter === "ok" && p.stockQuantity <= p.lowStockAt) return false;
      if (stockFilter === "restock" && p.stockQuantity > 0 && p.stockQuantity > p.lowStockAt) return false;
      if (stockFilter === "expiring") {
        if (!p.expiryDate) return false;
        if (new Date(p.expiryDate).getTime() > in15Days) return false;
      }

      return !q || stockSearchText.get(p.id)?.includes(q);
    });
  }, [products, archivedProducts, scannedBarcode, selectedCategory, stockFilter, query, selectedSupplier, stockSearchText]);

  const visibleProducts = useMemo(() => filteredProducts.slice(0, displayLimit), [filteredProducts, displayLimit]);
  const hasFilters = Boolean(query || stockFilter !== "all" || selectedCategory !== "all" || selectedSupplier);

  function changeStockSearch(value: string) {
    setQuery(value);
    setScannedBarcode("");
  }

  function clearStockFilters() {
    changeStockSearch("");
    setStockFilter("all");
    setSelectedCategory("all");
    setSelectedSupplier("");
    searchRef.current?.focus({ preventScroll: true });
  }

  async function handleDeleteProduct(p: ProductCardData) {
    if (deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await books.run(() => lifecycleAction === "delete" ? deleteProduct(p.id) : setProductArchived(p.id, lifecycleAction === "archive"), {
        what: lifecycleAction === "restore" ? t("Restoring product", "सामान पुनर्स्थापना") : lifecycleAction === "archive" ? t("Archiving product", "सामान अभिलेखमा राख्दै") : t("Removing product", "सामान हटाउँदै"),
        onDone: () => {
          setDeleteTarget(null);
          toast.success(lifecycleAction === "restore" ? t(`Restored ${p.name}`, `${p.name} पुनर्स्थापना भयो`) : lifecycleAction === "archive" ? t(`Archived ${p.name}`, `${p.name} अभिलेखमा राखियो`) : t(`Deleted ${p.name}`, `${p.name} हटाइयो`));
          router.refresh();
        },
      });
      if (!res.ok) {
        if (res.code === "LOCKED") setDeleteTarget(null);
        else setDeleteError(res.error);
      }
    } catch {
      setDeleteError(t("Couldn’t confirm removal. Refresh Stock and try again.", "सामान हटेको पुष्टि भएन। स्टक फेरि खोल्नुहोस्।"));
    } finally {
      setDeleting(false);
    }
  }

  function stockBalance(p: ProductCardData) {
    const isOut = p.stockQuantity <= 0;
    const isLow = p.stockQuantity <= p.lowStockAt && !isOut;
    return (
      <div className="max-w-36 space-y-1 text-right md:max-w-none md:text-left">
        <div className="flex flex-wrap items-center justify-end gap-1.5 font-mono text-sm font-bold md:justify-start">
          <span className={isOut ? "text-status-danger-text" : isLow ? "text-status-warning-text" : "text-ink"}>
            {formatQuantity(p.stockQuantity)} {p.baseUnit}
          </span>
          {p.archivedAt ? <span className="rounded-sm bg-surface-muted px-2 py-1 text-xs font-medium text-ink-muted">{t("Archived", "अभिलेखित")}</span> : isOut ? (
            <StatusPill status="OUT_OF_STOCK" withDot={false} />
          ) : isLow ? (
            <StatusPill status="LOW_STOCK" withDot={false} />
          ) : null}
        </div>
        <a
          href={`/inventory/history?product=${encodeURIComponent(p.id)}`}
          className="text-xs font-medium text-brand-ink underline-offset-4 hover:underline"
        >
          {lang === "ne" ? "स्टक इतिहास" : "Stock history"}
        </a>
      </div>
    );
  }

  function productDetails(product: ProductCardData) {
    return <InfoTip label={t(`Product details for ${product.name}`, `${product.name} को विवरण`)}>
      <p className="mb-3 font-semibold text-ink">{product.name}</p>
      <dl className="space-y-3">
        <div><dt className="text-xs text-ink-muted">{t("Barcode", "बारकोड")}</dt><dd className="mt-1 break-all font-mono text-sm">{product.barcode || t("Not recorded", "दर्ता गरिएको छैन")}</dd></div>
        <div><dt className="text-xs text-ink-muted">{t("Supplier", "सप्लायर")}</dt><dd className="mt-1 text-sm">{product.supplierName || t("Not linked", "जोडिएको छैन")}</dd></div>
        {product.units.length > 0 && <div><dt className="text-xs text-ink-muted">{t("Packs", "प्याकहरू")}</dt><dd className="mt-1 space-y-1">{product.units.map(unit => <p key={unit.name} className="text-sm">{unit.name} × {formatQuantity(unit.factor)} {product.baseUnit}</p>)}</dd></div>}
      </dl>
    </InfoTip>;
  }

  function stockActions(p: ProductCardData) {
    return (
      <div className="flex shrink-0 items-center gap-1">
        {productDetails(p)}
        <RowActionsMenu
          label={lang === "ne" ? `${p.name} का थप काम` : `More actions for ${p.name}`}
          actions={p.archivedAt ? [
            { label: t("Restore product", "सामान पुनर्स्थापना"), onClick: () => { setLifecycleAction("restore"); setDeleteError(""); setDeleteTarget(p); } },
            { label: t("View movements ledger", "कारोबार इतिहास"), onClick: () => router.push(`/inventory/history?product=${encodeURIComponent(p.id)}`) },
          ] : [
            {
              label: lang === "ne" ? "स्टक प्राप्त गर्नुहोस्" : "Receive stock",
              onClick: () => router.push(`/inventory/move?product=${encodeURIComponent(p.id)}`),
            },
            {
              label: t("Record purchase bill", "खरिद बिल दर्ता"),
              onClick: () => router.push(`/inventory?receive=${encodeURIComponent(p.id)}`),
            },
            {
              label: lang === "ne" ? "सामान सम्पादन" : "Edit Details",
              onClick: () => setProductFormTarget(p),
            },
            {
              label: lang === "ne" ? "स्टक मिलान / नोक्सानी" : "Adjust Stock",
              onClick: () => setStockAdjustTarget(p),
            },
            {
              label: lang === "ne" ? "कारोबार इतिहास हेर्नुहोस्" : "View Movements Ledger",
              onClick: () => window.location.assign(`/inventory/history?product=${encodeURIComponent(p.id)}`),
            },
            {
              label: lang === "ne" ? "बारकोड स्टिकर छाप्नुहोस्" : "Print Barcode Sticker",
              onClick: () => {
                setSelectedLabelProductId(p.id);
                setLabelsDialogOpen(true);
              },
            },
            {
              label: t("Archive product", "सामान अभिलेखमा राख्नुहोस्"),
              onClick: () => { setLifecycleAction("archive"); setDeleteError(""); setDeleteTarget(p); },
            },
            {
              label: lang === "ne" ? "सामान मेटाउनुहोस्" : "Delete Product",
              variant: "destructive",
              onClick: () => { setLifecycleAction("delete"); setDeleteError(""); setDeleteTarget(p); },
            },
          ]}
        />
      </div>
    );
  }

  function applyOverviewFilter(filter: StockFilter) {
    setStockToolsOpen(false);
    clearStockFilters();
    setStockFilter(filter);
  }

  const stockOverview = (
    <CollectionSummary label={t("Stock overview", "स्टकको अवस्था")} items={[
      { label: t("Needs restock", "थप्नुपर्ने स्टक"), value: lowStockProducts + outOfStockProducts, tone: lowStockProducts + outOfStockProducts > 0 ? "warning" : "default", active: stockFilter === "restock", onClick: () => applyOverviewFilter("restock") },
      { label: t("Expiring soon", "म्याद सकिँदै"), value: expiringProducts.length, active: stockFilter === "expiring", onClick: () => applyOverviewFilter("expiring") },
      { label: t("Needs selling pack", "बिक्री प्याक चाहिने"), value: setupCount, active: stockFilter === "setup", onClick: () => applyOverviewFilter("setup") },
    ]} />
  );

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* ── PAGE HEADER & ACTIONS ── */}
      <PageHeader
        title={lang === "ne" ? "स्टक तथा सामान सूची" : "Stock & Inventory"}
        subtitle={
          lang === "ne"
            ? "सामानको मौज्दात, खरिद दाखिला, नोक्सानी मिलान तथा प्याक एकाइहरू।"
            : "Find products, check quantities, and receive stock."
        }
        icon={<Package className="h-6 w-6" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/inventory/move" prefetch={false} className={cn(buttonVariants(), "min-h-11 px-3 text-xs sm:px-4 sm:text-sm")}>
              <PackageCheck size={16} /> {lang === "ne" ? "स्टक प्राप्त गर्नुहोस्" : "Receive stock"}
            </Link>
            <Link href="/inventory/move?kind=out" className={cn(buttonVariants({variant: "outline"}), "min-h-11")}>{t("Stock out", "स्टक निकासा")}</Link>
            <Link href="/bills?record=1" prefetch={false} className={cn(buttonVariants({variant: "outline"}), "min-h-11")}>{t("Record purchase", "खरिद बिल दर्ता")}</Link>
            <Button variant="secondary" className="min-h-11 px-3 text-xs sm:px-4 sm:text-sm" onClick={() => setProductFormTarget("new")}>
              <Plus size={16} /> {t("Add product", "सामान थप्नुहोस्")}
            </Button>

          </div>
        }
      />

      {/* ── CONTEXT RETURN BANNER (when navigated from Reorder or external) ── */}
      {returnTo && (
        <div className="flex items-center justify-between rounded-2xl border border-brand/30 bg-brand/5 px-4 py-2.5 shadow-2xs">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-brand-ink">
              <Boxes className="h-4 w-4" />
            </span>
            <div>
              <p className="font-bold">
                {lang === "ne" ? "पुनः अर्डर सूचीबाट आउनुभएको हो" : "Navigated from Reorder Sheet"}
              </p>
              <p className="text-ink-muted text-xs font-normal">
                {lang === "ne"
                  ? "यहाँ स्टक मिलाएपछि सजिलै अर्डर सूचीमा फर्कन सक्नुहुन्छ।"
                  : "Review or adjust stock, then easily return to finish reordering."}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push(returnTo)}
            className="h-8 gap-1.5 rounded-full border-brand/40 text-xs font-bold text-brand-ink hover:bg-brand hover:text-brand-foreground cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{lang === "ne" ? "← पुनः अर्डरमा फर्कनुहोस्" : "← Back to Reorder"}</span>
          </Button>
        </div>
      )}

      {/* ── SECONDARY PILL SUBNAV (replaces inventory-nav) ── */}

      <SummaryDisclosure floating open={stockToolsOpen} onOpenChange={setStockToolsOpen} closeLabel={t("Close stock summary", "स्टक सारांश बन्द गर्नुहोस्")} label={lang === "ne" ? "स्टक सारांश र उपकरण" : "Stock summary & tools"}>
        <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="min-h-11 px-3 text-xs sm:px-4 sm:text-sm" onClick={() => { setStockToolsOpen(false); setBulkOpen(true); }}><Layers size={16} />{t("Import products", "धेरै सामान दर्ता")}</Button>

        <Button
          variant="outline"
          onClick={() => {
            setStockToolsOpen(false);
            setSelectedLabelProductId(null);
            setLabelsDialogOpen(true);
          }}
        >
          <Tag className="h-4 w-4 text-brand-ink" />
          <span>{lang === "ne" ? "बारकोड स्टिकर" : "Print Labels"}</span>
        </Button>
        </div>
        <div className="sm:hidden">{stockOverview}</div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label={lang === "ne" ? "कुल सामान संख्या" : "Total Products"}
            value={`${totalProducts} Items`}
            subtitle={`${existingCategories.length} Categories`}
            icon={Boxes}
            variant="default"
            onClick={clearStockFilters}
          />
          <StatCard
            label={lang === "ne" ? "कम / सकिएको स्टक" : "Stock Alerts"}
            value={`${lowStockProducts + outOfStockProducts} Items`}
            subtitle={`${outOfStockProducts} Out of stock, ${lowStockProducts} Low`}
            icon={TriangleAlert}
            variant={lowStockProducts + outOfStockProducts > 0 ? "warning" : "success"}
            onClick={() => {
              clearStockFilters();
              setStockFilter("restock");
            }}
          />
          <StatCard
            label={lang === "ne" ? "कुल बिक्री स्टक मूल्य" : "Selling Value"}
            value={<Amount value={totalSellingValuation} size="xl" color="brand" weight="bold" />}
            subtitle={lang === "ne" ? "हालको बिक्री मूल्यमा" : "At current selling prices"}
            icon={Wallet}
            variant="brand"
          />
          <StatCard
            label={lang === "ne" ? "कुल खरिद लागत मूल्य" : "Cost Valuation"}
            value={<Amount value={totalCostValuation} size="xl" color="default" weight="bold" />}
            subtitle={lang === "ne" ? "लागत मूल्य अनुसार" : "Invested inventory capital"}
            icon={PackageCheck}
            variant="info"
          />
        </div>
      </SummaryDisclosure>
            {bulkOpen && <BulkEntryDialog kind="products" categories={existingCategories} units={products.map((product) => product.baseUnit)} packs={products.flatMap((product) => product.units.map((unit) => unit.name))} controlled={{ open: bulkOpen, setOpen: setBulkOpen }} />}

      <div className="hidden sm:block">{stockOverview}</div>

      {/* ── SEARCH & FILTER CONTROLS ── */}
      <div className="surface-card flex flex-col gap-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Box */}
          <div className="flex w-full min-w-0 items-center gap-2 lg:w-auto lg:flex-1">
            <ListSearch
              inputRef={searchRef} type="search" value={query} onValueChange={changeStockSearch}
              label={t("Search stock", "सामान खोज्नुहोस्")}
              placeholder={t("Search product, barcode or supplier", "सामान, बारकोड वा सप्लायर खोज्नुहोस्")}
              clearLabel={t("Clear stock search", "खोज हटाउनुहोस्")} className="flex-1"
            />
            <Button variant="outline" size="icon" aria-label={lang === "ne" ? "बारकोडबाट सामान खोज्नुहोस्" : "Find stock by barcode"}
              title={lang === "ne" ? "बारकोडबाट सामान खोज्नुहोस्" : "Find stock by barcode"} onClick={() => setStockScanOpen(true)}>
              <Camera size={16} />
            </Button>
          </div>

          {/* Stock Level Chips */}
          <div className="flex min-w-0 w-full items-center gap-2 lg:w-auto">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto p-0.5 sm:flex-wrap sm:overflow-visible">
            <Chip pressed={stockFilter === "all"} onClick={() => setStockFilter("all")}>
              {lang === "ne" ? "सबै" : "All"} ({products.length})
            </Chip>
            <Chip pressed={stockFilter === "archived"} onClick={() => setStockFilter("archived")}>
              {t("Archived", "अभिलेखित")} ({archivedProducts.length})
            </Chip>
            {stockFilter === "restock" && <Chip pressed tone="danger" onClick={() => setStockFilter("all")}>
              {lang === "ne" ? "थप्नुपर्ने स्टक" : "Needs restock"} ({lowStockProducts + outOfStockProducts})
            </Chip>}
            {stockFilter === "setup" && <Chip pressed onClick={() => setStockFilter("all")}>
              {t("Needs selling pack", "बिक्री प्याक चाहिने")} ({setupCount})
            </Chip>}
            <Chip pressed={stockFilter === "ok"} onClick={() => setStockFilter("ok")}>
              {lang === "ne" ? "स्टकमा छ" : "In Stock"}
            </Chip>
            <Chip
              tone={lowStockProducts > 0 ? "danger" : undefined}
              pressed={stockFilter === "low"}
              onClick={() => setStockFilter("low")}
            >
              {lang === "ne" ? "कम स्टक" : "Low Stock"} ({lowStockProducts})
            </Chip>
            <Chip
              tone={outOfStockProducts > 0 ? "danger" : undefined}
              pressed={stockFilter === "out"}
              onClick={() => setStockFilter("out")}
            >
              {lang === "ne" ? "सकियो" : "Out of Stock"} ({outOfStockProducts})
            </Chip>
            {(expiringProducts.length > 0 || stockFilter === "expiring") && (
              <Chip
                tone="danger"
                pressed={stockFilter === "expiring"}
                onClick={() => setStockFilter("expiring")}
              >
                <Clock className="h-3 w-3 mr-1" />
                {lang === "ne" ? "म्याद सकिँदै" : "Expiring Soon"} ({expiringProducts.length})
              </Chip>
            )}
            </div>
        <Popover open={extraFiltersOpen} onOpenChange={setExtraFiltersOpen}>
        <PopoverTrigger aria-label={t("Category & supplier", "वर्ग र सप्लायर")} className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-ink-muted hover:bg-brand-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-ring">
          <SlidersHorizontal aria-hidden="true" className="size-3.5" />
          <span>{t("Filters", "फिल्टर")}</span>
          {(selectedCategory !== "all" || selectedSupplier) && <span className="rounded-full bg-brand-soft px-1.5 text-xs font-semibold text-brand-ink">{Number(selectedCategory !== "all") + Number(Boolean(selectedSupplier))}</span>}
        </PopoverTrigger>
          <PopoverContent align="end" aria-label={t("Stock filters", "स्टक फिल्टर")} className="w-[34rem]">
            <div className="flex items-center justify-between gap-3 border-b border-border pb-2">
              <h2 className="font-semibold">{t("Category & supplier", "वर्ग र सप्लायर")}</h2>
              <Button type="button" variant="ghost" size="icon" aria-label={t("Close stock filters", "स्टक फिल्टर बन्द गर्नुहोस्")} onClick={() => setExtraFiltersOpen(false)}><X /></Button>
            </div>
        <div id="stock-extra-filters" className="space-y-3">
        {/* Categories Strip */}
        <HorizontalScroll>
          <Chip pressed={selectedCategory === "all"} onClick={() => setSelectedCategory("all")}>
            {lang === "ne" ? "सबै वर्ग" : "All Categories"}
          </Chip>
          {existingCategories.map((cat) => {
            return (
              <Chip key={cat} pressed={selectedCategory === cat} onClick={() => setSelectedCategory(cat)}>
                <span>{cat}</span>
              </Chip>
            );
          })}
        </HorizontalScroll>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-2">
        <label htmlFor="stock-supplier" className="text-sm font-medium">{t("Supplier", "सप्लायर")}</label>
        <NativeSelect id="stock-supplier" value={selectedSupplier} onChange={(event) => setSelectedSupplier(event.target.value)} className="min-h-11 min-w-32 max-w-full flex-1 sm:max-w-xs">
          <option value="">{t("All suppliers", "सबै सप्लायर")}</option>
          {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
        </NativeSelect>
        <Link href="/suppliers" className="text-sm font-medium text-brand-ink hover:underline">{t("Manage suppliers", "सप्लायर व्यवस्थापन")}</Link>
      </div>
        </div>
            <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => { setSelectedCategory("all"); setSelectedSupplier(""); }}>{t("Reset category & supplier", "वर्ग र सप्लायर हटाउनुहोस्")}</Button>
              <Button type="button" size="sm" onClick={() => setExtraFiltersOpen(false)}>{t("Done", "भयो")}</Button>
            </div>
          </PopoverContent>
        </Popover>
          </div>
        </div>


      </div>

      {allProducts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink-muted" role="status">
            {lang === "ne" ? `${filteredProducts.length} मध्ये ${visibleProducts.length} सामान${hasFilters ? ` (जम्मा ${stockFilter === "archived" ? archivedProducts.length : products.length})` : ""}` : `Showing ${visibleProducts.length} of ${filteredProducts.length} products${hasFilters ? ` (${stockFilter === "archived" ? archivedProducts.length : products.length} in catalog)` : ""}`}
          </p>
          {hasFilters && <Button variant="ghost" size="sm" onClick={clearStockFilters}>
            {lang === "ne" ? "फिल्टर हटाउनुहोस्" : "Clear filters"}
          </Button>}
        </div>
      )}

      {filteredProducts.length > 0 && (
        <ul aria-label={lang === "ne" ? "सामानको स्टक" : "Product stock"} className="surface-card divide-y divide-border-subtle px-3 md:hidden">
          {visibleProducts.map((product) => (
            <li key={product.id} className="min-w-0 space-y-2 py-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold text-ink [overflow-wrap:anywhere]">{product.name}</h2>
                  <p className="text-xs text-ink-muted [overflow-wrap:anywhere]">{[product.category, product.supplierName].filter(Boolean).join(" · ")}</p>
                  {product.expiryDate && <p className="mt-1 text-xs text-ink-muted">{t("Expiry", "म्याद")} · {formatCalendarDate(product.expiryDate)}</p>}

                </div>
                {stockBalance(product)}
              </div>
              <dl className="grid grid-cols-2 gap-3 rounded-lg bg-surface-muted/50 px-2.5 py-2">

                <div><dt className="text-xs text-ink-muted">{t("Selling price", "बिक्री मूल्य")}</dt><dd>{preferredSellingUnit(product) ? <><Amount value={catalogSellingRate(product, preferredSellingUnit(product), "wholesale")} size="sm" /><span className="ml-1 text-xs text-ink-muted">/ {preferredSellingUnit(product)}</span></> : <span className="text-xs text-status-warning-text">{t("Set up a selling pack", "बिक्री प्याक राख्नुहोस्")}</span>}</dd></div>
                <div><dt className="text-xs text-ink-muted">{t("Cost", "लागत")} / {sellingPrice(product)?.unit ?? product.baseUnit}</dt><dd>{product.costPrice > 0 ? <Amount value={product.costPrice * (sellingPrice(product)?.factor ?? 1)} size="sm" color="muted" weight="medium" /> : <span className="text-xs text-ink-muted">{t("Not recorded", "दर्ता गरिएको छैन")}</span>}</dd></div>
              </dl>
              {stockActions(product)}
            </li>
          ))}
        </ul>
      )}

      <div className={filteredProducts.length > 0 ? "hidden md:block" : undefined}>
        <DataTable
          data={visibleProducts}
          emptyIcon={<Package />}
          emptyTitle={allProducts.length ? (lang === "ne" ? "मिल्ने सामान भेटिएन" : "No matching products") : (lang === "ne" ? "स्टक सूची खाली छ" : "Stock is empty")}
          emptyDescription={allProducts.length ? (lang === "ne" ? "खोज वा फिल्टर परिवर्तन गर्नुहोस्।" : "Try another search or clear the filters.") : (lang === "ne" ? "सुरु गर्न सामान थप्नुहोस्।" : "Add your first product or enter a batch.")}
          emptyAction={allProducts.length ? <Button variant="outline" onClick={clearStockFilters}>{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Button> : <>
            <Button onClick={() => setProductFormTarget("new")}>{lang === "ne" ? "एउटा सामान थप्नुहोस्" : "Add one product"}</Button>
            <Button variant="outline" onClick={() => setBulkOpen(true)}>{lang === "ne" ? "धेरै सामान थप्नुहोस्" : "Add multiple products"}</Button>
          </>}
          keyExtractor={(p) => p.id}
          caption="Kirana Product Catalog and Stock"
          columns={[
            {
              header: lang === "ne" ? "सामानको विवरण" : "Product & Category",
              cell: (p) => {
                return (
                  <div className="flex items-center gap-3">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-10 w-10 shrink-0 rounded-xl object-cover border border-border shadow-2xs bg-surface"
                      />
                    ) : (
                      <div
                        className="flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-muted text-xs font-semibold text-brand-ink"
                      >
                        <span aria-hidden="true">{Array.from(p.name.trim())[0]?.toLocaleUpperCase()}</span>
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-heading text-xs sm:text-sm font-semibold text-ink [overflow-wrap:anywhere]">
                        {p.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                        <span>{p.category}</span>
                        {p.supplierName && <span>{p.supplierName}</span>}
                      </div>
                      {p.expiryDate && <p className="mt-1 text-xs text-ink-muted">{t("Expiry", "म्याद")} · {formatCalendarDate(p.expiryDate)}</p>}
                    </div>
                  </div>
                );
              },
            },
            {
              header: lang === "ne" ? "स्टक मौज्दात" : "Stock On Hand",
              cell: stockBalance,
            },
            {
              header: t("Selling price / pack", "बिक्री मूल्य / प्याक"),
              cell: (p) => {
                const unit = preferredSellingUnit(p, "wholesale");
                return unit ? <div><Amount value={catalogSellingRate(p, unit, "wholesale")} size="sm" color="brand" weight="bold" /><p className="mt-1 text-xs text-ink-muted">/ {unit}</p></div>
                  : <span className="text-xs text-status-warning-text">{t("Set up a selling pack", "बिक्री प्याक राख्नुहोस्")}</span>;
              },
            },
            {
              header: lang === "ne" ? "लागत तथा नाफा" : "Cost & Margin",
              cell: (p) => {
                const price = sellingPrice(p);
                const cost = p.costPrice * (price?.factor ?? 1);
                const margin = price && price.price > 0 && cost > 0
                  ? Math.round(((price.price - cost) / price.price) * 100) : null;
                return (
                  <div className="space-y-1 text-xs">
                    <div>
                      {p.costPrice > 0 ? (
                        <><Amount value={cost} size="xs" color="muted" /><p className="mt-1 text-ink-muted">/ {price?.unit ?? p.baseUnit}</p></>
                      ) : (
                        <span className="text-ink-muted font-mono">—</span>
                      )}
                    </div>
                    {margin !== null && (
                      <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-semibold", margin < 0 ? "bg-status-danger-bg text-status-danger-text" : "bg-surface-muted text-ink")}>
                        <span aria-label={`${margin}% margin`} title={t("Margin", "नाफा")}>{margin}%</span>
                      </span>
                    )}
                  </div>
                );
              },
            },
            {
              header: lang === "ne" ? "कार्यहरू" : "Actions",
              cell: stockActions,
            },
          ]}
        />
      </div>

      {visibleProducts.length < filteredProducts.length && (
        <div className="flex justify-center py-2">
          <Button variant="outline" onClick={() => setDisplayLimit((limit) => limit + PAGE_SIZE)}>
            {t(`Show more products (${filteredProducts.length - visibleProducts.length} remaining)`, `थप सामान देखाउनुहोस् (${filteredProducts.length - visibleProducts.length} बाँकी)`)}
          </Button>
        </div>
      )}

      {/* ── DIALOGS ── */}
      {stockScanOpen && <ScanDialog open onOpenChange={setStockScanOpen} onDetected={(code) => {
        clearStockFilters();
        setQuery(code);
        setScannedBarcode(code);
        setStockScanOpen(false);
      }} />}
      {productFormTarget && <ProductDialog
        suppliers={suppliers}
        target={productFormTarget}
        existingCategories={existingCategories}
        existingUnits={[...new Set(products.map((product) => product.baseUnit))]}
        existingPacks={[...new Set(products.flatMap((product) => product.units.map((unit) => unit.name)))]}
        onClose={() => setProductFormTarget(null)}
        onSaved={() => router.refresh()}
      />}

      {stockAdjustTarget && (
        <StockAdjustDialog
          product={stockAdjustTarget}
          workflow="adjust"
          suppliers={suppliers}
          runBooksAction={books.run}
          onClose={() => setStockAdjustTarget(null)}
          onSaved={() => {
            router.refresh();
          }}
        />
      )}

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !deleting) setDeleteTarget(null); }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{lifecycleAction === "archive" ? t(`Archive ${deleteTarget?.name ?? ""}?`, `${deleteTarget?.name ?? ""} अभिलेखमा राख्ने?`) : lifecycleAction === "restore" ? t(`Restore ${deleteTarget?.name ?? ""}?`, `${deleteTarget?.name ?? ""} पुनर्स्थापना गर्ने?`) : t(`Remove ${deleteTarget?.name ?? ""}?`, `${deleteTarget?.name ?? ""} हटाउने?`)}</DialogTitle>
            <DialogDescription>{lifecycleAction === "archive" ? t("Archive empty products with no pending orders or deliveries. Stock and billing history will be retained.", "शून्य स्टक र बाँकी अर्डर वा ढुवानी नभएका सामान अभिलेखमा राख्न सकिन्छ। इतिहास सुरक्षित रहन्छ।") : lifecycleAction === "restore" ? t("Return this product to the active inventory. Its history and barcode will stay the same.", "सामान सक्रिय स्टकमा फर्कन्छ। इतिहास र बारकोड उस्तै रहन्छ।") : t("Only products with zero stock and no recorded activity can be removed.", "शून्य स्टक र कुनै कारोबार नभएका सामान मात्र हटाउन सकिन्छ।")}</DialogDescription>
          </DialogHeader>
          {deleteError && <p role="alert" className="text-sm text-danger">{deleteError}</p>}
          <DialogFooter>
            <Button variant="outline" autoFocus disabled={deleting} onClick={() => setDeleteTarget(null)}>{t("Cancel", "रद्द गर्नुहोस्")}</Button>
            <Button variant={lifecycleAction === "delete" ? "destructive" : "default"} disabled={deleting} onClick={() => { if (deleteTarget) void handleDeleteProduct(deleteTarget); }}>
              {deleting ? t("Saving…", "सुरक्षित गर्दै…") : lifecycleAction === "archive" ? t("Archive product", "अभिलेखमा राख्नुहोस्") : lifecycleAction === "restore" ? t("Restore product", "पुनर्स्थापना गर्नुहोस्") : t("Remove product", "सामान हटाउनुहोस्")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {books.prompt}

      {labelsDialogOpen && <BarcodeLabelsDialog
        products={products}
        open={labelsDialogOpen}
        initialProductId={selectedLabelProductId}
        onClose={() => {
          setLabelsDialogOpen(false);
          setSelectedLabelProductId(null);
        }}
      />}
    </div>
  );
}
