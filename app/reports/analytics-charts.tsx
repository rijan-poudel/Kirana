"use client";

import { useId, useMemo } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  CartesianGrid,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { formatNPR } from "@/lib/format";
import { useLanguage } from "@/components/language";

interface DayData {
  date: string;
  dayLabel: string;
  sales: number;
  profit: number | null;
  bills: number;
}

interface CategoryData {
  category: string;
  revenue: number;
}

export function SalesTrendChart({ data }: { data: DayData[] }) {
  const chartId = useId().replace(/:/g, "");
  const salesGradient = `sales-${chartId}`;
  const profitGradient = `profit-${chartId}`;
  const { t } = useLanguage();

  if (!data.some((day) => day.bills > 0 || day.sales !== 0 || (day.profit ?? 0) !== 0)) {
    return <div className="flex h-64 items-center justify-center text-sm text-ink-muted">{t("No sales in the last 7 days", "पछिल्ला ७ दिनमा बिक्री छैन")}</div>;
  }

  return (
    <div className="h-64 w-full" role="figure" aria-label={t("Sales trend", "बिक्रीको प्रवृत्ति")}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id={salesGradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--brand-ink)" stopOpacity={0.4} />
              <stop offset="95%" stopColor="var(--brand-ink)" stopOpacity={0.0} />
            </linearGradient>
            <linearGradient id={profitGradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--ink-muted)" stopOpacity={0.6} />
              <stop offset="95%" stopColor="var(--ink-muted)" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border-subtle)" strokeDasharray="3 4" />
          <XAxis
            dataKey="dayLabel"
            stroke="var(--ink-muted)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            stroke="var(--ink-muted)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val) => `Rs.${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`}
          />
          <Tooltip
            content={({ active, payload, label }) => {
              if (active && payload && payload.length) {
                const sales = payload.find((p) => p.dataKey === "sales")?.value as number;
                const profit = payload.find((p) => p.dataKey === "profit")?.value as number | undefined;
                return (
                  <div className="rounded-xl border border-border bg-surface p-3 shadow-md text-xs">
                    <p className="font-bold text-ink mb-1">{label}</p>
                    <p className="flex items-center gap-1.5 text-brand-ink font-semibold">
                      <span className="h-2 w-2 rounded-full bg-brand-ink" />
                      {t("Sales", "बिक्री")}: {formatNPR(sales || 0)}
                    </p>
                    <p className="flex items-center gap-1.5 text-ink font-semibold mt-0.5">
                      <span className="h-2 w-2 rounded-full bg-ink-muted" />
                      {t("Profit", "नाफा")}: {profit == null ? "—" : formatNPR(profit)}
                    </p>
                  </div>
                );
              }
              return null;
            }}
          />
          <Area
            isAnimationActive={false}
            type="monotone"
            dataKey="sales"
            stroke="var(--brand-ink)"
            strokeWidth={2.5}
            fillOpacity={1}
            fill={`url(#${salesGradient})`}
            name="Sales"
          />
          <Area
            isAnimationActive={false}
            type="monotone"
            dataKey="profit"
            stroke="var(--ink-muted)"
            strokeDasharray="5 3"
            strokeWidth={2.5}
            fillOpacity={1}
            fill={`url(#${profitGradient})`}
            name="Profit"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryPieChart({ data }: { data: CategoryData[] }) {
  const { t } = useLanguage();

  const chartData = useMemo(() => {
    return data.length <= 6 ? data : [...data.slice(0, 5), { category: t("Other", "अन्य"), revenue: data.slice(5).reduce((sum, entry) => sum + entry.revenue, 0) }];
  }, [data, t]);

  const COLORS = ["var(--brand-ink)", "var(--accent)", "var(--ink-muted)", "var(--control-border)", "var(--border)", "var(--brand-soft)"];

  const total = chartData.reduce((sum, entry) => sum + entry.revenue, 0);

  if (total <= 0) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-ink-muted">
        {t("No sales recorded this week.", "यस हप्ता कुनै बिक्री भएको छैन।")}
      </div>
    );
  }

  return (
    <div className="@container/category min-h-64" role="figure" aria-label={t("Sales by category", "वर्ग अनुसार बिक्री")}>
      <div className="grid items-center gap-4 @min-[22rem]/category:grid-cols-[128px_minmax(0,1fr)]">
        <div className="mx-auto h-36 w-36 @min-[22rem]/category:w-32" aria-hidden="true" inert>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart accessibilityLayer={false}>
              <Pie isAnimationActive={false} data={chartData} cx="50%" cy="50%"
                innerRadius={40} outerRadius={60} paddingAngle={3} dataKey="revenue" nameKey="category">
                {chartData.map((entry, index) => <Cell key={entry.category} fill={COLORS[index % COLORS.length]} />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="min-w-0 divide-y divide-border" aria-label={t("Category totals", "वर्गको जम्मा")}>
          {chartData.map((entry, index) => (
            <li key={entry.category} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-xs">
              <span className="flex min-w-0 items-center gap-2 text-ink">
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                <span className="break-words">{entry.category}</span>
              </span>
              <span className="text-right tabular-nums">
                <span className="block font-semibold text-ink">{formatNPR(entry.revenue)}</span>
                <span className="text-ink-muted">{Math.round(entry.revenue / total * 100)}%</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
