import { ScrollText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import { getLang, tFor } from "@/lib/server-lang";

/**
 * The books' change trail (ROADMAP #23): what was voided, corrected, paid,
 * refunded, restocked, counted or restored — newest first, in plain sentences.
 * Server-rendered straight from the AuditLog table; the newest 50 entries are
 * shown and the full history stays in the database (and every backup).
 */

const ACTION_LABEL: Record<string, { en: string; ne: string; variant: "destructive" | "warning" | "success" | "info" | "muted" }> = {
  void: { en: "Voided", ne: "रद्द", variant: "destructive" },
  edit_bill: { en: "Corrected", ne: "सच्याइयो", variant: "warning" },
  pricing_setting: { en: "Pricing settings", ne: "मूल्य सेटिङ", variant: "warning" },
  pricing_sale: { en: "Sale pricing", ne: "बिक्री मूल्य", variant: "info" },
  pricing_discarded: { en: "Cleared cart", ne: "खाली बिल", variant: "muted" },
  price_change: { en: "Prices", ne: "दर", variant: "warning" },
  product_archive: { en: "Archived", ne: "अभिलेखित", variant: "muted" },
  product_restore: { en: "Restored", ne: "पुनर्स्थापना", variant: "info" },
  product_update: { en: "Product", ne: "सामान", variant: "muted" },
  stock_adjust: { en: "Stock", ne: "स्टक", variant: "muted" },
  stock_count: { en: "Count", ne: "गणना", variant: "muted" },
  payment: { en: "Payment", ne: "भुक्तानी", variant: "success" },
  payout: { en: "Refund", ne: "फिर्ता", variant: "info" },
  supplier_payment: { en: "Vendor paid", ne: "सप्लायर तिरियो", variant: "success" },
  delete_product: { en: "Removed", ne: "हटाइयो", variant: "destructive" },
  delete_bill: { en: "Bill deleted", ne: "बिल मेटियो", variant: "destructive" },
  update_bill: { en: "Bill corrected", ne: "बिल सच्याइयो", variant: "warning" },
  restore: { en: "Restore", ne: "पुनर्स्थापना", variant: "info" },
  pin: { en: "PIN", ne: "पिन", variant: "info" },
};

export default async function AuditTrailSection({ logs }: { logs: { id: string; action: string; summary: string; createdAt: Date }[] }) {
  const t = tFor(await getLang());
  return (
    <section className="surface-card p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
        <ScrollText size={18} /> {t("Books change trail", "खाता परिवर्तनको इतिहास")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t(
          "Every correction to the books — voids, bill edits, price changes, stock corrections, payments, restores — is written down here as it happens, with the numbers it changed. Newest",
          "खाताका हरेक सुधार — रद्द, बिल सच्याइयो, दर परिवर्तन, स्टक सुधार, भुक्तानी, पुनर्स्थापना — घट्दै गर्दा यहाँ लेखिन्छ, परिवर्तन भएका संख्यासहित। नयाँ",
        )}{" "}
        {logs.length === 50 ? "50" : `${logs.length}`}{" "}
        {t(logs.length === 1 ? "entry" : "entries", logs.length === 1 ? "प्रविष्टि" : "प्रविष्टिहरू")}; {t("the full trail rides every backup.", "पूरा इतिहास हरेक ब्याकअपमै जान्छ।")}
      </p>
      {logs.length === 0 ? (
        <p className="mt-3 rounded-lg bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
          {t(
            "Nothing has corrected the books yet — voids, edits and payments will appear here as they happen.",
            "अझै खातामा कुनै सुधार भएको छैन — रद्द, सच्याइएका र भुक्तानीहरू घट्दै गर्दा यहाँ देखिनेछन्।",
          )}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border/60">
          {logs.map((log) => {
            const meta = ACTION_LABEL[log.action] ?? { en: log.action, ne: log.action, variant: "muted" as const };
            return (
              <li key={log.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{log.summary}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(log.createdAt)}</p>
                </div>
                <Badge variant={meta.variant} className="mt-0.5 shrink-0">
                  {t(meta.en, meta.ne)}
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
