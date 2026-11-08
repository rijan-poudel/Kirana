"use client";

import { newOperationId } from "@/lib/operation-id";
import type { BooksAction } from "@/components/use-books-action";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useId, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { FormField, parseInputNumber } from "@/components/form-field";
import type { CustomerOption } from "@/lib/types";
import { formatNPR, round2 } from "@/lib/format";
import { useLanguage } from "@/components/language";
import { recordPayment, recordCustomerPayout } from "@/actions/shop-actions";

type DialogProps = {
  customer: CustomerOption | null;
  type?: "payment" | "payout";
  onClose: () => void;
  onSaved: () => void;
  run: BooksAction;
};

export function KhataPaymentDialog(props: DialogProps) {
  if (!props.customer) return null;
  return <EntryForm key={`${props.customer.id}:${props.type ?? "payment"}`} {...props} customer={props.customer} />;
}

function EntryForm({
  customer,
  type = "payment",
  onClose,
  onSaved,
  run,
}: Omit<DialogProps, "customer"> & { customer: NonNullable<DialogProps["customer"]> }) {
  const { t } = useLanguage();
  const amountId = useId();
  const noteId = useId();
  const balance = round2(customer.currentBalance);
  const initial = { amount: "", note: "", operationId: "" };
  const draft = useEntryDraft(`khata-money:${customer.id}:${type}`, initial);
  const { amount, note } = draft.value;
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const parsed = parseInputNumber(amount);
  const rounded = "value" in parsed ? round2(parsed.value) : 0;
  const entered = Number.isFinite(rounded) ? rounded : 0;
  const after = round2(balance + (type === "payment" ? -entered : entered));
  const fullAmount = type === "payment" ? Math.max(0, balance) : Math.max(0, -balance);
  const exceedsAdvance = type === "payout" && entered > fullAmount && !draft.value.operationId;
  const amountError = exceedsAdvance
    ? t(`The available advance is ${formatNPR(fullAmount)}.`, `उपलब्ध अग्रिम ${formatNPR(fullAmount)} छ।`)
    : submitted && entered <= 0 ? t("Enter an amount greater than zero.", "शून्यभन्दा बढी रकम लेख्नुहोस्।") : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitted(true);
    if (entered <= 0 || exceedsAdvance) {
      document.getElementById(amountId)?.focus();
      return;
    }

    const operationId = draft.value.operationId || newOperationId();
    draft.set("operationId", operationId);
    setSubmitting(true);
    try {
      const result = await run(
        () => type === "payment"
          ? recordPayment({ customerId: customer.id, amount: entered, note: note.trim() || undefined, operationId })
          : recordCustomerPayout({ customerId: customer.id, amount: entered, note: note.trim() || undefined, operationId }),
        { what: t("Recording a customer payment", "ग्राहक भुक्तानी दर्ता"), onDone: () => {
          draft.clear(initial);
          toast.success(type === "payment"
            ? t(`Recorded payment of ${formatNPR(entered)} for ${customer.name}`, `${customer.name} को भुक्तानी दाखिला भयो।`)
            : t(`Refunded ${formatNPR(entered)} to ${customer.name}`, `${customer.name} लाई रकम फिर्ता भयो।`));
          onSaved();
          onClose();
        } },
      );
      if (!result.ok) {
        if (result.code === "LOCKED") onClose();
        else toast.error(result.error);
      }
    } catch (err: any) {
      toast.error(err.message || "Operation failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(customer)} onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent glance>
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {type === "payment"
                ? customer.currentBalance > 0 ? t("Record payment", "भुक्तानी दाखिला") : t("Add advance", "अग्रिम दाखिला")
                : t("Refund advance", "अग्रिम फिर्ता")}
            </DialogTitle>
            <DialogDescription>
              {customer.name}{customer.address && ` · ${customer.address}`}
              <span className="block mt-1 font-semibold text-ink">
                {balance > 0 ? t("Owes", "तिर्न बाँकी") : balance < 0 ? t("Advance", "अग्रिम") : t("Settled", "चुक्ता")}{" "}
                {balance !== 0 && formatNPR(Math.abs(balance))}
              </span>
            </DialogDescription>
          </DialogHeader>
          {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

          <div className="space-y-3">
            <FormField htmlFor={amountId} error={amountError} label={type === "payment" ? t("Amount received (Rs.)", "पाएको रकम (रु.)") : t("Amount to refund (Rs.)", "फिर्ता रकम (रु.)")}>
              <Input
                id={amountId}
                inputMode="decimal"
                autoFocus
                disabled={submitting}
                type="number"
                step="any"
                value={amount}
                onChange={(e) => draft.set("amount", e.target.value)}
                placeholder="0.00"
              />
            </FormField>
            {fullAmount > 0 && (
              <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={() => draft.set("amount", String(fullAmount))}>
                {type === "payment" ? t("Use full balance", "पूरै बाँकी रकम") : t("Use full advance", "पूरै अग्रिम रकम")} · {formatNPR(fullAmount)}
              </Button>
            )}
            {entered > 0 && !exceedsAdvance && !draft.value.operationId && (
              <p aria-live="polite" className="rounded-lg bg-surface-muted p-2.5 text-sm">
                {t("After saving", "सुरक्षित गरेपछि")} <strong>{after > 0 ? t("Owes", "तिर्न बाँकी") : after < 0 ? t("Advance", "अग्रिम") : t("Settled", "चुक्ता")}{after !== 0 && ` ${formatNPR(Math.abs(after))}`}</strong>
              </p>
            )}

            <div className="space-y-2">
              <label htmlFor={noteId} className="block text-sm font-medium text-ink">
                {t("Note (optional)", "कैफियत (वैकल्पिक)")}
              </label>
              <Input
                id={noteId}
                disabled={submitting}
                value={note}
                onChange={(e) => draft.set("note", e.target.value)}
                placeholder={t("Add a reference or note", "सन्दर्भ वा कैफियत लेख्नुहोस्")}
              />
            </div>
          </div>

          <DialogFooter showCloseButton={!submitting}>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>{type === "payment" ? t("Save payment", "भुक्तानी सुरक्षित गर्नुहोस्") : t("Confirm refund", "फिर्ता पुष्टि गर्नुहोस्")}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
