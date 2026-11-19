"use client";

import { useEffect, useRef, useState } from "react";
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
import { getRecentSalesBills, voidTransaction } from "@/actions/shop-actions";
import { useRouter } from "next/navigation";
import { VoidImpact } from "./void-impact";
import { useBooksAction } from "@/components/use-books-action";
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
  onReturnBill,
}: {
  open: boolean;
  onClose: () => void;
  paymentQrDataUrl?: string | null;
  receiptWidthMm?: number;
  receiptLogoUrl?: string | null;
  onReturnBill: (id: string) => void;
}) {
  const { lang, t } = useLanguage();
  const router = useRouter();
  const books = useBooksAction();
  const [bills, setBills] = useState<ReceiptData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const [billsQuery, setBillsQuery] = useState<string | null>(null);
  const hasCurrentResults = billsQuery === query.trim();
  const [refresh, setRefresh] = useState(0);
  const [printTarget, setPrintTarget] = useState<ReceiptData | null>(null);
  const [voidTarget, setVoidTarget] = useState<ReceiptData | null>(null);
  const [voiding, setVoiding] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setLoadedQuery(null);
      setBillsQuery(null);
      setBills([]);
      setLoadError("");
      return;
    }
    const term = query.trim();
    let active = true;
    setLoading(true);
    setLoadError("");
    const timer = setTimeout(async () => {
      try {
        const result = await getRecentSalesBills(20, term);
        if (!active) return;
        if (result.ok) {
          setBills(result.data);
          setBillsQuery(term);
        } else setLoadError(result.error);
      } catch {
        if (active) {
          setLoadError(t("Couldn’t load bills.", "बिलहरू लोड गर्न सकिएन।"));
        }
      } finally {
        if (active) {
          setLoadedQuery(term);
          setLoading(false);
        }
      }
    }, term ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [open, query, refresh, lang]);

  async function confirmVoid() {
    if (!voidTarget || voiding) return;
    setVoiding(true);
    const result = await books.run(() => voidTransaction(voidTarget.id), {
      what: t("Voiding a bill", "बिल रद्द"),
      onDone: () => {
        setVoidTarget(null);
        setRefresh((value) => value + 1);
        toast.success(t("Bill voided. Correction saved in change history.", "बिल रद्द भयो। परिवर्तन इतिहासमा सुरक्षित भयो।"));
        router.refresh();
      },
    });
    setVoiding(false);
    if (!result.ok) {
      if (result.code === "LOCKED") setVoidTarget(null);
      else toast.error(result.error);
    }
  }

  function getPaymentBadge(b: ReceiptData) {
    const hasSplit = b.payments && b.payments.length > 1;
    if (hasSplit) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-status-wholesale-bg text-status-wholesale-text px-2 py-0.5 text-[11px] font-bold">
          <Layers size={11} /> {lang === "ne" ? "विभाजित (Split)" : "Split"}
        </span>
      );
    }
    if (b.paymentStatus === "UDHARO" || b.paymentStatus === "UNPAID" || b.paymentStatus === "PARTIAL") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-status-warning-bg text-status-warning-text px-2 py-0.5 text-[11px] font-bold">
          <BookUser size={11} /> {lang === "ne" ? "उधारो (Khata)" : "Udharo"}
        </span>
      );
    }
    const firstMethod = b.payments?.[0]?.method;
    if (firstMethod && firstMethod !== "CASH" && firstMethod !== "UDHARO") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 text-brand-ink px-2 py-0.5 text-[11px] font-bold">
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
        <DialogContent initialFocus={searchInput} glance="workspace">
          {/* Header */}
          <div className="shrink-0 border-b border-border px-5 pb-3 pt-5">
            <div className="flex min-w-0 items-center gap-2 pr-24">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand-ink">
                <ReceiptText size={18} />
              </span>
              <DialogTitle className="min-w-0 break-words text-base font-bold text-ink">
                {t("Recent Counter Bills", "हालैका काउन्टर बिलहरू")}
              </DialogTitle>
            </div>
            <DialogDescription className="mt-2 text-xs leading-relaxed text-ink-muted">
              {t("Find a sale to reprint, return items, or void a mistake.", "बिल खोजेर पुनः छाप्नुहोस्, सामान फिर्ता लिनुहोस् वा गल्ती भएको बिल रद्द गर्नुहोस्।")}
            </DialogDescription>
            <div className="mt-3 flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                <Input
                  ref={searchInput}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label={t("Find a sale", "बिक्री खोज्नुहोस्")}
                  placeholder={t("Bill number, customer, phone, or amount…", "बिल नं., ग्राहक, फोन वा रकम…")}
                  className="pl-9 pr-11 bg-surface-muted/50 border-border"
                />
                {query && (
                  <button
                    type="button"
                    aria-label={t("Clear search", "खोजी खाली गर्नुहोस्")}
                    onClick={() => {
                      setQuery("");
                      searchInput.current?.focus();
                    }}
                    className="absolute right-0.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <Button
                variant="outline"
                size="icon"
                aria-label={t("Refresh bills", "बिल फेरि लोड गर्नुहोस्")}
                onClick={() => setRefresh((value) => value + 1)}
                disabled={loading}
                title={t("Refresh bills", "बिल फेरि लोड गर्नुहोस्")}
              >
                <RefreshCw size={13} className={cn(loading && "animate-spin")} />
              </Button>
            </div>

            <p role="status" aria-live="polite" className="mt-2 min-h-10 text-xs text-ink-muted">
              {loading || loadedQuery !== query.trim()
                ? hasCurrentResults ? t("Refreshing bills…", "बिलहरू अद्यावधिक हुँदैछ…") : t("Finding bills…", "बिलहरू खोज्दैछ…")
                : loadError ? t("Refresh unavailable", "अद्यावधिक गर्न सकिएन")
                : t(`${bills.length} bills shown · Latest 20 matches`, `${bills.length} बिल देखाइएका छन् · पछिल्ला २० नतिजा`)}
            </p>
          </div>

          {/* Preserve the last successful list while the same search refreshes. */}
          <div role="region" aria-label={t("Recent bill results", "हालैका बिलका नतिजा")} aria-busy={loading || loadedQuery !== query.trim()} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          <div className="mx-auto w-full max-w-6xl space-y-2.5">
            {loadError && hasCurrentResults && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg p-3">
              <div><p role="alert" className="text-sm text-status-warning-text">{loadError}</p><p className="mt-1 text-xs text-ink-muted">{t("Showing the last loaded bills. Refresh before returning items or voiding a bill.", "पछिल्लो पटक लोड भएका बिल देखाइएका छन्। सामान फिर्ता वा बिल रद्द गर्नुअघि अद्यावधिक गर्नुहोस्।")}</p></div>
              <Button variant="outline" size="sm" onClick={() => setRefresh((value) => value + 1)}>{t("Try again", "फेरि प्रयास गर्नुहोस्")}</Button>
            </div>}
            {!hasCurrentResults && (loading || loadedQuery !== query.trim()) ? (
              <div className="flex flex-col items-center justify-center py-12 text-ink-muted gap-2">
                <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
                <p className="text-xs font-medium">{t("Loading recent bills…", "बिलहरू लोड हुँदैछ…")}</p>
              </div>
            ) : loadError && !hasCurrentResults ? (
              <div className="rounded-xl border border-border p-4 text-center">
                <p role="alert" className="mb-2 text-sm text-destructive">{loadError}</p>
                <Button variant="outline" size="sm" onClick={() => setRefresh((value) => value + 1)}>{t("Try again", "फेरि प्रयास गर्नुहोस्")}</Button>
              </div>
            ) : bills.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-8 text-center text-ink-muted">
                <ReceiptText className="mx-auto h-8 w-8 opacity-40 mb-2" />
                <p className="text-sm font-semibold">{t("No bills found", "कुनै बिल फेला परेन")}</p>
                <p className="text-xs mt-1">
                  {query
                    ? t("No sales match your search.", "खोजीसँग मिल्ने कुनै बिल भेटिएन।")
                    : t("No sales recorded yet.", "आज अहिलेसम्म कुनै बिल बनेको छैन।")}
                </p>
              </div>
            ) : (
              bills.map((b) => {
                const bs = adToBs(new Date(b.createdAt));
                const itemSummary = b.items
                  .map((i) => `${i.name} × ${i.quantity}`)
                  .slice(0, 3)
                  .join(", ");
                const remainingItems = b.items.length > 3 ? ` +${b.items.length - 3}` : "";

                return (
                  <article
                    key={b.id}
                    aria-label={t(`Bill #${receiptLabel(b.billNumber, b.id)}`, `बिल #${receiptLabel(b.billNumber, b.id)}`)}
                    className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3.5 shadow-2xs hover:border-brand/40 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-ink">
                          #{receiptLabel(b.billNumber, b.id)}
                        </span>
                        {getPaymentBadge(b)}
                        <span className="text-[11px] text-ink-muted font-medium">
                          {bs ? `${bs.formattedNe.split(",")[0]} (BS) · ` : ""}
                          {formatDateTime(b.createdAt)}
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

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2 sm:justify-end sm:border-t-0 sm:pt-0">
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
                        <Printer size={13} className="text-brand-ink" />
                        <span>{t("Reprint", "रसिद")}</span>
                      </Button>
                      <Button size="xs" variant="outline" disabled={loading || Boolean(loadError)} onClick={() => onReturnBill(b.id)}>
                        {t("Return items", "सामान फिर्ता")}
                      </Button>
                      <Button size="xs" variant="ghost" disabled={loading || Boolean(loadError)} onClick={() => setVoidTarget(b)} className="text-status-danger-text">
                        {t("Void bill", "बिल रद्द")}
                      </Button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          </div>
          <DialogFooter className="bulk-entry-footer p-3 sm:p-4">
            <Button variant="outline" size="sm" onClick={onClose} className="w-full sm:w-auto">
              {t("Close", "बन्द गर्नुहोस्")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(voidTarget)} onOpenChange={(open) => { if (!open && !voiding) setVoidTarget(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("Void bill", "बिल रद्द")} {voidTarget && `#${receiptLabel(voidTarget.billNumber, voidTarget.id)}`}</DialogTitle>
            <DialogDescription>{t("Review the changes before confirming.", "पुष्टि गर्नुअघि परिवर्तनहरू जाँच्नुहोस्।")}</DialogDescription>
          </DialogHeader>
          {voidTarget && <VoidImpact bill={voidTarget} />}
          <DialogFooter>
            <Button variant="outline" disabled={voiding} onClick={() => setVoidTarget(null)}>{t("Keep bill", "बिल राख्नुहोस्")}</Button>
            <Button variant="destructive" disabled={voiding} onClick={confirmVoid}>{t("Confirm void", "रद्द पुष्टि गर्नुहोस्")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {books.prompt}

      {/* ── Reprint Thermal Preview Dialog ── */}
      <Dialog open={!!printTarget} onOpenChange={(val) => !val && setPrintTarget(null)}>
        <DialogContent className="sm:max-w-sm max-h-[90vh] flex flex-col p-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-bold">
              <Printer className="h-4 w-4 text-brand-ink" />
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
