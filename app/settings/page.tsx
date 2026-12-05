import { getShopSetup } from "@/lib/shop-profile-server";
import { ShopSetup } from "@/components/shop-setup";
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
import { SettingsNavigation } from "./settings-navigation";
import { PhoneSetup } from "./phone-setup";
import { OperatorForm } from "@/app/operator/operator-form";
import PricingSettings from "./pricing-settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shop settings" };

const sections = [
  { id: "shop", en: "Shop details", ne: "पसलको विवरण" },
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
  const section = sections.find((item) => item.id === params.section) ?? sections.find((item) => item.id === "backups")!;

  let content;
  switch (section.id) {
    case "shop":
      content = <ShopSetup initial={(await getShopSetup()).profile} />;
      break;
    case "updates":
      content = <DesktopUpdates />;
      break;
    case "backups":
      await autoBackupIfNeeded();
      content = (
        <section className="surface-card p-5">
          <h2 className="text-lg font-bold text-foreground">{t("Back up the shop’s records", "पसलको रेकर्ड ब्याकअप गर्नुहोस्")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("Save a snapshot, check a saved copy, or download a full backup with photos.", "रेकर्डको प्रति सुरक्षित गर्नुहोस्, सुरक्षित प्रति जाँच्नुहोस् वा फोटोसहितको पूर्ण ब्याकअप डाउनलोड गर्नुहोस्।")}
          </p>
          <BackupPanel backups={listBackups()} lastCheck={(await prisma.appSetting.findUnique({ where: { key: "lastBackupCheck" } }))?.value} />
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
    case "access": {
      const operators = await prisma.billingOperator.findMany({ select: { name: true, disabled: true }, orderBy: { name: "asc" } });
      content = <div className="space-y-4"><SecurityCard pinSet={pinStatus.pinSet} />
        <h2 className="text-lg font-semibold">{t("Counter operators", "काउन्टर कर्मचारी")}</h2>
        {operators.length > 0 && <ul>{operators.map(op => <li key={op.name}>{op.name}{op.disabled && " · " + t("Disabled", "निष्क्रिय")}</li>)}</ul>}
        {pinStatus.pinSet ? <><p>{t("Adding the first operator requires sign-in on every till for sales, returns, cancellations and receipt printing.", "पहिलो कर्मचारी थपेपछि हरेक काउन्टरमा बिक्री, फिर्ता, रद्द र रसिद छाप्न लगइन चाहिन्छ।")}</p><OperatorForm manage /></>
          : <p>{t("Set the owner PIN to manage operator accounts.", "कर्मचारीको खाता व्यवस्थापन गर्न मालिकको पिन राख्नुहोस्।")}</p>}
      </div>;
      break;
    }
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
      <SettingsNavigation selected={section.id} label={t("Settings sections", "सेटिङका खण्डहरू")}
        items={sections.map((item) => ({ id: item.id, label: t(item.en, item.ne) }))} />
      {content}
    </div>
  );
}
