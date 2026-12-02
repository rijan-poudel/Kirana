import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { nepalDateKey, nepalDateRange } from "@/lib/nepal-billing-date";
import { getLang, tFor } from "@/lib/server-lang";
import { readReturnRegister } from "@/lib/sales-register";
import { receiptLabel } from "@/lib/bill-number";
import { getPinStatus } from "@/lib/pin";
import { formatNPR } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sales returns" };

export default async function ReturnsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = tFor(await getLang());
  const { pinSet, unlocked } = await getPinStatus();
  if (pinSet && !unlocked) return <Link href="/reports">{t("Unlock Reports to view returns", "फिर्ता विवरण हेर्न प्रतिवेदन अनलक गर्नुहोस्")}</Link>;
  const query = await searchParams;
  const today = nepalDateKey(new Date());
  const from = typeof query.from === "string" ? query.from : today;
  const to = typeof query.to === "string" ? query.to : today;
  const period = nepalDateRange(from, to);
  const rangeParams = new URLSearchParams({ from, to }).toString();
  const result = period && await readReturnRegister(period, typeof query.page === "string" ? query.page : undefined);
  const methodLabel = (method: string) => method === "KHATA" ? t("Khata credit", "खातामा जम्मा") : method === "CASH" ? t("Cash", "नगद") : method;
  return <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
    <Link className="text-sm underline" href={"/reports/register" + (period ? "?" + rangeParams : "")}>← {t("PAN sales register", "प्यान बिक्री अभिलेख")}</Link>
    <h1 className="text-2xl font-semibold">{t("Sales returns", "बिक्री फिर्ता")}</h1>
    <form className="flex flex-wrap items-end gap-3 text-sm">
      <label className="grid gap-1">{t("Return date from (AD)", "फिर्ता मिति देखि (ई.सं.)")}<Input type="date" name="from" defaultValue={from} required /></label>
      <label className="grid gap-1">{t("To (AD)", "सम्म (ई.सं.)")}<Input type="date" name="to" defaultValue={to} required /></label>
      <Button type="submit">{t("Show returns", "फिर्ता हेर्नुहोस्")}</Button>
    </form>
    {!result ? <p role="alert">{t("Choose a valid date range.", "सही मिति छान्नुहोस्।")}</p> : <>
      {result.count > 0 && <dl className="flex flex-wrap gap-5 border-y py-3">
        {result.totals.map(group => <div key={group.refundMethod}><dt className="text-sm text-muted-foreground">{methodLabel(group.refundMethod)} ({group._count})</dt>
          <dd className="font-semibold tabular-nums">{formatNPR(group._sum.totalRefund ?? 0)}</dd></div>)}
      </dl>}
      {result.count ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <caption className="pb-2 text-left font-medium">{t("Recorded returns", "दर्ता भएका फिर्ता")} ({result.count})</caption>
        <thead><tr>{[t("Return date", "फिर्ता मिति"), t("Original bill", "मूल बिल"), t("Refund method", "फिर्ताको माध्यम"), t("Amount", "रकम"), t("Reason", "कारण")].map(h => <th key={h} scope="col" className="p-2">{h}</th>)}</tr></thead>
        <tbody>{result.rows.map(row => {
          const sale = row.transaction;
          const day = sale && nepalDateKey(sale.createdAt);
          const bill = sale && receiptLabel(sale.billNumber, sale.id);
          return <tr key={row.id} className="border-t [&>td]:p-2"><td>{nepalDateKey(row.createdAt)}</td>
            <td>{day && bill ? <Link className="underline" href={"/reports/register?" + new URLSearchParams({ from: day, to: day, bill })}>{bill}</Link> : t("No linked bill", "बिल जोडिएको छैन")}</td>
            <td>{methodLabel(row.refundMethod)}</td><td className="whitespace-nowrap tabular-nums">{formatNPR(row.totalRefund)}</td><td>{row.reason || "—"}</td></tr>;
        })}</tbody></table></div> : <p>{t("No returns recorded in this period.", "यस अवधिमा फिर्ता दर्ता भएको छैन।")}</p>}
      {result.pages > 1 && <nav className="flex gap-4" aria-label={t("Return pages", "फिर्ताका पृष्ठ")}>
        {result.page > 1 && <Link href={"?" + rangeParams + "&page=" + (result.page - 1)}>{t("Previous", "अघिल्लो")}</Link>}
        <span>{result.page} / {result.pages}</span>
        {result.page < result.pages && <Link href={"?" + rangeParams + "&page=" + (result.page + 1)}>{t("Next", "अर्को")}</Link>}
      </nav>}
      <a className="text-sm underline" download href={"/api/export?kind=sales-returns&" + rangeParams}>{t("Download returns CSV", "फिर्ता विवरण CSV डाउनलोड")}</a>
    </>}
  </main>;
}
