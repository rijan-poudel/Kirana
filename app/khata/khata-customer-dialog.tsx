"use client";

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
import { parseOptionalNumber } from "@/components/form-field";
import type { CustomerOption } from "@/lib/types";
import { useLanguage } from "@/components/language";
import { createCustomer, updateCustomer } from "@/actions/shop-actions";

export function KhataCustomerDialog({
  target,
  onClose,
  onSaved,
}: {
  target: { mode: "new" } | { mode: "edit"; customer: CustomerOption } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { lang, t } = useLanguage();
  const fieldId = useId();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [creditLimitStr, setCreditLimitStr] = useState("");
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!target) return;
    if (target.mode === "edit") {
      setName(target.customer.name);
      setPhone(target.customer.phone ?? "");
      setAddress(target.customer.address);
      setCreditLimitStr(target.customer.creditLimit ? String(target.customer.creditLimit) : "");
    } else {
      setName("");
      setPhone("");
      setAddress("");
      setCreditLimitStr("");
    }
  }, [target]);

  if (!target) return null;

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
      const result = target.mode === "new"
        ? await createCustomer(input)
        : await updateCustomer(target.customer.id, input);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(target.mode === "new"
        ? t(`${input.name} added to khata.`, `${input.name} खातामा थपियो।`)
        : t("Customer updated.", "ग्राहकको विवरण अद्यावधिक भयो।"));
      onSaved();
      if (!keepOpen) {
        onClose();
        return;
      }

      setName("");
      setPhone("");
      setAddress("");
      setCreditLimitStr("");
      nameInputRef.current?.focus();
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
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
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

          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor={`${fieldId}-name`} className="text-xs font-semibold text-ink-muted">
                {t("Customer name", "ग्राहकको नाम")}
              </label>
              <Input
                id={`${fieldId}-name`}
                ref={nameInputRef}
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ram Bahadur Thapa"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${fieldId}-phone`} className="text-xs font-semibold text-ink-muted">
                {t("Phone number", "फोन नम्बर")}
              </label>
              <Input
                id={`${fieldId}-phone`}
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${fieldId}-address`} className="text-xs font-semibold text-ink-muted">
                {t("Address (optional)", "ठेगाना (वैकल्पिक)")}
              </label>
              <Input
                id={`${fieldId}-address`}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Gaindakot Ward No. 1, Milan Chowk"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor={`${fieldId}-limit`} className="text-xs font-semibold text-ink-muted">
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
                onChange={(e) => setCreditLimitStr(e.target.value)}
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
