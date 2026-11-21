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
  Star,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { CustomerOption } from "@/lib/types";
import { formatNPR } from "@/lib/format";
import { buildReminderText, whatsappLink } from "@/lib/statement";
import { ListSearch } from "@/components/list-search";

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
  const [widePreview, setWidePreview] = useState(false);
  const accountOpener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const update = () => setWidePreview(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  function closeHistory() {
    setHistoryTarget(null);
    accountOpener.current?.focus({ preventScroll: true });
  }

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

  const customerSearch = useMemo(() => new Map(customers.map((customer) => [customer.id, [customer.name, customer.phone, customer.address].join("\n").toLowerCase()])), [customers]);

  // Filtered customers
  const filteredCustomers = useMemo(() => {
    const term = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter === "dues" && c.currentBalance <= 0) return false;
      if (filter === "advance" && c.currentBalance >= -0.01) return false;
      if (filter === "regulars" && !c.isFavorite) return false;
      if (!term) return true;
      return customerSearch.get(c.id)?.includes(term);
    });
  }, [customers, filter, query, customerSearch]);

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
        setHistoryTarget((current) => current?.id === customer.id ? null : current);
        router.refresh();
      },
    });

    if (!res.ok && res.code !== "LOCKED") {
      toast.error(res.error);
    }
  }

  return (
    <div className="space-y-4">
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
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-brand-ink font-bold">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <span>{lang === "ne" ? "नयाँ ग्राहक दर्ता" : "Add Customer"}</span>
            </Button>

          </div>
        }
      />

      <SummaryDisclosure floating label={lang === "ne" ? "खाता सारांश र उपकरण" : "Account summary & tools"}>
        <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" aria-label={t("Bulk add customers", "धेरै ग्राहक थप्नुहोस्")} onClick={() => setBulkOpen(true)}>{t("Bulk add", "धेरै थप्नुहोस्")}</Button>

        <a
          href="/api/export?kind=khata"
          download="milan-kirana-khata-ledger.csv"
          className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink shadow-2xs hover:bg-brand-soft transition-colors cursor-pointer"
          title={lang === "ne" ? "सबै ग्राहकहरूको उधारो खाता CSV डाउनलोड" : "Download Khata Ledger CSV"}
        >
          <Download className="h-4 w-4 text-ink-muted" />
          <span>{lang === "ne" ? "खाता CSV" : "Export CSV"}</span>
        </a>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label={lang === "ne" ? "कुल बाँकी उधारो" : "Total Outstanding"}
            value={<Amount value={totalOutstanding} size="xl" color="default" weight="bold" />}
            subtitle={`${customersWithDues} ${lang === "ne" ? "जनाको बाँकी" : "customers with dues"}`}
            icon={BookUser}
            variant="danger"
          />
          <StatCard
            label={lang === "ne" ? "जम्मा एडभान्स रकम" : "Advance Held On Account"}
            value={<Amount value={totalAdvance} size="xl" color="default" weight="bold" />}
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

      <section aria-label={t("Customer balance overview", "ग्राहक हिसाब सारांश")} className="flex flex-wrap items-center gap-2">
        <Button type="button" className={filter === "all" ? "border border-brand" : undefined} variant={filter === "all" ? "default" : "outline"} aria-pressed={filter === "all"} onClick={clearFilters}>{t("All customers", "सबै ग्राहक")}</Button>
        <Button type="button" className={filter === "dues" ? "border border-brand" : undefined} variant={filter === "dues" ? "default" : "outline"} aria-pressed={filter === "dues"} onClick={() => { setQuery(""); setFilter("dues"); }}>{t("Customers owe you", "ग्राहकबाट उठ्न बाँकी")}</Button>
        <Button type="button" className={filter === "advance" ? "border border-brand" : undefined} variant={filter === "advance" ? "default" : "outline"} aria-pressed={filter === "advance"} onClick={() => { setQuery(""); setFilter("advance"); }}>{t("Customer advances", "ग्राहकको अग्रिम")}</Button>
      </section>

      {/* ── SEARCH & FILTER CONTROLS ── */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Input */}
          <ListSearch inputRef={searchRef} value={query} onValueChange={setQuery}
            label={t("Search customers", "ग्राहक खोज्नुहोस्")}
            placeholder={t("Search customers", "ग्राहक खोज्नुहोस्")}
            className="flex-1 min-w-0 sm:min-w-60"
          />

          {/* Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin">
            <button
              type="button"
              aria-label={t(`Regulars (${regularsCount})`, `नियमित (${regularsCount})`)}
              title={t("Show regular customers", "नियमित ग्राहक देखाउनुहोस्")}
              aria-pressed={filter === "regulars"}
              onClick={() => setFilter(filter === "regulars" ? "all" : "regulars")}
              className={cn("grid size-11 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring", filter === "regulars" ? "border border-brand bg-brand text-brand-foreground" : "border border-border bg-surface text-ink-muted hover:bg-brand-soft")}
            >
              <Star aria-hidden="true" className={cn("size-4", filter === "regulars" && "fill-brand-ink")} />
            </button>
          </div>
        </div>
      </div>

      {customers.length > 0 && <p role="status" className="sr-only">{t(`Showing ${visibleCustomers.length} of ${filteredCustomers.length} customers`, `${filteredCustomers.length} मध्ये ${visibleCustomers.length} ग्राहक`)}</p>}


      <div className="relative">
      <div className="min-w-0">
      {filteredCustomers.length === 0 ? (
        <EmptyState
          icon={<BookUser size={26} />}
          title={customers.length ? t("No matching customers", "मिल्ने ग्राहक छैन") : t("No customers yet", "अहिलेसम्म ग्राहक छैन")}
          description={customers.length
            ? t("Try a different search or clear the filters.", "अर्को शब्द खोज्नुहोस् वा फिल्टर हटाउनुहोस्।")
            : t("Add a customer to track what they owe or the advance they’ve paid.", "बाँकी उधारो वा अग्रिम रकमको हिसाब राख्न ग्राहक थप्नुहोस्।")}
        >
          {customers.length > 0 && <Button variant="outline" onClick={clearFilters}>{t("Clear filters", "फिल्टर हटाउनुहोस्")}</Button>}
          {customers.length === 0 && <Button onClick={() => setCustomerFormTarget({ mode: "new" })}><Plus aria-hidden="true" />{t("Add your first customer", "पहिलो ग्राहक थप्नुहोस्")}</Button>}
        </EmptyState>
      ) : (
        <ul aria-label={t("Customer accounts", "ग्राहक खाताहरू")} className="overflow-hidden rounded-card border border-border bg-surface divide-y divide-border-subtle">
          {visibleCustomers.map((c) => (
            <li key={c.id} onClick={(event) => { if (!(event.target as Element).closest("button,a,[role=menuitem]")) { accountOpener.current = event.currentTarget.querySelector<HTMLButtonElement>("[data-customer-open]"); setHistoryTarget(c); } }} className={cn("grid min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 p-3 hover:bg-brand-soft sm:p-4", historyTarget?.id === c.id && "bg-brand-soft")}>
              <button type="button" data-customer-open={c.id} aria-label={t(`View account for ${c.name}`, `${c.name} को खाता हेर्नुहोस्`)} aria-expanded={historyTarget?.id === c.id} onClick={(event) => { accountOpener.current = event.currentTarget; setHistoryTarget(c); }} className="group grid min-w-0 gap-1 rounded-control text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink [overflow-wrap:anywhere]">{c.name}{c.isFavorite && <Star className="size-3.5 shrink-0 text-brand-ink" aria-label={t("Regular customer", "नियमित ग्राहक")} />}</span>
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-ink-muted">
                  <span>{c.currentBalance > 0 ? t("Owes", "तिर्न बाँकी") : c.currentBalance < 0 ? t("Advance", "अग्रिम") : t("Settled", "चुक्ता")}</span>
                  <Amount value={Math.abs(c.currentBalance)} size="sm" color="default" weight="bold" className="max-w-full whitespace-normal [overflow-wrap:anywhere]" />
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => c.currentBalance < 0 ? setPayoutTarget(c) : setPaymentTarget(c)}>
                  {c.currentBalance > 0 ? t("Record payment", "भुक्तानी दाखिला") : c.currentBalance < 0 ? t("Refund advance", "अग्रिम फिर्ता") : t("Add advance", "अग्रिम दाखिला")}
                </Button>
                <RowActionsMenu
                  label={t(`More actions for ${c.name}`, `${c.name} का थप काम`)}
                  actions={[
                    { label: t("Statement", "खाता विवरण"), onClick: () => { accountOpener.current = document.querySelector<HTMLButtonElement>(`[data-customer-open="${CSS.escape(c.id)}"]`); setHistoryTarget(c); } },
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

      </div>
      {historyTarget && <KhataHistoryDialog
        customer={customers.find((c) => c.id === historyTarget.id) ?? historyTarget}
        embedded={widePreview}
        onClose={closeHistory}
        onOpenPayment={(c) => setPaymentTarget(c)}
        onOpenPayout={(c) => setPayoutTarget(c)}
      />}
      </div>

      {bulkOpen && <BulkEntryDialog kind="customers" controlled={{ open: bulkOpen, setOpen: setBulkOpen }} />}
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


    </div>
  );
}
