"use client";

import type { BooksAction } from "@/components/use-books-action";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useId, useRef, useState, type FormEvent } from "react";
import { Loader2, Plus } from "lucide-react";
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
import { parseOptionalNumber } from "@/components/form-field";
import type { CustomerOption } from "@/lib/types";
import { useLanguage } from "@/components/language";
import { createCustomer, updateCustomer } from "@/actions/shop-actions";

type DialogProps = {
  target: { mode: "new" } | { mode: "edit"; customer: CustomerOption } | null;
  onClose: () => void;
  onSaved: () => void;
  run: BooksAction;
};

export function KhataCustomerDialog(props: DialogProps) {
  if (!props.target) return null;
  return <EntryForm key={props.target.mode === "edit" ? props.target.customer.id : "new"} {...props} target={props.target} />;
}

function EntryForm({
  target,
  onClose,
  onSaved,
  run,
}: Omit<DialogProps, "target"> & { target: NonNullable<DialogProps["target"]> }) {
  const { lang, t } = useLanguage();
  const fieldId = useId();
  const customer = target.mode === "edit" ? target.customer : null;
  const initial = {
    name: customer?.name ?? "", phone: customer?.phone ?? "", address: customer?.address ?? "",
    creditLimitStr: customer?.creditLimit == null ? "" : String(customer.creditLimit),
  };
  const draft = useEntryDraft(`khata-customer:${customer?.id ?? "new"}`, initial);
  const { name, phone, address, creditLimitStr } = draft.value;
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);



  async function saveCustomer(keepOpen = false) {
    if (saving || !target) return;
    if (!name.trim()) {
      toast.error(t("Enter the customer’s name.", "ग्राहकको नाम लेख्नुहोस्।"));
      nameInputRef.current?.focus();
      return;
    }

    if (!phone.trim()) {
      toast.error(t("Enter the customer’s phone number.", "ग्राहकको फोन नम्बर लेख्नुहोस्।"));
      return;
    }
    const limit = parseOptionalNumber(creditLimitStr);
    if ("error" in limit) {
      toast.error(t("Enter a valid credit limit, or leave it blank.", "मान्य उधारो सीमा लेख्नुहोस् वा खाली राख्नुहोस्।"));
      return;
    }

    setSaving(true);
    try {
      const input = {
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        creditLimit: limit.value,
      };
      const result = await run(
        () => target.mode === "new" ? createCustomer(input) : updateCustomer(target.customer.id, input),
        { what: t("Saving customer details", "ग्राहक विवरण सुरक्षित"), onDone: () => {
          draft.clear(initial);
          toast.success(target.mode === "new" ? t(`${input.name} added to khata.`, `${input.name} खातामा थपियो।`) : t("Customer updated.", "ग्राहक विवरण अद्यावधिक भयो।"));
          onSaved();
          if (!keepOpen) onClose();
          else nameInputRef.current?.focus();
        } },
      );
      if (!result.ok) {
        if (result.code === "LOCKED") onClose();
        else toast.error(result.error);
      }
    } catch {
      toast.error(t("Couldn’t save the customer. Try again.", "ग्राहक सुरक्षित गर्न सकिएन। फेरि प्रयास गर्नुहोस्।"));
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void saveCustomer();
  }

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent glance>
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {target.mode === "new"
                ? lang === "ne" ? "नयाँ ग्राहक दर्ता" : "Add New Customer"
                : lang === "ne" ? "ग्राहक विवरण सम्पादन" : "Edit Customer"}
            </DialogTitle>
            <DialogDescription>
              {lang === "ne"
                ? "नाम र फोन नम्बर चाहिन्छ। ठेगाना र उधारो सीमा वैकल्पिक हुन्।"
                : "Enter a name and phone number. The address and credit limit are optional."}
            </DialogDescription>
          </DialogHeader>
          {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

          <div className="space-y-3">
            <div className="space-y-2">
              <label htmlFor={`${fieldId}-name`} className="block text-sm font-medium text-ink">
                {t("Customer name", "ग्राहकको नाम")}
              </label>
              <Input
                id={`${fieldId}-name`}
                ref={nameInputRef}
                autoFocus
                required
                value={name}
                onChange={(e) => draft.set("name", e.target.value)}
                placeholder="e.g. Ram Bahadur Thapa"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor={`${fieldId}-phone`} className="block text-sm font-medium text-ink">
                {t("Phone number", "फोन नम्बर")}
              </label>
              <Input
                id={`${fieldId}-phone`}
                type="tel"
                required
                value={phone}
                onChange={(e) => draft.set("phone", e.target.value)}
                placeholder="98XXXXXXXX"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor={`${fieldId}-address`} className="block text-sm font-medium text-ink">
                {t("Address (optional)", "ठेगाना (वैकल्पिक)")}
              </label>
              <Input
                id={`${fieldId}-address`}
                value={address}
                onChange={(e) => draft.set("address", e.target.value)}
                placeholder="e.g. Gaindakot Ward No. 1, Milan Chowk"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor={`${fieldId}-limit`} className="block text-sm font-medium text-ink">
                  {t("Credit limit (Rs.)", "उधारो सीमा (रु.)")}
                </label>
                <span className="text-xs text-ink-muted">
                  {lang === "ne" ? "ऐच्छिक" : "Optional"}
                </span>
              </div>
              <Input
                id={`${fieldId}-limit`}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={creditLimitStr}
                onChange={(e) => draft.set("creditLimitStr", e.target.value)}
                placeholder={lang === "ne" ? "जस्तै, ५००० (८०% मा सतर्क, १००% मा रोक्छ)" : "e.g. 5000 (Warns @ 80%, blocks @ 100%)"}
              />
            </div>
          </div>

          <DialogFooter showCloseButton>
            {target.mode === "new" && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void saveCustomer(true)}
                disabled={saving}
                className="gap-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{lang === "ne" ? "सुरक्षित गरी अर्को थप्नुहोस्" : "Save & Add Another"}</span>
              </Button>
            )}
            <Button type="submit" disabled={saving} className="cursor-pointer">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>
                {target.mode === "new"
                  ? lang === "ne" ? "ग्राहक सुरक्षित गर्नुहोस्" : "Save Customer"
                  : lang === "ne" ? "विवरण अद्यावधिक गर्नुहोस्" : "Update Customer"}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
