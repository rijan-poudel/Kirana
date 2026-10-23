"use client";

import { useEffect, useState } from "react";
import {
  Calendar,
  Copy,
  History,
  Loader2,
  MessageCircle,
  Printer,
  Receipt,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CustomerHistoryData, CustomerOption } from "@/lib/types";
import { formatDateTime, formatNPR } from "@/lib/format";
import { getCustomerHistory } from "@/actions/shop-actions";
import { buildReminderText, buildStatementText, whatsappLink } from "@/lib/statement";
import { StatusPill } from "@/components/status-pill";
import { useLanguage } from "@/components/language";

export function KhataHistoryDialog({
  customer,
  onClose,
}: {
  customer: CustomerOption | null;
  onClose: () => void;
}) {
  const { lang } = useLanguage();
  const [data, setData] = useState<CustomerHistoryData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!customer) {
      setData(null);
      return;
    }

    setLoading(true);
    getCustomerHistory(customer.id)
      .then((res) => {
        if (res.ok) setData(res.data);
        else toast.error(res.error);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [customer]);

  if (!customer) return null;

  function copyReminder() {
    if (!customer) return;
    const txt = buildReminderText(customer);
    navigator.clipboard.writeText(txt).then(() => {
      toast.success(lang === "ne" ? "सचेत सन्देश प्रतिलिपि भयो।" : "Reminder message copied!");
    });
  }

  function openWhatsApp() {
    if (!customer) return;
    const txt = buildReminderText(customer);
    const link = whatsappLink(customer.phone, txt);
    if (link) {
      window.open(link, "_blank");
    }
  }

  return (
    <Dialog open={Boolean(customer)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <div className="flex items-start justify-between">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <History className="h-5 w-5 text-brand" />
                <span>{customer.name}</span>
              </DialogTitle>
              <DialogDescription>
                {customer.phone ? `${customer.phone} • ` : ""}
                {customer.address}
              </DialogDescription>
            </div>
            <div className="text-right">
              <span className="text-[11px] font-semibold text-ink-muted uppercase block">
                {lang === "ne" ? "बाँकी हिसाब" : "Balance Due"}
              </span>
              <span className="font-mono text-lg font-bold text-status-danger-text">
                {formatNPR(customer.currentBalance)}
              </span>
            </div>
          </div>
        </DialogHeader>

        {/* WhatsApp & Reminder Toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-y border-border/70 py-2.5 my-2">
          {customer.phone && (
            <Button size="xs" variant="accent" onClick={openWhatsApp}>
              <MessageCircle className="h-3.5 w-3.5" />
              <span>{lang === "ne" ? "ह्वाट्सएपमा सम्झाउने" : "Send WhatsApp"}</span>
            </Button>
          )}

          <Button size="xs" variant="secondary" onClick={copyReminder}>
            <Copy className="h-3.5 w-3.5" />
            <span>{lang === "ne" ? "सन्देश कपी" : "Copy Reminder"}</span>
          </Button>

          <Button size="xs" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            <span>{lang === "ne" ? "स्टेटमेन्ट प्रिन्ट" : "Print Statement"}</span>
          </Button>
        </div>

        {/* Timeline Content */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-[220px]">
          {loading ? (
            <div className="flex h-36 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-brand" />
            </div>
          ) : data && data.entries.length > 0 ? (
            data.entries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between rounded-2xl border border-border bg-surface p-3 text-xs transition-colors hover:border-brand/40"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <StatusPill status={entry.type} />
                    <span className="font-mono text-[10px] text-ink-muted">
                      #{entry.id.slice(-6)}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    {formatDateTime(entry.createdAt)}
                  </p>
                  {entry.discountNote && (
                    <p className="text-[11px] text-emerald-600 font-medium">
                      Note: {entry.discountNote}
                    </p>
                  )}
                </div>

                <div className="text-right space-y-0.5">
                  <div className="font-mono text-sm font-bold text-ink">
                    {formatNPR(entry.totalAmount)}
                  </div>
                  {entry.paidAmount > 0 && entry.type !== "PAYMENT" && (
                    <div className="text-[10px] text-emerald-600">
                      Paid: {formatNPR(entry.paidAmount)}
                    </div>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="flex h-36 items-center justify-center text-center text-xs text-ink-muted">
              {lang === "ne" ? "कुनै कारोबार भेटिएन।" : "No transactions found for this customer."}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
