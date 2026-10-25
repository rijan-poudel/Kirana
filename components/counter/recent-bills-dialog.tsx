"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Banknote,
  BookUser,
  Clock,
  Layers,
  Loader2,
  Printer,
  QrCode,
  ReceiptText,
  RefreshCw,
  Search,
  Store,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Amount } from "@/components/ui/amount";
import type { ReceiptData } from "@/lib/types";
import { formatDateTime, formatNPR } from "@/lib/format";
import { receiptLabel } from "@/lib/bill-number";
import { adToBs } from "@/lib/nepali-date";
import { getRecentSalesBills } from "@/actions/shop-actions";
import { useLanguage } from "@/components/language";
import Receipt from "@/app/receipt";
import ReceiptPrintPortal from "@/app/receipt-print";
import { cn } from "@/lib/utils";

export function RecentBillsDialog({
  open,
  onClose,
  paymentQrDataUrl,
  receiptWidthMm = 76,
  receiptLogoUrl,
}: {
  open: boolean;
  onClose: () => void;
  paymentQrDataUrl?: string | null;
  receiptWidthMm?: number;
  receiptLogoUrl?: string | null;
}) {
  const { lang, t } = useLanguage();
  const [bills, setBills] = useState<ReceiptData[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [printTarget, setPrintTarget] = useState<ReceiptData | null>(null);

  async function loadBills() {
    setLoading(true);
    try {
      const res = await getRecentSalesBills(20);
      if (res.ok) {
        setBills(res.data);
      } else {
        toast.error(res.error || t("Failed to load recent bills", "हालैका बिलहरू लोड गर्न सकिएन"));
      }
    } catch {
      toast.error(t("Failed to load recent bills", "हालैका बिलहरू लोड गर्न सकिएन"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      loadBills();
      setQuery("");
    }
  }, [open]);

  const filteredBills = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return bills;
    return bills.filter((b) => {
      const billNo = (b.billNumber ?? "").toLowerCase();
      const cust = (b.customerLabel ?? "").toLowerCase();
      const status = (b.paymentStatus ?? "").toLowerCase();
      const type = (b.type ?? "").toLowerCase();
      const items = b.items.map((i) => i.name.toLowerCase()).join(" ");
      return (
        billNo.includes(q) ||
        cust.includes(q) ||
        status.includes(q) ||
        type.includes(q) ||
        items.includes(q)
      );
    });
  }, [bills, query]);

  function getPaymentBadge(b: ReceiptData) {
    const hasSplit = b.payments && b.payments.length > 1;
    if (hasSplit) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-status-wholesale-bg text-status-wholesale-text px-2 py-0.5 text-[11px] font-bold">
          <Layers size={11} /> {lang === "ne" ? "विभाजित (Split)" : "Split"}
        </span>
      );
    }
    if (b.paymentStatus === "UNPAID" || b.paymentStatus === "PARTIAL") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-status-warning-bg text-status-warning-text px-2 py-0.5 text-[11px] font-bold">
          <BookUser size={11} /> {lang === "ne" ? "उधारो (Khata)" : "Udharo"}
        </span>
      );
    }
    const firstMethod = b.payments?.[0]?.method;
    if (firstMethod && firstMethod !== "CASH" && firstMethod !== "UDHARO") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 text-brand px-2 py-0.5 text-[11px] font-bold">
          <QrCode size={11} /> {firstMethod}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted text-ink px-2 py-0.5 text-[11px] font-bold">
        <Banknote size={11} /> {lang === "ne" ? "नगद (Cash)" : "Cash"}
      </span>
    );
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
        <DialogContent className="sm:max-w-xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          {/* Header */}
          <div className="border-b border-border/80 px-5 pt-5 pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <ReceiptText size={18} />
                </span>
                <div>
                  <DialogTitle className="text-base font-bold text-ink">
                    {t("Recent Counter Bills", "हालैका काउन्टर बिलहरू")}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-ink-muted mt-0.5">
                    {t("Search, view and reprint recently completed counter bills.", "सम्पन्न भइसकेका बिलहरू हेर्नुहोस् वा पुनः रसिद छाप्नुहोस्।")}
                  </DialogDescription>
                </div>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={loadBills}
                disabled={loading}
                className="h-8 gap-1.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
              >
                <RefreshCw size={13} className={cn(loading && "animate-spin")} />
                <span className="hidden sm:inline">{t("Refresh", "ताजा गर्नुहोस्")}</span>
              </Button>
            </div>

            {/* Search Input */}
            <div className="relative mt-3">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("Filter by Bill #, customer name, items…", "बिल नं., ग्राहक, वा सामान खोज्नुहोस्…")}
                className="h-9 pl-9 pr-8 text-xs bg-surface-muted/50 border-border"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-0.5 rounded-full"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          {/* Bills List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {loading && bills.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-ink-muted gap-2">
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
                <p className="text-xs font-medium">{t("Loading recent bills…", "बिलहरू लोड हुँदैछ…")}</p>
              </div>
            ) : filteredBills.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-8 text-center text-ink-muted">
                <ReceiptText className="mx-auto h-8 w-8 opacity-40 mb-2" />
                <p className="text-sm font-semibold">{t("No bills found", "कुनै बिल फेला परेन")}</p>
                <p className="text-xs mt-1">
                  {query
                    ? t("No recent bills match your search.", "खोजीसँग मिल्ने कुनै बिल भेटिएन।")
                    : t("No sales transactions recorded yet today.", "आज अहिलेसम्म कुनै बिल बनेको छैन।")}
                </p>
              </div>
            ) : (
              filteredBills.map((b) => {
                const bs = adToBs(new Date(b.createdAt));
                const itemSummary = b.items
                  .map((i) => `${i.name} × ${i.quantity}`)
                  .slice(0, 3)
                  .join(", ");
                const remainingItems = b.items.length > 3 ? ` +${b.items.length - 3}` : "";

                return (
                  <div
                    key={b.id}
                    className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3.5 shadow-2xs hover:border-brand/40 transition-all"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-ink">
                          #{receiptLabel(b.billNumber, b.id)}
                        </span>
                        {getPaymentBadge(b)}
                        <span className="text-[11px] text-ink-muted font-medium">
                          {bs ? `${bs.formattedNe.split(",")[0]} (BS) · ` : ""}
                          {formatDateTime(b.createdAt).split(",")[1]?.trim() || formatDateTime(b.createdAt)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-ink truncate">
                          {b.customerLabel || (lang === "ne" ? "नगद ग्राहक (Walk-in)" : "Walk-in Cash")}
                        </span>
                        <span className="text-ink-muted">•</span>
                        <span className="text-ink-muted text-[11px] truncate">
                          {itemSummary}
                          {remainingItems}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/40 shrink-0">
                      <div className="text-right">
                        <Amount value={b.totalAmount} size="sm" weight="bold" color="brand" />
                        {b.paidAmount < b.totalAmount && (
                          <p className="text-[10px] text-status-warning-text font-bold">
                            {t("Due", "बाँकी")}: {formatNPR(b.totalAmount - b.paidAmount)}
                          </p>
                        )}
                      </div>

                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => setPrintTarget(b)}
                        className="rounded-full gap-1.5 h-8 px-3 text-xs"
                      >
                        <Printer size={13} className="text-brand" />
                        <span>{t("Reprint", "रसिद")}</span>
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <DialogFooter className="border-t border-border p-3 sm:p-4 bg-surface-muted/30">
            <Button variant="outline" size="sm" onClick={onClose} className="w-full sm:w-auto">
              {t("Close", "बन्द गर्नुहोस्")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Reprint Thermal Preview Dialog ── */}
      <Dialog open={!!printTarget} onOpenChange={(val) => !val && setPrintTarget(null)}>
        <DialogContent className="sm:max-w-sm max-h-[90vh] flex flex-col p-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-bold">
              <Printer className="h-4 w-4 text-brand" />
              <span>
                {printTarget ? `Receipt #${receiptLabel(printTarget.billNumber, printTarget.id)}` : ""}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t("Thermal print preview for customer receipt.", "ग्राहकका लागि थर्मल रसिद छापा पूर्वावलोकन।")}
            </DialogDescription>
          </DialogHeader>

          {printTarget && (
            <div className="my-2 flex-1 overflow-y-auto rounded-xl border border-border bg-white p-3.5 shadow-inner">
              <Receipt
                paymentQrDataUrl={paymentQrDataUrl}
                data={{
                  ...printTarget,
                  logoUrl: receiptLogoUrl || printTarget.logoUrl,
                }}
              />
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-border">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPrintTarget(null)}
            >
              {t("Back", "फर्कनुहोस्")}
            </Button>
            <Button
              size="sm"
              onClick={() => window.print()}
              className="gap-1.5"
            >
              <Printer size={14} />
              <span>{t("Print Receipt", "रसिद छाप्नुहोस्")}</span>
            </Button>
          </DialogFooter>

          {/* Portalled Print Copy for Physical Thermal Printer */}
          {printTarget && (
            <ReceiptPrintPortal widthMm={receiptWidthMm}>
              <Receipt
                paymentQrDataUrl={paymentQrDataUrl}
                data={{
                  ...printTarget,
                  logoUrl: receiptLogoUrl || printTarget.logoUrl,
                }}
              />
            </ReceiptPrintPortal>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
