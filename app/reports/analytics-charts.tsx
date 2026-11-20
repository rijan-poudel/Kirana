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
  Legend,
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

  return (
    <div className="h-64 w-full">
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

  if (chartData.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-ink-muted">
        {t("No sales recorded this week.", "यस हप्ता कुनै बिक्री भएको छैन।")}
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            isAnimationActive={false}
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={50}
            outerRadius={80}
            paddingAngle={3}
            dataKey="revenue"
            nameKey="category"
          >
            {chartData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              if (active && payload && payload.length) {
                const item = payload[0];
                return (
                  <div className="rounded-xl border border-border bg-surface p-2.5 shadow-md text-xs">
                    <p className="font-semibold text-ink">{item.name}</p>
                    <p className="font-bold text-brand-ink mt-0.5">{formatNPR(Number(item.value))}</p>
                  </div>
                );
              }
              return null;
            }}
          />
          <Legend
            verticalAlign="bottom"
            iconType="circle"
            formatter={(value) => <span className="text-xs text-ink">{value}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
