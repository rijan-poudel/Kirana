"use client";

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, History } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { StatusPill } from "@/components/status-pill";
import { Chip } from "@/components/ui/chip";
import type { StockMoveData } from "@/lib/types";
import { formatDateTime, formatQuantity } from "@/lib/format";
import { useLanguage } from "@/components/language";

export function StockMovesTable({ moves }: { moves: StockMoveData[] }) {
  const { lang } = useLanguage();
  const [filterReason, setFilterReason] = useState("all");

  const reasons = ["all", "PURCHASE", "SALE", "DAMAGE", "RETURN", "ADJUST"];

  const filteredMoves = useMemo(() => {
    if (filterReason === "all") return moves;
    return moves.filter((m) => m.reason === filterReason);
  }, [moves, filterReason]);

  return (
    <div className="space-y-4 pt-4 border-t border-border/70">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-brand" />
          <h3 className="font-heading text-lg font-bold text-ink">
            {lang === "ne" ? "स्टक कारोबार इतिहास (Movements Ledger)" : "Stock Movement Ledger"}
          </h3>
        </div>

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
                {m.note && <p className="text-[11px] text-ink-muted">{m.note}</p>}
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
