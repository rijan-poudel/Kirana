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
import { formatNPR } from "@/lib/format";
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
  const { lang, t } = useLanguage();
  const amountId = useId();
  const noteId = useId();
  const balance = customer.currentBalance;
  const initial = { amount: (type === "payment" ? balance > 0 : balance < 0) ? String(Math.abs(balance)) : "", note: "", operationId: "" };
  const draft = useEntryDraft(`khata-money:${customer.id}:${type}`, initial);
  const { amount, note } = draft.value;
  const [submitting, setSubmitting] = useState(false);



  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || !customer) return;

    const parsed = parseInputNumber(amount);
    if ("error" in parsed) {
      toast.error(parsed.error);
      return;
    }
    if (parsed.value <= 0) {
      toast.error(lang === "ne" ? "रकम ० भन्दा बढी हुनुपर्छ।" : "Amount must be greater than zero.");
      return;
    }

    const operationId = draft.value.operationId || newOperationId();
    draft.set("operationId", operationId);
    setSubmitting(true);
    try {
      const result = await run(
        () => type === "payment"
          ? recordPayment({ customerId: customer.id, amount: parsed.value, note: note.trim() || undefined, operationId })
          : recordCustomerPayout({ customerId: customer.id, amount: parsed.value, note: note.trim() || undefined, operationId }),
        { what: t("Recording a customer payment", "ग्राहक भुक्तानी दर्ता"), onDone: () => {
          draft.clear(initial);
          toast.success(type === "payment"
            ? t(`Recorded payment of ${formatNPR(parsed.value)} for ${customer.name}`, `${customer.name} को भुक्तानी दाखिला भयो।`)
            : t(`Refunded ${formatNPR(parsed.value)} to ${customer.name}`, `${customer.name} लाई रकम फिर्ता भयो।`));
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
                : lang === "ne" ? "एडभान्स रकम फिर्ता (Payout)" : "Refund Advance"}
            </DialogTitle>
            <DialogDescription>
              {customer.name}{customer.address && ` · ${customer.address}`}
              <span className="block mt-1 font-semibold text-ink">
                {lang === "ne" ? "हालको बाँकी हिसाब:" : "Current live balance:"}{" "}
                <span className={customer.currentBalance > 0 ? "text-status-danger-text" : "text-emerald-600"}>
                  {formatNPR(customer.currentBalance)}
                </span>
              </span>
            </DialogDescription>
          </DialogHeader>
          {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

          <div className="space-y-3">
            <div className="space-y-2">
              <label htmlFor={amountId} className="block text-sm font-medium text-ink">
                {type === "payment" ? t("Amount received (Rs.)", "पाएको रकम (रु.)") : t("Amount to refund (Rs.)", "फिर्ता रकम (रु.)")}
              </label>
              <Input
                id={amountId}
                inputMode="decimal"
                autoFocus
                required
                type="number"
                step="any"
                value={amount}
                onChange={(e) => draft.set("amount", e.target.value)}
                placeholder="0.00"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor={noteId} className="block text-sm font-medium text-ink">
                {t("Note (optional)", "कैफियत (वैकल्पिक)")}
              </label>
              <Input
                id={noteId}
                value={note}
                onChange={(e) => draft.set("note", e.target.value)}
                placeholder={t("Add a reference or note", "सन्दर्भ वा कैफियत लेख्नुहोस्")}
              />
            </div>
          </div>

          <DialogFooter showCloseButton>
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
