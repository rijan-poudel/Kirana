"use client";

import type { BooksAction } from "@/components/use-books-action";
import { newOperationId } from "@/lib/operation-id";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useEffect, useMemo, useState, useRef, useId } from "react";
import { useRouter } from "next/navigation";
import { Banknote, Copy, Loader2, MessageCircle, Pencil, Phone, Plus, Trash2, Truck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { OptionalFields } from "@/components/optional-fields";
import { FormField, parseOptionalNumber } from "@/components/form-field";
import { useLanguage } from "@/components/language";
import { useShopProfile } from "@/components/shop-profile";
import { formatDateTime, formatNPR, formatQuantity, round2 } from "@/lib/format";
import { Amount } from "@/components/ui/amount";
import { buildSupplierStatementText, whatsappLink } from "@/lib/statement";
import { cn, errorMessage } from "@/lib/utils";
import { createSupplier, deleteSupplier, getSupplierDetail, recordSupplierPayment, updateSupplier } from "@/actions/shop-actions";
import type { SupplierData, SupplierDetailData } from "@/lib/types";
import { BalanceBadge } from "./supplier-balance";

/* ------------------------------------------------------------------ */
/* Add / edit a supplier                                               */
/* ------------------------------------------------------------------ */

export function SupplierFormDialog({
  supplier,
  onClose,
}: {
  supplier: SupplierData | null;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const initial = { name: supplier?.name ?? "", phone: supplier?.phone ?? "", address: supplier?.address ?? "" };
  const draft = useEntryDraft(`supplier:${supplier?.id ?? "new"}`, initial);
  const { name, phone, address } = draft.value;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const fieldId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  async function submit(keepOpen = false) {
    if (busy) return;
    if (!name.trim()) {
      setNameError(t("Supplier name is required.", "सप्लायरको नाम लेख्नुहोस्।"));
      nameRef.current?.focus();
      return;
    }
    setNameError("");
    setError("");
    setBusy(true);
    try {
      const response = supplier
        ? await updateSupplier(supplier.id, { name, phone, address })
        : await createSupplier({ name, phone, address });
      if (response.ok) {
        draft.clear(initial);
        toast.success(supplier ? t(`${name} updated.`, `${name} अद्यावधिक भयो।`) : t(`${name} added.`, `${name} थपियो।`));
        router.refresh();
        if (keepOpen && !supplier) requestAnimationFrame(() => nameRef.current?.focus());
        else onClose();
      } else setError(response.error);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent glance="workspace">
        <form noValidate className="product-entry-workspace" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <DialogHeader className="bulk-entry-header">
          <DialogTitle>{supplier ? t("Edit supplier", "सप्लायर सच्याउनुहोस्") : t("Add supplier", "सप्लायर थप्नुहोस्")}</DialogTitle>
          <DialogDescription>
            {t("Add the business you buy stock from. You can choose it when receiving a delivery.", "स्टक किन्ने व्यवसाय थप्नुहोस्। सामान प्राप्त गर्दा यो सप्लायर छान्न सकिन्छ।")}
          </DialogDescription>
        </DialogHeader>
        <div className="product-entry-body">
        <fieldset disabled={busy} className="product-entry-fields min-w-0 space-y-4 border-0 p-0">
        {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

        <div className="space-y-4">
          <FormField label={t("Name", "नाम")} htmlFor={`${fieldId}-name`} error={nameError}>
            <Input
              id={`${fieldId}-name`}
              ref={nameRef}
              required
              autoComplete="organization"
              value={name}
              onChange={(e) => {
                draft.set("name", e.target.value);
                setNameError("");
              }}
              placeholder={t("e.g. Bhandari Grocery Depot", "जस्तै भण्डारी किराना डिपो")}
              autoFocus
              aria-invalid={!!nameError}
            />
          </FormField>
          <OptionalFields title={t("Contact details · Optional", "सम्पर्क विवरण · वैकल्पिक")} hasValues={Boolean(phone || address)}>
          <FormField label={t("Phone", "फोन")} htmlFor={`${fieldId}-phone`} hint={t("Optional. Useful when checking a delivery.", "वैकल्पिक। सामानको जानकारी लिन उपयोगी।")}>
            <Input id={`${fieldId}-phone`} autoComplete="tel" value={phone} onChange={(e) => draft.set("phone", e.target.value)} type="tel" inputMode="tel" placeholder="98XXXXXXXX" />
          </FormField>
          <FormField label={t("Address", "ठेगाना")} htmlFor={`${fieldId}-address`} hint={t("Optional. Where the goods come from.", "वैकल्पिक। सामान आउने ठाउँ।")}>
            <Input
              id={`${fieldId}-address`} autoComplete="street-address"
              value={address}
              onChange={(e) => draft.set("address", e.target.value)}
              placeholder="e.g. Golchour, Gaindakot"
            />
          </FormField>
          </OptionalFields>
        </div>

        {error && <p ref={errorRef} role="alert" tabIndex={-1} className="rounded-xl border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text outline-none focus-visible:ring-2 focus-visible:ring-ring">{error}</p>}
        </fieldset>
        <aside className="product-entry-summary" aria-label={t("Supplier preview", "सप्लायरको पूर्वावलोकन")}>
          <div className="space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4 text-sm">
            <div className="border-b border-border pb-3"><p className="text-xs font-semibold text-brand-ink">{t("SUPPLIER DETAILS", "सप्लायरको विवरण")}</p><h3 className="mt-2 break-words text-lg font-bold">{name.trim() || t("New supplier", "नयाँ सप्लायर")}</h3></div>
            {phone.trim() && <div><p className="text-xs text-ink-muted">{t("Phone", "फोन")}</p><p className="mt-1 break-words font-semibold">{phone.trim()}</p></div>}
            {address.trim() && <div><p className="text-xs text-ink-muted">{t("Address", "ठेगाना")}</p><p className="mt-1 break-words font-semibold">{address.trim()}</p></div>}
          </div>
        </aside>
        </div>
        <DialogFooter className="bulk-entry-footer">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("Cancel", "रद्द गर्नुहोस्")}
          </Button>
          {!supplier && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void submit(true)}
              disabled={busy}
              className="gap-1.5 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t("Save & Add Another", "सुरक्षित गरी अर्को थप्नुहोस्")}</span>
            </Button>
          )}
          <Button type="submit" disabled={busy} className="cursor-pointer">
            {busy ? <Loader2 className="animate-spin" /> : null}
            {supplier ? t("Save changes", "परिवर्तन सुरक्षित गर्नुहोस्") : t("Add supplier", "सप्लायर थप्नुहोस्")}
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

export function PaymentDialog({ supplier, onClose, run }: { supplier: SupplierData; onClose: () => void; run: BooksAction }) {
  const { t } = useLanguage();
  const router = useRouter();
  const initial = { amount: "", note: "", operationId: "" };
  const draft = useEntryDraft(`supplier-payment:${supplier.id}`, initial);
  const { amount, note } = draft.value;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const fieldId = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  const owed = round2(Math.max(supplier.balance, 0));
  const parsed = parseOptionalNumber(amount);
  const entered = "error" in parsed || parsed.value === null ? 0 : round2(parsed.value);
  const remaining = round2(supplier.balance - entered);
  const amountError = (amount.trim() || submitted) && ("error" in parsed || !Number.isFinite(entered) || entered <= 0)
    ? t("Enter an amount greater than zero.", "शून्यभन्दा बढी रकम लेख्नुहोस्।") : null;

  function balanceLabel(balance: number) {
    if (balance > 0) return t(`${formatNPR(balance)} still owed.`, `${formatNPR(balance)} तिर्न बाँकी।`);
    if (balance < 0) return t(`${formatNPR(-balance)} held as advance.`, `${formatNPR(-balance)} अग्रिम छ।`);
    return t("Fully settled.", "पूरै चुक्ता।");
  }

  async function submit() {
    if (busy) return;
    setSubmitted(true);
    if ("error" in parsed || !Number.isFinite(entered) || entered <= 0) {
      amountRef.current?.focus();
      return;
    }
    setError("");
    const paymentAmount = entered;
    setBusy(true);
    const operationId = draft.value.operationId || newOperationId();
    draft.set("operationId", operationId);
    try {
      const response = await run(
        () => recordSupplierPayment({ supplierId: supplier.id, amount: paymentAmount, note, operationId }),
        { what: "Recording a supplier payment", onDone: ({ newBalance }) => {
          draft.clear(initial);
          toast.success(t(`Paid ${formatNPR(paymentAmount)} to ${supplier.name}. ${balanceLabel(newBalance)}`, `${supplier.name} लाई ${formatNPR(paymentAmount)} तिरियो। ${balanceLabel(newBalance)}`));
          router.refresh();
          onClose();
        } },
      );
      if (!response.ok) {
        if (response.code === "LOCKED") onClose();
        else setError(response.error);
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent glance="workspace">
        <form noValidate className="product-entry-workspace" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <DialogHeader className="bulk-entry-header">
          <DialogTitle>{t("Record payment", "भुक्तानी दर्ता")} — {supplier.name}</DialogTitle>
          <DialogDescription>
            {owed > 0
              ? `The shop currently owes ${formatNPR(owed)}.`
              : supplier.balance < 0 ? `The supplier already holds ${formatNPR(-supplier.balance)} as advance.` : "Nothing is owed. Any payment will be held as advance."}
          </DialogDescription>
        </DialogHeader>
        <div className="product-entry-body">
        <fieldset disabled={busy} className="product-entry-fields min-w-0 space-y-4 border-0 p-0">
        {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

        <div className="space-y-4">
          <FormField label={t("Amount paid (Rs.)", "भुक्तानी रकम (रु.)")} htmlFor={`${fieldId}-amount`} error={amountError}
            hint={t("Money paid by the shop to this supplier.", "पसलबाट यो सप्लायरलाई तिरेको रकम।")}>
            <Input
              id={`${fieldId}-amount`}
              ref={amountRef}
              className="h-12 text-lg font-semibold tabular-nums"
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
              aria-invalid={Boolean(amountError)}
            />
          </FormField>

          {owed > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => { draft.set("amount", String(owed)); setError(""); amountRef.current?.focus(); }}
                className="h-auto min-h-10 max-w-full whitespace-normal border-brand/30 bg-brand-soft text-brand-ink"
              >
                {t("Full owed", "पूरा बाँकी")} ({formatNPR(owed)})
              </Button>
              {[500, 1000, 2000, 5000, 10000].filter((preset) => preset < owed).map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => { draft.set("amount", String(preset)); setError(""); amountRef.current?.focus(); }}
                  className="min-h-10 text-xs"
                >
                  Rs. {preset >= 1000 ? `${preset / 1000}k` : preset}
                </Button>
              ))}
            </div>
          )}

          <FormField label={t("Note", "कैफियत")} htmlFor={`${fieldId}-note`} hint={t("Optional: cash, bank transfer or cheque reference.", "वैकल्पिक: नगद, बैंक भुक्तानी वा चेकको सन्दर्भ।")}>
            <Input id={`${fieldId}-note`} value={note} disabled={busy} onChange={(e) => draft.set("note", e.target.value)} placeholder="Optional" />
          </FormField>
        </div>

        {error && <p ref={errorRef} role="alert" tabIndex={-1} className="rounded-xl border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text outline-none focus-visible:ring-2 focus-visible:ring-ring">{error}</p>}
        </fieldset>
        <aside className="product-entry-summary" aria-label={t("Supplier balance preview", "सप्लायरको मौज्दात पूर्वावलोकन")}>
          <div className="space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4 text-sm">
            <div className="border-b border-border pb-3"><p className="text-xs font-semibold text-brand-ink">{t("BEFORE YOU SAVE", "सुरक्षित गर्नुअघि")}</p><h3 className="mt-2 break-words text-lg font-bold">{supplier.name}</h3></div>
            <div><p className="text-xs text-ink-muted">{t("Current balance", "हालको मौज्दात")}</p><p className="mt-1 font-semibold">{balanceLabel(supplier.balance)}</p></div>
            <div><p className="text-xs text-ink-muted">{t("Paying", "भुक्तानी हुने")}</p><p className="mt-1 font-semibold">{entered > 0 && !amountError ? formatNPR(entered) : "—"}</p></div>
            <p aria-live="polite" className="min-h-16 rounded-xl bg-surface p-3">{t("After saving:", "सुरक्षित गरेपछि:")} <strong className="mt-1 block">{entered > 0 && !amountError && !draft.value.operationId ? balanceLabel(remaining) : "—"}</strong></p>
            <p className="text-xs text-ink-muted">{t("The balance changes when the payment is saved.", "भुक्तानी सुरक्षित भएपछि मात्र मौज्दात बदलिन्छ।")}</p>
          </div>
        </aside>
        </div>
        <DialogFooter className="bulk-entry-footer">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("Cancel", "रद्द गर्नुहोस्")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Banknote />}
            {t("Record payment", "भुक्तानी दर्ता")}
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

export function SupplierDetailDialog({ supplier, onClose, run }: { supplier: SupplierData; onClose: () => void; run: BooksAction }) {
  const router = useRouter();
  const [detail, setDetail] = useState<SupplierDetailData | null>(null);
  const [error, setError] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const shop = useShopProfile();
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getSupplierDetail(supplier.id).then((response) => {
      if (!active) return;
      if (response.ok) setDetail(response.data);
      else setError(response.error);
    }).catch((error) => { if (active) setError(errorMessage(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [supplier.id, supplier.balance, supplier.totalBought, supplier.lastPurchaseAt, reload]);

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
        toast.success(t(`${supplier.name} removed.`, `${supplier.name} हटाइयो।`));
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
                disabled={loading || !detail || Boolean(error)}
                onClick={() => {
                  const text = buildSupplierStatementText(
                    supplier,
                    detail?.purchases ?? [],
                    detail?.payments ?? [],
                    detail?.lifetimeBought ?? supplier.totalBought,
                    detail?.lifetimePaid ?? 0,
                  shop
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
              disabled={loading || !detail || Boolean(error)}
              onClick={() => {
                const text = buildSupplierStatementText(
                  supplier,
                  detail?.purchases ?? [],
                  detail?.payments ?? [],
                  detail?.lifetimeBought ?? supplier.totalBought,
                  detail?.lifetimePaid ?? 0,
                  shop
                );
                Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => {
                  toast.success(t("Statement copied to clipboard!", "विवरण कपी भयो।"));
                }).catch(() => toast.error(t("Could not copy the statement. Try again.", "विवरण कपी भएन। फेरि प्रयास गर्नुहोस्।")));
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Statement</span>
            </Button>
          </div>

          <Separator />

          <div className="scrollbar-thin -mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            {error && <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{error}</p><Button variant="outline" size="sm" onClick={() => setReload((value) => value + 1)}>{t("Retry history", "विवरण फेरि खोल्नुहोस्")}</Button></div>}
            {loading && !error && (
              <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 size={15} className="animate-spin" /> Loading history…
              </p>
            )}
            {!loading && !error && detail && rows.length === 0 && (
              <p className="py-6 text-sm text-muted-foreground">
                Nothing recorded yet. Receive stock with this supplier and it will show up here.
              </p>
            )}
            <ul aria-label={t("Supplier history", "सप्लायर विवरण")} aria-busy={loading} className="space-y-1.5">
              {rows.map((row) => (
                <li
                  key={`${row.kind}-${row.id}`}
                  className="flex items-start gap-3 rounded-lg border border-border bg-card px-3 py-2"
                >
                  <span
                    className={cn(
                      "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                      row.kind === "payment" ? "bg-brand/10 text-brand-ink" : "bg-muted text-muted-foreground",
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
                      row.kind === "payment" ? "text-brand-ink" : "text-foreground",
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
              className="mr-auto text-muted-foreground hover:text-status-danger-text"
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

