"use client";

import type { ReceiptData } from "@/lib/types";
import { formatNPR, formatQuantity, round2 } from "@/lib/format";
import { saleCashAmount } from "@/lib/sale-cash";
import { useLanguage } from "@/components/language";

export function VoidImpact({ bill }: { bill: Pick<ReceiptData,
  "items" | "paidAmount" | "advanceApplied" | "totalAmount" | "payments" | "customerLabel"
> }) {
  const { t } = useLanguage();
  const advanceApplied = bill.advanceApplied ?? 0;
  const cash = round2(saleCashAmount({ paidAmount: bill.paidAmount, advanceApplied, payments: bill.payments ?? [] }));
  const digital = round2((bill.payments ?? []).reduce((total, payment) =>
    payment.method === "CASH" || payment.method === "UDHARO" ? total : total + payment.amount, 0));
  const khata = bill.customerLabel ? round2(bill.totalAmount - (bill.paidAmount - advanceApplied)) : 0;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface-muted p-3 text-sm">
      <dl className="space-y-2">
        <div>
          <dt className="font-semibold">{t("Back to stock", "स्टकमा फर्कने")}</dt>
          <dd className="text-ink-muted">
            {bill.items.length > 0
              ? bill.items.map((item) => `${item.name} × ${formatQuantity(item.quantity)} ${item.baseUnit || item.unitName}`).join(", ")
              : "—"}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>{t("Cash removed from recorded sales", "नगद बिक्रीबाट घट्ने")}</dt><dd className="font-semibold">{formatNPR(cash)}</dd>
        </div>
        {digital > 0 && (
          <div className="flex justify-between gap-2">
            <dt>{t("Digital payments removed", "डिजिटल भुक्तानीबाट घट्ने")}</dt><dd className="font-semibold">{formatNPR(digital)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <dt>{t("Change to customer balance", "ग्राहकको बाँकीमा परिवर्तन")}</dt>
          <dd className="font-semibold">{khata > 0 ? "−" : khata < 0 ? "+" : ""}{formatNPR(Math.abs(khata))}</dd>
        </div>
      </dl>
      {(cash > 0 || digital > 0) && (
        <p className="text-xs text-ink-muted">{t("Refund the customer separately if money changed hands.", "रकम लिइसकेको भए ग्राहकलाई छुट्टै फिर्ता गर्नुहोस्।")}</p>
      )}
    </div>
  );
}
