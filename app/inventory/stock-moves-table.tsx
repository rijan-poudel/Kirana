"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { StatusPill } from "@/components/status-pill";
import type { StockMoveData } from "@/lib/types";
import { formatDateTime, formatQuantity } from "@/lib/format";
import { useLanguage } from "@/components/language";

export function StockMovesTable({ moves }: { moves: StockMoveData[] }) {
  const { lang } = useLanguage();

  return (
    <DataTable
      data={moves}
      keyExtractor={(m) => m.id}
      caption={lang === "ne" ? "स्टक इतिहास" : "Stock movement history"}
      emptyTitle={lang === "ne" ? "मिल्ने कारोबार छैन" : "No matching movements"}
      emptyDescription={lang === "ne" ? "अर्को सामान वा कारोबारको प्रकार छान्नुहोस्।" : "Try another product or movement type."}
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
              {m.supplierName && <p className="text-xs text-ink-muted">{m.supplierName}{m.supplierBillNo && ` · ${m.supplierBillNo}`}</p>}
              {m.purchaseBillId && (
                <Link href={`/bills?bill=${encodeURIComponent(m.purchaseBillId)}`} className="text-xs font-medium text-brand underline underline-offset-2">
                  {lang === "ne" ? "खरिद बिल हेर्नुहोस्" : "View purchase bill"}
                </Link>
              )}
              {m.note && <p className="text-xs text-ink-muted">{m.note}</p>}
            </div>
          ),
        },
        {
          header: lang === "ne" ? "कारण" : "Reason",
          cell: (m) => <StatusPill status={m.reason} />,
        },
        {
          header: lang === "ne" ? "परिवर्तन" : "Quantity change",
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
  );
}
