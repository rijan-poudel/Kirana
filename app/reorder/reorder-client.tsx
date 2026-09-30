"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Boxes, PackagePlus, Printer, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Boxes size={24} /> Reorder Sheet (स्टक पुनः अर्डर)
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Products below their low-stock threshold with suggested order quantities (7-day lead time).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setPrinting(true)}>
            <Printer size={18} /> Print Sheet
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative min-w-[200px] flex-1">
          <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products to reorder…"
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
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={reorderOnly ? "default" : "outline"}
            size="sm"
            onClick={() => setReorderOnly(true)}
            className="font-bold"
          >
            Needs Reorder ({reorderList.length})
          </Button>
          <Button
            type="button"
            variant={!reorderOnly ? "default" : "outline"}
            size="sm"
            onClick={() => setReorderOnly(false)}
          >
            All Products ({filtered.length})
          </Button>
          <Badge variant={outCount > 0 ? "destructive" : "muted"} className="px-2.5 py-1">
            Out: {outCount}
          </Badge>
          <Badge variant={lowCount > 0 ? "warning" : "muted"} className="px-2.5 py-1">
            Low: {lowCount}
          </Badge>
        </div>
      </div>

      {itemsToDisplay.length === 0 ? (
        <div className="card p-8 text-center text-sm text-muted-foreground">
          {reorderOnly
            ? "All products are well stocked. No reorder needed right now. राम्रो!"
            : products.length === 0
              ? "No products in inventory."
              : "No products match the search."}
        </div>
      ) : (
        <>
          {/* Mobile view (< 768px): Card list */}
          <div className="space-y-3 md:hidden">
            {itemsToDisplay.map(({ p, daily, suggest }) => {
              const out = p.stockQuantity <= 0;
              const low = !out && p.stockQuantity <= p.lowStockAt;
              return (
                <div key={p.id} className="card p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-foreground text-sm">{p.name}</p>
                      <p className="text-xs text-muted-foreground">{p.category}</p>
                    </div>
                    <Badge variant={out ? "destructive" : low ? "warning" : "success"}>
                      {formatQuantity(p.stockQuantity)} {p.baseUnit}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/40">
                    <span>Low threshold: {formatQuantity(p.lowStockAt)} {p.baseUnit}</span>
                    {daily > 0 && <span>Avg: {formatQuantity(round2(daily))}/day</span>}
                  </div>

                  {suggest > 0 && (
                    <div className="flex items-center justify-between pt-2">
                      <span className="font-extrabold text-emerald-700 bg-emerald-50 px-2 py-1 rounded text-xs border border-emerald-200">
                        Suggested: {formatQuantity(suggest)} {p.baseUnit}
                      </span>
                      <Button
                        size="sm"
                        className="gap-1.5"
                        onClick={() => {
                          router.push(`/inventory?receive=${p.id}&qty=${suggest}&unit=${p.baseUnit}`);
                        }}
                      >
                        <PackagePlus size={14} /> Receive
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop view (>= 768px): full table with horizontal scroll support */}
          <div className="card hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm md:min-w-[900px]">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-xs tracking-wide text-muted-foreground uppercase">
                  <th className="px-4 py-3 font-semibold">Product</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 text-right font-semibold">On hand</th>
                  <th className="px-4 py-3 text-right font-semibold">Alert</th>
                  <th className="px-4 py-3 text-right font-semibold">Daily avg</th>
                  <th className="px-4 py-3 text-right font-semibold">Suggested order</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {itemsToDisplay.map(({ p, daily, suggest }) => {
                  const out = p.stockQuantity <= 0;
                  const low = !out && p.stockQuantity <= p.lowStockAt;
                  return (
                    <tr key={p.id} className="border-b border-border/40 last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">{p.name}</p>
                        {p.barcode && <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{p.barcode}</p>}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{p.category}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Badge variant={out ? "destructive" : low ? "warning" : "success"}>
                          {formatQuantity(p.stockQuantity)} {p.baseUnit}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap text-muted-foreground">
                        {formatQuantity(p.lowStockAt)} {p.baseUnit}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap text-sm font-mono text-muted-foreground">
                        {daily > 0 ? `${formatQuantity(round2(daily))} ${p.baseUnit}/day` : "—"}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {suggest > 0 ? (
                          <span className="font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            {formatQuantity(suggest)} {p.baseUnit}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          disabled={suggest <= 0}
                          title={suggest <= 0 ? "Stock covers the alert level — nothing to order yet" : undefined}
                          onClick={() => {
                            router.push(`/inventory?receive=${p.id}&qty=${suggest}&unit=${p.baseUnit}`);
                          }}
                        >
                          <PackagePlus /> Receive
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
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
                <tr className="border-b border-black text-gray-700 font-bold uppercase text-[10px]">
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
                    <td className="py-2 pr-2 font-mono text-[11px]">{idx + 1}</td>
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