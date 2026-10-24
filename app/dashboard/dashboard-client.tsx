"use client";

import Link from "next/link";
import { formatNPR } from "@/lib/format";
import { useLanguage } from "@/components/language";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { SalesTrendChart, CategoryPieChart } from "./dashboard-charts";
import {
  TrendingUp,
  ShoppingCart,
  Banknote,
  BookUser,
  Package,
  AlertTriangle,
  Clock,
  ArrowRight,
  Sparkles,
  QrCode,
  ShieldAlert,
} from "lucide-react";

export interface DashboardData {
  todaySales: number;
  todayProfit: number;
  todayBillsCount: number;
  todayCash: number;
  todayOnline: number;
  todayUdharo: number;
  profitMargin: string;
  costCoverage: "full" | "partial" | "missing";
  yesterdaySales: number;
  outstandingKhata: number;
  sevenDaysTrend: {
    date: string;
    dayLabel: string;
    sales: number;
    profit: number;
    bills: number;
  }[];
  categorySales: {
    category: string;
    revenue: number;
  }[];
  topProducts: {
    id: string;
    name: string;
    category: string;
    quantity: number;
    baseUnit: string;
    revenue: number;
  }[];
  lowStockItems: {
    id: string;
    name: string;
    stock: number;
    min: number;
    baseUnit: string;
  }[];
  expiringItems: {
    id: string;
    name: string;
    stock: number;
    baseUnit: string;
    expiryDate: string;
    daysLeft: number;
  }[];
}

export default function DashboardClient({ data }: { data: DashboardData }) {
  const { t } = useLanguage();

  const salesChangePercent =
    data.yesterdaySales > 0
      ? Math.round(((data.todaySales - data.yesterdaySales) / data.yesterdaySales) * 100)
      : null;

  const totalSplit = data.todayCash + data.todayOnline + data.todayUdharo;
  const cashPct = totalSplit > 0 ? Math.round((data.todayCash / totalSplit) * 100) : 0;
  const onlinePct = totalSplit > 0 ? Math.round((data.todayOnline / totalSplit) * 100) : 0;
  const udharoPct = totalSplit > 0 ? Math.round((data.todayUdharo / totalSplit) * 100) : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8 space-y-6">
      {/* Header */}
      <PageHeader
        title={t("Executive Dashboard", "पसल ड्यासबोर्ड")}
        subtitle={t(
          "Real-time overview of revenue, profitability, inventory alerts, and sales performance.",
          "दुकानको व्यापार, नाफा, स्टक तथा उधारोको प्रत्यक्ष स्थिति।"
        )}
        icon={<Sparkles size={22} />}
        actions={
          <div className="flex gap-2">
            <Button
              render={<Link href="/" />}
              nativeButton={false}
              className="pill-primary shadow-sm"
            >
              <ShoppingCart size={15} />
              {t("Open Counter", "काउन्टर खोल्नुहोस्")}
            </Button>
          </div>
        }
      />

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard
          label={t("Today's Sales", "आजको बिक्री")}
          value={formatNPR(data.todaySales)}
          subtitle={`${data.todayBillsCount} ${t("bills raised", "बिल बनेको")}`}
          variant="brand"
          icon={ShoppingCart}
          trend={
            salesChangePercent !== null
              ? {
                  value: `${salesChangePercent >= 0 ? "+" : ""}${salesChangePercent}%`,
                  direction: salesChangePercent >= 0 ? "up" : "down",
                }
              : undefined
          }
        />
        <StatCard
          label={t("Today's Gross Profit", "आजको नाफा")}
          value={formatNPR(data.todayProfit)}
          subtitle={
            data.costCoverage === "missing" && data.profitMargin
              ? t("Set product cost prices to track margin", "नाफा हेर्न लागत मूल्य राख्नुहोस्")
              : data.costCoverage === "partial" && data.profitMargin
                ? `≈ ${data.profitMargin} ${t("margin after COGS", "मार्जिन")} · ${t("some costs missing", "केही लागत मूल्य छैन")}`
                : data.profitMargin
                  ? `≈ ${data.profitMargin} ${t("margin after COGS", "मार्जिन")}`
                  : t("estimated", "अनुमानित")
          }
          variant="success"
          icon={TrendingUp}
        />
        <StatCard
          label={t("Cash in Hand Today", "नगद जम्मा")}
          value={formatNPR(data.todayCash)}
          subtitle={t("Collected from counter & khata", "काउन्टर र खाताबाट")}
          variant="info"
          icon={Banknote}
        />
        <StatCard
          label={t("Active Udharo Khata", "उठ्न बाँकी उधारो")}
          value={formatNPR(data.outstandingKhata)}
          subtitle={t("Total credit owed to shop", "ग्राहकहरूले तिर्न बाँकी")}
          variant="warning"
          icon={BookUser}
        />
      </div>

      {/* Tender Split Breakdown Bar */}
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-ink">
            {t("Today's Tender Split", "भुक्तानीको अनुपात (नगद / अनलाइन / उधारो)")}
          </h2>
          <span className="text-xs text-ink-muted">
            {t("Total", "जम्मा")}: <strong className="text-ink">{formatNPR(data.todaySales)}</strong>
          </span>
        </div>

        {/* Progress Bar */}
        <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-surface-muted">
          <div
            style={{ width: `${cashPct}%` }}
            className="bg-brand transition-all"
            title={`Cash: ${cashPct}%`}
          />
          <div
            style={{ width: `${onlinePct}%` }}
            className="bg-accent transition-all"
            title={`QR / Online: ${onlinePct}%`}
          />
          <div
            style={{ width: `${udharoPct}%` }}
            className="bg-warning transition-all"
            title={`Khata Udharo: ${udharoPct}%`}
          />
        </div>

        {/* Legend */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-brand" />
            <span className="text-ink-muted">{t("Cash", "नगद")}:</span>
            <strong className="text-ink">{formatNPR(data.todayCash)}</strong>
            <span className="text-ink-muted">({cashPct}%)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-accent" />
            <span className="text-ink-muted">{t("QR / Online", "अनलाइन / QR")}:</span>
            <strong className="text-ink">{formatNPR(data.todayOnline)}</strong>
            <span className="text-ink-muted">({onlinePct}%)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-warning" />
            <span className="text-ink-muted">{t("Udharo (Credit)", "उधारो")}:</span>
            <strong className="text-ink">{formatNPR(data.todayUdharo)}</strong>
            <span className="text-ink-muted">({udharoPct}%)</span>
          </div>
        </div>
      </div>

      {/* Visual Analytics Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* 7-Day Sales Trend */}
        <div className="lg:col-span-8 rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-ink">
                {t("7-Day Sales & Profit Performance", "७ दिने बिक्री तथा नाफा ट्रेन्ड")}
              </h2>
              <p className="text-xs text-ink-muted">
                {t("Revenue trajectory and gross profits over the past week.", "विगत ७ दिनको व्यापार प्रगति।")}
              </p>
            </div>
          </div>
          <SalesTrendChart data={data.sevenDaysTrend} />
        </div>

        {/* Category Breakdown */}
        <div className="lg:col-span-4 rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <h2 className="text-base font-bold text-ink mb-1">
            {t("Revenue by Category", "वर्ग अनुसार बिक्री")}
          </h2>
          <p className="text-xs text-ink-muted mb-4">
            {t("Top product categories moving this week.", "सबैभन्दा बढी बिक्ने विधा।")}
          </p>
          <CategoryPieChart data={data.categorySales} />
        </div>
      </div>

      {/* Actionable Tables Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Top 5 Products Sold */}
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <Package size={18} className="text-brand" />
              {t("Top 5 Selling Items (This Week)", "यस हप्ता सबैभन्दा बढी बिक्ने ५ सामान")}
            </h2>
            <Link
              href="/inventory"
              className="text-xs font-semibold text-brand hover:underline flex items-center gap-1"
            >
              {t("View stock", "स्टक हेर्नुहोस्")} <ArrowRight size={13} />
            </Link>
          </div>

          {data.topProducts.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-muted">
              {t("No sales recorded yet this week.", "यस हप्ता बिक्री भएको छैन।")}
            </p>
          ) : (
            <div className="divide-y divide-border/60">
              {data.topProducts.map((p, index) => (
                <div key={p.id} className="flex items-center justify-between py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-muted text-xs font-bold text-ink">
                      {index + 1}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink">{p.name}</p>
                      <p className="text-xs text-ink-muted">{p.category}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-brand">{formatNPR(p.revenue)}</p>
                    <p className="text-xs text-ink-muted">
                      {p.quantity} {p.baseUnit} {t("sold", "बिक्यो")}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Stock & Expiry Critical Alerts */}
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <AlertTriangle size={18} className="text-warning-foreground" />
              {t("Critical Stock & Expiry Alerts", "स्टक तथा म्याद सम्बन्धी सूचना")}
            </h2>
            <Link
              href="/reorder"
              className="text-xs font-semibold text-brand hover:underline flex items-center gap-1"
            >
              {t("Reorder list", "अर्डर सूची")} <ArrowRight size={13} />
            </Link>
          </div>

          <div className="space-y-3">
            {/* Low stock alerts */}
            {data.lowStockItems.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-danger uppercase tracking-wider mb-1.5 flex items-center gap-1">
                  <ShieldAlert size={13} /> {t("Low Stock (Reorder Needed)", "न्यून स्टक")} (
                  {data.lowStockItems.length})
                </p>
                <div className="rounded-xl border border-danger/30 bg-danger/5 p-2.5 divide-y divide-danger/20">
                  {data.lowStockItems.slice(0, 3).map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-1.5 text-xs">
                      <span className="font-medium text-ink">{item.name}</span>
                      <span className="font-bold text-danger">
                        {item.stock} {item.baseUnit} ({t("min", "कम्तिमा")}: {item.min})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Expiring soon alerts */}
            {data.expiringItems.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-warning-foreground uppercase tracking-wider mb-1.5 flex items-center gap-1">
                  <Clock size={13} /> {t("Expiring Soon (<= 15 Days)", "म्याद सकिन लागेको")} (
                  {data.expiringItems.length})
                </p>
                <div className="rounded-xl border border-warning/30 bg-warning/5 p-2.5 divide-y divide-warning/20">
                  {data.expiringItems.slice(0, 3).map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-1.5 text-xs">
                      <span className="font-medium text-ink">{item.name}</span>
                      <span className="font-bold text-warning-foreground">
                        {item.daysLeft <= 0
                          ? t("Expired!", "म्याद सकियो!")
                          : `${item.daysLeft} ${t("days left", "दिन बाँकी")}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.lowStockItems.length === 0 && data.expiringItems.length === 0 && (
              <div className="py-12 text-center text-xs text-ink-muted">
                {t("All stock levels healthy, no near-expiry items.", "सबै सामानको स्टक पर्याप्त छ, कुनै म्याद सकिन लागेको छैन।")}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
