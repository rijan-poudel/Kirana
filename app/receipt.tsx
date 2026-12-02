"use client";

import { useShopProfile } from "@/components/shop-profile";
import { receiptLabel } from "@/lib/bill-number";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { rupeesInWords } from "@/lib/rupees-in-words";
import { nepalBsDate } from "@/lib/nepal-billing-date";
import type { ReceiptData } from "@/lib/types";

/**
 * The 80mm thermal receipt body. Pure markup so both the checkout success
 * dialog and the Reports "print again" dialog can render it; printing goes
 * through ReceiptPrintPortal (globals.css hides everything but #receipt-print
 * on paper and lets long receipts span pages).
 */
export default function Receipt({
  data,
  tenderedAmount,
  changeAmount,
  paymentQrDataUrl,
}: {
  data: ReceiptData;
  tenderedAmount?: number;
  changeAmount?: number;
  /** The shop's payment QR, pre-rendered server-side — printed so the
   *  customer can scan-to-pay at the till. */
  paymentQrDataUrl?: string | null;
}) {
  const currentShop = useShopProfile();
  const shop = data.seller ?? currentShop;
  const dueAmount = Math.max(data.totalAmount - data.paidAmount, 0);
  const advanceApplied = data.advanceApplied ?? 0;
  const received = Math.max(data.paidAmount - advanceApplied, 0);
  const tenders = (data.payments ?? []).filter((payment) => payment.method !== "UDHARO" && payment.amount > 0);
  return (
    <div className="font-mono text-[11px] leading-snug text-paper-ink">
      {(data.logoUrl || currentShop.logo) && (
        <div className="mb-1 text-center">
          <img src={data.logoUrl || currentShop.logo} alt="Logo" className="mx-auto max-h-12 max-w-[120px] object-contain" />
        </div>
      )}
      <p className="text-center text-sm font-bold uppercase">{shop.name}</p>
      <p className="text-center">{shop.address}</p>
      {shop.phone && <p className="text-center">{shop.phone}</p>}
      {shop.pan && <p className="text-center">PAN: {shop.pan}</p>}
      <p className="mt-1 text-center font-bold">
        {data.isPanBill ? "Historical tax bill copy (प्रतिलिपि)" : data.type === "PAYMENT" ? "Payment receipt" : data.type === "PAYOUT" ? "Refund record" : data.seller?.pan ? "PAN sale · प्यान बिक्री" : "Receipt"} #
        {receiptLabel(data.billNumber, data.id)}
      </p>
      <p className="text-center text-[10px]">
        {(() => {
          const bs = nepalBsDate(new Date(data.createdAt));
          return bs ? `${bs.formattedNe.split(",")[0]} (BS) · ` : "";
        })()}
        {new Date(data.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", hour12: false }) + " NPT"}
      </p>
      <p className="text-center font-bold tracking-wider">INTERNAL RECORD · आन्तरिक अभिलेख</p>
      {data.buyerPan && <p className="text-center">Buyer PAN: {data.buyerPan}</p>}
      {data.buyerAddress && <p className="text-center">Buyer address: {data.buyerAddress}</p>}
      {data.operatorName && <p className="text-center text-[10px]">Operator: {data.operatorName}</p>}
      {data.customerLabel && <p className="text-center font-bold">Customer: {data.customerLabel}</p>}
      <div className="my-1 border-t border-dashed border-paper-ink/40" />
      {data.items.map((item, index) => {
        // The "× rate" segment only prints when it reconciles with the line
        // subtotal at two decimals. A pack billed at Rs. 100/dozen stores a
        // repeating per-piece rate (8.3333…) — printing "12 pcs × Rs. 8.33"
        // above "100.00" would read as a maths error on paper.
        const priceShown = round2(item.unitPrice);
        const priceAddsUp = Math.abs(round2(priceShown * item.quantity) - round2(item.subtotal)) < 0.005;
        return (
          <div key={index} className="flex justify-between gap-2">
            <span className="min-w-0">
              {index + 1}. {formatQuantity(item.quantity)} {item.unitName || item.baseUnit}{" "}
              {priceAddsUp ? <>× {formatNPR(item.unitPrice)} </> : null}
              {item.name}
            </span>
            <span className="shrink-0">{formatNPR(item.subtotal)}</span>
          </div>
        );
      })}
      <div className="my-1 border-t border-dashed border-paper-ink/40" />
      {(data.discountAmount ?? 0) > 0 && (
        <div className="flex justify-between">
          <span>DISCOUNT{data.discountNote ? ` (${data.discountNote})` : ""}</span>
          <span>−{formatNPR(data.discountAmount ?? 0)}</span>
        </div>
      )}
      <div className="flex justify-between font-bold">
        <span>TOTAL</span>
        <span>{formatNPR(data.totalAmount)}</span>
      </div>
      {data.seller && !data.isPanBill && <>
        <p>In words: {rupeesInWords(data.totalAmount)}</p>
        <p>Payment: {data.payments?.map(p => p.method).join(" + ") || data.paymentStatus}</p>
      </>}
      {data.isPanBill && (
        <div className="my-1 border-t border-dashed border-paper-ink/30 pt-1 text-[10px]">
          <div className="flex justify-between">
            <span>TAXABLE (करयोग्य रकम)</span>
            <span>{data.taxableAmount == null ? "—" : formatNPR(data.taxableAmount)}</span>
          </div>
          <div className="flex justify-between">
            <span>13% VAT (मू.अ.कर)</span>
            <span>{data.vatAmount == null ? "—" : formatNPR(data.vatAmount)}</span>
          </div>
        </div>
      )}
      <div className="flex justify-between">
        <span>PAID</span>
        <span>{formatNPR(received)}</span>
      </div>
      {(tenders.length > 1 || tenders.some((payment) => payment.method !== "CASH")) && (
        <div className="my-0.5 pl-2 text-[10px] opacity-90">
          {tenders.map((p, idx) => (
            <div key={idx} className="flex justify-between">
              <span>• {p.method}{p.reference ? ` (${p.reference})` : ""}</span>
              <span>{formatNPR(p.amount)}</span>
            </div>
          ))}
        </div>
      )}
      {advanceApplied > 0 && (
        <div className="flex justify-between">
          <span>ADVANCE USED</span>
          <span>{formatNPR(advanceApplied)}</span>
        </div>
      )}
      {typeof tenderedAmount === "number" && typeof changeAmount === "number" && changeAmount > 0 && (
        <>
          <div className="flex justify-between">
            <span>TENDERED (दिएको)</span>
            <span>{formatNPR(tenderedAmount)}</span>
          </div>
          <div className="flex justify-between font-bold">
            <span>CHANGE (फिर्ता)</span>
            <span>{formatNPR(changeAmount)}</span>
          </div>
        </>
      )}
      {dueAmount > 0 && (
        <div className="flex justify-between font-bold">
          <span>UDHARO{data.customerLabel ? ` (${data.customerLabel})` : ""}</span>
          <span>{formatNPR(dueAmount)}</span>
        </div>
      )}
      {paymentQrDataUrl && dueAmount > 0 && (data.type === "RETAIL" || data.type === "WHOLESALE") && (
        <div className="mt-2 border-t border-dashed border-paper-ink/40 pt-2 text-center">
          <img src={paymentQrDataUrl} alt="Payment QR" className="mx-auto h-24 w-24" />
          <p className="font-bold tracking-wider">SCAN TO PAY (फोनपे/खल्ती)</p>
        </div>
      )}
      {data.seller && <p className="mt-6 border-t border-dashed text-center">Authorized signature · अधिकृत हस्ताक्षर</p>}
      <p className="mt-2 text-center font-bold">धन्यवाद! पुन: पाल्नुहोला (Thank you, visit again!)</p>
      <p className="text-center text-[9px] text-paper-ink/70">सामान साट्न ७ दिनभित्र सक्कल बिलसहित सम्पर्क गर्नुहोला।</p>
    </div>
  );
}
