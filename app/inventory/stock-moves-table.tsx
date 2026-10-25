"use client";

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ArrowUp, History, Search, X } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { StatusPill } from "@/components/status-pill";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import type { StockMoveData } from "@/lib/types";
import { formatDateTime, formatQuantity } from "@/lib/format";
import { useLanguage } from "@/components/language";

export function StockMovesTable({
  moves,
  selectedProductName,
  onClearSelectedProduct,
}: {
  moves: StockMoveData[];
  selectedProductName?: string | null;
  onClearSelectedProduct?: () => void;
}) {
  const { lang } = useLanguage();
  const [filterReason, setFilterReason] = useState("all");
  const [productQuery, setProductQuery] = useState("");

  const reasons = ["all", "PURCHASE", "SALE", "DAMAGE", "RETURN", "ADJUST"];

  const filteredMoves = useMemo(() => {
    let result = moves;
    if (filterReason !== "all") {
      result = result.filter((m) => m.reason === filterReason);
    }
    if (selectedProductName) {
      const target = selectedProductName.toLowerCase();
      result = result.filter((m) => m.productName.toLowerCase().includes(target));
    } else if (productQuery.trim()) {
      const target = productQuery.trim().toLowerCase();
      result = result.filter(
        (m) =>
          m.productName.toLowerCase().includes(target) ||
          (m.note && m.note.toLowerCase().includes(target))
      );
    }
    return result;
  }, [moves, filterReason, selectedProductName, productQuery]);

  return (
    <div id="stock-moves-ledger" className="space-y-4 pt-6 border-t border-border/70 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-brand" />
          <h3 className="font-heading text-lg font-bold text-ink">
            {lang === "ne" ? "स्टक कारोबार इतिहास (Movements Ledger)" : "Stock Movement Ledger"}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Reason Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {reasons.map((r) => (
              <Chip
                key={r}
                size="sm"
                pressed={filterReason === r}
                onClick={() => setFilterReason(r)}
              >
                {r === "all" ? (lang === "ne" ? "सबै" : "All") : r}
              </Chip>
            ))}
          </div>

          <Button
            size="xs"
            variant="ghost"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="rounded-full text-xs font-semibold gap-1 text-ink-muted hover:text-ink cursor-pointer"
            title="Scroll back to top"
          >
            <ArrowUp className="h-3 w-3" />
            <span>{lang === "ne" ? "माथि जानुहोस्" : "Back to top"}</span>
          </Button>
        </div>
      </div>

      {/* Selected Product Context Banner or Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-2.5 sm:p-3 shadow-2xs">
        {selectedProductName ? (
          <div className="flex flex-1 items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <span className="rounded-full bg-brand/10 text-brand px-2.5 py-0.5 font-bold">
                {lang === "ne" ? "छानिएको सामान" : "Filtered Product"}
              </span>
              <strong className="text-brand text-sm">{selectedProductName}</strong>
              <span className="text-ink-muted font-normal">
                ({filteredMoves.length} {lang === "ne" ? "कारोबार" : "movements"})
              </span>
            </div>
            <Button
              size="xs"
              variant="outline"
              onClick={onClearSelectedProduct}
              className="h-7 rounded-full text-xs font-semibold gap-1 border-border cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>{lang === "ne" ? "सबै सामान देखाउनुहोस्" : "Show All Products"}</span>
            </Button>
          </div>
        ) : (
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted pointer-events-none" />
            <input
              type="text"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              placeholder={
                lang === "ne"
                  ? "इतिहासमा सामानको नाम खोज्नुहोस्..."
                  : "Filter movements by product name..."
              }
              className="h-8 w-full rounded-full border border-border bg-surface-muted/50 pl-8 pr-8 text-xs font-semibold text-ink placeholder:text-ink-muted/60 transition-all outline-none focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/20"
            />
            {productQuery && (
              <button
                type="button"
                onClick={() => setProductQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <DataTable
        data={filteredMoves}
        keyExtractor={(m) => m.id}
        caption="Stock Movements Ledger"
        columns={[
          {
            header: lang === "ne" ? "मिति" : "Date & Time",
            cell: (m) => (
              <span className="font-mono text-xs text-ink-muted">
                {formatDateTime(m.createdAt)}
              </span>
            ),
          },
          {
            header: lang === "ne" ? "सामानको नाम" : "Product",
            cell: (m) => (
              <div>
                <p className="font-semibold text-ink">{m.productName}</p>
                {m.note && <p className="text-xs text-ink-muted">{m.note}</p>}
              </div>
            ),
          },
          {
            header: lang === "ne" ? "कारण" : "Reason",
            cell: (m) => <StatusPill status={m.reason} />,
          },
          {
            header: lang === "ne" ? "परिवर्तन (Delta)" : "Delta",
            cell: (m) => {
              const isPositive = m.delta > 0;
              return (
                <div className="flex items-center gap-1 font-mono font-bold text-xs">
                  {isPositive ? (
                    <span className="flex items-center text-emerald-600">
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      +{formatQuantity(m.delta)} {m.baseUnit}
                    </span>
                  ) : (
                    <span className="flex items-center text-status-danger-text">
                      <ArrowDownRight className="h-3.5 w-3.5" />
                      {formatQuantity(m.delta)} {m.baseUnit}
                    </span>
                  )}
                </div>
              );
            },
          },
        ]}
      />
    </div>
  );
}
