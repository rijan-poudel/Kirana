"use client";

import { History, Package, ScanBarcode } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/components/language";
import { Amount } from "@/components/ui/amount";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatQuantity } from "@/lib/format";
import { catalogSellingRate, preferredSellingUnit } from "@/lib/selling-units";
import type { ProductCardData, PriceMode } from "@/lib/types";

export type ScannerProduct = Pick<
  ProductCardData,
  | "id"
  | "name"
  | "category"
  | "barcode"
  | "retailPrice"
  | "wholesalePrice"
  | "sellAs"
  | "stockQuantity"
  | "baseUnit"
  | "lowStockAt"
  | "units"
>;
export type DeliveryState = "local" | "sending" | "sent" | "failed";
export type RecentScan = {
  id: number;
  code: string;
  product: ScannerProduct | null;
  time: string;
  delivery: DeliveryState;
};

function DeliveryBadge({ state }: { state: DeliveryState }) {
  const { t } = useLanguage();
  const labels = {
    local: t("Price check only", "मूल्य जाँच मात्र"),
    sending: t("Sending…", "पठाउँदै…"),
    sent: t("Sent to counter", "काउन्टरमा पठाइयो"),
    failed: t("Not sent", "पठाउन सकिएन"),
  };
  return (
    <Badge
      variant={
        state === "failed" ? "warning" : state === "sent" ? "success" : "muted"
      }
    >
      {labels[state]}
    </Badge>
  );
}

export function ScanResults({
  code,
  product,
  delivery,
  history,
  count,
}: {
  code: string | null;
  product: ScannerProduct | null;
  delivery: DeliveryState;
  history: RecentScan[];
  count: number;
}) {
  const { t } = useLanguage();
  const modes: PriceMode[] =
    product?.sellAs === "WHOLESALE"
      ? ["wholesale"]
      : product?.sellAs === "RETAIL"
        ? ["retail"]
        : ["retail", "wholesale"];
  return (
    <div className="min-w-0 space-y-5">
      <section
        aria-label={t("Scan result", "स्क्यानको नतिजा")}
        aria-live="polite"
        aria-atomic="true"
      >
        {product ? (
          <div className="space-y-4 rounded-2xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="muted">{product.category}</Badge>
              <DeliveryBadge state={delivery} />
            </div>
            <div>
              <h2 className="break-words text-lg font-bold text-ink">
                {product.name}
              </h2>
              <p className="mt-1 break-all font-mono text-xs text-ink-muted">
                {code}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {modes.map((mode) => {
                const unit = preferredSellingUnit(product, mode);
                const price = catalogSellingRate(product, unit, mode);
                return (
                  <div
                    key={mode}
                    className="rounded-xl bg-surface-muted/60 p-3"
                  >
                    <p className="text-xs text-ink-muted">
                      {mode === "retail"
                        ? t("Retail price", "खुद्रा मूल्य")
                        : t("Wholesale price", "थोक मूल्य")}
                    </p>
                    {price > 0 ? (
                      <p className="mt-1">
                        <Amount value={price} size="lg" />
                        <span className="ml-1 text-xs text-ink-muted">
                          / {unit}
                        </span>
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-ink-muted">
                        {t("Price not set", "मूल्य राखिएको छैन")}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="border-t border-border pt-3 text-sm text-ink-muted">
              {t("Stock on hand", "हालको स्टक")}:{" "}
              <strong className="font-semibold text-ink">
                {formatQuantity(product.stockQuantity)} {product.baseUnit}
              </strong>
            </p>
            {delivery === "failed" && (
              <p
                role="alert"
                className="rounded-xl bg-status-warning-bg p-3 text-sm text-status-warning-text"
              >
                {t(
                  "This scan was not sent. Check the connection before scanning it again.",
                  "यो स्क्यान पठाइएन। फेरि स्क्यान गर्नुअघि जडान जाँच्नुहोस्।",
                )}
              </p>
            )}
          </div>
        ) : code ? (
          <div className="space-y-3 rounded-2xl border border-status-warning-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Package className="size-5 text-status-warning-text" />
              <DeliveryBadge state={delivery} />
            </div>
            <h2 className="font-semibold text-ink">
              {t("Product not found", "सामान भेटिएन")}
            </h2>
            <p className="break-all font-mono text-sm text-ink">{code}</p>
            <p className="text-sm text-ink-muted">
              {t(
                "This barcode is not in the catalog. Add the product in Stock, or check the number and scan again.",
                "यो बारकोड सूचीमा छैन। स्टकमा सामान थप्नुहोस् वा नम्बर जाँचेर फेरि स्क्यान गर्नुहोस्।",
              )}
            </p>
            <Link
              href="/inventory"
              className="inline-flex min-h-11 items-center font-semibold text-brand-ink underline underline-offset-4 dark:text-accent"
            >
              {t("Open stock", "स्टक खोल्नुहोस्")}
            </Link>
          </div>
        ) : (
          <EmptyState
            icon={<ScanBarcode />}
            title={t("Ready for a barcode", "बारकोडका लागि तयार")}
            description={t(
              "Use the camera or enter the barcode number below it.",
              "क्यामेरा प्रयोग गर्नुहोस् वा त्यसको तल बारकोड नम्बर लेख्नुहोस्।",
            )}
            className="px-4 py-7"
          />
        )}
      </section>
      <section
        aria-labelledby="scan-history-heading"
        className="rounded-2xl border border-border bg-surface p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="scan-history-heading"
            className="flex items-center gap-2 font-semibold text-ink"
          >
            <History className="size-4 text-ink-muted" />
            {t("Recent scans", "हालैका स्क्यान")}
          </h2>
          <Badge variant="muted">
            {count} {t("scanned", "स्क्यान")}
          </Badge>
        </div>
        {history.length === 0 ? (
          <p className="py-5 text-sm text-ink-muted">
            {t(
              "Nothing scanned in this session yet.",
              "यो सत्रमा अहिलेसम्म स्क्यान गरिएको छैन।",
            )}
          </p>
        ) : (
          <ul
            aria-label={t("Scan history", "स्क्यान इतिहास")}
            className="mt-3 divide-y divide-border"
          >
            {history.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-ink">
                    {item.product?.name ?? item.code}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">{item.time}</p>
                </div>
                <DeliveryBadge state={item.delivery} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
