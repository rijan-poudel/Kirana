"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CustomerHistoryData, CustomerOption } from "@/lib/types";
import { formatDateTime, formatNPR } from "@/lib/format";
import { getCustomerHistory } from "@/actions/shop-actions";
import { buildReminderText, buildStatementText, whatsappLink } from "@/lib/statement";
import { StatusPill } from "@/components/status-pill";
import { useLanguage } from "@/components/language";
import { useShopProfile } from "@/components/shop-profile";
import { Amount } from "@/components/ui/amount";
import StatementPrint from "./statement-print";

export function KhataHistoryDialog({
  customer,
  onClose,
  onOpenPayment,
  onOpenPayout,
  embedded = false,
}: {
  customer: CustomerOption | null;
  embedded?: boolean;
  onClose: () => void;
  onOpenPayment?: (c: CustomerOption) => void;
  onOpenPayout?: (c: CustomerOption) => void;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const shop = useShopProfile();
  const { lang, t } = useLanguage();
  const [data, setData] = useState<CustomerHistoryData | null>(null);
  const [dataCustomerId, setDataCustomerId] = useState<string | null>(null);
  const currentData = dataCustomerId === customer?.id ? data : null;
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
        if (res.ok) { setData(res.data); setDataCustomerId(customer.id); }
        else setError(res.error);
      })
      .catch(() => {
        if (active) setError(lang === "ne" ? "खाता विवरण खोल्न सकिएन।" : "Couldn’t load the statement.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [customer, lang, reload]);

  useEffect(() => {
    if (!embedded || !customer) return;
    // Remember the event's original popup before its own Escape handler
    // unmounts it; inspect defaultPrevented only after child handlers run.
    const nested = new WeakSet<KeyboardEvent>();
    const capture = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target instanceof Element ? event.target : null;
      const dialog = target?.closest('[role="dialog"], [role="alertdialog"]');
      if ((dialog && dialog !== panelRef.current) || target?.closest('[role="menu"]') || document.querySelector('[aria-modal="true"]')) nested.add(event);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !nested.has(event)) onClose();
    };
    window.addEventListener("keydown", capture, true);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", capture, true); window.removeEventListener("keydown", key); };
  }, [embedded, customer, onClose]);

  useLayoutEffect(() => {
    if (embedded) panelRef.current?.focus({ preventScroll: true });
  }, [embedded, customer?.id]);

  if (!customer) return null;

  async function copyReminder() {
    try {
      await navigator.clipboard.writeText(buildReminderText(customer!, lang, shop));
      toast.success(t("Reminder message copied!", "सन्देश कपी भयो।"));
    } catch {
      toast.error(t("Could not copy the reminder. Try again.", "सन्देश कपी गर्न सकिएन। फेरि प्रयास गर्नुहोस्।"));
    }
  }

  async function copyStatement() {
    if (!currentData || loading || error) return;
    try {
      await navigator.clipboard.writeText(buildStatementText(customer!, currentData.entries, currentData.totals, shop));
      toast.success(t("Statement summary copied.", "खाताको सारांश कपी भयो।"));
    } catch {
      toast.error(t("Could not copy the statement. Try again.", "खाता विवरण कपी गर्न सकिएन। फेरि प्रयास गर्नुहोस्।"));
    }
  }

  function openWhatsApp() {
    if (!customer) return;
    const txt = buildReminderText(customer, lang, shop);
    const link = whatsappLink(customer.phone, txt);
    if (link) {
      window.open(link, "_blank", "noopener,noreferrer");
    } else {
      toast.error(t("Invalid phone number", "अमान्य फोन नम्बर"));
    }
  }

  const Heading = embedded ? "h2" : DialogTitle;
  const Description = embedded ? "p" : DialogDescription;
  const content = <>
        <DialogHeader className={embedded ? "border-b border-border p-4 pr-14" : "bulk-entry-header"}>
          <Heading className="flex min-w-0 items-center gap-2 text-base font-semibold text-ink">
            <History className="size-5 shrink-0 text-brand-ink" />
            <span className="min-w-0 break-words">{customer.name}</span>
          </Heading>
          <Description className="break-words text-xs text-ink-muted">{[customer.phone, customer.address].filter(Boolean).join(" · ")}</Description>
          <div className="mt-2 flex flex-wrap items-baseline gap-2"><span className="text-xs text-ink-muted">{customer.currentBalance > 0 ? t("Owes", "तिर्न बाँकी") : customer.currentBalance < 0 ? t("Advance", "अग्रिम") : t("Settled", "चुक्ता")}</span><Amount value={Math.abs(customer.currentBalance)} size="lg" color="default" weight="bold" /></div>
        </DialogHeader>

        {/* WhatsApp & Reminder Toolbar */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          {onOpenPayment && !(customer.currentBalance < -0.01 && onOpenPayout) && (
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                if (!embedded) onClose();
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
              size="sm"
              variant="default"
              onClick={() => {
                if (!embedded) onClose();
                onOpenPayout(customer);
              }}
              className="gap-1.5 rounded-full cursor-pointer"
            >
              <span>{lang === "ne" ? "एडभान्स फिर्ता" : "Refund Advance"}</span>
            </Button>
          )}

          <details className="min-w-0 flex-1 open:basis-full open:flex-none">
            <summary className="w-fit cursor-pointer rounded-full px-3 py-2 text-xs font-semibold text-ink hover:bg-brand-soft">{t("Statement tools", "खाताका उपकरण")}</summary>
            <div className="mt-2 flex flex-wrap gap-2">
          {customer.currentBalance < -0.01 && onOpenPayment && <Button size="sm" variant="outline" onClick={() => { if (!embedded) onClose(); onOpenPayment(customer); }}>{t("Add advance", "अग्रिम दाखिला")}</Button>}
          {customer.currentBalance > 0 && customer.phone && (
            <Button size="sm" variant="outline" onClick={openWhatsApp} className="cursor-pointer">
              <MessageCircle className="h-3.5 w-3.5" />
              <span>{lang === "ne" ? "ह्वाट्सएपमा सम्झाउने" : "Send WhatsApp"}</span>
            </Button>
          )}

          {customer.currentBalance > 0 && (
            <Button size="sm" variant="secondary" onClick={copyReminder} className="cursor-pointer">
              <Copy className="h-3.5 w-3.5" />
              <span>{lang === "ne" ? "सन्देश कपी" : "Copy Reminder"}</span>
            </Button>
          )}

          <Button size="sm" variant="outline" onClick={copyStatement} disabled={!currentData || loading || Boolean(error)}>
            <Copy className="size-3.5" />{t("Copy statement summary", "खाताको सारांश कपी")}
          </Button>
          {currentData ? <StatementPrint
            customer={customer}
            entries={currentData.entries}
            totals={currentData.totals}
            trigger={(onPrint) => (
              <Button size="sm" variant="outline" disabled={loading || Boolean(error)} onClick={onPrint} className="cursor-pointer">
                <Printer className="h-3.5 w-3.5" />
                <span>{lang === "ne" ? "स्टेटमेन्ट प्रिन्ट" : "Print Statement"}</span>
              </Button>
            )}
          /> : <Button size="sm" variant="outline" disabled><Printer className="size-3.5" />{t("Print Statement", "स्टेटमेन्ट प्रिन्ट")}</Button>}
            </div>
          </details>
        </div>

        {/* Timeline Content */}
        <p role="status" className={loading || error || !currentData ? "shrink-0 px-4 pt-3 text-xs text-ink-muted" : "sr-only"}>{loading || (!error && !currentData) ? t("Loading statement…", "खाता विवरण लोड हुँदैछ…") : error ? t("Statement unavailable", "खाता विवरण उपलब्ध छैन") : t(`Latest ${currentData!.entries.length} entries · Totals cover the full account`, `पछिल्ला ${currentData!.entries.length} कारोबार · जम्मा हिसाब पूरा खाताको हो`)}</p>
        <div className="product-entry-body">
        <div role="region" aria-label={t("Customer statement history", "ग्राहकको कारोबार इतिहास")} aria-busy={loading} className="product-entry-fields min-w-0 space-y-2.5">
          {error ? (
            <div className="space-y-2 p-3">
              <p role="alert" className="text-sm text-destructive">{error}</p>
              <Button size="sm" variant="outline" onClick={() => setReload((value) => value + 1)}>{lang === "ne" ? "फेरि प्रयास गर्नुहोस्" : "Try again"}</Button>
            </div>
          ) : loading || !currentData ? (
            <div className="flex h-36 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
            </div>
          ) : currentData && currentData.entries.length > 0 ? (
            currentData.entries.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle py-3 text-xs last:border-0"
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
                    <p className="break-words text-xs text-ink-muted font-medium">
                      Note: {entry.discountNote}
                    </p>
                  )}
                </div>

                <div className="text-right space-y-0.5">
                  <Amount value={entry.totalAmount} size="md" color="default" weight="bold" />
                  {entry.paidAmount > 0 && entry.type !== "PAYMENT" && (
                    <div className="flex items-center justify-end gap-1 text-xs text-ink-muted font-medium">
                      <span>Paid:</span>
                      <Amount value={entry.paidAmount} size="xs" color="default" />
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
        <aside className="product-entry-summary" aria-label={t("Account totals", "खाताको जम्मा हिसाब")}>
          <details className="rounded-control border border-border bg-surface-muted/40 p-3 text-sm">
            <summary className="cursor-pointer text-xs font-semibold text-ink">{t("Account totals", "खाताको जम्मा हिसाब")}</summary>
            <div className="mt-3 space-y-3">

            {customer.creditLimit != null && customer.creditLimit > 0 && <p className={customer.currentBalance >= customer.creditLimit ? "text-xs font-semibold text-status-danger-text" : "text-xs text-ink-muted"}>{t("Credit limit", "उधारो सीमा")}: {formatNPR(customer.creditLimit)}</p>}

            {[[t("Billed", "बिल रकम"), currentData?.totals.billed], [t("Money received", "प्राप्त रकम"), currentData?.totals.paid], [t("Refunded", "फिर्ता रकम"), currentData?.totals.refunded]].map(([label, value]) => <div key={String(label)} className="flex flex-wrap justify-between gap-1"><span className="text-ink-muted">{label}</span><strong>{typeof value === "number" && !loading && !error ? formatNPR(value) : "—"}</strong></div>)}
            </div>
          </details>
        </aside>
        </div>
      </>;
  if (embedded) return <section ref={panelRef} tabIndex={-1} role="dialog" aria-modal="false" aria-label={customer.name} className="khata-statement khata-preview fixed right-4 top-[calc(var(--app-header-bottom)+1rem)] z-40 flex h-[min(44rem,calc(100dvh-var(--app-header-bottom)-2rem))] w-[26rem] max-w-[calc(50vw-2rem)] min-w-0 flex-col overflow-hidden rounded-panel border border-border bg-surface shadow-float outline-none motion-safe:animate-in motion-safe:fade-in-0 duration-150">
    <Button type="button" variant="ghost" size="icon" aria-label={t("Close statement", "खाता विवरण बन्द गर्नुहोस्")} onClick={onClose} className="absolute right-3 top-3"><X /></Button>
    {content}
  </section>;
  return <Dialog open={Boolean(customer)} onOpenChange={(open) => !open && onClose()}>
    <DialogContent glance="workspace" className="khata-statement">{content}</DialogContent>
  </Dialog>;
}
