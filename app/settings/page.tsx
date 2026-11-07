import { pillControl } from "@/lib/pill-styles";
import Link from "next/link";
import { Settings } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { getLang, tFor } from "@/lib/server-lang";
import { getPinStatus } from "@/lib/pin";
import { autoBackupIfNeeded, listBackups } from "@/lib/backup";
import prisma from "@/lib/prisma";
import { getPaymentQrUrl, getReceiptLogoUrl, getReceiptWidthMm } from "@/actions/payment-qr-actions";
import AuditTrailSection from "../reports/audit-trail-section";
import BackupPanel from "../reports/backup-panel";
import PaymentQrCard from "../reports/payment-qr-card";
import PinLockScreen from "../reports/pin-lock-screen";
import SecurityCard from "../reports/security-card";
import { DesktopUpdates } from "./desktop-updates";
import { PhoneSetup } from "./phone-setup";
import PricingSettings from "./pricing-settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shop settings" };

const sections = [
  { id: "backups", en: "Backups", ne: "ब्याकअप" },
  { id: "updates", en: "Updates", ne: "अपडेट" },
  { id: "receipts", en: "Receipts & payment QR", ne: "बिल र भुक्तानी QR" },
  { id: "pricing", en: "Pricing", ne: "मूल्य निर्धारण" },
  { id: "access", en: "Owner access", ne: "मालिकको पहुँच" },
  { id: "phone", en: "Phone setup", ne: "फोन सेटअप" },
  { id: "audit", en: "Change history", ne: "परिवर्तन इतिहास" },
] as const;

export default async function SettingsPage({ searchParams }: {
  searchParams: Promise<{ section?: string }>;
}) {
  const [params, lang, pinStatus] = await Promise.all([searchParams, getLang(), getPinStatus()]);
  if (pinStatus.pinSet && !pinStatus.unlocked) return <PinLockScreen />;

  const t = tFor(lang);
  const section = sections.find((item) => item.id === params.section) ?? sections[0];

  let content;
  switch (section.id) {
    case "updates":
      content = <DesktopUpdates />;
      break;
    case "backups":
      void autoBackupIfNeeded();
      content = (
        <section className="card p-5">
          <h2 className="text-lg font-bold text-foreground">{t("Back up the shop’s records", "पसलको रेकर्ड ब्याकअप गर्नुहोस्")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("Save a copy of the shop’s records, or restore an earlier backup.", "पसलको रेकर्डको प्रति राख्नुहोस् वा पुरानो ब्याकअप पुनर्स्थापना गर्नुहोस्।")}
          </p>
          <BackupPanel backups={listBackups()} />
        </section>
      );
      break;
    case "receipts": {
      const [qr, logo, width] = await Promise.all([getPaymentQrUrl(), getReceiptLogoUrl(), getReceiptWidthMm()]);
      content = <PaymentQrCard currentUrl={qr} currentLogoUrl={logo} widthMm={width} />;
      break;
    }
    case "pricing":
      content = <PricingSettings />;
      break;
    case "access":
      content = <SecurityCard pinSet={pinStatus.pinSet} />;
      break;
    case "phone":
      content = await PhoneSetup({ t });
      break;
    case "audit":
      content = <AuditTrailSection logs={await prisma.auditLog.findMany({
        where: { action: { notIn: ["pricing_sale", "pricing_discarded"] } },
        orderBy: { createdAt: "desc" }, take: 50,
      })} />;
      break;
  }

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={t("Shop settings", "पसलको सेटिङ")}
        subtitle={t("Manage backups, owner access, receipts, and phone setup.", "ब्याकअप, मालिकको पहुँच, बिल र फोन सेटअप मिलाउनुहोस्।")}
        icon={<Settings size={22} />}
      />
      <nav aria-label={t("Settings sections", "सेटिङका खण्डहरू")} className="mb-6 flex flex-wrap gap-2">
        {sections.map((item) => (
          <Link
            key={item.id}
            href={item.id === "backups" ? "/settings" : `/settings?section=${item.id}`}
            prefetch={false}
            aria-current={section.id === item.id ? "page" : undefined}
            className={`${pillControl} inline-flex items-center border-border text-ink-muted hover:bg-surface-muted aria-[current=page]:border-brand aria-[current=page]:bg-brand aria-[current=page]:text-brand-foreground`}
          >
            {t(item.en, item.ne)}
          </Link>
        ))}
      </nav>
      {content}
    </div>
  );
}
