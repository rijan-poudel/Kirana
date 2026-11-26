import { sellingPricePerStockUnit } from "@/lib/selling-units";
import { saleCost } from "@/lib/sale-cost";
import Link from "next/link";
import type { ReactNode } from "react";
import { Download } from "lucide-react";
import { MONEY_IN_TYPE, MONEY_OUT_TYPE, isMoneyOut } from "@/lib/transaction-types";
import {
  BadgePercent,
  Banknote,
  BarChart3,
  CircleDollarSign,
  HandCoins,
  ReceiptText,
  TrendingUp,
  Undo2,
  Wallet,
} from "lucide-react";
import prisma from "@/lib/prisma";
import { getPinStatus } from "@/lib/pin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { autoBackupIfNeeded } from "@/lib/backup";
import { getLang, tFor } from "@/lib/server-lang";
import { getPaymentQrDataUrl, getReceiptLogoUrl, getReceiptWidthMm } from "@/actions/payment-qr-actions";
import { saleCashAmount } from "@/lib/sale-cash";
import { parseCalendarDate } from "@/lib/calendar-date";
import { formatNPR, formatPercentage, formatQuantity, round2 } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { cn, describeRange, startOfDay, startOfToday, toDateKey } from "@/lib/utils";
import DateNav, { type ReportsView } from "./date-nav";
import DaySummaryPrint, { type DaySummaryData } from "./day-summary-print";
import PinLockScreen from "./pin-lock-screen";
import RangeSummaryPrint, { type RangeSummaryData } from "./range-summary-print";
import { CategoryPieChart, ReportsTabs, SalesTrendChart } from "./reports-tabs";
import TransactionsTable from "./transactions-table";
import type { ProductSalesRow, RangeDayRow, ReportRowData, ProductCardData, CustomerOption, SplitPaymentMethod } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata = { title: "Reports" };

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Chart-axis abbreviations — the trend's x-labels, in the page's language. */
const WEEKDAYS_SHORT_NE = ["आइत", "सोम", "मंगल", "बुध", "बिही", "शुक्र", "शनि"];
/** Range views list the newest 400 records — older ones stay in the CSV export. */
const RANGE_ROW_CAP = 400;
/** The day-by-day breakdown table shows at most this many days. */
const BREAKDOWN_DAY_CAP = 100;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; from?: string; to?: string; tab?: string }>;
}) {
  const params = await searchParams;
  // Server-side language: the EN/ने toggle writes the milan-lang cookie and
  // refreshes, so these strings follow it just like the client ones.
  const lang = await getLang();
  const t = tFor(lang);
  function validDate(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    try {
      return parseCalendarDate(value) ? value.trim() : undefined;
    } catch {
      return undefined;
    }
  }

  const from = validDate(params.from);
  const to = validDate(params.to);
  const view: ReportsView = from && to
    ? { mode: "range", fromKey: from <= to ? from : to, toKey: from <= to ? to : from }
    : { mode: "day", dateKey: validDate(params.date) ?? toDateKey(startOfToday()) };

  // The PIN gate comes before any numbers are fetched or rendered — a locked
  // visitor gets the wall, not the day's cash.
  const pinStatus = await getPinStatus();
  if (pinStatus.pinSet && !pinStatus.unlocked) {
    return <PinLockScreen />;
  }

  const rangeStart = view.mode === "range" ? startOfDay(view.fromKey) : startOfDay(view.dateKey);
  const rangeEndExclusive = new Date(rangeStart);
  if (view.mode === "range") {
    rangeEndExclusive.setTime(startOfDay(view.toKey).getTime() + DAY_MS);
  } else {
    rangeEndExclusive.setTime(rangeStart.getTime() + DAY_MS);
  }

  // Start the daily backup without blocking the report.
  void autoBackupIfNeeded();

  const [
    sales,
    payments,
    payouts,
    outstanding,
    products,
    allCustomers,
    purchases,
    supplierPayments,
    paymentQrDataUrl,
    receiptWidthMm,
    receiptLogoUrl,
    returnsList,
    lastSevenDaysTxns,
  ] = await Promise.all([
    prisma.transaction.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEndExclusive }, type: { in: ["RETAIL", "WHOLESALE"] } },
      orderBy: { createdAt: "desc" },
      include: {
        customer: { select: { name: true } },
        items: { include: { product: { select: { name: true, baseUnit: true, costPrice: true, category: true } } } },
        payments: true,
      },
    }),
    prisma.transaction.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEndExclusive }, type: MONEY_IN_TYPE },
      orderBy: { createdAt: "desc" },
      include: { customer: { select: { name: true } } },
    }),
    // Cash handed back out to customers who were sitting on an advance. Kept
    // apart from payments so a refund can never inflate the day's cash-in.
    prisma.transaction.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEndExclusive }, type: MONEY_OUT_TYPE },
      orderBy: { createdAt: "desc" },
      include: { customer: { select: { name: true } } },
    }),
    prisma.customer.aggregate({ _sum: { currentBalance: true }, where: { currentBalance: { gt: 0 } } }),
    prisma.product.findMany({
      select: {
        id: true,
        name: true,
        category: true,
        barcode: true,
        stockQuantity: true,
        baseUnit: true,
        lowStockAt: true,
        retailPrice: true,
        wholesalePrice: true,
        costPrice: true,
        sellAs: true,
        manufacturingDate: true,
        expiryDate: true,
        units: { select: { id: true, name: true, factor: true, wholesaleOnly: true, wholesalePrice: true, usage: true, retailPrice: true }, orderBy: { factor: "desc" } },
      },
      orderBy: { stockQuantity: "asc" },
    }),
    prisma.customer.findMany({ orderBy: [{ currentBalance: "desc" }, { name: "asc" }] }),
    // Vendor bills recorded in this window — the "how much did we buy" side.
    prisma.purchaseBill.aggregate({
      _sum: { totalAmount: true, vatAmount: true },
      _count: { _all: true },
      where: { createdAt: { gte: rangeStart, lt: rangeEndExclusive } },
    }),
    prisma.supplierPayment.aggregate({
      _sum: { amount: true },
      where: { createdAt: { gte: rangeStart, lt: rangeEndExclusive } },
    }),
    getPaymentQrDataUrl(),
    getReceiptWidthMm(),
    getReceiptLogoUrl(),
    prisma.returnRecord.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEndExclusive } },
      include: { items: true },
    }).catch(() => []),
    // Last-7-days sales for the analytics charts — independent of the selected
    // day/range so the trend is always the week just gone. Day-aligned.
    prisma.transaction.findMany({
      where: {
        createdAt: { gte: new Date(startOfToday().getTime() - 6 * DAY_MS) },
        type: { in: ["RETAIL", "WHOLESALE"] },
        paymentStatus: { not: "VOID" },
      },
      select: {
        createdAt: true,
        totalAmount: true,
        unitemizedCost: true,
        items: {
          select: {
            subtotal: true,
            quantity: true,
            costAtSale: true,
            product: { select: { id: true, name: true, category: true, baseUnit: true, costPrice: true } },
          },
        },
      },
    }).catch(() => []),
  ]);

  const productData: ProductCardData[] = products.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    barcode: p.barcode,
    retailPrice: p.retailPrice,
    wholesalePrice: p.wholesalePrice,
    costPrice: p.costPrice,
    sellAs: p.sellAs as ProductCardData["sellAs"],
    stockQuantity: p.stockQuantity,
    baseUnit: p.baseUnit,
    lowStockAt: p.lowStockAt,
    manufacturingDate: p.manufacturingDate?.toISOString() ?? null,
    expiryDate: p.expiryDate?.toISOString() ?? null,
    units: p.units.map((u) => ({ id: u.id, name: u.name, factor: u.factor, wholesaleOnly: u.wholesaleOnly, wholesalePrice: u.wholesalePrice, usage: u.usage, retailPrice: u.retailPrice })),
  }));

  const customerData: CustomerOption[] = allCustomers.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    address: c.address,
    currentBalance: c.currentBalance,
    isFavorite: c.isFavorite,
  }));

  // Method breakdown (Cash, Fonepay, eSewa, Khalti, Card, Bank, Udharo)
  const methodTotals = {
    CASH: 0,
    FONEPAY: 0,
    ESEWA: 0,
    KHALTI: 0,
    CARD: 0,
    BANK: 0,
    UDHARO: 0,
  };

  for (const s of sales) {
    if (s.payments && s.payments.length > 0) {
      for (const p of s.payments) {
        const m = p.method as keyof typeof methodTotals;
        if (m in methodTotals) {
          methodTotals[m] = round2(methodTotals[m] + p.amount);
        }
      }
    } else {
      // Legacy bill before Payment table
      if (s.paymentStatus === "UDHARO") {
        methodTotals.UDHARO = round2(methodTotals.UDHARO + s.totalAmount);
      } else {
        const cash = round2(saleCashAmount(s));
        const due = round2(Math.max(s.totalAmount - s.paidAmount, 0));
        methodTotals.CASH = round2(methodTotals.CASH + cash);
        if (due > 0) methodTotals.UDHARO = round2(methodTotals.UDHARO + due);
      }
    }
  }

  // Cash refunds given back to customers from returns
  const cashRefundsFromReturns = round2(
    returnsList.filter((r) => r.refundMethod === "CASH").reduce((sum, r) => sum + r.totalRefund, 0)
  );

  const cashFromSales = methodTotals.CASH;
  const udharoAdded = methodTotals.UDHARO;
  const creditPayments = round2(payments.reduce((sum, p) => sum + p.totalAmount, 0));
  const advanceRefunded = round2(payouts.reduce((sum, p) => sum + p.totalAmount, 0));

  const supplierCashOut = round2(supplierPayments._sum.amount ?? 0);
  const totalCash = round2(cashFromSales + creditPayments - advanceRefunded - cashRefundsFromReturns - supplierCashOut);
  const salesTotal = round2(sales.reduce((sum, t) => sum + t.totalAmount, 0));
  const discountsGiven = round2(sales.reduce((sum, t) => sum + t.discountAmount, 0));
  const costs = sales.map(saleCost);
  const cogs = costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0);
  const missingCost = costs.some((cost) => cost === null);
  const profit = missingCost ? null : round2(salesTotal - cogs);
  const profitMargin = profit !== null && salesTotal > 0 ? formatPercentage(profit / salesTotal) : null;
  const missingDeliveryCosts = sales.filter((sale) => sale.items.length === 0 && sale.unitemizedCost === null).length;
  const outstandingTotal = round2(outstanding._sum.currentBalance ?? 0);
  const lowStock = products.filter((p) => p.stockQuantity <= p.lowStockAt);
  const stockValue = round2(products.reduce((sum, p) => sum + p.stockQuantity * sellingPricePerStockUnit(p), 0));
  const stockValueCost = round2(products.reduce((sum, p) => sum + p.stockQuantity * p.costPrice, 0));
  const purchasesTotal = round2(purchases._sum.totalAmount ?? 0);
  const purchasesVat = round2(purchases._sum.vatAmount ?? 0);
  const purchasesCount = purchases._count._all;

  const rows: ReportRowData[] = [];
  for (const t of sales) {
    rows.push({
      id: t.id,
      billNumber: t.billNumber,
      isPanBill: t.isPanBill,
      taxableAmount: t.taxableAmount,
      vatAmount: t.vatAmount,
      operatorName: t.operatorName,
      time: t.createdAt.toISOString(),
      typeLabel: t.type,
      customerName: t.customer?.name ?? null,
      customerId: t.customerId,
      items: t.items.map((i) => ({
        productId: i.productId,
        name: i.product.name,
        quantity: i.quantity,
        unitName: i.unitName,
        baseUnit: i.product.baseUnit,
        unitPrice: i.unitPrice,
        subtotal: i.subtotal,
      })),
      totalAmount: t.totalAmount,
      discountAmount: t.discountAmount,
      discountNote: t.discountNote,
      paidAmount: t.paidAmount,
      advanceApplied: t.advanceApplied,
      paymentStatus: t.paymentStatus,
      payments: t.payments.map((p) => ({
        // The column is plain text; the receipt type is the narrow union.
        method: p.method as SplitPaymentMethod,
        amount: p.amount,
        reference: p.reference,
      })),
    });
  }
  for (const p of [...payments, ...payouts]) {
    const outgoing = isMoneyOut(p.type);
    rows.push({
      id: p.id,
      billNumber: null,
      isPanBill: false,
      time: p.createdAt.toISOString(),
      typeLabel: p.type,
      customerName: p.customer?.name ?? null,
      customerId: p.customerId,
      items: [],
      totalAmount: p.totalAmount,
      discountAmount: 0,
      discountNote: p.discountNote,
      // A refund is money out, so it is deliberately not "paid" — the table
      // keys the amount column off this.
      paidAmount: outgoing ? 0 : p.totalAmount,
      paymentStatus: "PAID",
    });
  }
  rows.sort((a, b) => (a.time < b.time ? 1 : -1));

  const isRange = view.mode === "range";
  // Day mode lists everything; range mode caps the on-screen table (the CSV
  // export always carries the full range).
  const visibleRows = isRange ? rows.slice(0, RANGE_ROW_CAP) : rows;

  // Day-by-day breakdown for the range closing sheet.
  const dayRows: RangeDayRow[] = [];
  if (isRange) {
    const byDay = new Map<string, { bills: number; sales: number; disc: number; cash: number; udharo: number }>();
    for (const t of sales) {
      const dayKey = toDateKey(t.createdAt);
      const acc = byDay.get(dayKey) ?? { bills: 0, sales: 0, disc: 0, cash: 0, udharo: 0 };
      acc.bills += 1;
      acc.sales += t.totalAmount;
      acc.disc += t.discountAmount;
      acc.cash += saleCashAmount(t);
      acc.udharo += Math.max(t.totalAmount - t.paidAmount, 0);
      byDay.set(dayKey, acc);
    }
    const paymentByDay = new Map<string, number>();
    for (const p of payments) {
      const dayKey = toDateKey(p.createdAt);
      paymentByDay.set(dayKey, (paymentByDay.get(dayKey) ?? 0) + p.totalAmount);
    }
    for (const p of payouts) {
      const dayKey = toDateKey(p.createdAt);
      paymentByDay.set(dayKey, (paymentByDay.get(dayKey) ?? 0) - p.totalAmount);
    }
    for (let time = rangeStart.getTime(); time < rangeEndExclusive.getTime(); time += DAY_MS) {
      const dayKey = toDateKey(new Date(time));
      const acc = byDay.get(dayKey);
      const credit = paymentByDay.get(dayKey) ?? 0;
      if (!acc && credit === 0) continue; // skip silent days in the breakdown
      dayRows.push({
        dateKey: dayKey,
        bills: acc?.bills ?? 0,
        salesTotal: round2(acc?.sales ?? 0),
        discounts: round2(acc?.disc ?? 0),
        cash: round2(acc?.cash ?? 0),
        udharoAdded: round2(acc?.udharo ?? 0),
        creditPayments: round2(credit),
      });
    }
  }

  // The screen keeps the breakdown readable by showing only the newest 100
  // days of a long range — but the Total row and the printed sheet always sum
  // the whole range, so nothing silently disappears from the money.
  const daysOmitted = Math.max(dayRows.length - BREAKDOWN_DAY_CAP, 0);
  const shownDays = daysOmitted > 0 ? dayRows.slice(-BREAKDOWN_DAY_CAP) : dayRows;

  // "What sold" — per-product quantity and revenue across the range, with
  // category subtotals. Costs give a rough per-product profit where set.
  const productSales: ProductSalesRow[] = [];
  const salesByProduct = new Map<string, ProductSalesRow>();
  for (const t of sales) {
    for (const item of t.items) {
      let row = salesByProduct.get(item.productId);
      if (!row) {
        row = {
          productId: item.productId,
          name: item.product.name,
          category: item.product.category || "General",
          quantitySold: 0,
          revenue: 0,
          cogs: 0,
        };
        salesByProduct.set(item.productId, row);
        productSales.push(row);
      }
      row.quantitySold = round2(row.quantitySold + item.quantity);
      row.revenue = round2(row.revenue + item.subtotal);
      // Cost frozen at sale time wins; old rows and uncosted goods fall back
      // to the product's current cost price.
      row.cogs = round2(row.cogs + item.quantity * (item.costAtSale ?? item.product.costPrice));
    }
  }
  productSales.sort((x, y) => y.revenue - x.revenue);
  const categorySales = [...new Set(productSales.map((p) => p.category))].map((category) => {
    const inCat = productSales.filter((p) => p.category === category);
    return {
      category,
      revenue: round2(inCat.reduce((sum, p) => sum + p.revenue, 0)),
      quantitySold: round2(inCat.reduce((sum, p) => sum + p.quantitySold, 0)),
    };
  }).sort((x, y) => y.revenue - x.revenue);

  const rangeSummary: RangeSummaryData = {
    label: describeRange(view.mode === "range" ? view.fromKey : view.dateKey, view.mode === "range" ? view.toKey : view.dateKey),
    bills: sales.length,
    salesTotal,
    discountsGiven,
    cashFromSales,
    creditPayments,
    advanceRefunded,
    cashRefundsFromReturns,
    supplierCashOut,
    udharoAdded,
    totalCash,
    profitToday: sales.length > 0 ? profit : null,
    purchasesTotal: purchasesCount > 0 ? purchasesTotal : null,
    outstandingTotal,
    days: shownDays,
    daysOmitted,
  };

  const daySummary: DaySummaryData = {
    dateKey: view.mode === "day" ? view.dateKey : view.fromKey,
    weekday: WEEKDAYS[rangeStart.getDay()],
    bills: sales.length,
    salesTotal,
    discountsGiven,
    cashFromSales,
    creditPayments,
    advanceRefunded,
    cashRefundsFromReturns,
    supplierCashOut,
    udharoAdded,
    totalCash,
    profitToday: sales.length > 0 ? profit : null,
    outstandingTotal,
  };

  const exportFrom = view.mode === "range" ? view.fromKey : view.dateKey;
  const exportTo = view.mode === "range" ? view.toKey : view.dateKey;
  const csvHref = `/api/export?from=${exportFrom}&to=${exportTo}`;
  const csvProductsHref = `${csvHref}&kind=products`;

  const metrics: {
    label: string;
    value: number | null;
    sub: string;
    icon: ReactNode;
    iconClass: string;
    valueClass: string;
  }[] = [
    {
      label: t("Cash from Sales", "बिक्रीबाट नगद"),
      value: cashFromSales,
      sub: `${sales.length} ${t("bills", "बिल")}`,
      icon: <Banknote size={20} />,
      iconClass: "bg-brand/10 text-brand-ink",
      valueClass: "text-ink",
    },
    {
      label: t("Recorded gross profit", "दर्ता भएको कुल नाफा"),
      value: profit,
      sub:
        missingCost
          ? missingDeliveryCosts > 0
            ? t("Some sales are missing stock costs, including text-only deliveries.", "विवरणमा मात्र रहेका डेलिभरीसहित केही बिक्रीको स्टक लागत छैन।")
            : t("Some products sold have no recorded cost.", "बेचिएका केही सामानको लागत दर्ता छैन।")
          : profitMargin
            ? `≈ ${profitMargin} ${t("margin, after COGS", "नाफा, लागत पछाडि")}`
            : t("no sales to report", "देखाउन कुनै बिक्री छैन"),
      icon: <TrendingUp size={20} />,
      iconClass: "bg-success/15 text-success",
      valueClass: "text-success",
    },
    {
      label: t("Udharo Added", "उधारो थपियो"),
      value: udharoAdded,
      sub: isRange ? t("credit given in range", "अवधिमा दिइएको उधारो") : t("credit given this day", "आज दिइएको उधारो"),
      icon: <HandCoins size={20} />,
      iconClass: "bg-warning/15 text-warning-foreground",
      valueClass: "text-warning-foreground",
    },
    {
      label: t("Credit Payments", "खाता भुक्तानी"),
      value: creditPayments,
      sub: `${payments.length} ${t("khata settlements", "खाता भुक्तानी")}`,
      icon: <Wallet size={20} />,
      iconClass: "bg-info/15 text-info",
      valueClass: "text-info",
    },
    // Only worth a card when money actually left the drawer for an advance.
    ...(advanceRefunded > 0
      ? [
          {
            label: t("Advance Refunded", "अग्रिम फिर्ता"),
            value: advanceRefunded,
            sub: `${payouts.length} ${t("refunds paid back out", "फिर्ता तिरियो")}`,
            icon: <Undo2 size={20} />,
            iconClass: "bg-danger/15 text-danger",
            valueClass: "text-danger",
          },
        ]
      : []),
    {
      label: t("Discounts Given", "दिइएको छूट"),
      value: discountsGiven,
      sub: isRange ? t("bhaansi off in range", "अवधिको छूट") : t("bhaansi off this day", "आजको छूट"),
      icon: <BadgePercent size={20} />,
      iconClass: "bg-danger/15 text-danger",
      valueClass: "text-danger",
    },
    {
      label: t("Supplier payments", "सप्लायर भुक्तानी"),
      value: supplierCashOut,
      sub: t("Payments recorded to suppliers", "सप्लायरलाई दर्ता गरिएको भुक्तानी"),
      icon: <Banknote size={20} />,
      iconClass: "bg-surface-muted text-ink-muted",
      valueClass: "text-ink",
    },
    {
      label: t("Net cash movement", "खुद नगद कारोबार"),
      value: totalCash,
      sub: isRange ? t("cash received less cash paid out", "प्राप्त नगदबाट भुक्तानी घटाएर") : t("before opening drawer cash", "सुरुको दराज नगद बाहेक"),
      icon: <CircleDollarSign size={20} />,
      iconClass: "bg-surface-muted text-brand-ink",
      valueClass: "text-brand-ink",
    },
  ];

  // ── Last 7 Days analytics (the charts the owner checks after close) ──
  const weekStart = startOfToday().getTime() - 6 * DAY_MS;
  const trend: { date: string; dayLabel: string; sales: number; profit: number | null; bills: number }[] = [];
  for (let i = 0; i < 7; i++) {
    const dayStart = new Date(weekStart + i * DAY_MS);
    const dayEnd = new Date(dayStart.getTime() + DAY_MS);
    const dayTxns = lastSevenDaysTxns.filter((tx) => tx.createdAt >= dayStart && tx.createdAt < dayEnd);
    const daySales = dayTxns.reduce((acc, tx) => acc + tx.totalAmount, 0);
    const dayCosts = dayTxns.map(saleCost);
    const dayCogs = dayCosts.reduce<number>((sum, cost) => sum + (cost ?? 0), 0);
    trend.push({
      date: `${dayStart.getFullYear()}-${String(dayStart.getMonth() + 1).padStart(2, "0")}-${String(dayStart.getDate()).padStart(2, "0")}`,
      dayLabel: lang === "ne"
        ? WEEKDAYS_SHORT_NE[dayStart.getDay()]
        : WEEKDAYS[dayStart.getDay()].slice(0, 3),
      sales: Math.round(daySales),
      profit: dayCosts.some((cost) => cost === null) ? null : Math.round(daySales - dayCogs),
      bills: dayTxns.length,
    });
  }

  const weekProductAgg = new Map<string, { name: string; category: string; quantity: number; baseUnit: string; revenue: number }>();
  const weekCategoryAgg = new Map<string, number>();
  for (const tx of lastSevenDaysTxns) {
    for (const item of tx.items) {
      const prod = item.product;
      if (!prod) continue;
      const curr = weekProductAgg.get(prod.id) ?? {
        name: prod.name,
        category: prod.category || "General",
        quantity: 0,
        baseUnit: prod.baseUnit,
        revenue: 0,
      };
      curr.quantity = Math.round((curr.quantity + item.quantity) * 100) / 100;
      curr.revenue = Math.round(curr.revenue + item.subtotal);
      weekProductAgg.set(prod.id, curr);
      const cat = prod.category || "General";
      weekCategoryAgg.set(cat, Math.round((weekCategoryAgg.get(cat) ?? 0) + item.subtotal));
    }
  }
  const weekTopProducts = Array.from(weekProductAgg.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const weekCategorySales = Array.from(weekCategoryAgg.entries())
    .map(([category, revenue]) => ({ category, revenue }))
    .sort((a, b) => b.revenue - a.revenue);


  // The page's concerns, one tab each — same content the page always had,
  // grouped so the money, the ledger, the printouts and the machine setup
  // don't share one endless scroll.
  const overview = (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map((m) => (
          <div key={m.label} className="surface-card min-w-0 p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-ink-muted">{m.label}</p>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-brand-ink`}>
                {m.icon}
              </span>
            </div>
            <p className={`mt-2 text-2xl font-bold text-ink`}>
              {m.value === null ? "—" : formatNPR(m.value)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">{m.sub}</p>
          </div>
        ))}
      </section>

      {/* Last 7 Days analytics — the week's shape at a glance (sales vs profit
          trend, what categories carried it, and the top sellers). */}
      <section className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-foreground">{t("Last 7 Days", "पछिल्ला ७ दिन")}</h2>
            <p className="text-xs text-muted-foreground">
              {t("How the week is going — sales vs. profit each day.", "हप्ता कसरी चल्दै छ — दिनको बिक्री र नाफा।")}
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-brand-ink">
              <span className="h-2 w-2 rounded-full bg-brand-ink" /> {t("Sales", "बिक्री")}
            </span>
            <span className="flex items-center gap-1.5 font-semibold text-ink-muted">
              <span className="h-2 w-2 rounded-full bg-ink-muted" /> {t("Profit", "नाफा")}
            </span>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <h3 className="mb-3 text-sm font-semibold text-ink">{t("Sales trend", "बिक्रीको प्रवृत्ति")}</h3>
            <SalesTrendChart data={trend} />
          </div>
          <div className="border-t border-border pt-5 lg:col-span-2 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
            <h3 className="mb-3 text-sm font-semibold text-ink">{t("Sales by category", "वर्ग अनुसार बिक्री")}</h3>
            <CategoryPieChart data={weekCategorySales} />
          </div>
        </div>
        {weekTopProducts.length > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">
              {t("Top sellers this week", "यस हप्ताका धेरै बिक्री हुने सामान")}
            </p>
            <div className="flex flex-wrap gap-2">
              {weekTopProducts.map((p, i) => (
                <span
                  key={`${p.name}-${i}`}
                  className="flex items-center gap-2 rounded-full border border-border bg-surface-muted/50 px-3 py-1.5 text-xs"
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand/10 font-mono text-xs font-bold text-brand-ink">
                    {i + 1}
                  </span>
                  <span className="font-semibold text-ink">{p.name}</span>
                  <span className="font-mono font-bold text-brand-ink">{formatNPR(p.revenue)}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {isRange && (
        <section className="surface-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-status-info-bg text-status-info-text">
              <ReceiptText size={18} />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">
                {t("Purchases recorded in this range:", "यो अवधिका खरिद:")} {formatNPR(purchasesTotal)}
                {purchasesVat > 0 ? <span className="font-normal text-muted-foreground"> ({t("input VAT", "भ्याट")} {formatNPR(purchasesVat)})</span> : null}
              </p>
              <p className="text-xs text-muted-foreground">
                {purchasesCount > 0
                  ? t(
                      `${purchasesCount} vendor bill${purchasesCount === 1 ? "" : "s"} captured on the Bills screen.`,
                      `${purchasesCount} बिल Bills स्क्रिनमा दर्ता छ।`,
                    )
                  : t(
                      "No vendor bills captured in this range yet — scan them on the Bills screen.",
                      "यो अवधिमा अझै कुनै बिल दर्ता छैन — Bills स्क्रिनमा स्क्यान गर्नुहोस्।",
                    )}
              </p>
            </div>
          </div>
          <Button variant="outline" render={<Link href="/bills" />}>
            <ReceiptText /> {t("Open Bills", "Bills खोल्नुहोस्")}
          </Button>
        </section>
      )}

      {isRange && productSales.length > 0 && (
        <section className="surface-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-foreground">{t("What sold", "के बिक्री भयो")}</h2>
              <p className="text-xs text-muted-foreground">
                {productSales.length} {t("products moved in", "सामान बिक्री भयो —")} {rangeSummary.label} — {t("sorted by revenue, to see what actually sells.", "आम्दानीका आधारमा — के साँच्चै बिक्छ।")}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {categorySales.map((c, i) => (
                <Badge key={`${c.category}-${i}`} variant="muted">
                  {c.category}: {formatNPR(c.revenue)}
                </Badge>
              ))}
            </div>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm md:min-w-[560px]">
              <thead>
                <tr className="border-b-2 border-border bg-surface-muted/50 text-xs font-semibold tracking-wider text-ink-muted uppercase">
                  <th className="px-3 py-2.5 text-left font-extrabold">{t("Product", "सामान")}</th>
                  <th className="px-3 py-2.5 text-left font-extrabold">{t("Category", "वर्ग")}</th>
                  <th className="px-3 py-2.5 text-right font-extrabold">{t("Qty sold", "बिक्री मात्रा")}</th>
                  <th className="px-3 py-2.5 text-right font-extrabold">{t("Revenue", "आम्दानी")}</th>
                  <th className="px-3 py-2.5 text-right font-extrabold">{t("Gross profit*", "खुद नाफा*")}</th>
                </tr>
              </thead>
              <tbody>
                {productSales.slice(0, 25).map((p) => (
                  <tr key={p.productId} className="border-b border-border/40 last:border-0 hover:bg-brand-soft">
                    <td className="px-3 py-2.5 font-semibold text-foreground">{p.name}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{p.category}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">{formatQuantity(p.quantitySold)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">{formatNPR(p.revenue)}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap text-ink">
                      {p.cogs > 0 ? formatNPR(round2(p.revenue - p.cogs)) : <span className="text-muted-foreground">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {productSales.length > 25 && (
              <p className="mt-2 text-xs text-muted-foreground">
                {t("Showing the top 25 by revenue —", "आम्दानीका आधारमा उच्च 25 —")} {productSales.length - 25} {t("more in the CSV export.", "बाँकी CSV मा।")}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {t("*Gross profit needs cost prices set on products (Stock → Edit); “—” means the cost is unknown.", "*खुद नाफाका लागि लागत दर चाहिन्छ (स्टक → सच्याउनुहोस्); “—” को अर्थ लागत थाहा छैन।")}
            </p>
          </div>
        </section>
      )}

      <section className="surface-card p-5">
        <h2 className="text-lg font-bold text-foreground">{t("Stock health", "स्टक स्वास्थ्य")}</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-xs text-muted-foreground">{t("Outstanding khata", "बाँकी उधारो")}</p>
            <p className="mt-0.5 text-lg font-bold text-status-danger-text">
              {formatNPR(outstandingTotal)}
            </p>
          </div>
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-xs text-muted-foreground">{t("Stock value", "स्टक मूल्य")}</p>
            <p className="mt-0.5 text-lg font-bold">
              {formatNPR(stockValue)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">{t("selling value", "बिक्री मूल्य")} • {t("cost", "लागत")} {formatNPR(stockValueCost)}</p>
          </div>
        </div>
        <div className="mt-3">
          <p className="text-sm font-semibold text-foreground">{t("Low stock", "कम स्टक")} ({lowStock.length})</p>
          <div className="mt-2 space-y-1.5">
            {lowStock.length === 0 ? (
              <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm font-medium text-ink">
                {t("All products are well stocked.", "सबै सामान पर्याप्त छ।")}
              </p>
            ) : (
              <>
                {lowStock.slice(0, 6).map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2">
                    <span className="text-sm font-semibold text-foreground">{p.name}</span>
                    <Badge variant={p.stockQuantity <= 0 ? "destructive" : "warning"}>
                      {formatQuantity(p.stockQuantity)} {p.baseUnit} {t("left", "बाँकी")}
                    </Badge>
                  </div>
                ))}
                {lowStock.length > 6 && (
                  <p className="px-3 text-xs text-muted-foreground">
                    +{lowStock.length - 6} {t("more on the Stock screen.", "अरु स्टक स्क्रिनमा।")}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );

  const transactions = (
    <section className="surface-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
        <div>
          <h2 className="text-lg font-bold text-foreground">{isRange ? t("Transactions in the range", "अवधिका कारोबार") : t("Transactions of the day", "आजका कारोबार")}</h2>
          <p className="text-xs text-muted-foreground">
            {rows.length} {t("records", "अभिलेख")} • {t("sales worth", "बिक्री")} {formatNPR(salesTotal)}
            {discountsGiven > 0 ? ` • ${formatNPR(discountsGiven)} ${t("bhaansi given", "छूट दिइयो")}` : ""} • {t("use the ⋯ menu to edit a bill's lines, print a receipt again, or void a wrong bill.", "⋯ मेनुबाट बिल सच्याउन, रसिद फेरि छाप्न वा गलत बिल रद्द गर्न मिल्छ।")}
            {isRange && rows.length > visibleRows.length ? ` ${t("Showing the newest", "नयाँ")} ${RANGE_ROW_CAP} — CSV ${t("has all", "मा सबै")} ${rows.length}.` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" nativeButton={false} render={<a href={csvHref} download />}>
            <Download /> {t("Transactions CSV", "कारोबार CSV")}
          </Button>
          {isRange && (
            <Button variant="outline" nativeButton={false} render={<a href={csvProductsHref} download />}>
              <Download /> {t("Products CSV", "सामान CSV")}
            </Button>
          )}
        </div>
      </div>
      <TransactionsTable
        rows={visibleRows}
        products={productData}
        customers={customerData}
        paymentQrDataUrl={paymentQrDataUrl}
        receiptWidthMm={receiptWidthMm}
        receiptLogoUrl={receiptLogoUrl}
      />
    </section>
  );

  const closing = isRange ? (
    <>
      {shownDays.length > 0 && (
        <section className="surface-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div>
              <h2 className="text-lg font-bold text-foreground">{t("Day-by-day", "दिन-दर-दिन")}</h2>
              <p className="text-xs text-muted-foreground">
                {t("The monthly-closing breakdown — every day with activity in", "मासिक बन्दीको विवरण — कारोबार भएका दिनहरू:")} {rangeSummary.label}.
              </p>
            </div>
            <RangeSummaryPrint summary={rangeSummary} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm md:min-w-[640px]">
              <thead>
                <tr className="border-b-2 border-border bg-surface-muted/50 text-xs font-semibold tracking-wider text-ink-muted uppercase">
                  <th className="px-4 py-2.5 font-extrabold">{t("Date", "मिति")}</th>
                  <th className="px-4 py-2.5 text-right font-extrabold">{t("Bills", "बिल")}</th>
                  <th className="px-4 py-2.5 text-right font-extrabold">{t("Sales", "बिक्री")}</th>
                  <th className="px-4 py-2.5 text-right font-extrabold">{t("Bhaansi", "छूट")}</th>
                  <th className="px-4 py-2.5 text-right font-extrabold">{t("Cash in", "नगद")}</th>
                  <th className="px-4 py-2.5 text-right font-extrabold">{t("Udharo added", "उधारो थपियो")}</th>
                  <th className="px-4 py-2.5 text-right font-extrabold">{t("Credit payments", "खाता भुक्तानी")}</th>
                </tr>
              </thead>
              <tbody>
                {shownDays.map((day) => (
                  <tr key={day.dateKey} className="border-b border-border/40 last:border-0 hover:bg-brand-soft">
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <Link
                        href={`/reports?date=${day.dateKey}`}
                        prefetch={false}
                        className="font-semibold text-foreground underline-offset-4 hover:underline"
                      >
                        {formatQuantity(Number(day.dateKey.slice(8, 10)))} {WEEKDAYS[new Date(day.dateKey + "T00:00:00").getDay()].slice(0, 3)}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-right">{day.bills}</td>
                    <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">{formatNPR(day.salesTotal)}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap text-ink">
                      {day.discounts > 0 ? formatNPR(day.discounts) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">{formatNPR(day.cash)}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap text-ink">
                      {day.udharoAdded > 0 ? formatNPR(day.udharoAdded) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap text-ink">
                      {/* A day where refunds ran past payments shows the outflow —
                          a "—" would make the column refuse to reconcile. */}
                      {day.creditPayments !== 0 ? formatNPR(day.creditPayments) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border bg-muted/40 font-bold">
                  <td className="px-4 py-2.5">{t("Total", "जम्मा")}</td>
                  <td className="px-4 py-2.5 text-right">{sales.length}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">{formatNPR(salesTotal)}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap text-ink">{formatNPR(discountsGiven)}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">{formatNPR(cashFromSales)}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap text-ink">{formatNPR(udharoAdded)}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap text-ink">{formatNPR(creditPayments)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {daysOmitted > 0 && (
            <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
              {t("Showing the newest", "नयाँ")} {BREAKDOWN_DAY_CAP} {t("active days of", "क्रियाशील दिन मध्ये —")} {shownDays.length + daysOmitted} — {t("the Total row and the printed sheet cover every day in the range.", "जम्मा पंक्ति र छापिएको पानाले अवधिका सबै दिन समेट्छ।")}
            </p>
          )}
        </section>
      )}
      {shownDays.length === 0 && (
        <section className="surface-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-foreground">{t("Day-by-day", "दिन-दर-दिन")}</h2>
              <p className="text-xs text-muted-foreground">{t("No transactions were recorded in", "यो अवधिमा कुनै कारोबार भएन:")} {rangeSummary.label}.</p>
            </div>
            <RangeSummaryPrint summary={rangeSummary} />
          </div>
        </section>
      )}
    </>
  ) : (
    <section className="surface-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-foreground">{t("Close the day", "दिनको बन्दी")}</h2>
          <p className="text-xs text-muted-foreground">
            {t("Review the day’s cash movement and print the closing sheet. Use Close the day to reconcile the drawer.", "दराज गन्नुहोस्, यी संख्यासँग मिलाउनुहोस्, अनि छापिएको बन्दी पाना फाइल गर्नुहोस्।")}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {/* Prominent Expected Drawer Cash Card */}
        <div className="rounded-2xl border-2 border-brand/30 bg-brand/5 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-brand-ink">
              {t("Net cash movement", "खुद नगद कारोबार")}
            </span>
            <div className="mt-0.5">
              <Amount value={totalCash} size="2xl" color="brand" weight="bold" />
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("Cash sales and khata payments, less refunds and supplier payments. Opening drawer cash is separate.", "नगद बिक्री र खाता असुलीबाट फिर्ता र सप्लायर भुक्तानी घटाएर। सुरुको दराज नगद छुट्टै हो।")}
            </p>
          </div>
          <DaySummaryPrint summary={daySummary} rows={visibleRows} />
        </div>

        {/* 7-Method Breakdown */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
            {t("Payment Method Breakdown", "भुक्तानी विधि अनुसार जम्मा विवरण")}
          </h3>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {[
              { label: t("Cash (नगद)", "Cash (नगद)"), val: methodTotals.CASH, color: "text-ink  font-bold" },
              { label: "Fonepay QR", val: methodTotals.FONEPAY, color: "text-ink " },
              { label: "eSewa", val: methodTotals.ESEWA, color: "text-ink " },
              { label: "Khalti", val: methodTotals.KHALTI, color: "text-ink " },
              { label: t("Card (कार्ड)", "Card (कार्ड)"), val: methodTotals.CARD, color: "text-ink " },
              { label: t("Bank (बैंक)", "Bank (बैंक)"), val: methodTotals.BANK, color: "text-ink " },
              { label: t("Udharo (उधारो)", "Udharo (उधारो)"), val: methodTotals.UDHARO, color: "text-ink  font-bold" },
            ].map((m) => (
              <div key={m.label} className="rounded-xl border border-border bg-muted/30 p-2.5">
                <p className="text-xs font-semibold text-muted-foreground truncate">{m.label}</p>
                <p className={cn("text-sm font-bold mt-0.5 truncate", m.color)}>
                  {formatNPR(m.val)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );

  return (
    <div className="max-w-6xl">
      <PageHeader
        title={isRange ? t("Range Report", "अवधि रिपोर्ट") : t("Reports", "रिपोर्ट")}
        subtitle={
          isRange
            ? t("Weeks, months or any custom span — totals, the day-by-day closing sheet, and CSV export.", "हप्ता, महिना वा कुनै पनि अवधि — जम्मा, दिन-दर-दिन बन्दी पाना र CSV।")
            : t("Day-by-day record of entered sales, purchases and payments — match the cash numbers against the drawer.", "दर्ता गरिएका बिक्री, खरिद र भुक्तानीको दैनिक अभिलेख — नगद रकम दराजसँग मिलाउनुहोस्।")
        }
        icon={<BarChart3 size={22} />}
        actions={<DateNav view={view} />}
      />
      <div id="backup" className="mb-3 flex flex-wrap justify-end gap-4">
        <Link href="/closing" className="text-sm font-semibold text-brand-ink underline-offset-4 hover:underline">
          {t("Close the day", "दिनको हिसाब बन्द गर्नुहोस्")}
        </Link>
        <Link href="/settings" className="text-sm font-semibold text-brand-ink underline-offset-4 hover:underline">
          {t("Shop settings", "पसलको सेटिङ")}
        </Link>
      </div>
      <ReportsTabs
        overview={overview}
        transactions={transactions}
        closing={closing}
      />
    </div>
  );
}
