"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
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

export function KhataPaymentDialog({
  customer,
  type = "payment",
  onClose,
  onSaved,
}: {
  customer: CustomerOption | null;
  type?: "payment" | "payout";
  onClose: () => void;
  onSaved: () => void;
}) {
  const { lang, t } = useLanguage();
  const amountId = useId();
  const noteId = useId();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!customer) return;
    if (type === "payment" && customer.currentBalance > 0) {
      setAmount(String(customer.currentBalance));
    } else if (type === "payout" && customer.currentBalance < 0) {
      setAmount(String(Math.abs(customer.currentBalance)));
    } else {
      setAmount("");
    }
    setNote("");
  }, [customer, type]);

  if (!customer) return null;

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

    setSubmitting(true);
    try {
      if (type === "payment") {
        const res = await recordPayment({
          customerId: customer.id,
          amount: parsed.value,
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(
          lang === "ne"
            ? `रु. ${parsed.value} दाखिला भयो (${customer.name})`
            : `Recorded payment of ${formatNPR(parsed.value)} for ${customer.name}`
        );
      } else {
        const res = await recordCustomerPayout({
          customerId: customer.id,
          amount: parsed.value,
          note: note.trim() || undefined,
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(
          lang === "ne"
            ? `रु. ${parsed.value} फिर्ता भुक्तानी गरियो (${customer.name})`
            : `Refunded ${formatNPR(parsed.value)} to ${customer.name}`
        );
      }

      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Operation failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(customer)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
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

          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor={amountId} className="text-xs font-semibold text-ink-muted">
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
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={noteId} className="text-xs font-semibold text-ink-muted">
                {t("Note (optional)", "कैफियत (वैकल्पिक)")}
              </label>
              <Input
                id={noteId}
                value={note}
                onChange={(e) => setNote(e.target.value)}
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
