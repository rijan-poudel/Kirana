"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, History } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { StatusPill } from "@/components/status-pill";
import type { StockMoveData } from "@/lib/types";
import { formatDateTime, formatNPR, formatQuantity } from "@/lib/format";
import { useLanguage } from "@/components/language";

function MovementProduct({ move, lang }: { move: StockMoveData; lang: "en" | "ne" }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <p className="font-semibold text-ink">{move.productName}</p>
      {move.supplierName && <p className="text-xs text-ink-muted">{move.supplierName}{move.supplierBillNo && ` · ${move.supplierBillNo}`}</p>}
      {move.costTotal != null && <p className="text-xs text-ink-muted">{lang === "ne" ? "खरिद लागत" : "Purchase cost"} {formatNPR(move.costTotal)}</p>}
      {move.purchaseBillId && (
        <Link href={`/bills?bill=${encodeURIComponent(move.purchaseBillId)}`} className="text-xs font-medium text-brand-ink underline underline-offset-2">
          {lang === "ne" ? "खरिद बिल हेर्नुहोस्" : "View purchase bill"}
        </Link>
      )}
      {move.note && <p className="text-xs text-ink-muted">{move.note}</p>}
    </div>
  );
}

function MovementQuantity({ move }: { move: StockMoveData }) {
  const incoming = move.delta > 0;
  const Arrow = incoming ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="font-mono text-xs font-bold">
      <span className={incoming ? "flex items-center text-status-success-text" : "flex items-center text-status-danger-text"}>
        <Arrow className="h-3.5 w-3.5" aria-hidden="true" />
        {incoming && "+"}{formatQuantity(move.delta)} {move.baseUnit}
      </span>
      {move.quantity !== null && move.unitName && move.unitName !== move.baseUnit && (
        <p className="mt-1 font-sans font-normal text-ink-muted">{formatQuantity(move.quantity)} {move.unitName}</p>
      )}
    </div>
  );
}

export function StockMovesTable({ moves }: { moves: StockMoveData[] }) {
  const { lang } = useLanguage();
  const caption = lang === "ne" ? "स्टक इतिहास" : "Stock movement history";

  return (
    <>
      {moves.length > 0 && (
        <ul aria-label={caption} className="space-y-2 md:hidden">
          {moves.map((move) => (
            <li key={move.id} className="space-y-2 rounded-xl border border-border bg-surface p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <MovementProduct move={move} lang={lang} />
                <MovementQuantity move={move} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusPill status={move.reason} />
                <time dateTime={move.createdAt} className="text-xs text-ink-muted">{formatDateTime(move.createdAt)}</time>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className={moves.length ? "hidden md:block" : undefined}>
        <DataTable
          data={moves}
          keyExtractor={(move) => move.id}
          caption={caption}
          emptyIcon={<History />}
          emptyTitle={lang === "ne" ? "मिल्ने कारोबार छैन" : "No matching movements"}
          emptyDescription={lang === "ne" ? "अर्को सामान वा कारोबारको प्रकार छान्नुहोस्।" : "Try another product or movement type."}
          columns={[
            {
              header: lang === "ne" ? "मिति" : "Date & Time",
              cell: (move) => <time dateTime={move.createdAt} className="font-mono text-xs text-ink-muted">{formatDateTime(move.createdAt)}</time>,
            },
            {
              header: lang === "ne" ? "सामानको नाम" : "Product",
              cell: (move) => <MovementProduct move={move} lang={lang} />,
            },
            {
              header: lang === "ne" ? "कारण" : "Reason",
              cell: (move) => <StatusPill status={move.reason} />,
            },
            {
              header: lang === "ne" ? "परिवर्तन" : "Quantity change",
              cell: (move) => <MovementQuantity move={move} />,
            },
          ]}
        />
      </div>
    </>
  );
}
