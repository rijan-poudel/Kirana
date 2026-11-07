"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { CalendarClock, ReceiptText, TrendingUp } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/components/language";

function ChartPlaceholder() {
  return <div aria-hidden="true" className="h-64 w-full rounded-lg bg-surface-muted" />;
}

export const SalesTrendChart = dynamic(
  () => import("./analytics-charts").then((module) => module.SalesTrendChart),
  { ssr: false, loading: ChartPlaceholder },
);

export const CategoryPieChart = dynamic(
  () => import("./analytics-charts").then((module) => module.CategoryPieChart),
  { ssr: false, loading: ChartPlaceholder },
);

export function ReportsTabs({
  initialTab,
  overview,
  transactions,
  closing,
}: {
  initialTab: "overview" | "closing";
  overview: ReactNode;
  transactions: ReactNode;
  closing: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <Tabs defaultValue={initialTab}>
      <div className="overflow-x-auto pb-1 scrollbar-thin">
        <TabsList className="h-10 gap-1 bg-surface-muted p-1">
          <TabsTrigger value="overview" className="gap-1.5 px-4 text-xs font-semibold">
            <TrendingUp size={14} /> {t("Overview", "सारांश")}
          </TabsTrigger>
          <TabsTrigger value="transactions" className="gap-1.5 px-4 text-xs font-semibold">
            <ReceiptText size={14} /> {t("Transactions", "कारोबार")}
          </TabsTrigger>
          <TabsTrigger value="closing" className="gap-1.5 px-4 text-xs font-semibold">
            <CalendarClock size={14} /> {t("Closing & Summaries", "बन्दी र सार")}
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="overview" className="mt-6">
        <div className="space-y-6">{overview}</div>
      </TabsContent>
      <TabsContent value="transactions" className="mt-6">
        <div className="space-y-6">{transactions}</div>
      </TabsContent>
      <TabsContent value="closing" className="mt-6">
        <div className="space-y-6">{closing}</div>
      </TabsContent>
    </Tabs>
  );
}
