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
  Wallet,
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
import { Amount } from "@/components/ui/amount";
import StatementPrint from "./statement-print";

export function KhataHistoryDialog({
  customer,
  onClose,
  onOpenPayment,
  onOpenPayout,
}: {
  customer: CustomerOption | null;
  onClose: () => void;
  onOpenPayment?: (c: CustomerOption) => void;
  onOpenPayout?: (c: CustomerOption) => void;
}) {
  const { lang } = useLanguage();
  const [data, setData] = useState<CustomerHistoryData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!customer) {
      setData(null);
      return;
    }

    setLoading(true);
    setData(null);
    setError("");
    let active = true;
    getCustomerHistory(customer.id)
      .then((res) => {
        if (!active) return;
        if (res.ok) setData(res.data);
        else setError(res.error);
      })
      .catch(() => {
        if (active) setError(lang === "ne" ? "खाता विवरण खोल्न सकिएन।" : "Couldn’t load the statement.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [customer, lang, reload]);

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
              <span className="text-xs font-semibold text-ink-muted uppercase block">
                {customer.currentBalance > 0 ? (lang === "ne" ? "तिर्न बाँकी" : "Owes") : customer.currentBalance < 0 ? (lang === "ne" ? "अग्रिम" : "Advance") : (lang === "ne" ? "चुक्ता" : "Settled")}
              </span>
              <Amount value={Math.abs(customer.currentBalance)} size="xl" color={customer.currentBalance > 0 ? "danger" : customer.currentBalance < 0 ? "success" : "muted"} weight="bold" />
            </div>
          </div>
        </DialogHeader>

        {/* WhatsApp & Reminder Toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-y border-border/70 py-2.5 my-2">
          {onOpenPayment && (
            <Button
              size="xs"
              variant="default"
              onClick={() => {
                onClose();
                onOpenPayment(customer);
              }}
              className="gap-1.5 rounded-full shadow-2xs cursor-pointer"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>{customer.currentBalance > 0 ? (lang === "ne" ? "भुक्तानी दाखिला" : "Record payment") : (lang === "ne" ? "अग्रिम दाखिला" : "Add advance")}</span>
            </Button>
          )}

          {customer.currentBalance < -0.01 && onOpenPayout && (
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                onClose();
                onOpenPayout(customer);
              }}
              className="gap-1.5 rounded-full cursor-pointer"
            >
              <span>{lang === "ne" ? "एडभान्स फिर्ता" : "Refund Advance"}</span>
            </Button>
          )}

          {customer.currentBalance > 0 && customer.phone && (
            <Button size="xs" variant="accent" onClick={openWhatsApp} className="cursor-pointer">
              <MessageCircle className="h-3.5 w-3.5" />
              <span>{lang === "ne" ? "ह्वाट्सएपमा सम्झाउने" : "Send WhatsApp"}</span>
            </Button>
          )}

          {customer.currentBalance > 0 && (
            <Button size="xs" variant="secondary" onClick={copyReminder} className="cursor-pointer">
              <Copy className="h-3.5 w-3.5" />
              <span>{lang === "ne" ? "सन्देश कपी" : "Copy Reminder"}</span>
            </Button>
          )}

          {data && <StatementPrint
            customer={customer}
            entries={data.entries}
            totals={data.totals}
            trigger={(onPrint) => (
              <Button size="xs" variant="outline" onClick={onPrint} className="cursor-pointer">
                <Printer className="h-3.5 w-3.5" />
                <span>{lang === "ne" ? "स्टेटमेन्ट प्रिन्ट" : "Print Statement"}</span>
              </Button>
            )}
          />}
        </div>

        {/* Timeline Content */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-[220px]">
          {error ? (
            <div className="space-y-2 p-3">
              <p role="alert" className="text-sm text-destructive">{error}</p>
              <Button size="sm" variant="outline" onClick={() => setReload((value) => value + 1)}>{lang === "ne" ? "फेरि प्रयास गर्नुहोस्" : "Try again"}</Button>
            </div>
          ) : loading || !data ? (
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
                    <span className="font-mono text-xs text-ink-muted">
                      #{entry.id.slice(-6)}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {formatDateTime(entry.createdAt)}
                  </p>
                  {entry.discountNote && (
                    <p className="text-xs text-emerald-600 font-medium">
                      Note: {entry.discountNote}
                    </p>
                  )}
                </div>

                <div className="text-right space-y-0.5">
                  <Amount value={entry.totalAmount} size="md" color="default" weight="bold" />
                  {entry.paidAmount > 0 && entry.type !== "PAYMENT" && (
                    <div className="flex items-center justify-end gap-1 text-xs text-emerald-600 font-medium">
                      <span>Paid:</span>
                      <Amount value={entry.paidAmount} size="xs" color="success" />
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
