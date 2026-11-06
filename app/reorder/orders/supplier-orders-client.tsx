"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Truck } from "lucide-react";
import { toast } from "sonner";
import { closeSupplierOrder } from "@/actions/supplier-order-actions";
import { StockAdjustDialog } from "@/app/inventory/stock-adjust-dialog";
import { useLanguage } from "@/components/language";
import { PageHeader } from "@/components/page-header";
import { InventorySubNav } from "@/components/sub-nav";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useBooksAction } from "@/components/use-books-action";
import { formatDate, formatDateTime, formatQuantity, round2 } from "@/lib/format";
import type { ProductCardData, SupplierOption } from "@/lib/types";

type OrderLine = {
  id: string;
  quantity: number;
  receivedQuantity: number;
  product: Pick<ProductCardData, "id" | "name" | "stockQuantity" | "baseUnit" | "units">;
};
type Order = {
  id: string;
  status: string;
  createdAt: string;
  closedAt: string | null;
  supplier: SupplierOption;
  lines: OrderLine[];
};

export default function SupplierOrdersClient({ open, history }: { open: Order[]; history: Order[] }) {
  const { t } = useLanguage();
  const router = useRouter();
  const books = useBooksAction();
  const [receive, setReceive] = useState<{ line: OrderLine; supplier: SupplierOption } | null>(null);
  const [close, setClose] = useState<Order | null>(null);
  const [closing, setClosing] = useState(false);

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
          {order.lines.map((line) => {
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
      <InventorySubNav />
      <PageHeader title={t("Supplier orders", "सप्लायर अर्डर")}
        subtitle={t("See what’s due and receive stock as it arrives.", "आउन बाँकी हेर्नुहोस् र सामान आएपछि स्टक थप्नुहोस्।")}
        icon={<Truck size={20} />}
        actions={<Link href="/reorder" className="inline-flex min-h-12 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold hover:bg-surface-muted">{t("Plan a reorder", "पुनः अर्डर योजना")}</Link>} />
      <section className="space-y-3" aria-labelledby="open-orders">
        <h2 id="open-orders" className="font-heading text-lg font-bold">{t("Open orders", "खुला अर्डर")}</h2>
        {open.length ? open.map(orderCard) : (
          <p className="rounded-2xl border border-dashed border-border p-5 text-sm text-ink-muted">
            {t("No open orders. Record a placed order from the reorder plan to start tracking it.", "खुला अर्डर छैन। ट्र्याक गर्न पुनः अर्डर योजनाबाट दिएको अर्डर दर्ता गर्नुहोस्।")}
          </p>
        )}
      </section>
      {history.length > 0 && (
        <details className="space-y-3">
          <summary className="min-h-12 cursor-pointer py-3 font-heading text-lg font-bold">{t("Recent closed orders", "हालै बन्द भएका अर्डर")} ({history.length})</summary>
          <div className="space-y-3">{history.map(orderCard)}</div>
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
