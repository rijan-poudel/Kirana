"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Boxes,
  Camera,
  Clock,
  History,
  Layers,
  Package,
  PackageCheck,
  PackagePlus,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Chip } from "@/components/ui/chip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { SummaryDisclosure } from "@/components/summary-disclosure";
import { StatusPill } from "@/components/status-pill";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { DataTable } from "@/components/data-table";
import { Amount } from "@/components/ui/amount";
import type { ProductCardData, SupplierOption } from "@/lib/types";
import { catalogSellingRate, preferredSellingUnit, sellingUnits, sellingPricePerStockUnit, sellingPrice } from "@/lib/selling-units";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { getCategoryTheme } from "@/lib/category-colors";
import { useLanguage } from "@/components/language";
import { deleteProduct } from "@/actions/shop-actions";
import { useBooksAction } from "@/components/use-books-action";
import { Tag } from "lucide-react";
import { cn } from "@/lib/utils";

const BulkEntryDialog = dynamic(() => import("@/components/bulk-entry-dialog").then((module) => module.BulkEntryDialog));
const ReceiveDeliveryDialog = dynamic(() => import("./receive-delivery-dialog").then((module) => module.ReceiveDeliveryDialog));
const ProductDialog = dynamic(() => import("./product-dialog").then((module) => module.ProductDialog));
const StockAdjustDialog = dynamic(() => import("./stock-adjust-dialog").then((module) => module.StockAdjustDialog));
const BarcodeLabelsDialog = dynamic(() => import("./barcode-labels-dialog").then((module) => module.BarcodeLabelsDialog));
const ScanDialog = dynamic(() => import("@/app/scan-dialog"));

const STOCK_FILTERS = ["all", "ok", "low", "out", "expiring", "restock"] as const;
type StockFilter = typeof STOCK_FILTERS[number];
const PAGE_SIZE = 60;

export default function InventoryClient({
  products,
  purchaseOpen = false,
  supplierOrder,
  initialSupplier = "",
  suppliers,
  receiveId,
  receiveQty,
  receiveUnit,
  initialFilter = "all",
  initialSearch = "",
  returnTo,
}: {
  products: ProductCardData[];
  purchaseOpen?: boolean;
  supplierOrder?: import("./receive-delivery-dialog").ReceiptOrder;
  initialSupplier?: string;
  suppliers: SupplierOption[];
  receiveId?: string;
  receiveQty?: number;
  receiveUnit?: string;
  initialFilter?: string;
  initialSearch?: string;
  returnTo?: string;
}) {
  const router = useRouter();
  const books = useBooksAction();
  const { lang, t } = useLanguage();

  const [query, setQuery] = useState(initialSearch || "");
  const [scannedBarcode, setScannedBarcode] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState(initialSupplier);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>(
    STOCK_FILTERS.find((filter) => filter === initialFilter) ?? "all"
  );
  const [displayLimit, setDisplayLimit] = useState(PAGE_SIZE);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setDisplayLimit(PAGE_SIZE); }, [query, scannedBarcode, selectedCategory, stockFilter, selectedSupplier]);

  // Dialog targets
  const [deliveryOpen, setDeliveryOpen] = useState(purchaseOpen);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [stockScanOpen, setStockScanOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductCardData | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [productFormTarget, setProductFormTarget] = useState<"new" | ProductCardData | null>(null);
  const [stockAdjustTarget, setStockAdjustTarget] = useState<{ product: ProductCardData; workflow: "receive" | "adjust" } | null>(null);
  const [labelsDialogOpen, setLabelsDialogOpen] = useState(false);
  const [selectedLabelProductId, setSelectedLabelProductId] = useState<string | null>(null);

  // Auto-open stock adjustment dialog when redirected with receiveId
  useEffect(() => {
    if (receiveId) {
      const match = products.find((p) => p.id === receiveId);
      if (match && !stockAdjustTarget) {
        setStockAdjustTarget({ product: match, workflow: "receive" });
      }
    }
  }, [receiveId, products]);

  function handleCloseStockAdjust() {
    setStockAdjustTarget(null);
    if (typeof window !== "undefined" && window.location.search) {
      const url = new URL(window.location.href);
      url.searchParams.delete("receive");
      url.searchParams.delete("qty");
      url.searchParams.delete("unit");
      const qs = url.searchParams.toString();
      window.history.replaceState({}, "", url.pathname + (qs ? `?${qs}` : ""));
    }
  }

  // Categories list
  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort();
  }, [products]);

  // Expiring items (within 15 days or past)
  const expiringProducts = useMemo(() => {
    const in15Days = Date.now() + 15 * 86400000;
    return products.filter((p) => p.expiryDate && new Date(p.expiryDate).getTime() <= in15Days);
  }, [products]);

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

  const stockSearchText = useMemo(() => new Map(products.map((product) => [
    product.id, [product.name, product.category, product.supplierName, product.barcode].join("\n").toLowerCase(),
  ])), [products]);

  // Filtered products list
  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const in15Days = Date.now() + 15 * 86400000;
    return products.filter((p) => {
      if (selectedSupplier && p.supplierId !== selectedSupplier) return false;
      if (scannedBarcode && p.barcode !== scannedBarcode) return false;
      if (selectedCategory !== "all" && p.category !== selectedCategory) return false;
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
  }, [products, scannedBarcode, selectedCategory, stockFilter, query, selectedSupplier, stockSearchText]);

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
      const res = await books.run(() => deleteProduct(p.id), {
        what: t(`Deleting ${p.name}`, `${p.name} मेटाउँदै`),
        onDone: () => {
          setDeleteTarget(null);
          toast.success(t(`Deleted ${p.name}`, `${p.name} हटाइयो`));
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
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 font-mono text-sm font-bold group-hover:underline">
          <span className={isOut ? "text-status-danger-text" : isLow ? "text-status-warning-text" : "text-ink"}>
            {formatQuantity(p.stockQuantity)} {p.baseUnit}
          </span>
          {isOut ? (
            <StatusPill status="OUT_OF_STOCK" withDot={false} />
          ) : isLow ? (
            <StatusPill status="LOW_STOCK" withDot={false} />
          ) : null}
        </div>
        <Link
          href={`/inventory/history?product=${encodeURIComponent(p.id)}`}
          prefetch={false}
          className="text-xs font-medium text-brand-ink underline-offset-4 hover:underline"
        >
          {lang === "ne" ? "स्टक इतिहास" : "Stock history"}
        </Link>
      </div>
    );
  }

  function stockActions(p: ProductCardData) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => setStockAdjustTarget({ product: p, workflow: "receive" })}>
          <Plus size={14} />
          {lang === "ne" ? "स्टक थप" : "Receive stock"}
        </Button>
        <RowActionsMenu
          label={lang === "ne" ? `${p.name} का थप काम` : `More actions for ${p.name}`}
          actions={[
            {
              label: lang === "ne" ? "सामान सम्पादन" : "Edit Details",
              onClick: () => setProductFormTarget(p),
            },
            {
              label: lang === "ne" ? "स्टक मिलान / नोक्सानी" : "Adjust Stock",
              onClick: () => setStockAdjustTarget({ product: p, workflow: "adjust" }),
            },
            {
              label: lang === "ne" ? "कारोबार इतिहास हेर्नुहोस्" : "View Movements Ledger",
              onClick: () => router.push(`/inventory/history?product=${encodeURIComponent(p.id)}`),
            },
            {
              label: lang === "ne" ? "बारकोड स्टिकर छाप्नुहोस्" : "Print Barcode Sticker",
              onClick: () => {
                setSelectedLabelProductId(p.id);
                setLabelsDialogOpen(true);
              },
            },
            {
              label: lang === "ne" ? "सामान मेटाउनुहोस्" : "Delete Product",
              variant: "destructive",
              onClick: () => { setDeleteError(""); setDeleteTarget(p); },
            },
          ]}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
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
            <Button onClick={() => setDeliveryOpen(true)}>
              <PackageCheck size={16} /> {lang === "ne" ? "स्टक प्राप्त गर्नुहोस्" : "Record purchase"}
            </Button>
            <Button variant="outline" onClick={() => setProductFormTarget("new")}>
              <Plus size={16} /> {t("Add product", "सामान थप्नुहोस्")}
            </Button>
            <Button variant="outline" onClick={() => setBulkOpen(true)}><Layers size={16} />{t("Import products", "धेरै सामान दर्ता")}</Button>
            {bulkOpen && <BulkEntryDialog kind="products" categories={existingCategories} units={products.map((product) => product.baseUnit)} packs={products.flatMap((product) => product.units.map((unit) => unit.name))} controlled={{ open: bulkOpen, setOpen: setBulkOpen }} />}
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

      <SummaryDisclosure label={lang === "ne" ? "स्टक सारांश र उपकरण" : "Stock summary & tools"}>
        <Button
          variant="outline"
          onClick={() => {
            setSelectedLabelProductId(null);
            setLabelsDialogOpen(true);
          }}
        >
          <Tag className="h-4 w-4 text-brand-ink" />
          <span>{lang === "ne" ? "बारकोड स्टिकर" : "Print Labels"}</span>
        </Button>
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

      {/* ── SEARCH & FILTER CONTROLS ── */}
      <div className="flex flex-col gap-3 rounded-[24px] border border-border bg-surface p-3 sm:p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Box */}
          <div className="flex w-full min-w-0 items-center gap-2 lg:w-auto lg:flex-1">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted pointer-events-none" />
              <input
                ref={searchRef}
                type="search"
                autoComplete="off"
                spellCheck={false}
                aria-label={lang === "ne" ? "सामान खोज्नुहोस्" : "Search stock"}
                value={query}
                onChange={(e) => changeStockSearch(e.target.value)}
                placeholder={
                  lang === "ne"
                    ? "सामानको नाम, बारकोड वा वर्ग खोज्नुहोस्..."
                    : "Search products or barcode"
                }
                className="h-10 w-full rounded-full border border-border bg-surface-muted/50 pl-10 pr-9 text-xs font-semibold text-ink placeholder:text-ink-muted transition-all outline-none focus:border-ring focus:bg-surface focus:ring-3 focus:ring-ring/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => { changeStockSearch(""); searchRef.current?.focus(); }}
                  aria-label={lang === "ne" ? "खोज हटाउनुहोस्" : "Clear stock search"}
                  className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button variant="outline" size="icon" aria-label={lang === "ne" ? "बारकोडबाट सामान खोज्नुहोस्" : "Find stock by barcode"}
              title={lang === "ne" ? "बारकोडबाट सामान खोज्नुहोस्" : "Find stock by barcode"} onClick={() => setStockScanOpen(true)}>
              <Camera size={16} />
            </Button>
          </div>

          {/* Stock Level Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin">
            <Chip pressed={stockFilter === "all"} onClick={() => setStockFilter("all")}>
              {lang === "ne" ? "सबै" : "All"} ({products.length})
            </Chip>
            {stockFilter === "restock" && <Chip pressed tone="danger" onClick={() => setStockFilter("all")}>
              {lang === "ne" ? "थप्नुपर्ने स्टक" : "Needs restock"} ({lowStockProducts + outOfStockProducts})
            </Chip>}
            <Chip pressed={stockFilter === "ok"} onClick={() => setStockFilter("ok")}>
              {lang === "ne" ? "स्टकमा छ" : "In Stock"}
            </Chip>
            <Chip
              tone="danger"
              pressed={stockFilter === "low"}
              onClick={() => setStockFilter("low")}
            >
              {lang === "ne" ? "कम स्टक" : "Low Stock"} ({lowStockProducts})
            </Chip>
            <Chip
              tone="danger"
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
        </div>

        {/* Categories Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin pt-1">
          <Chip pressed={selectedCategory === "all"} onClick={() => setSelectedCategory("all")}>
            {lang === "ne" ? "सबै वर्ग" : "All Categories"}
          </Chip>
          {existingCategories.map((cat) => {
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-2">
        <label htmlFor="stock-supplier" className="text-sm font-medium">{t("Supplier", "सप्लायर")}</label>
        <select id="stock-supplier" value={selectedSupplier} onChange={(event) => setSelectedSupplier(event.target.value)} className="min-h-9 min-w-32 max-w-full flex-1 rounded-xl border border-control-border bg-surface px-3 text-sm sm:max-w-xs">
          <option value="">{t("All suppliers", "सबै सप्लायर")}</option>
          {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
        </select>
        <Link href="/suppliers" className="text-sm font-medium text-brand-ink hover:underline">{t("Manage suppliers", "सप्लायर व्यवस्थापन")}</Link>
      </div>
      </div>

      {products.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink-muted" role="status">
            {lang === "ne" ? `${filteredProducts.length} मध्ये ${visibleProducts.length} सामान${hasFilters ? ` (जम्मा ${products.length})` : ""}` : `Showing ${visibleProducts.length} of ${filteredProducts.length} products${hasFilters ? ` (${products.length} in catalog)` : ""}`}
          </p>
          {hasFilters && <Button variant="ghost" size="sm" onClick={clearStockFilters}>
            {lang === "ne" ? "फिल्टर हटाउनुहोस्" : "Clear filters"}
          </Button>}
        </div>
      )}

      {filteredProducts.length > 0 && (
        <ul aria-label={lang === "ne" ? "सामानको स्टक" : "Product stock"} className="space-y-2 md:hidden">
          {visibleProducts.map((product) => (
            <li key={product.id} className="min-w-0 space-y-2 rounded-xl border border-border bg-surface p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-semibold text-ink [overflow-wrap:anywhere]">{product.name}</h2>
                  <p className="text-xs text-ink-muted">{product.category} · {product.supplierName ?? t("Supplier not linked", "सप्लायर जोडिएको छैन")}</p>
                  {product.units.length > 0 && <p className="mt-1 break-words text-xs text-ink-muted">
                    {product.units.map((unit) => `${unit.name} × ${unit.factor}`).join(" · ")}
                  </p>}
                </div>
                {stockBalance(product)}
              </div>
              <dl className="grid grid-cols-2 gap-3 rounded-lg bg-surface-muted/50 px-2.5 py-2">

                <div><dt className="text-xs text-ink-muted">{t("Selling price", "बिक्री मूल्य")}</dt><dd>{preferredSellingUnit(product) ? <><Amount value={catalogSellingRate(product, preferredSellingUnit(product), "wholesale")} size="sm" /><span className="ml-1 text-xs text-ink-muted">/ {preferredSellingUnit(product)}</span></> : <span className="text-xs text-status-warning-text">{t("Set up a selling pack", "बिक्री प्याक राख्नुहोस्")}</span>}</dd></div>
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
          emptyTitle={products.length ? (lang === "ne" ? "मिल्ने सामान भेटिएन" : "No matching products") : (lang === "ne" ? "स्टक सूची खाली छ" : "Stock is empty")}
          emptyDescription={products.length ? (lang === "ne" ? "खोज वा फिल्टर परिवर्तन गर्नुहोस्।" : "Try another search or clear the filters.") : (lang === "ne" ? "सुरु गर्न सामान थप्नुहोस्।" : "Add your first product or enter a batch.")}
          emptyAction={products.length ? <Button variant="outline" onClick={clearStockFilters}>{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Button> : <>
            <Button onClick={() => setProductFormTarget("new")}>{lang === "ne" ? "एउटा सामान थप्नुहोस्" : "Add one product"}</Button>
            <Button variant="outline" onClick={() => setBulkOpen(true)}>{lang === "ne" ? "धेरै सामान थप्नुहोस्" : "Add multiple products"}</Button>
          </>}
          keyExtractor={(p) => p.id}
          caption="Kirana Product Catalog and Stock"
          columns={[
            {
              header: lang === "ne" ? "सामानको विवरण" : "Product & Category",
              cell: (p) => {
                const theme = getCategoryTheme(p.category);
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
                        className={cn(
                          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xs font-bold",
                          theme.bg,
                          theme.border
                        )}
                      >
                        <span className={cn("h-2.5 w-2.5 rounded-full", theme.dot)} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-heading text-xs sm:text-sm font-bold text-ink truncate">
                        {p.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                        <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", theme.badgeBg)}>
                          {p.category}
                        </span>
                        <span>{p.supplierName ?? t("Supplier not linked", "सप्लायर जोडिएको छैन")}</span>
                        {p.barcode && <span className="font-mono">#{p.barcode}</span>}
                        {p.units.length > 0 && (
                          <span className="font-mono text-brand-ink font-medium">
                            [{p.units.map((u) => `${u.name}×${u.factor}`).join(", ")}]
                          </span>
                        )}
                      </div>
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
                      <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-semibold", margin < 0 ? "bg-status-danger-bg text-status-danger-text" : "bg-status-success-bg text-status-success-text")}>
                        {margin}% margin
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
      {deliveryOpen && <ReceiveDeliveryDialog products={products} suppliers={suppliers} order={supplierOrder}
        onClose={() => {
          setDeliveryOpen(false);
          if (supplierOrder) router.push("/reorder/orders");
        }} onSaved={() => { if (!supplierOrder) router.refresh(); }} />}
      {productFormTarget && <ProductDialog
        suppliers={suppliers}
        target={productFormTarget}
        existingCategories={existingCategories}
        existingUnits={[...new Set(products.map((product) => product.baseUnit))]}
        existingPacks={[...new Set(products.flatMap((product) => product.units.map((unit) => unit.name)))]}
        onClose={() => setProductFormTarget(null)}
        onSaved={() => router.refresh()}
      />}

      {stockAdjustTarget?.workflow === "receive" && <ReceiveDeliveryDialog
        products={products} suppliers={suppliers} initialProduct={stockAdjustTarget.product}
        initialQuantity={stockAdjustTarget.product.id === receiveId ? receiveQty : undefined}
        initialUnit={stockAdjustTarget.product.id === receiveId ? receiveUnit : undefined}
        onClose={handleCloseStockAdjust} onSaved={() => router.refresh()} />}
      {stockAdjustTarget?.workflow === "adjust" && (
        <StockAdjustDialog
          product={stockAdjustTarget.product}
          workflow={stockAdjustTarget.workflow}
          suppliers={suppliers}
          runBooksAction={books.run}
          initialQuantity={stockAdjustTarget.product.id === receiveId ? receiveQty : undefined}
          initialUnit={stockAdjustTarget.product.id === receiveId ? receiveUnit : undefined}
          onClose={handleCloseStockAdjust}
          onSaved={() => {
            router.refresh();
          }}
        />
      )}

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !deleting) setDeleteTarget(null); }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t(`Remove ${deleteTarget?.name ?? ""}?`, `${deleteTarget?.name ?? ""} हटाउने?`)}</DialogTitle>
            <DialogDescription>{t("Only products with zero stock and no recorded activity can be removed.", "शून्य स्टक र कुनै कारोबार नभएका सामान मात्र हटाउन सकिन्छ।")}</DialogDescription>
          </DialogHeader>
          {deleteError && <p role="alert" className="text-sm text-danger">{deleteError}</p>}
          <DialogFooter>
            <Button variant="outline" autoFocus disabled={deleting} onClick={() => setDeleteTarget(null)}>{t("Cancel", "रद्द गर्नुहोस्")}</Button>
            <Button variant="destructive" disabled={deleting} onClick={() => { if (deleteTarget) void handleDeleteProduct(deleteTarget); }}>
              {deleting ? t("Removing…", "हटाउँदै…") : t("Remove product", "सामान हटाउनुहोस्")}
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
