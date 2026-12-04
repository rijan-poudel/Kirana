import Link from "next/link";
import { CalendarClock, ReceiptText } from "lucide-react";
import { getCurrentShift } from "@/actions/shift-actions";
import { PageHeader } from "@/components/page-header";
import { getPinStatus } from "@/lib/pin";
import { getLang, tFor } from "@/lib/server-lang";
import { nepalDateKey, nepalTime } from "@/lib/nepal-billing-date";
import { formatCalendarDate } from "@/lib/calendar-date";
import { formatNPR, round2 } from "@/lib/format";
import prisma from "@/lib/prisma";
import PinLockScreen from "../reports/pin-lock-screen";
import { ShiftAction } from "./shift-action";

export const dynamic = "force-dynamic";
export const metadata = { title: "Close the day" };

export default async function ClosingPage() {
  const [lang, pin] = await Promise.all([getLang(), getPinStatus()]);
  if (pin.pinSet && !pin.unlocked) return <PinLockScreen />;
  const t = tFor(lang);
  const [current, last] = await Promise.all([
    getCurrentShift(),
    prisma.cashierShift.findFirst({
      where: { status: "CLOSED", countedCash: { not: null } },
      orderBy: { closedAt: "desc" },
      select: { cashierName: true, closedAt: true, expectedCash: true, countedCash: true, variance: true },
    }),
  ]);
  if (!current.ok) throw new Error(current.error);
  const shift = current.data;

  return (
    <div className="max-w-4xl">
      <PageHeader
        title={t("Close the day", "दिनको हिसाब बन्द गर्नुहोस्")}
        subtitle={t("Count the drawer, check the difference, then review or print the day’s report.", "दराजको नगद गन्नुहोस्, फरक जाँच्नुहोस् अनि दिनको रिपोर्ट हेर्नुहोस् वा छाप्नुहोस्।")}
        icon={<CalendarClock size={22} />}
      />
      <div className="space-y-4">
        <section className="surface-card p-4 sm:p-5">
          <h2 className="font-heading text-lg font-bold">{t("1. Count the drawer", "१. दराजको नगद गन्नुहोस्")}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {shift
              ? t(`${shift.cashierName} opened this shift with ${formatNPR(shift.openingFloat)} in the drawer.`, `${shift.cashierName} ले ${formatNPR(shift.openingFloat)} नगदसहित सिफ्ट सुरु गर्नुभयो।`)
              : t("There is no open shift. Start one when you put the opening cash in the drawer.", "अहिले खुला सिफ्ट छैन। दराजमा सुरुको नगद राख्दा सिफ्ट सुरु गर्नुहोस्।")}
          </p>
          <div className="mt-4"><ShiftAction hasOpenShift={Boolean(shift)} /></div>
        </section>

        {last && (
          <section className="surface-card p-4 sm:p-5">
            <h2 className="font-heading text-lg font-bold">{t("Last closed shift", "अन्तिम बन्द सिफ्ट")}</h2>
            <p className="mt-1 text-sm text-ink-muted">
              {last.cashierName}{last.closedAt && ` · ${formatCalendarDate(nepalDateKey(last.closedAt))} ${nepalTime(last.closedAt)}`}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { label: t("Expected cash", "अपेक्षित नगद"), amount: last.expectedCash },
                { label: t("Counted cash", "गनिएको नगद"), amount: last.countedCash },
                { label: t("Difference", "फरक"), amount: last.variance },
              ].map(({ label, amount }) => (
                <div key={label} className="py-2 tabular-nums">
                  <dt className="text-xs text-ink-muted">{label}</dt>
                  <dd className="mt-1 font-semibold">{amount == null ? "—" : formatNPR(amount)}</dd>
                </div>
              ))}
            </dl>
            {last.variance != null && <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${round2(last.variance) === 0 ? "bg-status-success-bg text-status-success-text" : "bg-status-warning-bg text-status-warning-text"}`}>
              {round2(last.variance) === 0 ? t("Cash matched the expected amount.", "गनिएको नगद अपेक्षित रकमसँग मिल्यो।") : last.variance < 0
                ? t(`Cash was short by ${formatNPR(Math.abs(last.variance))}.`, `${formatNPR(Math.abs(last.variance))} नगद कम भयो।`)
                : t(`Cash was over by ${formatNPR(last.variance)}.`, `${formatNPR(last.variance)} नगद बढी भयो।`)}
            </p>}
          </section>
        )}

        <section className="surface-card p-4 sm:p-5">
          <h2 className="font-heading text-lg font-bold">{t("2. Review the day’s report", "२. दिनको रिपोर्ट हेर्नुहोस्")}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {t("See sales and payment totals, or print the closing summary for your records.", "बिक्री र भुक्तानीको जम्मा हेर्नुहोस् वा रेकर्डका लागि बन्दी सारांश छाप्नुहोस्।")}
          </p>
          <Link href="/reports?tab=closing" className="mt-4 inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold text-brand-ink hover:bg-brand-soft">
            <ReceiptText size={16} /> {t("Open closing summary", "बन्दी सारांश खोल्नुहोस्")}
          </Link>
        </section>
      </div>
    </div>
  );
}
