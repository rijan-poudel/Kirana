
import { NativeSelect } from "@/components/ui/native-select";
import Link from "next/link";
import { History } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import prisma from "@/lib/prisma";
import { getLang, tFor } from "@/lib/server-lang";
import { StockMovesTable } from "../stock-moves-table";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stock history" };

const PAGE_SIZE = 50;
const reasons = [
  ["PURCHASE", "Received stock", "स्टक थपिएको"],
  ["SALE", "Sale", "बिक्री"],
  ["DAMAGE", "Damage", "नोक्सानी"],
  ["RETURN", "Return", "फिर्ता"],
  ["ADJUST", "Adjustment", "मिलान"],
  ["COUNT", "Stock count", "स्टक गणना"],
  ["OPENING", "Opening stock", "सुरुको स्टक"],
  ["DELIVERY", "Delivery", "ढुवानी"],
  ["VOID", "Voided bill", "रद्द बिल"],
] as const;

export default async function StockHistoryPage({ searchParams }: {
  searchParams: Promise<{ product?: string; q?: string; reason?: string; page?: string }>;
}) {
  const [params, lang] = await Promise.all([searchParams, getLang()]);
  const t = tFor(lang);
  const productId = typeof params.product === "string" ? params.product : "";
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const reason = reasons.find(([value]) => value === params.reason)?.[0] ?? "";
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 100000 ? requestedPage : 1;

  const where: Prisma.StockMoveWhereInput = {
    productId: productId || undefined,
    reason: reason || undefined,
    OR: query ? [{ product: { name: { contains: query } } }, { note: { contains: query } }] : undefined,
  };
  const [product, rows] = await Promise.all([
    productId ? prisma.product.findUnique({ where: { id: productId }, select: { name: true } }) : null,
    prisma.stockMove.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      include: { product: { select: { name: true, baseUnit: true } }, supplier: { select: { name: true } } },
    }),
  ]);

  function pageHref(target: number) {
    const search = new URLSearchParams({ page: String(target) });
    if (productId) search.set("product", productId);
    if (query) search.set("q", query);
    if (reason) search.set("reason", reason);
    return `/inventory/history?${search}`;
  }

  return (
    <>
      <PageHeader
        title={t("Stock history", "स्टक इतिहास")}
        subtitle={product?.name ?? t("See what came in, what went out, and when.", "कुन सामान कहिले आयो वा गयो हेर्नुहोस्।")}
        icon={<History size={22} />}
        actions={productId && (
          <Link href="/inventory/history" className="rounded-full border border-border px-4 py-2 text-sm font-semibold text-ink hover:bg-brand-soft">
            {t("Show all products", "सबै सामान देखाउनुहोस्")}
          </Link>
        )}
      />
      <form action="/inventory/history" className="mb-4 flex flex-wrap items-center gap-2">
        {productId && <input type="hidden" name="product" value={productId} />}
        <Input name="q" defaultValue={query} placeholder={t("Search product or note", "सामान वा नोट खोज्नुहोस्")} aria-label={t("Search history", "इतिहास खोज्नुहोस्")} className="w-full sm:w-64" />
        <NativeSelect name="reason" defaultValue={reason} aria-label={t("Movement type", "कारोबारको प्रकार")} className="h-10 rounded-full border border-control-border bg-surface px-3 text-sm">
          <option value="">{t("All movement types", "सबै प्रकार")}</option>
          {reasons.map(([value, en, ne]) => <option key={value} value={value}>{t(en, ne)}</option>)}
        </NativeSelect>
        <Button type="submit" variant="outline">{t("Apply filters", "फिल्टर लगाउनुहोस्")}</Button>
        {(query || reason) && <Link href={productId ? `/inventory/history?${new URLSearchParams({ product: productId })}` : "/inventory/history"} className="inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold text-ink hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-ring">{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Link>}
      </form>
      <StockMovesTable moves={rows.slice(0, PAGE_SIZE).map((move) => ({
        id: move.id,
        productName: move.product.name,
        baseUnit: move.product.baseUnit,
        delta: move.delta,
        reason: move.reason,
        note: move.note,
        unitName: move.unitName,
        quantity: move.quantity,
        supplierName: move.supplier?.name ?? null,
        supplierBillNo: move.supplierBillNo,
        purchaseBillId: move.purchaseBillId,
        costTotal: move.costTotal,
        createdAt: move.createdAt.toISOString(),
      }))} />
      {(page > 1 || rows.length > PAGE_SIZE) && (
        <nav aria-label={t("History pages", "इतिहासका पाना")} className="mt-4 flex flex-wrap items-center gap-3">
          {page > 1 && <Link className="text-sm font-semibold text-brand-ink underline" href={pageHref(page - 1)}>{t("Newer movements", "नयाँ कारोबार")}</Link>}
          <span className="text-sm text-ink-muted">{t("Page", "पाना")} {page}</span>
          {rows.length > PAGE_SIZE && page < 100000 && <Link className="text-sm font-semibold text-brand-ink underline" href={pageHref(page + 1)}>{t("Older movements", "पुराना कारोबार")}</Link>}
        </nav>
      )}
    </>
  );
}
