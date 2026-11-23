"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useShopProfile } from "@/components/shop-profile";
import { formatDate, formatNPR, formatQuantity, round2 } from "@/lib/format";
import { isMoneyIn, isMoneyMovement, isMoneyOut, isSaleType } from "@/lib/transaction-types";
import type { CustomerOption, HistoryEntry } from "@/lib/types";

/**
 * "Print statement" — an A4 khata statement for one customer: header, balance,
 * every entry, totals, signature lines. Same print mechanism as the report
 * sheets (portalled #print-sheet + body.print-sheet class).
 */
export default function StatementPrint({
  customer,
  entries,
  totals,
  trigger,
  className,
}: {
  customer: CustomerOption;
  entries: HistoryEntry[];
  totals?: { billed: number; paid: number; refunded: number };
  trigger?: (onClick: () => void) => React.ReactNode;
  className?: string;
}) {
  const [printing, setPrinting] = useState(false);
  const cleanupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // The entry list is display-capped, so database-aggregated lifetime totals
  // win when provided — the printed statement must reconcile with the khata.
  const sales = entries.filter((e) => isSaleType(e.type));
  const billed = totals?.billed ?? round2(sales.reduce((sum, e) => sum + e.totalAmount, 0));
  // Cash in at the counter + khata settlements. Advance spent on a bill is
  // excluded from both totals here — it was handed over earlier and shows up as
  // the advance figure instead, so counting it twice would overstate the bill.
  const paid =
    totals?.paid ??
    round2(
      sales.reduce((sum, e) => sum + (e.paidAmount - e.advanceApplied), 0) +
        entries.filter((e) => isMoneyIn(e.type)).reduce((sum, e) => sum + e.totalAmount, 0),
    );
  const refunded =
    totals?.refunded ?? round2(entries.filter((e) => isMoneyOut(e.type)).reduce((sum, e) => sum + e.totalAmount, 0));

  return (
    <>
      {trigger ? (
        trigger(() => setPrinting(true))
      ) : (
        <Button variant="outline" className={className ?? "flex-1"} onClick={() => setPrinting(true)}>
          <Printer /> Print
        </Button>
      )}

      {printing &&
        createPortal(
          <div id="print-sheet">
            <StatementSheet customer={customer} entries={entries} billed={billed} paid={paid} refunded={refunded} />
          </div>,
          document.body,
        )}
    </>
  );
}

function StatementSheet({
  customer,
  entries,
  billed,
  paid,
  refunded,
}: {
  customer: CustomerOption;
  entries: HistoryEntry[];
  billed: number;
  paid: number;
  refunded: number;
}) {
  const outstanding = round2(Math.max(customer.currentBalance, 0));
  const advance = round2(Math.max(-customer.currentBalance, 0));
  const shop = useShopProfile();
  return (
    <div className="font-sans text-paper-ink">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-bold">{shop.name}</h1>
        <p className="text-sm">{shop.address}</p>
      </div>
      <p className="mt-1 text-lg font-bold">Khata Statement — {customer.name}</p>
      <p className="text-xs">
        {customer.phone ? `Phone ${customer.phone} • ` : ""}
        {customer.address ? `${customer.address} • ` : ""}as of {formatDate(new Date())}
      </p>

      <table className="mt-3 w-full border-collapse text-xs">
        <thead>
          <tr className="border-b-2 border-paper-ink">
            <th className="py-1 text-left">Date</th>
            <th className="py-1 text-left">Details</th>
            <th className="py-1 text-right">Bill</th>
            <th className="py-1 text-right">Paid</th>
            <th className="py-1 text-right">Due</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const when = formatDate(entry.createdAt);
            if (isMoneyMovement(entry.type)) {
              const outgoing = isMoneyOut(entry.type);
              return (
                <tr key={entry.id} className="border-b border-paper-ink/20">
                  <td className="py-1 whitespace-nowrap">{when}</td>
                  <td className="py-1 font-semibold">
                    {outgoing ? "Advance refunded to customer" : "Payment received — thank you"}
                  </td>
                  <td className="py-1 text-right">—</td>
                  {/* A refund is money handed back out — it shows as a negative
                      in the Paid column, never as a Due the customer owes. */}
                  <td className="py-1 text-right whitespace-nowrap">
                    {outgoing ? `−${formatNPR(entry.totalAmount)}` : formatNPR(entry.totalAmount)}
                  </td>
                  <td className="py-1 text-right whitespace-nowrap">—</td>
                </tr>
              );
            }
            const items = entry.items
              .map((i) => `${formatQuantity(i.quantity)} ${i.unitName || i.baseUnit} ${i.productName}`.trim())
              .join(", ");
            const due = round2(entry.totalAmount - entry.paidAmount);
            return (
              <tr key={entry.id} className="border-b border-paper-ink/20 align-top">
                <td className="py-1 whitespace-nowrap">{when}</td>
                <td className="py-1">{items}</td>
                <td className="py-1 text-right whitespace-nowrap">{formatNPR(entry.totalAmount)}</td>
                <td className="py-1 text-right whitespace-nowrap">
                  {formatNPR(entry.paidAmount - entry.advanceApplied)}
                </td>
                <td className={`py-1 text-right whitespace-nowrap ${due > 0 ? "font-bold" : ""}`}>
                  {due > 0 ? formatNPR(due) : "—"}
                </td>
              </tr>
            );
          })}
          {entries.length === 0 && (
            <tr>
              <td colSpan={5} className="py-2 text-center text-paper-ink/60">
                No transactions on this khata yet.
              </td>
            </tr>
          )}
          {entries.length >= 100 && (
            <tr>
              <td colSpan={5} className="py-1 text-xs text-paper-ink/60">
                The newest 100 entries are listed — the totals below cover the khata&apos;s full history.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <table className="mt-4 w-1/2 border-collapse text-sm">
        <tbody>
          <tr className="border-b border-paper-ink/20">
            <td className="py-1 font-semibold">Total billed</td>
            <td className="py-1 text-right whitespace-nowrap">{formatNPR(billed)}</td>
          </tr>
          <tr className="border-b border-paper-ink/20">
            <td className="py-1 font-semibold">Total paid</td>
            <td className="py-1 text-right whitespace-nowrap">{formatNPR(paid)}</td>
          </tr>
          {refunded > 0 && (
            <tr className="border-b border-paper-ink/20">
              <td className="py-1 font-semibold">Total refunded</td>
              <td className="py-1 text-right whitespace-nowrap">{formatNPR(refunded)}</td>
            </tr>
          )}
          <tr className="border-t-2 border-paper-ink">
            <td className="py-1 font-bold">{advance > 0 ? "Advance held with you" : "Outstanding balance"}</td>
            <td className="py-1 text-right font-bold whitespace-nowrap">
              {formatNPR(advance > 0 ? advance : outstanding)}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-8 flex gap-8 text-xs">
        <p className="flex-1 border-t border-paper-ink pt-1">Customer signature</p>
        <p className="flex-1 border-t border-paper-ink pt-1">For {shop.name}</p>
      </div>
    </div>
  );
}
