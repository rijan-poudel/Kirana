"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search, Truck } from "lucide-react";
import { toast } from "sonner";
import { closeSupplierOrder, getSupplierOrderHistory } from "@/actions/supplier-order-actions";
import dynamic from "next/dynamic";
import { useLanguage } from "@/components/language";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useBooksAction } from "@/components/use-books-action";
import { formatDate, formatDateTime, formatQuantity, round2 } from "@/lib/format";
import type { ProductCardData, SupplierOption } from "@/lib/types";

import type { SupplierOrderData, readSupplierOrderHistory } from "@/lib/supplier-order-history";

const StockAdjustDialog = dynamic(() => import("@/app/inventory/stock-adjust-dialog").then((module) => module.StockAdjustDialog));

type OrderLine = {
  id: string;
  quantity: number;
  receivedQuantity: number;
  product: Pick<ProductCardData, "id" | "name" | "stockQuantity" | "baseUnit" | "units">;
};
type Order = SupplierOrderData;
type HistoryPage = Awaited<ReturnType<typeof readSupplierOrderHistory>>;

export default function SupplierOrdersClient({ open, history }: { open: Order[]; history: HistoryPage }) {
  const { t } = useLanguage();
  const router = useRouter();
  const books = useBooksAction();
  const [receive, setReceive] = useState<{ line: OrderLine; supplier: SupplierOption } | null>(null);
  const [close, setClose] = useState<Order | null>(null);
  const [closing, setClosing] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const term = query.trim().toLowerCase();
  const matches = (order: Order) => !term || order.supplier.name.toLowerCase().includes(term) ||
    order.lines.some((line) => line.product.name.toLowerCase().includes(term));
  const visibleOpen = open.filter(matches);
  const [historyResult, setHistoryResult] = useState({ ...history, term: "" });
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyRequest = useRef(0);
  const historyBusy = useRef(false);
  const currentTerm = useRef(term);
  currentTerm.current = term;
  const visibleHistory = historyResult.term === term ? historyResult.orders : [];
  const historyCurrent = historyResult.term === term;

  async function loadHistory(offset: number, request: number, search: string) {
    historyBusy.current = true;
    setHistoryLoading(true);
    setHistoryError(false);
    try {
      const result = await getSupplierOrderHistory(search, offset);
      if (request !== historyRequest.current || search !== currentTerm.current) return;
      if (!result.ok) {
        setHistoryError(true);
        return;
      }
      setHistoryResult((previous) => ({
        ...result.data,
        term: search,
        orders: offset === 0 ? result.data.orders : [
          ...previous.orders,
          ...result.data.orders.filter((order) => !previous.orders.some((existing) => existing.id === order.id)),
        ],
      }));
    } catch {
      if (request === historyRequest.current && search === currentTerm.current) setHistoryError(true);
    } finally {
      if (request === historyRequest.current && search === currentTerm.current) {
        historyBusy.current = false;
        setHistoryLoading(false);
      }
    }
  }

  useEffect(() => {
    const request = ++historyRequest.current;
    historyBusy.current = false;
    setHistoryError(false);
    if (!term) {
      setHistoryResult({ ...history, term: "" });
      setHistoryLoading(false);
      return () => { historyRequest.current += 1; };
    }
    setHistoryOpen(true);
    setHistoryLoading(true);
    const timer = setTimeout(() => { void loadHistory(0, request, term); }, 250);
    return () => {
      clearTimeout(timer);
      historyRequest.current += 1;
    };
  }, [term, history]);

  function requestHistory(offset: number) {
    if (historyBusy.current) return;
    void loadHistory(offset, ++historyRequest.current, term);
  }

  async function closeRemainder() {
    if (!close || closing) return;
    setClosing(true);
    try {
      const result = await closeSupplierOrder(close.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setClose(null);
      router.refresh();
    } catch {
      toast.error(t("Couldn’t confirm the change. Try again.", "परिवर्तन पुष्टि भएन। फेरि प्रयास गर्नुहोस्।"));
    } finally {
      setClosing(false);
    }
  }

  function orderCard(order: Order) {
    const isOpen = order.status === "OPEN";
    const lines = isOpen ? [...order.lines].sort((a, b) =>
      Number(a.receivedQuantity >= a.quantity) - Number(b.receivedQuantity >= b.quantity)) : order.lines;
    const quantityWithUnit = (value: number, unit: string) => `${formatQuantity(value)} ${unit}`;
    return (
      <article key={order.id} className="overflow-hidden rounded-2xl border border-border bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted/40 p-4">
          <div>
            <h3 className="font-heading font-bold text-ink">{order.supplier.name}</h3>
            <p className="text-xs text-ink-muted">
              {t("Placed", "अर्डर मिति")} {formatDateTime(order.createdAt)}
              {order.closedAt && ` · ${t("Closed", "बन्द")} ${formatDate(order.closedAt)}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold">
              {isOpen ? t("Awaiting stock", "सामान आउन बाँकी") : order.status === "RECEIVED" ? t("Fully received", "सबै प्राप्त भयो") : t("Closed with items due", "सामान बाँकीमै बन्द")}
            </span>
            {isOpen && <Button variant="ghost" className="min-h-12" onClick={() => setClose(order)}>{t("Close remaining", "बाँकी बन्द गर्नुहोस्")}</Button>}
          </div>
        </header>
        <ul className="divide-y divide-border">
          {lines.map((line) => {
            const remaining = round2(line.quantity - line.receivedQuantity);
            const { baseUnit, name } = line.product;
            return (
              <li key={line.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-semibold text-ink">{name}</p>
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-ink-muted">
                    <span>{t("Ordered", "अर्डर")} {quantityWithUnit(line.quantity, baseUnit)}</span>
                    <span>{t("Received", "प्राप्त")} {quantityWithUnit(line.receivedQuantity, baseUnit)}</span>
                    {remaining > 0 && (
                      <strong className="text-ink">{isOpen ? t("Still due", "आउन बाँकी") : t("Short", "कम आएको")} {quantityWithUnit(remaining, baseUnit)}</strong>
                    )}
                  </p>
                </div>
                {isOpen && remaining > 0 && (
                  <Button variant="outline" className="min-h-12" onClick={() => setReceive({ line, supplier: order.supplier })}>
                    {t("Receive stock", "स्टक थप्नुहोस्")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </article>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t("Supplier orders", "सप्लायर अर्डर")}
        subtitle={t("See what’s due and receive stock as it arrives.", "आउन बाँकी हेर्नुहोस् र सामान आएपछि स्टक थप्नुहोस्।")}
        icon={<Truck size={20} />}
        actions={<Link href="/reorder" className="inline-flex min-h-12 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold hover:bg-surface-muted">{t("Plan a reorder", "पुनः अर्डर योजना")}</Link>} />
      {(open.length + history.orders.length > 0 || history.hasMore) && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <Input ref={searchRef} maxLength={100} autoComplete="off" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9"
              aria-label={t("Find a supplier order", "सप्लायर अर्डर खोज्नुहोस्")}
              placeholder={t("Search by supplier or product", "सप्लायर वा सामान खोज्नुहोस्")} />
          </div>
          {query && <Button variant="ghost" size="sm" onClick={() => { setQuery(""); searchRef.current?.focus(); }}>{t("Clear search", "खोजी खाली गर्नुहोस्")}</Button>}
        </div>
      )}
      <section className="space-y-3" aria-labelledby="open-orders">
        <h2 id="open-orders" className="font-heading text-lg font-bold">{t("Open orders", "खुला अर्डर")}</h2>
        {visibleOpen.length ? visibleOpen.map(orderCard) : (
          <p className="rounded-2xl border border-dashed border-border p-5 text-sm text-ink-muted">
            {term && open.length ? t("No open orders match your search.", "खोजीसँग मिल्ने खुला अर्डर छैन।") :
              t("No open orders. Record a placed order from the reorder plan to start tracking it.", "खुला अर्डर छैन। ट्र्याक गर्न पुनः अर्डर योजनाबाट दिएको अर्डर दर्ता गर्नुहोस्।")}
          </p>
        )}
      </section>
      {(history.orders.length > 0 || history.hasMore || term) && (
        <details open={historyOpen}
          onToggle={(event) => setHistoryOpen(event.currentTarget.open)} className="space-y-3">
          <summary className="min-h-12 cursor-pointer py-3 font-heading text-lg font-bold">
            {t("Recent closed orders", "हालै बन्द भएका अर्डर")} ({visibleHistory.length}{historyCurrent && historyResult.hasMore ? "+" : ""})
          </summary>
          <div className="space-y-3" aria-busy={historyLoading || (!historyCurrent && !historyError)}>
            {visibleHistory.map(orderCard)}
            {(historyLoading || (!historyCurrent && !historyError)) && (
              <p role="status" className="text-sm text-ink-muted">{t("Searching order history…", "अर्डर इतिहास खोजिँदै…")}</p>
            )}
            {historyError && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg p-3">
                <p className="text-sm">{t("Couldn’t load order history. Try again.", "अर्डर इतिहास लोड भएन। फेरि प्रयास गर्नुहोस्।")}</p>
                <Button variant="outline" onClick={() => requestHistory(historyCurrent ? historyResult.nextOffset : 0)}>
                  {t("Retry history", "इतिहास फेरि लोड गर्नुहोस्")}
                </Button>
              </div>
            )}
            {historyCurrent && !historyLoading && !historyError && visibleHistory.length === 0 && (
              <p role="status" className="text-sm text-ink-muted">{t("No closed orders match your search.", "खोजीसँग मिल्ने बन्द अर्डर छैन।")}</p>
            )}
            {historyCurrent && historyResult.hasMore && !historyError && (
              <Button variant="outline" disabled={historyLoading} onClick={() => requestHistory(historyResult.nextOffset)}>
                {t("Load older orders", "पुराना अर्डर लोड गर्नुहोस्")}
              </Button>
            )}
          </div>
        </details>
      )}

      {receive && (
        <StockAdjustDialog
          product={receive.line.product}
          workflow="receive"
          suppliers={[receive.supplier]}
          initialSupplierId={receive.supplier.id}
          orderLine={{ id: receive.line.id, remaining: round2(receive.line.quantity - receive.line.receivedQuantity) }}
          onClose={() => setReceive(null)}
          onSaved={() => router.refresh()}
          runBooksAction={books.run}
        />
      )}
      {books.prompt}

      <Dialog open={Boolean(close)} onOpenChange={(open) => { if (!open && !closing) setClose(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Close the remaining quantities?", "बाँकी मात्रा बन्द गर्ने?")}</DialogTitle>
            <DialogDescription>
              {t("Use this if the rest won’t arrive. Stock already received stays on hand, and the remaining quantities can be suggested again.", "बाँकी सामान नआउने भए यो छान्नुहोस्। प्राप्त स्टक मौज्दातमै रहन्छ र बाँकी मात्रा फेरि अर्डर सुझावमा आउन सक्छ।")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter showCloseButton>
            <Button variant="destructive" disabled={closing} onClick={closeRemainder}>
              {closing ? t("Closing…", "बन्द गर्दै…") : t("Close remaining", "बाँकी बन्द गर्नुहोस्")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
