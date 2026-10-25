"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookUser,
  Copy,
  Download,
  History,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Star,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import type { CustomerOption } from "@/lib/types";
import { formatNPR } from "@/lib/format";
import { buildReminderText, whatsappLink } from "@/lib/statement";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { StatusPill } from "@/components/status-pill";
import { Amount } from "@/components/ui/amount";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { DataTable } from "@/components/data-table";
import { useLanguage } from "@/components/language";
import { deleteCustomer, setCustomerFavorite } from "@/actions/shop-actions";
import { useBooksAction } from "@/components/use-books-action";
import { KhataCustomerDialog } from "./khata-customer-dialog";
import { KhataPaymentDialog } from "./khata-payment-dialog";
import { KhataHistoryDialog } from "./khata-history-dialog";
import { cn } from "@/lib/utils";

export default function KhataClient({ customers }: { customers: CustomerOption[] }) {
  const router = useRouter();
  const books = useBooksAction();
  const { lang, t } = useLanguage();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "dues" | "advance" | "regulars">("all");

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
        title={lang === "ne" ? "उधारो खाता" : "Udharo Khata (Credit Ledger)"}
        subtitle={
          lang === "ne"
            ? "ग्राहकहरूको बाँकी हिसाब, भुक्तानी दाखिला तथा ह्वाट्सएप सम्झौता सन्देश।"
            : "Customer credit ledgers, live balance tracking, payments & WhatsApp statements."
        }
        icon={<BookUser className="h-6 w-6" />}
        actions={
          <div className="flex items-center gap-2">
            <a
              href="/api/export?kind=khata"
              download="milan-kirana-khata-ledger.csv"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-ink shadow-2xs hover:bg-surface-muted transition-colors cursor-pointer"
              title={lang === "ne" ? "सबै ग्राहकहरूको उधारो खाता CSV डाउनलोड" : "Download Khata Ledger CSV"}
            >
              <Download className="h-4 w-4 text-ink-muted" />
              <span>{lang === "ne" ? "खाता CSV" : "Export CSV"}</span>
            </a>
            <Button onClick={() => setCustomerFormTarget({ mode: "new" })}>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-foreground font-bold">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <span>{lang === "ne" ? "नयाँ ग्राहक दर्ता" : "Add Customer"}</span>
            </Button>
          </div>
        }
      />

      {/* ── STAT CARDS ── */}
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
          subtitle={lang === "ne" ? "सक्रिय स्थानीय खाता" : "Active accounts in Gaindakot"}
          icon={Users}
          variant="default"
        />
      </div>

      {/* ── SEARCH & FILTER CONTROLS ── */}
      <div className="flex flex-col gap-3 rounded-[24px] border border-border bg-surface p-3 sm:p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                lang === "ne"
                  ? "ग्राहकको नाम, फोन वा ठेगाना खोज्नुहोस्..."
                  : "Search customer by name, phone or address..."
              }
              className="h-10 w-full rounded-full border border-border bg-surface-muted/50 pl-10 pr-9 text-xs font-semibold text-ink placeholder:text-ink-muted/60 transition-all outline-none focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            <Chip pressed={filter === "all"} onClick={() => setFilter("all")} size="sm">
              {lang === "ne" ? "सबै" : "All"} ({customers.length})
            </Chip>
            <Chip
              tone="danger"
              pressed={filter === "dues"}
              onClick={() => setFilter("dues")}
              size="sm"
            >
              {lang === "ne" ? "उधारो बाँकी" : "With Dues"} ({customersWithDues})
            </Chip>
            <Chip
              pressed={filter === "advance"}
              onClick={() => setFilter("advance")}
              size="sm"
            >
              {lang === "ne" ? "एडभान्स रकम" : "Advance Credit"} ({customersWithAdvance})
            </Chip>
            <Chip
              pressed={filter === "regulars"}
              onClick={() => setFilter("regulars")}
              size="sm"
            >
              ★ {lang === "ne" ? "नियमित" : "Regulars"} ({regularsCount})
            </Chip>
          </div>
        </div>
      </div>

      {/* ── CUSTOMERS DATA TABLE ── */}
      <DataTable
        data={filteredCustomers}
        keyExtractor={(c) => c.id}
        caption="Udharo Khata Customer Ledger"
        columns={[
          {
            header: lang === "ne" ? "ग्राहकको विवरण" : "Customer",
            cell: (c) => (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(c)}
                  className="rounded-full p-1 text-ink-muted hover:text-amber-500 transition-colors cursor-pointer"
                  title={c.isFavorite ? "Unpin regular" : "Pin regular"}
                >
                  <Star
                    className={cn(
                      "h-4 w-4",
                      c.isFavorite ? "fill-amber-400 text-amber-500" : "text-ink-muted"
                    )}
                  />
                </button>
                <div>
                  <div className="flex items-center gap-1.5">
                    <p className="font-heading text-sm font-bold text-ink">
                      {c.name}
                    </p>
                    {c.isFavorite && (
                      <span className="rounded-full bg-accent/20 px-2 py-0.5 text-xs font-semibold text-accent-foreground">
                        Regular
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {c.phone ? `${c.phone} • ` : ""}
                    {c.address}
                  </p>
                </div>
              </div>
            ),
          },
          {
            header: lang === "ne" ? "बाँकी हिसाब" : "Balance Due",
            cell: (c) => (
              <div>
                <div className="flex items-center gap-2">
                  <Amount
                    value={c.currentBalance}
                    size="md"
                    color={c.currentBalance > 0 ? "danger" : c.currentBalance < 0 ? "success" : "muted"}
                    weight="bold"
                  />
                  {c.currentBalance > 0 ? (
                    <StatusPill status="UDHARO" withDot={false}>
                      {lang === "ne" ? "उधारो" : "Dues"}
                    </StatusPill>
                  ) : c.currentBalance < 0 ? (
                    <StatusPill status="PAID" withDot={false}>
                      {lang === "ne" ? "एडभान्स" : "Credit"}
                    </StatusPill>
                  ) : (
                    <span className="text-xs font-semibold text-ink-muted">
                      {lang === "ne" ? "क्लियर" : "Clear"}
                    </span>
                  )}
                </div>
                {c.creditLimit && c.creditLimit > 0 && (
                  <div className="mt-1 flex items-center gap-1.5 text-xs">
                    <span className="text-ink-muted">
                      {lang === "ne" ? "सीमा:" : "Limit:"} <Amount value={c.creditLimit} size="xs" color="muted" />
                    </span>
                    {c.currentBalance >= c.creditLimit ? (
                      <span className="rounded-full bg-danger/15 px-2 py-0.5 text-xs font-bold text-danger">
                        {lang === "ne" ? "सीमा नाघ्यो" : "Limit Exceeded"}
                      </span>
                    ) : c.currentBalance >= c.creditLimit * 0.8 ? (
                      <span className="rounded-full bg-warning/20 px-2 py-0.5 text-xs font-bold text-warning-foreground">
                        {lang === "ne" ? "८०% पुग्यो" : "80% Reached"}
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            ),
          },
          {
            header: lang === "ne" ? "कार्यहरू" : "Quick Actions",
            cell: (c) => (
              <div className="flex items-center gap-1.5">
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => setPaymentTarget(c)}
                  className="rounded-full"
                >
                  <span>{lang === "ne" ? "दाखिला" : "Payment"}</span>
                </Button>
                {c.currentBalance < 0 && (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => setPayoutTarget(c)}
                    className="rounded-full"
                  >
                    <span>{lang === "ne" ? "फिर्ता" : "Refund"}</span>
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => setHistoryTarget(c)}
                  className="rounded-full"
                  title="View History"
                >
                  <History className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{lang === "ne" ? "इतिहास" : "History"}</span>
                </Button>
              </div>
            ),
          },
          {
            header: "",
            headerClassName: "text-right",
            className: "text-right",
            cell: (c) => (
              <RowActionsMenu
                actions={[
                  ...(c.currentBalance > 0 && c.phone
                    ? [
                        {
                          label: lang === "ne" ? "WhatsApp ताकेता सन्देश" : "WhatsApp Balance Reminder",
                          icon: MessageCircle,
                          onClick: () => {
                            const text = buildReminderText(c, lang);
                            const link = whatsappLink(c.phone, text);
                            if (link) {
                              window.open(link, "_blank");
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
                              await navigator.clipboard.writeText(buildReminderText(c, lang));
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
                    label: lang === "ne" ? "खाता इतिहास हेर्नुहोस्" : "View Statement",
                    onClick: () => setHistoryTarget(c),
                  },
                  {
                    label: lang === "ne" ? "खाता हटाउनुहोस्" : "Delete Customer",
                    variant: "destructive",
                    onClick: () => handleDeleteCustomer(c),
                  },
                ]}
              />
            ),
          },
        ]}
      />

      {/* ── DIALOGS ── */}
      <KhataCustomerDialog
        target={customerFormTarget}
        onClose={() => setCustomerFormTarget(null)}
        onSaved={() => router.refresh()}
      />

      <KhataPaymentDialog
        customer={paymentTarget}
        type="payment"
        onClose={() => setPaymentTarget(null)}
        onSaved={() => router.refresh()}
      />

      <KhataPaymentDialog
        customer={payoutTarget}
        type="payout"
        onClose={() => setPayoutTarget(null)}
        onSaved={() => router.refresh()}
      />

      <KhataHistoryDialog
        customer={historyTarget}
        onClose={() => setHistoryTarget(null)}
        onOpenPayment={(c) => setPaymentTarget(c)}
        onOpenPayout={(c) => setPayoutTarget(c)}
      />
    </div>
  );
}
