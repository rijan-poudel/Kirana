import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardList, History, Package, ReceiptText, ShoppingCart } from "lucide-react";
import prisma from "@/lib/prisma";
import { getLang, tFor } from "@/lib/server-lang";
import { formatQuantity } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { StockMovesTable } from "../stock-moves-table";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stock overview" };

export default async function StockOverview() {
  const [lang, total, empty, low, openOrders, attention, recent] = await Promise.all([
    getLang(),
    prisma.product.count({ where: { archivedAt: null } }),
    prisma.product.count({ where: { archivedAt: null, stockQuantity: { lte: 0 } } }),
    prisma.product.count({ where: { archivedAt: null, stockQuantity: { gt: 0, lte: prisma.product.fields.lowStockAt } } }),
    prisma.supplierOrder.count({ where: { status: "OPEN" } }),
    prisma.product.findMany({ where: { archivedAt: null, stockQuantity: { lte: prisma.product.fields.lowStockAt } }, orderBy: [{ stockQuantity: "asc" }, { name: "asc" }], take: 8, select: { id: true, name: true, stockQuantity: true, baseUnit: true } }),
    prisma.stockMove.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 8, include: { product: { select: { name: true, baseUnit: true } }, supplier: { select: { name: true } } } }),
  ]);
  const t = tFor(lang);
  const metrics = [
    { label: t("Products", "सामान"), value: total, href: "/inventory" },
    { label: t("Out of stock", "स्टक सकिएको"), value: empty, href: "/inventory?filter=out" },
    { label: t("Low stock", "कम स्टक"), value: low, href: "/inventory?filter=low" },
    { label: t("Open supplier orders", "बाँकी अर्डर"), value: openOrders, href: "/reorder/orders" },
  ];
  const tasks = [
    { label: t("Receive stock", "स्टक दाखिला"), icon: ArrowDownToLine, href: "/inventory/move" },
    { label: t("Stock out", "स्टक निकासा"), icon: ArrowUpFromLine, href: "/inventory/move?kind=out" },
    { label: t("Count stock", "स्टक गणना"), icon: ClipboardList, href: "/count" },
    { label: t("Plan orders", "पुनः अर्डर"), icon: ShoppingCart, href: "/reorder" },
    { label: t("Open billing counter", "बिलिङ काउन्टर खोल्नुहोस्"), icon: ReceiptText, href: "/" },
  ];
  return <>
    <PageHeader title={t("Stock overview", "स्टक अवस्था")} subtitle={t("Check shortages, receive goods and keep stock up to date.", "स्टकको कमी हेर्नुहोस्, सामान दाखिला गर्नुहोस् र मौज्दात मिलाउनुहोस्।")} icon={<Package size={22}/>} actions={<Link href="/inventory" className={buttonVariants({variant:"outline"})}>{t("View all stock", "सबै स्टक हेर्नुहोस्")}</Link>}/>
    <div className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden rounded-control border border-border bg-surface sm:grid-cols-4 sm:divide-y-0">
      {metrics.map(metric => <Link key={metric.href} href={metric.href} className="min-w-0 p-4 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-ring">
        <p className="text-sm text-ink-muted">{metric.label}</p><p className="mt-1 font-heading text-3xl font-semibold tabular-nums">{metric.value}</p>
      </Link>)}
    </div>
    <div className="my-5 flex flex-wrap gap-2">
      {tasks.map(({label, icon: Icon, href}, index) => <Link key={href} href={href} className={buttonVariants({variant:index === 0 ? "default" : "outline"})}><Icon size={16}/>{label}</Link>)}
    </div>
    <section className="surface-card mb-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3"><h2 className="font-semibold">{t("Needs replenishment", "थप्नुपर्ने सामान")}</h2><Link className="text-sm font-medium text-brand-ink" href="/reorder">{t("Review reorder list", "पुनः अर्डर सूची")}</Link></div>
      {attention.length ? <ul className="divide-y divide-border">{attention.map(p => <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><span className="min-w-0 break-words text-sm font-medium">{p.name}</span><div className="flex items-center gap-4"><span className="text-sm tabular-nums">{formatQuantity(p.stockQuantity)} {p.baseUnit}</span><Link href={`/inventory/move?product=${encodeURIComponent(p.id)}`} className="text-sm font-medium text-brand-ink">{t("Receive", "दाखिला")}</Link></div></li>)}</ul> : <p className="p-4 text-sm text-ink-muted">{t("No products below their reorder level.", "थप्नुपर्ने सामान छैन।")}</p>}
    </section>
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t("Recent stock movements", "हालैका स्टक कारोबार")}</h2><Link href="/inventory/history" className="flex items-center gap-2 text-sm font-medium text-brand-ink"><History size={16}/>{t("Full history", "पूरा इतिहास")}</Link></div>
      <StockMovesTable moves={recent.map(m => ({id:m.id, productName:m.product.name, baseUnit:m.product.baseUnit, delta:m.delta, reason:m.reason, note:m.note, unitName:m.unitName, quantity:m.quantity, supplierName:m.supplier?.name ?? null,supplierBillNo:m.supplierBillNo,purchaseBillId:m.purchaseBillId,costTotal:m.costTotal,createdAt:m.createdAt.toISOString()}))}/>
    </section>
  </>;
}
