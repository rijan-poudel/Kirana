"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Download,
  FileText,
  HardDrive,
  ImageOff,
  ReceiptText,
  ScanLine,
  StickyNote,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";


import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ListSearch } from "@/components/list-search";
import { CollectionSummary } from "@/components/collection-summary";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { SummaryDisclosure } from "@/components/summary-disclosure";
import { EmptyState } from "@/components/ui/empty-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBooksAction, type BooksAction } from "@/components/use-books-action";
import { deleteBill, pruneBillPhotos } from "@/actions/bill-actions";
import { formatBytes, formatNPR } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { calendarDateKey, formatCalendarDate } from "@/lib/calendar-date";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import { parseVatQr, type VatQrFields } from "@/lib/vat-qr";
import type { BillData, ProductCardData, SupplierOption } from "@/lib/types";
const BillReviewDialog = dynamic(() => import("./bill-review-dialog"));
const ScanBillDialog = dynamic(() => import("./scan-bill-dialog"));

const ReceiveDeliveryDialog = dynamic(() => import("../inventory/receive-delivery-dialog").then((module) => module.ReceiveDeliveryDialog));

type ReceiptContext = {
  products: ProductCardData[];
  suppliers: SupplierOption[];
  initialProduct?: ProductCardData;
  initialQuantity?: number;
  initialUnit?: string;
  returnHref: string;
  order?: import("../inventory/receive-delivery-dialog").ReceiptOrder;
};

type ReviewState =
  | { mode: "create"; fields: VatQrFields | null; raw: string | null; photoFile: File | null }
  | { mode: "edit"; bill: BillData }
  | null;

const RETENTION_KEY = "milan-bills-photo-retention-days";
const DEFAULT_RETENTION_DAYS = 365; // photos are conveniences; the records stay forever

const RETENTION_OPTIONS = [
  { days: 0, label: "Keep forever" },
  { days: 365, label: "Keep 1 year" },
  { days: 90, label: "Keep 90 days" },
  { days: 30, label: "Keep 30 days" },
];

const RETENTION_ITEMS = Object.fromEntries(RETENTION_OPTIONS.map((o) => [String(o.days), o.label]));

export default function BillsClient({
  bills,
  vendors,
  photoStats,
  initialBill,
  receipt,
  unavailableOrder,
}: {
  bills: BillData[];
  vendors: string[];
  photoStats: { count: number; bytes: number };
  initialBill: string | null;
  receipt?: ReceiptContext;
  unavailableOrder?: boolean;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const books = useBooksAction();
  const [query, setQuery] = useState("");
  const [displayLimit, setDisplayLimit] = useState(60);
  const searchRef = useRef<HTMLInputElement>(null);
  const [fyFilter, setFyFilter] = useState("all");
  const [vatOnly, setVatOnly] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [review, setReview] = useState<ReviewState>(null);
  const [detailId, setDetailId] = useState(initialBill);
  const [retentionDays, setRetentionDays] = useState<number>(DEFAULT_RETENTION_DAYS);
  const prunedOnce = useRef(false);

  // Read the saved choice before pruning. Zero means keep every photo.
  useEffect(() => {
    if (prunedOnce.current) return;
    prunedOnce.current = true;
    let days = DEFAULT_RETENTION_DAYS;
    try {
      const raw = window.localStorage.getItem(RETENTION_KEY);
      if (raw !== null && Object.hasOwn(RETENTION_ITEMS, raw)) days = Number(raw);
    } catch {
      return;
    }
    setRetentionDays(days);
    if (days === 0) return;
    void pruneBillPhotos(days).then((result) => {
      if (result.ok && result.data.removed > 0) {
        toast.info(result.data.removed === 1
          ? t("Cleaned 1 old bill photo — records kept.", "१ पुरानो बिल फोटो हटाइयो — रेकर्ड रहनेछ।")
          : t(`Cleaned ${result.data.removed} old bill photos — records kept.`, `${result.data.removed} पुराना बिल फोटो हटाइयो — रेकर्ड रहनेछ।`), {
          description: t(`${formatBytes(result.data.freedBytes)} of disk freed.`, `${formatBytes(result.data.freedBytes)} डिस्क खाली भयो।`),
        });
      }
    }).catch(() => {});
    // Runs once for the life of the screen; `t` only changes with the language.
  }, [t]);

  const fiscalYears = useMemo(() => {
    const years = new Set<string>();
    for (const bill of bills) if (bill.fiscalYear) years.add(bill.fiscalYear);
    return [...years].sort().reverse();
  }, [bills]);

  const billSearch = useMemo(() => new Map(bills.map((bill) => [bill.id,
    [bill.vendorName, bill.vendorPan, bill.billNumber, bill.vendorBillNo, bill.note, ...(bill.stockItems ?? []).map((item) => item.name)].filter(Boolean).join("\n").toLowerCase(),
  ])), [bills]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return bills.filter((bill) => {
      if (vatOnly && !bill.isVatBill) return false;
      if (fyFilter === "none" && bill.fiscalYear !== null) return false;
      if (fyFilter !== "all" && fyFilter !== "none" && bill.fiscalYear !== fyFilter) return false;
      if (!needle) return true;
      return billSearch.get(bill.id)?.includes(needle);
    });
  }, [bills, query, fyFilter, vatOnly, billSearch]);

  useEffect(() => { setDisplayLimit(60); }, [query, fyFilter, vatOnly]);
  const visibleBills = useMemo(() => filtered.slice(0, displayLimit), [filtered, displayLimit]);
  function clearFilters() {
    setQuery("");
    setFyFilter("all");
    setVatOnly(false);
    searchRef.current?.focus({ preventScroll: true });
  }

  const totals = useMemo(
    () => ({
      vat: filtered.reduce((sum, b) => sum + (b.isVatBill ? b.vatAmount : 0), 0),
      vatCount: filtered.reduce((count, bill) => count + Number(bill.isVatBill), 0),
      total: filtered.reduce((sum, b) => sum + b.totalAmount, 0),
    }),
    [filtered],
  );

  const detailBill = detailId ? bills.find((b) => b.id === detailId) ?? null : null;

  function handleQrCaptured(raw: string, photoFile: File | null) {
    setScanOpen(false);
    const parsed = parseVatQr(raw);
    if (parsed.kind === "payment") {
      toast.error(t("That is a payment QR (Khalti / eSewa / Fonepay), not a bill QR.", "यो भुक्तानी QR हो (Khalti/eSewa/Fonepay), बिल QR होइन."), {
        description: t("Scan the square QR printed on the bill itself.", "बिलमा छापिएको QR स्क्यान गर्नुहोस्।"),
      });
      return;
    }
    const empty = Object.keys(parsed.fields).length === 0;
    if (empty) {
      toast.info(t("The QR data could not be read as bill data.", "यो QR बाट बिलको जानकारी पढ्न मिलेन."), {
        description: "Fill the details by hand below — the raw scan is kept with the record.",
      });
    }
    setReview({ mode: "create", fields: empty ? null : parsed.fields, raw: parsed.raw || raw, photoFile });
  }

  function changeRetention(days: number) {
    try {
      window.localStorage.setItem(RETENTION_KEY, String(days));
      setRetentionDays(days);
    } catch {
      toast.error(t("Couldn’t save photo retention on this device.", "यो उपकरणमा फोटो राख्ने अवधि सुरक्षित गर्न सकिएन।"));
    }
  }

  function exportCsv() {
    // Same guard as the server's /api/export: vendor names, numbers and notes
    // can begin with = + - @ (typed by hand or scanned off a QR), and Excel
    // would execute them as formulas when the accountant opens the file.
    const escape = (value: string | number | null | undefined) => {
      const text = String(value ?? "");
      const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${guarded.replace(/"/g, '""')}"`;
    };
    const header = ["Fiscal Year", "Bill Date (BS)", "Bill Date (AD)", "Vendor", "Vendor PAN", "Bill No", "Vendor's Bill No", "Taxable", "VAT", "Total", "VAT Bill", "Source", "Note"];
    const rows = filtered.map((b) =>
      [
        b.fiscalYear,
        b.billDateBs,
        b.billDateAd ? calendarDateKey(b.billDateAd) : "",
        b.vendorName,
        b.vendorPan,
        b.billNumber,
        b.vendorBillNo,
        b.taxableAmount.toFixed(2),
        b.vatAmount.toFixed(2),
        b.totalAmount.toFixed(2),
        b.isVatBill ? "yes" : "no",
        b.source,
        b.note,
      ]
        .map(escape)
        .join(","),
    );
    // BOM + CRLF so Excel opens it cleanly.
    const csv = `\uFEFF${header.map(escape).join(",")}\r\n${rows.join("\r\n")}\r\n`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `bills-${fyFilter === "all" ? "all" : fyFilter.replace("/", "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const scopeLabel = query || vatOnly ? t("matching records", "मिल्ने विवरण") : fyFilter === "all" ? t("all records", "सबै विवरण") : fyFilter === "none" ? t("undated bills", "आर्थिक वर्ष नभएका बिल") : `FY ${fyFilter}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("Purchase bills", "खरिद बिल")}
        icon={<ReceiptText size={22} />}
        subtitle={t("Enter the supplier bill and the goods that arrived. Saving adds them to Stock.", "सप्लायरको बिल र आएको सामान लेख्नुहोस्। सुरक्षित गर्दा स्टक थपिन्छ।")}
        actions={<div className="flex flex-wrap gap-2"><Link href="/bills?record=1" prefetch={false} className={buttonVariants()}>
          {t("Record purchase", "खरिद दर्ता")}
        </Link><Button variant="outline" onClick={() => setReview({ mode: "create", fields: null, raw: null, photoFile: null })}>{t("File existing bill (no stock change)", "स्टक नबदली बिल राख्नुहोस्")}</Button></div>}
      />
      {unavailableOrder && <p role="status" className="text-sm text-ink-muted">This order is no longer open. Check Supplier orders to see what was received.</p>}

      <SummaryDisclosure floating open={summaryOpen} onOpenChange={setSummaryOpen} closeLabel={t("Close purchase summary", "खरिद सारांश बन्द गर्नुहोस्")} label={t("Purchase totals & photo storage", "खरिद जम्मा र फोटो भण्डारण")}>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-muted">{t("Already received these goods? File the bill without changing stock.", "सामान स्टकमा चढाइसक्नुभएको छ? स्टक नबदली बिल मात्र राख्नुहोस्।")}</span>
          <Button size="sm" variant="secondary" onClick={() => { setSummaryOpen(false); setReview({ mode: "create", fields: null, raw: null, photoFile: null }); }}>
            <FileText />{t("File bill only", "बिल मात्र राख्नुहोस्")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { setSummaryOpen(false); setScanOpen(true); }}>{t("Scan for filing", "राख्न स्क्यान गर्नुहोस्")}</Button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label={t("Input VAT (13%)", "खरिद भ्याट (१३%)")}
            value={formatNPR(totals.vat)}
            subtitle={`Paid on purchases • ${scopeLabel}`}
            icon={ReceiptText}
            variant="brand"
          />
          <StatCard
            label={t("Billed Total", "कुल बिल रकम")}
            value={formatNPR(totals.total)}
            subtitle={`${filtered.length} bills in ${scopeLabel}`}
            icon={FileText}
            variant="default"
          />
          <StatCard
            label={t("VAT Invoices", "भ्याट बिलहरू")}
            value={`${totals.vatCount} Bills`}
            subtitle="Carry verified PAN number"
            icon={ScanLine}
            variant="success"
          />
          <StatCard
            label={t("Photos Storage", "फोटो भण्डारण")}
            value={photoStats.count === 0 ? "None" : formatBytes(photoStats.bytes)}
            subtitle={`${photoStats.count} cached photos on disk`}
            icon={HardDrive}
            variant="info"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={String(retentionDays)} items={RETENTION_ITEMS} onValueChange={(value) => {
            if (value !== null && Object.hasOwn(RETENTION_ITEMS, value)) changeRetention(Number(value));
          }}>
            <SelectTrigger aria-label={t("Bill photo retention", "बिलका फोटो राख्ने अवधि")}><SelectValue /></SelectTrigger>
            <SelectContent>
              {RETENTION_OPTIONS.map(({ days, label }) => <SelectItem key={days} value={String(days)}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-xs text-ink-muted">
            {t("Opening this page removes photos older than the selected period. The bill records are kept.", "यो पाना खोल्दा छानिएको अवधिभन्दा पुराना फोटो हट्छन्। बिलका विवरण सुरक्षित रहन्छन्।")}
          </p>
        </div>
      </SummaryDisclosure>

      {/* ── Filters ─────────────────────────────────────────────────────── */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <ListSearch inputRef={searchRef} value={query} onValueChange={setQuery} label={t("Search bills", "बिल खोज्नुहोस्")} placeholder={t("Search vendor, bill number or product", "बिक्रेता, बिल नं. वा सामान खोज्नुहोस्")} className="basis-full sm:basis-0 flex-1" />
        <Select
          value={fyFilter}
          items={{ all: t("All fiscal years", "सबै आर्थिक वर्ष"), none: t("No fiscal year", "आर्थिक वर्ष छैन"), ...Object.fromEntries(fiscalYears.map((fy) => [fy, `FY ${fy}`])) }}
          onValueChange={(v) => v && setFyFilter(v)}
        >
          <SelectTrigger className="w-[160px]" aria-label={t("Filter by fiscal year", "आर्थिक वर्ष छान्नुहोस्")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("All fiscal years", "सबै आर्थिक वर्ष")}</SelectItem>
            {fiscalYears.map((fy) => (
              <SelectItem key={fy} value={fy}>
                FY {fy}
              </SelectItem>
            ))}
            <SelectItem value="none">{t("No fiscal year", "आर्थिक वर्ष छैन")}</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant={vatOnly ? "default" : "outline"}
          size="sm"
          aria-pressed={vatOnly}
          onClick={() => setVatOnly((v) => !v)}
          className="gap-1.5"
        >
          <ScanLine size={13} /> {t("VAT bills only", "भ्याट बिल मात्र")}
        </Button>
        <Button variant="ghost" size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
          <Download data-icon="inline-start" /> {t("Export CSV", "CSV डाउनलोड")}
        </Button>
      </div>

      {bills.length > 0 && <>
        <CollectionSummary label={t("Matching purchase totals", "मिल्ने खरिदको जम्मा")} items={[
          { label: t("Matching purchases", "मिल्ने खरिद"), value: formatNPR(totals.total) },
          { label: t("Input VAT", "खरिद भ्याट"), value: formatNPR(totals.vat) },
          { label: t("Bills found", "भेटिएका बिल"), value: filtered.length },
        ]} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-ink-muted">{t(`Showing ${visibleBills.length} of ${filtered.length} bills`, `${filtered.length} मध्ये ${visibleBills.length} बिल`)}</p>
          {filtered.length > 0 && (query || fyFilter !== "all" || vatOnly) && <Button variant="ghost" size="sm" onClick={clearFilters}>{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Button>}
        </div>
      </>}

      {/* ── List ────────────────────────────────────────────────────────── */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<ReceiptText size={26} />}
          title={bills.length > 0 ? t("No matching bills", "मिल्ने बिल छैन") : t("No purchase bills yet", "अहिलेसम्म खरिद बिल छैन")}
          description={
            bills.length > 0
              ? t("Try a different search or clear the filters.", "अर्को शब्द खोज्नुहोस् वा फिल्टर हटाउनुहोस्।")
              : t("Record your first supplier invoice to add its items to stock.", "बिल भर्न QR स्क्यान गर्नुहोस्। QR नभए विवरण आफैँ लेख्नुहोस्।")
          }
          className="mt-4"
        >
          {bills.length > 0 && <Button variant="outline" onClick={clearFilters}>{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Button>}
          {bills.length === 0 && <Link href="/bills?record=1" prefetch={false} className={buttonVariants()}>{t("Record your first purchase", "पहिलो खरिद दर्ता गर्नुहोस्")}</Link>}
        </EmptyState>
      ) : (
        <>
          {/* Desktop table */}
          <div className="mt-4 hidden overflow-hidden rounded-2xl border border-border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date (BS)</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Bill no.</TableHead>
                  <TableHead className="text-right">Taxable</TableHead>
                  <TableHead className="text-right">VAT</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleBills.map((bill) => (
                  <TableRow
                    key={bill.id}
                    className="cursor-pointer outline-none focus-visible:bg-surface-muted"
                    tabIndex={0}
                    aria-label={`Bill from ${bill.vendorName}, total ${formatNPR(bill.totalAmount)}`}
                    onClick={() => setDetailId(bill.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setDetailId(bill.id);
                      }
                    }}
                  >
                    <TableCell className="font-semibold">
                      {bill.billDateBs ?? <span className="text-muted-foreground">—</span>}
                      {bill.billDateAd && <span className="block text-xs font-normal text-muted-foreground">{formatCalendarDate(bill.billDateAd)}</span>}
                    </TableCell>
                    <TableCell>
                      <span className="font-semibold">{bill.vendorName}</span>
                      {bill.vendorPan && <span className="block text-xs text-muted-foreground">PAN {bill.vendorPan}</span>}
                    </TableCell>
                    <TableCell className="font-mono text-xs font-semibold">
                      {bill.billNumber}
                      {bill.vendorBillNo && (
                        <span className="block text-xs font-normal text-muted-foreground">vendor: {bill.vendorBillNo}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {bill.isVatBill ? <Amount value={bill.taxableAmount} size="sm" color="default" weight="medium" /> : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {bill.isVatBill ? <Amount value={bill.vatAmount} size="sm" color="brand" weight="bold" /> : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Amount value={bill.totalAmount} size="sm" color="default" weight="bold" />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1.5">
                        <BillBadges bill={bill} />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile cards */}
          <div className="mt-4 space-y-2.5 md:hidden">
            {visibleBills.map((bill) => (
              <button
                key={bill.id}
                type="button"
                onClick={() => setDetailId(bill.id)}
                className="w-full rounded-2xl border border-border bg-card p-3.5 text-left transition-colors active:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{bill.vendorName}</p>
                    <p className="text-xs text-muted-foreground">
                      {bill.billDateBs ?? (bill.billDateAd ? formatCalendarDate(bill.billDateAd) : t("No date", "मिति छैन"))} · {bill.billNumber}
                    </p>
                    {bill.vendorBillNo && <p className="break-words text-xs text-muted-foreground">{t("Supplier bill", "सप्लायर बिल")} {bill.vendorBillNo}</p>}
                  </div>
                  <p className="shrink-0 font-extrabold">{formatNPR(bill.totalAmount)}</p>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <BillBadges bill={bill} />
                  {bill.isVatBill && (
                    <p className="text-xs font-bold text-brand-ink">VAT {formatNPR(bill.vatAmount)}</p>
                  )}
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {visibleBills.length < filtered.length && <div className="mt-4 flex justify-center">
        <Button variant="outline" onClick={() => setDisplayLimit((limit) => limit + 60)}>
          {t(`Show more bills (${filtered.length - visibleBills.length} remaining)`, `थप बिल देखाउनुहोस् (${filtered.length - visibleBills.length} बाँकी)`)}
        </Button>
      </div>}

      {receipt && <ReceiveDeliveryDialog
        key={receipt.order?.id ?? receipt.initialProduct?.id ?? "purchase"}
        {...receipt}
        run={books.run}
        onClose={() => router.replace(receipt.returnHref)}
        onSaved={() => router.refresh()}
      />}
      {scanOpen && <ScanBillDialog open onOpenChange={setScanOpen} onCaptured={handleQrCaptured} />}

      {review && (
        <BillReviewDialog
          key={review.mode === "edit" ? `edit-${review.bill.id}` : "create"}
          open
          onOpenChange={(open) => !open && setReview(null)}
          mode={review.mode}
          bill={review.mode === "edit" ? review.bill : null}
          initialFields={review.mode === "create" ? review.fields : null}
          rawPayload={review.mode === "create" ? review.raw : null}
          photoFile={review.mode === "create" ? review.photoFile : null}
          run={books.run}
          vendors={vendors}
        />
      )}

      {books.prompt}
      <BillDetailDialog run={books.run} bill={detailBill} onOpenChange={(open) => !open && setDetailId(null)} onEdit={(bill) => { setDetailId(null); setReview({ mode: "edit", bill }); }} />
    </div>
  );
}

function BillBadges({ bill }: { bill: BillData }) {
  return (
    <>
      {bill.isVatBill ? (
        <Badge>VAT</Badge>
      ) : (
        <Badge variant="secondary">
          plain
        </Badge>
      )}
      <Badge variant="outline">{bill.stockItems?.length ? "Stock received" : "Filed only"}</Badge>
      {!bill.hasPhoto && (
        <span title="No photo — record only">
          <ImageOff size={13} className="text-muted-foreground/50" />
        </span>
      )}
    </>
  );
}

function BillDetailDialog({
  bill,
  onOpenChange,
  onEdit,
  run,
}: {
  bill: BillData | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (bill: BillData) => void;
  run: BooksAction;
}) {
  const { t } = useLanguage();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!bill) {
      setConfirmDelete(false);
      setDeleting(false);
    }
    // Keyed on the bill's id on purpose: re-running on a new object of the same
    // bill (a refresh) would wipe the in-flight delete state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bill?.id]);

  if (!bill) return null;

  async function handleDelete() {
    if (!bill || deleting) return;
    setDeleting(true);
    try {
      const result = await run(() => deleteBill(bill.id), {
        what: t("Deleting a purchase bill", "खरिद बिल मेटाउने"),
        onDone: () => { toast.success(t("Bill deleted.", "बिल मेटियो.")); onOpenChange(false); },
      });
      if (!result.ok) {
        if (result.code === "LOCKED") onOpenChange(false);
        else toast.error(result.error);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => { if (!deleting) onOpenChange(next); }}>
      <DialogContent glance>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ReceiptText size={18} /> {bill.vendorName}
          </DialogTitle>
          <DialogDescription>
            Bill {bill.billNumber}
            {bill.fiscalYear ? ` · FY ${bill.fiscalYear}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <DetailRow label="Vendor PAN" value={bill.vendorPan ?? "—"} mono />
            <DetailRow label="Bill no." value={bill.billNumber} mono />
            <DetailRow label="Vendor's bill no." value={bill.vendorBillNo ?? "Not recorded"} mono />
            <DetailRow label="Date (BS)" value={bill.billDateBs ?? "—"} mono />
            <DetailRow label="Date (AD)" value={bill.billDateAd ? formatCalendarDate(bill.billDateAd) : "—"} />
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface-muted/50 p-3 text-center">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase">Taxable</p>
              <p className="text-sm font-bold tabular-nums">{bill.isVatBill ? formatNPR(bill.taxableAmount) : "—"}</p>
            </div>
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase">VAT 13%</p>
              <p className="text-sm font-bold tabular-nums text-brand-ink">{bill.isVatBill ? formatNPR(bill.vatAmount) : "—"}</p>
            </div>
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase">Total</p>
              <p className="text-sm font-extrabold tabular-nums">{formatNPR(bill.totalAmount)}</p>
            </div>
          </div>

          {!!bill.stockItems?.length && (
            <section className="space-y-2">
              <h3 className="font-semibold">Stock received</h3>
              <ul className="divide-y divide-border rounded-xl border border-border px-3">
                {bill.stockItems.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                    <span>{item.name}</span>
                    <span>{item.quantity} {item.unit}{item.cost !== null && ` · ${formatNPR(item.cost)}`}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {bill.note && (
            <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
              <StickyNote size={14} className="mt-0.5 shrink-0" aria-hidden />
              <span>{bill.note}</span>
            </p>
          )}

          {bill.hasPhoto ? (
            <a href={`/api/bill-photo/${bill.id}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-border">
              <img src={`/api/bill-photo/${bill.id}`} alt={`Photo of bill ${bill.vendorBillNo ?? bill.billNumber}`} loading="lazy" className="max-h-64 w-full object-contain" />
            </a>
          ) : (
            <p className="flex items-center gap-1.5 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
              <ImageOff size={13} /> No photo kept — the record itself is the archive.
            </p>
          )}

          {bill.rawPayload && (
            <details className="rounded-xl border border-border">
              <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-muted-foreground select-none">
                Raw QR data
              </summary>
              <pre className="overflow-x-auto border-t-2 border-border px-3 py-2 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">{bill.rawPayload}</pre>
            </details>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          {confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
              <Button variant="destructive" size="sm" onClick={handleDelete} disabled={deleting}>
                <Trash2 data-icon="inline-start" /> {deleting ? "Deleting…" : "Really delete?"}
              </Button>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
              <Trash2 data-icon="inline-start" /> Delete
            </Button>
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onEdit(bill)}>
              Edit
            </Button>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-xs font-bold text-muted-foreground uppercase">{label}</p>
      <p className={cn("font-semibold", mono && "font-mono text-xs font-semibold")}>{value}</p>
    </div>
  );
}
