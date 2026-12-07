"use client";

import { HorizontalScroll } from "@/components/horizontal-scroll";

import { purchasingUnits, preferredPurchasingUnit, requiresWholeQuantity } from "@/lib/selling-units";
import { NativeSelect } from "@/components/ui/native-select";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  Boxes,
  ClipboardCheck,
  Copy,
  ExternalLink,
  MessageCircle,
  PackagePlus,
  Phone,
  Printer,
  Search,
  Truck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { whatsappLink } from "@/lib/statement";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Chip, Segmented, SegmentedItem } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { useShopProfile } from "@/components/shop-profile";
import { formatDate, formatDateTime, formatQuantity, round2 } from "@/lib/format";
import type { ProductCardData } from "@/lib/types";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useLanguage } from "@/components/language";
import { getCategoryTheme } from "@/lib/category-colors";
import { cn } from "@/lib/utils";
import dynamic from "next/dynamic";
import { saveSupplierOrder } from "@/actions/supplier-order-actions";
import { newOperationId } from "@/lib/operation-id";

const SupplierPicker = dynamic(() => import("@/app/supplier-picker"), {
  loading: SupplierPickerLoading,
});

function SupplierPickerLoading() {
  const { t } = useLanguage();
  return <p role="status" className="py-2 text-sm text-ink-muted">{t("Loading suppliers…", "सप्लायर लोड हुँदै…")}</p>;
}

const LEAD_TIME_DAYS = 7;

type VelocityMap = Map<string, number>;

type SupplierInfo = {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
};

type OrderLine = { p: ProductCardData; daily: number; suggest: number };

type SupplierGroup = {
  supplierId: string;
  supplierName: string;
  supplierPhone: string | null;
  items: OrderLine[];
};

function orderQuantityLabel(line: OrderLine) {
  const unit = "orderUnit" in line ? (line as OrderLine & { orderUnit: { name: string; factor: number } }).orderUnit : preferredPurchasingUnit(line.p);
  const quantity = line.suggest / unit.factor;
  return `${formatQuantity(requiresWholeQuantity(unit.name) ? Math.ceil(quantity - 1e-9) : quantity)} ${unit.name}`;
}

export default function ReorderClient({
  products,
  velocity,
  suppliers = [],
  productSupplierMap = {},
  onOrder,
}: {
  products: ProductCardData[];
  velocity: VelocityMap;
  suppliers?: SupplierInfo[];
  productSupplierMap?: Record<string, string>;
  onOrder: Record<string, number>;
}) {
  const shop = useShopProfile();
  const { lang, t } = useLanguage();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [reorderOnly, setReorderOnly] = useState(true);
  const [viewMode, setViewMode] = useState<"by-supplier" | "all">("by-supplier");
  const [severity, setSeverity] = useState<"all" | "out" | "low">("all");
  const [category, setCategory] = useState<string>("all");
  const [printing, setPrinting] = useState<OrderLine[] | null>(null);
  const [printingGroup, setPrintingGroup] = useState<SupplierGroup | null>(null);
  const emptyOrder = { review: null as { id: string; items: OrderLine[] } | null,
    supplierId: null as string | null, quantities: {} as Record<string, string> };
  const orderDraft = useEntryDraft<typeof emptyOrder & { unitNames?: Record<string, string> }>("supplier-order", emptyOrder);
  const { review, supplierId, quantities } = orderDraft.value;
  const [reviewOpen, setReviewOpen] = useState(false);
  const [addedSuppliers, setAddedSuppliers] = useState<SupplierInfo[]>([]);
  const [saving, setSaving] = useState(false);
  const cleanupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort();
  }, [products]);

  const term = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (severity === "out" && p.stockQuantity > 0) return false;
      if (severity === "low" && (p.stockQuantity <= 0 || p.stockQuantity > p.lowStockAt)) return false;
      return term
        ? p.name.toLowerCase().includes(term) ||
            p.category.toLowerCase().includes(term) ||
            (p.barcode ?? "").includes(term)
        : true;
    });
  }, [products, term, category, severity]);

  const outCount = products.filter((p) => p.stockQuantity <= 0).length;
  const lowCount = products.filter((p) => p.stockQuantity > 0 && p.stockQuantity <= p.lowStockAt).length;

  /**
   * How much to order: with observed sales and stock-out history, cover a 7-day lead time past what's
   * on the shelf. Without any, fall back to refilling up to the alert level.
   */
  // useCallback rather than a plain function: the memos below depend on it, and
  // a fresh identity every render would recompute the whole reorder list each time.
  const suggestedOrder = useCallback((product: ProductCardData): number => {
    const daily = (velocity.get(product.id) ?? 0) / 30;
    const byVelocity = Math.ceil(daily * LEAD_TIME_DAYS) - product.stockQuantity;
    const refillToAlert = Math.ceil(product.lowStockAt) - product.stockQuantity;
    return Math.max(0, round2(Math.max(byVelocity, refillToAlert) - (onOrder[product.id] ?? 0)));
  }, [velocity, onOrder]);

  useEffect(() => {
    if (!printing && !printingGroup) return;
    document.body.classList.add("print-sheet");
    function finish() {
      setPrinting(null);
      setPrintingGroup(null);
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
  }, [printing, printingGroup]);

  const reorderList = useMemo(() => {
    return filtered
      .map((p) => ({
        p,
        daily: (velocity.get(p.id) ?? 0) / 30,
        suggest: suggestedOrder(p),
      }))
      .filter((item) => item.suggest > 0);
  }, [filtered, velocity, suggestedOrder]);

  const itemsToDisplay = useMemo(() => {
    if (reorderOnly) return reorderList;
    return filtered.map((p) => ({
      p,
      daily: (velocity.get(p.id) ?? 0) / 30,
      suggest: suggestedOrder(p),
    }));
  }, [filtered, velocity, reorderOnly, reorderList, suggestedOrder]);

  // Group items by supplier
  const supplierGroups = useMemo<SupplierGroup[]>(() => {
    const map = new Map<string, SupplierGroup>();
    const supplierLookup = new Map(suppliers.map((s) => [s.id, s]));

    for (const item of itemsToDisplay) {
      const supplierId = productSupplierMap[item.p.id] || "unassigned";
      let group = map.get(supplierId);
      if (!group) {
        const supp = supplierLookup.get(supplierId);
        group = {
          supplierId,
          supplierName: supp
            ? supp.name
            : lang === "ne"
              ? "प्रत्यक्ष / अन्य आपूर्तिकर्ता"
              : "Direct / General Suppliers",
          supplierPhone: supp?.phone || null,
          items: [],
        };
        map.set(supplierId, group);
      }
      group.items.push(item);
    }

    // Sort: assigned suppliers first by name, unassigned last
    return Array.from(map.values()).sort((a, b) => {
      if (a.supplierId === "unassigned") return 1;
      if (b.supplierId === "unassigned") return -1;
      return a.supplierName.localeCompare(b.supplierName);
    });
  }, [itemsToDisplay, productSupplierMap, suppliers, lang]);

  const reviewedItems = (review?.items ?? []).map((line) => {
    const choices = purchasingUnits(line.p);
    const orderUnit = choices.find((unit) => unit.name === orderDraft.value.unitNames?.[line.p.id]) ?? preferredPurchasingUnit(line.p);
    const suggestedPacks = line.suggest / orderUnit.factor;
    const raw = quantities[line.p.id] ?? String(requiresWholeQuantity(orderUnit.name) ? Math.ceil(suggestedPacks) : round2(suggestedPacks));
    const amount = Number(raw);
    return {
      ...line,
      raw,
      orderUnit,
      orderQuantity: amount,
      valid: raw.trim() !== "" && Number.isFinite(amount) && amount >= 0 && (amount === 0 || choices.length > 0) && (!requiresWholeQuantity(orderUnit.name) || Number.isSafeInteger(amount)) && Number.isFinite(round2(amount * orderUnit.factor)),
      suggest: round2(amount * orderUnit.factor),
    };
  });
  const orderItems = reviewedItems.filter((item) => item.valid && item.suggest > 0);
  const orderReady = orderItems.length > 0 && reviewedItems.every((item) => item.valid);
  const supplierOptions = [...suppliers, ...addedSuppliers.filter((added) => !suppliers.some((supplier) => supplier.id === added.id))];
  const selectedSupplier = supplierOptions.find((supplier) => supplier.id === supplierId);
  const orderText = [
    `${shop.name} · ${t("Purchase order", "खरिद अर्डर")} · ${formatDate(new Date())}`,
    ...(selectedSupplier ? [selectedSupplier.name] : []),
    ...orderItems.map((item, index) => `${index + 1}. ${item.p.name} — ${formatQuantity(item.orderQuantity)} ${item.orderUnit.name}`),
  ].join("\n");
  const shareUrl = whatsappLink(selectedSupplier?.phone, orderText) ?? `https://wa.me/?text=${encodeURIComponent(orderText)}`;

  function openReview(items: OrderLine[], supplier?: SupplierGroup) {
    orderDraft.update({ quantities: {}, supplierId: supplier?.supplierId === "unassigned" ? null : supplier?.supplierId ?? null,
      review: { id: newOperationId(), items } });
    setReviewOpen(true);
  }

  async function recordOrder() {
    if (saving || !review || !orderReady || !selectedSupplier) return;
    setSaving(true);
    try {
      const result = await saveSupplierOrder({
        id: review.id,
        supplierId: selectedSupplier.id,
        lines: orderItems.map(({ p, orderQuantity, orderUnit }) => ({ productId: p.id, quantity: orderQuantity, unitName: orderUnit.name, unitFactor: orderUnit.factor })),
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      orderDraft.clear(emptyOrder);
      setReviewOpen(false);
      toast.success(t("Order saved. Receive stock when it arrives.", "अर्डर सुरक्षित भयो। सामान आएपछि स्टक थप्नुहोस्।"));
      router.push("/reorder/orders");
    } catch {
      toast.error(t("Couldn’t confirm the save. Retry from this review.", "अर्डर सुरक्षित भएको पुष्टि भएन। यही समीक्षाबाट फेरि प्रयास गर्नुहोस्।"));
    } finally {
      setSaving(false);
    }
  }

  function printReviewedOrder() {
    if (!orderReady) return;
    if (selectedSupplier) setPrintingGroup({
      supplierId: selectedSupplier.id, supplierName: selectedSupplier.name, supplierPhone: selectedSupplier.phone, items: orderItems,
    });
    else setPrinting(orderItems);
  }

  async function copyOrder() {
    if (!orderReady) return;
    try {
      await navigator.clipboard.writeText(orderText);
      toast.success(t("Order copied.", "अर्डर कपी भयो।"));
    } catch {
      toast.error(t("Couldn’t copy the order. You can still print it.", "अर्डर कपी गर्न सकिएन। छाप्न सक्नुहुन्छ।"));
    }
  }

  function itemActions(product: ProductCardData) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {onOrder[product.id] > 0 ? (
          <Link href="/reorder/orders" className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border px-3 text-xs font-semibold hover:bg-brand-soft">
            <Truck size={14} /> {t("View supplier orders", "सप्लायर अर्डर हेर्नुहोस्")}
          </Link>
        ) : (
          <Button size="sm" variant="outline" onClick={() => router.push(`/bills?record=1&product=${encodeURIComponent(product.id)}&from=reorder`)}>
            <PackagePlus size={14} /> {t("Receive stock", "स्टक थप्नुहोस्")}
          </Button>
        )}
        <Link
          href={`/inventory?search=${encodeURIComponent(product.name)}&returnTo=/reorder`}
          prefetch={false}
          aria-label={t(`View ${product.name} in stock`, `${product.name} को स्टक हेर्नुहोस्`)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-muted hover:bg-brand-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ExternalLink size={14} />
        </Link>
      </div>
    );
  }

  const orderedGroups = viewMode === "by-supplier"
    ? supplierGroups
    : [{ supplierId: "all", supplierName: "", supplierPhone: null, items: itemsToDisplay }];
  let remaining = visibleLimit;
  const displayGroups = orderedGroups.map((group) => {
    const visibleItems = group.items.slice(0, Math.max(0, remaining));
    remaining -= visibleItems.length;
    return { ...group, visibleItems };
  }).filter((group) => group.visibleItems.length > 0);
  const visibleCount = Math.min(visibleLimit, itemsToDisplay.length);

  function resetFilters() {
    setQuery("");
    setCategory("all");
    setSeverity("all");
    setVisibleLimit(60);
    searchRef.current?.focus();
  }

  return (
    <div className="space-y-6">

      <PageHeader
        title={t("Plan a reorder", "पुनः अर्डर योजना")}
        subtitle={
          lang === "ne"
            ? "कम स्टक भएका सामान र आपूर्तिकर्ता अनुसार WhatsApp अर्डर सूची।"
            : "Use this if you want to plan orders in advance. When goods arrive, record the supplier bill in Purchases."
        }
        icon={<Boxes className="h-5 w-5 text-brand-ink" />}
        actions={
          <Button disabled={reorderList.length === 0} onClick={() => openReview(reorderList)}>
            <ClipboardCheck size={16} /> {t("Review order", "अर्डर समीक्षा")} ({reorderList.length})
          </Button>
        }
      />
      {(orderDraft.saved?.review || review) && !reviewOpen && (
        <Button variant="outline" onClick={() => { if (orderDraft.saved) orderDraft.resume(); setReviewOpen(true); }}>
          {t("Continue order draft", "अर्डर मस्यौदा जारी राख्नुहोस्")}
        </Button>
      )}

      {/* ── SEARCH & CONTROLS STRIP ── */}
      <div className="flex flex-col gap-3 rounded-[24px] border border-border bg-surface p-3 sm:p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative min-w-0 basis-56 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
            <Input
              ref={searchRef}
              type="text"
              aria-label={t("Search products to reorder", "अर्डर गर्ने सामान खोज्नुहोस्")}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setVisibleLimit(60); }}
              placeholder={t("Search products to reorder…", "अर्डर गर्ने सामान खोज्नुहोस्…")}
              className="pl-10 pr-12"
            />
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("Clear search", "खोजी खाली गर्नुहोस्")}
                onClick={() => { setQuery(""); setVisibleLimit(60); searchRef.current?.focus(); }}
                className="absolute right-0 top-1/2 -translate-y-1/2"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          <Segmented aria-label={t("Reorder view", "अर्डर दृश्य")}>
            <SegmentedItem checked={viewMode === "by-supplier"} onClick={() => { setViewMode("by-supplier"); setVisibleLimit(60); }}>
              <Truck /> {t("By Supplier", "आपूर्तिकर्ता अनुसार")}
            </SegmentedItem>
            <SegmentedItem checked={viewMode === "all"} onClick={() => { setViewMode("all"); setVisibleLimit(60); }}>
              {t("All Items", "एकमुष्ट सूची")}
            </SegmentedItem>
          </Segmented>

          {/* Reorder Threshold Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip pressed={reorderOnly} onClick={() => { setReorderOnly(true); setVisibleLimit(60); }}>
              {lang === "ne" ? "अर्डर चाहिने" : "Needs Reorder"} ({reorderList.length})
            </Chip>
            <Chip pressed={!reorderOnly} onClick={() => { setReorderOnly(false); setVisibleLimit(60); }}>
              {lang === "ne" ? "सबै कम/सकिएको" : "All Low/Out"} ({filtered.length})
            </Chip>
          </div>

          <div className="flex items-center gap-1.5">
            <Chip pressed={severity === "out"} tone="danger"
              onClick={() => { setSeverity((prev) => prev === "out" ? "all" : "out"); setVisibleLimit(60); }}>
              {t("Out:", "सकिएको:")} {outCount}
            </Chip>
            <Chip pressed={severity === "low"}
              onClick={() => { setSeverity((prev) => prev === "low" ? "all" : "low"); setVisibleLimit(60); }}>
              {t("Low:", "कम:")} {lowCount}
            </Chip>
          </div>
        </div>

        {categories.length > 1 && (
          <HorizontalScroll>
            <Chip pressed={category === "all"} className="shrink-0"
              onClick={() => { setCategory("all"); setVisibleLimit(60); }}>
              {t("All categories", "सबै वर्ग")}
            </Chip>
            {categories.map((cat) => (
              <Chip key={cat} pressed={category === cat} className="shrink-0"
                onClick={() => { setCategory((prev) => prev === cat ? "all" : cat); setVisibleLimit(60); }}>
                {cat}
              </Chip>
            ))}
          </HorizontalScroll>
        )}
      </div>

      {/* ── CONTENT VIEW ── */}
      {itemsToDisplay.length === 0 ? (
        <EmptyState
          icon={<Boxes className="h-8 w-8 text-ink-muted" />}
          title={
            products.length === 0
              ? t("No low or out-of-stock products", "कम वा सकिएको स्टक छैन")
              : filtered.length === 0
                ? t("No products match these filters", "यी फिल्टरमा कुनै सामान मिलेन")
                : t("No suggested orders", "अर्डरको सुझाव छैन")
          }
          description={
            products.length === 0
              ? t("Products appear here when they reach their low-stock threshold.", "स्टक चेतावनी सीमामा पुगेका सामान यहाँ देखिन्छन्।")
              : filtered.length === 0
                ? t("Try another search or clear the filters.", "अर्को शब्द खोज्नुहोस् वा फिल्टर हटाउनुहोस्।")
                : filtered.some((product) => onOrder[product.id] > 0)
                  ? t("Open supplier orders already cover the suggested quantities. Switch to All Low/Out to see what’s due.", "खुला सप्लायर अर्डरले सुझाइएको मात्रा पुग्छ। आउन बाँकी हेर्न सबै कम/सकिएको छान्नुहोस्।")
                  : t("Switch to All Low/Out to see the other products.", "अरू सामान हेर्न सबै कम/सकिएको छान्नुहोस्।")
          }
          className="mt-4"
        >
          {(query || category !== "all" || severity !== "all") && (
            <Button
              variant="outline"
              size="sm"
              onClick={resetFilters}
              className="mt-2 rounded-full"
            >
              {lang === "ne" ? "फिल्टर खाली गर्नुहोस्" : "Clear filters"}
            </Button>
          )}
          {filtered.length > 0 && reorderOnly && (
            <Button variant="outline" onClick={() => { setReorderOnly(false); setVisibleLimit(60); }}>
              {t("Show all low-stock products", "सबै कम स्टकका सामान देखाउनुहोस्")}
            </Button>
          )}
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {displayGroups.map((group) => {
            const candidates = group.items.filter((item) => item.suggest > 0);
            return (
              <div
                key={group.supplierId}
                className="overflow-hidden rounded-[24px] border border-border bg-surface shadow-2xs transition-colors hover:border-brand/30"
              >
                {viewMode === "by-supplier" && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted/40 p-4 sm:px-6">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand/10 text-brand-ink">
                        <Truck className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-heading text-sm sm:text-base font-bold text-ink">
                            {group.supplierName}
                          </h3>
                          <Badge variant="outline" className="rounded-full font-mono text-xs">
                            {group.items.length} {lang === "ne" ? "सामान" : group.items.length === 1 ? "item" : "items"}
                          </Badge>
                        </div>
                        {group.supplierPhone && (
                          <p className="mt-0.5 flex items-center gap-1.5 font-mono text-xs text-ink-muted">
                            <Phone className="h-3 w-3" />
                            <span>{group.supplierPhone}</span>
                          </p>
                )}
                    </div>
                  </div>

                  <Button
                    variant="outline"
                    disabled={candidates.length === 0}
                    onClick={() => openReview(candidates, group)}
                  >
                    <ClipboardCheck size={16} />
                    {t("Review supplier order", "सप्लायर अर्डर समीक्षा")}
                  </Button>
                </div>

                )}

                <ul className="divide-y divide-border md:hidden" aria-label={group.supplierName || t("Products to reorder", "पुनः अर्डरका सामान")}>
                  {group.visibleItems.map(({ p, suggest }) => (
                    <li key={p.id} className="space-y-2 p-3">
                      <h3 className="font-semibold text-ink [overflow-wrap:anywhere]">{p.name}</h3>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
                        <span>{t("On hand", "मौज्दात")} {formatQuantity(p.stockQuantity)} {p.baseUnit}</span>
                        {onOrder[p.id] > 0 && <span>{t("On order", "अर्डरमा")} {formatQuantity(onOrder[p.id])} {p.baseUnit}</span>}
                        <span>{t("Suggested", "सुझाव")} {orderQuantityLabel({ p, suggest, daily: 0 })}</span>
                      </div>
                      {itemActions(p)}
                    </li>
                  ))}
                </ul>
                {/* Items Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table aria-label={t(`Reorder products — ${group.supplierName || "All items"}`, `अर्डरका सामान — ${group.supplierName || "सबै"}`)} className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border/80 bg-surface-muted/20 text-xs font-bold text-ink-muted uppercase tracking-wider">
                        <th className="px-4 py-2.5 sm:px-6">{lang === "ne" ? "सामान" : "Product"}</th>
                        <th className="px-3 py-2.5 text-right">{lang === "ne" ? "हालको स्टक" : "Current Stock"}</th>
                        <th className="px-3 py-2.5 text-right">{lang === "ne" ? "चेतावनी तह" : "Low Alert"}</th>
                        <th className="px-3 py-2.5 text-right">{lang === "ne" ? "दैनिक बिक्री" : "Daily Avg"}</th>
                        <th className="px-4 py-2.5 text-right font-bold sm:px-6">{lang === "ne" ? "सुझाव अर्डर" : "Suggested Qty"}</th>
                        <th className="px-4 py-2.5 text-right sm:px-6">{lang === "ne" ? "कार्य" : "Action"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {group.visibleItems.map(({ p, daily, suggest }) => {
                        const out = p.stockQuantity <= 0;
                        const low = !out && p.stockQuantity <= p.lowStockAt;
                        const theme = getCategoryTheme(p.category);

                        return (
                          <tr key={p.id} className="hover:bg-brand-soft transition-colors">
                            <td className="px-4 py-3 sm:px-6">
                              <div className="flex items-center gap-2.5">
                                {p.imageUrl ? (
                                  <img
                                    src={p.imageUrl}
                                    alt={p.name}
                                    className="h-9 w-9 rounded-xl object-cover border border-border shadow-2xs shrink-0"
                                  />
                                ) : (
                                  <div
                                    className={cn(
                                      "flex h-9 w-9 items-center justify-center rounded-xl border shrink-0 text-xs font-bold",
                                      theme.bg,
                                      theme.border
                                    )}
                                  >
                                    <span className={cn("h-2 w-2 rounded-full", theme.dot)} />
                                  </div>
                                )}
                                <div>
                                  <p className="font-heading font-bold text-ink">{p.name}</p>
                                  <p className="text-xs text-ink-muted">
                                    {p.category} {p.barcode ? `· #${p.barcode}` : ""}
                                  </p>
                                  {onOrder[p.id] > 0 && <p className="text-xs text-ink-muted">{t("On order", "अर्डरमा")} {formatQuantity(onOrder[p.id])} {p.baseUnit}</p>}
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right">
                              <div className="flex items-center justify-end gap-1.5 font-mono font-bold">
                                <span>
                                  {formatQuantity(p.stockQuantity)} {p.baseUnit}
                                </span>
                                {out ? (
                                  <StatusPill status="OUT_OF_STOCK" withDot={false} />
                                ) : low ? (
                                  <StatusPill status="LOW_STOCK" withDot={false} />
                                ) : null}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-ink-muted">
                              {formatQuantity(p.lowStockAt)} {p.baseUnit}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-ink-muted">
                              {daily > 0 ? `${formatQuantity(round2(daily))}/day` : "—"}
                            </td>
                            <td className="px-4 py-3 text-right sm:px-6">
                              {suggest > 0 ? (
                                <span className="inline-flex rounded-full bg-status-success-bg px-2.5 py-1 font-mono text-xs font-bold text-status-success-text shadow-2xs">
                                  {orderQuantityLabel({ p, suggest, daily })}
                                </span>
                              ) : (
                                <span className="text-ink-muted">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right sm:px-6">
                              {itemActions(p)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>

      )}

      {itemsToDisplay.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-sm text-ink-muted">
            {t(`Showing ${visibleCount} of ${itemsToDisplay.length} products`, `${itemsToDisplay.length} मध्ये ${visibleCount} सामान देखाइएको`)}
          </p>
          {visibleCount < itemsToDisplay.length && (
            <Button variant="outline" onClick={() => setVisibleLimit((limit) => limit + 60)}>
              {t(`Show more products (${itemsToDisplay.length - visibleCount} remaining)`, `थप सामान देखाउनुहोस् (${itemsToDisplay.length - visibleCount} बाँकी)`)}
            </Button>
          )}
        </div>
      )}

      {/* ── Portalled A4 print sheet ─────────────────────────────────── */}
      {printing &&
        typeof document !== "undefined" &&
        createPortal(
          <div id="print-sheet" className="hidden font-sans text-paper-ink print:block">
            <div className="flex items-start justify-between border-b pb-4">
              <div>
                <h1 className="text-xl font-bold tracking-tight">{shop.name}</h1>
                <p className="text-xs text-paper-ink/70">{shop.address}</p>
                <h2 className="mt-2 text-base font-bold">Stock Reorder Sheet (सामान अर्डर फारम)</h2>
              </div>
              <div className="text-right text-xs text-paper-ink/70">
                <p>Printed: {formatDateTime(new Date().toISOString())}</p>
                <p>Lead time: {LEAD_TIME_DAYS} days</p>
                <p className="mt-1 font-semibold text-paper-ink">{printing.length} items to order</p>
              </div>
            </div>

            <table className="mt-4 w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-paper-ink text-paper-ink/80 font-bold uppercase text-xs">
                  <th className="py-2 pr-2">S.N.</th>
                  <th className="py-2 pr-3">Product Name</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3 text-right">Current Stock</th>
                  <th className="py-2 pr-3 text-right">Low Alert</th>
                  <th className="py-2 pr-3 text-right">Daily Avg</th>
                  <th className="py-2 pr-3 text-right font-bold">Order quantity</th>
                  <th className="py-2 text-left pl-3">Order Placed / Vendor Note</th>
                </tr>
              </thead>
              <tbody>
                {printing.map((item, idx) => (
                  <tr key={item.p.id} className="border-b border-paper-ink/15">
                    <td className="py-2 pr-2 font-mono text-xs">{idx + 1}</td>
                    <td className="py-2 pr-3 font-semibold">{item.p.name}</td>
                    <td className="py-2 pr-3 text-paper-ink/70">{item.p.category}</td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {formatQuantity(item.p.stockQuantity)} {item.p.baseUnit}
                    </td>
                    <td className="py-2 pr-3 text-right text-paper-ink/65 font-mono">
                      {formatQuantity(item.p.lowStockAt)} {item.p.baseUnit}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-paper-ink/70">
                      {item.daily > 0 ? `${formatQuantity(round2(item.daily))} /day` : "—"}
                    </td>
                    <td className="py-2 pr-3 text-right font-bold font-mono">
                      {orderQuantityLabel(item)}
                    </td>
                    <td className="py-2 pl-3 border-l border-paper-ink/15 text-paper-ink/55">
                      __________________________
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-12 flex justify-between pt-6 border-t border-paper-ink/25 text-xs">
              <div>
                <p className="font-semibold">Prepared By:</p>
                <div className="mt-8 border-t border-paper-ink/40 w-44" />
              </div>
              <div>
                <p className="font-semibold">Verified / Ordered By:</p>
                <div className="mt-8 border-t border-paper-ink/40 w-44" />
              </div>
            </div>
          </div>,
          document.body,
        )}

      {printingGroup &&
        typeof document !== "undefined" &&
        createPortal(
          <div id="print-sheet" className="mx-auto hidden max-w-4xl bg-paper p-8 font-sans text-paper-ink print:block">
            <div className="flex items-start justify-between border-b-2 border-paper-ink pb-4">
              <div>
                <h1 className="text-xl font-bold tracking-tight">{shop.name}</h1>
                <p className="text-xs text-paper-ink/70">{shop.address}</p>
                <h2 className="mt-2 text-base font-bold">
                  Purchase Order — {printingGroup.supplierName}
                </h2>
                {printingGroup.supplierPhone && (
                  <p className="text-xs text-paper-ink/70">Contact: {printingGroup.supplierPhone}</p>
                )}
              </div>
              <div className="text-right text-xs text-paper-ink/70">
                <p>Date: {formatDateTime(new Date().toISOString())}</p>
                <p className="mt-1 font-semibold text-paper-ink">{printingGroup.items.length} items to supply</p>
              </div>
            </div>

            <table className="mt-4 w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-paper-ink text-paper-ink/80 font-bold uppercase text-xs">
                  <th className="py-2 pr-2">S.N.</th>
                  <th className="py-2 pr-3">Product Name</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3 text-right">Current Stock</th>
                  <th className="py-2 pr-3 text-right font-bold">Order Quantity</th>
                  <th className="py-2 text-left pl-3">Confirmation / Dispatch Note</th>
                </tr>
              </thead>
              <tbody>
                {printingGroup.items.map((item, idx) => (
                  <tr key={item.p.id} className="border-b border-paper-ink/15">
                    <td className="py-2 pr-2 font-mono text-xs">{idx + 1}</td>
                    <td className="py-2 pr-3 font-semibold">{item.p.name}</td>
                    <td className="py-2 pr-3 text-paper-ink/70">{item.p.category}</td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {formatQuantity(item.p.stockQuantity)} {item.p.baseUnit}
                    </td>
                    <td className="py-2 pr-3 text-right font-bold font-mono">
                      {orderQuantityLabel(item)}
                    </td>
                    <td className="py-2 pl-3 border-l border-paper-ink/15 text-paper-ink/55">
                      __________________________
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-12 flex justify-between pt-6 border-t border-paper-ink/25 text-xs">
              <div>
                <p className="font-semibold">Prepared By (Shopkeeper):</p>
                <div className="mt-8 border-t border-paper-ink/40 w-44" />
              </div>
              <div>
                <p className="font-semibold">Received / Acknowledged By:</p>
                <div className="mt-8 border-t border-paper-ink/40 w-44" />
              </div>
            </div>
          </div>,
          document.body,
        )}

      <Dialog open={Boolean(review) && reviewOpen} onOpenChange={(open) => { if (!open && !saving) setReviewOpen(false); }}>
        <DialogContent glance>
          <DialogHeader>
            <DialogTitle>{t("Review purchase order", "खरिद अर्डर समीक्षा")}</DialogTitle>
            <DialogDescription>
              {t("Enter the quantity you want to order. Set an item to 0 to leave it out.", "अर्डर गर्ने मात्रा लेख्नुहोस्। सामान हटाउन ० राख्नुहोस्।")}
            </DialogDescription>
          </DialogHeader>
          <fieldset disabled={saving} className="space-y-1.5">
            <legend className="text-sm font-semibold">{t("Supplier", "सप्लायर")}</legend>
            <SupplierPicker suppliers={supplierOptions} selectedId={supplierId} onSelect={(id) => orderDraft.set("supplierId", id)}
              onSupplierCreated={(supplier) => setAddedSuppliers((previous) => [...previous, supplier])}
              label={t("Choose a supplier", "सप्लायर छान्नुहोस्")} />
          </fieldset>
          <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
            {reviewedItems.map(({ p, raw, valid, orderUnit }, index) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0 flex-1 basis-36">
                  <label htmlFor={`reorder-quantity-${index}`} className="text-sm font-semibold [overflow-wrap:anywhere]">{p.name}</label>
                  <p className="text-xs text-ink-muted">{t("On hand", "मौज्दात")} {formatQuantity(p.stockQuantity)} {p.baseUnit}</p>
                  {orderUnit.factor !== 1 && <p className="mt-1 text-xs text-brand-ink">1 {orderUnit.name} = {formatQuantity(orderUnit.factor)} {p.baseUnit}</p>}
                  {purchasingUnits(p).length === 0 && <Link href={`/inventory?search=${encodeURIComponent(p.name)}`} className="text-xs font-medium text-brand-ink underline">{t("Set up a buying pack in Stock", "स्टकमा किन्ने प्याक राख्नुहोस्")}</Link>}
                </div>
                <div className="flex items-center gap-1.5">
                  <Input
                    id={`reorder-quantity-${index}`}
                    type="number"
                    min="0"
                    step={requiresWholeQuantity(orderUnit.name) ? "1" : "any"}
                    inputMode={requiresWholeQuantity(orderUnit.name) ? "numeric" : "decimal"}
                    value={raw}
                    disabled={saving}
                    aria-invalid={!valid}
                    onChange={(event) => orderDraft.set("quantities", (previous) => ({ ...previous, [p.id]: event.target.value }))}
                    className="w-24"
                  />
                  <NativeSelect aria-label={`Buying unit for ${p.name}`} className="min-h-10 min-w-0 max-w-36 rounded-xl border border-control-border bg-surface px-2 text-sm" value={orderUnit.name}
                    disabled={saving || purchasingUnits(p).length === 0} onChange={(event) => {
                      const next = purchasingUnits(p).find((unit) => unit.name === event.target.value);
                      if (!next) return;
                      const count = Number(raw) * orderUnit.factor / next.factor;
                      orderDraft.update((current) => ({ ...current,
                        unitNames: { ...current.unitNames, [p.id]: next.name },
                        quantities: { ...current.quantities, [p.id]: String(Number.isFinite(count) && count >= 0 ? requiresWholeQuantity(next.name) ? Math.ceil(count) : round2(count) : 0) },
                      }));
                    }}>
                    {purchasingUnits(p).map((unit) => <option key={unit.name} value={unit.name}>{unit.name}</option>)}
                  </NativeSelect>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-sm text-ink-muted" aria-live="polite">
            {reviewedItems.some((item) => !item.valid)
              ? t("Enter whole packs, or zero to leave an item out.", "हरेक मात्रामा शून्य वा बढी लेख्नुहोस्।")
              : t(`${orderItems.length} ${orderItems.length === 1 ? "item" : "items"} in this order`, `यो अर्डरमा ${orderItems.length} सामान`)}
          </p>
          <DialogFooter>
            <Button variant="outline" disabled={saving || !orderReady} onClick={copyOrder}><Copy size={15} /> {t("Copy order", "अर्डर कपी गर्नुहोस्")}</Button>
            <Button variant="outline" disabled={saving || !orderReady} onClick={printReviewedOrder}><Printer size={15} /> {t("Print order", "अर्डर छाप्नुहोस्")}</Button>
            {orderReady && !saving && (
              <a href={shareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center justify-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-semibold hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <MessageCircle size={15} /> {t("Open in WhatsApp", "WhatsApp मा खोल्नुहोस्")}
              </a>
            )}
            <Button disabled={saving || !orderReady || !selectedSupplier} onClick={recordOrder}>
              {saving ? t("Saving…", "सुरक्षित गर्दै…") : t("Record placed order", "दिइएको अर्डर दर्ता गर्नुहोस्")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


    </div>
  );
}
