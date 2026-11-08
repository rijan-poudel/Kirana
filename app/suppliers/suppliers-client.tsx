"use client";

import { useBooksAction, type BooksAction } from "@/components/use-books-action";
import { newOperationId } from "@/lib/operation-id";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  Copy,
  History,
  Loader2,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { FormField, parseOptionalNumber } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { SummaryDisclosure } from "@/components/summary-disclosure";
import { StatusPill } from "@/components/status-pill";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { DataTable } from "@/components/data-table";
import { useLanguage } from "@/components/language";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, formatDateTime, formatNPR, formatQuantity, round2 } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { buildSupplierStatementText, whatsappLink } from "@/lib/statement";
import { cn, errorMessage } from "@/lib/utils";
import {
  createSupplier,
  deleteSupplier,
  getSupplierDetail,
  recordSupplierPayment,
  updateSupplier,
} from "@/actions/shop-actions";
import type { SupplierData, SupplierDetailData } from "@/lib/types";

/** A balance badge that reads the way the owner thinks: what we still owe to the vendor. */
function BalanceBadge({ balance }: { balance: number }) {
  const { t } = useLanguage();
  if (balance > 0.01) return <Badge variant="warning">{t("Payable", "तिर्न बाँकी")} <Amount value={balance} size="xs" color="warning" className="ml-1" /></Badge>;
  if (balance < -0.01) return <Badge variant="info">{t("Advance", "अग्रिम")} <Amount value={-balance} size="xs" color="default" className="ml-1" /></Badge>;
  return <Badge variant="success">{t("Settled", "चुक्ता")}</Badge>;
}

/* ------------------------------------------------------------------ */
/* Add / edit a supplier                                               */
/* ------------------------------------------------------------------ */

function SupplierFormDialog({
  supplier,
  onClose,
}: {
  supplier: SupplierData | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const initial = { name: supplier?.name ?? "", phone: supplier?.phone ?? "", address: supplier?.address ?? "" };
  const draft = useEntryDraft(`supplier:${supplier?.id ?? "new"}`, initial);
  const { name, phone, address } = draft.value;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (busy) return;
    if (!name.trim()) {
      setError("Supplier name is required.");
      return;
    }
    setBusy(true);
    let response: Awaited<ReturnType<typeof updateSupplier>>;
    try {
      response = supplier
        ? await updateSupplier(supplier.id, { name, phone, address })
        : await createSupplier({ name, phone, address });
    } catch (error) {
      toast.error(errorMessage(error));
      setBusy(false);
      return;
    }
    setBusy(false);
    if (response.ok) {
      draft.clear(initial);
      toast.success(supplier ? `${name} updated.` : `${name} added.`);
      router.refresh();
      onClose();
    } else {
      setError(response.error);
    }
  }

  async function submitAndAddAnother() {
    if (busy) return;
    if (!name.trim()) {
      setError("Supplier name is required.");
      return;
    }
    setBusy(true);
    let response: Awaited<ReturnType<typeof createSupplier>>;
    try {
      response = await createSupplier({ name, phone, address });
    } catch (error) {
      toast.error(errorMessage(error));
      setBusy(false);
      return;
    }
    setBusy(false);
    if (response.ok) {
      draft.clear(initial);
      toast.success(`${name} added! Ready for next supplier.`);
      router.refresh();
      setError("");
      setTimeout(() => document.getElementById("sup-name")?.focus(), 50);
    } else {
      setError(response.error);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent glance>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <DialogHeader>
          <DialogTitle>{supplier ? "Edit supplier" : "Add supplier"}</DialogTitle>
          <DialogDescription>
            A vendor the shop buys stock from. Their name then becomes available in the supplier picker when
            receiving stock.
          </DialogDescription>
        </DialogHeader>
        {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>Continue draft</Button>}

        <div className="space-y-4">
          <FormField label="Name" htmlFor="sup-name" error={error}>
            <Input
              id="sup-name"
              value={name}
              onChange={(e) => {
                draft.set("name", e.target.value);
                setError("");
              }}
              placeholder="e.g. Bhandari Grocery Depot"
              autoFocus
              aria-invalid={!!error}
            />
          </FormField>
          <FormField label="Phone" htmlFor="sup-phone" hint="Optional — handy for calling about a delivery.">
            <Input id="sup-phone" value={phone} onChange={(e) => draft.set("phone", e.target.value)} inputMode="tel" placeholder="98XXXXXXXX" />
          </FormField>
          <FormField label="Address" htmlFor="sup-address" hint="Optional — where the goods come from.">
            <Input
              id="sup-address"
              value={address}
              onChange={(e) => draft.set("address", e.target.value)}
              placeholder="e.g. Golchour, Gaindakot"
            />
          </FormField>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {!supplier && (
            <Button
              type="button"
              variant="secondary"
              onClick={submitAndAddAnother}
              disabled={busy}
              className="gap-1.5 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save & Add Another</span>
            </Button>
          )}
          <Button type="submit" disabled={busy} className="cursor-pointer">
            {busy ? <Loader2 className="animate-spin" /> : null}
            {supplier ? "Save changes" : "Add supplier"}
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Record a payment to a supplier                                      */
/* ------------------------------------------------------------------ */

function PaymentDialog({ supplier, onClose, run }: { supplier: SupplierData; onClose: () => void; run: BooksAction }) {
  const router = useRouter();
  const initial = { amount: "", note: "", operationId: "" };
  const draft = useEntryDraft(`supplier-payment:${supplier.id}`, initial);
  const { amount, note } = draft.value;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const owed = round2(Math.max(supplier.balance, 0));
  const parsed = parseOptionalNumber(amount);
  const entered = "error" in parsed || parsed.value === null ? 0 : round2(parsed.value);
  const remaining = round2(supplier.balance - entered);

  function balanceLabel(balance: number) {
    if (balance > 0) return `${formatNPR(balance)} still owed.`;
    if (balance < 0) return `${formatNPR(-balance)} held as advance.`;
    return "Fully settled.";
  }

  async function submit() {
    if (busy) return;
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    if (!Number.isFinite(entered) || entered <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    const paymentAmount = entered;
    setBusy(true);
    const operationId = draft.value.operationId || newOperationId();
    draft.set("operationId", operationId);
    const response = await run(
      () => recordSupplierPayment({ supplierId: supplier.id, amount: paymentAmount, note, operationId }),
      { what: "Recording a supplier payment", onDone: ({ newBalance }) => {
        draft.clear(initial);
        toast.success(`Paid ${formatNPR(paymentAmount)} to ${supplier.name}. ${balanceLabel(newBalance)}`);
        router.refresh();
        onClose();
      } },
    );
    setBusy(false);
    if (!response.ok) {
      if (response.code === "LOCKED") onClose();
      else setError(response.error);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent glance>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <DialogHeader>
          <DialogTitle>Record payment — {supplier.name}</DialogTitle>
          <DialogDescription>
            {owed > 0
              ? `The shop currently owes ${formatNPR(owed)}.`
              : supplier.balance < 0 ? `The supplier already holds ${formatNPR(-supplier.balance)} as advance.` : "Nothing is owed. Any payment will be held as advance."}
          </DialogDescription>
        </DialogHeader>
        {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>Continue draft</Button>}

        <div className="space-y-4">
          <FormField label="Amount paid (Rs.)" htmlFor="pay-amount" error={error}>
            <Input
              id="pay-amount"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={amount}
              disabled={busy}
              onChange={(e) => {
                draft.set("amount", e.target.value);
                setError("");
              }}
              autoFocus
              aria-invalid={!!error}
            />
          </FormField>

          {owed > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => { draft.set("amount", String(owed)); setError(""); }}
                className="h-7 border-green-400 bg-green-50 text-xs font-semibold text-green-800 hover:bg-green-100 dark:bg-green-950/40 dark:text-green-300"
              >
                Full owed ({formatNPR(owed)})
              </Button>
              {[500, 1000, 2000, 5000, 10000].filter((preset) => preset < owed).map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => { draft.set("amount", String(preset)); setError(""); }}
                  className="h-7 text-xs"
                >
                  Rs. {preset >= 1000 ? `${preset / 1000}k` : preset}
                </Button>
              ))}
            </div>
          )}

          {Number.isFinite(entered) && entered > 0 && !draft.value.operationId && (
            <p aria-live="polite" className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              After saving: {balanceLabel(remaining)}
            </p>
          )}

          <FormField label="Note" htmlFor="pay-note" hint="Optional — cash, bank transfer, cheque number…">
            <Input id="pay-note" value={note} disabled={busy} onChange={(e) => draft.set("note", e.target.value)} placeholder="Optional" />
          </FormField>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Banknote />}
            Record payment
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* One supplier's history                                              */
/* ------------------------------------------------------------------ */

function SupplierDetailDialog({ supplier, onClose, run }: { supplier: SupplierData; onClose: () => void; run: BooksAction }) {
  const router = useRouter();
  const [detail, setDetail] = useState<SupplierDetailData | null>(null);
  const [error, setError] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await getSupplierDetail(supplier.id);
    if (response.ok) setDetail(response.data);
    else setError(response.error);
  }

  useEffect(() => {
    void load();
    // The balance is a second trigger on purpose: recording a payment from
    // inside this dialog refreshes the server data and changes it, and the
    // timeline has to pick the new entry up without the dialog being reopened.
  }, [supplier.id, supplier.balance]);

  const rows = useMemo(() => {
    if (!detail) return [];
    // Purchases and payments share one timeline — newest first.
    return [
      ...detail.purchases.map((p) => ({
        id: p.id,
        kind: "purchase" as const,
        at: p.createdAt,
        title: `${formatQuantity(p.quantity ?? p.delta)} ${p.unitName || p.baseUnit} ${p.productName}`.trim(),
        amount: p.costTotal,
        billNo: p.supplierBillNo,
        note: p.note,
      })),
      ...detail.payments.map((p) => ({
        id: p.id,
        kind: "payment" as const,
        at: p.createdAt,
        title: p.note?.trim() ? `Payment — ${p.note.trim()}` : "Payment to supplier",
        amount: p.amount,
        billNo: null,
        note: null,
      })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
  }, [detail]);

  async function remove() {
    setBusy(true);
    const response = await run(() => deleteSupplier(supplier.id), {
      what: "Removing a supplier", onDone: () => {
        toast.success(`${supplier.name} removed.`);
        router.refresh();
        onClose();
      },
    });
    setBusy(false);
    if (!response.ok) {
      if (response.code !== "LOCKED") toast.error(response.error);
      setConfirmDelete(false);
    }
  }

  return (
    <>
      <Dialog open onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="flex max-h-[92vh] flex-col overflow-hidden sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Truck size={18} /> {supplier.name}
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <BalanceBadge balance={supplier.balance} />
              {supplier.phone && (
                <span className="flex items-center gap-1">
                  <Phone size={12} /> {supplier.phone}
                </span>
              )}
              {supplier.address && <span>{supplier.address}</span>}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
              <p className="text-xs font-bold tracking-wide text-ink-muted uppercase">Still owed</p>
              <div className="mt-1">
                <Amount value={Math.max(supplier.balance, 0)} size="lg" color="warning" weight="bold" />
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
              <p className="text-xs font-bold tracking-wide text-ink-muted uppercase">Total bought</p>
              <div className="mt-1">
                <Amount value={detail?.lifetimeBought ?? supplier.totalBought} size="lg" weight="bold" />
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
              <p className="text-xs font-bold tracking-wide text-ink-muted uppercase">Total paid</p>
              <div className="mt-1">
                <Amount value={detail?.lifetimePaid ?? 0} size="lg" color="success" weight="bold" />
              </div>
            </div>
          </div>

          {/* Quick statement actions */}
          <div className="flex flex-wrap items-center gap-2">
            {supplier.phone && (
              <Button
                size="xs"
                variant="accent"
                onClick={() => {
                  const text = buildSupplierStatementText(
                    supplier,
                    detail?.purchases ?? [],
                    detail?.payments ?? [],
                    detail?.lifetimeBought ?? supplier.totalBought,
                    detail?.lifetimePaid ?? 0
                  );
                  const link = whatsappLink(supplier.phone, text);
                  if (link) window.open(link, "_blank");
                }}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp Statement</span>
              </Button>
            )}
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                const text = buildSupplierStatementText(
                  supplier,
                  detail?.purchases ?? [],
                  detail?.payments ?? [],
                  detail?.lifetimeBought ?? supplier.totalBought,
                  detail?.lifetimePaid ?? 0
                );
                navigator.clipboard.writeText(text).then(() => {
                  toast.success("Statement copied to clipboard!");
                });
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Statement</span>
            </Button>
          </div>

          <Separator />

          <div className="scrollbar-thin -mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            {error && <p className="text-sm text-destructive">{error}</p>}
            {!detail && !error && (
              <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 size={15} className="animate-spin" /> Loading history…
              </p>
            )}
            {detail && rows.length === 0 && (
              <p className="py-6 text-sm text-muted-foreground">
                Nothing recorded yet. Receive stock with this supplier and it will show up here.
              </p>
            )}
            <ul className="space-y-1.5">
              {rows.map((row) => (
                <li
                  key={`${row.kind}-${row.id}`}
                  className="flex items-start gap-3 rounded-lg border border-border bg-card px-3 py-2"
                >
                  <span
                    className={cn(
                      "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                      row.kind === "payment" ? "bg-brand/10 text-brand" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {row.kind === "payment" ? <Banknote size={13} /> : <PackageGlyph />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{row.title}</span>
                    <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span>{formatDateTime(row.at)}</span>
                      {row.billNo && <span className="font-mono">Bill {row.billNo}</span>}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 text-sm font-bold",
                      row.kind === "payment" ? "text-brand" : "text-foreground",
                    )}
                  >
                    {row.amount !== null
                      ? `${row.kind === "payment" ? "−" : "+"}${formatNPR(row.amount)}`
                      : "—"}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <DialogFooter className="sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setConfirmDelete(true)}
              className="mr-auto text-muted-foreground hover:text-red-600"
            >
              <Trash2 /> Remove
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil /> Edit
            </Button>
            <Button onClick={() => setPayOpen(true)}>
              <Wallet /> {supplier.balance > 0 ? "Record payment" : "Add advance"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {editOpen && <SupplierFormDialog supplier={supplier} onClose={() => setEditOpen(false)} />}
      {payOpen && <PaymentDialog run={run} supplier={supplier} onClose={() => setPayOpen(false)} />}
      {confirmDelete && (
        <Dialog open onOpenChange={(next) => !next && setConfirmDelete(false)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Remove {supplier.name}?</DialogTitle>
              <DialogDescription>
                Their purchase history stays in the stock ledger, and payments already recorded are kept for the books.
                Only the name is removed, so they&apos;re no longer offered in the supplier picker. This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConfirmDelete(false)}>
                Keep them
              </Button>
              <Button variant="destructive" onClick={remove} disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : <Trash2 />} Remove supplier
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** Tiny inline box glyph for a stock lot in the history timeline. */
function PackageGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="M21 8v8a2 2 0 0 1-1 1.73l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 16V8a2 2 0 0 1 1-1.73l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8Z" />
      <path d="m3.3 7 8.7 5 8.7-5" />
      <path d="M12 22V12" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */

export default function SuppliersClient({
  suppliers,
  totalOwed,
}: {
  suppliers: SupplierData[];
  totalOwed: number;
}) {
  const books = useBooksAction();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "owed" | "settled">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [payId, setPayId] = useState<string | null>(null);

  const owedCount = suppliers.filter((s) => s.balance > 0.01).length;

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (term && !s.name.toLowerCase().includes(term) && !(s.phone ?? "").toLowerCase().includes(term)) {
        return false;
      }
      if (filter === "owed" && s.balance <= 0.01) return false;
      if (filter === "settled" && s.balance > 0.01) return false;
      return true;
    });
  }, [suppliers, query, filter]);

  const detailSupplier = detailId ? suppliers.find((s) => s.id === detailId) : null;
  const paySupplier = payId ? suppliers.find((s) => s.id === payId) : null;
  const { t } = useLanguage();

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("Suppliers", "सप्लायरहरू")}
        subtitle={
          suppliers.length === 0
            ? t("Add the vendors the shop buys from, then pick one when receiving stock.", "पसलले सामान किन्ने बिक्रेताहरू थप्नुहोस् — स्टक भर्दा छान्न सकिन्छ।")
            : t(`${suppliers.length} supplier${suppliers.length === 1 ? "" : "s"} • ${formatNPR(totalOwed)} owed in total.`, `${suppliers.length} सप्लायर • कुल तिर्न बाँकी ${formatNPR(totalOwed)}`)
        }
        icon={<Truck size={22} />}
        actions={
          <Button onClick={() => setFormOpen(true)}>
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-foreground font-bold">
              <Plus className="h-3.5 w-3.5" />
            </span>
            <span>{t("Add supplier", "सप्लायर थप्नुहोस्")}</span>
          </Button>
        }
      />

      <SummaryDisclosure label={t("Supplier balance summary", "सप्लायर हिसाब सारांश")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label={t("Total Payables", "कुल तिर्न बाँकी")}
            value={<Amount value={totalOwed} size="xl" color="warning" weight="bold" />}
            subtitle={`${owedCount} ${t("vendors with dues", "सप्लायरलाई तिर्न बाँकी")}`}
            icon={Wallet}
            variant="warning"
          />
          <StatCard
            label={t("Active Suppliers", "सक्रिय सप्लायरहरू")}
            value={`${suppliers.length} Vendors`}
            subtitle={t("Registered purchase partners", "दर्ता भएका बिक्रेता")}
            icon={Truck}
            variant="brand"
          />
          <StatCard
            label={t("Settled Accounts", "चुक्ता हिसाब")}
            value={`${suppliers.length - owedCount} Vendors`}
            subtitle={t("Zero balance accounts", "कुनै रकम बाँकी नभएको")}
            icon={Banknote}
            variant="success"
          />
        </div>
      </SummaryDisclosure>

      {suppliers.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search suppliers…", "सप्लायर खोज्नुहोस्…")}
              aria-label={t("Search suppliers", "सप्लायर खोज्नुहोस्")}
              className="pr-9 pl-10"
            />
            {query && (
              <button
                type="button"
                aria-label={t("Clear search", "खोजी खाली गर्नुहोस्")}
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X size={16} />
              </button>
            )}
          </div>
          <Button
            variant={filter === "owed" ? "secondary" : "outline"}
            onClick={() => setFilter((f) => (f === "owed" ? "all" : "owed"))}
            aria-pressed={filter === "owed"}
          >
            {t("Owed", "बाँकी")} ({owedCount})
          </Button>
          <Button
            variant={filter === "settled" ? "secondary" : "outline"}
            onClick={() => setFilter((f) => (f === "settled" ? "all" : "settled"))}
            aria-pressed={filter === "settled"}
          >
            {t("Settled", "चुक्ता")}
          </Button>
        </div>
      )}

      {suppliers.length === 0 ? (
        <EmptyState
          icon={<Truck size={26} />}
          title={t("No suppliers yet", "कुनै सप्लायर छैन")}
          description={t("Add the vendors you buy from. When you then receive stock, picking one keeps a running total of what the shop owes them.", "पसलले सामान किन्ने बिक्रेताहरू थप्नुहोस्। सामान भर्दा सप्लायर छान्दा तिर्न बाँकी रकम हिसाब हुन्छ।")}
        >
          <Button onClick={() => setFormOpen(true)}>
            <Plus /> {t("Add your first supplier", "पहिलो सप्लायर थप्नुहोस्")}
          </Button>
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Truck size={26} />}
          title={t("No supplier matches your search", "कुनै सप्लायर भेटिएन")}
          description={t(`Nothing named “${query.trim()}” on the list.`, `“${query.trim()}” नामको कुनै सप्लायर सूचीमा छैन।`)}
          className="py-10"
        />
      ) : (
        <ul className="space-y-2">
          {filtered.map((supplier) => (
            <li key={supplier.id}>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand ring-1 ring-brand/15">
                  <Truck size={18} />
                </span>

                <button
                  type="button"
                  onClick={() => setDetailId(supplier.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate font-semibold text-foreground">{supplier.name}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    {supplier.phone && <span>{supplier.phone}</span>}
                    {supplier.address && <span className="truncate">{supplier.address}</span>}
                    {supplier.lastPurchaseAt && (
                      <span className="flex items-center gap-1">
                        <History size={11} /> last lot {formatDate(supplier.lastPurchaseAt)}
                      </span>
                    )}
                  </span>
                </button>

                <div className="flex w-full items-center justify-between gap-2 border-t border-border/40 pt-2 sm:w-auto sm:border-0 sm:pt-0">
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-muted-foreground">{t("Purchased", "खरिद")} {formatNPR(supplier.totalBought)}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <BalanceBadge balance={supplier.balance} />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPayId(supplier.id)}
                      disabled={supplier.balance <= 0.01}
                      title={supplier.balance <= 0.01 ? "Nothing owed to this supplier" : undefined}
                    >
                      <Banknote /> Pay
                    </Button>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {books.prompt}
      {formOpen && <SupplierFormDialog supplier={null} onClose={() => setFormOpen(false)} />}
      {detailSupplier && <SupplierDetailDialog run={books.run} supplier={detailSupplier} onClose={() => setDetailId(null)} />}
      {paySupplier && <PaymentDialog run={books.run} supplier={paySupplier} onClose={() => setPayId(null)} />}
    </div>
  );
}
