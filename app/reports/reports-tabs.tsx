"use client";

import type { ReactNode } from "react";
import { CalendarClock, HardDrive, ReceiptText, ShieldCheck, Smartphone, TrendingUp } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/components/language";

/**
 * Reports' information architecture: one screen per concern instead of one
 * enormous scroll — Overview (money + stock pulse), Transactions (the
 * ledger), Closing (the printable summaries), Backup, Security and the
 * phone QR. Every section is server-rendered and passed through; the tabs
 * only organize what's already on the page.
 */
export function ReportsTabs({
  overview,
  transactions,
  closing,
  backup,
  security,
  device,
  backupBadge,
}: {
  overview: ReactNode;
  transactions: ReactNode;
  closing: ReactNode;
  backup: ReactNode;
  security: ReactNode;
  device: ReactNode;
  backupBadge?: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <Tabs defaultValue="overview">
      <TabsList
        variant="line"
        className="group-data-horizontal/tabs:h-10 w-full justify-start gap-1 overflow-x-auto touch-pan-x rounded-none border-b border-border scrollbar-none"
      >
        <TabsTrigger value="overview" className="gap-1.5 px-3 py-1.5 text-sm font-bold">
          <TrendingUp size={15} /> {t("Overview", "सारांश")}
        </TabsTrigger>
        <TabsTrigger value="transactions" className="gap-1.5 px-3 py-1.5 text-sm font-bold">
          <ReceiptText size={15} /> {t("Transactions", "कारोबार")}
        </TabsTrigger>
        <TabsTrigger value="closing" className="gap-1.5 px-3 py-1.5 text-sm font-bold">
          <CalendarClock size={15} /> {t("Closing & Summaries", "बन्दी र सार")}
        </TabsTrigger>
        <TabsTrigger value="backup" className="gap-1.5 px-3 py-1.5 text-sm font-bold">
          <HardDrive size={15} /> {t("Backup", "ब्याकअप")} {backupBadge}
        </TabsTrigger>
        <TabsTrigger value="security" className="gap-1.5 px-3 py-1.5 text-sm font-bold">
          <ShieldCheck size={15} /> {t("Security", "सुरक्षा")}
        </TabsTrigger>
        <TabsTrigger value="device" className="gap-1.5 px-3 py-1.5 text-sm font-bold">
          <Smartphone size={15} /> {t("Open on Phone", "फोनमा खोल्नुहोस्")}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="mt-5">
        <div className="space-y-6">{overview}</div>
      </TabsContent>
      <TabsContent value="transactions" className="mt-5">
        <div className="space-y-6">{transactions}</div>
      </TabsContent>
      <TabsContent value="closing" className="mt-5">
        <div className="space-y-6">{closing}</div>
      </TabsContent>
      <TabsContent value="backup" className="mt-5">
        <div className="space-y-6">{backup}</div>
      </TabsContent>
      <TabsContent value="security" className="mt-5">
        <div className="space-y-6">{security}</div>
      </TabsContent>
      <TabsContent value="device" className="mt-5">
        <div className="space-y-6">{device}</div>
      </TabsContent>
    </Tabs>
  );
}
