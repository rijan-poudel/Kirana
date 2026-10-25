"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  Boxes,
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
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Chip, Segmented, SegmentedItem } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/page-header";
import { InventorySubNav } from "@/components/sub-nav";
import { StatusPill } from "@/components/status-pill";
import { APP_LOCATION, APP_NAME } from "@/lib/constants";
import { formatDate, formatDateTime, formatQuantity, round2 } from "@/lib/format";
import type { ProductCardData } from "@/lib/types";
import { useLanguage } from "@/components/language";
import { getCategoryTheme } from "@/lib/category-colors";
import { cn } from "@/lib/utils";
import { StockAdjustDialog } from "@/app/inventory/stock-adjust-dialog";

const LEAD_TIME_DAYS = 7;

type VelocityMap = Map<string, number>;

type SupplierInfo = {
  id: string;
  name: string;
  phone: string | null;
};

type SupplierGroup = {
  supplierId: string;
  supplierName: string;
  supplierPhone: string | null;
  items: Array<{ p: ProductCardData; daily: number; suggest: number }>;
};

export default function ReorderClient({
  products,
  velocity,
  suppliers = [],
  productSupplierMap = {},
}: {
  products: ProductCardData[];
  velocity: VelocityMap;
  suppliers?: SupplierInfo[];
  productSupplierMap?: Record<string, string>;
}) {
  const { lang } = useLanguage();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [reorderOnly, setReorderOnly] = useState(true);
  const [viewMode, setViewMode] = useState<"by-supplier" | "all">("by-supplier");
  const [severity, setSeverity] = useState<"all" | "out" | "low">("all");
  const [category, setCategory] = useState<string>("all");
  const [printing, setPrinting] = useState(false);
  const [printingGroup, setPrintingGroup] = useState<SupplierGroup | null>(null);
  const [receiveTarget, setReceiveTarget] = useState<{
    product: ProductCardData;
    suggestedQty: number;
    unit: string;
  } | null>(null);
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
   * How much to order: with sales history, cover a 7-day lead time past what's
   * on the shelf. Without any, fall back to refilling up to the alert level.
   */
  function suggestedOrder(product: ProductCardData): number {
    const daily = (velocity.get(product.id) ?? 0) / 30;
    const byVelocity = Math.ceil(daily * LEAD_TIME_DAYS) - product.stockQuantity;
    const refillToAlert = Math.ceil(product.lowStockAt) - product.stockQuantity;
    return Math.max(0, round2(Math.max(byVelocity, refillToAlert)));
  }

  useEffect(() => {
    if (!printing && !printingGroup) return;
    document.body.classList.add("print-sheet");
    function finish() {
      setPrinting(false);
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
      .filter((item) => item.suggest > 0 || item.p.stockQuantity <= item.p.lowStockAt);
  }, [filtered, velocity]);

  const itemsToDisplay = useMemo(() => {
    if (reorderOnly) return reorderList;
    return filtered.map((p) => ({
      p,
      daily: (velocity.get(p.id) ?? 0) / 30,
      suggest: suggestedOrder(p),
    }));
  }, [filtered, velocity, reorderOnly, reorderList]);

  const orderItems = useMemo(() => reorderList.filter((item) => item.suggest > 0), [reorderList]);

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

  // Builds WhatsApp link for a specific supplier
  function getSupplierWhatsappLink(group: SupplierGroup): string {
    const lines = [
      `*${APP_NAME} (${APP_LOCATION})*`,
      `*खरिद अर्डर / Purchase Order*`,
      `आपूर्तिकर्ता (Supplier): ${group.supplierName}`,
      `मिति (Date): ${formatDate(new Date())}`,
      `---------------------------------`,
      ...group.items.map((item, idx) => {
        return `${idx + 1}. *${item.p.name}*\n   - अर्डर परिमाण (Order Qty): *${formatQuantity(item.suggest)} ${item.p.baseUnit}*\n   - हालको मौज्दात (Current Stock): ${formatQuantity(item.p.stockQuantity)} ${item.p.baseUnit}`;
      }),
      `---------------------------------`,
      `कुल सामान संख्या (Total Items): ${group.items.length}`,
      `कृपया यथाशीघ्र पठाइदिनुहोला। धन्यवाद! (Please dispatch soon. Thank you!)`,
    ];
    const text = lines.join("\n");
    const rawPhone = group.supplierPhone?.replace(/[^0-9]/g, "") || "";
    let cleanPhone = rawPhone;
    if (cleanPhone.length === 10 && cleanPhone.startsWith("9")) {
      cleanPhone = "977" + cleanPhone;
    }
    return cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  // Global WhatsApp order text
  const orderText = useMemo(() => {
    const lines = [
      `${APP_NAME} — ${lang === "ne" ? "अर्डर" : "Order"} (${formatDate(new Date())})`,
      ...orderItems.map(
        (item, i) =>
          `${i + 1}. ${item.p.name} — ${formatQuantity(item.suggest)} ${item.p.baseUnit} (${lang === "ne" ? "सेल्फमा" : "on hand"} ${formatQuantity(item.p.stockQuantity)})`,
      ),
      "",
      `${orderItems.length} ${lang === "ne" ? "सामान" : "items"} · ${APP_NAME}, ${APP_LOCATION}`,
    ];
    return lines.join("\n");
  }, [orderItems, lang]);

  const globalWhatsappOrderLink = `https://wa.me/?text=${encodeURIComponent(orderText)}`;

  return (
    <div className="space-y-6">
      <InventorySubNav reorderCount={reorderList.length} />

      <PageHeader
        title={lang === "ne" ? "पुनः अर्डर फारम" : "Reorder Sheet"}
        subtitle={
          lang === "ne"
            ? "कम स्टक भएका सामान र आपूर्तिकर्ता अनुसार WhatsApp अर्डर सूची।"
            : "Low-stock replenishment grouped by supplier with 1-click WhatsApp purchase orders."
        }
        icon={<Boxes className="h-5 w-5 text-brand" />}
        actions={
          <>
            {orderItems.length > 0 && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<a href={globalWhatsappOrderLink} target="_blank" rel="noopener noreferrer" />}
                className="gap-2 rounded-full border-border bg-surface text-ink hover:bg-surface-muted"
              >
                <MessageCircle className="h-4 w-4 text-emerald-600" />
                <span>{lang === "ne" ? "सबै WhatsApp अर्डर" : "All Items WhatsApp"}</span>
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => setPrinting(true)}
              className="gap-2 rounded-full border-border bg-surface text-ink hover:bg-surface-muted"
            >
              <Printer className="h-4 w-4" />
              <span>{lang === "ne" ? "फारम छाप्नुहोस्" : "Print Sheet"}</span>
            </Button>
          </>
        }
      />

      {/* ── SEARCH & CONTROLS STRIP ── */}
      <div className="flex flex-col gap-3 rounded-[24px] border border-border bg-surface p-3 sm:p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === "ne" ? "अर्डर गर्ने सामान खोज्नुहोस्..." : "Search products to reorder..."}
              className="h-10 w-full rounded-full border border-border bg-surface-muted/50 pl-10 pr-9 text-xs font-semibold text-ink placeholder:text-ink-muted/60 transition-all outline-none focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Group View Toggle */}
          <div className="flex items-center gap-1.5 rounded-full border border-border bg-surface-muted/60 p-1">
            <button
              type="button"
              onClick={() => setViewMode("by-supplier")}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5",
                viewMode === "by-supplier"
                  ? "bg-brand text-brand-foreground shadow-2xs"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              <Truck className="h-3.5 w-3.5" />
              <span>{lang === "ne" ? "आपूर्तिकर्ता अनुसार" : "By Supplier"}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("all")}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-bold transition-all cursor-pointer",
                viewMode === "all"
                  ? "bg-brand text-brand-foreground shadow-2xs"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              {lang === "ne" ? "एकमुष्ट सूची" : "All Items"}
            </button>
          </div>

          {/* Reorder Threshold Filter */}
          <div className="flex items-center gap-1.5">
            <Chip pressed={reorderOnly} onClick={() => setReorderOnly(true)} size="sm">
              {lang === "ne" ? "अर्डर चाहिने" : "Needs Reorder"} ({reorderList.length})
            </Chip>
            <Chip pressed={!reorderOnly} onClick={() => setReorderOnly(false)} size="sm">
              {lang === "ne" ? "सबै कम/सकिएको" : "All Low/Out"} ({filtered.length})
            </Chip>
          </div>

          {/* Severity Pills */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSeverity((prev) => (prev === "out" ? "all" : "out"))}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-bold transition-all cursor-pointer",
                severity === "out"
                  ? "bg-status-danger-text text-white shadow-xs"
                  : outCount > 0
                    ? "bg-status-danger-bg text-status-danger-text hover:brightness-95"
                    : "bg-surface-muted text-ink-muted"
              )}
            >
              {lang === "ne" ? "सकिएको:" : "Out:"} {outCount}
            </button>
            <button
              type="button"
              onClick={() => setSeverity((prev) => (prev === "low" ? "all" : "low"))}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-bold transition-all cursor-pointer",
                severity === "low"
                  ? "bg-status-warning-text text-white shadow-xs"
                  : lowCount > 0
                    ? "bg-status-warning-bg text-status-warning-text hover:brightness-95"
                    : "bg-surface-muted text-ink-muted"
              )}
            >
              {lang === "ne" ? "कम:" : "Low:"} {lowCount}
            </button>
          </div>
        </div>

        {/* Categories Strip */}
        {categories.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-1">
            <button
              type="button"
              onClick={() => setCategory("all")}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer shrink-0",
                category === "all"
                  ? "bg-ink text-surface font-bold shadow-2xs"
                  : "bg-surface-muted text-ink-muted hover:text-ink"
              )}
            >
              {lang === "ne" ? "सबै वर्ग" : "All categories"}
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory((prev) => (prev === cat ? "all" : cat))}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer shrink-0",
                  category === cat
                    ? "bg-ink text-surface font-bold shadow-2xs"
                    : "bg-surface-muted text-ink-muted hover:text-ink"
                )}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── CONTENT VIEW ── */}
      {itemsToDisplay.length === 0 ? (
        <EmptyState
          icon={<Boxes className="h-8 w-8 text-ink-muted" />}
          title={
            reorderOnly
              ? lang === "ne"
                ? "सबै सामान पर्याप्त स्टकमा छ"
                : "All products are well stocked"
              : products.length === 0
                ? lang === "ne"
                  ? "स्टकमा कुनै सामान छैन"
                  : "No products in inventory"
                : lang === "ne"
                  ? "खोजीमा कुनै सामान मिलेन"
                  : "No products match the search"
          }
          description={
            reorderOnly
              ? lang === "ne"
                ? "अहिले कुनै सामान चेतावनी मुनि छैन। एक-दुई व्यस्त दिनपछि हेर्नुहोस्।"
                : "Nothing is below its low-stock threshold right now. Check back after a busy day or two."
              : products.length === 0
                ? lang === "ne"
                  ? "स्टकमा सामान थप्नुहोस् — पुनः अर्डरका लागि आफै निगरानी हुन्छ।"
                  : "Add products in Stock and they'll be watched for reordering automatically."
                : lang === "ne"
                  ? "अर्को नाम, वर्ग वा बारकोड खोज्नुहोस्।"
                  : "Try a different product name, category or barcode."
          }
          className="mt-4"
        >
          {(query || category !== "all" || severity !== "all") && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setCategory("all");
                setSeverity("all");
              }}
              className="mt-2 rounded-full"
            >
              {lang === "ne" ? "फिल्टर खाली गर्नुहोस्" : "Clear filters"}
            </Button>
          )}
        </EmptyState>
      ) : viewMode === "by-supplier" ? (
        /* ── BY SUPPLIER VIEW ── */
        <div className="space-y-6">
          {supplierGroups.map((group) => {
            const waLink = getSupplierWhatsappLink(group);
            return (
              <div
                key={group.supplierId}
                className="overflow-hidden rounded-[24px] border border-border bg-surface shadow-2xs transition-all hover:border-brand/30"
              >
                {/* Supplier Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted/40 p-4 sm:px-6">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                      <Truck className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-heading text-sm sm:text-base font-bold text-ink">
                          {group.supplierName}
                        </h3>
                        <Badge variant="outline" className="rounded-full font-mono text-xs">
                          {group.items.length} {lang === "ne" ? "सामान" : "items"}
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

                  {/* PO Action Buttons: Print PO & WhatsApp */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPrintingGroup(group)}
                      className="flex items-center gap-1.5 rounded-full border border-border bg-surface hover:bg-surface-muted text-ink px-3 py-2 text-xs font-bold transition-all cursor-pointer shadow-2xs"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>{lang === "ne" ? "PO छाप्नुहोस्" : "Print PO"}</span>
                    </button>
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white px-3.5 py-2 text-xs font-bold shadow-xs transition-all cursor-pointer"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>{lang === "ne" ? "WhatsApp मा PO" : "Share PO via WhatsApp"}</span>
                      <ExternalLink className="h-3 w-3 opacity-80" />
                    </a>
                  </div>
                </div>

                {/* Items Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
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
                      {group.items.map(({ p, daily, suggest }) => {
                        const out = p.stockQuantity <= 0;
                        const low = !out && p.stockQuantity <= p.lowStockAt;
                        const theme = getCategoryTheme(p.category);

                        return (
                          <tr key={p.id} className="hover:bg-surface-muted/30 transition-colors">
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
                                  {formatQuantity(suggest)} {p.baseUnit}
                                </span>
                              ) : (
                                <span className="text-ink-muted">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right sm:px-6">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={suggest <= 0}
                                  onClick={() => {
                                    setReceiveTarget({
                                      product: p,
                                      suggestedQty: suggest,
                                      unit: p.baseUnit,
                                    });
                                  }}
                                  className="h-8 gap-1.5 rounded-full text-xs font-semibold cursor-pointer"
                                >
                                  <PackagePlus className="h-3.5 w-3.5" />
                                  <span>{lang === "ne" ? "स्टक थप्नुहोस्" : "Receive"}</span>
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  nativeButton={false}
                                  render={
                                    <Link
                                      href={`/inventory?search=${encodeURIComponent(p.name)}&returnTo=/reorder`}
                                      title={lang === "ne" ? "स्टक विवरण हेर्नुहोस्" : "View in inventory"}
                                      className="h-8 w-8 p-0 flex items-center justify-center rounded-full text-ink-muted hover:text-ink cursor-pointer"
                                    />
                                  }
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </Button>
                              </div>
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
      ) : (
        /* ── ALL ITEMS TABLE VIEW ── */
        <div className="overflow-hidden rounded-[24px] border border-border bg-surface shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border/80 bg-surface-muted/40 text-xs font-bold text-ink-muted uppercase tracking-wider">
                  <th className="px-4 py-3 sm:px-6">{lang === "ne" ? "सामान" : "Product"}</th>
                  <th className="px-3 py-3">{lang === "ne" ? "वर्ग" : "Category"}</th>
                  <th className="px-3 py-3 text-right">{lang === "ne" ? "हालको स्टक" : "On Hand"}</th>
                  <th className="px-3 py-3 text-right">{lang === "ne" ? "चेतावनी" : "Alert"}</th>
                  <th className="px-3 py-3 text-right">{lang === "ne" ? "दैनिक औसत" : "Daily Avg"}</th>
                  <th className="px-4 py-3 text-right font-bold sm:px-6">{lang === "ne" ? "सुझाव अर्डर" : "Suggested"}</th>
                  <th className="px-4 py-3 text-right sm:px-6">{lang === "ne" ? "कार्य" : "Action"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {itemsToDisplay.map(({ p, daily, suggest }) => {
                  const out = p.stockQuantity <= 0;
                  const low = !out && p.stockQuantity <= p.lowStockAt;
                  const theme = getCategoryTheme(p.category);

                  return (
                    <tr key={p.id} className="hover:bg-surface-muted/30 transition-colors">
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
                            {p.barcode && <p className="font-mono text-xs text-ink-muted">#{p.barcode}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-ink-muted">{p.category}</td>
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
                        {daily > 0 ? `${formatQuantity(round2(daily))} /day` : "—"}
                      </td>
                      <td className="px-4 py-3 text-right sm:px-6">
                        {suggest > 0 ? (
                          <span className="inline-flex rounded-full bg-status-success-bg px-2.5 py-1 font-mono text-xs font-bold text-status-success-text shadow-2xs">
                            {formatQuantity(suggest)} {p.baseUnit}
                          </span>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right sm:px-6">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={suggest <= 0}
                            onClick={() => {
                              setReceiveTarget({
                                product: p,
                                suggestedQty: suggest,
                                unit: p.baseUnit,
                              });
                            }}
                            className="h-8 gap-1.5 rounded-full text-xs font-semibold cursor-pointer"
                          >
                            <PackagePlus className="h-3.5 w-3.5" />
                            <span>{lang === "ne" ? "स्टक भर्नुहोस्" : "Receive"}</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            nativeButton={false}
                            render={
                              <Link
                                href={`/inventory?search=${encodeURIComponent(p.name)}&returnTo=/reorder`}
                                title={lang === "ne" ? "स्टक विवरण हेर्नुहोस्" : "View in inventory"}
                                className="h-8 w-8 p-0 flex items-center justify-center rounded-full text-ink-muted hover:text-ink cursor-pointer"
                              />
                            }
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Portalled A4 print sheet ─────────────────────────────────── */}
      {printing &&
        typeof document !== "undefined" &&
        createPortal(
          <div id="print-sheet" className="font-sans text-black">
            <div className="flex items-start justify-between border-b pb-4">
              <div>
                <h1 className="text-xl font-bold tracking-tight">{APP_NAME}</h1>
                <p className="text-xs text-gray-600">{APP_LOCATION}</p>
                <h2 className="mt-2 text-base font-bold">Stock Reorder Sheet (सामान अर्डर फारम)</h2>
              </div>
              <div className="text-right text-xs text-gray-600">
                <p>Printed: {formatDateTime(new Date().toISOString())}</p>
                <p>Lead time: {LEAD_TIME_DAYS} days</p>
                <p className="mt-1 font-semibold text-gray-900">{reorderList.length} items to order</p>
              </div>
            </div>

            <table className="mt-4 w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-black text-gray-700 font-bold uppercase text-xs">
                  <th className="py-2 pr-2">S.N.</th>
                  <th className="py-2 pr-3">Product Name</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3 text-right">Current Stock</th>
                  <th className="py-2 pr-3 text-right">Low Alert</th>
                  <th className="py-2 pr-3 text-right">Daily Avg</th>
                  <th className="py-2 pr-3 text-right font-bold">Suggested Qty</th>
                  <th className="py-2 text-left pl-3">Order Placed / Vendor Note</th>
                </tr>
              </thead>
              <tbody>
                {reorderList.map((item, idx) => (
                  <tr key={item.p.id} className="border-b border-gray-200">
                    <td className="py-2 pr-2 font-mono text-xs">{idx + 1}</td>
                    <td className="py-2 pr-3 font-semibold">{item.p.name}</td>
                    <td className="py-2 pr-3 text-gray-600">{item.p.category}</td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {formatQuantity(item.p.stockQuantity)} {item.p.baseUnit}
                    </td>
                    <td className="py-2 pr-3 text-right text-gray-500 font-mono">
                      {formatQuantity(item.p.lowStockAt)} {item.p.baseUnit}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-gray-600">
                      {item.daily > 0 ? `${formatQuantity(round2(item.daily))} /day` : "—"}
                    </td>
                    <td className="py-2 pr-3 text-right font-bold font-mono">
                      {formatQuantity(item.suggest)} {item.p.baseUnit}
                    </td>
                    <td className="py-2 pl-3 border-l border-gray-200 text-gray-400">
                      __________________________
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-12 flex justify-between pt-6 border-t border-gray-300 text-xs">
              <div>
                <p className="font-semibold">Prepared By:</p>
                <div className="mt-8 border-t border-gray-400 w-44" />
              </div>
              <div>
                <p className="font-semibold">Verified / Ordered By:</p>
                <div className="mt-8 border-t border-gray-400 w-44" />
              </div>
            </div>
          </div>,
          document.body,
        )}

      {printingGroup &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="p-8 max-w-4xl mx-auto bg-white text-black font-sans">
            <div className="flex items-start justify-between border-b-2 border-black pb-4">
              <div>
                <h1 className="text-xl font-bold tracking-tight">{APP_NAME}</h1>
                <p className="text-xs text-gray-600">{APP_LOCATION}</p>
                <h2 className="mt-2 text-base font-bold">
                  Purchase Order — {printingGroup.supplierName}
                </h2>
                {printingGroup.supplierPhone && (
                  <p className="text-xs text-gray-600">Contact: {printingGroup.supplierPhone}</p>
                )}
              </div>
              <div className="text-right text-xs text-gray-600">
                <p>Date: {formatDateTime(new Date().toISOString())}</p>
                <p className="mt-1 font-semibold text-gray-900">{printingGroup.items.length} items to supply</p>
              </div>
            </div>

            <table className="mt-4 w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-black text-gray-700 font-bold uppercase text-xs">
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
                  <tr key={item.p.id} className="border-b border-gray-200">
                    <td className="py-2 pr-2 font-mono text-xs">{idx + 1}</td>
                    <td className="py-2 pr-3 font-semibold">{item.p.name}</td>
                    <td className="py-2 pr-3 text-gray-600">{item.p.category}</td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {formatQuantity(item.p.stockQuantity)} {item.p.baseUnit}
                    </td>
                    <td className="py-2 pr-3 text-right font-bold font-mono">
                      {formatQuantity(item.suggest)} {item.p.baseUnit}
                    </td>
                    <td className="py-2 pl-3 border-l border-gray-200 text-gray-400">
                      __________________________
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-12 flex justify-between pt-6 border-t border-gray-300 text-xs">
              <div>
                <p className="font-semibold">Prepared By (Shopkeeper):</p>
                <div className="mt-8 border-t border-gray-400 w-44" />
              </div>
              <div>
                <p className="font-semibold">Received / Acknowledged By:</p>
                <div className="mt-8 border-t border-gray-400 w-44" />
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* ── In-place Receive Stock Dialog ── */}
      <StockAdjustDialog
        product={receiveTarget?.product ?? null}
        suppliers={suppliers.map((s) => ({ ...s, balance: 0 }))}
        initialQuantity={receiveTarget?.suggestedQty}
        initialUnit={receiveTarget?.unit}
        onClose={() => setReceiveTarget(null)}
        onSaved={() => {
          setReceiveTarget(null);
          router.refresh();
        }}
      />
    </div>
  );
}
