import { prisma } from "@/lib/prisma";
import DashboardClient, { type DashboardData } from "./dashboard-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Executive Dashboard — Milan Kirana POS" };

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function DashboardPage() {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday.getTime() - DAY_MS);
  const sevenDaysAgo = new Date(startOfToday.getTime() - 6 * DAY_MS);

  // Parallel data fetching
  const [
    todayTransactions,
    yesterdayTransactions,
    lastSevenDaysTransactions,
    outstandingAggr,
    allProducts,
  ] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        createdAt: { gte: startOfToday },
        type: { in: ["RETAIL", "WHOLESALE"] },
      },
      include: {
        items: {
          include: {
            product: { select: { costPrice: true } },
          },
        },
        payments: true,
      },
    }),
    prisma.transaction.findMany({
      where: {
        createdAt: { gte: startOfYesterday, lt: startOfToday },
        type: { in: ["RETAIL", "WHOLESALE"] },
      },
      select: { totalAmount: true },
    }),
    prisma.transaction.findMany({
      where: {
        createdAt: { gte: sevenDaysAgo },
        type: { in: ["RETAIL", "WHOLESALE"] },
      },
      include: {
        items: {
          include: {
            product: {
              select: { id: true, name: true, category: true, baseUnit: true, costPrice: true },
            },
          },
        },
      },
    }),
    prisma.customer.aggregate({
      _sum: { currentBalance: true },
      where: { currentBalance: { gt: 0 } },
    }),
    prisma.product.findMany({
      select: {
        id: true,
        name: true,
        category: true,
        stockQuantity: true,
        baseUnit: true,
        lowStockAt: true,
        expiryDate: true,
      },
    }),
  ]);

  // Compute Today's KPIs
  const todaySales = Math.round(todayTransactions.reduce((acc, t) => acc + t.totalAmount, 0));
  const todayBillsCount = todayTransactions.length;

  let todayCogs = 0;
  let soldItemsWithCost = 0;
  let soldItemsWithoutCost = 0;
  for (const t of todayTransactions) {
    for (const item of t.items) {
      const unitCost = item.costAtSale ?? item.product?.costPrice ?? 0;
      todayCogs += item.quantity * unitCost;
      if (unitCost > 0) soldItemsWithCost++;
      else soldItemsWithoutCost++;
    }
  }
  const todayProfit = Math.max(0, Math.round(todaySales - todayCogs));
  const profitMargin = todaySales > 0 ? `${Math.round((todayProfit / todaySales) * 100)}%` : "";
  // Without recorded cost prices COGS counts as zero and the margin reads an
  // inflated 100% — tell the owner when the number is unreliable instead.
  const costCoverage: "full" | "partial" | "missing" =
    soldItemsWithCost === 0 ? (soldItemsWithoutCost === 0 ? "full" : "missing") : "partial";

  const yesterdaySales = Math.round(yesterdayTransactions.reduce((acc, t) => acc + t.totalAmount, 0));
  const outstandingKhata = Math.round(outstandingAggr._sum.currentBalance ?? 0);

  // Compute Today's Payment Split
  let todayCash = 0;
  let todayOnline = 0;
  let todayUdharo = 0;

  for (const t of todayTransactions) {
    if (t.paymentStatus === "UDHARO") {
      todayUdharo += t.totalAmount;
    } else if (t.paymentStatus === "PARTIAL") {
      todayCash += t.paidAmount;
      todayUdharo += Math.max(0, t.totalAmount - t.paidAmount);
    } else {
      // PAID: Check if payments breakdown exists, or fallback
      if (t.payments && t.payments.length > 0) {
        for (const p of t.payments) {
          if (p.method === "CASH") todayCash += p.amount;
          else if (["FONEPAY", "ESEWA", "KHALTI", "CARD", "BANK"].includes(p.method)) {
            todayOnline += p.amount;
          } else {
            todayCash += p.amount;
          }
        }
      } else {
        todayCash += t.totalAmount;
      }
    }
  }

  // Compute 7-day trend array
  const sevenDaysTrend: {
    date: string;
    dayLabel: string;
    sales: number;
    profit: number;
    bills: number;
  }[] = [];

  for (let i = 0; i < 7; i++) {
    const dayStart = new Date(sevenDaysAgo.getTime() + i * DAY_MS);
    const dayEnd = new Date(dayStart.getTime() + DAY_MS);
    const dayKey = `${dayStart.getMonth() + 1}/${dayStart.getDate()}`;
    const dayLabel = `${WEEKDAYS[dayStart.getDay()]} (${dayKey})`;

    const dayTxns = lastSevenDaysTransactions.filter(
      (t) => t.createdAt >= dayStart && t.createdAt < dayEnd
    );

    const sales = Math.round(dayTxns.reduce((acc, t) => acc + t.totalAmount, 0));
    let cogs = 0;
    for (const t of dayTxns) {
      for (const item of t.items) {
        const unitCost = item.costAtSale ?? item.product?.costPrice ?? 0;
        cogs += item.quantity * unitCost;
      }
    }
    const profit = Math.max(0, Math.round(sales - cogs));

    sevenDaysTrend.push({
      date: dayStart.toISOString().split("T")[0],
      dayLabel,
      sales,
      profit,
      bills: dayTxns.length,
    });
  }

  // Compute Top 5 Selling Products & Category Breakdown
  const productAgg = new Map<
    string,
    { id: string; name: string; category: string; quantity: number; baseUnit: string; revenue: number }
  >();
  const categoryAgg = new Map<string, number>();

  for (const t of lastSevenDaysTransactions) {
    for (const item of t.items) {
      const prod = item.product;
      if (!prod) continue;

      const curr = productAgg.get(prod.id) ?? {
        id: prod.id,
        name: prod.name,
        category: prod.category || "General",
        quantity: 0,
        baseUnit: prod.baseUnit,
        revenue: 0,
      };
      curr.quantity = Math.round((curr.quantity + item.quantity) * 100) / 100;
      curr.revenue = Math.round(curr.revenue + item.subtotal);
      productAgg.set(prod.id, curr);

      const catName = prod.category || "General";
      categoryAgg.set(catName, Math.round((categoryAgg.get(catName) ?? 0) + item.subtotal));
    }
  }

  const topProducts = Array.from(productAgg.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const categorySales = Array.from(categoryAgg.entries())
    .map(([category, revenue]) => ({ category, revenue }))
    .sort((a, b) => b.revenue - a.revenue);

  // Compute Low Stock & Expiring Items
  const lowStockItems = allProducts
    .filter((p) => p.stockQuantity <= p.lowStockAt)
    .map((p) => ({
      id: p.id,
      name: p.name,
      stock: p.stockQuantity,
      min: p.lowStockAt,
      baseUnit: p.baseUnit,
    }))
    .slice(0, 5);

  const fifteenDaysFromNow = new Date(now.getTime() + 15 * DAY_MS);
  const expiringItems = allProducts
    .filter((p) => p.expiryDate && new Date(p.expiryDate) <= fifteenDaysFromNow)
    .map((p) => {
      const exp = new Date(p.expiryDate!);
      const daysLeft = Math.ceil((exp.getTime() - now.getTime()) / DAY_MS);
      return {
        id: p.id,
        name: p.name,
        stock: p.stockQuantity,
        baseUnit: p.baseUnit,
        expiryDate: exp.toISOString().split("T")[0],
        daysLeft,
      };
    })
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, 5);

  const data: DashboardData = {
    todaySales,
    todayProfit,
    todayBillsCount,
    todayCash,
    todayOnline,
    todayUdharo,
    profitMargin,
    costCoverage,
    yesterdaySales,
    outstandingKhata,
    sevenDaysTrend,
    categorySales,
    topProducts,
    lowStockItems,
    expiringItems,
  };

  return <DashboardClient data={data} />;
}
