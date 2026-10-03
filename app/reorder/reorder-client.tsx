"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Boxes, PackagePlus, Printer, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Segmented, SegmentedItem } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/page-header";
import { APP_LOCATION, APP_NAME } from "@/lib/constants";
import { formatDate, formatDateTime, formatQuantity, round2 } from "@/lib/format";
import type { ProductCardData } from "@/lib/types";

const LEAD_TIME_DAYS = 7;

type VelocityMap = Map<string, number>;

export default function ReorderClient({
  products,
  velocity,
}: {
  products: ProductCardData[];
  velocity: VelocityMap;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [reorderOnly, setReorderOnly] = useState(true);
  const [printing, setPrinting] = useState(false);
  const cleanupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const term = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    return products.filter((p) =>
      term
        ? p.name.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term) ||
          (p.barcode ?? "").includes(term)
        : true,
    );
  }, [products, term]);

  const outCount = products.filter((p) => p.stockQuantity <= 0).length;
  const lowCount = products.filter((p) => p.stockQuantity > 0 && p.stockQuantity <= p.lowStockAt).length;

  /**
   * How much to order: with sales history, cover a 7-day lead time past what's
   * on the shelf. Without any, fall back to refilling up to the alert level —
   * a quiet product still needs enough on the shelf to survive the next delivery.
   */
  function suggestedOrder(product: ProductCardData): number {
    const daily = (velocity.get(product.id) ?? 0) / 30;
    const byVelocity = Math.ceil(daily * LEAD_TIME_DAYS) - product.stockQuantity;
    const refillToAlert = Math.ceil(product.lowStockAt) - product.stockQuantity;
    return Math.max(0, round2(Math.max(byVelocity, refillToAlert)));
  }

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

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">
      <PageHeader
        title="Reorder Sheet"
        subtitle="Products below their low-stock threshold with suggested order quantities (7-day lead time)."
        icon={<Boxes size={20} />}
        actions={
          <Button variant="outline" onClick={() => setPrinting(true)}>
            <Printer /> Print Sheet
          </Button>
        }
        filter={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products to reorder…"
                aria-label="Search products to reorder"
                className="pr-9 pl-10"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <Segmented aria-label="Reorder view" className="shrink-0">
              <SegmentedItem
                type="button"
                checked={reorderOnly}
                onClick={() => setReorderOnly(true)}
                className="text-xs"
              >
                Needs Reorder ({reorderList.length})
              </SegmentedItem>
              <SegmentedItem
                type="button"
                checked={!reorderOnly}
                onClick={() => setReorderOnly(false)}
                className="text-xs"
              >
                {/* This screen only receives low/out stock from the server — the
                    label must not promise the full catalog. */}
                All low &amp; out ({filtered.length})
              </SegmentedItem>
            </Segmented>
            <Badge variant={outCount > 0 ? "destructive" : "muted"} className="px-2.5 py-1">
              Out: {outCount}
            </Badge>
            <Badge variant={lowCount > 0 ? "warning" : "muted"} className="px-2.5 py-1">
              Low: {lowCount}
            </Badge>
          </div>
        }
      />

      {itemsToDisplay.length === 0 ? (
        <EmptyState
          icon={<Boxes size={26} />}
          title={
            reorderOnly
              ? "All products are well stocked"
              : products.length === 0
                ? "No products in inventory"
                : "No products match the search"
          }
          description={
            reorderOnly
              ? "Nothing is below its low-stock threshold right now. Check back after a busy day or two."
              : products.length === 0
                ? "Add products in Stock and they'll be watched for reordering automatically."
                : "Try a different product name, category or barcode."
          }
          className="mt-4"
        />
      ) : (
        <div className="card mt-4 overflow-hidden">
          <div className="hidden border-b-2 border-border bg-muted/50 text-xs font-extrabold tracking-wider text-pencil-gray uppercase md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_auto] md:items-center md:gap-3 md:px-4 md:py-2.5">
            <span>Product</span>
            <span>Category</span>
            <span className="text-right">On hand</span>
            <span className="text-right">Alert</span>
            <span className="text-right">Daily avg</span>
            <span className="text-right">Suggested order</span>
            <span className="text-right">Action</span>
          </div>
          <ul className="divide-y divide-border/60">
            {itemsToDisplay.map(({ p, daily, suggest }) => {
              const out = p.stockQuantity <= 0;
              const low = !out && p.stockQuantity <= p.lowStockAt;
              return (
                <li
                  key={p.id}
                  className="space-y-2 p-4 transition-colors hover:bg-storybook-green/20 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_auto] md:items-center md:gap-3 md:space-y-0 md:px-4 md:py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-foreground">{p.name}</p>
                    {p.barcode && <p className="mt-0.5 font-mono text-xs text-muted-foreground">{p.barcode}</p>}
                  </div>
                  <div className="min-w-0 truncate text-sm text-muted-foreground">
                    <span className="md:hidden">{p.category}</span>
                    <span className="hidden md:inline">{p.category}</span>
                  </div>
                  <div className="flex items-center justify-between md:justify-end">
                    <span className="text-xs text-muted-foreground md:hidden">On hand</span>
                    <Badge variant={out ? "destructive" : low ? "warning" : "success"}>
                      {formatQuantity(p.stockQuantity)} {p.baseUnit}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-sm text-muted-foreground md:justify-end">
                    <span className="text-xs md:hidden">Alert</span>
                    <span className="whitespace-nowrap">
                      {formatQuantity(p.lowStockAt)} {p.baseUnit}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground md:block md:text-right">
                    <span className="md:hidden">Avg</span>
                    <span className="whitespace-nowrap">
                      {daily > 0 ? `${formatQuantity(round2(daily))} ${p.baseUnit}/day` : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between md:justify-end">
                    <span className="text-xs text-muted-foreground md:hidden">Suggested</span>
                    {suggest > 0 ? (
                      <span className="rounded border border-green-200 bg-green-50 px-2 py-0.5 text-sm font-extrabold whitespace-nowrap text-green-700">
                        {formatQuantity(suggest)} {p.baseUnit}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </div>
                  <div className="md:justify-self-end">
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 md:w-full"
                      disabled={suggest <= 0}
                      title={suggest <= 0 ? "Stock covers the alert level — nothing to order yet" : undefined}
                      onClick={() => {
                        router.push(`/inventory?receive=${p.id}&qty=${suggest}&unit=${p.baseUnit}`);
                      }}
                    >
                      <PackagePlus /> Receive
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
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
    </div>
  );
}