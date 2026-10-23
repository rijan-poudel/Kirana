"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Copy,
  History,
  Loader2,
  MapPin,
  MessageCircle,
  MoreVertical,
  Pencil,
  Phone,
  Search,
  Star,
  Trash2,
  Undo2,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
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
import { Input } from "@/components/ui/input";
import { FormField, parseInputNumber } from "@/components/form-field";
import type { CustomerHistoryData, CustomerHistoryTotals, CustomerOption, HistoryEntry } from "@/lib/types";
import { formatDateTime, formatNPR, formatQuantity, round2 } from "@/lib/format";
import { CountUpNpr } from "@/components/number-flow";
import { cn, errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import {
  createCustomer,
  deleteCustomer,
  getCustomerHistory,
  recordCustomerPayout,
  recordPayment,
  setCustomerFavorite,
  updateCustomer,
} from "@/actions/shop-actions";
import { isMoneyIn, isMoneyMovement, isMoneyOut, isSaleType } from "@/lib/transaction-types";
import { buildReminderText, buildStatementText, whatsappLink } from "@/lib/statement";
import StatementPrint from "./statement-print";
import { PageHeader } from "@/components/page-header";
import { useBooksAction, type BooksAction } from "@/components/use-books-action";

export default function KhataClient({ customers }: { customers: CustomerOption[] }) {
  const books = useBooksAction();
  const router = useRouter();
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "dues" | "advance" | "regulars">("all");
  const [formTarget, setFormTarget] = useState<{ mode: "new" } | { mode: "edit"; customer: CustomerOption } | null>(null);
  const [historyFor, setHistoryFor] = useState<CustomerOption | null>(null);
  const [paymentFor, setPaymentFor] = useState<CustomerOption | null>(null);
  const [payoutFor, setPayoutFor] = useState<CustomerOption | null>(null);
  const [deleteFor, setDeleteFor] = useState<CustomerOption | null>(null);
  const [deleting, setDeleting] = useState(false);

  const term = query.trim().toLowerCase();
  const totalOutstanding = customers.reduce((sum, c) => sum + Math.max(c.currentBalance, 0), 0);
  const withDues = customers.filter((c) => c.currentBalance > 0).length;
  // Money customers are holding on account — the mirror image of udharo, and
  // just as much of the shop's cash, so it gets its own headline figure.
  const totalAdvance = customers.reduce((sum, c) => sum + Math.max(-c.currentBalance, 0), 0);
  const withAdvance = customers.filter((c) => c.currentBalance < -0.01).length;
  const regularsCount = customers.filter((c) => c.isFavorite).length;

  const filtered = customers.filter((c) => {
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

  async function handleDelete() {
    if (!deleteFor || deleting) return;
    setDeleting(true);
    try {
      const response = await books.run(() => deleteCustomer(deleteFor.id), {
        what: `Removing ${deleteFor.name} from the khata`,
        onDone: () => {
          toast.success(`${deleteFor.name} removed from the khata.`);
          setDeleteFor(null);
          router.refresh();
        },
      });
      if (!response.ok && response.code !== "LOCKED") {
        toast.error(response.error);
      }
    } finally {
      setDeleting(false);
    }
  }

  async function toggleFavorite(customer: CustomerOption) {
    const response = await setCustomerFavorite(customer.id, !customer.isFavorite);
    if (response.ok) {
      toast.success(customer.isFavorite ? `${customer.name} removed from regulars.` : `${customer.name} marked as a regular.`);
      router.refresh();
    } else {
      toast.error(response.error);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
      <PageHeader
        title={t("Udharo Khata", "उधारो खाता")}
        subtitle={t(
          `${customers.length} customers • ${withDues} with outstanding credit`,
          `${customers.length} ग्राहक • ${withDues} को उधारो बाँकी`,
        )}
        icon={<BookOpen size={22} />}
        actions={
          <Button onClick={() => setFormTarget({ mode: "new" })}>
            <UserPlus /> Add Customer
          </Button>
        }
      />

      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setFilter((prev) => (prev === "dues" ? "all" : "dues"))}
          className={cn(
            "card flex items-center justify-between p-4 text-left transition-all cursor-pointer shadow-2xs hover:shadow-xs",
            filter === "dues"
              ? "border-red-400 ring-2 ring-red-400/30 bg-red-50/20"
              : "hover:border-slate-300",
          )}
        >
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-600 shadow-xs">
              <Wallet size={22} />
            </span>
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wide">
                {t("Total outstanding udharo", "कुल बाँकी उधारो")}
              </p>
              <div className="flex items-baseline gap-2">
                <CountUpNpr value={totalOutstanding} className="text-2xl font-black text-red-600" />
                <span className="text-xs font-bold text-slate-500">
                  ({withDues} {t("customers", "ग्राहक")})
                </span>
              </div>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter((prev) => (prev === "advance" ? "all" : "advance"))}
          className={cn(
            "card flex items-center justify-between p-4 text-left transition-all cursor-pointer shadow-2xs hover:shadow-xs",
            filter === "advance"
              ? "border-sky-400 ring-2 ring-sky-400/30 bg-sky-50/20"
              : "hover:border-slate-300",
          )}
        >
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600 shadow-xs">
              <Undo2 size={22} />
            </span>
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wide">
                {t("Advance held on account", "अग्रिम जम्मा")}
              </p>
              <div className="flex items-baseline gap-2">
                <CountUpNpr value={totalAdvance} className="text-2xl font-black text-sky-600" />
                <span className="text-xs font-bold text-slate-500">
                  ({withAdvance} {t("customers", "ग्राहक")})
                </span>
              </div>
            </div>
          </div>
        </button>
      </div>

      <div className="relative mt-4">
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="text"
          placeholder="Search by name, phone or address…"
          className="pr-9 pl-10"
          aria-label="Search customers"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <X size={16} />
          </button>
        )}
      </div>

      <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x">
        <Chip
          type="button"
          pressed={filter === "all"}
          onClick={() => setFilter("all")}
          className="shrink-0 font-bold"
        >
          {t("All customers", "सबै ग्राहक")}
          <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "all" ? "bg-white/25 text-white" : "bg-slate-100 text-slate-600")}>
            {customers.length}
          </span>
        </Chip>

        <Chip
          type="button"
          pressed={filter === "dues"}
          onClick={() => setFilter("dues")}
          className={cn("shrink-0 font-bold", filter !== "dues" && "border-red-200 bg-red-50/50 text-red-900 hover:bg-red-100/70")}
        >
          {t("Owes Udharo", "बाँकी उधारो")}
          <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "dues" ? "bg-white/25 text-white" : "bg-red-200/70 text-red-900")}>
            {withDues}
          </span>
        </Chip>

        {withAdvance > 0 && (
          <Chip
            type="button"
            pressed={filter === "advance"}
            onClick={() => setFilter("advance")}
            className={cn("shrink-0 font-bold", filter !== "advance" && "border-sky-200 bg-sky-50/50 text-sky-900 hover:bg-sky-100/70")}
          >
            {t("Holds Advance", "अग्रिम खाता")}
            <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "advance" ? "bg-white/25 text-white" : "bg-sky-200/70 text-sky-900")}>
              {withAdvance}
            </span>
          </Chip>
        )}

        {regularsCount > 0 && (
          <Chip
            type="button"
            pressed={filter === "regulars"}
            onClick={() => setFilter("regulars")}
            className={cn("shrink-0 font-bold", filter !== "regulars" && "border-amber-200 bg-amber-50/50 text-amber-900 hover:bg-amber-100/70")}
          >
            ⭐ {t("Regulars", "नियमित")}
            <span className={cn("ml-1 rounded-full px-1.5 py-px text-xs font-bold tabular-nums", filter === "regulars" ? "bg-white/25 text-white" : "bg-amber-200/70 text-amber-900")}>
              {regularsCount}
            </span>
          </Chip>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpen size={26} />}
          title={
            customers.length === 0
              ? t("The khata is empty", "खाता खाली छ")
              : filter === "dues"
                ? t("No customers currently owe udharo", "अहिले कसैको उधारो बाँकी छैन")
                : filter === "advance"
                  ? t("No customers currently hold advance", "अहिले कसैको अग्रिम छैन")
                  : filter === "regulars"
                    ? t("No regular customers marked yet", "नियमित ग्राहक तोकिएको छैन")
                    : t("No customers match your search", "कुनै ग्राहक भेटिएन")
          }
          description={
            customers.length === 0
              ? t("Add a customer, or pick an existing one at the counter when a credit sale needs a name.", "ग्राहक थप्नुहोस्, वा बिक्री गर्दा उधारो भएमा नाम छान्नुहोस्।")
              : filter !== "all" || query
                ? t("Clear your search or reset the filter to view all customers.", "सबै ग्राहक हेर्न खोजी खाली गर्नुहोस् वा फिल्टर हटाउनुहोस्।")
                : t("Try a different name, phone or ward.", "फरक नाम, फोन वा ठेगाना खोज्नुहोस्।")
          }
          className="mt-4"
        >
          {customers.length === 0 ? (
            <Button onClick={() => setFormTarget({ mode: "new" })}>
              <UserPlus /> {t("Add Customer", "ग्राहक थप्नुहोस्")}
            </Button>
          ) : filter !== "all" || query ? (
            <Button
              variant="outline"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              {t("Show all customers", "सबै ग्राहक देखाउनुहोस्")}
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((customer) => (
            <div key={customer.id} className="card flex flex-col justify-between p-4 transition-all hover:border-border/80">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-base font-bold text-foreground">
                      {customer.isFavorite && <Star size={14} className="shrink-0 fill-amber-400 text-amber-500" aria-hidden />}
                      <span className="truncate">{customer.name}</span>
                    </p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      <Phone size={12} className="mr-1 inline shrink-0 align-[-2px]" />
                      {customer.phone ?? "No phone"}
                      {customer.address && (
                        <>
                          <span className="mx-1.5 opacity-40">·</span>
                          <MapPin size={12} className="mr-1 inline shrink-0 align-[-2px]" />
                          {customer.address}
                        </>
                      )}
                    </p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button variant="ghost" size="icon-sm" aria-label={`Manage ${customer.name}`}>
                          <MoreVertical />
                        </Button>
                      }
                    />
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        disabled={!customer.phone}
                        onClick={() => {
                          const link = whatsappLink(customer.phone, buildReminderText(customer));
                          if (!link) {
                            toast.error(`${customer.name} has no phone number — edit the customer to add one.`);
                            return;
                          }
                          window.open(link, "_blank", "noopener");
                        }}
                      >
                        <MessageCircle />
                        {customer.phone ? "Send payment reminder" : "Payment reminder (no phone)"}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => toggleFavorite(customer)}>
                        <Star className={customer.isFavorite ? "fill-amber-400 text-amber-500" : ""} />
                        {customer.isFavorite ? "Remove from regulars" : "Mark as regular"}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setFormTarget({ mode: "edit", customer })}>
                        <Pencil /> Edit customer
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onClick={() => setDeleteFor(customer)}>
                        <Trash2 /> Delete customer
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="mt-3 flex items-end justify-between gap-2 border-t border-border/40 pt-2.5">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {customer.currentBalance > 0
                      ? t("Owes on khata", "उधारो बाँकी")
                      : customer.currentBalance < -0.01
                        ? t("Advance with you", "अग्रिम")
                        : t("Khata settled", "चुक्ता")}
                  </span>
                  <CountUpNpr
                    value={Math.abs(customer.currentBalance)}
                    className={cn(
                      "text-xl font-extrabold tabular-nums",
                      customer.currentBalance > 0
                        ? "text-red-600"
                        : customer.currentBalance < -0.01
                          ? "text-sky-600"
                          : "text-eager-green",
                    )}
                  />
                </div>
              </div>

              <div className="mt-3 flex gap-2 pt-1">
                <Button variant="outline" className="flex-1" onClick={() => setHistoryFor(customer)}>
                  <History /> History
                </Button>
                {customer.currentBalance < -0.01 ? (
                  <Button className="flex-1" onClick={() => setPayoutFor(customer)}>
                    <Undo2 /> Refund Advance
                  </Button>
                ) : (
                  <Button
                    variant={customer.currentBalance > 0 ? "default" : "outline"}
                    className="flex-1"
                    onClick={() => setPaymentFor(customer)}
                    title={customer.currentBalance <= 0 ? "Nothing owed — records an advance" : undefined}
                  >
                    <Wallet /> Record Payment
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {formTarget && (
        <CustomerFormDialog
          customer={formTarget.mode === "edit" ? formTarget.customer : null}
          onClose={() => setFormTarget(null)}
          run={books.run}
        />
      )}
      {historyFor && <HistoryDialog customer={historyFor} onClose={() => setHistoryFor(null)} />}
      {paymentFor && <PaymentDialog customer={paymentFor} onClose={() => setPaymentFor(null)} run={books.run} />}
      {payoutFor && <PayoutDialog customer={payoutFor} onClose={() => setPayoutFor(null)} run={books.run} />}

      <Dialog open={!!deleteFor} onOpenChange={(next) => !next && setDeleteFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove {deleteFor?.name} from the khata?</DialogTitle>
            <DialogDescription>
              Customers with outstanding dues or past bills cannot be removed. Their purchase history stays in the
              reports either way.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteFor(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />} Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {books.prompt}
    </div>
  );
}

function BalanceBadge({ balance }: { balance: number }) {
  const { t } = useLanguage();
  if (balance > 0) return <Badge variant="destructive">{t("Due", "उधारो")} {formatNPR(balance)}</Badge>;
  if (balance < 0) return <Badge variant="info">{t("Advance", "अग्रिम")} {formatNPR(-balance)}</Badge>;
  return <Badge variant="success">{t("Settled", "चुक्ता")}</Badge>;
}

/** Lifetime per-person summary shown above the transaction timeline. */
function HistoryTotals({ totals, visits }: { totals: CustomerHistoryTotals | null; visits: number }) {
  // Aggregated in the database — the timeline above is capped at 100 rows, and
  // totalling that list under-reported every active regular's history.
  const billed = totals?.billed ?? 0;
  const paid = totals?.paid ?? 0;
  const refunded = totals?.refunded ?? 0;
  const stats = [
    { label: "Total billed", value: formatNPR(billed) },
    { label: "Total paid", value: formatNPR(paid) },
    { label: refunded > 0 ? "Refunded" : "Visits", value: refunded > 0 ? formatNPR(refunded) : String(visits) },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {stats.map((s) => (
        <div key={s.label} className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-center">
          <p className="text-xs text-muted-foreground">{s.label}</p>
          <p className="text-sm font-bold text-foreground">{s.value}</p>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function CustomerFormDialog({
  customer,
  onClose,
  run,
}: {
  customer: CustomerOption | null;
  onClose: () => void;
  run: BooksAction;
}) {
  const router = useRouter();
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [address, setAddress] = useState(customer?.address ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<{ name?: string }>({});

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setErrors({ name: "Name is required." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const input = { name, phone, address };
    // Creating a customer is a new empty ledger line, so it stays open; editing
    // one rewrites the books and asks for the PIN.
    const response = customer
      ? await run(() => updateCustomer(customer.id, input), {
          what: `Editing ${name.trim() || "this customer"}`,
          onDone: () => {
            toast.success(`${name.trim()} updated.`);
            router.refresh();
            onClose();
          },
        })
      : await createCustomer(input);
    setSubmitting(false);
    if (response.ok) {
      if (!customer) {
        toast.success(`${name.trim()} added to the khata.`);
        router.refresh();
        onClose();
      }
    } else if (response.code !== "LOCKED") {
      toast.error(response.error);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{customer ? `Edit ${customer.name}` : "Add Customer"}</DialogTitle>
          <DialogDescription>
            {customer
              ? "Fix the name, phone or ward — the khata balance only moves through sales and payments."
              : "Customers are only needed for udharo (credit) sales."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <FormField label="Customer name *" htmlFor="c-name" error={errors.name}>
            <Input
              id="c-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setErrors({});
              }}
              placeholder="e.g., Ram Bahadur Gurung"
              aria-invalid={!!errors.name}
              required
              autoFocus
            />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Phone" htmlFor="c-phone">
              <Input
                id="c-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                placeholder="98-XXXXXXXX"
              />
            </FormField>
            <FormField label="Ward / area" htmlFor="c-address">
              <Input
                id="c-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g., Gaindakot Ward No. 5"
              />
            </FormField>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="animate-spin" /> : null}
              {customer ? "Save changes" : "Add Customer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

function HistoryDialog({ customer, onClose }: { customer: CustomerOption; onClose: () => void }) {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [totals, setTotals] = useState<CustomerHistoryTotals | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getCustomerHistory(customer.id)
      .then((response) => {
        if (cancelled) return;
        if (response.ok) {
          setEntries(response.data.entries);
          setTotals(response.data.totals);
        } else setError(response.error);
      })
      .catch((error: unknown) => {
        // A dropped call must not leave "Loading history…" on screen forever.
        if (!cancelled) setError(errorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [customer.id]);

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{customer.name}</DialogTitle>
          <DialogDescription>
            {customer.phone ?? "No phone"}
            {customer.address ? ` • ${customer.address}` : ""}
          </DialogDescription>
          <div className="mt-1">
            <BalanceBadge balance={customer.currentBalance} />
          </div>
        </DialogHeader>

        <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}
          {!error && entries === null && (
            <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
              <Loader2 size={20} className="animate-spin" /> Loading history…
            </div>
          )}
          {entries !== null && entries.length === 0 && (
            <p className="py-10 text-center text-sm text-muted-foreground">No transactions yet for this customer.</p>
          )}
          {entries !== null && entries.length > 0 && (
            <HistoryTotals
              totals={totals}
              visits={totals?.visits ?? entries.filter((e) => isSaleType(e.type)).length}
            />
          )}
          {entries !== null &&
            entries.map((entry) => {
              const isPayment = isMoneyMovement(entry.type);
              const isRefund = isMoneyOut(entry.type);
              return (
                <div key={entry.id} className="rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={isRefund ? "info" : isPayment ? "success" : entry.type === "WHOLESALE" ? "info" : "muted"}>
                        {isRefund ? "REFUND" : isPayment ? "PAYMENT" : entry.type === "WHOLESALE" ? "WHOLESALE SALE" : "RETAIL SALE"}
                      </Badge>
                      {!isPayment && (
                        <Badge
                          variant={
                            entry.paymentStatus === "PAID"
                              ? "success"
                              : entry.paymentStatus === "PARTIAL"
                                ? "warning"
                                : "destructive"
                          }
                        >
                          {entry.paymentStatus}
                        </Badge>
                      )}
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
                  </div>

                  {isPayment ? (
                    <>
                      <p className={`mt-2 text-sm font-semibold ${isRefund ? "text-sky-700" : "text-green-700"}`}>
                        {isRefund ? "−" : "+"} {formatNPR(entry.totalAmount)}{" "}
                        {isRefund ? "refunded back to customer" : "paid towards khata"}
                      </p>
                      {isRefund && entry.discountNote && (
                        <p className="mt-0.5 text-xs text-muted-foreground">{entry.discountNote}</p>
                      )}
                    </>
                  ) : (
                    <>
                      <ul className="mt-2 space-y-0.5">
                        {entry.items.map((item, index) => (
                          <li key={index} className="text-xs text-muted-foreground">
                            {formatQuantity(item.quantity)} {item.unitName || item.baseUnit} × {item.productName} @{" "}
                            {formatNPR(item.unitPrice)} = <span className="font-semibold">{formatNPR(item.subtotal)}</span>
                          </li>
                        ))}
                      </ul>
                      {entry.discountAmount > 0 && (
                        <p className="mt-1 text-xs font-semibold text-rose-600">
                          Discount given: −{formatNPR(entry.discountAmount)}
                          {entry.discountNote ? ` (${entry.discountNote})` : ""}
                        </p>
                      )}
                      <div className="mt-2 flex justify-between text-sm">
                        <span className="font-semibold text-foreground">Total {formatNPR(entry.totalAmount)}</span>
                        <span className="text-muted-foreground">
                          Paid {formatNPR(entry.paidAmount)}
                          {entry.totalAmount - entry.paidAmount > 0 && (
                            <span className="ml-1 font-semibold text-red-600">
                              (due {formatNPR(entry.totalAmount - entry.paidAmount)})
                            </span>
                          )}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
        </div>

        <DialogFooter className="flex-row flex-wrap gap-2">
          {entries !== null && entries.length > 0 && (
            <>
              <Button
                variant="outline"
                className="flex-1"
                onClick={async () => {
                  const text = buildStatementText(customer, entries, totals ?? undefined);
                  try {
                    await navigator.clipboard.writeText(text);
                    toast.success("Statement copied — paste it in WhatsApp, SMS or Viber.");
                  } catch {
                    toast.error("Could not copy on this browser. Select and copy manually.");
                  }
                }}
              >
                <Copy /> Copy statement
              </Button>
              {whatsappLink(customer.phone, buildStatementText(customer, entries, totals ?? undefined)) ? (
                <Button
                  variant="outline"
                  className="flex-1"
                  render={
                    <a
                      href={whatsappLink(customer.phone, buildStatementText(customer, entries, totals ?? undefined)) ?? "#"}
                      target="_blank"
                      rel="noreferrer"
                    />
                  }
                >
                  <MessageCircle /> WhatsApp
                </Button>
              ) : (
                <Button variant="outline" className="flex-1" disabled title="Add a phone number to share on WhatsApp">
                  <MessageCircle /> WhatsApp
                </Button>
              )}
              <StatementPrint customer={customer} entries={entries} totals={totals ?? undefined} />
            </>
          )}
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

function PaymentDialog({
  customer,
  onClose,
  run,
}: {
  customer: CustomerOption;
  onClose: () => void;
  run: BooksAction;
}) {
  const router = useRouter();
  const { t } = useLanguage();
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [newBalance, setNewBalance] = useState<number | null>(null);
  const [recordedAmount, setRecordedAmount] = useState(0);

  const outstanding = customer.currentBalance;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseInputNumber(amount);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    if (parsed.value <= 0) {
      setError("Enter the cash amount the customer paid.");
      return;
    }
    setError(null);
    setSubmitting(true);
    const response = await run(() => recordPayment({ customerId: customer.id, amount: parsed.value }), {
      what: `Recording ${formatNPR(parsed.value)} paid by ${customer.name}`,
      onDone: (result) => {
        router.refresh();
        setRecordedAmount(parsed.value);
        setNewBalance(result.newBalance);
      },
    });
    setSubmitting(false);
    // The PIN prompt is already up; don't also print the refusal in the form.
    if (!response.ok && response.code !== "LOCKED") {
      setError(response.error);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        {newBalance === null ? (
          <>
            <DialogHeader>
              <DialogTitle>Record Payment</DialogTitle>
              <DialogDescription>Cash received from {customer.name} towards their khata.</DialogDescription>
              <div className="mt-1">
                <BalanceBadge balance={outstanding} />
              </div>
            </DialogHeader>

            <form onSubmit={handleSubmit} className="space-y-3">
              <FormField label={t("Cash received (Rs.) *", "प्राप्त रकम (Rs.) *")} htmlFor="pay-amount" error={error ?? undefined}>
                <Input
                  id="pay-amount"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setError(null);
                  }}
                  className="text-xl"
                  placeholder="0.00"
                  autoFocus
                  aria-invalid={!!error}
                  required
                />
              </FormField>

              {outstanding > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAmount(String(outstanding))}
                    className="h-7 border-green-400 bg-green-50 text-xs font-semibold text-green-800 hover:bg-green-100 dark:bg-green-950/40 dark:text-green-300"
                  >
                    Full due ({formatNPR(outstanding)})
                  </Button>
                  {[50, 100, 500, 1000].map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setAmount(String(preset))}
                      className="h-7 text-xs"
                    >
                      Rs. {preset}
                    </Button>
                  ))}
                </div>
              )}

              {(() => {
                const parsedVal = parseFloat(amount);
                if (isNaN(parsedVal) || parsedVal <= 0) return null;
                const diff = round2(outstanding - parsedVal);
                return (
                  <div
                    className={cn(
                      "rounded-lg p-2.5 text-xs font-medium",
                      diff > 0
                        ? "border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
                        : diff === 0
                          ? "border border-green-200 bg-green-50 text-green-900 dark:border-green-900/50 dark:bg-green-950/40 dark:text-green-200"
                          : "border border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200",
                    )}
                  >
                    {diff > 0
                      ? t(`Remaining due: ${formatNPR(diff)}`, `बाँकी रहने: ${formatNPR(diff)}`)
                      : diff === 0
                        ? t("Full settlement — the khata clears", "पूरा खाता चुक्ता हुनेछ")
                        : t(`Advance credit: ${formatNPR(Math.abs(diff))}`, `अग्रिम रहने: ${formatNPR(Math.abs(diff))}`)}
                  </div>
                );
              })()}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? <Loader2 className="animate-spin" /> : null} Save Payment
                </Button>
              </DialogFooter>
            </form>
          </>
        ) : (
          <div className="py-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-green-700">
              <Wallet size={28} />
            </div>
            <DialogTitle render={<h2 className="mt-3 text-xl font-bold text-foreground" />}>
              Payment Recorded
            </DialogTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatNPR(recordedAmount)} received from {customer.name}.
            </p>
            <p className="mt-3 text-lg text-foreground">
              New balance:{" "}
              <strong className={newBalance > 0 ? "text-red-600" : "text-green-700"}>
                {newBalance > 0 ? formatNPR(newBalance) : newBalance < 0 ? `Advance ${formatNPR(-newBalance)}` : "Clear — no dues"}
              </strong>
            </p>
            <Button onClick={onClose} className="mt-5 w-full">
              Done
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

/**
 * Hands cash back to a customer sitting on an advance.
 *
 * Capped to the advance on the server, so this dialog's job is mainly to make
 * that cap obvious before submitting: the common mistake is typing the whole
 * balance, which would hand out more cash than the shop ever took in and push
 * the customer straight into new udharo.
 */
function PayoutDialog({
  customer,
  onClose,
  run,
}: {
  customer: CustomerOption;
  onClose: () => void;
  run: BooksAction;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refunded, setRefunded] = useState<number | null>(null);

  const advance = round2(Math.max(-customer.currentBalance, 0));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseInputNumber(amount);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    if (parsed.value <= 0) {
      setError("Enter the cash amount you are handing back.");
      return;
    }
    if (round2(parsed.value) > advance) {
      setError(`That is more than the ${formatNPR(advance)} advance they are holding.`);
      return;
    }
    setError(null);
    setSubmitting(true);
    const response = await run(
      () =>
        recordCustomerPayout({
          customerId: customer.id,
          amount: parsed.value,
          note: note.trim() || null,
        }),
      {
        what: `Handing ${formatNPR(parsed.value)} back to ${customer.name}`,
        onDone: () => {
          setRefunded(round2(parsed.value));
          router.refresh();
        },
      },
    );
    setSubmitting(false);
    if (!response.ok && response.code !== "LOCKED") {
      setError(response.error);
    }
  }

  if (refunded !== null) {
    const remaining = round2(advance - refunded);
    return (
      <Dialog open onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Refunded</DialogTitle>
            <DialogDescription>
              {customer.name} was handed back {formatNPR(refunded)}. It is on their khata as a refund, and the
              money is out of the drawer.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl bg-muted/50 p-3 text-sm">
            <p className="text-muted-foreground">Advance before</p>
            <p className="font-mono font-semibold text-foreground">{formatNPR(advance)}</p>
            <p className="mt-2 text-muted-foreground">Advance left with them</p>
            <p className={`font-mono text-lg font-bold ${remaining > 0.01 ? "text-sky-700" : "text-green-700"}`}>
              {remaining > 0.01 ? formatNPR(remaining) : "None — khata clear"}
            </p>
          </div>
          <Button onClick={onClose} className="mt-2 w-full">
            Done
          </Button>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Refund advance to {customer.name}</DialogTitle>
          <DialogDescription>
            {customer.name} is holding {formatNPR(advance)} in advance credit with the shop. Handing cash back clears
            that, and is recorded on their khata.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="rounded-xl bg-sky-50 p-3 dark:bg-sky-950">
            <p className="text-xs font-semibold text-sky-800 dark:text-sky-200">Advance on account</p>
            <p className="font-heading text-xl font-bold text-sky-700 dark:text-sky-300">{formatNPR(advance)}</p>
          </div>

          <FormField label="Cash to hand back (Rs.)" htmlFor="payout-amount" error={error ?? undefined}>
            <Input
              id="payout-amount"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              max={advance}
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={!!error}
            />
          </FormField>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAmount(String(advance))}>
              Full advance ({formatNPR(advance)})
            </Button>
            {[50, 100, 500].map((v) => (
              <Button
                key={v}
                type="button"
                variant="outline"
                size="sm"
                disabled={v > advance}
                onClick={() => setAmount(String(Math.min(v, advance)))}
              >
                Rs. {v}
              </Button>
            ))}
          </div>

          <FormField
            label="Note (optional)"
            htmlFor="payout-note"
            hint="e.g. cash, eSewa, bank transfer — printed on their statement."
          >
            <Input
              id="payout-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="How you handed it back"
            />
          </FormField>

          <p className="text-xs text-muted-foreground">
            You can only refund up to the advance held. Anything beyond that would be new credit, not a refund.
          </p>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="animate-spin" /> : <Undo2 />} Refund {amount ? formatNPR(Number(amount) || 0) : ""}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
