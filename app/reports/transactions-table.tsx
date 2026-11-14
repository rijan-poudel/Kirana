"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MoreHorizontal,
  Pencil,
  Printer,
  Search,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { VoidImpact } from "@/components/counter/void-impact";
import { voidTransaction } from "@/actions/shop-actions";
import { useBooksAction } from "@/components/use-books-action";
import { formatNPR, formatQuantity, formatTime } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { receiptLabel } from "@/lib/bill-number";
import { useLanguage } from "@/components/language";
import type { CustomerOption, ProductCardData, ReportRowData, ReceiptData } from "@/lib/types";
import { isMoneyIn, isMoneyMovement, isMoneyOut, isSaleType } from "@/lib/transaction-types";
import Receipt from "../receipt";
import ReceiptPrintPortal from "../receipt-print";
const EditBillDialog = dynamic(() => import("./edit-bill-dialog"));

const moneyBadgeVariant = (typeLabel: string) =>
  isMoneyOut(typeLabel) ? "info" : isMoneyIn(typeLabel) ? "success" : typeLabel === "WHOLESALE" ? "wholesale" : "muted";

/** "this payment" / "this refund" / "this bill" — has to read right in a sentence. */
const moneyRowNoun = (typeLabel: string) =>
  isMoneyOut(typeLabel) ? "refund" : isMoneyIn(typeLabel) ? "payment" : "bill";

/**
 * The day's transactions with per-row fixes: print the receipt again, or void
 * a wrongly-entered bill (restocks items and reverses the khata automatically).
 */
export default function TransactionsTable({
  rows,
  products,
  customers,
  paymentQrDataUrl,
  receiptWidthMm,
  receiptLogoUrl,
}: {
  rows: ReportRowData[];
  products: ProductCardData[];
  customers: CustomerOption[];
  paymentQrDataUrl?: string | null;
  receiptWidthMm?: number;
  receiptLogoUrl?: string | null;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const books = useBooksAction();
  const [voidTarget, setVoidTarget] = useState<ReportRowData | null>(null);
  const [printTarget, setPrintTarget] = useState<ReportRowData | null>(null);
  const [editTarget, setEditTarget] = useState<ReportRowData | null>(null);
  const [busy, setBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [displayLimit, setDisplayLimit] = useState(60);
  const [typeFilter, setTypeFilter] = useState<"ALL" | "SALES" | "UDHARO" | "PAYMENTS">("ALL");

  const salesCount = useMemo(() => rows.filter((r) => isSaleType(r.typeLabel)).length, [rows]);
  const udharoCount = useMemo(
    () => rows.filter((r) => isSaleType(r.typeLabel) && r.paymentStatus !== "PAID").length,
    [rows],
  );
  const paymentsCount = useMemo(
    () => rows.filter((r) => r.typeLabel === "PAYMENT" || (!isSaleType(r.typeLabel) && isMoneyMovement(r.typeLabel))).length,
    [rows],
  );

  const q = searchQuery.trim().toLowerCase();
  const visibleRows = useMemo(() => {
    return rows.filter((row) => {
      if (typeFilter === "SALES" && !isSaleType(row.typeLabel)) return false;
      if (typeFilter === "UDHARO" && (!isSaleType(row.typeLabel) || row.paymentStatus === "PAID")) return false;
      if (
        typeFilter === "PAYMENTS" &&
        !(row.typeLabel === "PAYMENT" || (!isSaleType(row.typeLabel) && isMoneyMovement(row.typeLabel)))
      )
        return false;
      if (q) {
        const matchCust = row.customerName?.toLowerCase().includes(q);
        const billTerm = q.replace(/^#\s*/, "");
        const matchBill = Boolean(billTerm && row.billNumber?.toLowerCase().includes(billTerm));
        const matchType = row.typeLabel.toLowerCase().includes(q);
        const matchItem = row.items.some((i) => i.name.toLowerCase().includes(q));
        if (!matchCust && !matchBill && !matchType && !matchItem) return false;
      }
      return true;
    });
  }, [rows, typeFilter, q]);

  useEffect(() => { setDisplayLimit(60); }, [searchQuery, typeFilter, rows]);
  const displayedRows = useMemo(() => visibleRows.slice(0, displayLimit), [visibleRows, displayLimit]);
  const receiptData: ReceiptData | null = printTarget ? {
    id: printTarget.id, billNumber: printTarget.billNumber,
    isPanBill: printTarget.isPanBill, taxableAmount: printTarget.taxableAmount,
    vatAmount: printTarget.vatAmount, operatorName: printTarget.operatorName,
    logoUrl: receiptLogoUrl, createdAt: printTarget.time, type: printTarget.typeLabel,
    totalAmount: printTarget.totalAmount, discountAmount: printTarget.discountAmount,
    discountNote: printTarget.discountNote, paidAmount: printTarget.paidAmount, advanceApplied: printTarget.advanceApplied,
    paymentStatus: printTarget.paymentStatus, customerLabel: printTarget.customerName,
    items: printTarget.items, payments: printTarget.payments,
  } : null;

  const printIndex = useMemo(() => {
    if (!printTarget) return -1;
    return visibleRows.findIndex((r) => r.id === printTarget.id);
  }, [printTarget, visibleRows]);

  const hasPrev = printIndex > 0;
  const hasNext = printIndex >= 0 && printIndex < visibleRows.length - 1;

  // Keyboard navigation for bills modal (Left/Right to flip bills)
  useEffect(() => {
    if (!printTarget) return;

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable) return;

      if (e.key === "ArrowLeft" && hasPrev) {
        e.preventDefault();
        setPrintTarget(visibleRows[printIndex - 1]);
      } else if (e.key === "ArrowRight" && hasNext) {
        e.preventDefault();
        setPrintTarget(visibleRows[printIndex + 1]);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [printTarget, printIndex, hasPrev, hasNext, visibleRows]);

  function receiptButton(row: ReportRowData, mobile = false) {
    const reference = row.billNumber ? `#${row.billNumber}` : formatTime(row.time);
    return <button type="button"
      aria-label={t(`View receipt ${reference}`, `${reference} को रसिद हेर्नुहोस्`)}
      onClick={(event) => { event.stopPropagation(); setPrintTarget(row); }}
      className={`rounded-md font-semibold text-brand-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:text-accent ${mobile ? "min-h-10 text-xs" : "py-1 text-xs coarse:min-h-11"}`}>
      {mobile ? t("View receipt", "रसिद हेर्नुहोस्") : row.billNumber ?? t("View receipt", "रसिद हेर्नुहोस्")}
    </button>;
  }

  async function handleVoid() {
    if (!voidTarget) return;
    setBusy(true);
    const response = await books.run(() => voidTransaction(voidTarget.id), {
      what: "Voiding this bill",
      onDone: () => {
        toast.success(`Bill removed — stock and khata were rolled back.`);
        setVoidTarget(null);
        router.refresh();
      },
    });
    setBusy(false);
    // A locked refusal is already showing the PIN prompt — don't also toast it.
    if (!response.ok) {
      if (response.code === "LOCKED") setVoidTarget(null);
      else toast.error(response.error);
    }
  }

  if (rows.length === 0) {
    return <p className="px-5 py-8 text-sm text-muted-foreground">{t("No transactions on this day yet.", "यस दिनमा कुनै कारोबार भएको छैन.")}</p>;
  }

  return (
    <>
      {/* Search and filter bar */}
      <div className="border-b border-border/60 bg-muted/20 p-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              autoComplete="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("Search by customer, bill number, or item…", "ग्राहक, बिल नं. वा सामानले खोज्नुहोस्…")}
              aria-label={t("Search transactions", "कारोबार खोज्नुहोस्")}
              className="h-9 pl-9 pr-8 text-sm coarse:h-10"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => { setSearchQuery(""); searchRef.current?.focus(); }}
                className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                aria-label={t("Clear search", "खोजी खाली गर्नुहोस्")}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto touch-pan-x scrollbar-thin">
            <Chip
              type="button"
              pressed={typeFilter === "ALL"}
              onClick={() => setTypeFilter("ALL")}
              className="shrink-0 coarse:min-h-9"
            >
              {t("All", "सबै")} ({rows.length})
            </Chip>
            <Chip
              type="button"
              pressed={typeFilter === "SALES"}
              onClick={() => setTypeFilter("SALES")}
              className="shrink-0 coarse:min-h-9"
            >
              {t("Sales", "बिक्री")} ({salesCount})
            </Chip>
            {udharoCount > 0 && (
              <Chip
                type="button"
                pressed={typeFilter === "UDHARO"}
                tone="danger"
                onClick={() => setTypeFilter("UDHARO")}
                className="shrink-0 coarse:min-h-9"
              >
                {t("Udharo", "उधारो")} ({udharoCount})
              </Chip>
            )}
            {paymentsCount > 0 && (
              <Chip
                type="button"
                pressed={typeFilter === "PAYMENTS"}
                tone="brand"
                onClick={() => setTypeFilter("PAYMENTS")}
                className="shrink-0 coarse:min-h-9"
              >
                {t("Payments", "भुक्तानी")} ({paymentsCount})
              </Chip>
            )}
          </div>
        </div>
      </div>

      <p role="status" className="my-3 text-sm text-ink-muted">{t(`Showing ${displayedRows.length} of ${visibleRows.length} transactions`, `${visibleRows.length} मध्ये ${displayedRows.length} कारोबार`)}</p>

      {visibleRows.length === 0 ? (
        <EmptyState
          icon={<Search size={22} />}
          title={t("No matching transactions", "कुनै कारोबार भेटिएन")}
          description={t("Try clearing your search or picking a different filter.", "खोजी खाली गर्नुहोस् वा अर्को फिल्टर रोज्नुहोस्.")}
          className="my-6"
        >
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchQuery("");
              setTypeFilter("ALL");
              searchRef.current?.focus({ preventScroll: true });
            }}
            className="coarse:min-h-10"
          >
            {t("Reset filters", "फिल्टर रिसेट गर्नुहोस्")}
          </Button>
        </EmptyState>
      ) : (
        <>
          {/* Mobile list for phones (< 768px) */}
          <div className="divide-y divide-border/40 md:hidden">
            {displayedRows.map((row) => (
              <article
                key={row.id}
                onClick={() => setPrintTarget(row)}
                className="p-3.5 space-y-2 hover:bg-muted/15 cursor-pointer transition-colors"
                title={t("View receipt", "रसिद हेर्नुहोस्")}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-muted-foreground">{formatTime(row.time)}</span>
                    {row.billNumber && (
                      <span className="font-mono text-xs font-bold text-foreground">#{row.billNumber}</span>
                    )}
                    <Badge variant={moneyBadgeVariant(row.typeLabel)} className="text-xs">
                      {row.typeLabel}
                    </Badge>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="coarse:min-h-10 coarse:min-w-10"
                            aria-label={`Actions for bill at ${row.time}`}
                          >
                            <MoreHorizontal />
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end">
                        {isSaleType(row.typeLabel) && (
                          <DropdownMenuItem onClick={() => setEditTarget(row)}>
                            <Pencil /> Edit bill (fix lines)
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => setPrintTarget(row)}>
                          <Printer /> Print receipt again
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onClick={() => setVoidTarget(row)}>
                          <Undo2 /> {t("Void bill (fix mistake)", "बिल रद्द (गलत सच्याउन)")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                <div className="text-xs">
                  <p className="font-bold text-foreground text-sm">
                    {row.customerName ?? <span className="text-muted-foreground font-normal">{t("Cash walk-in", "नगद ग्राहक")}</span>}
                  </p>
                  {row.items.length > 0 && (
                    <p className="text-muted-foreground truncate mt-0.5">
                      {row.items.map((item) => `${formatQuantity(item.quantity)} ${item.name}`).join(", ")}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-border/30">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        row.paymentStatus === "PAID" ? "success" : row.paymentStatus === "PARTIAL" ? "warning" : "destructive"
                      }
                      className="text-xs"
                    >
                      {row.paymentStatus}
                    </Badge>
                    {row.discountAmount > 0 && (
                      <span className="text-xs font-semibold text-status-danger-text">
                        {t("Discount", "छुट")} −<Amount value={row.discountAmount} size="xs" color="danger" />
                      </span>
                    )}
                  </div>
                  <Amount value={row.totalAmount} size="md" color="default" weight="bold" />
                </div>
                {receiptButton(row, true)}
              </article>
            ))}
          </div>

          {/* Desktop table (>= 768px) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[740px] text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-xs tracking-wide text-muted-foreground uppercase">
                  <th className="px-4 py-2.5 font-semibold">Time</th>
                  <th className="px-4 py-2.5 font-semibold">Bill no.</th>
                  <th className="px-4 py-2.5 font-semibold">Type</th>
                  <th className="px-4 py-2.5 font-semibold">Customer</th>
                  <th className="px-4 py-2.5 font-semibold">Details</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                  <th className="hidden px-4 py-2.5 text-right font-semibold md:table-cell">Paid</th>
                  <th className="hidden px-4 py-2.5 text-right font-semibold lg:table-cell">Disc</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 text-right font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {displayedRows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setPrintTarget(row)}
                    className="border-b border-border/40 last:border-0 hover:bg-muted/30 cursor-pointer transition-colors"
                    title={t("View receipt", "रसिद हेर्नुहोस्")}
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{formatTime(row.time)}</td>
                    <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap text-muted-foreground">
                      {receiptButton(row)}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={moneyBadgeVariant(row.typeLabel)}>
                        {row.typeLabel}
                      </Badge>
                    </td>
                    <td className="max-w-[140px] truncate px-4 py-2.5 font-medium text-foreground">
                      {row.customerName ?? <span className="text-muted-foreground">{t("Cash walk-in", "नगद ग्राहक")}</span>}
                    </td>
                    <td className="max-w-[240px] truncate px-4 py-2.5 text-muted-foreground">
                      {row.typeLabel === "PAYMENT"
                        ? `Credit payment${row.customerName ? ` from ${row.customerName}` : ""}`
                        : row.items.map((item) => `${formatQuantity(item.quantity)} ${item.name}`).join(", ") || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <Amount value={row.totalAmount} size="md" color="default" weight="bold" />
                    </td>
                    <td className="hidden px-4 py-2.5 text-right whitespace-nowrap md:table-cell">
                      <Amount value={row.paidAmount} size="sm" color="default" weight="medium" />
                    </td>
                    <td
                      className="hidden px-4 py-2.5 text-right whitespace-nowrap lg:table-cell"
                      title={row.discountNote ?? undefined}
                    >
                      {row.discountAmount > 0 ? (
                        <Amount value={-row.discountAmount} size="xs" color="danger" weight="semibold" />
                      ) : (
                        <span className="text-muted-foreground/50 font-mono">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        variant={
                          row.paymentStatus === "PAID" ? "success" : row.paymentStatus === "PARTIAL" ? "warning" : "destructive"
                        }
                      >
                        {row.paymentStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="coarse:min-h-10 coarse:min-w-10"
                              aria-label={`Actions for bill at ${row.time}`}
                            >
                              <MoreHorizontal />
                            </Button>
                          }
                        />
                        <DropdownMenuContent align="end">
                          {isSaleType(row.typeLabel) && (
                            <DropdownMenuItem onClick={() => setEditTarget(row)}>
                              <Pencil /> Edit bill (fix lines)
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => setPrintTarget(row)}>
                            <Printer /> Print receipt again
                          </DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onClick={() => setVoidTarget(row)}>
                            <Undo2 /> {t("Void bill (fix mistake)", "बिल रद्द (गलत सच्याउन)")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Edit bill — fixes lines in place, same receipt number */}
      {displayedRows.length < visibleRows.length && <div className="my-4 flex justify-center">
        <Button variant="outline" onClick={() => setDisplayLimit((limit) => limit + 60)}>{t(`Show more transactions (${visibleRows.length - displayedRows.length} remaining)`, `थप कारोबार देखाउनुहोस् (${visibleRows.length - displayedRows.length} बाँकी)`)}</Button>
      </div>}

      {editTarget && <EditBillDialog
        open={!!editTarget}
        bill={editTarget}
        products={products}
        customers={customers}
        onOpenChange={(next) => !next && setEditTarget(null)}
        onSaved={() => {
          setEditTarget(null);
          router.refresh();
        }}
        run={books.run}
      />}

      {/* Void confirmation */}
      <Dialog open={!!voidTarget} onOpenChange={(next) => !next && setVoidTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("Void this", "यो रद्द गर्ने?")} {voidTarget ? moneyRowNoun(voidTarget.typeLabel) : t("bill", "बिल")}?</DialogTitle>
            <DialogDescription>
              {voidTarget && isMoneyMovement(voidTarget.typeLabel)
                ? isMoneyOut(voidTarget.typeLabel)
                  ? t("The refunded amount goes back onto the customer's advance and the record is removed.", "फिर्ता गरिएको रकम ग्राहकको अग्रिममा फर्किन्छ र अभिलेख हटाइन्छ।")
                  : t("The payment amount goes back onto the customer's khata and the record is removed.", "भुक्तानीको रकम ग्राहकको खातामा फर्किन्छ र अभिलेख हटाइन्छ।")
                : t("Review the changes before voiding the bill. The correction is recorded in change history.", "सबै फर्किन्छ: सामान सेल्फमा जान्छ, उधारो खाताबाट घट्छ, र अभिलेख हटाइन्छ। गलत बिलका लागि प्रयोग गर्नुहोस्।")}
            </DialogDescription>
          </DialogHeader>
          {voidTarget && isSaleType(voidTarget.typeLabel) ? (
            <VoidImpact bill={{ ...voidTarget, customerLabel: voidTarget.customerName }} />
          ) : voidTarget && (
            <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm font-semibold">
              {voidTarget.customerName} · {formatNPR(voidTarget.totalAmount)}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoidTarget(null)}>
              {t("Keep it", "राख्नुहोस्")}
            </Button>
            <Button variant="destructive" onClick={handleVoid} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <AlertTriangle />} {t("Void bill", "बिल रद्द")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Receipt Details & Reprint Dialog */}
      <Dialog open={!!printTarget} onOpenChange={(next) => !next && setPrintTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle className="truncate">
                {printTarget ? `Receipt #${receiptLabel(printTarget.billNumber, printTarget.id)}` : ""}
              </DialogTitle>
              {visibleRows.length > 1 && (
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    disabled={!hasPrev}
                    onClick={() => hasPrev && setPrintTarget(visibleRows[printIndex - 1])}
                    title="Previous bill (←)"
                    className="h-7 w-7 rounded-full cursor-pointer disabled:opacity-30"
                  >
                    <ChevronLeft size={14} />
                  </Button>
                  <span className="font-mono text-xs text-muted-foreground select-none">
                    {printIndex + 1}/{visibleRows.length}
                  </span>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    disabled={!hasNext}
                    onClick={() => hasNext && setPrintTarget(visibleRows[printIndex + 1])}
                    title="Next bill (→)"
                    className="h-7 w-7 rounded-full cursor-pointer disabled:opacity-30"
                  >
                    <ChevronRight size={14} />
                  </Button>
                </div>
              )}
            </div>
            <DialogDescription>
              {t("Print this saved bill or edit lines.", "सुरक्षित बिलको रसिद छाप्नुहोस् वा सम्पादन गर्नुहोस्.")}
            </DialogDescription>
          </DialogHeader>
          {printTarget && receiptData && (
            <>
              <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-border bg-white p-3 shadow-inner">
                {/* Screen preview; the print copy goes through ReceiptPrintPortal so
                    long receipts paginate instead of being cut off. */}
                <div>
                  <Receipt paymentQrDataUrl={paymentQrDataUrl} data={receiptData} />
                </div>
              </div>
              <ReceiptPrintPortal widthMm={receiptWidthMm}>
                <Receipt paymentQrDataUrl={paymentQrDataUrl} data={receiptData} />
              </ReceiptPrintPortal>
              <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                <div className="flex items-center gap-1.5">
                  {isSaleType(printTarget.typeLabel) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const target = printTarget;
                        setPrintTarget(null);
                        setEditTarget(target);
                      }}
                      className="gap-1 text-xs cursor-pointer"
                    >
                      <Pencil size={13} />
                      <span>{t("Edit", "सम्पादन")}</span>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const target = printTarget;
                      setPrintTarget(null);
                      setVoidTarget(target);
                    }}
                    className="gap-1 text-xs text-destructive hover:text-destructive cursor-pointer"
                  >
                    <Undo2 size={13} />
                    <span>{t("Void", "रद्द")}</span>
                  </Button>
                </div>

                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setPrintTarget(null)} className="cursor-pointer">
                    {t("Close", "बन्द")}
                  </Button>
                  <Button size="sm" onClick={() => window.print()} className="cursor-pointer">
                    <Printer size={14} />
                    <span>{t("Print", "छाप्नुहोस्")}</span>
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      {books.prompt}
    </>
  );
}
