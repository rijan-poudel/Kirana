"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  BookUser,
  Copy,
  Download,
  MessageCircle,
  Plus,
  Search,
  Star,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import type { CustomerOption } from "@/lib/types";
import { formatNPR } from "@/lib/format";
import { buildReminderText, whatsappLink } from "@/lib/statement";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { SummaryDisclosure } from "@/components/summary-disclosure";
import { Amount } from "@/components/ui/amount";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { useLanguage } from "@/components/language";
import { useShopProfile } from "@/components/shop-profile";
import { deleteCustomer, setCustomerFavorite } from "@/actions/shop-actions";
import { useBooksAction } from "@/components/use-books-action";
import { cn } from "@/lib/utils";

const BulkEntryDialog = dynamic(() => import("@/components/bulk-entry-dialog").then((module) => module.BulkEntryDialog));
const KhataCustomerDialog = dynamic(() => import("./khata-customer-dialog").then((module) => module.KhataCustomerDialog));
const KhataPaymentDialog = dynamic(() => import("./khata-payment-dialog").then((module) => module.KhataPaymentDialog));
const KhataHistoryDialog = dynamic(() => import("./khata-history-dialog").then((module) => module.KhataHistoryDialog));

const PAGE_SIZE = 60;

export default function KhataClient({ customers }: { customers: CustomerOption[] }) {
  const router = useRouter();
  const books = useBooksAction();
  const shop = useShopProfile();
  const { lang, t } = useLanguage();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "dues" | "advance" | "regulars">("all");

  const [displayLimit, setDisplayLimit] = useState(PAGE_SIZE);
  const [bulkOpen, setBulkOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setDisplayLimit(PAGE_SIZE); }, [query, filter]);

  // Dialog states
  const [customerFormTarget, setCustomerFormTarget] = useState<
    { mode: "new" } | { mode: "edit"; customer: CustomerOption } | null
  >(null);
  const [paymentTarget, setPaymentTarget] = useState<CustomerOption | null>(null);
  const [payoutTarget, setPayoutTarget] = useState<CustomerOption | null>(null);
  const [historyTarget, setHistoryTarget] = useState<CustomerOption | null>(null);

  // Statistics
  const totalOutstanding = useMemo(
    () => customers.reduce((sum, c) => sum + Math.max(c.currentBalance, 0), 0),
    [customers]
  );
  const customersWithDues = useMemo(
    () => customers.filter((c) => c.currentBalance > 0).length,
    [customers]
  );
  const totalAdvance = useMemo(
    () => customers.reduce((sum, c) => sum + Math.max(-c.currentBalance, 0), 0),
    [customers]
  );
  const customersWithAdvance = useMemo(
    () => customers.filter((c) => c.currentBalance < -0.01).length,
    [customers]
  );
  const regularsCount = useMemo(
    () => customers.filter((c) => c.isFavorite).length,
    [customers]
  );

  // Filtered customers
  const filteredCustomers = useMemo(() => {
    const term = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter === "dues" && c.currentBalance <= 0) return false;
      if (filter === "advance" && c.currentBalance >= -0.01) return false;
      if (filter === "regulars" && !c.isFavorite) return false;
      if (!term) return true;
      return (
        c.name.toLowerCase().includes(term) ||
        (c.phone ?? "").toLowerCase().includes(term) ||
        c.address.toLowerCase().includes(term)
      );
    });
  }, [customers, filter, query]);

  const visibleCustomers = useMemo(() => filteredCustomers.slice(0, displayLimit), [filteredCustomers, displayLimit]);
  function clearFilters() {
    setQuery("");
    setFilter("all");
    searchRef.current?.focus({ preventScroll: true });
  }

  async function handleToggleFavorite(customer: CustomerOption) {
    const res = await setCustomerFavorite(customer.id, !customer.isFavorite);
    if (res.ok) {
      toast.success(
        !customer.isFavorite
          ? lang === "ne" ? `${customer.name} नियमित ग्राहकमा थपियो` : `Starred ${customer.name}`
          : lang === "ne" ? `${customer.name} नियमितबाट हटाइयो` : `Unstarred ${customer.name}`
      );
      router.refresh();
    } else {
      toast.error(res.error);
    }
  }

  async function handleDeleteCustomer(customer: CustomerOption) {
    if (!confirm(lang === "ne" ? `के तपाईं ${customer.name} को खाता हटाउन चाहनुहुन्छ?` : `Remove ${customer.name} from khata?`)) return;

    const res = await books.run(() => deleteCustomer(customer.id), {
      what: `Removing ${customer.name} from khata`,
      onDone: () => {
        toast.success(lang === "ne" ? `${customer.name} खाताबाट हटाइयो` : `Removed ${customer.name} from khata`);
        router.refresh();
      },
    });

    if (!res.ok && res.code !== "LOCKED") {
      toast.error(res.error);
    }
  }

  return (
    <div className="space-y-6">
      {/* ── PAGE HEADER ── */}
      <PageHeader
        title={lang === "ne" ? "उधारो खाता" : "Customer Khata"}
        subtitle={
          lang === "ne"
            ? "ग्राहकहरूको बाँकी हिसाब, भुक्तानी दाखिला तथा ह्वाट्सएप सम्झौता सन्देश।"
            : "Find a customer to check their balance, record a payment, or share their statement."
        }
        icon={<BookUser className="h-6 w-6" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setCustomerFormTarget({ mode: "new" })}>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-foreground font-bold">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <span>{lang === "ne" ? "नयाँ ग्राहक दर्ता" : "Add Customer"}</span>
            </Button>
            <Button variant="outline" aria-label={t("Bulk add customers", "धेरै ग्राहक थप्नुहोस्")} onClick={() => setBulkOpen(true)}>{t("Bulk add", "धेरै थप्नुहोस्")}</Button>
            {bulkOpen && <BulkEntryDialog kind="customers" controlled={{ open: bulkOpen, setOpen: setBulkOpen }} />}
          </div>
        }
      />

      <SummaryDisclosure label={lang === "ne" ? "खाता सारांश र निर्यात" : "Account summary & export"}>
        <a
          href="/api/export?kind=khata"
          download="milan-kirana-khata-ledger.csv"
          className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink shadow-2xs hover:bg-surface-muted transition-colors cursor-pointer"
          title={lang === "ne" ? "सबै ग्राहकहरूको उधारो खाता CSV डाउनलोड" : "Download Khata Ledger CSV"}
        >
          <Download className="h-4 w-4 text-ink-muted" />
          <span>{lang === "ne" ? "खाता CSV" : "Export CSV"}</span>
        </a>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label={lang === "ne" ? "कुल बाँकी उधारो" : "Total Outstanding"}
            value={<Amount value={totalOutstanding} size="xl" color="danger" weight="bold" />}
            subtitle={`${customersWithDues} ${lang === "ne" ? "जनाको बाँकी" : "customers with dues"}`}
            icon={BookUser}
            variant="danger"
          />
          <StatCard
            label={lang === "ne" ? "जम्मा एडभान्स रकम" : "Advance Held On Account"}
            value={<Amount value={totalAdvance} size="xl" color="success" weight="bold" />}
            subtitle={`${customersWithAdvance} ${lang === "ne" ? "जनाको क्रेडिट" : "customers holding credit"}`}
            icon={Wallet}
            variant="success"
          />
          <StatCard
            label={lang === "ne" ? "नियमित ग्राहकहरू" : "Regular Customers"}
            value={`${regularsCount} ${lang === "ne" ? "जना" : "Regulars"}`}
            subtitle={lang === "ne" ? "काउन्टरमा पहिलो प्राथमिकता" : "Pinned at counter for fast billing"}
            icon={Star}
            variant="brand"
          />
          <StatCard
            label={lang === "ne" ? "कुल ग्राहक दर्ता" : "Registered Customers"}
            value={`${customers.length} ${lang === "ne" ? "जना" : "Customers"}`}
            subtitle={lang === "ne" ? "सक्रिय स्थानीय खाता" : "Active customer accounts"}
            icon={Users}
            variant="default"
          />
        </div>
      </SummaryDisclosure>

      {/* ── SEARCH & FILTER CONTROLS ── */}
      <div className="flex flex-col gap-3 rounded-[24px] border border-border bg-surface p-3 sm:p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              autoComplete="off"
              spellCheck={false}
              aria-label={lang === "ne" ? "ग्राहक खोज्नुहोस्" : "Search customers"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                lang === "ne"
                  ? "ग्राहकको नाम, फोन वा ठेगाना खोज्नुहोस्..."
                  : "Search customer by name, phone or address..."
              }
              className="h-10 w-full rounded-full border border-border bg-surface-muted/50 pl-10 pr-9 text-xs font-semibold text-ink placeholder:text-ink-muted transition-all outline-none focus:border-ring focus:bg-surface focus:ring-3 focus:ring-ring/20"
            />
            {query && (
              <button
                type="button"
                aria-label={t("Clear search", "खोजी खाली गर्नुहोस्")}
                onClick={() => { setQuery(""); searchRef.current?.focus(); }}
                className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin">
            <Chip pressed={filter === "all"} onClick={() => setFilter("all")}>
              {lang === "ne" ? "सबै" : "All"} ({customers.length})
            </Chip>
            <Chip
              tone="danger"
              pressed={filter === "dues"}
              onClick={() => setFilter("dues")}
            >
              {lang === "ne" ? "उधारो बाँकी" : "With Dues"} ({customersWithDues})
            </Chip>
            <Chip
              pressed={filter === "advance"}
              onClick={() => setFilter("advance")}
            >
              {lang === "ne" ? "एडभान्स रकम" : "Advance Credit"} ({customersWithAdvance})
            </Chip>
            <Chip
              pressed={filter === "regulars"}
              onClick={() => setFilter("regulars")}
            >
              ★ {lang === "ne" ? "नियमित" : "Regulars"} ({regularsCount})
            </Chip>
          </div>
        </div>
      </div>

      {customers.length > 0 && <p role="status" className="text-sm text-ink-muted">
        {t(`Showing ${visibleCustomers.length} of ${filteredCustomers.length} customers`, `${filteredCustomers.length} मध्ये ${visibleCustomers.length} ग्राहक`)}
      </p>}

      {filteredCustomers.length === 0 ? (
        <EmptyState
          icon={<BookUser size={26} />}
          title={customers.length ? t("No matching customers", "मिल्ने ग्राहक छैन") : t("No customers yet", "अहिलेसम्म ग्राहक छैन")}
          description={customers.length
            ? t("Try a different search or clear the filters.", "अर्को शब्द खोज्नुहोस् वा फिल्टर हटाउनुहोस्।")
            : t("Add a customer to track what they owe or the advance they’ve paid.", "बाँकी उधारो वा अग्रिम रकमको हिसाब राख्न ग्राहक थप्नुहोस्।")}
        >
          {customers.length > 0 && (
            <Button variant="outline" onClick={clearFilters}>
              {t("Clear filters", "फिल्टर हटाउनुहोस्")}
            </Button>
          )}
        </EmptyState>
      ) : (
        <ul aria-label={t("Customer accounts", "ग्राहक खाताहरू")} className="space-y-2">
          {visibleCustomers.map((c) => (
            <li key={c.id} className="grid min-w-0 items-center gap-3 rounded-xl border border-border bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:p-4">
              <div className="min-w-0">
                <h2 className="flex min-w-0 items-center gap-1.5 font-semibold text-ink [overflow-wrap:anywhere]">
                  {c.name}
                  {c.isFavorite && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-500" aria-label={t("Regular customer", "नियमित ग्राहक")} />}
                </h2>
                {(c.phone || c.address) && (
                  <p className="mt-0.5 text-xs text-ink-muted [overflow-wrap:anywhere]">{[c.phone, c.address].filter(Boolean).join(" · ")}</p>
                )}
              </div>
              <div className="min-w-0 sm:text-right">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:justify-end">
                  <span className="text-xs font-medium text-ink-muted">
                    {c.currentBalance > 0 ? t("Owes", "तिर्न बाँकी") : c.currentBalance < 0 ? t("Advance", "अग्रिम") : t("Settled", "चुक्ता")}
                  </span>
                  <Amount value={Math.abs(c.currentBalance)} size="md" color={c.currentBalance > 0 ? "danger" : c.currentBalance < 0 ? "success" : "muted"} weight="bold" />
                </div>
                {c.creditLimit != null && c.creditLimit > 0 && (
                  <p className={cn("mt-1 text-xs", c.currentBalance >= c.creditLimit ? "font-semibold text-status-danger-text" : "text-ink-muted")}>
                    {c.currentBalance >= c.creditLimit ? t("Credit limit reached", "उधारो सीमा पुग्यो") : t("Credit limit", "उधारो सीमा")} · {formatNPR(c.creditLimit)}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2 sm:justify-end sm:border-0 sm:pt-0">
                <Button size="sm" variant="outline" onClick={() => c.currentBalance < 0 ? setPayoutTarget(c) : setPaymentTarget(c)}>
                  {c.currentBalance > 0 ? t("Record payment", "भुक्तानी दाखिला") : c.currentBalance < 0 ? t("Refund advance", "अग्रिम फिर्ता") : t("Add advance", "अग्रिम दाखिला")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setHistoryTarget(c)}>
                  {t("Statement", "खाता विवरण")}
                </Button>
                <RowActionsMenu
                  label={t(`More actions for ${c.name}`, `${c.name} का थप काम`)}
                  actions={[
                    {
                      label: c.isFavorite ? t("Remove from regulars", "नियमितबाट हटाउनुहोस्") : t("Mark as regular", "नियमितमा राख्नुहोस्"),
                      icon: Star,
                      onClick: () => handleToggleFavorite(c),
                    },
                    ...(c.currentBalance < 0 ? [{
                      label: t("Add advance", "अग्रिम दाखिला"),
                      onClick: () => setPaymentTarget(c),
                    }] : []),
                    ...(c.currentBalance > 0 && c.phone
                      ? [
                          {
                            label: lang === "ne" ? "WhatsApp ताकेता सन्देश" : "WhatsApp Balance Reminder",
                            icon: MessageCircle,
                            onClick: () => {
                              const text = buildReminderText(c, lang, shop);
                              const link = whatsappLink(c.phone, text);
                              if (link) {
                                window.open(link, "_blank", "noopener,noreferrer");
                              } else {
                                toast.error(lang === "ne" ? "अमान्य फोन नम्बर" : "Invalid phone number");
                              }
                            },
                          },
                        ]
                      : []),
                    ...(c.currentBalance > 0
                      ? [
                          {
                            label: lang === "ne" ? "ताकेता सन्देश कपी गर्नुहोस्" : "Copy Reminder Text",
                            icon: Copy,
                            onClick: async () => {
                              try {
                                await navigator.clipboard.writeText(buildReminderText(c, lang, shop));
                                toast.success(lang === "ne" ? "सन्देश कपी भयो" : "Reminder copied to clipboard");
                              } catch {
                                toast.error(lang === "ne" ? "कपी गर्न सकिएन" : "Failed to copy");
                              }
                            },
                          },
                        ]
                      : []),
                    {
                      label: lang === "ne" ? "विवरण सम्पादन" : "Edit Customer",
                      onClick: () => setCustomerFormTarget({ mode: "edit", customer: c }),
                    },
                    {
                      label: lang === "ne" ? "खाता हटाउनुहोस्" : "Delete Customer",
                      variant: "destructive",
                      onClick: () => handleDeleteCustomer(c),
                    },
                  ]}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {visibleCustomers.length < filteredCustomers.length && <div className="flex justify-center">
        <Button variant="outline" onClick={() => setDisplayLimit((limit) => limit + PAGE_SIZE)}>
          {t(`Show more customers (${filteredCustomers.length - visibleCustomers.length} remaining)`, `थप ग्राहक देखाउनुहोस् (${filteredCustomers.length - visibleCustomers.length} बाँकी)`)}
        </Button>
      </div>}

      {books.prompt}

      {/* ── DIALOGS ── */}
      {customerFormTarget && <KhataCustomerDialog
        run={books.run}
        target={customerFormTarget}
        onClose={() => setCustomerFormTarget(null)}
        onSaved={() => router.refresh()}
      />}

      {paymentTarget && <KhataPaymentDialog
        run={books.run}
        customer={paymentTarget}
        type="payment"
        onClose={() => setPaymentTarget(null)}
        onSaved={() => router.refresh()}
      />}

      {payoutTarget && <KhataPaymentDialog
        run={books.run}
        customer={payoutTarget}
        type="payout"
        onClose={() => setPayoutTarget(null)}
        onSaved={() => router.refresh()}
      />}

      {historyTarget && <KhataHistoryDialog
        customer={historyTarget}
        onClose={() => setHistoryTarget(null)}
        onOpenPayment={(c) => setPaymentTarget(c)}
        onOpenPayout={(c) => setPayoutTarget(c)}
      />}
    </div>
  );
}
