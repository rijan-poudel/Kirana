import { getPaymentQrDataUrl, getReceiptWidthMm } from "@/actions/payment-qr-actions";
import Link from "next/link";
import { ReceiptPrintButton } from "@/components/receipt-print-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { receiptLabel } from "@/lib/bill-number";
import { formatNPR } from "@/lib/format";
import { nepalDateKey, nepalDateRange } from "@/lib/nepal-billing-date";
import { getPinStatus } from "@/lib/pin";
import { readSalesRegister } from "@/lib/sales-register";
import { getLang, tFor } from "@/lib/server-lang";
import type { ReceiptData } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "PAN sales register" };

export default async function RegisterPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = tFor(await getLang());
  const { pinSet, unlocked } = await getPinStatus();
  if (pinSet && !unlocked) return <Link href="/reports">{t("Unlock Reports to view the register", "बिक्री अभिलेख हेर्न प्रतिवेदन अनलक गर्नुहोस्")}</Link>;
  const query = await searchParams;
  const today = nepalDateKey(new Date());
  const from = typeof query.from === "string" ? query.from : today;
  const to = typeof query.to === "string" ? query.to : today;
  const createdAt = nepalDateRange(from, to);
  const number = typeof query.bill === "string" ? query.bill.trim() : "";
  const status = query.status === "active" || query.status === "cancelled" ? query.status : "all";
  const params = new URLSearchParams({ from, to });
  const periodUrl = "/reports/register?" + params;
  const exportUrl = "/api/export?kind=pan-register&" + params;
  if (number) params.set("bill", number);
  if (status !== "all") params.set("status", status);
  const pageLink = (page: number) => "?" + params + "&page=" + page;
  const [result, receiptWidthMm, paymentQrDataUrl] = createdAt ? await Promise.all([
    readSalesRegister(createdAt, number, status, typeof query.page === "string" ? query.page : undefined),
    getReceiptWidthMm(), getPaymentQrDataUrl(),
  ]) : [null, undefined, null];
  return <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
    <Link className="text-sm underline" href={createdAt ? "/reports?" + new URLSearchParams(from === to ? { date: from } : { from, to }) : "/reports"}>← {t("Reports", "प्रतिवेदन")}</Link>
    <h1 className="text-2xl font-semibold">{t("PAN sales register", "प्यान बिक्री अभिलेख")}</h1>
    <form key={params.toString()} className="grid gap-3 rounded-control border bg-surface p-4 text-sm sm:grid-cols-2 lg:flex lg:items-end">
      <label className="grid gap-1">{t("From (AD)", "देखि (ई.सं.)")}<Input type="date" name="from" defaultValue={from} required /></label>
      <label className="grid gap-1">{t("To (AD)", "सम्म (ई.सं.)")}<Input type="date" name="to" defaultValue={to} required /></label>
      <label className="grid gap-1">{t("Bill number", "बिल नम्बर")}<Input name="bill" defaultValue={number} placeholder="2083/84-00001" /></label>
      <div className="grid gap-1"><label htmlFor="register-status">{t("Status", "स्थिति")}</label><NativeSelect id="register-status" name="status" defaultValue={status}>
        <option value="all">{t("All bills", "सबै बिल")}</option><option value="active">{t("Active", "कायम")}</option><option value="cancelled">{t("Cancelled", "रद्द")}</option>
      </NativeSelect></div>
      <Button type="submit">{t("Show bills", "बिल हेर्नुहोस्")}</Button>
      {(number || status !== "all") && <Link className="self-center underline" href={periodUrl}>{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Link>}
    </form>
    {!result ? <p role="alert">{t("Choose a valid date range. The end date must be on or after the start date.", "सही मिति छान्नुहोस्। अन्तिम मिति सुरु मिति वा त्यसपछिको हुनुपर्छ।")}</p> : <>
      <Link className="inline-block text-sm underline" href={"/reports/register/returns?" + new URLSearchParams({ from, to })}>{t("View sales returns for this period", "यस अवधिको बिक्री फिर्ता हेर्नुहोस्")}</Link>
      <section aria-label={t("Period totals", "अवधिको जम्मा")} className="grid gap-3 sm:grid-cols-2">
        {([[t("Active bills this period", "यस अवधिका कायम बिल"), result.active], [t("Cancelled bills this period", "यस अवधिका रद्द बिल"), result.cancelled]] as const).map(([label, totals]) => {
          return <div className="rounded-control border p-4" key={label}><p className="text-sm text-muted-foreground">{label} ({totals._count})</p><strong className="text-xl tabular-nums">{formatNPR(totals._sum.totalAmount ?? 0)}</strong></div>;
        })}
      </section>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <caption className="pb-2 text-left font-medium">{t("Matching bills", "मिलेका बिल")} ({result.count})</caption>
        <thead><tr>{[t("Date (Nepal)", "मिति (नेपाल)"), t("Bill", "बिल"), t("Buyer", "खरिदकर्ता"), t("Amount", "रकम"), t("Status / reason", "स्थिति / कारण"), t("Print requests", "प्रिन्ट अनुरोध"), t("Receipt", "रसिद")].map(h => <th scope="col" className="p-2" key={h}>{h}</th>)}</tr></thead>
        <tbody>{result.bills.map(b => {
          const saved: ReceiptData | null = b.receiptSnapshot ? JSON.parse(b.receiptSnapshot) : null;
          return <tr key={b.id} className="border-t [&>td]:p-2"><td className="whitespace-nowrap">{nepalDateKey(b.createdAt)}</td><td className="whitespace-nowrap font-medium">{receiptLabel(b.billNumber, b.id)}</td>
            <td>{(saved ? saved.customerLabel : b.customer?.name) ?? t("Walk-in", "खुद्रा ग्राहक")}</td><td className="whitespace-nowrap tabular-nums">{formatNPR(b.totalAmount)}</td>
            <td>{b.cancelledAt ? [t("Cancelled", "रद्द"), nepalDateKey(b.cancelledAt), b.cancelReason, b.cancelledBy].filter(Boolean).join(" · ") : t("Active", "कायम")}</td>
            <td>{b.printCount}</td><td><ReceiptPrintButton id={b.id} widthMm={receiptWidthMm} paymentQrDataUrl={paymentQrDataUrl} /></td></tr>;
        })}</tbody></table></div>
      {!result.count && <p>{t("No bills match these dates and filters.", "यी मिति र फिल्टरसँग मिल्ने बिल भेटिएन।")}</p>}
      {result.pages > 1 && <nav aria-label={t("Register pages", "अभिलेखका पृष्ठ")} className="flex gap-4">
        {result.page > 1 && <Link href={pageLink(result.page - 1)}>{t("Previous", "अघिल्लो")}</Link>}
        <span>{t("Page", "पृष्ठ")} {result.page} / {result.pages}</span>
        {result.page < result.pages && <Link href={pageLink(result.page + 1)}>{t("Next", "अर्को")}</Link>}
      </nav>}
      <section className="border-t pt-4">
        <h2 className="mb-2 font-medium">{t("Export all bills in this period", "यस अवधिका सबै बिल निर्यात गर्नुहोस्")}</h2>
        <nav aria-label={t("Register exports", "अभिलेख निर्यात")} className="flex flex-wrap gap-4 text-sm underline">
          <a download href={exportUrl}>CSV</a><a download href={exportUrl + "&format=xml"}>XML</a>
          <a href={exportUrl + "&format=print"}>{t("Print / save PDF", "प्रिन्ट / PDF सेभ")}</a>
        </nav>
      </section>
    </>}
  </main>;
}
