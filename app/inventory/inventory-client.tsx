"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Loader2,
  PackagePlus,
  Pencil,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Segmented, SegmentedItem } from "@/components/ui/chip";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField, parseInputNumber, parseOptionalNumber } from "@/components/form-field";
import { BASE_UNITS, UNIT_PRESETS } from "@/lib/constants";
import { formatDateTime, formatNPR, formatPercentage, formatQuantity, round2, formatDate } from "@/lib/format";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { adjustStock, createProduct, deleteProduct, receiveStock, updateProduct } from "@/actions/shop-actions";
import type { ProductCardData, SellAs, StockMoveData, SupplierOption } from "@/lib/types";
import QRCode from "qrcode";
import { PageHeader } from "@/components/page-header";
import { InventoryNav } from "@/components/inventory-nav";
import SupplierPicker from "../supplier-picker";
import ScanDialog from "../scan-dialog";

/** Safe numeric coercion using the parse helper — returns 0 for invalid/empty input. */
function num(s: string): number {
  const r = parseOptionalNumber(s);
  return "error" in r || r.value === null ? 0 : r.value;
}

type UnitsDraft = { name: string; factor: string };

type UnitVariant = "success" | "info" | "destructive" | "warning" | "muted";

const REASON_VARIANT: Record<string, UnitVariant> = {
  PURCHASE: "success",
  OPENING: "success",
  SALE: "info",
  DAMAGE: "destructive",
  RETURN: "warning",
  ADJUST: "info",
  COUNT: "muted",
};

/** Days until expiry (≤ 0 = already expired), or null when no expiry is set. */
function daysUntilExpiry(iso: string | null): number | null {
  if (!iso) return null;
  const expiry = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((expiry.getTime() - today.getTime()) / 86400000);
}

/** Small badge shown next to stock for products that are expired or near expiry. */
function ExpiryBadge({ product }: { product: ProductCardData }) {
  const days = daysUntilExpiry(product.expiryDate);
  if (days === null || days > 7) return null;
  const expired = days <= 0;
  return (
    <Badge variant={expired ? "destructive" : "warning"} title={product.expiryDate ? `Expires ${formatDate(product.expiryDate)}` : undefined}>
      {expired ? "Expired" : `Expires ${formatDate(product.expiryDate!)}`}
    </Badge>
  );
}

export default function InventoryClient({
  products,
  moves,
  suppliers,
  receiveId,
  receiveQty,
  receiveUnit,
}: {
  products: ProductCardData[];
  moves: StockMoveData[];
  suppliers: SupplierOption[];
  receiveId: string;
  receiveQty: number;
  receiveUnit: string;
}) {
  const router = useRouter();
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [formTarget, setFormTarget] = useState<"new" | ProductCardData | null>(null);
  const [stockTarget, setStockTarget] = useState<ProductCardData | null>(null);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [printLabelsOpen, setPrintLabelsOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductCardData | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [moveFilter, setMoveFilter] = useState("all");
  const [category, setCategory] = useState("all");
  const [stockFilter, setStockFilter] = useState<"all" | "ok" | "low" | "out">("all");
  // Suppliers created inline by the picker aren't in the server payload yet, so
  // keep them alongside it until the next refresh swaps them in (deduped by id).
  const [newSuppliers, setNewSuppliers] = useState<SupplierOption[]>([]);
  const allSuppliers = useMemo(() => {
    const known = new Set(suppliers.map((s) => s.id));
    return [...suppliers, ...newSuppliers.filter((s) => !known.has(s.id))];
  }, [suppliers, newSuppliers]);

  // The Reorder page deep-links in with ?receive=<productId> — open the intake
  // dialog once for it, then clear the param on close. Without the once-guard
  // the dialog popped itself back open (pre-filled with the same quantity)
  // after every successful receive, because receiveStock revalidates this page
  // and this effect re-ran on the new products — one extra tap recorded the
  // purchase twice.
  const handledReceiveRef = useRef<string | null>(null);
  useEffect(() => {
    if (!receiveId || handledReceiveRef.current === receiveId) return;
    if (products.some((p) => p.id === receiveId)) {
      handledReceiveRef.current = receiveId;
      setReceiveOpen(true);
    }
  }, [receiveId, products]);

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category))].sort((a, b) => a.localeCompare(b)),
    [products],
  );

  const term = query.trim().toLowerCase();
  const searchIndex = useMemo(
    () =>
      products.map((p) => ({
        p,
        name: p.name.toLowerCase(),
        category: p.category.toLowerCase(),
        barcode: (p.barcode ?? "").toLowerCase(),
      })),
    [products],
  );
  const filtered = useMemo(() => {
    return searchIndex.filter((s) => {
      if (
        term &&
        !s.name.includes(term) &&
        !s.category.includes(term) &&
        !s.barcode.includes(term)
      ) {
        return false;
      }
      if (category !== "all" && s.p.category !== category) return false;
      if (stockFilter === "out" && s.p.stockQuantity > 0) return false;
      if (stockFilter === "low" && !(s.p.stockQuantity > 0 && s.p.stockQuantity <= s.p.lowStockAt)) return false;
      if (stockFilter === "ok" && s.p.stockQuantity <= s.p.lowStockAt) return false;
      return true;
    }).map((s) => s.p);
  }, [searchIndex, term, category, stockFilter]);

  const lowCount = products.filter((p) => p.stockQuantity <= p.lowStockAt).length;
  const filteredMoves = moveFilter === "all" ? moves : moves.filter((m) => m.productName === moveFilter);

  async function handleDelete() {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    let response: Awaited<ReturnType<typeof deleteProduct>>;
    try {
      response = await deleteProduct(deleteTarget.id);
    } catch (error) {
      toast.error(errorMessage(error));
      setDeleteBusy(false);
      return;
    }
    setDeleteBusy(false);
    if (response.ok) {
      toast.success(t(`${deleteTarget.name} deleted.`, `${deleteTarget.name} मेटियो.`));
      setDeleteTarget(null);
      router.refresh();
    } else {
      toast.error(response.error);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">
      <InventoryNav />
      <PageHeader
        title={t("Products & Stock", "सामान तथा स्टक")}
        subtitle={t(`${products.length} products • ${lowCount} low on stock. Purchases, damage and counts are all logged below.`, `${products.length} सामान • ${lowCount} कम स्टक। खरिद, नोक्सानी र गणना तल दर्ता हुन्छन्.`)}
        icon={<PackagePlus size={22} />}
        actions={
          <>
            <Button variant="outline" onClick={() => setReceiveOpen(true)}>
              <PackagePlus /> Receive stock
            </Button>
            <Button variant="outline" onClick={() => setPrintLabelsOpen(true)}>
              <Printer /> Print labels
            </Button>
            <Button onClick={() => setFormTarget("new")}>
              <Plus /> {t("Add product", "सामान थप्नुहोस्")}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("Search products…", "सामान खोज्नुहोस्…")}
            aria-label={t("Search products", "सामान खोज्नुहोस्")}
            className="pr-9 pl-10"
          />
          {query && (
            <button
              type="button"
              aria-label={t("Clear search", "खोजी खाली गर्नुहोस्")}
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <Select value={category} onValueChange={(v) => v && setCategory(v)}>
          <SelectTrigger className="w-[170px]" aria-label={t("Filter by category", "वर्गले छान्नुहोस्")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Segmented aria-label={t("Stock filter", "स्टक फिल्टर")} className="shrink-0">
          {([
            { value: "all", label: t("All", "सबै") },
            { value: "ok", label: t("In stock", "स्टकमा") },
            { value: "low", label: t("Low", "कम") },
            { value: "out", label: t("Out", "सकिएको") },
          ] as const).map((opt) => (
            <SegmentedItem
              key={opt.value}
              type="button"
              checked={stockFilter === opt.value}
              onClick={() => setStockFilter(opt.value)}
              className="text-xs"
            >
              {opt.label}
            </SegmentedItem>
          ))}
        </Segmented>
      </div>

      {/* One product list: stacked cards on phones, the full table on
          desktop — a single render tree (CSS reflows it, not JS). */}
      <div className="card mt-4 overflow-hidden">
        <div className="hidden border-b-2 border-border bg-muted/50 text-xs font-extrabold tracking-wider text-pencil-gray uppercase md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center md:gap-3 md:px-4 md:py-2.5">
          <span>Product</span>
          <span className="hidden lg:block">Category</span>
          <span>In stock</span>
          <span className="hidden text-right lg:block">Cost</span>
          <span className="text-right">Retail</span>
          <span className="hidden text-right lg:block">Wholesale</span>
          <span className="text-right">Actions</span>
        </div>
        <ul className="divide-y divide-border/60">
          {filtered.length === 0 && (
            <li className="p-4">
              <EmptyState
                icon={<PackagePlus size={26} />}
                title={products.length === 0 ? "The shelf is empty" : "No products match the filters"}
                description={
                  products.length === 0
                    ? "Add your first product — its stock, prices and pack sizes all live on one card."
                    : "Try a different search, category or stock filter."
                }
                className="border-0 bg-transparent py-8"
              >
                {products.length === 0 ? (
                  <Button onClick={() => setFormTarget("new")}>
                    <Plus /> {t("Add product", "सामान थप्नुहोस्")}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setCategory("all");
                      setStockFilter("all");
                    }}
                  >
                    <X /> Clear filters
                  </Button>
                )}
              </EmptyState>
            </li>
          )}
          {filtered.map((p) => {
            const pack = [...p.units]
              .sort((a, b) => b.factor - a.factor)
              .find((u) => u.factor > 1 && p.stockQuantity >= u.factor);
            const out = p.stockQuantity <= 0;
            const low = !out && p.stockQuantity <= p.lowStockAt;
            return (
              <li
                key={p.id}
                className="p-3.5 transition-colors hover:bg-storybook-green/20 md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center md:gap-3 md:px-4 md:py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-foreground">{p.name}</p>
                  {p.barcode && <p className="mt-0.5 font-mono text-xs text-muted-foreground">{p.barcode}</p>}
                  <p className="mt-0.5 text-xs text-muted-foreground lg:hidden">{p.category}</p>
                </div>
                <div className="hidden min-w-0 truncate text-sm text-muted-foreground lg:block">{p.category}</div>
                <div className="mt-2 md:mt-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={out ? "destructive" : low ? "warning" : "success"}>
                      {formatQuantity(p.stockQuantity)} {p.baseUnit}
                    </Badge>
                    <ExpiryBadge product={p} />
                  </div>
                  {pack && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      ≈ {formatQuantity(Math.floor((p.stockQuantity / pack.factor) * 10) / 10)} {pack.name}
                    </p>
                  )}
                </div>
                <div className="hidden text-right whitespace-nowrap lg:block">
                  {p.costPrice > 0 ? (
                    <>
                      {formatNPR(p.costPrice)}
                      <span className="ml-1 text-xs text-green-700">
                        ↗{formatPercentage((p.retailPrice - p.costPrice) / p.costPrice)}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>
                <div className="mt-2 text-sm font-bold whitespace-nowrap text-foreground md:mt-0 md:text-right md:font-semibold">
                  {formatNPR(p.retailPrice)}
                </div>
                <div className="hidden text-right whitespace-nowrap text-muted-foreground lg:block">
                  {formatNPR(p.wholesalePrice)}
                </div>
                <div className="mt-3 flex items-center gap-1.5 md:mt-0 md:justify-end">
                  <Button variant="outline" size="sm" className="flex-1 md:flex-none" onClick={() => setStockTarget(p)}>
                    <PackagePlus /> Stock
                  </Button>
                  <Button variant="outline" size="icon-sm" aria-label={`Edit ${p.name}`} onClick={() => setFormTarget(p)}>
                    <Pencil />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Delete ${p.name}`}
                    className="hover:border-red-300 hover:text-red-600"
                    onClick={() => setDeleteTarget(p)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Stock movements ledger */}
      <section className="card mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-foreground">Recent stock movements</h2>
            <p className="text-xs text-muted-foreground">Every purchase, sale, damage and count — newest first. Showing the newest 30; older moves stay in the database.</p>
          </div>
          <Select value={moveFilter} onValueChange={(v) => v && setMoveFilter(v)}>
            <SelectTrigger className="w-[200px]" aria-label={t("Filter movements by product", "सामानले चाल छान्नुहोस्")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All products</SelectItem>
              {products.map((p) => (
                <SelectItem key={p.id} value={p.name}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {filteredMoves.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<ArrowUpRight size={26} />}
              title={t("No stock movements yet", "अझै स्टक चाल छैन")}
              description="Every purchase, sale, damage and count lands here as it happens — the shop's audit trail."
              className="border-0 bg-transparent py-6"
            />
          </div>
        ) : (
          <ul className="divide-y divide-border/40">
            {filteredMoves.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 p-3.5 transition-colors hover:bg-storybook-green/20 md:grid md:grid-cols-[minmax(0,9rem)_minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,1fr)_auto_minmax(0,1.8fr)] md:items-center md:gap-3 md:px-5 md:py-2.5"
              >
                <span className="order-3 w-full text-xs text-muted-foreground md:order-none md:w-auto md:whitespace-nowrap">
                  {formatDateTime(m.createdAt)}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-foreground md:flex-none">
                  {m.productName}
                </span>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 text-xs font-bold tabular-nums md:text-sm",
                    m.delta >= 0 ? "text-green-700" : "text-red-600",
                  )}
                >
                  {m.delta >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                  {formatQuantity(Math.abs(m.delta))} {m.baseUnit}
                </span>
                <span className="hidden text-xs text-muted-foreground md:block">
                  {m.quantity !== null && m.unitName && m.unitName !== m.baseUnit
                    ? `${formatQuantity(m.quantity)} ${m.unitName}`
                    : "—"}
                </span>
                <span className="shrink-0 md:justify-self-end">
                  <Badge variant={REASON_VARIANT[m.reason] ?? "muted"} className="text-xs">
                    {m.reason}
                  </Badge>
                </span>
                <span className="min-w-0 basis-full truncate text-xs text-muted-foreground md:basis-auto">
                  {m.supplierName && (
                    <span className="font-semibold text-foreground">
                      {m.supplierName}
                      {m.supplierBillNo && <span className="font-mono font-normal"> · {m.supplierBillNo}</span>}
                    </span>
                  )}
                  {m.supplierName && m.note && " · "}
                  {m.note}
                  {!m.supplierName && !m.note && "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {formTarget && (
        <ProductFormDialog
          product={formTarget === "new" ? null : formTarget}
          existingCategories={categories}
          onClose={() => setFormTarget(null)}
        />
      )}

      {stockTarget && (
        <StockDialog
          product={stockTarget}
          suppliers={allSuppliers}
          onClose={() => setStockTarget(null)}
          onSupplierCreated={(s) => setNewSuppliers((prev) => [...prev, s])}
        />
      )}

      {receiveOpen && (
        <ReceiveStockDialog
          products={products}
          suppliers={allSuppliers}
          onClose={() => {
            setReceiveOpen(false);
            // Drop the deep-link param so a later refresh never re-opens it.
            if (receiveId) router.replace("/inventory");
          }}
          prefillProductId={receiveId}
          prefillQty={receiveQty}
          prefillUnit={receiveUnit}
          onSupplierCreated={(s) => setNewSuppliers((prev) => [...prev, s])}
        />
      )}

      {printLabelsOpen && <PrintLabelsDialog products={products} onClose={() => setPrintLabelsOpen(false)} />}

      <Dialog open={!!deleteTarget} onOpenChange={(next) => !next && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("Delete", "मेटाउनुहोस्")} {deleteTarget?.name}?</DialogTitle>
            <DialogDescription>
              Only a product that has never been stocked, sold or delivered can be deleted. Anything with history keeps
              its purchase record — adjust its stock to zero and stop selling it instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteBusy}>
              {deleteBusy ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */

/** "2026-09-14T00:00:00.000Z" → "2026-09-14" for a date input's value. */
function toDateInputValue(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}

function ProductFormDialog({
  product,
  existingCategories = [],
  onClose,
}: {
  product: ProductCardData | null;
  existingCategories?: string[];
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [barcode, setBarcode] = useState(product?.barcode ?? "");
  const [sellAs, setSellAs] = useState<SellAs>(product?.sellAs ?? "BOTH");
  const [baseUnit, setBaseUnit] = useState(product?.baseUnit ?? "pcs");
  const [lowStockAt, setLowStockAt] = useState(String(product?.lowStockAt ?? 10));
  const [retailPrice, setRetailPrice] = useState(String(product?.retailPrice ?? ""));
  const [wholesalePrice, setWholesalePrice] = useState(String(product?.wholesalePrice ?? ""));
  const [costPrice, setCostPrice] = useState(String(product?.costPrice ?? ""));
  const [openingStock, setOpeningStock] = useState("0");
  const [manufacturingDate, setManufacturingDate] = useState(toDateInputValue(product?.manufacturingDate ?? null));
  const [expiryDate, setExpiryDate] = useState(toDateInputValue(product?.expiryDate ?? null));
  const [scanOpen, setScanOpen] = useState(false);
  const [units, setUnits] = useState<UnitsDraft[]>(
    product?.units.map((u) => ({ name: u.name, factor: String(u.factor) })) ?? [],
  );
  // Field-level problems found on submit — cleared as the cashier fixes them.
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [unitErrors, setUnitErrors] = useState<(string | null)[]>([]);

  const presets = UNIT_PRESETS[baseUnit] ?? [];

  function addPreset(preset?: { name: string; factor: number }) {
    setUnits((prev) => {
      if (preset) {
        if (prev.some((u) => u.name.toLowerCase() === preset.name.toLowerCase())) return prev;
        return [...prev, { name: preset.name, factor: String(preset.factor) }];
      }
      return [...prev, { name: "", factor: "" }];
    });
    setUnitErrors([]);
  }

  function editUnit(index: number, patch: Partial<UnitsDraft>) {
    setUnits((prev) => prev.map((u, i) => (i === index ? { ...u, ...patch } : u)));
    setUnitErrors((prev) => prev.map((e, i) => (i === index ? null : e)));
  }

  /** Validate the whole form; returns null when everything is fine. */
  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Name is required.";

    const retail = parseOptionalNumber(retailPrice);
    if ("error" in retail) errs.retail = retail.error;
    else if (sellAs !== "WHOLESALE" && retail.value === null) errs.retail = "खुद्रा मूल्य चाहिन्छ.";

    const wholesale = parseOptionalNumber(wholesalePrice);
    if ("error" in wholesale) errs.wholesale = wholesale.error;
    else if (sellAs === "WHOLESALE" && wholesale.value === null) errs.wholesale = "थोक मूल्य चाहिन्छ.";

    const cost = parseOptionalNumber(costPrice);
    if ("error" in cost) errs.cost = cost.error;

    const low = parseOptionalNumber(lowStockAt);
    if ("error" in low) errs.low = low.error;

    if (expiryDate && manufacturingDate && expiryDate < manufacturingDate) {
      errs.expiry = "Expiry cannot be before the manufacturing date.";
    }

    if (!product) {
      const opening = parseOptionalNumber(openingStock);
      if ("error" in opening) errs.opening = opening.error;
    }

    const uErrors: (string | null)[] = units.map((u, i) => {
      if (!u.name.trim()) return "Enter a unit name, or remove this row.";
      const sameName = units.some((x, j) => j !== i && x.name.trim().toLowerCase() === u.name.trim().toLowerCase());
      if (sameName) return `“${u.name.trim()}” is listed twice.`;
      if (u.name.trim().toLowerCase() === baseUnit) return `“${baseUnit}” is the base unit — drop this row.`;
      const result = parseInputNumber(u.factor);
      if ("error" in result) return `Enter a real factor for “${u.name.trim()}”.`;
      if (result.value <= 0 || result.value === 1) return "Factor must be greater than 0 (and not 1).";
      return null;
    });
    setUnitErrors(uErrors);
    if (uErrors.some(Boolean)) errs.units = "Fix the pack sizes below.";

    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function submit() {
    if (!validate()) return;
    setBusy(true);
    const input = {
      name,
      category,
      barcode,
      baseUnit,
      lowStockAt: num(lowStockAt),
      retailPrice: sellAs === "WHOLESALE" ? 0 : num(retailPrice),
      wholesalePrice: sellAs === "RETAIL" ? 0 : num(wholesalePrice),
      costPrice: num(costPrice),
      sellAs,
      openingStock: num(openingStock),
      manufacturingDate: manufacturingDate || null,
      expiryDate: expiryDate || null,
      units: units
        .filter((u) => u.name.trim())
        .map((u) => ({ name: u.name.trim(), factor: num(u.factor) })),
    };
    let response: Awaited<ReturnType<typeof updateProduct>>;
    try {
      response = product ? await updateProduct(product.id, input) : await createProduct(input);
    } catch (error) {
      toast.error(errorMessage(error));
      setBusy(false);
      return;
    }
    setBusy(false);
    if (response.ok) {
      toast.success(product ? t(`${input.name} updated.`, `${input.name} अद्यावधिक भयो.`) : t(`${input.name} added to stock.`, `${input.name} स्टकमा थपियो.`));
      router.refresh();
      onClose();
    } else {
      toast.error(response.error);
    }
  }

  return (
    <div>
      <Dialog open onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{product ? t(`Edit ${product.name}`, `${product.name} सच्याउनुहोस्`) : t("Add product", "सामान थप्नुहोस्")}</DialogTitle>
            <DialogDescription>
              Stock is counted in one base unit; pack sizes like Cartons convert automatically when selling.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <FormField label={t("Name *", "नाम *")} htmlFor="p-name" error={errors.name} className="col-span-2">
                <Input
                  id="p-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setErrors((prev) => ({ ...prev, name: "" }));
                  }}
                  aria-invalid={!!errors.name}
                  required
                  autoFocus
                />
              </FormField>

              <FormField label={t("Category", "वर्ग")} htmlFor="p-category" className="col-span-2">
                <Input
                  id="p-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder={t("Staples, Snacks…", "खाजा, चिया…")}
                />
                {existingCategories.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-400">{t("Existing:", "भएको:")}</span>
                    {existingCategories.slice(0, 10).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCategory(c)}
                        className={cn(
                          "rounded-lg border px-2 py-0.5 text-xs font-semibold transition-all cursor-pointer",
                          category.trim().toLowerCase() === c.trim().toLowerCase()
                            ? "border-emerald-500 bg-emerald-50 text-emerald-800 font-bold"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                        )}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                )}
              </FormField>

              <FormField
                label={
                  <span className="inline-flex items-center gap-1">
                    <ScanBarcode size={13} /> Barcode
                  </span>
                }
                htmlFor="p-barcode"
                className="col-span-2"
              >
                <div className="flex items-center gap-2">
                  <Input
                    id="p-barcode"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder={t("Scan or type…", "स्क्यान वा टाइप…")}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={t("Scan barcode with the camera", "क्यामेराले बारकोड स्क्यान")}
                    onClick={() => setScanOpen(true)}
                  >
                    <ScanBarcode />
                  </Button>
                </div>
              </FormField>

              <FormField label={t("Base unit", "आधार एकाइ")}>
                <Select value={baseUnit} onValueChange={(v) => v && setBaseUnit(v)}>
                  <SelectTrigger className="w-full" aria-label={t("Base unit", "आधार एकाइ")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BASE_UNITS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField
                label={`Low-stock alert (${baseUnit})`}
                htmlFor="p-low"
                error={errors.low}
                hint="Warn me on the counter when stock falls to this."
              >
                <Input
                  id="p-low"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={lowStockAt}
                  onChange={(e) => {
                    setLowStockAt(e.target.value);
                    setErrors((prev) => ({ ...prev, low: "" }));
                  }}
                  aria-invalid={!!errors.low}
                />
              </FormField>

              <FormField
                label={t("Sold to", "कसलाई बिक्री")}
                hint="Who is this product for? Prices only show for the places you sell it."
                className="col-span-2"
              >
                <Segmented aria-label={t("Sold to", "कसलाई बिक्री")}>
                  {([
                    { value: "RETAIL", label: t("Retail only", "खुद्रा मात्र") },
                    { value: "BOTH", label: t("Both", "दुवै") },
                    { value: "WHOLESALE", label: t("Wholesale only", "थोक मात्र") },
                  ] as const).map((opt) => (
                    <SegmentedItem
                      key={opt.value}
                      type="button"
                      checked={sellAs === opt.value}
                      onClick={() => setSellAs(opt.value)}
                      className="h-9"
                    >
                      {opt.label}
                    </SegmentedItem>
                  ))}
                </Segmented>
              </FormField>

              {sellAs !== "WHOLESALE" && (
                <FormField label={`${t("Retail price", "खुद्रा मूल्य")} / ${baseUnit} *`} htmlFor="p-retail" error={errors.retail}>
                  <Input
                    id="p-retail"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={retailPrice}
                    onChange={(e) => {
                      setRetailPrice(e.target.value);
                      setErrors((prev) => ({ ...prev, retail: "" }));
                    }}
                    aria-invalid={!!errors.retail}
                    required
                  />
                </FormField>
              )}

              {sellAs !== "RETAIL" && (
                <FormField label={`${t("Wholesale price", "थोक मूल्य")} / ${baseUnit}${sellAs === "WHOLESALE" ? " *" : ""}`} htmlFor="p-wholesale" error={errors.wholesale}>
                  <Input
                    id="p-wholesale"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={wholesalePrice}
                    onChange={(e) => {
                      setWholesalePrice(e.target.value);
                      setErrors((prev) => ({ ...prev, wholesale: "" }));
                    }}
                    aria-invalid={!!errors.wholesale}
                    required={sellAs === "WHOLESALE"}
                  />
                </FormField>
              )}

              <FormField
                label={`${t("Cost price", "लागत मूल्य")} / ${baseUnit}`}
                htmlFor="p-cost"
                error={errors.cost}
                hint={
                  num(costPrice) > 0 && num(retailPrice) > 0
                    ? num(retailPrice) < num(costPrice)
                      ? (
                          <span className="flex items-center gap-1 font-semibold text-destructive">
                            <TriangleAlert size={13} aria-hidden />
                            Below cost! Loss of {formatNPR(num(costPrice) - num(retailPrice))}
                          </span>
                        )
                      : `Margin: +${formatNPR(num(retailPrice) - num(costPrice))} (${Math.round(((num(retailPrice) - num(costPrice)) / num(retailPrice)) * 100)}%)`
                    : "What you pay for it — used for the profit report."
                }
              >
                <Input
                  id="p-cost"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={costPrice}
                  onChange={(e) => {
                    setCostPrice(e.target.value);
                    setErrors((prev) => ({ ...prev, cost: "" }));
                  }}
                  aria-invalid={!!errors.cost}
                />
              </FormField>

              <FormField
                label={t("Manufactured on", "उत्पादन मिति")}
                htmlFor="p-mfg"
                hint="When this product was made (batch date)."
                className="col-span-2"
              >
                <Input
                  id="p-mfg"
                  type="date"
                  value={manufacturingDate}
                  onChange={(e) => setManufacturingDate(e.target.value)}
                />
              </FormField>

              <FormField
                label={t("Expires on", "म्याद सकिने")}
                htmlFor="p-expiry"
                error={errors.expiry}
                hint="Optional — you'll be warned when stock is near expiry."
                className="col-span-2"
              >
                <Input
                  id="p-expiry"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => {
                    setExpiryDate(e.target.value);
                    setErrors((prev) => ({ ...prev, expiry: "" }));
                  }}
                  aria-invalid={!!errors.expiry}
                />
              </FormField>

              {!product && (
                <FormField
                  label={`Opening stock (${baseUnit})`}
                  htmlFor="p-opening"
                  error={errors.opening}
                  hint="Logged as an OPENING stock move."
                  className="col-span-2"
                >
                  <Input
                    id="p-opening"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={openingStock}
                    onChange={(e) => {
                      setOpeningStock(e.target.value);
                      setErrors((prev) => ({ ...prev, opening: "" }));
                    }}
                    aria-invalid={!!errors.opening}
                  />
                </FormField>
              )}
            </div>

            <div className="rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-foreground">Sell units (packs &amp; fractions)</p>
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((preset) => (
                    <Button key={preset.name} type="button" variant="outline" size="xs" onClick={() => addPreset(preset)}>
                      + {preset.name}
                    </Button>
                  ))}
                  <Button type="button" variant="ghost" size="xs" onClick={() => addPreset()}>
                    + custom
                  </Button>
                </div>
              </div>

              {units.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Optional. Examples: a Carton of 30 pcs, a Pack of 10 pcs, or gram = 0.001 for a kg product.
                </p>
              ) : (
                <div className="mt-2 space-y-2">
                  {units.map((u, index) => (
                    <div key={index}>
                      <div className="flex items-center gap-2">
                        <Input
                          value={u.name}
                          onChange={(e) => editUnit(index, { name: e.target.value })}
                          placeholder={t("Name (Carton)", "नाम (कार्टन)")}
                          className="flex-1"
                          aria-invalid={!!unitErrors[index]}
                        />
                        <span className="text-xs whitespace-nowrap text-muted-foreground">=</span>
                        <Input
                          value={u.factor}
                          onChange={(e) => editUnit(index, { factor: e.target.value })}
                          placeholder={`× ${baseUnit}`}
                          type="number"
                          step="any"
                          min={0}
                          inputMode="decimal"
                          className="w-24"
                          aria-invalid={!!unitErrors[index]}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove unit ${u.name || index + 1}`}
                          onClick={() => {
                            setUnits((prev) => prev.filter((_, i) => i !== index));
                            setUnitErrors((prev) => prev.filter((_, i) => i !== index));
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                      {unitErrors[index] && (
                        <p role="alert" className="mt-1 text-sm font-normal text-destructive">
                          {unitErrors[index]}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {errors.units && <p role="alert" className="mt-2 text-sm font-normal text-destructive">{errors.units}</p>}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : null}
                {product ? t("Save changes", "परिवर्तन सुरक्षित") : t("Add product", "सामान थप्नुहोस्")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ScanDialog
        open={scanOpen}
        onOpenChange={setScanOpen}
        onDetected={(code) => {
          setBarcode(code);
          setScanOpen(false);
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */

const STOCK_MODES = [
  { value: "PURCHASE", label: "Purchase (stock in)" },
  { value: "DAMAGE", label: "Damage / wastage (out)" },
  { value: "RETURN", label: "Return to supplier (out)" },
  { value: "ADJUST", label: "Correction (+/−)" },
  { value: "COUNT", label: "Count — set exact stock" },
] as const;

function StockDialog({
  product,
  suppliers,
  onClose,
  onSupplierCreated,
}: {
  product: ProductCardData;
  suppliers: SupplierOption[];
  onClose: () => void;
  onSupplierCreated?: (supplier: SupplierOption) => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [mode, setMode] = useState<string>("PURCHASE");
  const [unitName, setUnitName] = useState(product.baseUnit);
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [costTotal, setCostTotal] = useState("");
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [supplierBillNo, setSupplierBillNo] = useState("");
  const [manufacturingDate, setManufacturingDate] = useState(toDateInputValue(product.manufacturingDate ?? null));
  const [expiryDate, setExpiryDate] = useState(toDateInputValue(product.expiryDate ?? null));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ quantity?: string; cost?: string; expiry?: string }>({});

  const options = [
    { name: product.baseUnit, factor: 1 },
    ...product.units.map((u) => ({ name: u.name, factor: u.factor })),
  ];
  const factor = options.find((o) => o.name === unitName)?.factor ?? 1;
  const qty = quantity.trim() === "" ? NaN : Number(quantity);

  const preview = useMemo(() => {
    if (!Number.isFinite(qty) || quantity === "") return null;
    if (mode === "COUNT") return `${formatQuantity(qty)} ${product.baseUnit} on shelf`;
    // ADJUST keeps the typed sign; PURCHASE is always up, DAMAGE/RETURN down.
    const delta = Math.round(qty * factor * 100) / 100;
    const signed =
      mode === "DAMAGE" || mode === "RETURN"
        ? -Math.abs(delta)
        : mode === "ADJUST"
          ? delta
          : Math.abs(delta);
    return `${signed >= 0 ? "+" : "−"}${formatQuantity(Math.abs(signed))} ${product.baseUnit}`;
  }, [qty, quantity, mode, factor, product.baseUnit]);

  function validate(): boolean {
    const errs: { quantity?: string; cost?: string; expiry?: string } = {};
    const qtyParsed = parseInputNumber(quantity);
    if ("error" in qtyParsed) {
      errs.quantity = qtyParsed.error;
    } else {
      if (mode === "COUNT" && qtyParsed.value < 0) errs.quantity = "Counted stock cannot be negative.";
      else if (mode === "ADJUST" && qtyParsed.value === 0) errs.quantity = "Enter a non-zero quantity.";
      else if (mode !== "COUNT" && mode !== "ADJUST" && qtyParsed.value <= 0) errs.quantity = "Enter a positive quantity.";
    }

    if (mode === "PURCHASE") {
      if (costTotal.trim() !== "") {
        const costParsed = parseOptionalNumber(costTotal);
        if ("error" in costParsed) errs.cost = costParsed.error;
      }
      if (expiryDate && manufacturingDate && expiryDate < manufacturingDate) {
        errs.expiry = "Expiry cannot be before the manufacturing date.";
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function submit() {
    if (!validate()) return;
    setBusy(true);
    try {
      const response = await adjustStock({
        productId: product.id,
        mode: mode as "PURCHASE" | "DAMAGE" | "RETURN" | "ADJUST" | "COUNT",
        quantity: qty,
        unitName: mode === "COUNT" ? product.baseUnit : unitName,
        note,
        costTotal: mode === "PURCHASE" ? num(costTotal) : undefined,
        manufacturingDate: mode === "PURCHASE" ? (manufacturingDate || null) : undefined,
        expiryDate: mode === "PURCHASE" ? (expiryDate || null) : undefined,
        supplierId: mode === "PURCHASE" ? supplierId : undefined,
        supplierBillNo: mode === "PURCHASE" ? supplierBillNo.trim() : undefined,
      });
      if (response.ok) {
        toast.success(t(`${product.name}: now ${formatQuantity(response.data.newStock)} ${product.baseUnit} in stock.`, `${product.name}: अहिले ${formatQuantity(response.data.newStock)} ${product.baseUnit} स्टकमा.`));
        router.refresh();
        onClose();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SlidersHorizontal size={18} /> Stock — {product.name}
          </DialogTitle>
          <DialogDescription>
            Currently {formatQuantity(product.stockQuantity)} {product.baseUnit} on the shelf.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-4"
        >
          <FormField label={t("Type", "प्रकार")}>
            <Select
              value={mode}
              onValueChange={(v) => {
                if (!v) return;
                setMode(v);
                setUnitName(product.baseUnit);
                setQuantity("");
                setErrors({});
              }}
            >
              <SelectTrigger className="w-full" aria-label={t("Stock movement type", "स्टक चालको प्रकार")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STOCK_MODES.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {t(
                      m.label,
                      m.value === "PURCHASE" ? "खरिद (स्टक भित्री)" :
                      m.value === "DAMAGE" ? "नोक्सानी / बासी (बाहिरी)" :
                      m.value === "RETURN" ? "सप्लायरलाई फिर्ता (बाहिरी)" :
                      m.value === "ADJUST" ? "सुधार (+/−)" :
                      "गणना — ठ्याक्कै स्टक मिलाउनुहोस्",
                    )}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          {mode === "COUNT" ? (
            <FormField label={`Counted stock (${product.baseUnit})`} htmlFor="s-qty" error={errors.quantity}>
              <Input
                id="s-qty"
                type="number"
                inputMode="decimal"
                step="any"
                min={0}
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setErrors((prev) => ({ ...prev, quantity: "" }));
                }}
                autoFocus
                aria-invalid={!!errors.quantity}
                required
              />
            </FormField>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <FormField label={t("Quantity", "मात्रा")} htmlFor="s-qty" error={errors.quantity}>
                <Input
                  id="s-qty"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={quantity}
                  onChange={(e) => {
                    setQuantity(e.target.value);
                    setErrors((prev) => ({ ...prev, quantity: "" }));
                  }}
                  autoFocus
                  aria-invalid={!!errors.quantity}
                  required
                />
              </FormField>

              <FormField label={t("Unit", "एकाइ")}>
                <Select value={unitName} onValueChange={(v) => v && setUnitName(v)}>
                  <SelectTrigger className="w-full" aria-label={t("Unit", "एकाइ")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((o) => (
                      <SelectItem key={o.name} value={o.name}>
                        {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </div>
          )}

          {preview && (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm font-medium text-muted-foreground">
              Effect: {preview}
            </p>
          )}

          {mode === "PURCHASE" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={t("Supplier", "सप्लायर")} hint={t("Optional — links this lot to what the shop owes them.", "ऐच्छिक — यो लट पसलले तिर्नुपर्नेसँग जोड्छ.")}>
                <SupplierPicker
                  suppliers={suppliers}
                  selectedId={supplierId}
                  onSelect={setSupplierId}
                  onSupplierCreated={onSupplierCreated}
                  label={t("No supplier", "सप्लायर छैन")}
                />
              </FormField>
              <FormField label={t("Bill number", "बिल नं.")} htmlFor="s-bill" hint={t("The vendor's own invoice number.", "बिक्रेताकै बिल नम्बर.")}>
                <Input
                  id="s-bill"
                  value={supplierBillNo}
                  onChange={(e) => setSupplierBillNo(e.target.value)}
                  placeholder={t("Optional", "ऐच्छिक")}
                  disabled={!supplierId}
                />
              </FormField>
            </div>
          )}

          {mode === "PURCHASE" && (
            <FormField
              label={t("Total purchase cost (Rs.)", "कुल खरिद लागत (रु.)")}
              htmlFor="s-cost"
              error={errors.cost}
              hint={
                supplierId
                  ? "Optional — sets the new cost price and adds to what you owe this supplier."
                  : "Optional — the total rupees paid for this lot, which sets the new cost price."
              }
            >
              <Input
                id="s-cost"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={costTotal}
                onChange={(e) => {
                  setCostTotal(e.target.value);
                  setErrors((prev) => ({ ...prev, cost: "" }));
                }}
                placeholder={t("Optional — updates cost price", "ऐच्छिक — लागत दर अद्यावधिक हुन्छ")}
                aria-invalid={!!errors.cost}
              />
            </FormField>
          )}

          {mode === "PURCHASE" && (
            <div className="grid grid-cols-2 gap-3">
              <FormField
                label="Manufactured on"
                htmlFor="s-mfg"
                hint="When this lot was made."
              >
                <Input id="s-mfg" type="date" value={manufacturingDate} onChange={(e) => setManufacturingDate(e.target.value)} />
              </FormField>
              <FormField
                label="Expires on"
                htmlFor="s-exp"
                error={errors.expiry}
                hint="Warned near expiry."
              >
                <Input
                  id="s-exp"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => {
                    setExpiryDate(e.target.value);
                    setErrors((prev) => ({ ...prev, expiry: "" }));
                  }}
                  aria-invalid={!!errors.expiry}
                />
              </FormField>
            </div>
          )}

          <FormField label="Note (supplier, reason…)" htmlFor="s-note">
            <Input id="s-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Optional", "ऐच्छिक")} />
          </FormField>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null} Record
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

type ReceiveLine = {
  key: string;
  productId: string | null;
  name: string;
  category: string;
  retailPrice: string; // only used when creating a brand-new product
  unitName: string;
  quantity: string;
  costTotal: string;
};

/**
 * The fast way to log a whole delivery: type or scan a name, tap it, type the
 * quantity, done — then repeat for the next item. New names can be created in
 * the same breath (just name + retail price + count). One click records
 * everything, and a shared supplier, bill number, manufacturing/expiry date +
 * note are applied to the whole lot.
 */
function ReceiveStockDialog({
  products,
  suppliers,
  onClose,
  onSupplierCreated,
  prefillProductId,
  prefillQty,
  prefillUnit,
}: {
  products: ProductCardData[];
  suppliers: SupplierOption[];
  onClose: () => void;
  onSupplierCreated?: (supplier: SupplierOption) => void;
  prefillProductId?: string;
  prefillQty?: number;
  prefillUnit?: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [cue, setCue] = useState("");
  const [lines, setLines] = useState<ReceiveLine[]>([]);
  const [lotMfg, setLotMfg] = useState("");
  const [lotExp, setLotExp] = useState("");
  const [note, setNote] = useState("");
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [supplierBillNo, setSupplierBillNo] = useState("");
  const [busy, setBusy] = useState(false);
  const [cueFocus, setCueFocus] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cueRef, setCueRef] = useState<HTMLInputElement | null>(null);
  const [scanOpen, setScanOpen] = useState(false);

  useEffect(() => {
    if (prefillProductId && lines.length === 0) {
      const product = products.find((p) => p.id === prefillProductId);
      if (product) {
        const unitName = prefillUnit && product.units.some((u) => u.name === prefillUnit) ? prefillUnit : product.baseUnit;
        const key = `${product.id}-${Date.now().toString(36)}`;
        setLines([{ key, productId: product.id, name: product.name, category: product.category, retailPrice: "", unitName, quantity: String(prefillQty || ""), costTotal: "" }]);
        setErrors((prev) => ({ ...prev, [key]: "" }));
      }
    }
  }, [prefillProductId, prefillQty, prefillUnit, products, lines.length]);

  const term = cue.trim().toLowerCase();
  const alreadyAdded = useMemo(() => new Set(lines.filter((l) => l.productId).map((l) => l.productId!)), [lines]);
  const matches = useMemo(() => {
    if (!term) return [];
    return products
      .filter((p) => !alreadyAdded.has(p.id))
      .filter(
        (p) => p.name.toLowerCase().includes(term) || p.category.toLowerCase().includes(term) || (p.barcode ?? "").includes(term),
      )
      .slice(0, 6);
  }, [products, term, alreadyAdded]);

  const exactMatch = term.length > 0 && matches.some((m) => m.name.toLowerCase() === term);

  function onScanned(code: string) {
    const product = products.find((p) => (p.barcode ?? "").toLowerCase() === code.toLowerCase());
    if (product) {
      if (lines.some((l) => l.productId === product.id)) {
        toast.info(t(`${product.name} is already in the list.`, `${product.name} पहिले नै सूचीमा छ.`));
      } else {
        addProduct(product);
      }
    } else {
      toast.error(t(`No product has barcode ${code}.`, `${code} बारकोड भएको कुनै सामान छैन.`));
    }
    setScanOpen(false);
  }

  function unitOptionsFor(p: ProductCardData) {
    return [{ name: p.baseUnit, factor: 1 }, ...p.units.map((u) => ({ name: u.name, factor: u.factor }))];
  }

  function pushLine(line: ReceiveLine) {
    setLines((prev) => [...prev, line]);
    setCue("");
    setErrors((prev) => ({ ...prev, [line.key]: "" }));
    requestAnimationFrame(() => cueRef?.focus());
  }

  function addProduct(p: ProductCardData) {
    pushLine({ key: `${p.id}-${Date.now().toString(36)}`, productId: p.id, name: p.name, category: p.category, retailPrice: "", unitName: p.baseUnit, quantity: "", costTotal: "" });
  }

  function addNewProduct(name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    pushLine({ key: `new-${Date.now().toString(36)}`, productId: null, name: trimmed, category: "", retailPrice: "", unitName: "pcs", quantity: "", costTotal: "" });
  }

  function updateLine(key: string, patch: Partial<ReceiveLine>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setErrors((prev) => ({ ...prev, [key]: "" }));
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.key !== key));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function onCueKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (matches.length > 0) {
      addProduct(matches[0]);
    } else if (term) {
      addNewProduct(cue);
    }
  }

  /** After typing a count, hit Enter to jump straight back to the search box. */
  function onQtyKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      cueRef?.focus();
    }
  }

  async function submit() {
    const errs: Record<string, string> = {};
    for (const line of lines) {
      const parsed = parseInputNumber(line.quantity);
      if ("error" in parsed) errs[line.key] = parsed.error;
      else if (parsed.value <= 0) errs[line.key] = "Enter a quantity greater than zero.";
      // A brand-new product with no retail price would sell silently at Rs. 0
      // from the counter — demand a real price before it reaches the shelf.
      if (!line.productId) {
        const retail = parseInputNumber(line.retailPrice);
        if ("error" in retail) errs[line.key] = `Retail price: ${retail.error}`;
        else if (retail.value <= 0) errs[line.key] = "Enter a retail price greater than zero.";
      }
    }
    if (lotExp && lotMfg && lotExp < lotMfg) errs.lot = "Expiry cannot be before the manufacturing date.";
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    if (lines.length === 0) {
      toast.error(t("Add at least one item to receive.", "कम्तीमा एक सामान थप्नुहोस्."));
      return;
    }

    setBusy(true);
    try {
      const response = await receiveStock(
        lines.map((l) => ({
          name: l.name,
          productId: l.productId ?? undefined,
          category: l.category,
          retailPrice: l.productId ? undefined : num(l.retailPrice),
          quantity: num(l.quantity),
          unitName: l.productId ? l.unitName : undefined,
          costTotal: l.costTotal.trim() === "" ? undefined : num(l.costTotal),
        })),
        { manufacturingDate: lotMfg || null, expiryDate: lotExp || null, note: note || null, supplierId, supplierBillNo: supplierBillNo.trim() || null },
      );
      if (response.ok) {
        const newCount = response.data.newProducts;
        const supplier = suppliers.find((s) => s.id === supplierId);
        toast.success(
          `Logged ${lines.length} item${lines.length === 1 ? "" : "s"} on the shelf` +
            (supplier ? ` from ${supplier.name}` : "") +
            (newCount > 0 ? ` • ${newCount} new product${newCount === 1 ? "" : "s"} created` : "") +
            ".",
        );
        router.refresh();
        onClose();
      } else {
        toast.error(response.error);
      }
    } catch (error) {
      // A dropped connection used to leave the dialog with no word at all,
      // inviting a second press that would double-receive the delivery.
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const totalQty = lines.reduce((sum, l) => sum + num(l.quantity), 0);
  // What this delivery will add to the supplier's payable — only lines that
  // actually had a cost typed count toward it.
  const lotPayable = round2(lines.reduce((sum, l) => sum + num(l.costTotal), 0));
  const supplier = suppliers.find((s) => s.id === supplierId);

  return (
    <div>
      <Dialog open onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="flex max-h-[92vh] flex-col overflow-hidden sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("Receive stock", "स्टक भर्नुहोस्")}</DialogTitle>
            <DialogDescription>
              Everything that came in today, in one go — search each item or type its name, add the count, and hit Record
              at the end.
            </DialogDescription>
          </DialogHeader>

        <div className="relative">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
          <div className="relative">
            <Input
              ref={setCueRef}
              value={cue}
              onChange={(e) => {
                setCue(e.target.value);
                setCueFocus(true);
              }}
              onFocus={() => setCueFocus(true)}
              onKeyDown={onCueKeyDown}
              placeholder={t("Search a product, or type a new name…", "सामान खोज्नुहोस् वा नयाँ नाम टाइप गर्नुहोस्…")}
              className="pl-9 pr-12"
              autoFocus
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute top-1/2 right-2 -translate-y-1/2"
              onClick={() => setScanOpen(true)}
              aria-label={t("Scan barcode with camera", "क्यामेराले बारकोड स्क्यान")}
            >
              <ScanBarcode size={16} />
            </Button>
          </div>
          {cueFocus && cue.trim() !== "" && (
            <div className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-xl shadow-black/5">
              {matches.length > 0 &&
                matches.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      addProduct(p);
                      setCueFocus(false);
                    }}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent"
                  >
                    <span className="min-w-0 truncate font-medium">{p.name}</span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                      <span className="text-xs">{p.category}</span>
                      {p.stockQuantity <= 0 ? (
                        <Badge variant="destructive">Out</Badge>
                      ) : (
                        <span>
                          {formatQuantity(p.stockQuantity)} {p.baseUnit}
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              {!exactMatch && (
                <button
                  type="button"
                  onClick={() => {
                    addNewProduct(cue);
                    setCueFocus(false);
                  }}
                  className="flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-sm font-medium text-primary hover:bg-accent"
                >
                  <Plus size={14} /> Create “{cue.trim()}” as a new product
                </button>
              )}
            </div>
          )}
        </div>

        {lines.length > 0 && (
          <div className="scrollbar-none -mx-1 mt-1 max-h-[38vh] flex-1 space-y-2 overflow-y-auto px-1">
            {lines.map((line) => {
              const product = line.productId ? products.find((p) => p.id === line.productId) : undefined;
              const options = product ? unitOptionsFor(product) : [{ name: "pcs", factor: 1 }];
              const error = errors[line.key];
              return (
                <div key={line.key} className="rounded-lg border border-border bg-card p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap">
                    <div className="min-w-0 w-full sm:w-auto sm:flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{line.name}</p>
                      {product ? (
                        <p className="text-xs text-muted-foreground">
                          in stock {formatQuantity(product.stockQuantity)} {product.baseUnit}
                        </p>
                      ) : (
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          value={line.retailPrice}
                          onChange={(e) => updateLine(line.key, { retailPrice: e.target.value })}
                          placeholder={t("Retail price / pcs", "खुद्रा मूल्य / पिस")}
                          className="mt-1 h-8 w-40 text-xs"
                          aria-label={`Retail price for ${line.name}`}
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 ml-auto sm:ml-0">
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        inputMode="decimal"
                        value={line.quantity}
                        onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                        onKeyDown={onQtyKeyDown}
                        placeholder={t("Qty", "मात्रा")}
                        aria-label={`Quantity of ${line.name}`}
                        aria-invalid={!!error}
                        className="h-9 w-20 text-right"
                      />
                      {options.length === 1 ? (
                        <span className="w-14 shrink-0 text-center text-xs text-muted-foreground">{line.unitName}</span>
                      ) : (
                        <Select value={line.unitName} onValueChange={(v) => v && updateLine(line.key, { unitName: v })}>
                          <SelectTrigger className="h-9 w-[84px]" aria-label={`Unit for ${line.name}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {options.map((o) => (
                              <SelectItem key={o.name} value={o.name}>
                                {o.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        value={line.costTotal}
                        onChange={(e) => updateLine(line.key, { costTotal: e.target.value })}
                        placeholder={t("Cost Rs.", "लागत रु.")}
                        aria-label={`Total cost for ${line.name}`}
                        className="h-9 w-24 text-right font-mono text-xs"
                      />
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${line.name}`}
                        onClick={() => removeLine(line.key)}
                        className="hover:text-red-600"
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                  {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
                </div>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
          <FormField
            label={t("Supplier", "सप्लायर")}
            hint={
              supplier
                ? lotPayable > 0
                  ? `Adds ${formatNPR(lotPayable)} to what you owe ${supplier.name}.`
                  : "Enter a cost on any line to build the payable."
                : "Optional — who this delivery came from."
            }
          >
            <SupplierPicker
              suppliers={suppliers}
              selectedId={supplierId}
              onSelect={setSupplierId}
              onSupplierCreated={onSupplierCreated}
              label={t("No supplier", "सप्लायर छैन")}
            />
          </FormField>
          <FormField label={t("Bill number", "बिल नं.")} htmlFor="lot-bill" hint={t("The vendor's own invoice number for this delivery.", "यो डेलिभरीको बिक्रेताकै बिल नम्बर.")}>
            <Input
              id="lot-bill"
              value={supplierBillNo}
              onChange={(e) => setSupplierBillNo(e.target.value)}
              placeholder="Optional"
              disabled={!supplierId}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <FormField label={t("Manufactured on", "उत्पादन मिति")}>
            <Input type="date" value={lotMfg} onChange={(e) => setLotMfg(e.target.value)} />
          </FormField>
          <FormField label={t("Expires on", "म्याद सकिने")} error={errors.lot}>
            <Input
              type="date"
              value={lotExp}
              onChange={(e) => {
                setLotExp(e.target.value);
                setErrors((prev) => ({ ...prev, lot: "" }));
              }}
              aria-invalid={!!errors.lot}
            />
          </FormField>
          <FormField label={t("Note", "कैफियत")} className="col-span-2 sm:col-span-2">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
          </FormField>
        </div>

        <DialogFooter>
          <p className="mr-auto text-xs text-muted-foreground">
            {lines.length} item{lines.length === 1 ? "" : "s"}
            {totalQty > 0 ? ` • ${formatQuantity(round2(totalQty))} counted` : ""}
          </p>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || lines.length === 0}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />}
            Record {lines.length > 0 ? `${lines.length} item${lines.length === 1 ? "" : "s"}` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
      <ScanDialog open={scanOpen} onOpenChange={setScanOpen} onDetected={onScanned} />
    </div>
  );
}

/* ------------------------------------------------------------------ */

/**
 * Shelf-label sheet geometry, in millimetres, for the label stock the shop
 * actually has on the roll. Type sizes scale with the label so a small label
 * doesn't end up with the name spilling out of it.
 */
type LabelSizeKey = "50x25" | "38x25" | "72x32";
const LABEL_SIZES: Record<LabelSizeKey, {
  label: string; w: number; h: number; qr: number;
  fontSize: number; nameFont: number; priceFont: number; barcodeFont: number;
}> = {
  "50x25": { label: "50 × 25 mm (standard shelf labels)", w: 50, h: 25, qr: 15, fontSize: 9, nameFont: 10, priceFont: 9, barcodeFont: 8 },
  "38x25": { label: "38 × 25 mm (small / price tickets)", w: 38, h: 25, qr: 13, fontSize: 8, nameFont: 9, priceFont: 8, barcodeFont: 7 },
  "72x32": { label: "72 × 32 mm (wide, with room for a big QR)", w: 72, h: 32, qr: 20, fontSize: 10, nameFont: 11, priceFont: 10, barcodeFont: 9 },
};

/** Product names and barcodes are typed or scanned, and land in a document we
 *  write ourselves — so they get escaped rather than trusted as markup. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] as string
  ));
}

/** Printable label sheet for thermal label printers (80mm/58mm). */
function PrintLabelsDialog({ products, onClose }: { products: ProductCardData[]; onClose: () => void }) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<"all" | "no-barcode" | "low-stock">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [copies, setCopies] = useState<number>(1);
  const [sizeKey, setSizeKey] = useState<LabelSizeKey>("50x25");
  const size = LABEL_SIZES[sizeKey];

  const query = searchQuery.trim().toLowerCase();
  const filtered = products.filter((p) => {
    if (filter === "no-barcode" && p.barcode) return false;
    if (filter === "low-stock" && p.stockQuantity > p.lowStockAt) return false;
    if (query) {
      const matchName = p.name.toLowerCase().includes(query);
      const matchCat = p.category.toLowerCase().includes(query);
      const matchBar = (p.barcode ?? "").toLowerCase().includes(query);
      if (!matchName && !matchCat && !matchBar) return false;
    }
    return true;
  });

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  // "Select all" reads the visible set, not the selection size — size equal to
  // the filtered count used to lie once the filter changed (hidden products
  // stayed selected, and the label showed the wrong state).
  const allVisibleSelected = filtered.length > 0 && filtered.every((p) => selected.has(p.id));

  function selectAll() {
    if (allVisibleSelected) {
      setSelected((prev) => {
        const next = new Set(prev);
        for (const p of filtered) next.delete(p.id);
        return next;
      });
    } else {
      setSelected((prev) => {
        const next = new Set(prev);
        for (const p of filtered) next.add(p.id);
        return next;
      });
    }
  }

  const totalLabelCount = selected.size * copies;

  async function print() {
    if (selected.size === 0) {
      toast.error(t("Select at least one product.", "कम्तीमा एक सामान छान्नुहोस्."));
      return;
    }
    const printProducts = products.filter((p) => selected.has(p.id));
    const itemsWithQr = await Promise.all(
      printProducts.map(async (p) => {
        const qrData = JSON.stringify({ n: p.name, c: p.category, b: p.barcode, r: p.retailPrice, u: p.baseUnit });
        try {
          const dataUrl = await QRCode.toDataURL(qrData, { width: 96, margin: 1 });
          return { ...p, qrDataUrl: dataUrl };
        } catch {
          return { ...p, qrDataUrl: "" };
        }
      }),
    );
    const html = renderLabels(itemsWithQr);
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error(t("Popup blocked — allow popups for this site.", "पपअप रोकियो — यो साइटका लागि अनुमति दिनुहोस्."));
      return;
    }
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Print labels", "लेबल छाप्नुहोस्")}</DialogTitle>
          <DialogDescription>
            {t(
              "Select products to print QR labels for, then pick the size of the label stock on your roll.",
              "क्युआर कोडसहित लेबल छाप्न सामान छान्नुहोस् र रोलको साइज रोज्नुहोस्."
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            <Select value={filter} onValueChange={(v) => v && setFilter(v as typeof filter)}>
              <SelectTrigger className="w-full coarse:min-h-10" aria-label={t("Filter products", "सामान छान्नुहोस्")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("All products", "सबै सामान")}</SelectItem>
                <SelectItem value="no-barcode">{t("Missing barcode", "बारकोड नभएको")}</SelectItem>
                <SelectItem value="low-stock">{t("Low / out of stock", "कम वा सकिएको स्टक")}</SelectItem>
              </SelectContent>
            </Select>

            <Select value={sizeKey} onValueChange={(v) => v && setSizeKey(v as LabelSizeKey)}>
              <SelectTrigger className="w-full coarse:min-h-10" aria-label={t("Label size", "लेबल साइज")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(LABEL_SIZES) as LabelSizeKey[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {LABEL_SIZES[key].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Quick search input */}
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("Filter by name, category, or barcode…", "नाम, वर्ग वा बारकोडबाट खोज्नुहोस्…")}
              aria-label={t("Filter label products", "लेबलका सामान खोज्नुहोस्")}
              className="h-9 pl-9 pr-8 text-sm coarse:h-10"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-muted-foreground hover:text-foreground"
                aria-label={t("Clear search", "खोजी खाली गर्नुहोस्")}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Copies preset selector */}
          <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-xs">
            <span className="font-semibold text-foreground">
              {t("Copies per product:", "प्रति सामान कति प्रति:")}
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 5].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setCopies(count)}
                  className={cn(
                    "rounded px-2.5 py-1 text-xs font-bold transition-colors coarse:min-h-8 coarse:min-w-8",
                    copies === count
                      ? "bg-foreground text-background shadow-xs"
                      : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                  )}
                >
                  {count}×
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto space-y-1.5 rounded-lg border border-border/50 p-1">
            {filtered.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                {t("No products match the filter.", "कुनै सामान भेटिएन.")}
              </p>
            ) : (
              filtered.map((p) => {
                const isChecked = selected.has(p.id);
                return (
                  <label
                    key={p.id}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-md px-3 py-2 cursor-pointer transition-colors coarse:min-h-11",
                      isChecked ? "bg-primary/5 border border-primary/30" : "hover:bg-muted/50 border border-transparent"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggle(p.id)}
                        className="h-4 w-4 rounded border-border accent-eager-green coarse:h-5 coarse:w-5"
                      />
                      <div className="min-w-0 truncate">
                        <p className="font-medium text-sm truncate">{p.name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {p.category} • {p.barcode ? <span className="font-mono">{p.barcode}</span> : <span className="text-amber-600">{t("No barcode", "बारकोड छैन")}</span>}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-foreground">{formatNPR(p.retailPrice)}</span>
                      <Badge variant={p.stockQuantity <= 0 ? "destructive" : p.stockQuantity <= p.lowStockAt ? "warning" : "default"}>
                        {formatQuantity(p.stockQuantity)} {p.baseUnit}
                      </Badge>
                    </div>
                  </label>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {t(`${selected.size} selected (${totalLabelCount} labels)`, `${selected.size} छानियो (जम्मा ${totalLabelCount} लेबल)`)}
              {selected.size > filtered.length && ` • ${selected.size - filtered.length} ${t("outside filter", "फिल्टर बाहिर")}`}
            </span>
            <Button variant="ghost" size="sm" onClick={selectAll} className="h-8 text-xs">
              {allVisibleSelected ? t("Deselect all", "सबै हटाउनुहोस्") : t("Select all", "सबै छान्नुहोस्")}
            </Button>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onClose} className="coarse:min-h-10">
            {t("Cancel", "रद्द गर्नुहोस्")}
          </Button>
          <Button onClick={print} disabled={selected.size === 0} className="coarse:min-h-10">
            <Printer /> {t(`Print ${totalLabelCount} label${totalLabelCount === 1 ? "" : "s"}`, `${totalLabelCount} वटा लेबल छाप्नुहोस्`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  function renderLabels(items: (ProductCardData & { qrDataUrl: string })[]) {
    const duplicatedItems: (ProductCardData & { qrDataUrl: string })[] = [];
    for (const item of items) {
      for (let c = 0; c < copies; c++) {
        duplicatedItems.push(item);
      }
    }
    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Labels</title>
  <style>
    @page { margin: 0; size: auto; }
    body { margin: 0; padding: 4mm; font-family: monospace; font-size: ${size.fontSize}px; }
    .label { page-break-inside: avoid; width: ${size.w}mm; height: ${size.h}mm; border: 1px solid #ddd; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; margin-bottom: 2mm; margin-right: 2mm; }
    .qr { width: ${size.qr}mm; height: ${size.qr}mm; object-fit: contain; }
    .name { font-weight: bold; font-size: ${size.nameFont}px; text-align: center; max-width: ${size.w - 4}mm; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .price { font-size: ${size.priceFont}px; color: #333; }
    .barcode { font-family: monospace; font-size: ${size.barcodeFont}px; letter-spacing: 1px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  ${duplicatedItems
    .map(
      (p) => `
      <div class="label">
        ${p.qrDataUrl ? `<img class="qr" src="${p.qrDataUrl}" alt="QR" />` : ""}
        <div class="name">${escapeHtml(p.name)}</div>
        <div class="price">${escapeHtml(formatNPR(p.retailPrice))}/${escapeHtml(p.baseUnit)}</div>
        ${p.barcode ? `<div class="barcode">${escapeHtml(p.barcode)}</div>` : ""}
      </div>`,
    )
    .join("")}
</body>
</html>`;
  }
}
