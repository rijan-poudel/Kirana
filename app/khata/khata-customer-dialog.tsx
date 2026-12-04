"use client";

import { OptionalFields } from "@/components/optional-fields";
import type { BooksAction } from "@/components/use-books-action";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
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
import { FormField, parseOptionalNumber } from "@/components/form-field";
import type { CustomerOption } from "@/lib/types";
import { formatNPR } from "@/lib/format";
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
    pan: customer?.pan ?? "",
    creditLimitStr: customer?.creditLimit == null ? "" : String(customer.creditLimit),
  };
  const draft = useEntryDraft(`khata-customer:${customer?.id ?? "new"}`, initial);
  const { name, phone, address, creditLimitStr } = draft.value;
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [resetTick, setResetTick] = useState(0);
  const [errors, setErrors] = useState<Partial<Record<"name" | "phone" | "limit", string>>>({});
  // Focus after React commits the cleared draft, not on the old render.
  useEffect(() => { if (resetTick > 0) nameInputRef.current?.focus(); }, [resetTick]);

  async function saveCustomer(keepOpen = false) {
    if (saving || !target) return;
    const nextErrors: typeof errors = {};
    if (!name.trim()) nextErrors.name = t("Enter the customer’s name.", "ग्राहकको नाम लेख्नुहोस्।");
    if (!phone.trim()) nextErrors.phone = t("Enter the customer’s phone number.", "ग्राहकको फोन नम्बर लेख्नुहोस्।");
    const limit = parseOptionalNumber(creditLimitStr);
    if ("error" in limit) nextErrors.limit = t("Enter a valid credit limit, or leave it blank.", "मान्य उधारो सीमा लेख्नुहोस् वा खाली राख्नुहोस्।");
    setErrors(nextErrors);
    const invalid = (["name", "phone", "limit"] as const).find((field) => nextErrors[field]);
    if (invalid) {
      requestAnimationFrame(() => {
        if (invalid === "limit") {
          const section = document.getElementById(`${fieldId}-limit`)?.closest("details");
          if (section) section.open = true;
        }
        document.getElementById(`${fieldId}-${invalid}`)?.focus();
      });
      return;
    }
    if ("error" in limit) return;

    setSaving(true);
    try {
      const input = {
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        pan: draft.value.pan,
        creditLimit: limit.value,
      };
      const result = await run(
        () => target.mode === "new" ? createCustomer(input) : updateCustomer(target.customer.id, input),
        { what: t("Saving customer details", "ग्राहक विवरण सुरक्षित"), onDone: () => {
          draft.clear(initial);
          toast.success(target.mode === "new" ? t(`${input.name} added to khata.`, `${input.name} खातामा थपियो।`) : t("Customer updated.", "ग्राहक विवरण अद्यावधिक भयो।"));
          if (keepOpen) setResetTick((tick) => tick + 1);
          else { onSaved(); onClose(); }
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
      <DialogContent glance="workspace">
        <form noValidate onSubmit={handleSubmit} className="product-entry-workspace">
          <DialogHeader className="bulk-entry-header">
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
          <div className="product-entry-body">
          <fieldset disabled={saving} className="product-entry-fields min-w-0 space-y-4 border-0 p-0">
          {draft.saved && <Button type="button" variant="outline" onClick={draft.resume}>{t("Continue draft", "मस्यौदा जारी राख्नुहोस्")}</Button>}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField htmlFor={`${fieldId}-name`} label={t("Customer name", "ग्राहकको नाम")} error={errors.name}>
              <Input id={`${fieldId}-name`} ref={nameInputRef} autoFocus required autoComplete="name" value={name}
                onChange={(event) => { draft.set("name", event.target.value); setErrors((current) => ({ ...current, name: undefined })); }}
                placeholder={t("e.g. Ram Bahadur Thapa", "जस्तै राम बहादुर थापा")} />
            </FormField>
            <FormField htmlFor={`${fieldId}-phone`} label={t("Phone number", "फोन नम्बर")} error={errors.phone}>
              <Input id={`${fieldId}-phone`} type="tel" autoComplete="tel" required value={phone}
                onChange={(event) => { draft.set("phone", event.target.value); setErrors((current) => ({ ...current, phone: undefined })); }} placeholder="98XXXXXXXX" />
            </FormField>
          </div>
          <OptionalFields title={t("Address & credit limit · Optional", "ठेगाना र उधारो सीमा · वैकल्पिक")} hasValues={Boolean(address || creditLimitStr)} invalid={Boolean(errors.limit)}>
            <FormField htmlFor={`${fieldId}-address`} label={t("Address (optional)", "ठेगाना (वैकल्पिक)")}>
              <Input id={`${fieldId}-address`} autoComplete="street-address" value={address}
                onChange={(event) => draft.set("address", event.target.value)} placeholder={t("e.g. Gaindakot Ward No. 1, Milan Chowk", "जस्तै गैँडाकोट वडा नं. १, मिलन चोक")} />
            </FormField>
            <FormField htmlFor={`${fieldId}-pan`} label={t("Buyer PAN (optional)", "खरिदकर्ताको प्यान (ऐच्छिक)")}>
              <Input id={`${fieldId}-pan`} maxLength={9} inputMode="numeric" value={draft.value.pan ?? ""} onChange={event => draft.set("pan", event.target.value)} />
            </FormField>
            <FormField className="sm:col-span-2" htmlFor={`${fieldId}-limit`} label={t("Credit limit (Rs.)", "उधारो सीमा (रु.)")} error={errors.limit}
              hint={t("Optional. Set the maximum credit for this customer, or leave blank for no limit.", "वैकल्पिक। यो ग्राहकको अधिकतम उधारो सीमा राख्नुहोस् वा सीमा नराख्न खाली छोड्नुहोस्।")}>
              <Input id={`${fieldId}-limit`} type="number" inputMode="decimal" min="0" step="any" value={creditLimitStr}
                onChange={(event) => { draft.set("creditLimitStr", event.target.value); setErrors((current) => ({ ...current, limit: undefined })); }} placeholder="5000" />
            </FormField>
          </OptionalFields>
          </fieldset>
          <aside className="product-entry-summary" aria-label={t("Customer preview", "ग्राहकको पूर्वावलोकन")}>
            <div className="space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4 text-sm">
              <div className="border-b border-border pb-3"><p className="text-xs font-semibold text-brand-ink">{t("CUSTOMER DETAILS", "ग्राहकको विवरण")}</p><h3 className="mt-2 break-words text-lg font-bold">{name.trim() || t("New customer", "नयाँ ग्राहक")}</h3></div>
              <div><p className="text-xs text-ink-muted">{t("Phone number", "फोन नम्बर")}</p><p className="mt-1 break-words font-semibold">{phone.trim() || "—"}</p></div>
              {address.trim() && <div><p className="text-xs text-ink-muted">{t("Address", "ठेगाना")}</p><p className="mt-1 break-words font-semibold">{address.trim()}</p></div>}
              {creditLimitStr.trim() && <div><p className="text-xs text-ink-muted">{t("Credit limit", "उधारो सीमा")}</p><p className="mt-1 font-semibold">{!creditLimitStr.trim() || Number(creditLimitStr) === 0 ? t("No limit", "सीमा छैन") : Number(creditLimitStr) >= 0 && Number.isFinite(Number(creditLimitStr)) ? formatNPR(Number(creditLimitStr)) : "—"}</p></div>}
            </div>
          </aside>
          </div>
          <DialogFooter showCloseButton={!saving} className="bulk-entry-footer">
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
