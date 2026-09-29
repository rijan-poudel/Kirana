import { APP_LOCATION, APP_NAME } from "@/lib/constants";
import { receiptLabel } from "@/lib/bill-number";
import { formatDateTime, formatNPR, formatQuantity } from "@/lib/format";
import type { ReceiptData } from "@/lib/types";

/**
 * The 80mm thermal receipt body. Pure markup so both the checkout success
 * dialog and the Reports "print again" dialog can render it; the print CSS in
 * globals.css makes `#receipt-print` the only visible thing on paper.
 */
export default function Receipt({
  data,
  tenderedAmount,
  changeAmount,
}: {
  data: ReceiptData;
  tenderedAmount?: number;
  changeAmount?: number;
}) {
  const dueAmount = Math.max(data.totalAmount - data.paidAmount, 0);
  const advanceApplied = data.advanceApplied ?? 0;
  const cashPaid = Math.max(data.paidAmount - advanceApplied, 0);
  return (
    <div className="font-mono text-[11px] leading-snug text-black">
      <p className="text-center text-sm font-bold uppercase">{APP_NAME}</p>
      <p className="text-center">{APP_LOCATION}</p>
      <p className="mt-1 text-center">
        {data.isPanBill ? "Tax Invoice" : "Receipt"} #
        {receiptLabel(data.billNumber, data.id)} — {formatDateTime(data.createdAt)}
      </p>
      <p className="text-center font-bold tracking-wider">{data.type === "WHOLESALE" ? "WHOLESALE (थोक)" : "RETAIL (खुद्रा)"}</p>
      {data.customerLabel && <p className="text-center font-bold">Customer: {data.customerLabel}</p>}
      <div className="my-1 border-t border-dashed border-black/40" />
      {data.items.map((item, index) => (
        <div key={index} className="flex justify-between gap-2">
          <span className="min-w-0">
            {formatQuantity(item.quantity)} {item.unitName || item.baseUnit} × {formatNPR(item.unitPrice)} {item.name}
          </span>
          <span className="shrink-0">{formatNPR(item.subtotal)}</span>
        </div>
      ))}
      <div className="my-1 border-t border-dashed border-black/40" />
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
      <div className="flex justify-between">
        <span>PAID</span>
        <span>{formatNPR(cashPaid)}</span>
      </div>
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
      <p className="mt-2 text-center">धन्यवाद! Please come again.</p>
    </div>
  );
}
