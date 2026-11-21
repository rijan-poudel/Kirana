"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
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
  overview,
  transactions,
  closing,
}: {
  overview: ReactNode;
  transactions: ReactNode;
  closing: ReactNode;
}) {
  const { t } = useLanguage();
  const tab = useSearchParams().get("tab");
  const selected = tab === "transactions" || tab === "closing" ? tab : "overview";
  return (
    <Tabs value={selected} onValueChange={(value) => {
      const url = new URL(window.location.href);
      if (value === "transactions" || value === "closing") url.searchParams.set("tab", value);
      else url.searchParams.delete("tab");
      window.history.replaceState(null, "", url);
    }}>
      <div className="pb-1">
        <TabsList className="max-w-full flex-wrap justify-start">
          <TabsTrigger value="overview">
            <TrendingUp size={14} /> {t("Overview", "सारांश")}
          </TabsTrigger>
          <TabsTrigger value="transactions">
            <ReceiptText size={14} /> {t("Transactions", "कारोबार")}
          </TabsTrigger>
          <TabsTrigger value="closing">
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
